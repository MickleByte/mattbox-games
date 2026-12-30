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
export type ArtName = `${Monster}-${Mood}` | `bag-${'calm' | 'flat' | 'sad'}` | 'tux' | 'tux-cheer';

/** Decorative unless given a label. Files live in public/art. */
export function Art({ name, label = '' }: { name: ArtName; label?: string }) {
  return <img className="art" src={`/art/${name}.svg`} alt={label} />;
}
