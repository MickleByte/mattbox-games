import {
  type Drawing,
  drawingSize,
  MAX_DRAWING_BYTES,
  makeStroke,
  type Point,
} from '@mattbox/game';

/** The line that a finger is drawing now. */
type Line = {
  pointer: number;
  colour: number;
  width: number;
  points: Point[];
  /** When the last point was added, in milliseconds. */
  at: number;
};

export type Pad = { strokes: Drawing; line: Line | null };

type Move = { pointer: number; point: Point; at: number };
export type PadAction =
  | (Move & { type: 'down'; colour: number; width: number })
  | (Move & { type: 'move' })
  /** `point` is where the finger lifted, if the browser knows. */
  | { type: 'up'; pointer: number; point?: Point }
  | { type: 'undo' };

/** Some phones report far more than 60 points a second, which is all that a drawing has room for. */
const POINT_EVERY_MS = 15;
/** In a drawing, for a line without its points. */
const LINE_BYTES = 20;
const POINT_BYTES = 4;
/** With less room than this left, there is no use in starting another line. */
const LEAST_ROOM = 200;

const roomIn = (strokes: Drawing) => MAX_DRAWING_BYTES - drawingSize(strokes);
export const isFull = ({ strokes }: Pad) => roomIn(strokes) < LEAST_ROOM;

/** The drawing so far, with the line still being drawn. */
export const drawingOn = ({ strokes, line }: Pad): Drawing =>
  line ? [...strokes, makeStroke(line.colour, line.width, line.points)] : strokes;

/** One finger draws at a time. Whatever others do, until it lifts, is ignored. */
export function padReducer(pad: Pad, action: PadAction): Pad {
  const { strokes, line } = pad;
  switch (action.type) {
    case 'down': {
      if (line || isFull(pad)) return pad;
      const { pointer, colour, width, point, at } = action;
      return { strokes, line: { pointer, colour, width, points: [point], at } };
    }
    case 'move': {
      const { pointer, point, at } = action;
      if (line?.pointer !== pointer || at - line.at < POINT_EVERY_MS) return pad;
      const next = { ...pad, line: { ...line, points: [...line.points, point], at } };
      const size = LINE_BYTES + (next.line.points.length + 1) * POINT_BYTES;
      return size > roomIn(strokes) ? finish(next) : next;
    }
    case 'up': {
      if (line?.pointer !== action.pointer) return pad;
      const { point } = action;
      if (!point || String(point) === String(line.points.at(-1))) return finish(pad);
      // A quick flick can end before its last move is due. There is always room for one more point.
      return finish({ ...pad, line: { ...line, points: [...line.points, point] } });
    }
    case 'undo':
      return line ? pad : { strokes: strokes.slice(0, -1), line };
  }
}

const finish = (pad: Pad): Pad => ({ strokes: drawingOn(pad), line: null });
