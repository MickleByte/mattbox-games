import type { RoomView, ServerMessage } from '@mattbox/game';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CONNECT_WITHIN_MS, DOUBLE_TAP_MS, ShowClient } from './ShowClient';
import { seats } from './seats';

class FakeSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: { type: string }[] = [];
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
  seats.clear();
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
  first.receive({ type: 'pong', id: '1' });
  vi.advanceTimersByTime(5_000);
  expect(client.getState().connection).toBe('online');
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
  first.receive({ type: 'seated', ...seat, token: 'another' });
  first.receive({ type: 'view', version: 2, view: view('New room') });
  expect(client.getState().view?.players[0]?.name).toBe('New room');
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
};

test('reports that time is up just after the clock reaches zero, for the phase it was showing', async () => {
  const { first } = await start();
  first.receive({ type: 'seated', ...seat });
  first.receive({ type: 'view', version: 1, view: { ...view('Jo'), step: 7, phase: timed } });
  vi.advanceTimersByTime(3_900);
  expect(first.sent).toEqual([]);
  vi.advanceTimersByTime(600);
  expect(first.sent).toEqual([{ type: 'time-up', step: 7 }]);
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
  first.receive({ type: 'refused', reason: 'removed', message: 'Out' });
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
  // Well past the old clock, but the backend has not found the seat yet.
  await vi.advanceTimersByTimeAsync(8_000);
  client.send({ type: 'answer', step: 7, prompt: 0, text: 'Too keen' });
  expect(second.sent.map(({ type }) => type)).toEqual(['rejoin']);
  expect(client.getState().problem).toContain('reconnecting');

  second.receive({ type: 'seated', ...seat });
  second.receive({ type: 'view', version: 2, view: playing });
  await vi.advanceTimersByTimeAsync(5_000);
  expect(second.sent.map(({ type }) => type)).toEqual(['rejoin', 'time-up']);
});

test('joining before the connection opens happens as soon as it does', async () => {
  const client = new ShowClient(null);
  client.start();
  const join = { type: 'join', code: 'KVTR', name: 'Jo' } as const;
  client.send(join);
  expect(client.getState().problem).toBeNull();
  const first = await socket(1);
  client.send(join);
  expect(first.sent).toEqual([]);
  first.open();
  expect(first.sent).toEqual([join]);
});

test('tapping “Host” twice opens one room, but trying again later works', async () => {
  const { client, first } = await start();
  const create = { type: 'create', timers: {} } as const;
  client.send(create);
  client.send(create);
  expect(first.sent).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(DOUBLE_TAP_MS);
  client.send(create);
  expect(first.sent).toHaveLength(2);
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
