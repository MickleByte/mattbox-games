import { type Drawing, GRID } from '@mattbox/game';
import { createContext, useContext } from 'react';
import { Sketch } from './Sketch';

/** The drawings this screen has been sent, by ID. */
export const Drawings = createContext<Record<string, Drawing>>({});

type Props = { id: string; label: string; draws?: boolean };

/** A drawing that a view mentions. Until it gets here, it says so. */
export function StoredSketch({ id, label, draws = false }: Props) {
  const drawing = useContext(Drawings)[id];
  if (drawing) return <Sketch drawing={drawing} label={label} draws={draws} />;
  return (
    <Sketch drawing={[]} label={`${label}, still loading`}>
      <text className="sketch-loading" x={GRID / 2} y={GRID / 2}>
        Loading…
      </text>
    </Sketch>
  );
}
