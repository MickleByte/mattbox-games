import { describe, expect, test } from 'vitest';
import { startChains, turnsIn } from './chain';
import { seededRandom } from './testing';

const players = (count: number) => Array.from({ length: count }, (_, i) => `p${i}`);
const prompts = (count: number) => Array.from({ length: count }, (_, i) => `Prompt ${i}`);
const deal = (count: number, seed = 1) =>
  startChains(prompts(count), players(count), seededRandom(seed));

describe.each([3, 4, 5, 6, 7, 8])('with %i players', (count) => {
  const deals = Array.from({ length: 20 }, (_, seed) => deal(count, seed));

  test('each starts one chain, from a prompt of their own', () => {
    for (const chains of deals) {
      expect(chains.map(({ prompt }) => prompt).sort()).toEqual(prompts(count).sort());
      expect(chains.map(({ order }) => order[0]).sort()).toEqual(players(count));
    }
  });

  test('there is a turn for each player, up to five', () => {
    for (const chains of deals) {
      expect(turnsIn(chains)).toBe(Math.min(count, 5));
      for (const { order } of chains) expect(order).toHaveLength(turnsIn(chains));
    }
  });

  test('everyone has a chain at every turn', () => {
    for (const chains of deals) {
      for (let turn = 0; turn < turnsIn(chains); turn++) {
        expect(chains.map(({ order }) => order[turn]).sort()).toEqual(players(count));
      }
    }
  });

  test('nobody has the same chain twice', () => {
    for (const chains of deals) {
      for (const { order } of chains) expect(new Set(order).size).toBe(order.length);
    }
  });
});

test('the passing order changes from game to game', () => {
  const orders = Array.from({ length: 20 }, (_, seed) =>
    deal(6, seed)
      .find(({ order }) => order[0] === 'p0')
      ?.order.join(),
  );
  expect(new Set(orders).size).toBeGreaterThan(10);
});
