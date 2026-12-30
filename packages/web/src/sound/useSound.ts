import { useEffect, useRef } from 'react';
import type { EffectName } from './effects';
import { sounds } from './sounds';

/** Plays an effect each time a count goes up, but not for what was already there. */
export function useSoundOnRise(name: EffectName, count: number): void {
  const before = useRef(count);
  useEffect(() => {
    if (count > before.current) sounds.play(name);
    before.current = count;
  }, [name, count]);
}
