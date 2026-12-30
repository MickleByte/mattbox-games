import { ApiGatewayManagementApiClient } from '@aws-sdk/client-apigatewaymanagementapi';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { createRoom, resolveTimers } from '@mattbox/game';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { WebSocket } from 'ws';
import { createHandler } from '../src/createHandler';
import { apiGatewaySender, type Send } from '../src/sender';
import { dynamoStore } from '../src/store';
import { startDatabase } from './database';
import { startGateway } from './gateway';

const TABLE = 'test';
let database: Awaited<ReturnType<typeof startDatabase>>;
let gateway: Awaited<ReturnType<typeof startGateway>>;
let db: DynamoDBDocumentClient;
let send: Send;

beforeAll(async () => {
  database = await startDatabase(TABLE);
  db = DynamoDBDocumentClient.from(new DynamoDBClient(database.config));
  const store = dynamoStore(db, TABLE);
  gateway = await startGateway(0, (event) =>
    createHandler({
      store,
      send: (...args) => send(...args),
      now: Date.now,
      randomInt: () => 0,
      newId: () => 'id',
      passwordHash: '',
    })(event),
  );
  send = apiGatewaySender(
    new ApiGatewayManagementApiClient({
      ...database.config,
      endpoint: `http://localhost:${gateway.port}`,
    }),
  );
});
afterAll(() => {
  gateway.stop();
  database.stop();
});

test('a ping goes through the handler, the database and back', async () => {
  const socket = new WebSocket(`ws://localhost:${gateway.port}`);
  const reply = new Promise((resolve) => socket.once('message', (data) => resolve(String(data))));
  socket.once('open', () => socket.send('{"type":"ping","id":"42"}'));
  expect(JSON.parse(String(await reply))).toEqual({ type: 'pong', id: '42' });
  socket.close();
});

test('sending to a closed connection reports that it has gone', async () => {
  expect(await send('nobody', { type: 'pong', id: '1' })).toBe(false);
});

test('a save based on an old version is refused', async () => {
  const store = dynamoStore(db, TABLE);
  const room = createRoom({
    code: 'KVTR',
    timers: resolveTimers(),
    host: { token: 't', connectionId: null },
  });
  expect(await store.saveRoom({ room, version: 1 }, 0, 1000)).toBe(true);
  expect(await store.saveRoom({ room, version: 1 }, 0, 1000)).toBe(false);
  expect(await store.saveRoom({ room, version: 2 }, 1, 1000)).toBe(true);
  expect(await store.saveRoom({ room, version: 2 }, 1, 1000)).toBe(false);
  expect(await store.loadRoom('KVTR', 1000)).toEqual({ room, version: 2 });
});

test('a malformed connection ID is refused, and the server carries on', async () => {
  const url = `http://localhost:${gateway.port}`;
  const bad = await fetch(`${url}/@connections/%E0%A4%A`, { method: 'POST', body: '{}' });
  expect(bad.status).toBe(400);
  expect((await fetch(`${url}/health`)).status).toBe(200);
});

test('only this computer can reach the gateway', () => {
  expect(['127.0.0.1', '::1']).toContain(gateway.address);
});
