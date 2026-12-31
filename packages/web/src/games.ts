import type { GameId } from '@mattbox/game';

export const GAME_INFO: Record<GameId, { name: string; line: string }> = {
  bagheads: {
    name: 'Bagheads',
    line: 'Write the funniest answer. Everyone votes on whose is best.',
  },
  sketch: {
    name: 'Sketchy Lines',
    line: 'Draw it, name it, pass it on. Watch it go horribly wrong.',
  },
};

/** Sketchy Lines is not finished, so a TV only offers it if its link says so: /?try=sketch */
export const offersChoice = () =>
  new URLSearchParams(window.location.search).get('try') === 'sketch';
