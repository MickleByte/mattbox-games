import { type RandomInt, shuffle } from './random';
import { RULES } from './rules';

export type Side = 0 | 1;

/** One prompt answered by two players. Side 0 is shown as A and side 1 as B. */
export type Matchup = {
  prompt: string;
  authors: [string, string];
  answers: [string | null, string | null];
  /** Player ID to the side they voted for. */
  votes: Record<string, Side>;
};

/**
 * Seats everyone in a random circle and gives each neighbouring pair a prompt, so every player
 * gets two prompts, against two different people.
 */
export function pairUp(
  prompts: readonly string[],
  playerIds: readonly string[],
  randomInt: RandomInt,
): Matchup[] {
  const circle = shuffle(playerIds, randomInt);
  return prompts.map((prompt, i) => {
    const pair = [circle[i], circle[(i + 1) % circle.length]] as [string, string];
    // Otherwise A would always be the same neighbour.
    const authors = randomInt(2) === 0 ? pair : ([pair[1], pair[0]] as [string, string]);
    return { prompt, authors, answers: [null, null], votes: {} };
  });
}

export function sideOf({ authors }: Matchup, playerId: string): Side | null {
  const side = authors.indexOf(playerId);
  return side === 0 || side === 1 ? side : null;
}

export type SideResult = { points: number; sweep: boolean };

/** `round` counts from 1, and multiplies the points. */
export function scoreMatchup({ answers, votes }: Matchup, round: number): [SideResult, SideResult] {
  const cast = Object.values(votes);
  const score = (side: Side): SideResult => {
    if (answers[side] === null) return { points: 0, sweep: false };
    // Nobody gets to vote when there is only one answer. It simply wins.
    if (answers[side === 0 ? 1 : 0] === null) {
      return { points: RULES.matchupPoints * round, sweep: false };
    }
    if (cast.length === 0) return { points: 0, sweep: false };
    const won = cast.filter((vote) => vote === side).length;
    const sweep = won === cast.length && won >= RULES.sweepMinVotes;
    const share = Math.round((won / cast.length) * RULES.matchupPoints);
    return { points: (share + (sweep ? RULES.sweepBonus : 0)) * round, sweep };
  };
  return [score(0), score(1)];
}

export function matchupAt({ matchups, index }: { matchups: Matchup[]; index: number }): Matchup {
  const matchup = matchups[index];
  if (!matchup) throw new Error(`No matchup ${index}`);
  return matchup;
}

export const isPlayed = ({ answers }: Matchup) => answers.some((answer) => answer !== null);
