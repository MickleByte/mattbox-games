import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { App } from './App';
import { READY_WITHIN_MS } from './useBackendCheck';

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

describe('gives up in the end when', () => {
  const openAndHearNothing = async () => {
    await act(() => vi.advanceTimersByTimeAsync(0));
    FakeSocket.last.dispatchEvent(new Event('open'));
    receive(FakeSocket.last, { type: 'pong', id: 'someone else' });
  };

  test.each([
    ['the config never arrives', () => vi.stubGlobal('fetch', () => new Promise(() => {})), null],
    ['the connection never opens', () => {}, null],
    ['the backend never answers', () => {}, openAndHearNothing],
  ])('%s', async (_, before, after) => {
    vi.useFakeTimers();
    before();
    render(<App />);
    await after?.();
    await act(() => vi.advanceTimersByTimeAsync(READY_WITHIN_MS - 1));
    expect(screen.getByRole('status').textContent).toContain('Warming up');
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(screen.getByRole('status').textContent).toContain('lost the stage');
  });
});

test('a late config or answer cannot bring the page back after it has given up', async () => {
  vi.useFakeTimers();
  render(<App />);
  await act(() => vi.advanceTimersByTimeAsync(0));
  const backend = FakeSocket.last;
  backend.dispatchEvent(new Event('open'));
  const { id } = JSON.parse(backend.sent[0] ?? '');
  await act(() => vi.advanceTimersByTimeAsync(READY_WITHIN_MS));
  receive(backend, { type: 'pong', id });
  expect(screen.getByRole('status').textContent).toContain('lost the stage');

  cleanup();
  Reflect.deleteProperty(FakeSocket, 'last');
  let reply = (_: Response) => {};
  vi.stubGlobal('fetch', () => new Promise<Response>((resolve) => (reply = resolve)));
  render(<App />);
  await act(() => vi.advanceTimersByTimeAsync(READY_WITHIN_MS));
  reply(Response.json({ wsUrl: 'ws://backend' }));
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(FakeSocket.last).toBeUndefined();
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
