import { useEffect, useState } from 'react';

/** How long the TV and phones hold their breath before a result, as a share of its screen time. */
export const REVEAL_BEATS = [0.1, 0.36];
export const FINAL_REVEAL_BEATS = [0.08, 0.26];
/** The winner's screen has no clock, so its beats are shares of this. */
export const WINNER_MS = 6000;
export const WINNER_BEATS = [0.1, 0.3, 0.6];

/**
 * How much longer phones wait than the TV. The TV may hear of a result later than they do, and must
 * still be the first to show it.
 */
export const PHONES_WAIT_MS = 1500;

export const msUntil = (endsAt: number) => Math.max(0, endsAt - performance.now());

/**
 * Counts off moments in a scene, from when it first appears. `waitMs` puts them all back, but never
 * by so much that a result has no time left on screen.
 */
export function useBeats(beats: number[], lengthMs: number, waitMs = 0): number {
  // Later renders must not move the beats.
  const [times] = useState(() =>
    beats.map((beat) => beat * lengthMs + Math.min(waitMs, 0.3 * lengthMs)),
  );
  const [passed, setPassed] = useState(0);
  useEffect(() => {
    const timers = times.map((time, i) => setTimeout(() => setPassed(i + 1), time));
    return () => timers.forEach(clearTimeout);
  }, [times]);
  return passed;
}
