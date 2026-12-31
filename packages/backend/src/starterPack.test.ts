import { expect, test } from 'vitest';
import { STARTER_PACK } from './starterPack';

const { normal, final } = STARTER_PACK;
const all = [...normal, ...final];

test('there are plenty of prompts', () => {
  expect(normal.length).toBeGreaterThanOrEqual(150);
  expect(final.length).toBeGreaterThanOrEqual(20);
});

test('no prompt appears twice', () => {
  const plain = all.map((prompt) => prompt.toLowerCase().replace(/[^a-z0-9]/g, ''));
  expect(plain.filter((prompt, i) => plain.indexOf(prompt) !== i)).toEqual([]);
});

test('every prompt is tidy and short enough for the sign', () => {
  const untidy = all.filter(
    (prompt) => prompt !== prompt.trim() || prompt.length < 10 || prompt.length > 70,
  );
  expect(untidy).toEqual([]);
});
