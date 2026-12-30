import { DeleteCommand, type DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';

/** Longer than API Gateway's two-hour limit on a connection. */
const CONNECTION_TTL_SECONDS = 3 * 60 * 60;

export type Store = {
  touchConnection(connectionId: string, now: number): Promise<void>;
  removeConnection(connectionId: string): Promise<void>;
};

const connectionKey = (connectionId: string) => ({ pk: `CONNECTION#${connectionId}`, sk: 'META' });

export function dynamoStore(db: Pick<DynamoDBDocumentClient, 'send'>, tableName: string): Store {
  return {
    async touchConnection(connectionId, now) {
      await db.send(
        new PutCommand({
          TableName: tableName,
          Item: {
            ...connectionKey(connectionId),
            lastSeenAt: now,
            ttl: Math.floor(now / 1000) + CONNECTION_TTL_SECONDS,
          },
        }),
      );
    },
    async removeConnection(connectionId) {
      await db.send(new DeleteCommand({ TableName: tableName, Key: connectionKey(connectionId) }));
    },
  };
}
