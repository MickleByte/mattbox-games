import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { connect } from 'node:net';
import { ApiGatewayManagementApiClient } from '@aws-sdk/client-apigatewaymanagementapi';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
} from '@aws-sdk/lib-dynamodb';
import { createRoom, resolveTimers } from '@mattbox/game';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { WebSocket } from 'ws';
import { createHandler } from '../src/createHandler';
import { apiGatewaySender, type Send } from '../src/sender';
import { SKETCH_PACK } from '../src/sketchPack';
import { STARTER_PACK } from '../src/starterPack';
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
    host: { token: 't', connectionId: null, connectedAt: 0 },
  });
  expect(await store.saveRoom({ room, version: 1 }, 0, 1000)).toBe(true);
  expect(await store.saveRoom({ room, version: 1 }, 0, 1000)).toBe(false);
  expect(await store.saveRoom({ room, version: 2 }, 1, 1000)).toBe(true);
  expect(await store.saveRoom({ room, version: 2 }, 1, 1000)).toBe(false);
  expect(await store.loadRoom('KVTR', 1000)).toEqual({ room, version: 2 });
});

test('a deployment fills an empty table with prompts, and leaves edited ones alone', async () => {
  const { endpoint, region, credentials } = database.config;
  vi.stubEnv('TABLE_NAME', TABLE);
  vi.stubEnv('AWS_ENDPOINT_URL_DYNAMODB', endpoint);
  vi.stubEnv('AWS_REGION', region);
  vi.stubEnv('AWS_ACCESS_KEY_ID', credentials.accessKeyId);
  vi.stubEnv('AWS_SECRET_ACCESS_KEY', credentials.secretAccessKey);
  const { handler: fillPrompts } = await import('../src/fillPrompts');
  const Key = { pk: 'PROMPTS', sk: 'META' };
  const saved = async () => (await db.send(new GetCommand({ TableName: TABLE, Key }))).Item;

  expect(await saved()).toBeUndefined();
  await fillPrompts();
  expect(await saved()).toEqual({ ...Key, ...STARTER_PACK });
  const edited = { ...Key, normal: ['Only this'], final: ['And this'] };
  await db.send(new PutCommand({ TableName: TABLE, Item: edited }));
  // As a database would be from before Sketchy Lines.
  const sketchKey = { pk: 'PROMPTS', sk: 'SKETCH' };
  const savedSketch = async () =>
    (await db.send(new GetCommand({ TableName: TABLE, Key: sketchKey }))).Item;
  expect(await savedSketch()).toEqual({ ...sketchKey, ...SKETCH_PACK });
  await db.send(new DeleteCommand({ TableName: TABLE, Key: sketchKey }));
  await fillPrompts();
  expect(await saved()).toEqual(edited);
  expect(await savedSketch()).toEqual({ ...sketchKey, ...SKETCH_PACK });
  vi.unstubAllEnvs();
});

test('a malformed connection ID is refused, and the server carries on', async () => {
  const url = `http://localhost:${gateway.port}`;
  const bad = await fetch(`${url}/@connections/%E0%A4%A`, { method: 'POST', body: '{}' });
  expect(bad.status).toBe(400);
  expect((await fetch(`${url}/health`)).status).toBe(200);
});

test('a message that is too big is refused, and the server carries on', async () => {
  const url = `http://localhost:${gateway.port}`;
  const request = connect(gateway.port, 'localhost');
  await once(request, 'connect');
  // It never says how big it is, and never ends.
  request.write('POST /@connections/nobody HTTP/1.1\r\nHost: localhost\r\n');
  request.write('Transfer-Encoding: chunked\r\n\r\n');
  const chunk = `10000\r\n${'x'.repeat(0x10000)}\r\n`;
  for (let i = 0; i < 3; i++) request.write(chunk);
  const [reply] = await once(request, 'data');
  expect(String(reply)).toContain(' 413 ');
  request.destroy();
  expect((await fetch(`${url}/health`)).status).toBe(200);
});

