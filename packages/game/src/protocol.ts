import type { RefusalReason } from './refusal';
import type { Member, Room } from './room';
import type { Timers } from './timers';

/** Messages a screen or phone sends to the backend. */
export type ClientMessage =
  /** `isSeated` is whether this screen thinks it has a seat. The backend tells it if it is wrong. */
  | { type: 'ping'; id: string; isSeated: boolean }
  /**
   * The screen makes up the token for its own seat. If the answer gets lost, it asks again with the
   * same token and gets the same seat.
   */
  | { type: 'create'; token: string; timers: Partial<Timers> }
  | { type: 'join'; token: string; code: string; name: string }
  | { type: 'rejoin'; code: string; token: string }
  | { type: 'start' };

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

export type PublicPlayer = { id: string; name: string; monster: number; connected: boolean };

export type RoomView = {
  code: string;
  you: Member;
  hostConnected: boolean;
  players: PublicPlayer[];
  phase: Room['phase'];
};
