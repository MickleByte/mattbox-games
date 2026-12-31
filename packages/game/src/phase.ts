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
  | { name: 'winner' };

export type PhaseNamed<N extends Phase['name']> = Extract<Phase, { name: N }>;

/**
 * When the show can move on. An answer counts if it arrives by the deadline and is saved by now.
 * There has to be an end to that wait: once the next thing is on the TV, nothing may change it.
 */
export const movesOnAt = (name: Phase['name'], deadline: number): number =>
  /answering|voting/.test(name) ? deadline + RULES.settleMs : deadline;
