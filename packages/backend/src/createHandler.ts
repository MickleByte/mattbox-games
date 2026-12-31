import {
  activePlayers,
  addPlayer,
  type ClientMessage,
  type Context,
  createRoom,
  createRoomCode,
  endGame,
  type Member,
  memberByConnection,
  memberByToken,
  parseRoomCode,
  playAgain,
  type RandomInt,
  Refusal,
  type Room,
  removePlayer,
  resolveTimers,
  type ServerMessage,
  seatOf,
  setConnection,
  skip,
  startShow,
  submitAnswer,
  submitVote,
  timeUp,
  viewFor,
} from '@mattbox/game';
import { type AdminDependencies, createAdmin } from './admin';
import { numbersFrom } from './numbersFrom';
import { parseClientMessage } from './parseClientMessage';
import type { Send } from './sender';
import type { StoredRoom } from './store';

export type Dependencies = AdminDependencies & {
  send: Send;
  randomInt: RandomInt;
};

/** The parts of an API Gateway WebSocket event that we use. */
export type SocketEvent = {
  requestContext: {
    connectionId: string;
    eventType: 'CONNECT' | 'DISCONNECT' | 'MESSAGE';
    identity?: { sourceIp?: string };
  };
  body?: string;
};

const MAX_ATTEMPTS = 25;

