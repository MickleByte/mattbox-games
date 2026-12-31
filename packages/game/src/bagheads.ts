import { bagheadsView } from './bagheadsView';
import { cleanText } from './cleanText';
import { dealDeck, type PromptPack, usedAfter } from './deck';
import type { Answer, Game, Vote } from './game';
import { isPlayed, type Matchup, matchupAt, pairUp, scoreMatchup, sideOf } from './matchup';
import type { PhaseNamed } from './phase';
import { after, award, type Context, current, enter } from './progress';
import { shuffle } from './random';
import { Refusal } from './refusal';
import { activePlayers, type Room } from './room';
import { RULES } from './rules';

/** Write the funniest answer. Two go head to head, and everyone else votes. */
export const bagheads: Game = {
  start,
  moveOn,
  waitingFor,
  hidesVotes,
  hasResult: () => true,
  revealMs,
  submitAnswer,
  submitVote,
  view: (room, me, clocks) =>
    bagheadsView(room, me, clocks, { waiting: waitingFor(room), hidesVotes: hidesVotes(room) }),
};

function start(room: Room, pack: PromptPack, context: Context): Room {
  const deck = dealDeck(pack, room.players.length, room.usedPrompts, context.randomInt);
  const ready: Room = {
    ...room,
    deck,
    usedPrompts: usedAfter(room.usedPrompts, [...deck.rounds.flat(), deck.final]),
  };
  return startRound(ready, 1, context);
}

/** How long a result gets on screen, or null when there is none on it. */
function revealMs({ phase, timers }: Room): number | null {
  if (phase.name === 'reveal') return timers.revealSeconds * 1000;
  // There is a lot more to read than in a normal one.
  return phase.name === 'final-reveal' ? timers.revealSeconds * 2000 : null;
}

function submitAnswer(
  room: Room,
  playerId: string,
  { step, prompt, text }: Answer,
  context: Context,
): Room {
  const phase = current(room, step, context, 'answering', 'final-answering');
  const answer = cleanText(text, RULES.maxAnswerLength);
  if (!answer) throw new Refusal('answer-invalid');

  if (phase.name === 'final-answering') {
    if (Object.hasOwn(phase.answers, playerId)) return room;
    const answers = { ...phase.answers, [playerId]: answer };
    return { ...room, phase: { ...phase, answers } };
  }

  const matchup = phase.matchups[prompt];
  const side = matchup ? sideOf(matchup, playerId) : null;
  if (!matchup || side === null) throw new Refusal('bad-message');
  // The first answer counts. A repeat is a double tap, or a message sent again after a drop.
  if (matchup.answers[side] !== null) return room;
  const answers = matchup.answers.with(side, answer) as Matchup['answers'];
  const matchups = phase.matchups.with(prompt, { ...matchup, answers });
  return { ...room, phase: { ...phase, matchups } };
}

function submitVote(room: Room, playerId: string, { step, choice }: Vote, context: Context): Room {
  const phase = current(room, step, context, 'voting', 'final-voting');

  if (phase.name === 'final-voting') {
    const entry = phase.entries[choice];
    if (!entry || entry.author === playerId) throw new Refusal('cannot-vote');
    if (Object.hasOwn(phase.votes, playerId)) return room;
    const votes = { ...phase.votes, [playerId]: choice };
    return { ...room, phase: { ...phase, votes } };
  }

  const matchup = matchupAt(phase);
  if (choice !== 0 && choice !== 1) throw new Refusal('cannot-vote');
  if (sideOf(matchup, playerId) !== null) throw new Refusal('cannot-vote');
  if (Object.hasOwn(matchup.votes, playerId)) return room;
  const votes: Matchup['votes'] = { ...matchup.votes, [playerId]: choice };
  const matchups = phase.matchups.with(phase.index, { ...matchup, votes });
  return { ...room, phase: { ...phase, matchups } };
}

/** Who the show is held up by: players who have not finished answering, or not voted. */
function waitingFor(room: Room): string[] {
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
 * Whether somebody has gone who was dealt into this round, even if they have come back. Then the votes
 * stay hidden and always run their full time. Who the show waits for, or how many votes came in while
 * they were away, would give away what they wrote.
 */
function hidesVotes({ players, phase }: Room): boolean {
  if (phase.name !== 'voting') return false;
  const dealtIn = new Set(phase.matchups.flatMap(({ authors }) => authors));
  return players.some(({ id, gone, returned }) => (gone || returned) && dealtIn.has(id));
}

function moveOn(room: Room, context: Context): Room {
  const { phase } = room;
  switch (phase.name) {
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
    default:
      return room;
  }
}

function startRound(room: Room, round: number, { now, randomInt }: Context): Room {
  const prompts = room.deck?.rounds[round - 1];
  if (!prompts) throw new Error(`No prompts for round ${round}`);
  const playerIds = activePlayers(room).map((player) => player.id);
  const players = room.players.map(({ returned, ...player }) => player);
  return enter(
    { ...room, players },
    {
      name: 'answering',
      round,
      matchups: pairUp(prompts.slice(0, playerIds.length), playerIds, randomInt),
      deadline: after(now, room.timers.answerSeconds),
    },
  );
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
