import type { ClientMessage, PublicPlayer, RoomView } from '@mattbox/game';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { App } from './App';
import type { ShowClient, ShowState } from './ShowClient';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const player = (name: string, change: Partial<PublicPlayer> = {}): PublicPlayer => ({
  id: name,
  name,
  monster: 0,
  connected: true,
  gone: false,
  ...change,
});
const lobby = (you: RoomView['you'], players: PublicPlayer[]): RoomView => ({
  code: 'KVTR',
  game: 'bagheads',
  you,
  step: 0,
  hostConnected: true,
  players,
  phase: { name: 'lobby' },
});

function show(state: Partial<ShowState>) {
  const full: ShowState = {
    connection: 'online',
    view: null,
    drawings: {},
    endsAt: 0,
    isUpToDate: true,
    isEntering: false,
    problem: null,
    ...state,
  };
  const send = vi.fn<(message: ClientMessage) => void>();
  const client = {
    subscribe: () => () => {},
    getState: () => full,
    isReturning: false,
    send,
    enter: vi.fn(),
    takeSeat: vi.fn(),
  };
  render(<App client={client as unknown as ShowClient} />);
  return { send, client };
}

test('joining sends the code and name', () => {
  const { client } = show({});
  const join = screen.getByRole<HTMLButtonElement>('button', { name: 'Join the show' });
  expect(join.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Room code'), { target: { value: 'kv tr' } });
  fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Jo' } });
  fireEvent.click(join);
  expect(client.enter).toHaveBeenCalledWith({ type: 'join', code: 'KVTR', name: 'Jo' });
});

test('a code that cannot exist is sent all the same, to get an explanation', () => {
  const { client } = show({});
  fireEvent.change(screen.getByLabelText('Room code'), { target: { value: 'KVAR' } });
  fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Jo' } });
  fireEvent.click(screen.getByRole('button', { name: 'Join the show' }));
  expect(client.enter).toHaveBeenCalledWith({ type: 'join', code: 'KVAR', name: 'Jo' });
});

test('nothing else can be asked for while waiting for a seat', () => {
  show({ isEntering: true });
  const buttons = screen.getAllByRole<HTMLButtonElement>('button');
  expect(buttons.map(({ textContent }) => textContent)).toContain('Getting you in…');
  expect(buttons.every(({ disabled }) => disabled)).toBe(true);
});

test('a new tab offers the old seat without taking it', () => {
  const seat = { code: 'KVTR', token: 't', role: 'player', name: 'Jo' };
  localStorage.setItem('mattbox-seat', JSON.stringify(seat));
  const { client } = show({});
  expect(client.takeSeat).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Rejoin KVTR as Jo' }));
  expect(client.takeSeat).toHaveBeenCalledWith(seat);
});

test('the TV cannot start with two players', () => {
  show({ view: lobby({ role: 'host' }, [player('Jo'), player('Dan')]) });
  const start = screen.getByRole<HTMLButtonElement>('button', { name: 'Start the show' });
  expect(start.disabled).toBe(true);
  expect(screen.getByText('Waiting for 1 more player')).toBeDefined();
});

test('the TV starts with three, and shows who is away', () => {
  const players = [player('Jo'), player('Dan'), player('Priya', { connected: false })];
  const { send } = show({ view: lobby({ role: 'host' }, players) });
  expect(screen.getAllByText('Away')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Start the show' }));
  expect(send).toHaveBeenCalledWith({ type: 'start' });
});

describe('choosing a game', () => {
  const threePlayers = [player('Jo'), player('Dan'), player('Priya')];
  const tv = lobby({ role: 'host' }, threePlayers);
  afterEach(() => window.history.replaceState(null, '', '/'));

  test('is only offered to a TV whose link asks for it', () => {
    show({ view: tv });
    expect(screen.queryByRole('button', { name: 'Change game' })).toBeNull();
    expect(screen.queryByText('Tonight’s show')).toBeNull();
    expect(screen.getByText('Everyone in? Room for 5 more')).toBeDefined();
  });

  test('switches to the one that is picked', () => {
    window.history.replaceState(null, '', '/?try=sketch');
    const { send } = show({ view: tv });
    fireEvent.click(screen.getByRole('button', { name: 'Change game' }));
    fireEvent.click(screen.getByRole('button', { name: 'Play this one' }));
    expect(send.mock.calls).toEqual([[{ type: 'choose-game', game: 'sketch' }]]);
    expect(screen.getByRole('button', { name: 'Start the show' })).toBeDefined();
  });

  test('can be backed out of', () => {
    window.history.replaceState(null, '', '/?try=sketch');
    const { send } = show({ view: tv });
    fireEvent.click(screen.getByRole('button', { name: 'Change game' }));
    fireEvent.click(screen.getByRole('button', { name: 'On tonight' }));
    expect(send).not.toHaveBeenCalled();
    expect(screen.getByText('Bagheads')).toBeDefined();
  });

  test('still says how many players are missing', () => {
    window.history.replaceState(null, '', '/?try=sketch');
    show({ view: lobby({ role: 'host' }, [player('Jo')]) });
    const start = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Waiting for 2 more players',
    });
    expect(start.disabled).toBe(true);
  });

  test('a phone says which game is next, once it is not Bagheads', () => {
    const phone = lobby({ role: 'player', id: 'Jo' }, threePlayers);
    show({ view: phone });
    expect(screen.queryByText('Bagheads')).toBeNull();
    cleanup();
    show({ view: { ...phone, game: 'sketch' } });
    expect(screen.getByText('Sketchy Lines')).toBeDefined();
  });
});

