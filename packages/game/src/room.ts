import { cleanText, INVISIBLE } from './cleanText';
import type { Deck } from './deck';
import type { GameId } from './game';
import type { Phase } from './phase';
import { Refusal } from './refusal';
import { RULES } from './rules';
import type { Timers } from './timers';

/** A screen that belongs to the room. The token proves who it is when it comes back. */
type Seat = {
  /** Null once the player is removed, which no message can match, in this version or an older one. */
  token: string | null;
  connectionId: string | null;
  /** When the latest connection was made. A message from an older one must not take the seat back. */
  connectedAt: number;
};

export type Connection = { connectionId: string; connectedAt: number };

export type Player = Seat & {
  id: string;
  name: string;
  monster: number;
  score: number;
  /** Out of the show, but kept until it ends, because their answers may still be shown. */
  gone?: boolean;
  /**
   * Went by choice, so they may come back while the show is on. Someone who goes once there is a
   * winner is not `gone`, because the result stands.
   */
  left?: boolean;
  /** Left and came back. Bagheads forgets it at the start of a round. */
  returned?: boolean;
};

export type Room = {
  code: string;
  /** Missing from rooms made before there was a choice, which are all Bagheads. */
  game?: GameId;
  timers: Timers;
  host: Seat;
  players: Player[];
  phase: Phase;
  /** Rises each time the phase changes, so a message meant for an earlier one can be spotted. */
  step: number;
  /** The step whose result the TV has finished revealing. Until then, phones are not told it. */
  shownStep?: number;
  /** What Bagheads has dealt. Null in the lobby. */
  deck: Deck | null;
  usedPrompts: string[];
};

export type Member = { role: 'host' } | { role: 'player'; id: string };

export const activePlayers = (room: Room) => room.players.filter(({ gone }) => !gone);

export function createRoom(room: Pick<Room, 'code' | 'timers' | 'host'>): Room {
  return {
    ...room,
    game: 'bagheads',
    players: [],
    phase: { name: 'lobby' },
    step: 0,
    deck: null,
    usedPrompts: [],
  };
}

export function memberByConnection(room: Room, connectionId: string): Member | null {
  if (room.host.connectionId === connectionId) return { role: 'host' };
  const player = activePlayers(room).find((p) => p.connectionId === connectionId);
  return player ? { role: 'player', id: player.id } : null;
}

export function memberByToken(room: Room, token: string): Member | null {
  if (room.host.token === token) return { role: 'host' };
  const player = activePlayers(room).find((p) => p.token === token && !p.left);
  return player ? { role: 'player', id: player.id } : null;
}

/**
 * Someone who left, and may come back. Someone who was removed has no token to find, and once there is
 * a winner, the score of someone who was not there for it could change who that is.
 */
export function leaverByToken(room: Room, token: string): Member | null {
  const candidates = room.phase.name === 'winner' ? activePlayers(room) : room.players;
  const player = candidates.find((p) => p.token === token && p.left);
  return player ? { role: 'player', id: player.id } : null;
}

export function seatOf(room: Room, member: Member): Seat {
  const seat =
    member.role === 'host' ? room.host : room.players.find((player) => player.id === member.id);
  if (!seat) throw new Refusal('lost-seat');
  return seat;
}

export function addPlayer(
  room: Room,
  { name, ...seat }: Seat & { id: string; name: string },
): Room {
  if (room.phase.name !== 'lobby') throw new Refusal('in-progress');
  if (room.players.length >= RULES.maxPlayers) throw new Refusal('room-full');
  const cleanName = cleanText(name, RULES.maxNameLength);
  if (!cleanName) throw new Refusal('name-invalid');
  if (room.players.some((player) => looks(player.name) === looks(cleanName))) {
    throw new Refusal('name-taken');
  }

  const taken = new Set(room.players.map((player) => player.monster));
  let monster = 0;
  while (taken.has(monster)) monster++;
  return { ...room, players: [...room.players, { ...seat, name: cleanName, monster, score: 0 }] };
}

/** Two names with the same result cannot be told apart on screen. */
const looks = (name: string) =>
  name
    .normalize('NFKC')
    .replace(INVISIBLE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('en')
    // Again, because an invisible character can keep a letter and its accent apart.
    .normalize('NFKC');

/**
 * Points a seat at a new connection, or at none when its screen has gone. A player who had left is
 * back in the show.
 */
export function setConnection(room: Room, member: Member, connection: Connection | null): Room {
  const change = connection ?? { connectionId: null };
  if (member.role === 'host') return { ...room, host: { ...room.host, ...change } };
  return {
    ...room,
    players: room.players.map((player) =>
      player.id === member.id ? { ...(connection ? isBack(player) : player), ...change } : player,
    ),
  };
}

const isBack = ({ gone, left, ...player }: Player): Player =>
  left ? { ...player, returned: true } : player;
