import type { Drawing, RoomView, ServerMessage } from '@mattbox/game';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ASK_AGAIN_AFTER_MS, CONNECT_WITHIN_MS, ShowClient } from './ShowClient';
import { seats } from './seats';

class FakeSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: { type: string; token?: string; id?: string }[] = [];
  constructor(readonly url: string) {
    super();
    FakeSocket.all.push(this);
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  open() {
    this.readyState = 1;
    this.dispatchEvent(new Event('open'));
  }
  close() {
    this.readyState = 3;
    this.dispatchEvent(new Event('close'));
  }
  receive(message: ServerMessage) {
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }));
  }
}

const seat = { code: 'KVTR', token: 'secret', role: 'player' } as const;
const view = (name: string): RoomView => ({
  code: 'KVTR',
  game: 'bagheads',
  you: { role: 'player', id: '1' },
  step: 0,
  hostConnected: true,
  players: [{ id: '1', name, monster: 0, connected: true, gone: false }],
  phase: { name: 'lobby' },
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('fetch', async () => Response.json({ wsUrl: 'ws://backend' }));
  FakeSocket.all = [];
  sessionStorage.clear();
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function socket(number: number): Promise<FakeSocket> {
  await vi.waitFor(() => expect(FakeSocket.all).toHaveLength(number));
  const found = FakeSocket.all[number - 1];
  if (!found) throw new Error('No socket');
  return found;
}

async function start(roomInLink: string | null = null) {
  const client = new ShowClient(roomInLink);
  client.start();
  const first = await socket(1);
  first.open();
  return { client, first };
}

test('a refreshed tab takes its seat back by itself', async () => {
  seats.save(seat);
  const { client, first } = await start();
  expect(client.isReturning).toBe(true);
  expect(first.sent).toEqual([{ type: 'rejoin', code: 'KVTR', token: 'secret' }]);
  first.receive({ type: 'view', version: 3, view: view('Jo') });
  expect(client.isReturning).toBe(false);
});

test('a link to a different room does not go back to the old one', async () => {
  seats.save(seat);
  const { client, first } = await start('BCDF');
  expect(client.isReturning).toBe(false);
  expect(first.sent).toEqual([]);
});

test('a dropped connection comes back to the same seat', async () => {
  const { client, first } = await start();
  first.receive({ type: 'seated', ...seat });
  first.close();
  expect(client.getState().connection).toBe('offline');
  const second = await socket(2);
  second.open();
  expect(client.getState().connection).toBe('online');
  expect(second.sent).toEqual([{ type: 'rejoin', code: 'KVTR', token: 'secret' }]);
});

test('a socket that died in its sleep is replaced', async () => {
  const { first } = await start();
  vi.advanceTimersByTime(60_000);
  expect(first.sent).toMatchObject([{ type: 'ping' }]);
  vi.advanceTimersByTime(5_000);
  await socket(2);
});

test('a connection that never opens is tried again', async () => {
  seats.save(seat);
  const client = new ShowClient(null);
  client.start();
  const stalled = await socket(1);
  await vi.advanceTimersByTimeAsync(CONNECT_WITHIN_MS);
  expect(client.getState().connection).toBe('offline');
  const second = await socket(2);
  second.open();
  expect(second.sent).toMatchObject([{ type: 'rejoin' }]);
  // The old one is ignored from now on, and the new one is left alone.
  stalled.close();
  await vi.advanceTimersByTimeAsync(CONNECT_WITHIN_MS);
  expect(client.getState().connection).toBe('online');
  expect(FakeSocket.all).toHaveLength(2);
});

test('settings that never arrive are asked for again, and ignored if they turn up late', async () => {
  const replies: ((response: Response) => void)[] = [];
  vi.stubGlobal('fetch', () => new Promise((resolve) => replies.push(resolve)));
  new ShowClient(null).start();
  await vi.advanceTimersByTimeAsync(CONNECT_WITHIN_MS + 300);
  expect(replies).toHaveLength(2);
  replies[0]?.(Response.json({ wsUrl: 'ws://late' }));
  replies[1]?.(Response.json({ wsUrl: 'ws://backend' }));
  expect((await socket(1)).url).toBe('ws://backend');
});

test('an answered ping keeps the connection', async () => {
  const { client, first } = await start();
  vi.advanceTimersByTime(60_000);
  first.receive({ type: 'pong', id: first.sent.at(-1)?.id ?? '' });
  vi.advanceTimersByTime(5_000);
  expect(client.getState().connection).toBe('online');
});

test('a late answer to an earlier ping does not hide that the connection has died', async () => {
  const { client, first } = await start();
  window.dispatchEvent(new Event('online'));
  window.dispatchEvent(new Event('online'));
  const [earlier, later] = first.sent;
  expect(earlier?.id).not.toBe(later?.id);
  first.receive({ type: 'pong', id: earlier?.id ?? '' });
  vi.advanceTimersByTime(5_000);
  expect(client.getState().connection).toBe('offline');
});

test('an older view that arrives late is ignored', async () => {
  const { client, first } = await start();
  first.receive({ type: 'seated', ...seat });
  first.receive({ type: 'view', version: 5, view: view('New') });
  first.receive({ type: 'view', version: 4, view: view('Old') });
  expect(client.getState().view?.players[0]?.name).toBe('New');
});

test('a new room starts counting versions again', async () => {
  const { client, first } = await start();
  first.receive({ type: 'seated', ...seat });
  first.receive({ type: 'view', version: 50, view: view('Old room') });
  first.receive({ type: 'refused', reason: 'lost-seat', message: 'Join again.' });
  client.enter({ type: 'join', code: 'KVTR', name: 'Jo' });
  const second = await socket(2);
  second.open();
  second.receive({ type: 'seated', ...seat, token: 'another' });
  second.receive({ type: 'view', version: 2, view: view('New room') });
  expect(client.getState().view?.players[0]?.name).toBe('New room');
});

test('an older view is ignored even if the seat is confirmed late', async () => {
  const { client, first } = await start();
  client.enter({ type: 'join', code: 'KVTR', name: 'Jo' });
  first.receive({ type: 'view', version: 5, view: view('New') });
  first.receive({ type: 'seated', ...seat });
  first.receive({ type: 'view', version: 4, view: view('Old') });
  expect(client.getState().view?.players[0]?.name).toBe('New');
});

test('asks for the old seat until there is an answer', async () => {
  seats.save(seat);
  const { client, first } = await start();
  await vi.advanceTimersByTimeAsync(ASK_AGAIN_AFTER_MS);
  expect(first.sent.map(({ type }) => type)).toEqual(['rejoin', 'ping', 'rejoin']);
  first.receive({ type: 'pong', id: '1' });
  first.receive({ type: 'seated', ...seat });
  await vi.advanceTimersByTimeAsync(ASK_AGAIN_AFTER_MS);
  client.send({ type: 'start' });
  expect(first.sent.map(({ type }) => type)).toEqual(['rejoin', 'ping', 'rejoin', 'start']);
});

test('takes a seat from another tab over a new connection', async () => {
  const { client, first } = await start();
  client.takeSeat(seat);
  const second = await socket(2);
  expect(first.readyState).toBe(3);
  second.open();
  expect(first.sent).toEqual([]);
  expect(second.sent).toMatchObject([{ type: 'rejoin' }]);
  expect(client.getState().connection).toBe('online');

  // Refreshed before there was an answer.
  FakeSocket.all = [];
  const { first: refreshed } = await start();
  expect(refreshed.sent).toMatchObject([{ type: 'rejoin', token: seat.token }]);
});

test('a view that overtakes a takeover does not forget the seat another tab has since', async () => {
  const newer = { ...seat, code: 'BCDF', token: 'newer' };
  seats.save(newer);
  sessionStorage.clear();
  const { client } = await start();
  client.takeSeat(seat);
  const second = await socket(2);
  second.open();
  second.receive({ type: 'view', version: 4, view: view('Jo') });
  expect(seats.forThisBrowser()).toEqual(newer);
  second.receive({ type: 'seated', ...seat });
  expect(seats.forThisBrowser()).toMatchObject({ token: seat.token, name: 'Jo' });
});

test('gives up within ten seconds on a connection that never answers', async () => {
  const { client, first } = await start();
  client.enter({ type: 'join', code: 'KVTR', name: 'Jo' });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(first.readyState).toBe(3);
  await vi.advanceTimersByTimeAsync(400);
  const second = await socket(2);
  second.open();
  expect(second.sent[0]).toEqual(first.sent[0]);
});

test('failing to take a seat does not forget the one that another tab has since', async () => {
  const newer = { ...seat, code: 'BCDF', token: 'newer' };
  const { client } = await start();
  seats.save(newer);
  sessionStorage.clear();
  client.takeSeat(seat);
  expect(seats.forThisBrowser()).toEqual(newer);
  const second = await socket(2);
  second.open();
  second.receive({ type: 'refused', reason: 'lost-seat', message: 'Join again.' });
  expect(seats.forThisTab()).toBeNull();
  expect(seats.forThisBrowser()).toEqual(newer);
});

test('a lost seat goes back to the join form with a reason', async () => {
  seats.save(seat);
  const { client, first } = await start();
  first.receive({ type: 'refused', reason: 'lost-seat', message: 'Join again.' });
  expect(client.isReturning).toBe(false);
  expect(client.getState().problem).toBe('Join again.');
  expect(seats.forThisBrowser()).toBeNull();
});

test('a tab that has been replaced does not fight for the seat', async () => {
  const { client, first } = await start();
  first.receive({ type: 'replaced' });
  await vi.advanceTimersByTimeAsync(120_000);
  expect(client.getState().connection).toBe('replaced');
  expect(FakeSocket.all).toHaveLength(1);
});

const timed: RoomView['phase'] = {
  name: 'final-answering',
  prompt: '',
  finished: [],
  remainingMs: 3000,
  movesOnInMs: 5500,
};

test('reports that time is up just after the clock reaches zero, for the phase it was showing', async () => {
  const { first } = await start();
  first.receive({ type: 'seated', ...seat });
  first.receive({ type: 'view', version: 1, view: { ...view('Jo'), step: 7, phase: timed } });
  vi.advanceTimersByTime(5_400);
  expect(first.sent).toEqual([]);
  vi.advanceTimersByTime(600);
  expect(first.sent).toEqual([{ type: 'time-up', step: 7 }]);
});

test('a fresh view of the same phase does not put off the report that time is up', async () => {
  const { first } = await start();
  first.receive({ type: 'seated', ...seat });
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
  let now = 0;
  for (const next of [1000, 1900, 2000, 2100, 2199]) {
    const phase = { ...timed, movesOnInMs: Math.max(0, 2000 - now) };
    first.receive({ type: 'view', version: 1, view: { ...view('Jo'), step: 7, phase } });
    vi.advanceTimersByTime(next - now);
    now = next;
  }
  expect(first.sent).toEqual([]);
  // The first view set this moment: two seconds, plus half of the spread.
  vi.advanceTimersByTime(1);
  expect(first.sent).toEqual([{ type: 'time-up', step: 7 }]);
  vi.restoreAllMocks();
});

test('says nothing about time once the phase has moved on', async () => {
  const { first } = await start();
  first.receive({ type: 'seated', ...seat });
  first.receive({ type: 'view', version: 1, view: { ...view('Jo'), step: 7, phase: timed } });
  first.receive({ type: 'view', version: 2, view: { ...view('Jo'), step: 8 } });
  vi.advanceTimersByTime(10_000);
  expect(first.sent).toEqual([]);
});

test('goes back to the join screen when the host removes this player', async () => {
  const { client, first } = await start();
  first.receive({ type: 'view', version: 1, view: view('Jo') });
  first.receive({ type: 'refused', reason: 'lost-seat', message: 'Out' });
  expect(client.getState()).toMatchObject({ view: null, problem: 'Out' });
  expect(client.isReturning).toBe(false);
});

test('after a drop, says nothing about time until it has its seat back', async () => {
  const { client, first } = await start();
  first.receive({ type: 'seated', ...seat });
  const playing = { ...view('Jo'), step: 7, phase: timed };
  first.receive({ type: 'view', version: 1, view: playing });
  first.close();
  await vi.advanceTimersByTimeAsync(400);
  const second = await socket(2);
  second.open();
  expect(client.getState().isUpToDate).toBe(false);
  // Well past the old clock, but the backend has not found the seat yet.
  await vi.advanceTimersByTimeAsync(8_000);
  second.receive({ type: 'pong', id: '1' });
  client.send({ type: 'answer', step: 7, prompt: 0, text: 'Too keen' });
  expect(second.sent.map(({ type }) => type)).toEqual(['rejoin', 'ping', 'rejoin']);
  expect(client.getState().problem).toContain('reconnecting');

  second.receive({ type: 'seated', ...seat });
  expect(client.getState().isUpToDate).toBe(false);
  second.receive({ type: 'view', version: 2, view: playing });
  expect(client.getState().isUpToDate).toBe(true);
  await vi.advanceTimersByTimeAsync(6_000);
  expect(second.sent.map(({ type }) => type)).toEqual(['rejoin', 'ping', 'rejoin', 'time-up']);
});

test('after a drop, a view that overtakes the seat still counts', async () => {
  const { client, first } = await start();
  first.receive({ type: 'seated', ...seat });
  first.receive({ type: 'view', version: 1, view: view('Jo') });
  first.close();
  await vi.advanceTimersByTimeAsync(400);
  const second = await socket(2);
  second.open();
  second.receive({ type: 'view', version: 3, view: view('Jo') });
  expect(client.getState().isUpToDate).toBe(false);
  second.receive({ type: 'seated', ...seat });
  expect(client.getState().isUpToDate).toBe(true);
  second.receive({ type: 'view', version: 2, view: view('Older') });
  expect(client.getState().view?.players[0]?.name).toBe('Jo');
});

test('joining before the connection opens happens as soon as it does', async () => {
  const client = new ShowClient(null);
  client.start();
  const join = { type: 'join', code: 'KVTR', name: 'Jo' } as const;
  client.enter(join);
  expect(client.getState().problem).toBeNull();
  const first = await socket(1);
  client.enter(join);
  expect(first.sent).toEqual([]);
  first.open();
  expect(first.sent).toEqual([{ ...join, token: expect.stringMatching(/^[0-9a-f]{32}$/) }]);
});

test.each([
  { type: 'create', timers: {} } as const,
  { type: 'join', code: 'KVTR', name: 'Jo' } as const,
])('asks to $type with the same token until there is an answer', async (entry) => {
  const { client, first } = await start();
  client.enter(entry);
  expect(client.getState().isEntering).toBe(true);
  await vi.advanceTimersByTimeAsync(ASK_AGAIN_AFTER_MS);
  first.close();
  await socket(2);

  // As if the page was refreshed.
  FakeSocket.all = [];
  const { client: refreshed, first: again } = await start();
  const asked = [...first.sent, ...again.sent].filter(({ type }) => type === entry.type);
  expect(asked).toHaveLength(3);
  expect(new Set(asked.map(({ token }) => token)).size).toBe(1);

  again.receive({ type: 'refused', reason: 'name-taken', message: 'Taken' });
  expect(refreshed.getState().isEntering).toBe(false);
  refreshed.enter(entry);
  const next = await socket(2);
  next.open();
  expect(next.sent[0]?.type).toBe(entry.type);
  expect(next.sent[0]?.token).not.toBe(asked[0]?.token);
});

test('a late refusal of an earlier request leaves the corrected one alone', async () => {
  const { client, first } = await start();
  const taken = { type: 'refused', reason: 'name-taken', message: 'Taken' } as const;
  client.enter({ type: 'join', code: 'KVTR', name: 'Jo' });
  await vi.advanceTimersByTimeAsync(ASK_AGAIN_AFTER_MS);
  first.receive(taken);
  expect(client.getState()).toMatchObject({ isEntering: false, problem: 'Taken' });

  client.enter({ type: 'join', code: 'KVTR', name: 'Joanna' });
  first.receive(taken);
  expect(client.getState()).toMatchObject({ isEntering: true, problem: null });
  expect(seats.entry()).toMatchObject({ name: 'Joanna' });
  const second = await socket(2);
  second.open();
  expect(second.sent).toMatchObject([{ type: 'join', name: 'Joanna' }]);
});

test('losing a seat does not forget the one that another tab has since', async () => {
  seats.save(seat);
  const { first } = await start();
  localStorage.setItem('mattbox-seat', JSON.stringify({ ...seat, code: 'BCDF', token: 'other' }));
  first.receive({ type: 'refused', reason: 'lost-seat', message: 'Join again.' });
  expect(seats.forThisTab()).toBeNull();
  expect(seats.forThisBrowser()?.token).toBe('other');
});

test('late answers about a lost seat cannot touch the next one', async () => {
  const { client, first } = await start();
  const lost = { type: 'refused', reason: 'lost-seat', message: 'Join again.' } as const;
  first.receive({ type: 'seated', ...seat });
  first.receive(lost);
  client.enter({ type: 'join', code: 'BCDF', name: 'Jo' });
  first.receive(lost);
  expect(client.getState().isEntering).toBe(true);
  const second = await socket(2);
  second.open();
  expect(second.sent).toMatchObject([{ type: 'join', code: 'BCDF' }]);
  second.receive({ type: 'seated', ...seat, code: 'BCDF', token: 'next' });
  second.receive({ type: 'view', version: 1, view: view('Jo') });
  first.receive(lost);
  expect(client.getState().view).not.toBeNull();
  expect(seats.forThisTab()?.token).toBe('next');
});

test('works in a browser that blocks storage', async () => {
  for (const name of ['sessionStorage', 'localStorage'] as const) {
    vi.spyOn(window, name, 'get').mockImplementation(() => {
      throw new DOMException('Denied', 'SecurityError');
    });
  }
  const { client, first } = await start();
  client.enter({ type: 'join', code: 'KVTR', name: 'Jo' });
  first.receive({ type: 'seated', ...seat });
  first.receive({ type: 'view', version: 1, view: view('Jo') });
  expect(client.getState().view?.players[0]?.name).toBe('Jo');
  vi.restoreAllMocks();
});

test('a second request waits for the first, so one phone cannot be in two rooms', async () => {
  const { client, first } = await start();
  client.enter({ type: 'join', code: 'KVTR', name: 'Jo' });
  client.enter({ type: 'join', code: 'BCDF', name: 'Jo' });
  expect(first.sent).toMatchObject([{ type: 'join', code: 'KVTR' }]);
});

test('an unanswered request is dropped for a link to another room', async () => {
  const { client } = await start();
  client.enter({ type: 'join', code: 'KVTR', name: 'Jo' });
  FakeSocket.all = [];
  const { client: other, first } = await start('BCDF');
  expect(other.getState().isEntering).toBe(false);
  expect(first.sent).toEqual([]);
});

test('nothing is played until the seat is back, so a tap cannot lose it', async () => {
  seats.save(seat);
  const { client, first } = await start();
  client.send({ type: 'start' });
  expect(first.sent.map(({ type }) => type)).toEqual(['rejoin']);
  expect(client.getState().problem).toContain('reconnecting');
  first.receive({ type: 'seated', ...seat });
  client.send({ type: 'start' });
  expect(first.sent.map(({ type }) => type)).toEqual(['rejoin', 'start']);
});

test('once seated, a reconnect takes the seat instead of joining again', async () => {
  const { client, first } = await start();
  client.enter({ type: 'join', code: 'KVTR', name: 'Jo' });
  first.receive({ type: 'seated', ...seat });
  first.close();
  const second = await socket(2);
  second.open();
  expect(second.sent.map(({ type }) => type)).toEqual(['rejoin']);
});

test('taking an old seat before the connection opens asks for it once', async () => {
  const client = new ShowClient(null);
  client.start();
  client.takeSeat({ ...seat, name: 'Jo' });
  expect(client.getState().problem).toBeNull();
  const first = await socket(1);
  first.open();
  expect(first.sent).toEqual([{ type: 'rejoin', code: 'KVTR', token: 'secret' }]);
});

test('the clock allows for a slow connection, there and back', async () => {
  seats.save(seat);
  const { client, first } = await start();
  await vi.advanceTimersByTimeAsync(3_000);
  first.receive({ type: 'seated', ...seat });
  first.receive({ type: 'view', version: 1, view: { ...view('Jo'), phase: timed } });
  const { remainingMs } = timed;
  expect(client.getState().endsAt - performance.now()).toBeCloseTo(remainingMs - 3_000);

  // The connection gets better, and the next ping notices.
  while (first.sent.at(-1)?.type !== 'ping') await vi.advanceTimersByTimeAsync(10);
  const ping = first.sent.at(-1);
  await vi.advanceTimersByTimeAsync(200);
  first.receive({ type: 'pong', id: ping?.id ?? '' });
  first.receive({ type: 'view', version: 2, view: { ...view('Jo'), phase: timed } });
  expect(client.getState().endsAt - performance.now()).toBeCloseTo(remainingMs - 200, -2);
});

describe('leaving', () => {
  async function seated() {
    const { client, first } = await start();
    first.receive({ type: 'seated', ...seat });
    first.receive({ type: 'view', version: 1, view: view('Jo') });
    return { client, first };
  }

  test('forgets the seat once the backend knows, and starts afresh', async () => {
    const { client, first } = await seated();
    client.leave();
    client.leave();
    expect(first.sent).toEqual([{ type: 'leave' }]);
    expect(client.getState().view).not.toBeNull();
    first.receive({ type: 'left' });
    expect(client.getState()).toMatchObject({ view: null, problem: null });
    expect([seats.forThisTab(), seats.forThisBrowser()]).toEqual([null, null]);
    const second = await socket(2);
    second.open();
    expect(second.sent).toEqual([]);
  });

  test('joining the same room again brings back the seat, but only once', async () => {
    const { client, first } = await seated();
    client.leave();
    first.receive({ type: 'left' });
    const second = await socket(2);
    second.open();
    client.enter({ type: 'join', code: 'KVTR', name: 'Jo' });
    expect(second.sent).toMatchObject([{ type: 'join', token: 'secret' }]);

    // Every tab has its own.
    sessionStorage.clear();
    const otherTab = new ShowClient(null);
    otherTab.start();
    const third = await socket(3);
    third.open();
    otherTab.enter({ type: 'join', code: 'KVTR', name: 'Dan' });
    expect(third.sent.at(-1)?.token).not.toBe('secret');
  });

  test('another room gets a new seat', async () => {
    const { client, first } = await seated();
    client.leave();
    first.receive({ type: 'left' });
    const second = await socket(2);
    second.open();
    client.enter({ type: 'join', code: 'BCDF', name: 'Jo' });
    expect(second.sent.at(-1)?.token).not.toBe('secret');
  });

  test('works while the connection is down', async () => {
    const { client, first } = await seated();
    first.close();
    client.leave();
    expect(client.getState().view).toBeNull();
    const second = await socket(2);
    second.open();
    expect(second.sent).toEqual([]);
  });

  test('does not take the seat back if the connection drops before the answer', async () => {
    const { client, first } = await seated();
    client.leave();
    first.close();
    const second = await socket(2);
    second.open();
    expect(client.getState().view).toBeNull();
    expect(second.sent).toEqual([]);
  });

  test('a refresh before the answer does not take the seat back', async () => {
    const { client } = await seated();
    client.leave();
    const refreshed = new ShowClient(null);
    refreshed.start();
    const second = await socket(2);
    second.open();
    expect(refreshed.isReturning).toBe(false);
    expect(second.sent).toEqual([]);
  });

  test('is sent even if the view came before news of the seat, which must not be saved', async () => {
    seats.save(seat);
    const { client, first } = await start();
    first.receive({ type: 'view', version: 1, view: view('Jo') });
    client.leave();
    expect(first.sent.map(({ type }) => type)).toEqual(['rejoin', 'leave']);
    first.receive({ type: 'seated', ...seat });
    first.receive({ type: 'view', version: 2, view: view('Jo') });
    expect([seats.forThisTab(), seats.forThisBrowser()]).toEqual([null, null]);
    vi.advanceTimersByTime(ASK_AGAIN_AFTER_MS - 1);
    expect(first.sent.filter(({ type }) => type === 'rejoin')).toHaveLength(1);
  });

  test('works for someone who has just joined, before news of their seat', async () => {
    const { client, first } = await start();
    client.enter({ type: 'join', code: 'KVTR', name: 'Jo' });
    const token = first.sent[0]?.token;
    first.receive({ type: 'view', version: 1, view: view('Jo') });
    client.leave();
    expect(first.sent.map(({ type }) => type)).toEqual(['join', 'leave']);
    vi.advanceTimersByTime(ASK_AGAIN_AFTER_MS - 1);
    expect(first.sent).toHaveLength(2);
    expect([seats.entry(), seats.forThisTab(), seats.forThisBrowser()]).toEqual([null, null, null]);
    first.receive({ type: 'left' });
    expect(client.getState()).toMatchObject({ view: null, isEntering: false });
    const second = await socket(2);
    second.open();
    client.enter({ type: 'join', code: 'KVTR', name: 'Jo' });
    expect(second.sent).toMatchObject([{ type: 'join', token }]);
  });

  test('waits for the seat if it is still being asked for', async () => {
    seats.save(seat);
    const { client, first } = await start();
    client.leave();
    expect(first.sent.map(({ type }) => type)).toEqual(['rejoin']);
    first.receive({ type: 'seated', ...seat });
    expect(first.sent.map(({ type }) => type)).toEqual(['rejoin', 'leave']);
    first.receive({ type: 'left' });
    expect(client.isReturning).toBe(false);
    expect(seats.forThisTab()).toBeNull();
  });

  test('says nothing about a seat that had already gone', async () => {
    const { client, first } = await seated();
    client.leave();
    first.receive({ type: 'refused', reason: 'too-late', message: 'Too late' });
    expect(client.getState()).toMatchObject({ view: { code: 'KVTR' }, problem: null });
    first.receive({ type: 'refused', reason: 'lost-seat', message: 'No seat' });
    expect(client.getState()).toMatchObject({ view: null, problem: null });
  });

  test('a replaced screen can start over, and the other one keeps the seat', async () => {
    const { client, first } = await seated();
    first.receive({ type: 'replaced' });
    client.startOver();
    const second = await socket(2);
    second.open();
    expect(client.getState()).toMatchObject({ view: null, connection: 'online' });
    expect(second.sent).toEqual([]);
    expect(seats.forThisTab()).toBeNull();
    expect(seats.forThisBrowser()).toMatchObject(seat);
  });

  test('a refreshed phone that cannot connect can still leave', async () => {
    seats.save(seat);
    const client = new ShowClient(null);
    client.start();
    await socket(1);
    expect(client.isReturning).toBe(true);
    client.leave();
    expect(client.isReturning).toBe(false);
    expect(seats.forThisBrowser()).toBeNull();
  });

  test('does not wait for ever for an answer', async () => {
    const { client } = await seated();
    client.leave();
    vi.advanceTimersByTime(ASK_AGAIN_AFTER_MS);
    expect(client.getState().view).toBeNull();
  });

  test('drops the room from the link, so that the phone can join or host another', async () => {
    window.history.replaceState(null, '', '/?room=KVTR&answer=5');
    const { client, first } = await seated();
    client.leave();
    first.receive({ type: 'left' });
    expect(window.location.search).toBe('?answer=5');
    window.history.replaceState(null, '', '/');
  });
});

describe('drawings', () => {
  const drawing: Drawing = [[0, 1, 'AAAA']];
  /** Someone's turn to describe a sketch. The version goes up each time, as it does for real. */
  let version = 1;
  const describing = (sketch: string | null): ServerMessage => ({
    type: 'view',
    version: version++,
    view: {
      ...view('Jo'),
      phase: {
        name: 'captioning',
        turn: 2,
        of: 3,
        yours: sketch === null ? null : { sketch, sent: false },
        remainingMs: 1000,
        movesOnInMs: 3000,
      },
    },
  });
  const askedFor = ({ sent }: FakeSocket) =>
    sent.filter(({ type }) => type === 'get-drawing').map(({ id }) => id);

  test('are asked for once, however often the view comes', async () => {
    const { client, first } = await start();
    first.receive(describing('d1'));
    first.receive(describing('d1'));
    expect(askedFor(first)).toEqual(['d1']);
    first.receive({ type: 'drawing', id: 'd1', drawing });
    first.receive(describing('d1'));
    expect(askedFor(first)).toEqual(['d1']);
    expect(client.getState().drawings).toEqual({ d1: drawing });
  });

  test('that never came are asked for again on a new connection', async () => {
    seats.save(seat);
    const { client, first } = await start();
    first.receive(describing('d1'));
    first.receive(describing('d2'));
    first.receive({ type: 'drawing', id: 'd1', drawing });
    first.close();
    const second = await socket(2);
    second.open();
    second.receive(describing('d1'));
    second.receive(describing('d2'));
    expect(askedFor(second)).toEqual(['d2']);
    expect(client.getState().drawings).toEqual({ d1: drawing });
  });

  test('that were refused are asked for again if they come back into view', async () => {
    const { client, first } = await start();
    first.receive(describing('d1'));
    first.receive({ type: 'drawing', id: 'd1', drawing: null });
    expect(client.getState().drawings).toEqual({});
    expect(askedFor(first)).toEqual(['d1']);
    first.receive(describing('d1'));
    expect(askedFor(first)).toEqual(['d1', 'd1']);
  });

  test('that get no answer are asked for again, until one comes or they are not needed', async () => {
    const { client, first } = await start();
    first.receive(describing('d1'));
    await vi.advanceTimersByTimeAsync(ASK_AGAIN_AFTER_MS);
    expect(askedFor(first)).toEqual(['d1', 'd1']);
    first.receive({ type: 'drawing', id: 'd1', drawing });
    await vi.advanceTimersByTimeAsync(ASK_AGAIN_AFTER_MS);
    expect(askedFor(first)).toEqual(['d1', 'd1']);
    expect(client.getState().drawings).toEqual({ d1: drawing });

    first.receive(describing('d2'));
    first.receive(describing(null));
    await vi.advanceTimersByTimeAsync(ASK_AGAIN_AFTER_MS);
    expect(askedFor(first)).toEqual(['d1', 'd1', 'd2']);
  });

  test('are forgotten in the lobby', async () => {
    const { client, first } = await start();
    first.receive(describing('d1'));
    first.receive({ type: 'drawing', id: 'd1', drawing });
    first.receive({ type: 'view', version: version++, view: view('Jo') });
    expect(client.getState().drawings).toEqual({});
  });
});
