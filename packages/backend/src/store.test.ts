import { expect, test, vi } from 'vitest';
import { dynamoStore } from './store';

const Item = { pk: 'CONNECTION#c1', sk: 'META', lastSeenAt: 1_000_500, ttl: 1000 + 10_800 };

test('connections expire, in seconds as DynamoDB expects', async () => {
  const send = vi.fn(async () => ({}));
  await dynamoStore({ send }, 'table').addConnection('c1', 1_000_500);
  expect(send).toHaveBeenCalledWith(
    expect.objectContaining({ input: { TableName: 'table', Item } }),
  );
});

test('a late message cannot bring back a connection that has closed', async () => {
  const refused = Object.assign(new Error(), { name: 'ConditionalCheckFailedException' });
  const send = vi.fn(async () => Promise.reject(refused));
  await dynamoStore({ send }, 'table').touchConnection('c1', 1_000_500);
  const ConditionExpression = 'attribute_exists(pk)';
  expect(send).toHaveBeenCalledWith(
    expect.objectContaining({ input: { TableName: 'table', Item, ConditionExpression } }),
  );
});

test('any other failure to keep a connection is reported', async () => {
  const send = vi.fn(async () => Promise.reject(new Error('down')));
  await expect(dynamoStore({ send }, 'table').touchConnection('c1', 0)).rejects.toThrow('down');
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
