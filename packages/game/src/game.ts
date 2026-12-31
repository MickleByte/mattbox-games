import { bagheads } from './bagheads';
import type { PromptPack } from './deck';
import type { Context } from './progress';
import type { Room } from './room';
import { sketch } from './sketch';
import type { ClocksView, PhaseView } from './view';

export type Answer = { step: number; prompt: number; text: string };
/** `drawing` is the ID of one that is already stored. */
export type Sketch = { step: number; drawing: string };
export type Vote = { step: number; choice: number };

/**
 * The rules of one game. The show around it is the same for all of them: the lobby, the clock, the
 * host's controls and the winner.
 */
export type Game = {
  /** Deals the prompts and enters the first phase. */
  start(room: Room, pack: PromptPack, context: Context): Room;
  /** Leaves the current phase for the next one, whether or not everyone has finished. */
  moveOn(room: Room, context: Context): Room;
  /** The players this phase is held up by. */
  waitingFor(room: Room): string[];
  /**
   * Whether who we are waiting for would give something away. Then nobody is told, and the phase
   * always runs its full time.
   */
  hidesVotes(room: Room): boolean;
  /** The one player who may move this phase on by hand, if there is one. */
  leader?(room: Room): string | null;
  /** Whether there is a result yet. A show that ends before then goes back to the lobby. */
  hasResult(room: Room): boolean;
  /** How long a result gets on screen, or null when there is none on it. */
  revealMs(room: Room): number | null;
  /** These return the same room if there is nothing to change. */
  submitAnswer(room: Room, playerId: string, answer: Answer, context: Context): Room;
  submitSketch?(room: Room, playerId: string, sketch: Sketch, context: Context): Room;
  submitVote(room: Room, playerId: string, vote: Vote, context: Context): Room;
  /** What one player may see, or the TV if `me` is null. */
  view(room: Room, me: string | null, clocks: ClocksView): PhaseView;
};

const GAMES = { bagheads, sketch } satisfies Record<string, Game>;

export type GameId = keyof typeof GAMES;
export const GAME_IDS = Object.keys(GAMES) as GameId[];
export const isGameId = (value: unknown): value is GameId =>
  typeof value === 'string' && Object.hasOwn(GAMES, value);

/** Rooms from before there was a choice do not say which game they are. */
export const gameIdOf = ({ game = 'bagheads' }: Room): GameId => game;
export const gameOf = (room: Room): Game => GAMES[gameIdOf(room)];
