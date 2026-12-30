import type { PhaseView, PublicPlayer, RoomView } from '@mattbox/game';

export type PhaseViewNamed<N extends PhaseView['name']> = Extract<PhaseView, { name: N }>;

/** The view while a particular phase is on. */
export type ViewOf<N extends PhaseView['name']> = Omit<RoomView, 'phase'> & {
  phase: PhaseViewNamed<N>;
};

export function isIn<N extends PhaseView['name']>(view: RoomView, name: N): view is ViewOf<N> {
  return view.phase.name === name;
}

export function playerById(players: PublicPlayer[], id: string): PublicPlayer {
  const player = players.find((each) => each.id === id);
  if (!player) throw new Error(`No player ${id}`);
  return player;
}

export const stillIn = (players: PublicPlayer[]) => players.filter(({ gone }) => !gone);

const and = new Intl.ListFormat('en-GB', { type: 'conjunction' });

export const namesOf = (players: PublicPlayer[], ids: string[]) =>
  and.format(ids.map((id) => playerById(players, id).name));

export const points = (value: number) => value.toLocaleString('en-GB');

const PLACES = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth'];

export function place(rank: number, isShared: boolean): string {
  return `${isShared ? 'Joint ' : ''}${isShared ? PLACES[rank - 1]?.toLowerCase() : PLACES[rank - 1]} place`;
}
