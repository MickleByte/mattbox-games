import { expect, test } from 'vitest';
import { cleanText } from './cleanText';

test.each([
  ['  Jo  ', 'Jo'],
  ['Big\n\tJo', 'Big Jo'],
  ['J\u202eo\u200b', 'Jo'],
  ['Zoë 🎉', 'Zoë 🎉'],
  ['Zoe\u0308', 'Zo\u00eb'],
  ['<b>Jo</b>', '<b>Jo</b>'],
])('cleans %j', (input, expected) => {
  expect(cleanText(input, 12)).toBe(expected);
});

test.each(['', '   ', '\u200b', 'x'.repeat(13)])('refuses %j', (input) => {
  expect(cleanText(input, 12)).toBeNull();
});
