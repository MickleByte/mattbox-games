import type { PromptPack } from './deck';
import { type Answer, type GameId, gameOf, type Sketch, type Vote } from './game';
import { movesOnAt } from './phase';
import { type Context, enter } from './progress';
import { Refusal } from './refusal';
import { activePlayers, type Player, type Room } from './room';
import { canStart } from './rules';

// The running of a show, whichever game it is.

export const waitingFor = (room: Room): string[] => gameOf(room).waitingFor(room);
export const hidesVotes = (room: Room): boolean => gameOf(room).hidesVotes(room);
export const revealMs = (room: Room): number | null => gameOf(room).revealMs(room);

// ---------- What the host does

/** Players stay, whichever game it is. Too late once the show is on. */
export const chooseGame = (room: Room, game: GameId): Room =>
  room.phase.name === 'lobby' && room.game !== game ? { ...room, game } : room;

export function startShow(room: Room, pack: PromptPack, context: Context): Room {
  if (room.phase.name !== 'lobby') return room;
  if (!canStart(room.players.length)) throw new Refusal('too-few');
  const players = room.players.map((player) => ({ ...player, score: 0 }));
  return gameOf(room).start({ ...room, players }, pack, context);
}

/** Back to the lobby with the same players, so that late friends can join too. */
export const playAgain = (room: Room): Room =>
  room.phase.name === 'winner' ? backToLobby(room) : room;

const backToLobby = (room: Room): Room =>
  enter(
    { ...room, deck: null, players: activePlayers(room).filter(({ left }) => !left) },
    { name: 'lobby' },
  );

/** Moves on without waiting for the clock. */
export function skip(room: Room, step: number, context: Context): Room {
  return step === room.step ? moveOn(room, context) : room;
}

/** A result stays up until the TV has shown it, or nobody would see it if the TV dropped out. */
export const awaitsTv = (room: Room) => revealMs(room) !== null && room.shownStep !== room.step;

/** Lets phones have the result that the TV has just revealed. */
export function markShown(room: Room, step: number, { now }: Context): Room {
  if (step !== room.step || room.shownStep === step) return room;
  const { phase } = room;
  const shown = { ...room, shownStep: step };
  const length = revealMs(room);
  if (length === null || !('deadline' in phase)) return shown;
  // If the TV was late with it, there still has to be time to take it in.
  const deadline = Math.max(phase.deadline, now + length / 2);
  return { ...shown, phase: { ...phase, deadline } };
}

/** Goes straight to the winner, on the scores so far. */
export function endGame(room: Room): Room {
  if (!isPlaying(room)) return room;
  return gameOf(room).hasResult(room) ? enter(room, { name: 'winner' }) : backToLobby(room);
}

const isPlaying = ({ phase }: Room) => phase.name !== 'lobby' && phase.name !== 'winner';

export function removePlayer(room: Room, playerId: string, context: Context): Room {
  // Once there is a winner, the result stands. They can be removed back in the lobby.
  if (room.phase.name === 'winner') return room;
  return takeOut(room, playerId, { gone: true, connectionId: null, token: null }, context);
}

/** The show goes on as if they had been removed, but their token still works, so they can come back. */
export function leaveShow(room: Room, playerId: string, context: Context): Room {
  const left = { left: true, connectionId: null };
  if (room.phase.name === 'winner') return changePlayer(room, playerId, left);
  return takeOut(room, playerId, { ...left, gone: true }, context);
}

const changePlayer = (room: Room, playerId: string, change: Partial<Player>): Room => ({
  ...room,
  players: room.players.map((player) =>
    player.id === playerId ? { ...player, ...change } : player,
  ),
});

function takeOut(room: Room, playerId: string, change: Partial<Player>, context: Context): Room {
  if (!activePlayers(room).some(({ id }) => id === playerId)) return room;
  if (room.phase.name === 'lobby') {
    return { ...room, players: room.players.filter(({ id }) => id !== playerId) };
  }
  const next = changePlayer(room, playerId, change);
  if (!canStart(activePlayers(next).length)) return endGame(next);
  const wasWaiting = waitingFor(room).length > 0;
  return wasWaiting ? moveOnIfReady(next, context) : next;
}

// ---------- What players do

export function submitAnswer(room: Room, playerId: string, answer: Answer, context: Context): Room {
  const next = gameOf(room).submitAnswer(room, playerId, answer, context);
  return next === room ? room : moveOnIfReady(next, context);
}

export function submitSketch(room: Room, playerId: string, sketch: Sketch, context: Context): Room {
  const next = gameOf(room).submitSketch?.(room, playerId, sketch, context);
  if (!next) throw new Refusal('bad-message');
  return next === room ? room : moveOnIfReady(next, context);
}

export function submitVote(room: Room, playerId: string, vote: Vote, context: Context): Room {
  const next = gameOf(room).submitVote(room, playerId, vote, context);
  return next === room ? room : moveOnIfReady(next, context);
}

/** Moves on because the player who runs this phase says so. A repeat does no harm. */
export function leadOn(room: Room, playerId: string, step: number, context: Context): Room {
  if (step !== room.step) return room;
  if (gameOf(room).leader?.(room) !== playerId) throw new Refusal('bad-message');
  return moveOn(room, context);
}

const moveOnIfReady = (room: Room, context: Context) =>
  waitingFor(room).length === 0 && !hidesVotes(room) ? moveOn(room, context) : room;

const moveOn = (room: Room, context: Context) =>
  isPlaying(room) ? gameOf(room).moveOn(room, context) : room;

// ---------- What the clock does

/** Any screen may report that time is up. Early, repeated and outdated reports change nothing. */
export function timeUp(room: Room, step: number, context: Context): Room {
  const { phase } = room;
  if (step !== room.step || !('deadline' in phase) || awaitsTv(room)) return room;
  if (context.now < movesOnAt(phase.name, phase.deadline)) return room;
  return moveOn(room, context);
}
