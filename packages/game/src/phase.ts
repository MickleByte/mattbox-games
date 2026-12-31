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

/** How long after its deadline a phase ends. Those that wait for nobody end at once. */
export const settleMsFor = ({ name }: { name: Phase['name'] }): number =>
  /answering|voting/.test(name) ? RULES.settleMs : 0;
