import { type COLOURS, type Drawing, GRID, type Point, pointsOf, WIDTHS } from '@mattbox/game';
import { type ComponentProps, memo } from 'react';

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
  const [start, ...rest] = points;
  if (!start) return null;
  // A dot is a line that goes almost nowhere, because some browsers draw nothing at all for nowhere.
  const path = rest.length > 0 ? `L${rest.join(' ')}` : 'h.1';
  return <path d={`M${start}${path}`} stroke={INK_LIST[colour]} strokeWidth={WIDTHS[width]} />;
}

/** Drawings can have hundreds of lines, and only the last one changes while somebody draws. */
const Lines = memo(({ drawing }: { drawing: Drawing }) =>
  drawing.map((stroke, i) => (
    <Line key={i} colour={stroke[0]} width={stroke[1]} points={pointsOf(stroke)} />
  )),
);

type Props = Omit<ComponentProps<'svg'>, 'label'> & { drawing: Drawing; label: string };

/** A drawing, at whatever size its box is. Anything in `children` goes on top. */
export function Sketch({ drawing, label, className = '', children, ...rest }: Props) {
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
      <Lines drawing={drawing} />
      {children}
    </svg>
  );
}
