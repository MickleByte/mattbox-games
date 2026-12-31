import { createHash } from 'node:crypto';
import type { RandomInt } from '@mattbox/game';

/** Numbers that look random, but are always the same for the same seed. */
export function numbersFrom(seed: string): RandomInt {
  let count = 0;
  return (max) => {
    const hash = createHash('sha256').update(`${seed} ${count++}`).digest();
    return hash.readUInt32BE() % max;
  };
}
