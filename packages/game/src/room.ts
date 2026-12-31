import { cleanText } from './cleanText';
import type { RoomView } from './protocol';
import { Refusal } from './refusal';
import { canStart, RULES } from './rules';
import type { Timers } from './timers';

/** A screen that belongs to the room. The token proves who it is when it comes back. */
type Seat = { token: string; connectionId: string | null };

export type Player = Seat & { id: string; name: string; monster: number };

export type Room = {
  code: string;
  timers: Timers;
  host: Seat;
  players: Player[];
  phase: { name: 'lobby' } | { name: 'playing' };
};

export type Member = { role: 'host' } | { role: 'player'; id: string };

export function createRoom(room: Omit<Room, 'players' | 'phase'>): Room {
  return { ...room, players: [], phase: { name: 'lobby' } };
}

export function memberByConnection(room: Room, connectionId: string): Member | null {
  if (room.host.connectionId === connectionId) return { role: 'host' };
  const player = room.players.find((p) => p.connectionId === connectionId);
  return player ? { role: 'player', id: player.id } : null;
}

export function memberByToken(room: Room, token: string): Member | null {
  if (room.host.token === token) return { role: 'host' };
  const player = room.players.find((p) => p.token === token);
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
  return { ...room, players: [...room.players, { ...seat, name: cleanName, monster }] };
}

/** Two names with the same result cannot be told apart on screen. */
const looks = (name: string) =>
  name
    .normalize('NFKC')
    .replace(/\u200c|\u200d|\ufe0f/g, '')
    .toLocaleLowerCase('en');

export function startShow(room: Room): Room {
  if (room.phase.name !== 'lobby') return room;
  if (!canStart(room.players.length)) throw new Refusal('too-few');
  return { ...room, phase: { name: 'playing' } };
}

/** Points a seat at a new connection, or at none when its screen has gone. */
export function setConnection(room: Room, member: Member, connectionId: string | null): Room {
  if (member.role === 'host') return { ...room, host: { ...room.host, connectionId } };
  return {
    ...room,
    players: room.players.map((player) =>
      player.id === member.id ? { ...player, connectionId } : player,
    ),
  };
}

/** What one screen may see. Tokens and connections never leave the backend. */
export function viewFor(room: Room, member: Member): RoomView {
  return {
    code: room.code,
    you: member,
    hostConnected: room.host.connectionId !== null,
    players: room.players.map(({ id, name, monster, connectionId }) => ({
      id,
      name,
      monster,
      connected: connectionId !== null,
    })),
    phase: room.phase,
  };
}
