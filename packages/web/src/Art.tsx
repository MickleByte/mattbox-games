import type { CSSProperties } from 'react';

/** One monster per seat, in joining order. */
export const MONSTERS = [
  'bunny',
  'spike',
  'cyclops',
  'horns',
  'stalks',
  'cloud',
  'chomp',
  'fringe',
] as const;

export type Monster = (typeof MONSTERS)[number];
export type Mood = 'calm' | 'happy' | 'sad';
export type ArtName =
  | `${Monster}-${Mood}`
  | `bag-${'calm' | 'flat' | 'sad'}`
  | `doodle-${'a' | 'b' | 'c'}`
  | 'tux'
  | 'tux-cheer';

type Props = { name: ArtName; label?: string; className?: string; style?: CSSProperties };

/** Decorative unless given a label. Files live in public/art. */
export function Art({ name, label = '', className = '', style }: Props) {
  return <img className={`art ${className}`} src={`/art/${name}.svg`} alt={label} style={style} />;
}

export function monsterArt(monster: number, mood: Mood): ArtName {
  return `${MONSTERS[monster % MONSTERS.length] ?? 'bunny'}-${mood}`;
}
