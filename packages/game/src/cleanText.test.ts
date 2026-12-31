import { expect, test } from 'vitest';
import { cleanText } from './cleanText';

test.each([
  ['  Jo  ', 'Jo'],
  ['Big\n\tJo', 'Big Jo'],
  ['J\u202eo\u200b', 'Jo'],
  ['Jo \u200b Smith', 'Jo Smith'],
  ['Jo\u2800\u2800Smith\u2800', 'Jo Smith'],
  ['Zoë 🎉', 'Zoë 🎉'],
  ['J\u00ado', 'Jo'],
  ['👩\u200d🚀', '👩\u200d🚀'],
  ['\u{1f3f4}\u{e0067}\u{e007f}', '\u{1f3f4}\u{e0067}\u{e007f}'],
  ['Zoe\u0308', 'Zo\u00eb'],
  ['<b>Jo</b>', '<b>Jo</b>'],
])('cleans %j', (input, expected) => {
  expect(cleanText(input, 12)).toBe(expected);
});

test.each(['', '   ', '\u200b', '\u200d', '\u3164', '\u2800', ' \u0301', 'x'.repeat(13)])(
  'refuses %j',
  (input) => {
    expect(cleanText(input, 12)).toBeNull();
  },
);
