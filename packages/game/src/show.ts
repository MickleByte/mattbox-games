import { cleanText } from './cleanText';
import { dealDeck, type PromptPack } from './deck';
import { type Matchup, pairUp, scoreMatchup, sideOf } from './matchup';
import { type Phase, type PhaseNamed, settleMsFor } from './phase';
import { type RandomInt, shuffle } from './random';
import { Refusal } from './refusal';
import type { Room } from './room';
import { canStart, RULES } from './rules';

/** Everything the show needs from the outside world. */
export type Context = { now: number; randomInt: RandomInt };

const after = (now: number, seconds: number) => now + seconds * 1000;

function enter(room: Room, phase: Phase): Room {
  return { ...room, phase, step: room.step + 1 };
}

function award(room: Room, points: Map<string, number>): Room {
  return {
    ...room,
    players: room.players.map((player) => ({
      ...player,
      score: player.score + (points.get(player.id) ?? 0),
    })),
  };
}

// ---------- What the host does

export function startShow(room: Room, pack: PromptPack, context: Context): Room {
  if (room.phase.name !== 'lobby') return room;
  if (!canStart(room.players.length)) throw new Refusal('too-few');
  const deck = dealDeck(pack, room.players.length, room.usedPrompts, context.randomInt);
  const dealt = [...deck.rounds.flat(), deck.final];
  const ready: Room = {
    ...room,
    deck,
    usedPrompts: [...room.usedPrompts.filter((prompt) => !dealt.includes(prompt)), ...dealt],
    players: room.players.map((player) => ({ ...player, score: 0 })),
  };
  return startRound(ready, 1, context);
}

/** Back to the lobby with the same players, so that late friends can join too. */
export function playAgain(room: Room): Room {
  return room.phase.name === 'winner' ? enter({ ...room, deck: null }, { name: 'lobby' }) : room;
}

// ---------- What players do

export function submitAnswer(
  room: Room,
  playerId: string,
  { step, prompt, text }: { step: number; prompt: number; text: string },
  context: Context,
): Room {
  const phase = current(room, step, context, 'answering', 'final-answering');
  const answer = cleanText(text, RULES.maxAnswerLength);
  if (!answer) throw new Refusal('answer-invalid');

  if (phase.name === 'final-answering') {
    if (Object.hasOwn(phase.answers, playerId)) return room;
    const answers = { ...phase.answers, [playerId]: answer };
    const next: Room = { ...room, phase: { ...phase, answers } };
    return Object.keys(answers).length === room.players.length ? moveOn(next, context) : next;
  }

  const matchup = phase.matchups[prompt];
  const side = matchup ? sideOf(matchup, playerId) : null;
  if (!matchup || side === null) throw new Refusal('bad-message');
  // The first answer counts. A repeat is a double tap, or a message sent again after a drop.
  if (matchup.answers[side] !== null) return room;
  const answers = matchup.answers.with(side, answer) as Matchup['answers'];
  const matchups = phase.matchups.with(prompt, { ...matchup, answers });
  const next: Room = { ...room, phase: { ...phase, matchups } };
  const finished = matchups.every((each) => !each.answers.includes(null));
  return finished ? moveOn(next, context) : next;
}

export function submitVote(
  room: Room,
  playerId: string,
  { step, choice }: { step: number; choice: number },
  context: Context,
): Room {
  const phase = current(room, step, context, 'voting', 'final-voting');

  if (phase.name === 'final-voting') {
    const entry = phase.entries[choice];
    if (!entry || entry.author === playerId) throw new Refusal('cannot-vote');
    if (Object.hasOwn(phase.votes, playerId)) return room;
    const votes = { ...phase.votes, [playerId]: choice };
    const next: Room = { ...room, phase: { ...phase, votes } };
    return Object.keys(votes).length === room.players.length ? moveOn(next, context) : next;
  }

  const matchup = matchupAt(phase);
  if (choice !== 0 && choice !== 1) throw new Refusal('cannot-vote');
  if (sideOf(matchup, playerId) !== null) throw new Refusal('cannot-vote');
  if (Object.hasOwn(matchup.votes, playerId)) return room;
  const votes: Matchup['votes'] = { ...matchup.votes, [playerId]: choice };
  const matchups = phase.matchups.with(phase.index, { ...matchup, votes });
  const next: Room = { ...room, phase: { ...phase, matchups } };
  return Object.keys(votes).length === votersNeeded(room) ? moveOn(next, context) : next;
}

/** Everyone but the two authors. */
export const votersNeeded = (room: Room) => room.players.length - 2;

/** Checks that a message is for the phase we are in, and that its time is not up. */
function current<N extends Phase['name']>(
  room: Room,
  step: number,
  { now }: Context,
  ...names: N[]
): PhaseNamed<N> {
  const { phase } = room;
  const matches = (names as string[]).includes(phase.name);
  if (step !== room.step || !matches || ('deadline' in phase && now >= phase.deadline)) {
    throw new Refusal('too-late');
  }
  return phase as PhaseNamed<N>;
}

