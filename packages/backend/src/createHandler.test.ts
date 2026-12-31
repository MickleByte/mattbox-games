import { expect, test, vi } from 'vitest';
import { createHandler, type SocketEvent } from './createHandler';

function setup() {
  const store = {
    addConnection: vi.fn(async () => {}),
    touchConnection: vi.fn(async () => {}),
    removeConnection: vi.fn(async () => {}),
  };
  const send = vi.fn(async () => true);
  const handler = createHandler({ store, send, now: () => 1000 });
  const event = (eventType: SocketEvent['requestContext']['eventType'], body?: string) =>
    handler({
      requestContext: { connectionId: 'c1', eventType },
      ...(body === undefined ? {} : { body }),
    });
  return { store, send, event };
}

test('remembers a new connection', async () => {
  const { store, send, event } = setup();
  expect(await event('CONNECT')).toEqual({ statusCode: 200 });
  expect(store.addConnection).toHaveBeenCalledWith('c1', 1000);
  expect(send).not.toHaveBeenCalled();
});

test('forgets a closed connection', async () => {
  const { store, event } = setup();
  await event('DISCONNECT');
  expect(store.removeConnection).toHaveBeenCalledWith('c1');
});

test('answers a ping after it has reached the database', async () => {
  const { store, send, event } = setup();
  await event('MESSAGE', '{"type":"ping","id":"7"}');
  expect(store.touchConnection).toHaveBeenCalledWith('c1', 1000);
  expect(send).toHaveBeenCalledWith('c1', { type: 'pong', id: '7' });
});

test('does not claim success when the database is down', async () => {
  const { store, send, event } = setup();
  store.touchConnection.mockRejectedValue(new Error('down'));
  await expect(event('MESSAGE', '{"type":"ping","id":"7"}')).rejects.toThrow('down');
  expect(send).not.toHaveBeenCalled();
});

test.each([undefined, 'rubbish'])('answers %j with an error and stores nothing', async (body) => {
  const { store, send, event } = setup();
  await event('MESSAGE', body);
  expect(send).toHaveBeenCalledWith('c1', expect.objectContaining({ type: 'error' }));
  expect(store.touchConnection).not.toHaveBeenCalled();
});
