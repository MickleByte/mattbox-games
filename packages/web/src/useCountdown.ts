import { useEffect, useState } from 'react';

/** Whole seconds left until `endsAt`, which is on `performance.now()`'s scale. */
export function useCountdown(endsAt: number): number {
  const secondsLeft = () => Math.max(0, Math.ceil((endsAt - performance.now()) / 1000));
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((count) => count + 1), 200);
    return () => clearInterval(timer);
  }, []);
  return secondsLeft();
}
