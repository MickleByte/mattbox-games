import { type RandomInt, shuffle } from './random';
import { RULES } from './rules';

/** What one player added to a chain. A sketch is the ID of a stored drawing. */
export type Link = { author: string } & ({ sketch: string } | { line: string });

/** A starting prompt and everything that grew from it. */
export type Chain = {
  prompt: string;
  /** Who has the chain at each turn. The first of them started it. */
  order: string[];
  /** What they added at each turn, or null if nothing came. */
  links: (Link | null)[];
};

/** Turns alternate, starting with a sketch. */
export const isSketchTurn = (turn: number) => turn % 2 === 0;

/**
 * One chain for each player, passed round so that everyone always has one, and nobody has the same
 * one twice.
 */
export function startChains(
  prompts: readonly string[],
  playerIds: readonly string[],
  randomInt: RandomInt,
): Chain[] {
  const circle = shuffle(playerIds, randomInt);
  // Each turn, every chain is this many seats from the player who started it. The distances are
  // all different, and in no order, so a chain does not simply go round the circle.
  const distances = [0, ...shuffle([...circle.keys()].slice(1), randomInt)];
  return circle.map((_, seat) => ({
    prompt: prompts[seat] ?? '',
    order: distances
      .slice(0, RULES.maxTurns)
      .map((distance) => circle[(seat + distance) % circle.length] as string),
    links: [],
  }));
}

export const turnsIn = ([chain]: Chain[]): number => chain?.order.length ?? 0;

/** The newest line before a turn. The starting prompt counts as one. */
export function lineBefore({ prompt, links }: Chain, turn: number): string {
  const link = links.slice(0, turn).findLast((each) => each && 'line' in each);
  return link && 'line' in link ? link.line : prompt;
}

/** The newest sketch before a turn, or null if nobody has sent one yet. */
export function sketchBefore({ links }: Chain, turn: number): string | null {
  const link = links.slice(0, turn).findLast((each) => each && 'sketch' in each);
  return link && 'sketch' in link ? link.sketch : null;
}

/** `index` says which chain it is in. */
type Task = { index: number; from: { line?: string; sketch?: string }; sent: boolean };

/** What a player has to work from at a turn, or null if they have to sit it out. */
export function taskFor(chains: Chain[], turn: number, playerId: string): Task | null {
  const index = chains.findIndex(({ order }) => order[turn] === playerId);
  const chain = chains[index];
  if (!chain) return null;
  const sent = Boolean(chain.links[turn]);
  if (isSketchTurn(turn)) return { index, from: { line: lineBefore(chain, turn) }, sent };
  const sketch = sketchBefore(chain, turn);
  return sketch ? { index, from: { sketch }, sent } : null;
}

/** Adds a link to the chain that a player has at this turn. */
export function addLink(chains: Chain[], index: number, turn: number, link: Link): Chain[] {
  return chains.map((chain, i) =>
    i === index ? { ...chain, links: setAt(chain.links, turn, link) } : chain,
  );
}

export function chainAt({ chains, index }: { chains: Chain[]; index: number }): Chain {
  const chain = chains[index];
  if (!chain) throw new Error(`No chain ${index}`);
  return chain;
}

/** What was added to a chain, in order. A turn that nobody took leaves no gap. */
export const added = ({ links }: Chain): Link[] => links.filter((link) => link !== null);

export const starterOf = ({ order }: Chain): string => order[0] ?? '';

/** What the starter may choose from: places in the list of what was added, less their own. */
export const choicesIn = (chain: Chain): number[] =>
  added(chain).flatMap(({ author }, i) => (author === starterOf(chain) ? [] : [i]));

/** Turns that nobody sent anything for are filled with nulls. */
const setAt = (links: Chain['links'], turn: number, link: Link) =>
  Array.from({ length: Math.max(links.length, turn + 1) }, (_, i) =>
    i === turn ? link : (links[i] ?? null),
  );
