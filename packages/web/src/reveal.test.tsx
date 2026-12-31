import type { PublicPlayer, RevealedAnswer, RoomView } from '@mattbox/game';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { sounds } from './sound/sounds';
import { TvShow } from './tv/TvShow';

const names = ['Jo', 'Dan', 'Priya'];
const players: PublicPlayer[] = names.map((name, monster) => {
  return { id: name, name, monster, connected: true, gone: false };
});
const LENGTH_MS = 9000;

function viewOf(phase: RoomView['phase']): RoomView {
  return {
    code: 'KVTR',
    game: 'bagheads',
    you: { role: 'host' },
    step: 5,
    hostConnected: true,
    players,
    phase,
  };
}
const answer = (author: string, points: number, voters: string[]): RevealedAnswer => {
  return { text: `By ${author}`, author, voters, points, sweep: false };
};
const REVEAL = viewOf({
  name: 'reveal',
  round: 1,
  number: 1,
  of: 3,
  prompt: 'A prompt',
  remainingMs: LENGTH_MS,
  movesOnInMs: LENGTH_MS,
  answers: [answer('Jo', 1000, ['Priya']), answer('Dan', 0, [])],
});
const winner = (scores: number[]) =>
  viewOf({
    name: 'winner',
    standings: names.map((id, i) => {
      const score = scores[i] ?? 0;
      return { id, score, rank: 1 + scores.filter((other) => other > score).length };
    }),
  });

const send = vi.fn();
const screenFor = (view: RoomView, isUpToDate = true) => (
  <TvShow view={view} endsAt={performance.now() + LENGTH_MS} isUpToDate={isUpToDate} send={send} />
);
const tv = (view: RoomView) => render(screenFor(view));
const wait = (ms: number) => act(async () => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  send.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('the TV shows the votes first, and only then who wrote what', async () => {
  tv(REVEAL);
  expect(screen.getByText('The votes are in…')).toBeDefined();
  expect(screen.queryByText('1–0')).toBeNull();
  await wait(1000);
  expect(screen.getByText('1–0')).toBeDefined();
  expect(screen.queryAllByTestId('points')).toHaveLength(0);
  await wait(2300);
  expect(screen.getAllByTestId('points').map(({ textContent }) => textContent)).toEqual([
    'Jo +1,000',
    'Dan +0',
  ]);
});

test('the TV says when it has shown a result, and says it again after a drop', async () => {
  const { rerender } = tv(REVEAL);
  await wait(3000);
  expect(send).not.toHaveBeenCalled();
  await wait(300);
  expect(send.mock.calls).toEqual([[{ type: 'shown', step: 5 }]]);
  rerender(screenFor(REVEAL, false));
  rerender(screenFor(REVEAL));
  expect(send).toHaveBeenCalledTimes(2);
});

test('the host hears when someone joins', () => {
  const play = vi.spyOn(sounds, 'play');
  const lobby = viewOf({ name: 'lobby' });
  const { rerender } = tv({ ...lobby, players: players.slice(0, 1) });
  expect(play).not.toHaveBeenCalled();
  rerender(screenFor({ ...lobby, players: players.slice(0, 2) }));
  expect(play.mock.calls).toEqual([['join']]);
});

test('the winner comes last', async () => {
  tv(winner([3000, 2000, 1000]));
  expect(screen.getByText('And the winner is…')).toBeDefined();
  await wait(2000);
  expect(screen.getByText(/^Dan/)).toBeDefined();
  expect(screen.queryByText(/^Jo/)).toBeNull();
  await wait(2000);
  expect(screen.getByText('Jo wins the night')).toBeDefined();
});

test('people who share first place all come up at the end', async () => {
  tv(winner([0, 0, 0]));
  await wait(3500);
  for (const name of names) expect(screen.queryByText(new RegExp(name))).toBeNull();
  await wait(200);
  expect(screen.getByText(/share the night/)).toBeDefined();
});

test('the drum roll stops when the host skips ahead', () => {
  const stop = vi.fn();
  const play = vi.spyOn(sounds, 'play').mockReturnValue(stop);
  const { unmount } = tv(REVEAL);
  expect(play).toHaveBeenCalledWith('drumRoll', expect.any(Number));
  expect(stop).not.toHaveBeenCalled();
  unmount();
  expect(stop).toHaveBeenCalledOnce();
});
