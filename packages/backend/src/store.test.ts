import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand } from '@aws-sdk/lib-dynamodb';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { startDatabase } from '../local/database';
import { dynamoStore } from './store';

let database: Awaited<ReturnType<typeof startDatabase>>;
let db: DynamoDBDocumentClient;
beforeAll(async () => {
  database = await startDatabase('test');
  db = DynamoDBDocumentClient.from(new DynamoDBClient(database.config));
});
afterAll(() => database.stop());

test('connections expire three hours after they were last heard from, in whole seconds', async () => {
  const store = dynamoStore(db, 'test');
  const Key = { pk: 'CONNECTION#c1', sk: 'META' };
  const ttl = async () =>
    (await db.send(new GetCommand({ TableName: 'test', Key }))).Item?.ttl as number;

  await store.addConnection('c1', 1_000_500);
  expect(await ttl()).toBe(1000 + 3 * 60 * 60);
  await store.touchConnection('c1', 1_500_500);
  expect(await ttl()).toBe(1500 + 3 * 60 * 60);
  await store.bindConnection('c1', 'KVTR', 2_000_500);
  expect(await ttl()).toBe(2000 + 3 * 60 * 60);
});

test('a late message cannot bring back a connection that has closed', async () => {
  const store = dynamoStore(db, 'test');
  await store.addConnection('c2', 0);
  await store.removeConnection('c2');
  await store.touchConnection('c2', 0);
  await store.bindConnection('c2', 'KVTR', 0);
  const Key = { pk: 'CONNECTION#c2', sk: 'META' };
  expect((await db.send(new GetCommand({ TableName: 'test', Key }))).Item).toBeUndefined();
});
