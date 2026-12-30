import type { Member } from '@mattbox/game';

/** Proof that this browser has a place in a room. */
export type SavedSeat = { code: string; token: string; role: Member['role']; name?: string };

const KEY = 'mattbox-seat';

/**
 * The tab's own copy brings a refreshed page straight back. The browser-wide copy is only
 * offered as a choice, so that opening a second tab does not steal the first one's seat.
 */
export const seats = {
  forThisTab: () => read(sessionStorage),
  forThisBrowser: () => read(localStorage),
  save(seat: SavedSeat) {
    write(sessionStorage, seat);
    write(localStorage, seat);
  },
  clear() {
    write(sessionStorage, null);
    write(localStorage, null);
  },
};

function read(storage: Storage): SavedSeat | null {
  try {
    return JSON.parse(storage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}

function write(storage: Storage, seat: SavedSeat | null) {
  try {
    if (seat) storage.setItem(KEY, JSON.stringify(seat));
    else storage.removeItem(KEY);
  } catch {
    // Private browsing can refuse storage. The game still works until a refresh.
  }
}
