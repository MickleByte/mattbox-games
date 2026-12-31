import { GoneException } from '@aws-sdk/client-apigatewaymanagementapi';
import { expect, test, vi } from 'vitest';
import { apiGatewaySender } from './sender';

const message = { type: 'pong', id: '1' } as const;

test('sends JSON to the connection', async () => {
  const send = vi.fn(async () => ({}));
  expect(await apiGatewaySender({ send })('c1', message)).toBe(true);
  expect(send).toHaveBeenCalledWith(
    expect.objectContaining({
      input: { ConnectionId: 'c1', Data: '{"type":"pong","id":"1"}' },
    }),
  );
});

test('reports a connection that has gone', async () => {
  const send = vi.fn().mockRejectedValue(new GoneException({ $metadata: {}, message: 'gone' }));
  expect(await apiGatewaySender({ send })('c1', message)).toBe(false);
});

test('does not hide other failures', async () => {
  const send = vi.fn().mockRejectedValue(new Error('throttled'));
  await expect(apiGatewaySender({ send })('c1', message)).rejects.toThrow('throttled');
});
