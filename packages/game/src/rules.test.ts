import { expect, test } from 'vitest';
import { canStart } from './rules';

test.each([
  [2, false],
  [3, true],
  [8, true],
  [9, false],
])('a game with %i players can start: %s', (players, expected) => {
  expect(canStart(players)).toBe(expected);
});
