import type { PromptPack } from './deck';
import { movesOnAt, type Phase, type PhaseNamed } from './phase';
import type { Context } from './progress';
import type { RandomInt } from './random';
import { addPlayer, createRoom, type Room } from './room';
import {
  awaitsTv,
  markShown,
  startShow,
  submitAnswer,
  submitSketch,
  timeUp,
  waitingFor,
} from './show';
import { resolveTimers } from './timers';

/** Repeatable "randomness", so a failing test fails the same way every time. */
export function seededRandom(seed: number): RandomInt {
  let state = seed;
  return (max) => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return Math.floor((state / 2147483648) * max);
  };
}

export const PACK: PromptPack = {
  normal: Array.from({ length: 60 }, (_, i) => `Prompt ${i}`),
  final: Array.from({ length: 5 }, (_, i) => `Final ${i}`),
};

export const context = (now = 0, seed = 1): Context => ({ now, randomInt: seededRandom(seed) });

/** A room in the lobby with players p0, p1 and so on. */
export function lobbyOf(count: number): Room {
  const host = { token: 'host-secret', connectionId: 'tv', connectedAt: 0 };
  let room = createRoom({ code: 'KVTR', timers: resolveTimers(), host });
  for (let i = 0; i < count; i++) {
    const seat = { token: `secret-${i}`, connectionId: `phone-${i}`, connectedAt: 0 };
    room = addPlayer(room, { ...seat, id: `p${i}`, name: `Player ${i}` });
  }
  return room;
}

export const startedWith = (count: number, seed = 1) =>
  startShow(lobbyOf(count), PACK, context(0, seed));

export function phaseOf<N extends Phase['name']>(room: Room, name: N): PhaseNamed<N> {
  if (room.phase.name !== name) throw new Error(`In ${room.phase.name}, not ${name}`);
  return room.phase as PhaseNamed<N>;
}

/** The two players whose answers are up for a vote. */
export function authorsOnStage(room: Room): string[] {
  const { matchups, index } = phaseOf(room, 'voting');
  return matchups[index]?.authors.slice() ?? [];
}

/** Lets the clock run out on the current phase. */
export function expire(room: Room): Room {
  if (awaitsTv(room)) return expire(markShown(room, room.step, context()));
  if (!('deadline' in room.phase)) throw new Error(`Stuck in ${room.phase.name}`);
  return timeUp(room, room.step, context(movesOnAt(room.phase.name, room.phase.deadline)));
}

/** Sketchy Lines, with everyone at work on their starting prompt. */
export const sketchingWith = (count: number, seed = 1) =>
  startShow({ ...lobbyOf(count), game: 'sketch' }, PACK, context(0, seed));

/** Sends something for one player, whichever kind of turn it is. It says who made it, and when. */
export function takeTurn(room: Room, id: string): Room {
  const { phase, step } = room;
  return phase.name === 'sketching'
    ? submitSketch(room, id, { step, drawing: `sketch-${id}-${phase.turn}` }, context())
    : submitAnswer(
        room,
        id,
        { step, prompt: 0, text: `Line ${id} ${phaseOf(room, 'captioning').turn}` },
        context(),
      );
}

/** Everyone who still has something to do does it, except for some. */
export function takeTurns(room: Room, { except = [] }: { except?: string[] } = {}): Room {
  const busy = waitingFor(room).filter((id) => !except.includes(id));
  const next = busy.reduce(takeTurn, room);
  return next.step === room.step ? expire(next) : next;
}
