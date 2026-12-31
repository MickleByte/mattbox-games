import { expect, test } from 'vitest';
import {
  COLOURS,
  type Drawing,
  drawingSize,
  GRID,
  MAX_DRAWING_BYTES,
  makeStroke,
  type Point,
  parseDrawing,
  pointsOf,
  WIDTHS,
} from './drawing';

const dot = makeStroke(0, 1, [[500, 500]]);
const PAPER = COLOURS.indexOf('paper');

/** How far a point is from the nearest part of a line drawn through others. */
function strays([x, y]: Point, line: Point[]): number {
  const gaps = line.slice(1).map(([bx, by], i) => {
    const [ax, ay] = line[i] as Point;
    const steps = Array.from({ length: 101 }, (_, s) => s / 100);
    return Math.min(
      ...steps.map((s) => Math.hypot(ax + (bx - ax) * s - x, ay + (by - ay) * s - y)),
    );
  });
  return Math.min(...gaps);
}

test('a drawing survives being sent', () => {
  const drawing = [
    makeStroke(0, 0, [[0, 0]]),
    makeStroke(COLOURS.length - 1, WIDTHS.length - 1, [
      [GRID, GRID],
      [0, 640],
      [63, 64],
    ]),
  ];
  const received = parseDrawing(JSON.parse(JSON.stringify(drawing)));
  expect(received).toEqual(drawing);
  expect(received?.map(pointsOf)).toEqual([
    [[0, 0]],
    [
      [GRID, GRID],
      [0, 640],
      [63, 64],
    ],
  ]);
});

test('puts points on the grid', () => {
  const stroke = makeStroke(0, 0, [
    [-5, 12.4],
    [1200, 12.6],
  ]);
  expect(pointsOf(stroke)).toEqual([
    [0, 12],
    [GRID, 13],
  ]);
});

test('leaves out points along a straight line', () => {
  const line = Array.from({ length: 200 }, (_, i): Point => [i * 5, i * 5]);
  expect(pointsOf(makeStroke(0, 0, line))).toEqual([
    [0, 0],
    [995, 995],
  ]);
});

test('keeps the far end of a line that doubles back', () => {
  const back: Point[] = [
    [100, 100],
    [900, 100],
    [300, 100],
  ];
  expect(pointsOf(makeStroke(0, 0, back))).toEqual(back);
});

test('keeps the shape of a curve with far fewer points', () => {
  const circle = Array.from({ length: 300 }, (_, i): Point => {
    const angle = (i / 299) * 2 * Math.PI;
    return [Math.round(500 + 400 * Math.cos(angle)), Math.round(500 + 400 * Math.sin(angle))];
  });
  const thinned = pointsOf(makeStroke(0, 0, circle));
  expect(thinned.length).toBeLessThan(60);
  for (const point of circle) expect(strays(point, thinned)).toBeLessThan(2.5);
});

test.each<[string, unknown]>([
  ['nothing', undefined],
  ['no strokes', []],
  ['text', 'drawing'],
  ['an object', { 0: dot, length: 1 }],
  ['a stroke that is not a list', [null]],
  ['a good stroke and a bad one', [dot, 7]],
  ['only the rubber', [[PAPER, 1, 'AAAA']]],
  ['an unknown colour', [[COLOURS.length, 1, 'AAAA']]],
  ['a negative colour', [[-1, 1, 'AAAA']]],
  ['part of a colour', [[0.5, 1, 'AAAA']]],
  ['a colour in words', [['red', 1, 'AAAA']]],
  ['an unknown width', [[0, WIDTHS.length, 'AAAA']]],
  ['no points', [[0, 1]]],
  ['empty points', [[0, 1, '']]],
  ['points in a list', [[0, 1, [[1, 2]]]]],
  ['part of a point', [[0, 1, 'AAA']]],
  ['characters that are not digits', [[0, 1, 'AA<>']]],
  ['a line break after the points', [[0, 1, 'AAAA\n']]],
  ['a point off the grid', [[0, 1, '__AA']]],
  ['anything extra', [[0, 1, 'AAAA', 'more']]],
])('refuses %s', (_, input) => {
  expect(parseDrawing(input)).toBeNull();
});

test('refuses a drawing over the limit, and takes one just under it', () => {
  const room = MAX_DRAWING_BYTES - drawingSize([[0, 1, '']]);
  const points = 'AAAA'.repeat(Math.floor(room / 4));
  expect(parseDrawing([[0, 1, points]])).not.toBeNull();
  expect(parseDrawing([[0, 1, `${points}AAAA`]])).toBeNull();
});

test.each([
  ['one line that never stops', 1],
  ['300 short ones', 300],
])('75 seconds of non-stop scribbling fits, as %s', (_, strokes) => {
  // Big, fast circles, at 60 points a second. They are the hardest thing to thin.
  const scribble = Array.from({ length: 75 * 60 }, (_, i): Point => {
    const angle = (i / 60) * 4 * 2 * Math.PI;
    return [500 + 300 * Math.cos(angle) + (i % 7), 500 + 300 * Math.sin(angle) + (i % 5)];
  });
  const each = scribble.length / strokes;
  const drawing: Drawing = Array.from({ length: strokes }, (_, i) =>
    makeStroke(i % 6, i % 3, scribble.slice(i * each, (i + 1) * each)),
  );
  // The test is no use if thinning makes it easy.
  expect(drawing.flatMap(pointsOf).length).toBeGreaterThan(4000);
  expect(parseDrawing(drawing)).toEqual(drawing);
});
