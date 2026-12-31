import { type Chain, taskFor, turnsIn } from './chain';
import { finishedIn } from './progress';
import { activePlayers, type Room } from './room';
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
        finished: sitsOut(room, chains, turn) ? null : finishedIn(room, waiting),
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

/** Whether anyone has nothing to work from this turn. */
const sitsOut = (room: Room, chains: Chain[], turn: number) =>
  activePlayers(room).some(({ id }) => !taskFor(chains, turn, id));