test('a request that breaks off half way does not stop the server', async () => {
  let connectionId = '';
  const other = await startGateway(0, async ({ requestContext }) => {
    connectionId = requestContext.connectionId;
    return { statusCode: 200 };
  });
  const phone = new WebSocket(`ws://localhost:${other.port}`);
  await once(phone, 'open');
  const heard: string[] = [];
  phone.on('message', (data) => heard.push(String(data)));

  const request = connect(other.port, 'localhost');
  await once(request, 'connect');
  const path = `/@connections/${connectionId}`;
  request.write(`POST ${path} HTTP/1.1\r\nHost: localhost\r\nContent-Length: 100\r\n\r\nhalf`);
  await new Promise((resolve) => setTimeout(resolve, 50));
  request.destroy();
  await once(request, 'close');

  const url = `http://localhost:${other.port}`;
  expect((await fetch(url + path, { method: 'POST', body: 'whole' })).status).toBe(200);
  await vi.waitFor(() => expect(heard).toEqual(['whole']));
  other.stop();
});

test('a connection that closes while a message for it is arriving is reported as gone', async () => {
  let connectionId = '';
  const other = await startGateway(0, async ({ requestContext }) => {
    connectionId = requestContext.connectionId;
    return { statusCode: 200 };
  });
  const phone = new WebSocket(`ws://localhost:${other.port}`);
  await once(phone, 'open');
  const request = connect(other.port, 'localhost');
  await once(request, 'connect');
  const start = `POST /@connections/${connectionId} HTTP/1.1\r\nHost: localhost\r\n`;
  request.write(`${start}Content-Length: 8\r\n\r\nhalf`);
  await new Promise((resolve) => setTimeout(resolve, 50));
  phone.close();
  await once(phone, 'close');
  request.write('half');
  const [reply] = await once(request, 'data');
  expect(String(reply)).toContain(' 410 ');
  request.destroy();
  other.stop();
});

test('a connection that closes during a message is only forgotten once that is done', async () => {
  const events: string[] = [];
  let finish = () => {};
  const other = await startGateway(0, async ({ requestContext: { eventType } }) => {
    if (eventType === 'MESSAGE') {
      events.push('MESSAGE begins');
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
    }
    events.push(eventType);
    return { statusCode: 200 };
  });
  const phone = new WebSocket(`ws://localhost:${other.port}`);
  await once(phone, 'open');
  phone.send('{}');
  await vi.waitFor(() => expect(events).toContain('MESSAGE begins'));
  phone.close();
  await once(phone, 'close');
  await new Promise((resolve) => setTimeout(resolve, 50));
  finish();
  await vi.waitFor(() => expect(events).toContain('DISCONNECT'));
  expect(events).toEqual(['CONNECT', 'MESSAGE begins', 'MESSAGE', 'DISCONNECT']);
  other.stop();
});

test('the local server never uses the AWS settings of whoever runs it', async ({
  onTestFinished,
}) => {
  const server = spawn(process.execPath, ['--import', 'tsx', 'local/server.ts', '0'], {
    cwd: new URL('..', import.meta.url),
    env: {
      ...process.env,
      AWS_PROFILE: 'work',
      AWS_ENDPOINT_URL: 'http://localhost:1',
      AWS_IGNORE_CONFIGURED_ENDPOINT_URLS: 'true',
      AWS_USE_FIPS_ENDPOINT: 'true',
      AWS_USE_DUALSTACK_ENDPOINT: 'true',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  // Runs even if the test is stopped for taking too long.
  onTestFinished(() => void server.kill());
  const stopped = once(server, 'exit').then(([code]) => {
    throw new Error(`The server stopped with ${code}`);
  });
  const [output] = await Promise.race([once(server.stdout, 'data'), stopped]);
  const url = String(output).match(/ws:\S+/)?.[0] ?? '';
  const socket = new WebSocket(url);
  await once(socket, 'open');
  socket.send('{"type":"ping","id":"1"}');
  const [reply] = await once(socket, 'message');
  expect(JSON.parse(String(reply))).toEqual({ type: 'pong', id: '1' });
  socket.close();
}, 20_000);

test('AWS settings are forgotten however they are written, since Windows ignores case', async () => {
  process.env.aws_use_fips_endpoint = 'true';
  const { stop } = await startDatabase('other');
  stop();
  expect(process.env.aws_use_fips_endpoint).toBeUndefined();
});

test('only this computer can reach the gateway', () => {
  expect(['127.0.0.1', '::1']).toContain(gateway.address);
});
