import type { PublicPlayer, RevealedAnswer, RoomView } from '@mattbox/game';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { PhoneShow } from './phone/PhoneShow';
import { sounds } from './sound/sounds';
import { TvShow } from './tv/TvShow';

const names = ['Jo', 'Dan', 'Priya'];
const players: PublicPlayer[] = names.map((name, monster) => {
  return { id: name, name, monster, connected: true, gone: false };
});
const [jo] = players as [PublicPlayer];
const LENGTH_MS = 9000;

function viewOf(phase: RoomView['phase']): RoomView {
  return { code: 'KVTR', you: { role: 'host' }, step: 5, hostConnected: true, players, phase };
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

const tv = (view: RoomView) =>
  render(<TvShow view={view} endsAt={performance.now() + LENGTH_MS} send={() => {}} />);
const phone = (view: RoomView) =>
  render(
    <PhoneShow
      view={view}
      me={jo}
      endsAt={performance.now() + LENGTH_MS}
      isUpToDate
      send={() => {}}
    />,
  );
const wait = (ms: number) => act(async () => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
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

test('a phone gives nothing away, even if the TV hears a second later', async () => {
  phone(REVEAL);
  await wait(3240 + 1000);
  expect(screen.getByText('Drum roll…')).toBeDefined();
  await wait(1000);
  expect(screen.getByText('You won that one')).toBeDefined();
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
