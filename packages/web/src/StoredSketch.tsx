import type { Drawing } from '@mattbox/game';
import { createContext, useContext } from 'react';
import { Sketch } from './Sketch';

/** The drawings this screen has been sent, by ID. */
export const Drawings = createContext<Record<string, Drawing>>({});

type Props = { id: string; label: string; draws?: boolean };

/** A drawing that a view mentions. Until it gets here, it is a clean sheet. */
export function StoredSketch({ id, label, draws = false }: Props) {
  return <Sketch drawing={useContext(Drawings)[id] ?? []} label={label} draws={draws} />;
}
