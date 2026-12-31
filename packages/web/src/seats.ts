import type { ClientMessage, Member } from '@mattbox/game';

/** Proof that this browser has a place in a room. */
export type SavedSeat = { code: string; token: string; role: Member['role']; name?: string };

/** A request for a new seat, with the token that seat will have. */
export type Entry = Extract<ClientMessage, { type: 'create' | 'join' }>;

const KEY = 'mattbox-seat';
const ENTRY_KEY = 'mattbox-entry';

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
  clear({ token }: SavedSeat) {
    write(() => sessionStorage, KEY, null);
    // Another tab may have saved a different seat since.
    if (this.forThisBrowser()?.token === token) write(() => localStorage, KEY, null);
  },
  /** What this tab has asked for and not had an answer to, so that a refresh can ask again. */
  entry: () => read<Entry>(() => sessionStorage, ENTRY_KEY),
  saveEntry: (entry: Entry | null) => write(() => sessionStorage, ENTRY_KEY, entry),
};

/** Where a browser blocks storage, even naming it can throw. */
type OpenStorage = () => Storage;

function read<T>(open: OpenStorage, key: string): T | null {
  try {
    return JSON.parse(open().getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function write(open: OpenStorage, key: string, value: unknown) {
  try {
    if (value) open().setItem(key, JSON.stringify(value));
    else open().removeItem(key);
  } catch {
    // Private browsing can refuse storage. The game still works until a refresh.
  }
}
