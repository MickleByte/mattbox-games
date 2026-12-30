import type { RefusalReason } from './refusal';
import type { Member } from './room';
import type { Timers } from './timers';
import type { RoomView } from './view';

/**
 * Messages a screen or phone sends to the backend. `step` is copied from the view the screen was
 * showing, so that a message about an earlier phase does no harm.
 */
export type ClientMessage =
  | { type: 'ping'; id: string }
  | { type: 'create'; timers: Partial<Timers> }
  | { type: 'join'; code: string; name: string }
  | { type: 'rejoin'; code: string; token: string }
  | { type: 'start' }
  | { type: 'play-again' }
  | { type: 'skip'; step: number }
  | { type: 'end-game' }
  | { type: 'remove'; player: string }
  /** `prompt` is the index from the view. It is ignored in the final, which has only one. */
  | { type: 'answer'; step: number; prompt: number; text: string }
  | { type: 'vote'; step: number; choice: number }
  | { type: 'time-up'; step: number };

/** Messages the backend sends to a screen or phone. */
export type ServerMessage =
  | { type: 'pong'; id: string }
  /** Private: lets this browser take its seat again later. */
  | { type: 'seated'; code: string; token: string; role: Member['role'] }
  /** `version` rises with every change, so a late, older view can be ignored. */
  | { type: 'view'; version: number; view: RoomView }
  | { type: 'refused'; reason: RefusalReason; message: string }
  /** Another tab or device has taken this seat. */
  | { type: 'replaced' };
