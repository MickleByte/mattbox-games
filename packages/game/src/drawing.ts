/** Points sit on a square grid from 0 to this, so a drawing looks the same on every screen. */
export const GRID = 1000;
/** A stroke holds an index into this. `paper` is the rubber: it paints over what is there. */
export const COLOURS = ['black', 'red', 'orange', 'yellow', 'green', 'blue', 'paper'] as const;
/** As a share of the grid. A stroke holds an index into this. */
export const WIDTHS = [8, 20, 48] as const;
/**
 * The largest drawing, as JSON. API Gateway cuts off a phone that sends 32 KB at once. Non-stop
 * drawing at 60 points a second comes to 18 KB in 75 seconds.
 */
export const MAX_DRAWING_BYTES = 24 * 1024;

export type Point = readonly [x: number, y: number];
/**
 * `points` is packed, four characters each, because a scribble has thousands of them. This is a
 * list, not an object, because field names on hundreds of short strokes add up too.
 */
export type Stroke = readonly [colour: number, width: number, points: string];
/** Strokes in the order they were drawn. */
export type Drawing = Stroke[];

/** How far, in grid units, a line may move when points are left out. Too little to see. */
const TOLERANCE = 2;
const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const PACKED = /^(?:[\w-]{4})+$/;
export const PAPER = COLOURS.indexOf('paper');

/** Makes a stroke from where a finger went, leaving out the points that add nothing. */
export function makeStroke(colour: number, width: number, points: readonly Point[]): Stroke {
  const onGrid = points.map(([x, y]): Point => [toGrid(x), toGrid(y)]);
  return [colour, width, thin(onGrid).map(pack).join('')];
}

export function pointsOf([, , points]: Stroke): Point[] {
  return (points.match(/.{4}/g) ?? []).map((p) => [unpack(p.slice(0, 2)), unpack(p.slice(2))]);
}

/** Every character in a drawing is a single byte. */
export const drawingSize = (drawing: Drawing): number => JSON.stringify(drawing).length;

/** Whether there is anything to see, or could be. */
export const hasInk = (drawing: Drawing): boolean => drawing.some(([colour]) => colour !== PAPER);

/** Checks a drawing from a phone. Returns null if it is malformed, too large or has no ink. */
export function parseDrawing(input: unknown): Drawing | null {
  if (!Array.isArray(input)) return null;
  const drawing: Drawing = [];
  for (const item of input) {
    const stroke = parseStroke(item);
    if (!stroke) return null;
    drawing.push(stroke);
  }
  return hasInk(drawing) && drawingSize(drawing) <= MAX_DRAWING_BYTES ? drawing : null;
}

function parseStroke(input: unknown): Stroke | null {
  if (!Array.isArray(input) || input.length !== 3) return null;
  const [colour, width, points]: unknown[] = input;
  if (!isIndex(colour, COLOURS) || !isIndex(width, WIDTHS)) return null;
  if (typeof points !== 'string' || !PACKED.test(points)) return null;
  const stroke: Stroke = [colour, width, points];
  return pointsOf(stroke).every(([x, y]) => x <= GRID && y <= GRID) ? stroke : null;
}

const isIndex = (value: unknown, list: readonly unknown[]): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < list.length;

const toGrid = (value: number) => Math.min(GRID, Math.max(0, Math.round(value)));

const pack = ([x, y]: Point) => digits(x) + digits(y);
const digits = (value: number) => DIGITS.charAt(value >> 6) + DIGITS.charAt(value & 63);
const unpack = (pair: string) =>
  DIGITS.indexOf(pair.charAt(0)) * 64 + DIGITS.indexOf(pair.charAt(1));

/**
 * Keeps the ends of a line and the point furthest from a straight line between them, then does the
 * same for each half, until every point left out is within the tolerance.
 */
function thin(points: Point[]): Point[] {
  const keep = new Set([0, points.length - 1]);
  const spans: [number, number][] = [[0, points.length - 1]];
  for (let span = spans.pop(); span; span = spans.pop()) {
    const [from, to] = span;
    let furthest = TOLERANCE;
    let split = 0;
    for (let i = from + 1; i < to; i++) {
      const away = distance(points[i] as Point, points[from] as Point, points[to] as Point);
      if (away > furthest) {
        furthest = away;
        split = i;
      }
    }
    if (split) {
      keep.add(split);
      spans.push([from, split], [split, to]);
    }
  }
  return points.filter((_, i) => keep.has(i));
}

/** From a point to the nearest part of the line between two others, ends included. */
function distance([x, y]: Point, [ax, ay]: Point, [bx, by]: Point): number {
  const [dx, dy] = [bx - ax, by - ay];
  const length = dx * dx + dy * dy;
  const along = length && Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / length));
  return Math.hypot(x - ax - along * dx, y - ay - along * dy);
}
