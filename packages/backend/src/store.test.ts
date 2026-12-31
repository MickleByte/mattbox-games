import { expect, test, vi } from 'vitest';
import { dynamoStore } from './store';

test('connections expire, in seconds as DynamoDB expects', async () => {
  const send = vi.fn(async () => ({}));
  await dynamoStore({ send }, 'table').touchConnection('c1', 1_000_500);
  expect(send).toHaveBeenCalledWith(
    expect.objectContaining({
      input: {
        TableName: 'table',
        Item: { pk: 'CONNECTION#c1', sk: 'META', lastSeenAt: 1_000_500, ttl: 1000 + 10_800 },
      },
    }),
  );
});

test('removes a connection by its key', async () => {
  const send = vi.fn(async () => ({}));
  await dynamoStore({ send }, 'table').removeConnection('c1');
  expect(send).toHaveBeenCalledWith(
    expect.objectContaining({
      input: { TableName: 'table', Key: { pk: 'CONNECTION#c1', sk: 'META' } },
    }),
  );
});
