import { RULES } from '@mattbox/game';
import { expect, test } from 'vitest';
import { SKETCH_PACK } from './sketchPack';
import { STARTER_PACK } from './starterPack';

const { normal, final } = SKETCH_PACK;
const plain = (prompt: string) => prompt.toLowerCase().replace(/[^a-z0-9]/g, '');

test('there are enough prompts for a long party', () => {
  expect(normal.length).toBeGreaterThanOrEqual(60);
  expect(final).toEqual([]);
});

test('no prompt appears twice, or in the other game', () => {
  const all = [...normal, ...STARTER_PACK.normal, ...STARTER_PACK.final].map(plain);
  expect(all.filter((prompt, i) => all.indexOf(prompt) !== i)).toEqual([]);
});

test('every prompt is tidy, and no longer than a line that a player may write', () => {
  const untidy = normal.filter(
    (prompt) =>
      prompt !== prompt.trim() || prompt.length < 10 || prompt.length > RULES.maxAnswerLength,
  );
  expect(untidy).toEqual([]);
});
