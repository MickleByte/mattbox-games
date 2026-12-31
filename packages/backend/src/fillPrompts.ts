import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { env } from './env';
import { dynamoStore } from './store';

const store = dynamoStore(DynamoDBDocumentClient.from(new DynamoDBClient()), env('TABLE_NAME'));

/** Runs during a deployment. Fills an empty database, and leaves prompts that are there alone. */
export async function handler(): Promise<void> {
  await store.loadPrompts();
}
