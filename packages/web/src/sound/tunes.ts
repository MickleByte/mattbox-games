import { hiss, type Out, tone } from './synth';

/** [beat within the bar, note] */
type Note = [number, number];
type Bar = { bass: [number, number]; chord: number[]; melody: Note[] };
export type Tune = { beatsPerMinute: number; bars: Bar[]; ticks?: boolean };

const BEATS = 4;
/** The off-beat of a swung pair, two thirds of the way through. */
const SWING = 2 / 3;

const C = { bass: [48, 43], chord: [64, 67, 72] } satisfies Partial<Bar>;
const A7 = { bass: [45, 52], chord: [61, 67, 69] } satisfies Partial<Bar>;
const D7 = { bass: [50, 45], chord: [60, 66, 69] } satisfies Partial<Bar>;
const G7 = { bass: [43, 50], chord: [59, 65, 67] } satisfies Partial<Bar>;
const Am = { bass: [45, 52], chord: [60, 64, 69] } satisfies Partial<Bar>;
const Dm = { bass: [50, 45], chord: [62, 65, 69] } satisfies Partial<Bar>;
const F = { bass: [53, 48], chord: [65, 69, 72] } satisfies Partial<Bar>;
const E7 = { bass: [52, 47], chord: [62, 64, 68] } satisfies Partial<Bar>;

const bar = (harmony: Omit<Bar, 'melody'>, ...melody: Note[]): Bar => ({ ...harmony, melody });

/** All written for this game. */
export const tunes = {
  /** The house band, warming up while people join. */
  lobby: {
    beatsPerMinute: 126,
    bars: [
      bar(C, [0, 72], [SWING, 76], [1, 79], [2, 76], [3, 79]),
      bar(A7, [0, 81], [SWING, 79], [1, 76], [2, 73], [3, 76]),
      bar(D7, [0, 78], [SWING, 74], [1, 69], [2, 74], [3, 78]),
      bar(G7, [0, 77], [SWING, 74], [1, 71], [2, 67]),
      bar(C, [0, 72], [SWING, 76], [1, 79], [2, 84], [3, 79]),
      bar(A7, [0, 81], [SWING, 82], [1, 81], [2, 79], [3, 76]),
      bar(D7, [0, 74], [SWING, 78], [1, 81], [2, 79], [2 + SWING, 77], [3, 74]),
      bar(C, [0, 72], [1, 67], [2, 72]),
    ],
  },
  /** Tiptoeing about while everyone thinks. */
  writing: {
    beatsPerMinute: 100,
    ticks: true,
    bars: [
      bar(Am, [0, 69], [1, 72], [2 + SWING, 71]),
      bar(Am),
      bar(Dm, [0, 74], [1, 77], [2 + SWING, 76]),
      bar(Am),
      bar(E7, [0, 76], [1, 80], [2 + SWING, 74]),
      bar(Am, [0, 72], [1, 69]),
      bar(E7, [0, 71], [SWING, 74], [1, 71]),
      bar(Am, [0, 69]),
    ],
  },
  /** Busy pens, and nobody quite sure what they are doing. */
  sketching: {
    beatsPerMinute: 116,
    ticks: true,
    bars: [
      bar(C, [0, 76], [SWING, 72], [2, 76], [2 + SWING, 72]),
      bar(F, [0, 77], [1, 81], [2, 77]),
      bar(C, [0, 76], [SWING, 72], [2, 79]),
      bar(G7, [0, 74], [1, 71], [2, 67]),
      bar(C, [0, 76], [SWING, 72], [2, 76], [2 + SWING, 79]),
      bar(F, [0, 81], [1, 77], [2, 72]),
      bar(G7, [0, 71], [SWING, 74], [1, 77], [2, 74]),
      bar(C, [0, 72], [2, 67]),
    ],
  },
  /** A guide showing people round a very odd gallery. */
  gallery: {
    beatsPerMinute: 84,
    bars: [
      bar(Dm, [0, 69], [1 + SWING, 74]),
      bar(A7, [0, 73], [2, 76]),
      bar(Dm, [0, 77], [1 + SWING, 76], [2 + SWING, 74]),
      bar(Dm),
      bar(F, [0, 72], [1 + SWING, 77]),
      bar(C, [0, 76], [2, 72]),
      bar(A7, [0, 73], [1 + SWING, 76], [2 + SWING, 79]),
      bar(Dm, [0, 74]),
    ],
  },
} satisfies Record<string, Tune>;

export type TuneName = keyof typeof tunes;

export const barSeconds = ({ beatsPerMinute }: Tune) => (BEATS * 60) / beatsPerMinute;

/** Plays one bar of a tune, starting at `at`. */
export function playBar(out: Out, tune: Tune, index: number, at: number): void {
  const now = tune.bars[index % tune.bars.length];
  if (!now) return;
  const beat = barSeconds(tune) / BEATS;
  const [first, second] = now.bass;
  tone(out, at, first, beat * 0.9, { volume: 0.4 });
  tone(out, at + beat * 2, second, beat * 0.9, { volume: 0.36 });
  for (const pah of [1, 3]) {
    for (const note of now.chord) {
      tone(out, at + beat * pah, note, beat * 0.35, { wave: 'square', volume: 0.035 });
    }
  }
  for (const [when, note] of now.melody) {
    tone(out, at + beat * when, note, beat * 0.8, { wave: 'triangle', volume: 0.17 });
  }
  if (tune.ticks) for (let i = 0; i < BEATS; i++) hiss(out, at + beat * i, 0.025, 3000, 0.16);
}
