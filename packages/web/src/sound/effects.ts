import { ARROW_SECONDS } from '../movement';
import { hiss, type Out, tone } from './synth';

type Effect = (out: Out, at: number, seconds: number) => void;

const chord = (out: Out, at: number, notes: number[], seconds: number, volume: number) => {
  for (const note of notes) tone(out, at, note, seconds, { wave: 'sawtooth', volume });
};

/** `seconds` only matters to effects that fill a gap, such as the drum roll. */
export const effects = {
  join(out, at) {
    tone(out, at, 60, 0.14, { slideTo: 79 });
    tone(out, at + 0.1, 84, 0.25);
  },
  /** A paper bag going on. */
  bag(out, at) {
    for (const gap of [0, 0.05, 0.11]) hiss(out, at + gap, 0.09, 3200, 0.35);
    tone(out, at + 0.14, 67, 0.16, { slideTo: 72 });
  },
  vote: (out, at) => tone(out, at, 76, 0.14, { wave: 'sine', volume: 0.5 }),
  tick(out, at) {
    hiss(out, at, 0.04, 2400, 1);
    tone(out, at, 88, 0.07, { wave: 'square', volume: 0.2 });
  },
  timeUp(out, at) {
    tone(out, at, 55, 0.7, { wave: 'sawtooth', volume: 0.16 });
    tone(out, at, 50, 0.7, { wave: 'sawtooth', volume: 0.16 });
  },
  drumRoll(out, at, seconds) {
    const hits = Math.max(1, Math.floor(seconds * 22));
    for (let i = 0; i < hits; i++) {
      hiss(out, at + (i / hits) * seconds, 0.07, 320, 0.25 + (0.5 * i) / hits);
    }
  },
  reveal(out, at) {
    hiss(out, at, 0.9, 6500, 0.4);
    chord(out, at, [60, 64, 67, 72], 0.6, 0.09);
  },
  sweep(out, at) {
    hiss(out, at, 1.2, 6500, 0.4);
    [60, 64, 67, 72].forEach((note, i) => {
      tone(out, at + i * 0.09, note, 0.2, { wave: 'sawtooth', volume: 0.14 });
    });
    chord(out, at + 0.38, [64, 67, 72, 76], 0.9, 0.09);
  },
  /** An arrow, and something landing at the end of it. */
  pop(out, at) {
    hiss(out, at, ARROW_SECONDS, 1400, 0.25);
    tone(out, at + ARROW_SECONDS, 60, 0.16, { slideTo: 79 });
  },
  /** An arrow, and then a pen going back and forth until time is up. */
  scribble(out, at, seconds) {
    hiss(out, at, ARROW_SECONDS, 1400, 0.25);
    const strokes = Math.max(1, Math.floor((seconds - ARROW_SECONDS) / 0.13));
    for (let i = 0; i < strokes; i++) {
      hiss(out, at + ARROW_SECONDS + i * 0.13, 0.12, i % 2 === 0 ? 4200 : 3300, 0.3);
    }
  },
  /** Over to you: two notes that ask a question. */
  choose(out, at) {
    tone(out, at, 67, 0.16);
    tone(out, at + 0.18, 74, 0.4, { slideTo: 76 });
  },
  scores(out, at) {
    for (let i = 0; i < 8; i++) tone(out, at + i * 0.07, 60 + i * 2, 0.12, { volume: 0.2 });
  },
  step(out, at) {
    hiss(out, at, 0.15, 180, 0.8);
    tone(out, at, 55, 0.3, { slideTo: 60 });
  },
  winner(out, at) {
    hiss(out, at, 1.6, 6500, 0.45);
    [67, 67, 67].forEach((note, i) => {
      chord(out, at + i * 0.14, [note, note + 4], 0.12, 0.1);
    });
    chord(out, at + 0.45, [60, 67, 72, 76], 0.45, 0.09);
    chord(out, at + 0.95, [62, 69, 74, 78], 0.3, 0.09);
    chord(out, at + 1.3, [64, 67, 72, 79, 84], 1.6, 0.08);
  },
} satisfies Record<string, Effect>;

export type EffectName = keyof typeof effects;
