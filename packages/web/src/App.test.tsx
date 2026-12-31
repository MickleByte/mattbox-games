import type { ClientMessage, PublicPlayer, RoomView } from '@mattbox/game';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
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

function show(state: Partial<ShowState>, { isReturning = false } = {}) {
  let full: ShowState = {
    connection: 'online',
    view: null,
    drawings: {},
    endsAt: 0,
    isUpToDate: true,
    isEntering: false,
    problem: null,
    ...state,
  };
  let tell = () => {};
  const send = vi.fn<(message: ClientMessage) => void>();
  const client = {
    subscribe: (listener: () => void) => {
      tell = listener;
      return () => {};
    },
    getState: () => full,
    isReturning,
    send,
    enter: vi.fn(),
    takeSeat: vi.fn(),
    leave: vi.fn(),
  };
  render(<App client={client as unknown as ShowClient} />);
  const update = (change: Partial<ShowState>) =>
    act(() => {
      full = { ...full, ...change };
      tell();
    });
  return { send, client, update };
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
  const start = screen.getByRole<HTMLButtonElement>('button', {
    name: 'Waiting for 1 more player',
  });
  expect(start.disabled).toBe(true);
  expect(screen.queryByRole('button', { name: 'Start the show' })).toBeNull();
});

test('the TV starts with three, and shows who is away', () => {
  const players = [player('Jo'), player('Dan'), player('Priya', { connected: false })];
  const { send } = show({ view: lobby({ role: 'host' }, players) });
  expect(screen.getAllByText('Away')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Start the show' }));
  expect(send).toHaveBeenCalledWith({ type: 'start', game: 'bagheads' });
});

describe('choosing a game', () => {
  const threePlayers = [player('Jo'), player('Dan'), player('Priya')];
  const tv = lobby({ role: 'host' }, threePlayers);

  test('says what is on tonight, with a button to change it', () => {
    show({ view: tv });
    expect(screen.getByText('Tonight’s show')).toBeDefined();
    expect(screen.getByText('Bagheads')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Change game' })).toBeDefined();
  });

  test('switches to the one that is picked', () => {
    const { send, update } = show({ view: tv });
    fireEvent.click(screen.getByRole('button', { name: 'Change game' }));
    fireEvent.click(screen.getByRole('button', { name: 'Play this one' }));
    const choice = { type: 'choose-game', game: 'sketch' };
    expect(send.mock.calls).toEqual([[choice]]);

    // The old game cannot be started while the change is on its way.
    expect(screen.queryByRole('button', { name: 'Start the show' })).toBeNull();
    // A tap that got lost can be made again.
    fireEvent.click(screen.getByRole('button', { name: 'One moment…' }));
    expect(send.mock.calls).toEqual([[choice], [choice]]);

    update({ view: { ...tv, game: 'sketch' } });
    expect(screen.getByRole('button', { name: 'Start the show' })).toBeDefined();
    expect(screen.getByText('Sketchy Lines')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Change game' }));
    expect(screen.getByRole('button', { name: 'Play this one' })).toBeDefined();
  });

  test('can be backed out of', () => {
    const { send } = show({ view: tv });
    fireEvent.click(screen.getByRole('button', { name: 'Change game' }));
    fireEvent.click(screen.getByRole('button', { name: 'On tonight' }));
    expect(send).not.toHaveBeenCalled();
    expect(screen.getByText('Bagheads')).toBeDefined();
  });

  test('still says how many players are missing', () => {
    show({ view: lobby({ role: 'host' }, [player('Jo')]) });
    const start = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Waiting for 2 more players',
    });
    expect(start.disabled).toBe(true);
  });

  test('a phone says which game is next', () => {
    const phone = lobby({ role: 'player', id: 'Jo' }, threePlayers);
    show({ view: phone });
    expect(screen.getByText('Bagheads')).toBeDefined();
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
  const describing = (you: RoomView['you']): RoomView => ({
    ...lobby(you, players),
    game: 'sketch',
    phase: {
      name: 'captioning',
      turn: 2,
      of: 3,
      yours: null,
      remainingMs: 1000,
      movesOnInMs: 3000,
    },
  });

  test('the TV shows the step, and everyone who is playing', () => {
    show({ view: describing({ role: 'host' }) });
    expect(screen.getByText('2 of 3')).toBeDefined();
    const names = screen.getAllByRole('listitem').map(({ textContent }) => textContent);
    expect(names).toEqual(['Jo', 'Dan', 'Priya']);
  });

  test('a phone with nothing to describe says so', () => {
    show({ view: describing({ role: 'player', id: 'Jo' }) });
    expect(screen.getByRole('heading', { name: 'Sit this one out' })).toBeDefined();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  test('a phone says when the sketch it was passed is still loading', () => {
    const view = describing({ role: 'player', id: 'Jo' });
    const phase = { ...view.phase, yours: { sketch: 'd1', sent: false } } as RoomView['phase'];
    const { update } = show({ view: { ...view, phase } });
    expect(screen.getByRole('img', { name: /still loading$/ }).textContent).toBe('Loading…');
    update({ drawings: { d1: [] } });
    expect(screen.queryByText('Loading…')).toBeNull();
    expect(screen.getByRole('img', { name: 'The sketch you were passed' })).toBeDefined();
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

describe('the way out', () => {
  // jsdom has no dialogs.
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
  });
  const four = ['Jo', 'Dan', 'Priya', 'Theo'].map((name) => player(name));
  const jo = { role: 'player', id: 'Jo' } as const;
  const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

  test('a phone asks before it leaves', () => {
    const { client } = show({ view: lobby(jo, four) });
    press('Leave');
    expect(screen.getByText(/can join again/)).toBeTruthy();
    press('Stay');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(client.leave).not.toHaveBeenCalled();
    press('Leave');
    press('Leave the room');
    expect(client.leave).toHaveBeenCalledOnce();
  });

  const writing = (players: PublicPlayer[]): RoomView => ({
    ...lobby(jo, players),
    phase: {
      name: 'final-answering',
      prompt: 'A prompt',
      finished: [],
      remainingMs: 9000,
      movesOnInMs: 9000,
    },
  });

  test('says that a player can come back to a show, and keeps asking as it moves on', () => {
    const { update } = show({ view: writing(four) });
    press('Leave');
    expect(screen.getByText(/keep your score/)).toBeTruthy();
    update({ view: { ...writing(four), step: 1, phase: { name: 'suspense' } } });
    expect(screen.getByText(/keep your score/)).toBeTruthy();
  });

  test('a phone that is still looking for its seat can leave too', () => {
    sessionStorage.setItem(
      'mattbox-seat',
      JSON.stringify({ code: 'KVTR', token: 'secret', role: 'player', name: 'Jo' }),
    );
    const { client } = show({ connection: 'offline' }, { isReturning: true });
    sessionStorage.clear();
    press('Leave');
    expect(screen.getByText('Off already, Jo?')).toBeTruthy();
    press('Leave the room');
    expect(client.leave).toHaveBeenCalledOnce();
  });

  test('says when leaving would end the show', () => {
    show({ view: writing(four.slice(1).with(0, player('Jo'))) });
    press('Leave');
    expect(screen.getByText(/end the show for everyone/)).toBeTruthy();
  });

  test('the TV asks before it closes the room', () => {
    const { send } = show({ view: lobby({ role: 'host' }, four) });
    press('Host menu');
    press('Close the room');
    expect(send).not.toHaveBeenCalled();
    press('Close the room');
    expect(send).toHaveBeenCalledWith({ type: 'close-room' });
  });
});
