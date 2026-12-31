import type { Chain } from './chain';
import type { Matchup, SideResult } from './matchup';
import { RULES } from './rules';

export type FinalEntry = { author: string; text: string };

/** Where the show has got to. `deadline` is when it moves on by itself, in epoch milliseconds. */
export type Phase =
  | { name: 'lobby' }
  | { name: 'answering'; round: number; matchups: Matchup[]; deadline: number }
  | { name: 'voting'; round: number; matchups: Matchup[]; index: number; deadline: number }
  | {
      name: 'reveal';
      round: number;
      matchups: Matchup[];
      index: number;
      results: [SideResult, SideResult];
      deadline: number;
    }
  | { name: 'scoreboard'; round: number; deadline: number }
  | { name: 'final-answering'; answers: Record<string, string>; deadline: number }
  /** `votes` maps a player ID to the entry they chose. */
  | {
      name: 'final-voting';
      entries: FinalEntry[];
      votes: Record<string, number>;
      deadline: number;
    }
  | {
      name: 'final-reveal';
      entries: FinalEntry[];
      votes: Record<string, number>;
      points: number[];
      deadline: number;
    }
  /** `turn` counts from 0. */
  | { name: 'sketching'; turn: number; chains: Chain[]; deadline: number }
  | { name: 'captioning'; turn: number; chains: Chain[]; deadline: number }
  /** One chain goes up on the TV, a link at a time. `shown` is how many are up. */
  | { name: 'unrolling'; chains: Chain[]; index: number; shown: number; deadline: number }
  /** `pick` is a place in the list of what was added, or null if nothing has been picked. */
  | {
      name: 'picking';
      chains: Chain[];
      index: number;
      pick: number | null;
      deadline: number;
    }
  | {
      name: 'favourite';
      chains: Chain[];
      index: number;
      pick: number | null;
      deadline: number;
    }
  | { name: 'winner' };

export type PhaseNamed<N extends Phase['name']> = Extract<Phase, { name: N }>;

/**
 * Whether players send things in this phase, so that the show has to wait for the last of them to be
 * saved. Every phase has to say.
 */
const TAKES_INPUT: Record<Phase['name'], boolean> = {
  lobby: false,
  answering: true,
  voting: true,
  reveal: false,
  scoreboard: false,
  'final-answering': true,
  'final-voting': true,
  'final-reveal': false,
  sketching: true,
  captioning: true,
  unrolling: false,
  picking: true,
  favourite: false,
  winner: false,
};

/**
 * When the show can move on. An answer counts if it arrives by the deadline and is saved by now.
 * There has to be an end to that wait: once the next thing is on the TV, nothing may change it.
 */
export const movesOnAt = (name: Phase['name'], deadline: number): number =>
  TAKES_INPUT[name] ? deadline + RULES.settleMs : deadline;
