import { cleanText } from './cleanText';
import { dealDeck, type PromptPack } from './deck';
import { type Matchup, pairUp, scoreMatchup, sideOf } from './matchup';
import { movesOnAt, type Phase, type PhaseNamed } from './phase';
import { type RandomInt, shuffle } from './random';
import { Refusal } from './refusal';
import { activePlayers, type Room } from './room';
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
  if (room.phase.name !== 'winner') return room;
  return enter({ ...room, deck: null, players: activePlayers(room) }, { name: 'lobby' });
}

/** Moves on without waiting for the clock. */
export function skip(room: Room, step: number, context: Context): Room {
  return step === room.step ? moveOn(room, context) : room;
}

/** How long a result gets on screen, or null when there is none on it. */
export function revealMs({ phase, timers }: Room): number | null {
  if (phase.name === 'reveal') return timers.revealSeconds * 1000;
  // There is a lot more to read than in a normal one.
  return phase.name === 'final-reveal' ? timers.revealSeconds * 2000 : null;
}

/** A result stays up until the TV has shown it, or nobody would see it if the TV dropped out. */
export const awaitsTv = (room: Room) => revealMs(room) !== null && room.shownStep !== room.step;

/** Lets phones have the result that the TV has just revealed. */
export function markShown(room: Room, step: number, { now }: Context): Room {
  if (step !== room.step || room.shownStep === step) return room;
  const { phase } = room;
  const shown = { ...room, shownStep: step };
  if (phase.name !== 'reveal' && phase.name !== 'final-reveal') return shown;
  // If the TV was late with it, there still has to be time to take it in.
  const deadline = Math.max(phase.deadline, now + (revealMs(room) ?? 0) / 2);
  return { ...shown, phase: { ...phase, deadline } };
}

/** Goes straight to the winner, on the scores so far. */
export function endGame(room: Room): Room {
  const isPlaying = room.phase.name !== 'lobby' && room.phase.name !== 'winner';
  return isPlaying ? enter(room, { name: 'winner' }) : room;
}

export function removePlayer(room: Room, playerId: string, context: Context): Room {
  // Once there is a winner, the result stands. They can be removed back in the lobby.
  if (room.phase.name === 'winner') return room;
  if (!activePlayers(room).some(({ id }) => id === playerId)) return room;
  if (room.phase.name === 'lobby') {
    return { ...room, players: room.players.filter(({ id }) => id !== playerId) };
  }
  const removed = { gone: true, connectionId: null, token: null };
  const next: Room = {
    ...room,
    players: room.players.map((player) =>
      player.id === playerId ? { ...player, ...removed } : player,
    ),
  };
  if (!canStart(activePlayers(next).length)) return endGame(next);
  const wasWaiting = waitingFor(room).length > 0;
  return wasWaiting ? moveOnIfReady(next, context) : next;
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
    return moveOnIfReady({ ...room, phase: { ...phase, answers } }, context);
  }

  const matchup = phase.matchups[prompt];
  const side = matchup ? sideOf(matchup, playerId) : null;
  if (!matchup || side === null) throw new Refusal('bad-message');
  // The first answer counts. A repeat is a double tap, or a message sent again after a drop.
  if (matchup.answers[side] !== null) return room;
  const answers = matchup.answers.with(side, answer) as Matchup['answers'];
  const matchups = phase.matchups.with(prompt, { ...matchup, answers });
  return moveOnIfReady({ ...room, phase: { ...phase, matchups } }, context);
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
    return moveOnIfReady({ ...room, phase: { ...phase, votes } }, context);
  }

  const matchup = matchupAt(phase);
  if (choice !== 0 && choice !== 1) throw new Refusal('cannot-vote');
  if (sideOf(matchup, playerId) !== null) throw new Refusal('cannot-vote');
  if (Object.hasOwn(matchup.votes, playerId)) return room;
  const votes: Matchup['votes'] = { ...matchup.votes, [playerId]: choice };
  const matchups = phase.matchups.with(phase.index, { ...matchup, votes });
  return moveOnIfReady({ ...room, phase: { ...phase, matchups } }, context);
}

/** Who the show is held up by: players who have not finished answering, or not voted. */
export function waitingFor(room: Room): string[] {
  const { phase } = room;
  const ids = activePlayers(room).map(({ id }) => id);
  switch (phase.name) {
    case 'answering': {
      const isOwed = (id: string) => (matchup: Matchup) => {
        const side = sideOf(matchup, id);
        return side !== null && matchup.answers[side] === null;
      };
      return ids.filter((id) => phase.matchups.some(isOwed(id)));
    }
    case 'voting': {
      const matchup = matchupAt(phase);
      return ids.filter((id) => sideOf(matchup, id) === null && !Object.hasOwn(matchup.votes, id));
    }
    case 'final-answering':
      return ids.filter((id) => !Object.hasOwn(phase.answers, id));
    case 'final-voting':
      return ids.filter((id) => !Object.hasOwn(phase.votes, id));
    default:
      return [];
  }
}

/**
 * Whether somebody was removed who was dealt into this round. Then the votes stay hidden and always
 * run their full time. Who the show waits for would give away what the removed player wrote.
 */
export function hidesVotes({ players, phase }: Room): boolean {
  if (phase.name !== 'voting') return false;
  const dealtIn = new Set(phase.matchups.flatMap(({ authors }) => authors));
  return players.some(({ id, gone }) => gone && dealtIn.has(id));
}

const moveOnIfReady = (room: Room, context: Context) =>
  waitingFor(room).length === 0 && !hidesVotes(room) ? moveOn(room, context) : room;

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
  if (step !== room.step || !('deadline' in phase) || awaitsTv(room)) return room;
  if (context.now < movesOnAt(phase.name, phase.deadline)) return room;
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
  const playerIds = activePlayers(room).map((player) => player.id);
  return enter(room, {
    name: 'answering',
    round,
    matchups: pairUp(prompts.slice(0, playerIds.length), playerIds, randomInt),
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
