import { describe, expect, test } from 'vitest';
import { type Matchup, pairUp, scoreMatchup } from './matchup';
import { seededRandom } from './testing';

describe('pairUp', () => {
  const counts = [3, 4, 5, 6, 7, 8];
  test.each(counts)('with %i players, everyone gets two prompts against two people', (count) => {
    const ids = Array.from({ length: count }, (_, i) => `p${i}`);
    for (let seed = 0; seed < 200; seed++) {
      const matchups = pairUp(
        ids.map((id) => `Prompt for ${id}`),
        ids,
        seededRandom(seed),
      );
      expect(matchups).toHaveLength(count);
      for (const id of ids) {
        const mine = matchups.filter(({ authors }) => authors.includes(id));
        expect(mine).toHaveLength(2);
        const opponents = mine.map(({ authors }) => authors.find((author) => author !== id));
        expect(new Set(opponents).size).toBe(2);
        expect(opponents).not.toContain(undefined);
      }
    }
  });
});

describe('scoreMatchup', () => {
  const play = (a: number, b: number, answers: Matchup['answers'] = ['x', 'y'], round = 1) => {
    const sides = [...Array(a).fill(0), ...Array(b).fill(1)];
    const votes = Object.fromEntries(sides.map((side, i) => [`v${i}`, side]));
    const results = scoreMatchup({ prompt: '', authors: ['m', 'n'], answers, votes }, round);
    return results.map(({ points }) => points);
  };

  test.each([
    ['splits points by votes', 3, 1, [750, 250]],
    ['shares a draw', 2, 2, [500, 500]],
    ['rounds thirds', 2, 1, [667, 333]],
    ['adds a bonus for a clean sweep', 2, 0, [1250, 0]],
    ['gives no bonus for sweeping a single vote', 1, 0, [1000, 0]],
    ['gives nothing when nobody votes', 0, 0, [0, 0]],
  ])('%s', (_, a, b, expected) => {
    expect(play(a, b)).toEqual(expected);
  });

  test('round two is worth double, bonus included', () => {
    expect(play(3, 1, ['x', 'y'], 2)).toEqual([1500, 500]);
    expect(play(3, 0, ['x', 'y'], 2)).toEqual([2500, 0]);
  });

  test('a missing answer loses to a submitted one, without a bonus', () => {
    expect(play(0, 0, ['x', null])).toEqual([1000, 0]);
    expect(play(0, 0, [null, 'y'], 2)).toEqual([0, 2000]);
    expect(play(0, 0, [null, null])).toEqual([0, 0]);
  });
});
