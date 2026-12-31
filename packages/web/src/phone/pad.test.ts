import {
  COLOURS,
  drawingSize,
  MAX_DRAWING_BYTES,
  type Point,
  parseDrawing,
  pointsOf,
} from '@mattbox/game';
import { expect, test } from 'vitest';
import { drawingOn, isFull, type Pad, type PadAction, padReducer } from './pad';

const EMPTY: Pad = { strokes: [], line: null };
const play = (actions: PadAction[], pad = EMPTY) => actions.reduce(padReducer, pad);

/** A line through these points, at a rate that keeps them all. */
const line = (points: Point[], pen = { colour: 0, width: 1 }, pointer = 1): PadAction[] => {
  const [first, ...rest] = points as [Point, ...Point[]];
  return [
    { type: 'down', pointer, point: first, at: 0, ...pen },
    ...rest.map((point, i) => ({ type: 'move', pointer, point, at: (i + 1) * 20 }) as const),
    { type: 'up', pointer },
  ];
};
const CORNER: Point[] = [
  [0, 0],
  [100, 0],
  [100, 100],
];

test('a finger draws a line in the colour and width that were picked', () => {
  const { strokes } = play(line(CORNER, { colour: 3, width: 2 }));
  expect(strokes).toHaveLength(1);
  const [stroke] = strokes;
  expect(stroke?.slice(0, 2)).toEqual([3, 2]);
  expect(stroke && pointsOf(stroke)).toEqual(CORNER);
});

test('a tap leaves a dot', () => {
  const { strokes } = play(line([[500, 500]]));
  expect(strokes.map(pointsOf)).toEqual([[[500, 500]]]);
});

test('a quick flick reaches the place where the finger lifts', () => {
  const pen = { colour: 0, width: 1 };
  const down = { type: 'down', pointer: 1, point: [0, 0], at: 0, ...pen } as const;
  const move = { type: 'move', pointer: 1, point: [300, 0], at: 5 } as const;
  const up = { type: 'up', pointer: 1, point: [400, 0] } as const;
  expect(play([down, move, up]).strokes.map(pointsOf)).toEqual([
    [
      [0, 0],
      [400, 0],
    ],
  ]);
  // Another finger that lifts elsewhere is not the end of it.
  expect(play([down, { ...up, pointer: 2 }]).line?.points).toEqual([[0, 0]]);
});

test('a tap that lifts where it landed is still a dot', () => {
  const [down] = line([[500, 500]]) as [PadAction];
  const { strokes } = play([down, { type: 'up', pointer: 1, point: [500, 500] }]);
  expect(strokes.map(pointsOf)).toEqual([[[500, 500]]]);
});

test('rubbing out goes over what is there', () => {
  const paper = COLOURS.indexOf('paper');
  const { strokes } = play([...line(CORNER), ...line(CORNER, { colour: paper, width: 2 })]);
  expect(strokes.map(([colour]) => colour)).toEqual([0, paper]);
});

test('undo takes off the last line, and does nothing on a clean sheet', () => {
  const one = play(line(CORNER));
  const two = play(line([[5, 5]]), one);
  expect(play([{ type: 'undo' }], two).strokes).toEqual(one.strokes);
  expect(play([{ type: 'undo' }, { type: 'undo' }, { type: 'undo' }], two).strokes).toEqual([]);
});

test('a second finger changes nothing, whatever it does', () => {
  const [down, right, bottom, up] = line(CORNER) as [PadAction, PadAction, PadAction, PadAction];
  const other = line(
    [
      [900, 900],
      [800, 800],
    ],
    { colour: 1, width: 0 },
    2,
  ) as [PadAction, PadAction, PadAction];
  const alone = play([down, right, bottom, up]);
  const undo = { type: 'undo' } as const;
  expect(play([down, other[0], right, other[1], undo, bottom, other[2], up])).toEqual(alone);
  // It cannot take over once the first has lifted, either.
  expect(play([down, other[0], right, bottom, up, other[1], other[2]])).toEqual(alone);
});

test('a line still being drawn is part of the drawing', () => {
  const pad = play(line(CORNER).slice(0, -1));
  expect(pad.strokes).toEqual([]);
  expect(drawingOn(pad).map(pointsOf)).toEqual([CORNER]);
});

test('a phone that reports 240 points a second is thinned to about 60', () => {
  const actions: PadAction[] = [
    { type: 'down', pointer: 1, point: [0, 0], at: 0, colour: 0, width: 0 },
  ];
  for (let i = 1; i <= 240; i++) {
    actions.push({ type: 'move', pointer: 1, point: [i, i % 2], at: (i * 1000) / 240 });
  }
  const count = play(actions).line?.points.length;
  expect(count).toBeGreaterThan(50);
  expect(count).toBeLessThan(70);
});

test('a drawing fills up, but can always be sent', () => {
  let pad = EMPTY;
  let lines = 0;
  // Zigzags, which cannot be thinned. Each lifts a little further on, for one more point.
  const zigzag = Array.from({ length: 700 }, (_, i): Point => [i, (i % 2) * 1000]);
  while (!isFull(pad) && lines < 50) {
    const lift = { type: 'up', pointer: 1, point: [900, 500] } as const;
    pad = play([...line(zigzag).slice(0, -1), lift], pad);
    lines++;
  }
  expect(isFull(pad)).toBe(true);
  expect(drawingSize(pad.strokes)).toBeGreaterThan(MAX_DRAWING_BYTES - 200);
  expect(parseDrawing(pad.strokes)).toEqual(pad.strokes);
  // No more fits until something goes.
  expect(play(line(CORNER), pad)).toEqual(pad);
  const roomier = play([{ type: 'undo' }], pad);
  expect(isFull(roomier)).toBe(false);
  expect(play(line(CORNER), roomier).strokes).toHaveLength(pad.strokes.length);
});

test('a drawing made of hundreds of dots can always be sent too', () => {
  let pad = EMPTY;
  for (let i = 0; i < 3000; i++) pad = play(line([[i % 1000, 1]]), pad);
  expect(isFull(pad)).toBe(true);
  expect(parseDrawing(pad.strokes)).toEqual(pad.strokes);
});
