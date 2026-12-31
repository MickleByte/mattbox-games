import type { Drawing } from './drawing';
import type { GameId } from './game';
import type { Prompt } from './prompts';
import type { RefusalReason } from './refusal';
import type { Member } from './room';
import type { Timers } from './timers';
import type { RoomView } from './view';

/**
 * Messages a screen or phone sends to the backend. `step` is copied from the view the screen was
 * showing, so that a message about an earlier phase does no harm.
 */
export type ClientMessage =
  /** `seat` is the token of the seat this screen thinks it has. The backend tells it if it is wrong. */
  | { type: 'ping'; id: string; seat: string | null }
  /**
   * The screen makes up the token for its own seat. If the answer gets lost, it asks again with the
   * same token and gets the same seat.
   */
  | { type: 'create'; token: string; timers: Partial<Timers> }
  | { type: 'join'; token: string; code: string; name: string }
  | { type: 'rejoin'; code: string; token: string }
  | { type: 'choose-game'; game: GameId }
  /** With the game that the TV is showing. One from before there was a choice does not say. */
  | { type: 'start'; game?: GameId }
  | { type: 'play-again' }
  | { type: 'skip'; step: number }
  | { type: 'end-game' }
  | { type: 'remove'; player: string }
  /** From a player, to give up their seat. */
  | { type: 'leave' }
  /** From the TV, to send everyone away and forget the room. */
  | { type: 'close-room' }
  /** `prompt` is the index from the view. It is ignored in the final, which has only one. */
  | { type: 'answer'; step: number; prompt: number; text: string }
  | { type: 'draw'; step: number; drawing: Drawing }
  /** Asks for a drawing in this screen's view, which holds only its ID. */
  | { type: 'get-drawing'; id: string }
  /** From the player whose chain is on the TV, to show the next part of it. */
  | { type: 'next'; step: number }
  | { type: 'vote'; step: number; choice: number }
  | { type: 'time-up'; step: number }
  /** The TV has finished revealing the result, so phones may know it too. */
  | { type: 'shown'; step: number }
  | AdminMessage;

/** Messages from the prompt admin panel. */
export type AdminMessage =
  /** Answered with the prompts for `game`, as well as a token. */
  | { type: 'admin-login'; password: string; game: GameId }
  | { type: 'admin-prompts'; token: string; game: GameId }
  /**
   * `replaces` is the text of the prompt being changed, or null to add a new one. `change` holds only
   * what is different, so that it cannot undo what someone else did to the rest.
   */
  | {
      type: 'admin-save';
      token: string;
      game: GameId;
      id: string;
      replaces: string | null;
      change: Partial<Prompt>;
    }
  /** Switches many on or off in one save. `keys` come from `promptKey`. */
  | {
      type: 'admin-switch';
      token: string;
      game: GameId;
      id: string;
      keys: string[];
      enabled: boolean;
    };

/** Messages the backend sends to a screen or phone. */
export type ServerMessage =
  | { type: 'pong'; id: string }
  /** Private: lets this browser take its seat again later. */
  | { type: 'seated'; code: string; token: string; role: Member['role'] }
  /** `version` rises with every change, so a late, older view can be ignored. */
  | { type: 'view'; version: number; view: RoomView }
  /** Null if there is no such drawing, or if this screen may not see it. */
  | { type: 'drawing'; id: string; drawing: Drawing | null }
  | { type: 'refused'; reason: RefusalReason; message: string }
  /** Private: proves who this is on every later request from the admin panel. */
  | { type: 'admin'; token: string }
  /**
   * One page of the prompts for a game, because the whole list can be more than a message may hold. `from` is
   * how many came in earlier pages, and `version` rises with every change. `saved` is the ID of the
   * `admin-save` or `admin-switch` that this answers.
   */
  | {
      type: 'prompts';
      game: GameId;
      version: number;
      from: number;
      total: number;
      prompts: Prompt[];
      saved: string | null;
    }
  /** This screen has left the room, or closed it, as it asked to. */
  | { type: 'left' }
  /** Another tab or device has taken this seat. */
  | { type: 'replaced' };
