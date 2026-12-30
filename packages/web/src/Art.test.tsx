import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { RULES } from '@mattbox/game';
import { expect, test } from 'vitest';
import { MONSTERS } from './Art';

const artFile = (name: string) => join(import.meta.dirname, `../public/art/${name}.svg`);

test('there is a monster for every seat', () => {
  expect(MONSTERS).toHaveLength(RULES.maxPlayers);
});

test.each(MONSTERS)('%s has artwork for every mood', (monster) => {
  for (const mood of ['calm', 'happy', 'sad']) {
    expect(existsSync(artFile(`${monster}-${mood}`))).toBe(true);
  }
});
