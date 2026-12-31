import { createHash } from 'node:crypto';
import {
  DeleteCommand,
  type DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import {
  type Drawing,
  type GameId,
  type Prompt,
  type PromptKind,
  type PromptPack,
  packOf,
  type Room,
} from '@mattbox/game';
import { SKETCH_PACK } from './sketchPack';
import { STARTER_PACK } from './starterPack';

/** Longer than API Gateway's two-hour limit on a connection. */
const CONNECTION_TTL_SECONDS = 3 * 60 * 60;
/** Counted from the last thing that happened in the room. */
const ROOM_TTL_SECONDS = 6 * 60 * 60;
/**
 * A room's time starts again on every change, and a drawing's does not. So a drawing gets much longer,
 * for a show that stops for dinner halfway.
 */
const DRAWING_TTL_SECONDS = 24 * 60 * 60;

const LOGIN_WINDOW_SECONDS = 15 * 60;
const ADMIN_TOKEN_TTL_SECONDS = 12 * 60 * 60;

export type StoredRoom = { room: Room; version: number };

export type PromptBook = { prompts: Prompt[]; version: number };

export type Store = {
  addConnection(connectionId: string, now: number): Promise<void>;
  /** Keeps a connection from expiring. Does nothing if it has already been removed. */
  touchConnection(connectionId: string, now: number): Promise<void>;
  /**
   * Ties a connection to a room, for good. Returns false if it already has another one, or if it has
   * been removed.
   */
  bindConnection(connectionId: string, roomCode: string, now: number): Promise<boolean>;
  roomCodeFor(connectionId: string): Promise<string | null>;
  /** Forgets a connection, and returns the room it was in. */
  removeConnection(connectionId: string): Promise<string | null>;
  loadRoom(code: string, now: number): Promise<StoredRoom | null>;
  /**
   * Saves only if nobody else has saved since `previousVersion` (0 for a new room), and the code
   * has not passed to another TV's room since.
   */
  saveRoom(next: StoredRoom, previousVersion: number, now: number): Promise<boolean>;
  /** Returns the room as it was at the end, or null if it has already gone. */
  removeRoom(room: Room): Promise<Room | null>;
  /** Kept outside the room, which is saved on every tap and has to stay small. */
  saveDrawing(code: string, id: string, drawing: Drawing, now: number): Promise<void>;
  loadDrawing(code: string, id: string): Promise<Drawing | null>;
  /** The prompts in use for a game. */
  loadPrompts(game?: GameId): Promise<PromptPack>;
  /** Every prompt for a game. The first call fills an empty database with its starter pack. */
  loadPromptBook(game: GameId): Promise<PromptBook>;
  /** Saves only if nobody else has saved since `previousVersion`. */
  savePromptBook(game: GameId, prompts: Prompt[], previousVersion: number): Promise<boolean>;
  /** Counts a login attempt, and returns how many there have been lately. */
  countLogin(who: string, now: number): Promise<number>;
  forgetLogins(who: string, now: number): Promise<void>;
  saveAdminToken(token: string, now: number): Promise<void>;
  isAdminToken(token: string, now: number): Promise<boolean>;
};

const connectionKey = (connectionId: string) => ({ pk: `CONNECTION#${connectionId}`, sk: 'META' });
/**
 * Each game has its own item. Versions from before Sketchy Lines rewrite the whole Bagheads one, and
 * would drop anything else that was in it.
 */
const BOOKS: Record<GameId, { Key: { pk: string; sk: string }; starter: PromptPack }> = {
  bagheads: { Key: { pk: 'PROMPTS', sk: 'META' }, starter: STARTER_PACK },
  sketch: { Key: { pk: 'PROMPTS', sk: 'SKETCH' }, starter: SKETCH_PACK },
};
/** Each 15-minute window has its own count, so that old attempts drop away. */
const loginKey = (who: string, now: number) => ({
  pk: `LOGIN#${who}`,
  sk: String(Math.floor(now / 1000 / LOGIN_WINDOW_SECONDS)),
});
/** Hashed, so that reading the database does not give anyone a way in. */
const adminKey = (token: string) => ({
  pk: `ADMIN#${createHash('sha256').update(token).digest('hex')}`,
  sk: 'META',
});
const roomKey = (code: string) => ({ pk: `ROOM#${code}`, sk: 'META' });
const drawingKey = (code: string, id: string) => ({ pk: `ROOM#${code}`, sk: `DRAWING#${id}` });
const isRefusedWrite = (error: unknown) =>
  (error as Error).name === 'ConditionalCheckFailedException';
const expiry = (now: number, seconds: number) => Math.floor(now / 1000) + seconds;

/**
 * `normal` and `final` hold only the prompts in use, as they did before prompts could be switched
 * off, so that prod can still roll back to an earlier version.
 */
type PromptItem = PromptPack & { off?: PromptPack };

const fromItem = ({ off, ...on }: PromptItem): Prompt[] => {
  const list = (pack: PromptPack | undefined, kind: PromptKind, enabled: boolean) =>
    (pack?.[kind] ?? []).map((text) => ({ text, kind, enabled }));
  return [
    ...list(on, 'normal', true),
    ...list(on, 'final', true),
    ...list(off, 'normal', false),
    ...list(off, 'final', false),
  ];
};

const toItem = (prompts: Prompt[]): PromptItem => ({
  ...packOf(prompts),
  off: packOf(prompts.map((prompt) => ({ ...prompt, enabled: !prompt.enabled }))),
});

export function dynamoStore(db: Pick<DynamoDBDocumentClient, 'send'>, TableName: string): Store {
  /** Returns false if the connection has been removed, or if `condition` does not hold. */
  const setOnConnection = async (
    connectionId: string,
    values: Record<string, unknown>,
    condition = 'attribute_exists(pk)',
  ): Promise<boolean> => {
    const names = Object.keys(values);
    try {
      await db.send(
        new UpdateCommand({
          TableName,
          Key: connectionKey(connectionId),
          ConditionExpression: condition,
          UpdateExpression: `SET ${names.map((name) => `#${name} = :${name}`).join(', ')}`,
          ExpressionAttributeNames: Object.fromEntries(names.map((name) => [`#${name}`, name])),
          ExpressionAttributeValues: Object.fromEntries(
            names.map((name) => [`:${name}`, values[name]]),
          ),
        }),
      );
      return true;
    } catch (error) {
      // A socket can close while its last message is still being handled.
      if (!isRefusedWrite(error)) throw error;
      return false;
    }
  };

  const readPromptBook = async (game: GameId): Promise<PromptBook | null> => {
    const { Key } = BOOKS[game];
    const { Item } = await db.send(new GetCommand({ TableName, Key, ConsistentRead: true }));
    return Item ? { prompts: fromItem(Item as PromptItem), version: Item.version ?? 0 } : null;
  };

  const loadPromptBook = async (game: GameId): Promise<PromptBook> => {
    const saved = await readPromptBook(game);
    if (saved) return saved;
    try {
      await db.send(
        new PutCommand({
          TableName,
          Item: { ...BOOKS[game].Key, ...BOOKS[game].starter },
          ConditionExpression: 'attribute_not_exists(pk)',
        }),
      );
    } catch (error) {
      // Someone else filled it first.
      if (!isRefusedWrite(error)) throw error;
    }
    const filled = await readPromptBook(game);
    if (!filled) throw new Error('No prompts');
    return filled;
  };

  return {
    loadPromptBook,
    loadPrompts: async (game = 'bagheads') => packOf((await loadPromptBook(game)).prompts),

    async savePromptBook(game, prompts, previousVersion) {
      try {
        await db.send(
          new PutCommand({
            TableName,
            Item: { ...BOOKS[game].Key, ...toItem(prompts), version: previousVersion + 1 },
            ConditionExpression:
              previousVersion === 0 ? 'attribute_not_exists(#version)' : '#version = :previous',
            ExpressionAttributeNames: { '#version': 'version' },
            ...(previousVersion === 0
              ? {}
              : { ExpressionAttributeValues: { ':previous': previousVersion } }),
          }),
        );
        return true;
      } catch (error) {
        if (isRefusedWrite(error)) return false;
        throw error;
      }
    },

    async countLogin(who, now) {
      const { Attributes } = await db.send(
        new UpdateCommand({
          TableName,
          Key: loginKey(who, now),
          UpdateExpression: 'ADD #tries :one SET #ttl = :ttl',
          ExpressionAttributeNames: { '#tries': 'tries', '#ttl': 'ttl' },
          ExpressionAttributeValues: { ':one': 1, ':ttl': expiry(now, LOGIN_WINDOW_SECONDS) },
          ReturnValues: 'ALL_NEW',
        }),
      );
      return Attributes?.tries;
    },

    async forgetLogins(who, now) {
      await db.send(new DeleteCommand({ TableName, Key: loginKey(who, now) }));
    },

    async saveAdminToken(token, now) {
      const ttl = expiry(now, ADMIN_TOKEN_TTL_SECONDS);
      await db.send(new PutCommand({ TableName, Item: { ...adminKey(token), ttl } }));
    },

    async isAdminToken(token, now) {
      const { Item } = await db.send(
        new GetCommand({ TableName, Key: adminKey(token), ConsistentRead: true }),
      );
      return Item !== undefined && Item.ttl > now / 1000;
    },

    async addConnection(connectionId, now) {
      const ttl = expiry(now, CONNECTION_TTL_SECONDS);
      await db.send(new PutCommand({ TableName, Item: { ...connectionKey(connectionId), ttl } }));
    },

    async touchConnection(connectionId, now) {
      await setOnConnection(connectionId, { ttl: expiry(now, CONNECTION_TTL_SECONDS) });
    },

    async bindConnection(connectionId, roomCode, now) {
      const ttl = expiry(now, CONNECTION_TTL_SECONDS);
      const isFree = 'attribute_not_exists(#roomCode) OR #roomCode = :roomCode';
      const condition = `attribute_exists(pk) AND (${isFree})`;
      return setOnConnection(connectionId, { roomCode, ttl }, condition);
    },

    async roomCodeFor(connectionId) {
      const { Item } = await db.send(
        new GetCommand({ TableName, Key: connectionKey(connectionId), ConsistentRead: true }),
      );
      return Item?.roomCode ?? null;
    },

    async removeConnection(connectionId) {
      const { Attributes } = await db.send(
        new DeleteCommand({
          TableName,
          Key: connectionKey(connectionId),
          ReturnValues: 'ALL_OLD',
        }),
      );
      return Attributes?.roomCode ?? null;
    },

    async removeRoom({ code, host }) {
      try {
        const { Attributes } = await db.send(
          new DeleteCommand({
            TableName,
            Key: roomKey(code),
            // The code may have passed to another TV's room.
            ConditionExpression: '#room.#host.#token = :token',
            ExpressionAttributeNames: { '#room': 'room', '#host': 'host', '#token': 'token' },
            ExpressionAttributeValues: { ':token': host.token },
            ReturnValues: 'ALL_OLD',
          }),
        );
        return Attributes?.room ?? null;
      } catch (error) {
        if (isRefusedWrite(error)) return null;
        throw error;
      }
    },

    async saveDrawing(code, id, drawing, now) {
      const ttl = expiry(now, DRAWING_TTL_SECONDS);
      await db.send(new PutCommand({ TableName, Item: { ...drawingKey(code, id), drawing, ttl } }));
    },

    async loadDrawing(code, id) {
      const { Item } = await db.send(
        new GetCommand({ TableName, Key: drawingKey(code, id), ConsistentRead: true }),
      );
      return Item?.drawing ?? null;
    },

    async loadRoom(code, now) {
      const { Item } = await db.send(
        new GetCommand({ TableName, Key: roomKey(code), ConsistentRead: true }),
      );
      // DynamoDB can take days to delete an expired item.
      if (!Item || Item.ttl <= now / 1000) return null;
      return { room: Item.room, version: Item.version };
    },

    async saveRoom({ room, version }, previousVersion, now) {
      try {
        await db.send(
          new PutCommand({
            TableName,
            Item: { ...roomKey(room.code), room, version, ttl: expiry(now, ROOM_TTL_SECONDS) },
            ...(previousVersion === 0
              ? {
                  ConditionExpression: 'attribute_not_exists(#version) OR #ttl <= :now',
                  ExpressionAttributeNames: { '#version': 'version', '#ttl': 'ttl' },
                  ExpressionAttributeValues: { ':now': Math.floor(now / 1000) },
                }
              : {
                  ConditionExpression:
                    '#version = :previous AND #ttl > :now AND #room.#host.#token = :token',
                  ExpressionAttributeNames: {
                    '#version': 'version',
                    '#ttl': 'ttl',
                    '#room': 'room',
                    '#host': 'host',
                    '#token': 'token',
                  },
                  ExpressionAttributeValues: {
                    ':previous': previousVersion,
                    ':token': room.host.token,
                    ':now': Math.floor(now / 1000),
                  },
                }),
          }),
        );
        return true;
      } catch (error) {
        if (isRefusedWrite(error)) return false;
        throw error;
      }
    },
  };
}
