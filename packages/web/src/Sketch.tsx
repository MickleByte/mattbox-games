import {
  type COLOURS,
  type Drawing,
  GRID,
  PAPER,
  type Point,
  pointsOf,
  WIDTHS,
} from '@mattbox/game';
import { type ComponentProps, memo, useId } from 'react';
import { ARROW_SECONDS, DRAW_SECONDS } from './movement';

/** In the same order as the colours in a drawing. */
export const INKS: Record<(typeof COLOURS)[number], string> = {
  black: '#1c1038',
  red: '#e0344b',
  orange: '#ff8a1f',
  yellow: '#ffce3a',
  green: '#2f9e5f',
  blue: '#2f7de0',
  paper: '#fff',
};
const INK_LIST = Object.values(INKS);

type LineProps = { colour: number; width: number; points: readonly Point[] };

export function Line({ colour, width, points }: LineProps) {
  if (points.length === 0) return null;
  return <path d={pathOf(points)} stroke={INK_LIST[colour]} strokeWidth={WIDTHS[width]} />;
}

function pathOf([start, ...rest]: readonly Point[]): string {
  // A dot is a line that goes almost nowhere, because some browsers draw nothing at all for nowhere.
  return `M${start}${rest.length > 0 ? `L${rest.join(' ')}` : 'h.1'}`;
}

/** Drawings can have hundreds of lines, and only the last one changes while somebody draws. */
const Lines = memo(({ drawing }: { drawing: Drawing }) =>
  drawing.map((stroke, i) => (
    <Line key={i} colour={stroke[0]} width={stroke[1]} points={pointsOf(stroke)} />
  )),
);

/**
 * Uncovers a drawing by going over each line in the order they were made. The drawing underneath is
 * the finished one, so what somebody rubbed out is never seen: it could be their name.
 */
const Uncovering = memo(({ drawing }: { drawing: Drawing }) => {
  const inked = drawing
    .filter(([colour]) => colour !== PAPER)
    .map((stroke) => ({ width: stroke[1], points: pointsOf(stroke) }));
  const total = inked.reduce((sum, { points }) => sum + points.length, 0);
  let before = 0;
  return inked.map(({ width, points }, i) => {
    // Longer ones take longer.
    const animationDelay = `${ARROW_SECONDS + (before / total) * DRAW_SECONDS}s`;
    const animationDuration = `${(points.length / total) * DRAW_SECONDS}s`;
    before += points.length;
    return (
      <path
        key={i}
        className="draws"
        d={pathOf(points)}
        pathLength={1}
        stroke="#fff"
        // A little wider than the line, so that its soft edges are not cut off.
        strokeWidth={(WIDTHS[width] ?? 0) + 6}
        style={{ animationDelay, animationDuration }}
      />
    );
  });
});

type Props = Omit<ComponentProps<'svg'>, 'label'> & {
  drawing: Drawing;
  label: string;
  /** Whether it draws itself when it first appears. */
  draws?: boolean;
};

/** A drawing, at whatever size its box is. Anything in `children` goes on top. */
export function Sketch(props: Props) {
  const { drawing, label, draws = false, className = '', children, ...rest } = props;
  const mask = useId();
  return (
    <svg
      className={`sketch ${className}`}
      viewBox={`0 0 ${GRID} ${GRID}`}
      role="img"
      aria-label={label}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...rest}
    >
      {draws && (
        <mask id={mask} maskUnits="userSpaceOnUse" x={0} y={0} width={GRID} height={GRID}>
          <Uncovering drawing={drawing} />
        </mask>
      )}
      <g {...(draws && { mask: `url(#${mask})` })}>
        <Lines drawing={drawing} />
      </g>
      {children}
    </svg>
  );
}
