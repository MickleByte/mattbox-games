import type { ClientMessage, Member } from '@mattbox/game';
import { read, write } from './storage';

/** Proof that this browser has a place in a room. */
export type SavedSeat = { code: string; token: string; role: Member['role']; name?: string };

/** A request for a new seat, with the token that seat will have. */
export type Entry = Extract<ClientMessage, { type: 'create' | 'join' }>;

const KEY = 'mattbox-seat';
const ENTRY_KEY = 'mattbox-entry';
const LEFT_KEY = 'mattbox-left';

/**
 * The tab's own copy brings a refreshed page straight back. The browser-wide copy is only
 * offered as a choice, so that opening a second tab does not steal the first one's seat. A browser
 * that duplicates a tab copies both. Then the duplicate plays on, and the first offers to take over.
 */
export const seats = {
  forThisTab: () => read<SavedSeat>(() => sessionStorage, KEY),
  forThisBrowser: () => read<SavedSeat>(() => localStorage, KEY),
  /** Before the backend has agreed, so that a refresh can ask again. Other tabs must not see it. */
  saveForThisTab: (seat: SavedSeat) => write(() => sessionStorage, KEY, seat),
  save(seat: SavedSeat) {
    this.saveForThisTab(seat);
    write(() => localStorage, KEY, seat);
  },
  clearForThisTab: () => write(() => sessionStorage, KEY, null),
  clear({ token }: SavedSeat) {
    this.clearForThisTab();
    // Another tab may have saved a different seat since.
    if (this.forThisBrowser()?.token === token) write(() => localStorage, KEY, null);
  },
  /** A player who leaves can still come back to their score, by joining that room again. */
  saveLeft(seat: SavedSeat) {
    write(() => sessionStorage, LEFT_KEY, seat);
    write(() => localStorage, LEFT_KEY, seat);
  },
  /** Only once, or a second tab that joined that room would take the seat from the first. */
  takeLeft(code: string): SavedSeat | null {
    const mine = read<SavedSeat>(() => sessionStorage, LEFT_KEY);
    const latest = read<SavedSeat>(() => localStorage, LEFT_KEY);
    const seat = [mine, latest].find((left) => left?.code === code);
    if (!seat) return null;
    if (mine?.token === seat.token) write(() => sessionStorage, LEFT_KEY, null);
    if (latest?.token === seat.token) write(() => localStorage, LEFT_KEY, null);
    return seat;
  },
  /** What this tab has asked for and not had an answer to, so that a refresh can ask again. */
  entry: () => read<Entry>(() => sessionStorage, ENTRY_KEY),
  saveEntry: (entry: Entry | null) => write(() => sessionStorage, ENTRY_KEY, entry),
};
