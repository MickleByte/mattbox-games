import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from './App';
import { REPLY_MS } from './useBackendCheck';

class FakeSocket extends EventTarget {
  static last: FakeSocket;
  sent: string[] = [];
  constructor(readonly url: string) {
    super();
    FakeSocket.last = this;
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {}
}

const socket = async () => {
  await vi.waitFor(() => expect(FakeSocket.last).toBeDefined());
  return FakeSocket.last;
};
const receive = (from: FakeSocket, message: object) =>
  // Inside act, so that the page has settled before the test looks at it.
  act(() => {
    from.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }));
  });

beforeEach(() => {
  Reflect.deleteProperty(FakeSocket, 'last');
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('fetch', async () => Response.json({ wsUrl: 'ws://backend' }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('says the stage is ready only once the backend answers this ping', async () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: 'Mattbox' })).toBeDefined();
  const backend = await socket();
  expect(backend.url).toBe('ws://backend');

  backend.dispatchEvent(new Event('open'));
  const { type, id } = JSON.parse(backend.sent[0] ?? '');
  expect(type).toBe('ping');

  receive(backend, { type: 'pong', id: 'someone else' });
  expect(screen.getByRole('status').textContent).toContain('Warming up');

  receive(backend, { type: 'pong', id });
  expect(screen.getByRole('status').textContent).toBe('The stage is ready.');
});

test('gives up when the connection opens but the backend never answers', async () => {
  render(<App />);
  const backend = await socket();
  vi.useFakeTimers();
  backend.dispatchEvent(new Event('open'));
  receive(backend, { type: 'pong', id: 'someone else' });
  act(() => vi.advanceTimersByTime(REPLY_MS - 1));
  expect(screen.getByRole('status').textContent).toContain('Warming up');
  act(() => vi.advanceTimersByTime(1));
  expect(screen.getByRole('status').textContent).toContain('lost the stage');
});

test('says so when the connection drops', async () => {
  render(<App />);
  (await socket()).dispatchEvent(new Event('close'));
  await screen.findByText(/lost the stage/);
});

test('says so when there is no config', async () => {
  vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
  render(<App />);
  await screen.findByText(/lost the stage/);
});
