import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from './App';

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
  from.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }));

beforeEach(() => {
  Reflect.deleteProperty(FakeSocket, 'last');
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('fetch', async () => Response.json({ wsUrl: 'ws://backend' }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('says the stage is ready only once the backend answers this ping', async () => {
  render(<App />);
  const backend = await socket();
  expect(backend.url).toBe('ws://backend');

  backend.dispatchEvent(new Event('open'));
  const { type, id } = JSON.parse(backend.sent[0] ?? '');
  expect(type).toBe('ping');

  receive(backend, { type: 'pong', id: 'someone else' });
  expect(screen.getByRole('status').textContent).toContain('Warming up');

  receive(backend, { type: 'pong', id });
  await screen.findByText('The stage is ready.');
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
