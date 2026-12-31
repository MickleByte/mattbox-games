import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { GAME_IDS } from '@mattbox/game';
import { env } from './env';
import { dynamoStore } from './store';

const store = dynamoStore(DynamoDBDocumentClient.from(new DynamoDBClient()), env('TABLE_NAME'));

/** Runs during a deployment. Gives each game prompts if it has none, and leaves the rest alone. */
export async function handler(): Promise<void> {
  for (const game of GAME_IDS) await store.loadPrompts(game);
}
