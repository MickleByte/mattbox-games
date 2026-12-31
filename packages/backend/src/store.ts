import {
  DeleteCommand,
  type DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import type { PromptPack, Room } from '@mattbox/game';
import { STARTER_PACK } from './starterPack';

/** Longer than API Gateway's two-hour limit on a connection. */
const CONNECTION_TTL_SECONDS = 3 * 60 * 60;
/** Counted from the last thing that happened in the room. */
const ROOM_TTL_SECONDS = 6 * 60 * 60;

export type StoredRoom = { room: Room; version: number };

export type Store = {
  addConnection(connectionId: string, now: number): Promise<void>;
  /** Keeps a connection from expiring. Does nothing if it has already been removed. */
  touchConnection(connectionId: string, now: number): Promise<void>;
  /**
   * Remembers which room a connection belongs to, unless it has already been removed. A connection
   * belongs to one room for good, so this returns false if it already has another.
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
  /** The first call fills an empty database with the starter pack. Later ones never overwrite. */
  loadPrompts(): Promise<PromptPack>;
};

const connectionKey = (connectionId: string) => ({ pk: `CONNECTION#${connectionId}`, sk: 'META' });
const PROMPTS_KEY = { pk: 'PROMPTS', sk: 'META' };
const roomKey = (code: string) => ({ pk: `ROOM#${code}`, sk: 'META' });
const isRefusedWrite = (error: unknown) =>
  (error as Error).name === 'ConditionalCheckFailedException';
const expiry = (now: number, seconds: number) => Math.floor(now / 1000) + seconds;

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

  const readPrompts = async (): Promise<PromptPack | null> => {
    const { Item } = await db.send(
      new GetCommand({ TableName, Key: PROMPTS_KEY, ConsistentRead: true }),
    );
    return Item ? { normal: Item.normal, final: Item.final } : null;
  };

  return {
    async loadPrompts() {
      const saved = await readPrompts();
      if (saved) return saved;
      try {
        await db.send(
          new PutCommand({
            TableName,
            Item: { ...PROMPTS_KEY, ...STARTER_PACK },
            ConditionExpression: 'attribute_not_exists(pk)',
          }),
        );
      } catch (error) {
        // Someone else filled it first.
        if (!isRefusedWrite(error)) throw error;
      }
      return (await readPrompts()) ?? STARTER_PACK;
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
      if (await setOnConnection(connectionId, { roomCode, ttl }, condition)) return true;
      return (await this.roomCodeFor(connectionId)) === null;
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
