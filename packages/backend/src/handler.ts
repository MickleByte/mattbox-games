import { randomInt, randomUUID } from 'node:crypto';
import { ApiGatewayManagementApiClient } from '@aws-sdk/client-apigatewaymanagementapi';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { createHandler } from './createHandler';
import { env } from './env';
import { apiGatewaySender } from './sender';
import { dynamoStore } from './store';

/** Lambda entry point. The local server calls this too, with local endpoints. */
export const handler = createHandler({
  store: dynamoStore(DynamoDBDocumentClient.from(new DynamoDBClient()), env('TABLE_NAME')),
  send: apiGatewaySender(new ApiGatewayManagementApiClient({ endpoint: env('CONNECTIONS_URL') })),
  now: Date.now,
  randomInt: (max) => randomInt(max),
  newId: randomUUID,
  passwordHash: process.env.ADMIN_PASSWORD_HASH ?? '',
});
