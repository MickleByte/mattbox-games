import { type GameId, gameIdOf, gameOf } from './game';
import type { Side } from './matchup';
import { movesOnAt } from './phase';
import { activePlayers, type Member, type Room } from './room';
import { RULES } from './rules';
import { awaitsTv, revealMs } from './show';
import { type Standing, standings } from './standings';

export type PublicPlayer = {
  id: string;
  name: string;
  monster: number;
  connected: boolean;
  /** Removed by the host. Still listed, because an answer of theirs may be on screen. */
  gone: boolean;
};

export type RevealedAnswer = {
  text: string | null;
  author: string;
  voters: string[];
  points: number;
  sweep: boolean;
};

/** Times are sent as lengths, in milliseconds, because screens' own clocks differ. */
type Clock = {
  /** Until the clock on screen reaches zero. */
  remainingMs: number;
  /** Until the show can move on. */
  movesOnInMs: number;
};

/** Without `movesOnInMs`, the show waits for the TV. */
type RevealClock = Pick<Clock, 'remainingMs'> & Partial<Clock>;

/** The clock for this phase. A result that the TV has yet to show needs the second one. */
export type ClocksView = { clock: Clock; revealClock: RevealClock };

type Matchup = { round: number; number: number; of: number; prompt: string };

/** One turn at the chains in Sketchy Lines. `turn` counts from 1. */
type Turn = Clock & {
  turn: number;
  of: number;
  /**
   * How many are in, out of everyone who started the show. It never says who, and does not change
   * when a player is removed. Knowing who missed a turn can give away who made something.
   */
  finished: { in: number; of: number };
};

/** Without who made it, which nobody is told until the starter has picked a favourite. */
export type BoardLink = { sketch: string } | { line: string };

/** One chain, as far as it has got on the TV. */
type Board = {
  /** Which chain this is, counting from 1, of those with something in them. */
  number: number;
  of: number;
  starter: string;
  prompt: string;
  links: BoardLink[];
  /** How many links are still to come. */
  left: number;
};

export type PhaseView =
  | { name: 'lobby' }
  | (Clock & {
      name: 'answering';
      round: number;
      finished: string[];
      /** Only the prompts this player must answer. Empty for the TV. */
      yours: { index: number; prompt: string; answered: boolean }[];
    })
  | (Clock &
      Matchup & {
        name: 'voting';
        answers: [string, string];
        /** Null when the count would give something away. */
        votes: { in: number; needed: number } | null;
        youWroteOne: boolean;
        yourVote: Side | null;
      })
  | (RevealClock & Matchup & { name: 'reveal'; answers: [RevealedAnswer, RevealedAnswer] })
  | (Clock & { name: 'scoreboard'; round: number; standings: Standing[] })
  | (Clock & { name: 'final-answering'; prompt: string; finished: string[] })
  | (Clock & {
      name: 'final-voting';
      prompt: string;
      answers: string[];
      votes: { in: number; needed: number };
      yourAnswer: number | null;
      yourVote: number | null;
    })
  | (RevealClock & { name: 'final-reveal'; prompt: string; answers: RevealedAnswer[] })
  | (Turn & {
      name: 'sketching';
      /** The line to sketch. Null for the TV. */
      yours: { line: string; sent: boolean } | null;
    })
  | (Turn & {
      name: 'captioning';
      /** The ID of the sketch to describe. Null for the TV, and for a player who has none. */
      yours: { sketch: string; sent: boolean } | null;
    })
  | (Clock & Board & { name: 'unrolling' })
  /** `choices` are places in `links`. The starter's own sketch is not one. */
  | (Clock & Board & { name: 'picking'; choices: number[] })
  /** `authors` are in the same order as `links`. */
  | (RevealClock &
      Board & { name: 'favourite'; authors: string[]; pick: number | null; points: number })
  | { name: 'winner'; standings: Standing[] }
  /** What phones get instead of a result that the TV is still building up to. */
  | { name: 'suspense' };

export type RoomView = {
  code: string;
  game: GameId;
  you: Member;
  step: number;
  hostConnected: boolean;
  players: PublicPlayer[];
  phase: PhaseView;
};

/** What one screen may see. Tokens, connections and unrevealed authors never leave the backend. */
export function viewFor(room: Room, member: Member, now: number): RoomView {
  return {
    code: room.code,
    game: gameIdOf(room),
    you: member,
    step: room.step,
    hostConnected: room.host.connectionId !== null,
    players: room.players.map(({ id, name, monster, connectionId, gone = false }) => ({
      id,
      name,
      monster,
      connected: connectionId !== null,
      gone,
    })),
    phase: phaseView(room, member.role === 'player' ? member.id : null, now),
  };
}

function phaseView(room: Room, me: string | null, now: number): PhaseView {
  const { phase } = room;
  if (phase.name === 'lobby') return { name: 'lobby' };
  const isResult = phase.name === 'winner' || revealMs(room) !== null;
  if (isResult && me !== null && room.shownStep !== room.step) return { name: 'suspense' };
  if (phase.name === 'winner') {
    return { name: 'winner', standings: standings(activePlayers(room)) };
  }
  const clock: Clock = {
    remainingMs: Math.max(0, phase.deadline - now - RULES.graceMs),
    movesOnInMs: Math.max(0, movesOnAt(phase.name, phase.deadline) - now),
  };
  /** Until the TV has shown a result, it has the full time for it, however late it is. */
  const revealClock: RevealClock = awaitsTv(room)
    ? { remainingMs: Math.max(0, (revealMs(room) ?? 0) - RULES.graceMs) }
    : clock;
  return gameOf(room).view(room, me, { clock, revealClock });
}

/** The IDs of the drawings in a view, which are the only ones that its screen may have. */
export function drawingsIn({ phase }: RoomView): string[] {
  const yours = 'yours' in phase && phase.yours && 'sketch' in phase.yours ? [phase.yours] : [];
  const links = 'links' in phase ? phase.links : [];
  return [...yours, ...links].flatMap((each) => ('sketch' in each ? [each.sketch] : []));
}
