import { added, type Chain, chainAt, choicesIn, starterOf, taskFor, turnsIn } from './chain';
import { finishedIn } from './progress';
import { activePlayers, type Room } from './room';
import { RULES } from './rules';
import type { BoardLink, ClocksView, PhaseView } from './view';

/** What a player may see of Sketchy Lines, or the TV if `me` is null. */
export function sketchView(
  room: Room,
  me: string | null,
  { clock, revealClock }: ClocksView,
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
    case 'unrolling':
      return { name: 'unrolling', ...board(phase, phase.shown), ...clock };
    case 'picking':
      return { name: 'picking', ...board(phase), choices: choicesIn(chainAt(phase)), ...clock };
    case 'favourite':
      return {
        name: 'favourite',
        ...board(phase),
        authors: added(chainAt(phase)).map(({ author }) => author),
        pick: phase.pick,
        points: phase.pick === null ? 0 : RULES.favouritePoints,
        ...revealClock,
      };
    default:
      throw new Error(`Sketchy Lines has no ${phase.name}`);
  }
}

/** The chain on the TV, with the first few links or all of them. */
function board(phase: { chains: Chain[]; index: number }, shown?: number) {
  const chain = chainAt(phase);
  const links = added(chain);
  const showing = phase.chains.filter((each) => added(each).length > 0);
  return {
    number: showing.indexOf(chain) + 1,
    of: showing.length,
    starter: starterOf(chain),
    prompt: chain.prompt,
    links: links.slice(0, shown).map(anonymous),
    left: shown === undefined ? 0 : links.length - shown,
  };
}

const anonymous = (link: BoardLink): BoardLink =>
  'sketch' in link ? { sketch: link.sketch } : { line: link.line };

/** Whether anyone has nothing to work from this turn. */
const sitsOut = (room: Room, chains: Chain[], turn: number) =>
  activePlayers(room).some(({ id }) => !taskFor(chains, turn, id));
