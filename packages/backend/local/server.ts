import { hashPassword } from '../src/password';
import { startDatabase } from './database';
import { startGateway } from './gateway';

const PORT = 3001;
const PASSWORD = process.env.ADMIN_PASSWORD ?? 'mattbox';
const TABLE_NAME = 'mattbox-local';

const { config } = await startDatabase(TABLE_NAME);
Object.assign(process.env, {
  TABLE_NAME,
  ADMIN_PASSWORD_HASH: hashPassword(PASSWORD),
  CONNECTIONS_URL: `http://localhost:${PORT}`,
  AWS_ENDPOINT_URL_DYNAMODB: config.endpoint,
  AWS_REGION: config.region,
  AWS_ACCESS_KEY_ID: config.credentials.accessKeyId,
  AWS_SECRET_ACCESS_KEY: config.credentials.secretAccessKey,
});

// Imported late because the handler reads its settings as it loads, like it does in Lambda.
const { handler } = await import('../src/handler');
await startGateway(PORT, handler);
console.log(`Local backend on ws://localhost:${PORT}`);
