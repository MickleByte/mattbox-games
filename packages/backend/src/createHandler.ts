import {
  activePlayers,
  addPlayer,
  type ClientMessage,
  type Connection,
  type Context,
  chooseGame,
  createRoom,
  createRoomCode,
  drawingsIn,
  endGame,
  gameIdOf,
  leadOn,
  leaverByToken,
  leaveShow,
  type Member,
  markShown,
  memberByConnection,
  memberByToken,
  parseRoomCode,
  playAgain,
  type RandomInt,
  Refusal,
  type Room,
  removePlayer,
  resolveTimers,
  seatOf,
  setConnection,
  skip,
  startShow,
  submitAnswer,
  submitSketch,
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
  requestContext: Connection & {
    eventType: 'CONNECT' | 'DISCONNECT' | 'MESSAGE';
    identity?: { sourceIp?: string };
  };
  body?: string | undefined;
};

const MAX_ATTEMPTS = 25;

const CLOSED = 'This room has closed.';

// These say the seat is lost, because even a phone still running an older version understands that.
const ROOM_CLOSED = { type: 'refused', reason: 'lost-seat', message: CLOSED } as const;
const REMOVED = {
  type: 'refused',
  reason: 'lost-seat',
  message: 'The host has taken you out of this show.',
} as const;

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

  /** For a screen that had a seat. If the whole room has gone, then so has the seat. */
  async function changeOwnRoom(code: string, change: (room: Room) => Room): Promise<StoredRoom> {
    try {
      return await changeRoom(code, change);
    } catch (error) {
      if (error instanceof Refusal && error.reason === 'no-room') {
        throw new Refusal('lost-seat', CLOSED);
      }
      throw error;
    }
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

  /**
   * Runs on every ping. API Gateway does not promise to say when a screen goes away, but sending to
   * everyone finds out.
   */
  async function checkRoom(connectionId: string, seat: string | null): Promise<void> {
    const code = await store.roomCodeFor(connectionId);
    if (!code) return;
    const stored = await store.loadRoom(code, now());
    // Everyone was told when it closed, but the message may not have arrived.
    if (!stored) return void (seat && (await send(connectionId, ROOM_CLOSED)));
    if (memberByConnection(stored.room, connectionId)) return broadcast(stored);
    if (!seat) return;
    // It was told when it lost its seat, but the message may not have arrived.
    const isTaken = memberByToken(stored.room, seat) !== null;
    await send(connectionId, isTaken ? { type: 'replaced' } : REMOVED);
  }

  /**
   * Ties a connection to a room before it gets a seat there, so that it can never have seats in two.
   * Our own screens open a new connection to try another room.
   */
  async function chooseRoom({ connectionId }: Connection, code: string): Promise<void> {
    if (!(await store.bindConnection(connectionId, code, now()))) throw new Refusal('bad-message');
  }

  /**
   * Puts a screen in a seat, and tells whichever screen had it before. `sit` can run more than once,
   * because saving a room can take several tries.
   */
  async function takeSeat(
    connection: Connection,
    save: (sit: (room: Room, member: Member) => Room) => Promise<StoredRoom>,
  ): Promise<void> {
    let replaced: string | null = null;
    const stored = await save((room, member) => {
      const next = sitDown(room, member, connection);
      replaced = next === room ? null : seatOf(room, member).connectionId;
      return next;
    });
    if (replaced) await send(replaced, { type: 'replaced' });
    await confirmSeat(connection, stored);
  }

  /** Tells a screen that it has its seat, or that a newer connection has it. */
  async function confirmSeat({ connectionId }: Connection, stored: StoredRoom): Promise<void> {
    const member = memberByConnection(stored.room, connectionId);
    const token = member && seatOf(stored.room, member).token;
    if (!token) return void (await send(connectionId, { type: 'replaced' }));
    const { code } = stored.room;
    await send(connectionId, { type: 'seated', code, token, role: member.role });
    await broadcast(stored);
  }

  async function create(
    connection: Connection,
    { token, timers }: Extract<ClientMessage, { type: 'create' }>,
  ): Promise<void> {
    // The code follows from the token, so asking twice finds the same room, not a second one. If
    // another show has that code, the TV has to ask with a new token.
    const code = createRoomCode(numbersFrom(token));
    const room = createRoom({
      code,
      timers: resolveTimers(timers),
      host: { token, ...connection },
    });
    const stored = { room, version: 1 };
    await chooseRoom(connection, code);
    if (await store.saveRoom(stored, 0, now())) return confirmSeat(connection, stored);
    await takeSeat(connection, (sit) =>
      changeRoom(code, (existing) => {
        if (existing.host.token !== token) throw new Refusal('code-taken');
        return sit(existing, { role: 'host' });
      }),
    );
  }

  async function join(
    connection: Connection,
    { code, name, token }: Extract<ClientMessage, { type: 'join' }>,
  ): Promise<void> {
    const parsed = parseRoomCode(code);
    if (!parsed) throw new Refusal('no-room');
    await chooseRoom(connection, parsed);
    const id = newId();
    await takeSeat(connection, (sit) =>
      changeRoom(parsed, (room) => {
        // A double tap, or a phone that never heard that it was in, must not take a second seat.
        const known = memberByToken(room, token);
        if (known) return sit(room, known);
        const leaver = leaverByToken(room, token);
        if (leaver) {
          // Sent before they left, and late to arrive.
          const isOld = connection.connectedAt <= seatOf(room, leaver).connectedAt;
          if (isOld) throw new Refusal('lost-seat');
          return sit(room, leaver);
        }
        if (memberByConnection(room, connection.connectionId)) return room;
        return addPlayer(room, { id, token, name, ...connection });
      }),
    );
  }

  async function rejoin(
    connection: Connection,
    { code, token }: Extract<ClientMessage, { type: 'rejoin' }>,
  ): Promise<void> {
    const parsed = parseRoomCode(code);
    if (!parsed) throw new Refusal('lost-seat');
    await chooseRoom(connection, parsed);
    await takeSeat(connection, (sit) =>
      changeOwnRoom(parsed, (room) => {
        const member = memberByToken(room, token);
        if (!member) throw new Refusal('lost-seat');
        return sit(room, member);
      }),
    );
  }

  /** Turns others away before doing any work for them. */
  async function checkHost(connectionId: string): Promise<Room> {
    const { room, member } = await seatedAt(connectionId);
    requireHost(member);
    return room;
  }

  /** The room as it is now, and whose seat this is in it. */
  async function seatedAt(connectionId: string): Promise<{ room: Room; member: Member }> {
    const code = await store.roomCodeFor(connectionId);
    if (!code) throw new Refusal('lost-seat');
    const stored = await store.loadRoom(code, now());
    if (!stored) throw new Refusal('lost-seat', CLOSED);
    return { room: stored.room, member: requireMember(stored.room, connectionId) };
  }

  /** Applies something a seated screen did, and tells everyone if it made a difference. */
  async function play(
    connectionId: string,
    change: (room: Room, member: Member, context: Context) => Room,
    // Read once, so that an answer which arrived in time is not late because saving took a retry.
    context: Context = { now: now(), randomInt },
  ): Promise<void> {
    const code = await store.roomCodeFor(connectionId);
    if (!code) throw new Refusal('lost-seat');
    let changed = false;
    const stored = await changeOwnRoom(code, (room) => {
      const next = change(room, requireMember(room, connectionId), context);
      changed = next !== room;
      return next;
    });
    if (changed) await broadcast(stored);
    // The screen may have been out of step, so show it where things really are.
    else await sendView(stored, requireMember(stored.room, connectionId));
  }

  /** Saves the drawing before the room mentions it, so that nobody asks for one that is not there. */
  async function draw(
    connectionId: string,
    { step, drawing }: Extract<ClientMessage, { type: 'draw' }>,
  ): Promise<void> {
    const context = { now: now(), randomInt };
    const id = newId();
    const add = (room: Room, member: Member) =>
      submitSketch(room, requirePlayer(member), { step, drawing: id }, context);
    const { room, member } = await seatedAt(connectionId);
    // Nothing is kept if it is refused, or if this player has already sent one.
    if (add(room, member) !== room) await store.saveDrawing(room.code, id, drawing, now());
    await play(connectionId, add, context);
  }

  async function sendDrawing(connectionId: string, id: string): Promise<void> {
    const { room, member } = await seatedAt(connectionId);
    const maySee = drawingsIn(viewFor(room, member, now())).includes(id);
    const drawing = maySee ? await store.loadDrawing(room.code, id) : null;
    await send(connectionId, { type: 'drawing', id, drawing });
  }

  async function remove(connectionId: string, playerId: string): Promise<void> {
    let removed: string | null = null;
    await play(connectionId, (room, member, context) => {
      requireHost(member);
      const next = removePlayer(room, playerId, context);
      const player = room.players.find(({ id }) => id === playerId);
      removed = next === room ? null : (player?.connectionId ?? null);
      return next;
    });
    if (removed) await send(removed, REMOVED);
  }

  async function leave(connectionId: string): Promise<void> {
    await play(connectionId, (room, member, context) =>
      leaveShow(room, requirePlayer(member), context),
    );
    await send(connectionId, { type: 'left' });
  }

  async function closeRoom(connectionId: string): Promise<void> {
    const room = await store.removeRoom(await checkHost(connectionId));
    const phones = (room?.players ?? []).flatMap((player) => player.connectionId ?? []);
    const results = await Promise.allSettled([
      send(connectionId, { type: 'left' }),
      ...phones.map((phone) => send(phone, ROOM_CLOSED)),
    ]);
    for (const result of results) {
      if (result.status === 'rejected') console.error('Could not close a screen', result.reason);
    }
  }

  async function receive(
    connection: Connection,
    address: string,
    body: string | undefined,
  ): Promise<void> {
    const { connectionId } = connection;
    const message = parseClientMessage(body);
    if (!message) throw new Refusal('bad-message');
    switch (message.type) {
      case 'ping':
        await store.touchConnection(connectionId, now());
        await send(connectionId, { type: 'pong', id: message.id });
        return checkRoom(connectionId, message.seat);
      case 'create':
        return create(connection, message);
      case 'join':
        return join(connection, message);
      case 'rejoin':
        return rejoin(connection, message);
      case 'choose-game':
        return play(connectionId, (room, member) => {
          requireHost(member);
          return chooseGame(room, message.game);
        });
      case 'start': {
        const current = gameIdOf(await checkHost(connectionId));
        const game = message.game ?? current;
        const pack = await store.loadPrompts(game);
        return play(connectionId, (room, member, context) => {
          requireHost(member);
          // If the game has just been changed, this is not the one that the host saw when they tapped.
          // Nothing starts, and their TV is shown the right one.
          return gameIdOf(room) === game ? startShow(room, pack, context) : room;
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
      case 'shown':
        return play(connectionId, (room, member, context) => {
          requireHost(member);
          return markShown(room, message.step, context);
        });
      case 'end-game':
        return play(connectionId, (room, member) => {
          requireHost(member);
          return endGame(room);
        });
      case 'remove':
        return remove(connectionId, message.player);
      case 'leave':
        return leave(connectionId);
      case 'close-room':
        return closeRoom(connectionId);
      case 'answer':
        return play(connectionId, (room, member, context) =>
          submitAnswer(room, requirePlayer(member), message, context),
        );
      case 'next':
        return play(connectionId, (room, member, context) =>
          leadOn(room, requirePlayer(member), message.step, context),
        );
      case 'draw':
        return draw(connectionId, message);
      case 'get-drawing':
        return sendDrawing(connectionId, message.id);
      case 'vote':
        return play(connectionId, (room, member, context) =>
          submitVote(room, requirePlayer(member), message, context),
        );
      case 'time-up':
        return play(connectionId, (room, _, context) => timeUp(room, message.step, context));
      case 'admin-login':
      case 'admin-prompts':
      case 'admin-save':
      case 'admin-switch':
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
      // The room has expired.
      if (!(error instanceof Refusal)) throw error;
    }
  }

  return async ({ requestContext, body }: SocketEvent): Promise<{ statusCode: number }> => {
    const { connectionId, connectedAt, eventType, identity } = requestContext;
    if (eventType === 'CONNECT') {
      await store.addConnection(connectionId, now());
    } else if (eventType === 'DISCONNECT') {
      await disconnect(connectionId);
    } else {
      try {
        const address = identity?.sourceIp ?? 'unknown';
        await receive({ connectionId, connectedAt }, address, body);
      } catch (error) {
        if (!(error instanceof Refusal)) throw error;
        await send(connectionId, refusal(error));
      }
    }
    return { statusCode: 200 };
  };
}

/**
 * Messages can overtake each other, so an older connection never takes a seat from a newer one. Once
 * the newer one has gone, it may.
 */
function sitDown(room: Room, member: Member, connection: Connection): Room {
  const { connectionId, connectedAt } = seatOf(room, member);
  const isThere = connectionId === connection.connectionId;
  const isNewer = connectionId !== null && connectedAt > connection.connectedAt;
  if (isThere || isNewer) return room;
  // One screen has one seat, so it gives up any other that it had here.
  const other = memberByConnection(room, connection.connectionId);
  return setConnection(other ? setConnection(room, other, null) : room, member, connection);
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

function refusal({ reason, message }: Refusal) {
  return { type: 'refused', reason, message } as const;
}
