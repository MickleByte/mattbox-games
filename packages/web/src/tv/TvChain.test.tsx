import type { BoardLink, PublicPlayer, RoomView } from '@mattbox/game';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { PhoneShow } from '../phone/PhoneShow';
import { Drawings } from '../StoredSketch';
import type { ViewOf } from '../show';
import { TvFavourite, TvPicking } from './TvChain';

afterEach(cleanup);

const NAMES = ['Jo', 'Dan', 'Priya', 'Theo', 'Mags'];
const players: PublicPlayer[] = NAMES.map((name, monster) => ({
  id: `p${monster}`,
  name,
  monster,
  connected: true,
  gone: false,
}));
const PROMPT = 'A penguin’s first day at the gym';
const linksOf = (steps: number): BoardLink[] =>
  Array.from({ length: steps }, (_, i) =>
    i % 2 === 0 ? { sketch: `d${i}` } : { line: `Line ${i}` },
  );
const board = (steps: number) => ({
  number: 1,
  of: 5,
  starter: 'p0',
  prompt: PROMPT,
  links: linksOf(steps),
  left: 0,
});
const base = (you: RoomView['you']): Omit<RoomView, 'phase'> => ({
  code: 'KVTR',
  game: 'sketch',
  you,
  step: 9,
  hostConnected: true,
  players,
});
const picking = (steps: number, you: RoomView['you']): ViewOf<'picking'> => ({
  ...base(you),
  phase: {
    name: 'picking',
    ...board(steps),
    // Everything but the starter's own sketch, which comes first.
    choices: Array.from({ length: steps - 1 }, (_, i) => i + 1),
    remainingMs: 1000,
    movesOnInMs: 3000,
  },
});
const favourite = (pick: number | null, you: RoomView['you']): ViewOf<'favourite'> => ({
  ...base(you),
  phase: {
    name: 'favourite',
    ...board(5),
    authors: players.map(({ id }) => id),
    pick,
    points: pick === null ? 0 : 1000,
    remainingMs: 1000,
    movesOnInMs: 3000,
  },
});
function phone(view: RoomView, id: string) {
  const send = vi.fn();
  const me = players.find((each) => each.id === id) as PublicPlayer;
  render(
    <Drawings value={{ d0: [], d2: [], d4: [] }}>
      <PhoneShow {...{ view, me, send }} endsAt={0} isUpToDate />
    </Drawings>,
  );
  return send;
}

describe.each([3, 4, 5])('picking from a chain of %i steps', (steps) => {
  const numbers = Array.from({ length: steps - 1 }, (_, i) => String(i + 1));

  test('the phone has every choice in order, and sends the one that is tapped', () => {
    const send = phone(picking(steps, { role: 'player', id: 'p0' }), 'p0');
    const buttons = screen.getAllByRole('button');
    const expected = numbers.map((number, i) => (i % 2 === 0 ? `${number}Line ${i + 1}` : number));
    expect(buttons.map(({ textContent }) => textContent)).toEqual(expected);
    // Seen, but not one of the buttons.
    expect(screen.getByText(new RegExp(PROMPT))).toBeDefined();
    for (const button of buttons) fireEvent.click(button);
    expect(send.mock.calls.map(([message]) => message)).toEqual(
      numbers.map((_, i) => ({ type: 'vote', step: 9, choice: i + 1 })),
    );
  });

  test('the TV has the same numbers in the same places', () => {
    const { container } = render(
      <TvPicking view={picking(steps, { role: 'host' })} endsAt={performance.now() + 9000} />,
    );
    const pins = [...container.querySelectorAll('.board-pin')].map(
      ({ textContent }) => textContent,
    );
    expect(pins).toEqual(['Jo’s own', ...numbers]);
    expect(screen.getAllByRole('listitem')[0]?.textContent).toBe(PROMPT);
  });
});

test('nobody but the starter can pick', () => {
  phone(picking(5, { role: 'player', id: 'p1' }), 'p1');
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.getByText('Jo is picking a favourite.')).toBeDefined();
});

describe('the favourite', () => {
  const onShown = vi.fn();
  afterEach(() => {
    vi.useRealTimers();
    onShown.mockClear();
  });
  const show = (pick: number | null, endsAt: number) =>
    render(<TvFavourite view={favourite(pick, { role: 'host' })} {...{ endsAt, onShown }} />);
  const credits = (container: HTMLElement) =>
    [...container.querySelectorAll('.board-pin')].map(({ textContent }) => textContent);

  test('is held back for a moment, along with every name', () => {
    vi.useFakeTimers();
    const { container } = show(4, performance.now() + 10_000);
    expect(screen.getByRole('heading').textContent).toBe('And the favourite is…');
    expect(credits(container)).toEqual([]);
    for (const name of NAMES) expect(screen.queryByText(name)).toBeNull();
    expect(onShown).not.toHaveBeenCalled();
  });

  test('gets the points, and everyone is named', async () => {
    const { container } = show(4, performance.now());
    await screen.findByText('Mags gets the points!');
    expect(credits(container)).toEqual(NAMES);
    expect(container.querySelector('.board-credit-winner')?.textContent).toBe('Mags');
    expect(screen.getByText('+1,000')).toBeDefined();
    await vi.waitFor(() => expect(onShown).toHaveBeenCalled());
  });

  test('may not exist, and then the names come straight away', () => {
    const { container } = show(null, performance.now() + 10_000);
    expect(screen.getByRole('heading').textContent).toBe('No favourite this time');
    expect(credits(container)).toEqual(NAMES);
    expect(screen.queryByText(/^\+/)).toBeNull();
    expect(onShown).toHaveBeenCalled();
  });

  test.each([
    ['p4', 4, 'Jo picked yours!', '+1,000'],
    ['p0', 4, 'Good choice', 'Mags gets 1,000 points.'],
    ['p1', 4, 'Mags takes it', 'Jo liked Mags’s sketch best.'],
    ['p2', 3, 'Theo takes it', 'Jo liked Theo’s line best.'],
    ['p0', null, 'No favourite this time', 'You didn’t pick one in time.'],
    ['p1', null, 'No favourite this time', 'Jo didn’t pick one.'],
  ])('tells %s, when the pick is %s: %s', (id, pick, title, text) => {
    phone(favourite(pick, { role: 'player', id }), id);
    expect(screen.getByRole('heading').textContent).toBe(title);
    expect(screen.getByText(text)).toBeDefined();
  });

  test('shows the winner what they made', () => {
    phone(favourite(4, { role: 'player', id: 'p4' }), 'p4');
    expect(
      within(screen.getByRole('main')).getByRole('img', { name: 'Your sketch' }),
    ).toBeDefined();
  });
});
