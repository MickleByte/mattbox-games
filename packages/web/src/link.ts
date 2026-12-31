import { parseRoomCode } from '@mattbox/game';

export function roomInLink(): string | null {
  return parseRoomCode(new URLSearchParams(window.location.search).get('room') ?? '');
}

const change = (edit: (query: URLSearchParams) => void): void => {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('room')) return;
  edit(url.searchParams);
  window.history.replaceState(null, '', url);
};

/** Someone who corrects the code from a link must still be in the right room after a refresh. */
export const followLink = (code: string) => change((query) => query.set('room', code));

/** For someone who is out of that room, and may want another, or to host one. */
export const dropLink = () => change((query) => query.delete('room'));
