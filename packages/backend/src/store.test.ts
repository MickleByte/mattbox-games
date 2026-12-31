import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand } from '@aws-sdk/lib-dynamodb';
import { createRoom, resolveTimers } from '@mattbox/game';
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

test('a connection belongs to one room for good', async () => {
  const store = dynamoStore(db, 'test');
  await store.addConnection('c3', 0);
  const bound = await Promise.all(
    ['KVTR', 'BCDF'].map((code) => store.bindConnection('c3', code, 0)),
  );
  expect(bound.sort()).toEqual([false, true]);
  const code = (await store.roomCodeFor('c3')) ?? '';
  expect(await store.bindConnection('c3', code, 0)).toBe(true);
});

test('a late message cannot bring back a connection that has closed', async () => {
  const store = dynamoStore(db, 'test');
  await store.addConnection('c2', 0);
  await store.removeConnection('c2');
  await store.touchConnection('c2', 0);
  expect(await store.bindConnection('c2', 'KVTR', 0)).toBe(false);
  const Key = { pk: 'CONNECTION#c2', sk: 'META' };
  expect((await db.send(new GetCommand({ TableName: 'test', Key }))).Item).toBeUndefined();
});

test('any other failure to keep a connection is reported', async () => {
  const send = async () => Promise.reject(new Error('down'));
  const store = dynamoStore({ send } as never, 'test');
  await expect(store.touchConnection('c1', 0)).rejects.toThrow('down');
  await expect(store.bindConnection('c1', 'KVTR', 0)).rejects.toThrow('down');
});

test('a slow save cannot overwrite a newer room that got the same code', async () => {
  const store = dynamoStore(db, 'test');
  const HOURS = 60 * 60 * 1000;
  const roomOf = (token: string) =>
    createRoom({
      code: 'KVTR',
      timers: resolveTimers({}),
      host: { token, connectionId: null, connectedAt: 0 },
    });
  await store.saveRoom({ room: roomOf('old'), version: 1 }, 0, 0);
  expect(await store.saveRoom({ room: roomOf('new'), version: 1 }, 0, 7 * HOURS)).toBe(true);
  expect(await store.saveRoom({ room: roomOf('old'), version: 2 }, 1, 7 * HOURS)).toBe(false);
  expect(await store.saveRoom({ room: roomOf('new'), version: 2 }, 1, 7 * HOURS)).toBe(true);
});

test('closing a room cannot remove a newer one that got the same code', async () => {
  const store = dynamoStore(db, 'test');
  const roomOf = (token: string) =>
    createRoom({
      code: 'CLSD',
      timers: resolveTimers(),
      host: { token, connectionId: null, connectedAt: 0 },
    });
  await store.saveRoom({ room: roomOf('new'), version: 1 }, 0, 0);
  expect(await store.removeRoom(roomOf('old'))).toBeNull();
  expect(await store.loadRoom('CLSD', 0)).not.toBeNull();
  expect(await store.removeRoom(roomOf('new'))).toEqual(roomOf('new'));
  expect(await store.loadRoom('CLSD', 0)).toBeNull();
  expect(await store.removeRoom(roomOf('new'))).toBeNull();
});

test('a drawing has its own item, which outlasts a long break in the show', async () => {
  const store = dynamoStore(db, 'test');
  const drawing = [[0, 1, 'AAAA']] as const;
  await store.saveDrawing('KVTR', 'd1', [...drawing], 1_000_500);
  const Key = { pk: 'ROOM#KVTR', sk: 'DRAWING#d1' };
  const { Item } = await db.send(new GetCommand({ TableName: 'test', Key }));
  expect(Item?.ttl).toBe(1000 + 24 * 60 * 60);
  expect(await store.loadDrawing('KVTR', 'd1')).toEqual(drawing);
  expect(await store.loadDrawing('BCDF', 'd1')).toBeNull();
});
