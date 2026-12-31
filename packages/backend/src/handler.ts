import { randomInt, randomUUID } from 'node:crypto';
import { ApiGatewayManagementApiClient } from '@aws-sdk/client-apigatewaymanagementapi';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { createHandler } from './createHandler';
import { apiGatewaySender } from './sender';
import { dynamoStore } from './store';

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

/** Only set by the local server. In Lambda, the SDK finds AWS's own database. */
const endpoint = process.env.DATABASE_URL;
const database = new DynamoDBClient(endpoint ? { endpoint } : {});

/** Lambda entry point. The local server calls this too, with local endpoints. */
export const handler = createHandler({
  store: dynamoStore(DynamoDBDocumentClient.from(database), env('TABLE_NAME')),
  send: apiGatewaySender(new ApiGatewayManagementApiClient({ endpoint: env('CONNECTIONS_URL') })),
  now: Date.now,
  randomInt: (max) => randomInt(max),
  newId: randomUUID,
});
