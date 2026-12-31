import { startDatabase } from './database';
import { startGateway } from './gateway';

const PORT = Number(process.env.BACKEND_PORT ?? 3001);
const TABLE_NAME = 'mattbox-local';

const { config } = await startDatabase(TABLE_NAME);
Object.assign(process.env, {
  TABLE_NAME,
  CONNECTIONS_URL: `http://localhost:${PORT}`,
  DATABASE_URL: config.endpoint,
  AWS_REGION: config.region,
  AWS_ACCESS_KEY_ID: config.credentials.accessKeyId,
  AWS_SECRET_ACCESS_KEY: config.credentials.secretAccessKey,
});
// Otherwise the SDK would prefer the developer's own AWS account to the made-up keys above.
delete process.env.AWS_PROFILE;

// Imported late because the handler reads its settings as it loads, like it does in Lambda.
const { handler } = await import('../src/handler');
await startGateway(PORT, handler);
console.log(`Local backend on ws://localhost:${PORT}`);
