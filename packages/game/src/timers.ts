import { RULES } from './rules';

const TIMER_NAMES = [
  'answerSeconds',
  'voteSeconds',
  'revealSeconds',
  'scoreboardSeconds',
  'sketchSeconds',
  'captionSeconds',
  'linkSeconds',
] as const;

export type Timers = Record<(typeof TIMER_NAMES)[number], number>;

const MIN_SECONDS = 2;
const MAX_SECONDS = 600;

/** Tests ask for short timers, so a room may choose its own. Nonsense falls back to the default. */
export function resolveTimers(requested: Partial<Record<keyof Timers, unknown>> = {}): Timers {
  const pick = (name: keyof Timers): number => {
    const value = requested[name];
    const valid = typeof value === 'number' && value >= MIN_SECONDS && value <= MAX_SECONDS;
    return valid ? value : RULES[name];
  };
  return Object.fromEntries(TIMER_NAMES.map((name) => [name, pick(name)])) as Timers;
}
