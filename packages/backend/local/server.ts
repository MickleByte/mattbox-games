import type { SocketEvent } from '../src/createHandler';
import { hashPassword } from '../src/password';
import { startDatabase } from './database';
import { startGateway } from './gateway';

/** Only the tests ask for another one. The game and Playwright both expect 3001. */
const PORT = Number(process.argv[2] ?? 3001);
const PASSWORD = process.env.ADMIN_PASSWORD ?? 'mattbox';
const TABLE_NAME = 'mattbox-local';

type Handler = (event: SocketEvent) => Promise<{ statusCode: number }>;
let resolve = (_: Handler) => {};
const loaded = new Promise<Handler>((done) => {
  resolve = done;
});

const { config } = await startDatabase(TABLE_NAME);
const gateway = await startGateway(PORT, async (event) => (await loaded)(event));
Object.assign(process.env, {
  TABLE_NAME,
  ADMIN_PASSWORD_HASH: hashPassword(PASSWORD),
  CONNECTIONS_URL: `http://localhost:${gateway.port}`,
  AWS_ENDPOINT_URL_DYNAMODB: config.endpoint,
  AWS_REGION: config.region,
  AWS_ACCESS_KEY_ID: config.credentials.accessKeyId,
  AWS_SECRET_ACCESS_KEY: config.credentials.secretAccessKey,
});

// Imported late because the handler reads its settings as it loads, like it does in Lambda.
resolve((await import('../src/handler')).handler);
console.log(`Local backend on ws://localhost:${gateway.port}`);
