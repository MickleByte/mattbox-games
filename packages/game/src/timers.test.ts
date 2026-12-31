import { expect, test } from 'vitest';
import { resolveTimers } from './timers';

const DEFAULTS = {
  answerSeconds: 90,
  voteSeconds: 20,
  revealSeconds: 9,
  scoreboardSeconds: 9,
  sketchSeconds: 75,
  captionSeconds: 40,
  linkSeconds: 15,
};

test('uses the normal timers unless asked', () => {
  expect(resolveTimers()).toEqual(DEFAULTS);
});

test('accepts short timers', () => {
  expect(resolveTimers({ answerSeconds: 5, voteSeconds: 3 })).toEqual({
    ...DEFAULTS,
    answerSeconds: 5,
    voteSeconds: 3,
  });
});

test.each([0, -1, 601, Number.NaN, Number.POSITIVE_INFINITY, '5', null])('ignores %j', (value) => {
  expect(resolveTimers({ answerSeconds: value, voteSeconds: value })).toEqual(DEFAULTS);
});
