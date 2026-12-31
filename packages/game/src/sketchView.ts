import { taskFor, turnsIn } from './chain';
import { finishedIn } from './progress';
import type { Room } from './room';
import type { ClocksView, PhaseView } from './view';

/** What a player may see of Sketchy Lines, or the TV if `me` is null. */
export function sketchView(
  room: Room,
  me: string | null,
  { clock }: ClocksView,
  waiting: string[],
): PhaseView {
  const { phase } = room;
  switch (phase.name) {
    case 'sketching':
    case 'captioning': {
      const { chains, turn } = phase;
      const task = me === null ? null : taskFor(chains, turn, me);
      const place = {
        turn: turn + 1,
        of: turnsIn(chains),
        finished: finishedIn(room, waiting),
        ...clock,
      };
      const { line, sketch } = task?.from ?? {};
      const sent = task?.sent ?? false;
      return phase.name === 'sketching'
        ? { name: phase.name, ...place, yours: line ? { line, sent } : null }
        : { name: phase.name, ...place, yours: sketch ? { sketch, sent } : null };
    }
    default:
      throw new Error(`Sketchy Lines has no ${phase.name}`);
  }
}
