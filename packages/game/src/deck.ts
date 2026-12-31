import { type RandomInt, shuffle } from './random';
import { RULES } from './rules';

export type PromptPack = { normal: string[]; final: string[] };

/** Every prompt one game will need, dealt before it starts. */
export type Deck = { rounds: string[][]; final: string };

/** Picks prompts this room has not seen. Only when those run out does it repeat any. */
export function pick(
  pool: string[],
  count: number,
  used: Set<string>,
  randomInt: RandomInt,
): string[] {
  const distinct = [...new Set(pool)];
  if (distinct.length < count) throw new Error(`Need ${count} prompts, have ${distinct.length}`);
  const fresh = distinct.filter((prompt) => !used.has(prompt));
  const seen = distinct.filter((prompt) => used.has(prompt));
  return [...shuffle(fresh, randomInt), ...shuffle(seen, randomInt)].slice(0, count);
}

/** Remembers prompts as the latest ones dealt, in case they have to come round again. */
export const usedAfter = (used: string[], dealt: string[]) => [
  ...used.filter((prompt) => !dealt.includes(prompt)),
  ...dealt,
];

export function dealDeck(
  pack: PromptPack,
  playerCount: number,
  usedPrompts: readonly string[],
  randomInt: RandomInt,
): Deck {
  const used = new Set(usedPrompts);
  const [final = ''] = pick(pack.final, 1, used, randomInt);
  // The same prompt may be in both lists.
  const others = pack.normal.filter((prompt) => prompt !== final);
  const normal = pick(others, playerCount * RULES.normalRounds, used, randomInt);
  return {
    rounds: Array.from({ length: RULES.normalRounds }, (_, round) =>
      normal.slice(round * playerCount, (round + 1) * playerCount),
    ),
    final,
  };
}