test('the TV still shows who is away once the show is on', () => {
  const players = [player('Jo'), player('Dan'), player('Priya', { connected: false })];
  show({
    view: {
      ...lobby({ role: 'host' }, players),
      phase: {
        name: 'answering',
        round: 1,
        finished: [],
        yours: [],
        remainingMs: 1000,
        movesOnInMs: 3000,
      },
    },
  });
  expect(screen.getAllByText('Away')).toHaveLength(1);
});

describe('a turn of Sketchy Lines', () => {
  const players = [player('Jo'), player('Dan'), player('Priya')];
  const describing = (you: RoomView['you'], finished: string[] | null): RoomView => ({
    ...lobby(you, players),
    game: 'sketch',
    phase: {
      name: 'captioning',
      turn: 2,
      of: 3,
      finished,
      yours: null,
      remainingMs: 1000,
      movesOnInMs: 3000,
    },
  });

  test('the TV shows who is done', () => {
    show({ view: describing({ role: 'host' }, ['Dan']) });
    expect(screen.getAllByText('Done')).toHaveLength(1);
    expect(screen.getByText('Finished: 1 of 3')).toBeDefined();
  });

  test('the TV names nobody while someone sits it out', () => {
    show({ view: describing({ role: 'host' }, null) });
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.queryByText('Done')).toBeNull();
    expect(screen.queryByText(/Finished/)).toBeNull();
  });

  test('a phone with nothing to describe says so', () => {
    show({ view: describing({ role: 'player', id: 'Jo' }, null) });
    expect(screen.getByRole('heading', { name: 'Sit this one out' })).toBeDefined();
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

test('a phone in the lobby shows who has joined, and who is away', () => {
  const players = [player('Jo', { id: 'x' }), player('Dan'), player('Priya', { connected: false })];
  show({ view: lobby({ role: 'player', id: 'x' }, players) });
  const names = screen.getAllByRole('listitem').map(({ textContent }) => textContent);
  expect(names).toEqual(['Jo', 'Dan', 'Priya (away)']);
});

test('a name is shown as text, never as HTML', () => {
  show({ view: lobby({ role: 'player', id: 'x' }, [player('<b>Jo</b>', { id: 'x' })]) });
  expect(screen.getByRole('heading').textContent).toBe('You’re in, <b>Jo</b>');
});

test('problems are announced', () => {
  show({ problem: 'Someone already has that name.' });
  expect(screen.getByRole('alert').textContent).toBe('Someone already has that name.');
});
