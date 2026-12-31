import {
  added,
  addLink,
  type Chain,
  chainAt,
  choicesIn,
  isSketchTurn,
  type Link,
  startChains,
  starterOf,
  taskFor,
  turnsIn,
} from './chain';
import { cleanText } from './cleanText';
import { type PromptPack, pick, usedAfter } from './deck';
import type { Answer, Game, Sketch, Vote } from './game';
import type { Phase, PhaseNamed } from './phase';
import { after, award, type Context, current, enter } from './progress';
import { Refusal } from './refusal';
import { activePlayers, type Room } from './room';
import { RULES } from './rules';
import { sketchView } from './sketchView';
import { resolveTimers } from './timers';

/**
 * Sketchy Lines. Sketch a prompt, pass it on, say what you see, pass it on. Then see where it went.
 */
export const sketch: Game = {
  start,
  moveOn,
  waitingFor,
  hidesVotes: () => false,
  leader: (room) => (room.phase.name === 'unrolling' ? starterIn(room, room.phase) : null),
  hasResult: ({ phase }) => !isMaking(phase),
  revealMs: ({ phase, timers }) =>
    phase.name === 'favourite' ? timers.revealSeconds * 1000 : null,
  submitAnswer,
  submitSketch,
  submitVote,
  view: (room, me, clocks) => sketchView(room, me, clocks, waitingFor(room)),
};

type Making = PhaseNamed<'sketching' | 'captioning'>;
type Showing = { chains: Chain[]; index: number };

const isMaking = (phase: Phase): phase is Making =>
  phase.name === 'sketching' || phase.name === 'captioning';

function start(room: Room, pack: PromptPack, context: Context): Room {
  const used = new Set(room.usedPrompts);
  const prompts = pick(pack.normal, room.players.length, used, context.randomInt);
  const ids = room.players.map(({ id }) => id);
  const ready: Room = {
    ...room,
    // A room from before this game has no timers for it.
    timers: resolveTimers(room.timers),
    usedPrompts: usedAfter(room.usedPrompts, prompts),
  };
  return startTurn(ready, startChains(prompts, ids, context.randomInt), 0, context);
}

function startTurn(room: Room, chains: Making['chains'], turn: number, context: Context): Room {
  if (turn >= turnsIn(chains)) return showChain(room, chains, 0, context);
  const { sketchSeconds, captionSeconds } = room.timers;
  const [name, seconds] = isSketchTurn(turn)
    ? (['sketching', sketchSeconds] as const)
    : (['captioning', captionSeconds] as const);
  const next = enter(room, { name, turn, chains, deadline: after(context.now, seconds) });
  // If nobody has anything to work from, there is nothing to wait for.
  return waitingFor(next).length > 0 ? next : startTurn(room, chains, turn + 1, context);
}

function moveOn(room: Room, context: Context): Room {
  const { phase } = room;
  switch (phase.name) {
    case 'sketching':
    case 'captioning':
      return startTurn(room, phase.chains, phase.turn + 1, context);
    case 'unrolling':
      return showNext(room, phase, context);
    case 'picking':
      return showAuthors(room, phase, phase.pick, context);
    case 'favourite':
      return showChain(room, phase.chains, phase.index + 1, context);
    default:
      return room;
  }
}

/** Finds the next chain with something in it, and puts up its prompt and first sketch. */
function showChain(room: Room, chains: Chain[], from: number, { now }: Context): Room {
  const index = chains.findIndex((chain, i) => i >= from && added(chain).length > 0);
  const chain = chains[index];
  if (!chain) return enter(room, { name: 'winner' });
  const shown = chain.links[0] ? 1 : 0;
  const deadline = after(now, room.timers.linkSeconds);
  return enter(room, { name: 'unrolling', chains, index, shown, deadline });
}

function showNext(room: Room, phase: PhaseNamed<'unrolling'>, context: Context): Room {
  const { chains, index, shown } = phase;
  const chain = chainAt(phase);
  if (shown < added(chain).length) {
    const deadline = after(context.now, room.timers.linkSeconds);
    return enter(room, { ...phase, shown: shown + 1, deadline });
  }
  // With only the starter's own sketch, there is nothing to pick and nobody else to name.
  if (choicesIn(chain).length === 0) return showChain(room, chains, index + 1, context);
  if (!starterIn(room, phase)) return showAuthors(room, phase, null, context);
  const deadline = after(context.now, room.timers.voteSeconds);
  return enter(room, { name: 'picking', chains, index, pick: null, deadline });
}

function showAuthors(room: Room, phase: Showing, pick: number | null, { now }: Context): Room {
  const { chains, index } = phase;
  const author = pick === null ? undefined : added(chainAt(phase))[pick]?.author;
  const points = new Map(author ? [[author, RULES.favouritePoints]] : []);
  const deadline = after(now, room.timers.revealSeconds);
  return enter(award(room, points), { name: 'favourite', chains, index, pick, deadline });
}

/** Who started the chain on the TV, or null if they have been removed. */
function starterIn({ players }: Room, phase: Showing): string | null {
  const starter = players.find(({ id }) => id === starterOf(chainAt(phase)));
  return starter && !starter.gone ? starter.id : null;
}

function waitingFor(room: Room): string[] {
  const { phase } = room;
  if (phase.name === 'picking') {
    const starter = phase.pick === null ? starterIn(room, phase) : null;
    return starter ? [starter] : [];
  }
  if (!isMaking(phase)) return [];
  return activePlayers(room)
    .map(({ id }) => id)
    .filter((id) => taskFor(phase.chains, phase.turn, id)?.sent === false);
}

function submitSketch(room: Room, author: string, { step, drawing }: Sketch, context: Context) {
  return submit(room, current(room, step, context, 'sketching'), { author, sketch: drawing });
}

function submitAnswer(room: Room, author: string, { step, text }: Answer, context: Context): Room {
  const phase = current(room, step, context, 'captioning');
  const line = cleanText(text, RULES.maxAnswerLength);
  if (!line) throw new Refusal('answer-invalid');
  return submit(room, phase, { author, line });
}

function submitVote(room: Room, playerId: string, { step, choice }: Vote, context: Context): Room {
  const phase = current(room, step, context, 'picking');
  const mayPick = starterIn(room, phase) === playerId && choicesIn(chainAt(phase)).includes(choice);
  if (!mayPick) throw new Refusal('cannot-vote');
  return { ...room, phase: { ...phase, pick: choice } };
}

function submit(room: Room, phase: Making, link: Link): Room {
  const task = taskFor(phase.chains, phase.turn, link.author);
  if (!task) throw new Refusal('bad-message');
  // The first one counts. A repeat is a double tap, or a message sent again after a drop.
  if (task.sent) return room;
  const chains = addLink(phase.chains, task.index, phase.turn, link);
  return { ...room, phase: { ...phase, chains } };
}
