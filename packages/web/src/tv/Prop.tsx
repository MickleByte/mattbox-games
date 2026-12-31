import { Art, type ArtName } from '../Art';

/** Where each drawing's own origin sits within its picture, and how wide the picture is. */
const SHAPES = {
  head: { left: 130, top: 170, width: 280 },
  tux: { left: 160, top: -60, width: 320 },
  'tux-cheer': { left: 160, top: 50, width: 320 },
};

type Props = {
  name: ArtName;
  x: number;
  y: number;
  scale?: number;
  turn?: number;
  className?: string;
};

/** Places a drawing on the 1280x720 stage by the point its neck or centre should be at. */
export function Prop({ name, x, y, scale = 1, turn = 0, className = '' }: Props) {
  const { left, top, width } = SHAPES[name === 'tux' || name === 'tux-cheer' ? name : 'head'];
  return (
    <Art
      name={name}
      className={`prop ${className}`}
      style={{
        left: x - left * scale,
        top: y - top * scale,
        width: width * scale,
        transformOrigin: `${left * scale}px ${top * scale}px`,
        rotate: `${turn}deg`,
      }}
    />
  );
}