export function createHandler(dependencies: Dependencies) {
  const { store, send, now, randomInt, newId } = dependencies;
  const admin = createAdmin(dependencies);

  /**
   * Applies a change to a room. If someone else saved first, it starts again from their version,
   * so simultaneous changes are never lost. Returning the same room means nothing to save.
   */
  async function changeRoom(code: string, change: (room: Room) => Room): Promise<StoredRoom> {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const stored = await store.loadRoom(code, now());
      if (!stored) throw new Refusal('no-room');
      const room = change(stored.room);
      if (room === stored.room) return stored;
      const next = { room, version: stored.version + 1 };
      if (await store.saveRoom(next, stored.version, now())) return next;
      await new Promise((resolve) => setTimeout(resolve, randomInt(10 * (attempt + 1))));
    }
    throw new Error(`Gave up saving room ${code}`);
  }

  /** Returns the connection if it turns out to have gone. */
  async function sendView({ room, version }: StoredRoom, member: Member): Promise<string | null> {
    const { connectionId } = seatOf(room, member);
    if (!connectionId) return null;
    const view = viewFor(room, member, now());
    return (await send(connectionId, { type: 'view', version, view })) ? null : connectionId;
  }

  async function broadcast(stored: StoredRoom): Promise<void> {
    const members: Member[] = [
      { role: 'host' },
      ...activePlayers(stored.room).map(({ id }) => ({ role: 'player', id }) as const),
    ];
    // One broken connection must not stop everyone else hearing the news.
    const results = await Promise.allSettled(members.map((member) => sendView(stored, member)));
    const gone: string[] = [];
    for (const result of results) {
      if (result.status === 'rejected') console.error('Could not send a view', result.reason);
      else if (result.value) gone.push(result.value);
    }
    // A screen that drops out while it is still joining is missed by the disconnect event.
    if (gone.length > 0) await emptySeats(stored.room.code, gone);
  }

  async function emptySeats(code: string, connectionIds: string[]): Promise<void> {
    let changed = false;
    const stored = await changeRoom(code, (room) => {
      let next = room;
      for (const connectionId of connectionIds) {
        const member = memberByConnection(next, connectionId);
        if (member) next = setConnection(next, member, null);
      }
      changed = next !== room;
      return next;
    });
    if (changed) await broadcast(stored);
  }

  /** API Gateway does not promise to say when a screen goes away. Sending to everyone finds out. */
  async function noticeWhoIsAway(connectionId: string): Promise<void> {
    const code = await store.roomCodeFor(connectionId);
    const stored = code ? await store.loadRoom(code, now()) : null;
    if (stored && memberByConnection(stored.room, connectionId)) await broadcast(stored);
  }

  async function seat(connectionId: string, stored: StoredRoom, member: Member): Promise<void> {
    const { code } = stored.room;
    await store.bindConnection(connectionId, code, now());
    const { token } = seatOf(stored.room, member);
    await send(connectionId, { type: 'seated', code, token, role: member.role });
    await broadcast(stored);
  }

  async function create(
    connectionId: string,
    { token, timers }: Extract<ClientMessage, { type: 'create' }>,
  ): Promise<void> {
    const host = { role: 'host' } as const;
    // The code follows from the token, so asking twice finds the same room, not a second one. If
    // another show has that code, the TV has to ask with a new token.
    const code = createRoomCode(numbersFrom(token));
    const room = createRoom({
      code,
      timers: resolveTimers(timers),
      host: { token, connectionId },
    });
    const stored = { room, version: 1 };
    if (await store.saveRoom(stored, 0, now())) return seat(connectionId, stored, host);
    const mine = await changeRoom(code, (existing) => {
      if (existing.host.token !== token) throw new Refusal('code-taken');
      return sitDown(existing, host, connectionId);
    });
    await seat(connectionId, mine, host);
  }

  async function join(
    connectionId: string,
    { code, name, token }: Extract<ClientMessage, { type: 'join' }>,
  ): Promise<void> {
    const parsed = parseRoomCode(code);
    if (!parsed) throw new Refusal('no-room');
    const id = newId();
    const stored = await changeRoom(parsed, (room) => {
      // A double tap, or a phone that never heard that it was in, must not take a second seat.
      const known = memberByToken(room, token);
      if (known) return sitDown(room, known, connectionId);
      if (memberByConnection(room, connectionId)) return room;
      return addPlayer(room, { id, token, connectionId, name });
    });
    await seat(connectionId, stored, requireMember(stored.room, connectionId));
  }

  async function rejoin(
    connectionId: string,
    { code, token }: Extract<ClientMessage, { type: 'rejoin' }>,
  ): Promise<void> {
    const parsed = parseRoomCode(code);
    if (!parsed) throw new Refusal('lost-seat');
    let replaced: string | null = null;
    const stored = await changeRoom(parsed, (room) => {
      const member = memberByToken(room, token);
      if (!member) throw new Refusal('lost-seat');
      replaced = seatOf(room, member).connectionId;
      return sitDown(room, member, connectionId);
    });
    if (replaced && replaced !== connectionId) await send(replaced, { type: 'replaced' });
    await seat(connectionId, stored, requireMember(stored.room, connectionId));
  }

  /** Applies something a seated screen did, and tells everyone if it made a difference. */
  async function play(
    connectionId: string,
    change: (room: Room, member: Member, context: Context) => Room,
  ): Promise<void> {
    // Read once, so that an answer which arrived in time is not late because saving took a retry.
    const context = { now: now(), randomInt };
    const code = await store.roomCodeFor(connectionId);
    if (!code) throw new Refusal('lost-seat');
    let changed = false;
    const stored = await changeRoom(code, (room) => {
      const next = change(room, requireMember(room, connectionId), context);
      changed = next !== room;
      return next;
    });
    if (changed) await broadcast(stored);
    // The screen may have been out of step, so show it where things really are.
    else await sendView(stored, requireMember(stored.room, connectionId));
  }

  async function remove(connectionId: string, playerId: string): Promise<void> {
    let removed: string | null = null;
    await play(connectionId, (room, member, context) => {
      requireHost(member);
      removed = room.players.find(({ id }) => id === playerId)?.connectionId ?? null;
      return removePlayer(room, playerId, context);
    });
    if (removed) await send(removed, refusal(new Refusal('removed')));
  }

  async function receive(
    connectionId: string,
    address: string,
    body: string | undefined,
  ): Promise<void> {
    const message = parseClientMessage(body);
    if (!message) throw new Refusal('bad-message');
    switch (message.type) {
      case 'ping':
        await store.touchConnection(connectionId, now());
        await send(connectionId, { type: 'pong', id: message.id });
        return noticeWhoIsAway(connectionId);
      case 'create':
        return create(connectionId, message);
      case 'join':
        return join(connectionId, message);
      case 'rejoin':
        return rejoin(connectionId, message);
      case 'start': {
        const pack = await store.loadPrompts();
        return play(connectionId, (room, member, context) => {
          requireHost(member);
          return startShow(room, pack, context);
        });
      }
      case 'play-again':
        return play(connectionId, (room, member) => {
          requireHost(member);
          return playAgain(room);
        });
      case 'skip':
        return play(connectionId, (room, member, context) => {
          requireHost(member);
          return skip(room, message.step, context);
        });
      case 'end-game':
        return play(connectionId, (room, member) => {
          requireHost(member);
          return endGame(room);
        });
      case 'remove':
        return remove(connectionId, message.player);
      case 'answer':
        return play(connectionId, (room, member, context) =>
          submitAnswer(room, requirePlayer(member), message, context),
        );
      case 'vote':
        return play(connectionId, (room, member, context) =>
          submitVote(room, requirePlayer(member), message, context),
        );
      case 'time-up':
        return play(connectionId, (room, _, context) => timeUp(room, message.step, context));
      case 'admin-login':
      case 'admin-prompts':
      case 'admin-save':
        for (const reply of await admin(message, address)) await send(connectionId, reply);
        return;
    }
  }

  async function disconnect(connectionId: string): Promise<void> {
    const code = await store.removeConnection(connectionId);
    if (!code) return;
    try {
      await emptySeats(code, [connectionId]);
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
    }
  }

  return async ({ requestContext, body }: SocketEvent): Promise<{ statusCode: number }> => {
    const { connectionId, eventType, identity } = requestContext;
    if (eventType === 'CONNECT') {
      await store.addConnection(connectionId, now());
    } else if (eventType === 'DISCONNECT') {
      await disconnect(connectionId);
    } else {
      try {
        await receive(connectionId, identity?.sourceIp ?? 'unknown', body);
      } catch (error) {
        if (!(error instanceof Refusal)) throw error;
        await send(connectionId, refusal(error));
      }
    }
    return { statusCode: 200 };
  };
}

function sitDown(room: Room, member: Member, connectionId: string): Room {
  const isThere = seatOf(room, member).connectionId === connectionId;
  return isThere ? room : setConnection(room, member, connectionId);
}

function requireMember(room: Room, connectionId: string): Member {
  const member = memberByConnection(room, connectionId);
  if (!member) throw new Refusal('lost-seat');
  return member;
}

function requireHost(member: Member): void {
  if (member.role !== 'host') throw new Refusal('not-host');
}

function requirePlayer(member: Member): string {
  if (member.role !== 'player') throw new Refusal('bad-message');
  return member.id;
}

function refusal({ reason, message }: Refusal): ServerMessage {
  return { type: 'refused', reason, message };
}
