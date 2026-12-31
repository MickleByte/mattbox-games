import { type COLOURS, type Drawing, GRID, type Point, pointsOf, WIDTHS } from '@mattbox/game';
import { type ComponentProps, memo } from 'react';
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

type LineProps = {
  colour: number;
  width: number;
  points: readonly Point[];
  /** When to start drawing itself, and for how long. Without this, it is just there. */
  timing?: { delay: number; seconds: number } | undefined;
};

export function Line({ colour, width, points, timing }: LineProps) {
  const [start, ...rest] = points;
  if (!start) return null;
  // A dot is a line that goes almost nowhere, because some browsers draw nothing at all for nowhere.
  const path = rest.length > 0 ? `L${rest.join(' ')}` : 'h.1';
  return (
    <path
      d={`M${start}${path}`}
      stroke={INK_LIST[colour]}
      strokeWidth={WIDTHS[width]}
      {...(timing && {
        className: 'draws',
        pathLength: 1,
        style: { animationDelay: `${timing.delay}s`, animationDuration: `${timing.seconds}s` },
      })}
    />
  );
}

/** Drawings can have hundreds of lines, and only the last one changes while somebody draws. */
const Lines = memo(({ drawing, draws }: { drawing: Drawing; draws: boolean }) => {
  const all = drawing.map((stroke) => ({ stroke, points: pointsOf(stroke) }));
  const total = all.reduce((sum, { points }) => sum + points.length, 0);
  let before = 0;
  return all.map(({ stroke: [colour, width], points }, i) => {
    // One line after another, in the order they were made. Longer ones take longer.
    const delay = ARROW_SECONDS + (before / total) * DRAW_SECONDS;
    const seconds = (points.length / total) * DRAW_SECONDS;
    before += points.length;
    const timing = draws ? { delay, seconds } : undefined;
    return <Line key={i} {...{ colour, width, points, timing }} />;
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
      <Lines drawing={drawing} draws={draws} />
      {children}
    </svg>
  );
}
