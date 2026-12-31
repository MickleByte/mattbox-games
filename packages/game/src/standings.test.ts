import { expect, test } from 'vitest';
import { standings } from './standings';

test('ties share a rank and the next one skips', () => {
  const scores = { a: 5, b: 9, c: 5, d: 1 };
  const players = Object.entries(scores).map(([id, score]) => ({ id, score }));
  expect(standings(players).map(({ id, rank }) => [id, rank])).toEqual([
    ['b', 1],
    ['a', 2],
    ['c', 2],
    ['d', 4],
  ]);
});

test('joint winners are both first', () => {
  const ranks = standings([
    { id: 'a', score: 5 },
    { id: 'b', score: 5 },
  ]).map(({ rank }) => rank);
  expect(ranks).toEqual([1, 1]);
});
