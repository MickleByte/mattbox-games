import type { Phase, PhaseNamed } from './phase';
import type { RandomInt } from './random';
import { Refusal } from './refusal';
import { activePlayers, type Room } from './room';

/** Everything the show needs from the outside world. */
export type Context = { now: number; randomInt: RandomInt };

export const after = (now: number, seconds: number) => now + seconds * 1000;

export function enter(room: Room, phase: Phase): Room {
  return { ...room, phase, step: room.step + 1 };
}

export function award(room: Room, points: Map<string, number>): Room {
  return {
    ...room,
    players: room.players.map((player) => ({
      ...player,
      score: player.score + (points.get(player.id) ?? 0),
    })),
  };
}

/** Checks that a message is for the phase we are in, and that its time is not up. */
export function current<N extends Phase['name']>(
  room: Room,
  step: number,
  { now }: Context,
  ...names: N[]
): PhaseNamed<N> {
  const { phase } = room;
  const matches = (names as string[]).includes(phase.name);
  if (step !== room.step || !matches || ('deadline' in phase && now >= phase.deadline)) {
    throw new Refusal('too-late');
  }
  return phase as PhaseNamed<N>;
}

/** Everyone still playing whom the show is not waiting for. */
export const finishedIn = (room: Room, waiting: string[]): string[] =>
  activePlayers(room)
    .map(({ id }) => id)
    .filter((id) => !waiting.includes(id));
