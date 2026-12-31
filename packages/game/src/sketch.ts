import { addLink, isSketchTurn, type Link, startChains, taskFor, turnsIn } from './chain';
import { cleanText } from './cleanText';
import { type PromptPack, pick, usedAfter } from './deck';
import type { Answer, Game, Sketch } from './game';
import type { PhaseNamed } from './phase';
import { after, type Context, current, enter } from './progress';
import { Refusal } from './refusal';
import { activePlayers, type Room } from './room';
import { RULES } from './rules';
import { sketchView } from './sketchView';
import { resolveTimers } from './timers';

/** Sketchy Lines. Sketch a prompt, pass it on, say what you see, pass it on. */
export const sketch: Game = {
  start,
  moveOn,
  waitingFor,
  hidesVotes: () => false,
  revealMs: () => null,
  submitAnswer,
  submitSketch,
  submitVote: () => {
    throw new Refusal('too-late');
  },
  view: (room, me, clocks) => sketchView(room, me, clocks, waitingFor(room)),
};

type Making = PhaseNamed<'sketching' | 'captioning'>;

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
  if (turn >= turnsIn(chains)) return enter(room, { name: 'winner' });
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
  if (phase.name !== 'sketching' && phase.name !== 'captioning') return room;
  return startTurn(room, phase.chains, phase.turn + 1, context);
}

function waitingFor(room: Room): string[] {
  const { phase } = room;
  if (phase.name !== 'sketching' && phase.name !== 'captioning') return [];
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

function submit(room: Room, phase: Making, link: Link): Room {
  const task = taskFor(phase.chains, phase.turn, link.author);
  if (!task) throw new Refusal('bad-message');
  // The first one counts. A repeat is a double tap, or a message sent again after a drop.
  if (task.sent) return room;
  const chains = addLink(phase.chains, task.index, phase.turn, link);
  return { ...room, phase: { ...phase, chains } };
}