export function matchupAt({ matchups, index }: { matchups: Matchup[]; index: number }): Matchup {
  const matchup = matchups[index];
  if (!matchup) throw new Error(`No matchup ${index}`);
  return matchup;
}

// ---------- What the clock does

/** Any screen may report that time is up. Early, repeated and outdated reports change nothing. */
export function timeUp(room: Room, step: number, context: Context): Room {
  const { phase } = room;
  if (step !== room.step || !('deadline' in phase)) return room;
  if (context.now < phase.deadline + settleMsFor(phase)) return room;
  return moveOn(room, context);
}

function moveOn(room: Room, context: Context): Room {
  const { phase } = room;
  switch (phase.name) {
    case 'lobby':
    case 'winner':
      return room;
    case 'answering':
      return nextMatchup(room, phase, 0, context);
    case 'voting':
      return reveal(room, phase, phase.index, context);
    case 'reveal':
      return nextMatchup(room, phase, phase.index + 1, context);
    case 'scoreboard':
      return phase.round < RULES.normalRounds
        ? startRound(room, phase.round + 1, context)
        : enter(room, {
            name: 'final-answering',
            answers: {},
            deadline: after(context.now, room.timers.answerSeconds),
          });
    case 'final-answering':
      return startFinalVote(room, phase, context);
    case 'final-voting':
      return revealFinal(room, phase, context);
    case 'final-reveal':
      return enter(room, { name: 'winner' });
  }
}

function startRound(room: Room, round: number, { now, randomInt }: Context): Room {
  const prompts = room.deck?.rounds[round - 1];
  if (!prompts) throw new Error(`No prompts for round ${round}`);
  const playerIds = room.players.map((player) => player.id);
  return enter(room, {
    name: 'answering',
    round,
    matchups: pairUp(prompts, playerIds, randomInt),
    deadline: after(now, room.timers.answerSeconds),
  });
}

type RoundSoFar = { round: number; matchups: Matchup[] };

/** Finds the next matchup worth showing. Those with no answers at all are skipped. */
function nextMatchup(
  room: Room,
  { round, matchups }: RoundSoFar,
  from: number,
  context: Context,
): Room {
  const index = matchups.findIndex((matchup, i) => i >= from && isPlayed(matchup));
  if (index === -1) {
    const deadline = after(context.now, room.timers.scoreboardSeconds);
    return enter(room, { name: 'scoreboard', round, deadline });
  }
  const isContest = !matchupAt({ matchups, index }).answers.includes(null);
  if (!isContest) return reveal(room, { round, matchups }, index, context);
  const deadline = after(context.now, room.timers.voteSeconds);
  return enter(room, { name: 'voting', round, matchups, index, deadline });
}

export const isPlayed = ({ answers }: Matchup) => answers.some((answer) => answer !== null);

function reveal(
  room: Room,
  { round, matchups }: RoundSoFar,
  index: number,
  { now }: Context,
): Room {
  const matchup = matchupAt({ matchups, index });
  const results = scoreMatchup(matchup, round);
  const points = new Map(matchup.authors.map((id, side) => [id, results[side]?.points ?? 0]));
  return enter(award(room, points), {
    name: 'reveal',
    round,
    matchups,
    index,
    results,
    deadline: after(now, room.timers.revealSeconds),
  });
}

function startFinalVote(
  room: Room,
  { answers }: PhaseNamed<'final-answering'>,
  context: Context,
): Room {
  const written = Object.entries(answers).map(([author, text]) => ({ author, text }));
  // Shuffled, so the order gives nothing away about who wrote what.
  const entries = shuffle(written, context.randomInt);
  const phase = {
    name: 'final-voting',
    entries,
    votes: {},
    // There is a lot more to read than in a normal vote.
    deadline: after(context.now, room.timers.voteSeconds * 2),
  } as const;
  return entries.length > 1 ? enter(room, phase) : revealFinal(room, phase, context);
}

function revealFinal(
  room: Room,
  { entries, votes }: PhaseNamed<'final-voting'>,
  { now }: Context,
): Room {
  const cast = Object.values(votes);
  const full = RULES.matchupPoints * RULES.finalMultiplier;
  const points = entries.map((_, i) => {
    if (entries.length === 1) return full;
    if (cast.length === 0) return 0;
    return Math.round((cast.filter((vote) => vote === i).length / cast.length) * full);
  });
  return enter(award(room, new Map(entries.map(({ author }, i) => [author, points[i] ?? 0]))), {
    name: 'final-reveal',
    entries,
    votes,
    points,
    deadline: after(now, room.timers.revealSeconds * 2),
  });
}
