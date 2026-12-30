import { RULES } from './rules';

export type Timers = { answerSeconds: number; voteSeconds: number };

const MIN_SECONDS = 2;
const MAX_SECONDS = 600;

/** Tests ask for short timers, so a room may choose its own. Nonsense falls back to the default. */
export function resolveTimers(requested: Partial<Record<keyof Timers, unknown>> = {}): Timers {
  const pick = (value: unknown, fallback: number) =>
    typeof value === 'number' && value >= MIN_SECONDS && value <= MAX_SECONDS ? value : fallback;
  return {
    answerSeconds: pick(requested.answerSeconds, RULES.answerSeconds),
    voteSeconds: pick(requested.voteSeconds, RULES.voteSeconds),
  };
}
