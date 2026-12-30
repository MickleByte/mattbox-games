import { expect, test } from 'vitest';
import { dealDeck } from './deck';
import { PACK, seededRandom } from './testing';

test('deals enough different prompts for the whole game', () => {
  const { rounds, final } = dealDeck(PACK, 8, [], seededRandom(1));
  expect(rounds.map((round) => round.length)).toEqual([8, 8]);
  expect(new Set(rounds.flat()).size).toBe(16);
  expect(PACK.final).toContain(final);
});

test('avoids prompts the room has seen', () => {
  const used = PACK.normal.slice(0, 44);
  const dealt = dealDeck(PACK, 8, used, seededRandom(1)).rounds.flat();
  expect(dealt.filter((prompt) => used.includes(prompt))).toEqual([]);
});

test('repeats old prompts, never one within a game, once everything has been used', () => {
  const dealt = dealDeck(PACK, 8, PACK.normal.slice(0, 50), seededRandom(1)).rounds.flat();
  expect(new Set(dealt).size).toBe(16);
  expect(dealt).toEqual(expect.arrayContaining(PACK.normal.slice(50)));
});

test('says so when there are too few prompts', () => {
  expect(() => dealDeck({ ...PACK, normal: ['One'] }, 3, [], seededRandom(1))).toThrow('Need 6');
});

test('never uses one prompt twice in a game, even if it is in both lists', () => {
  const pack = { normal: PACK.normal.slice(0, 7), final: PACK.normal.slice(0, 1) };
  const { rounds, final } = dealDeck(pack, 3, [], seededRandom(1));
  expect(new Set([...rounds.flat(), final]).size).toBe(7);
});
