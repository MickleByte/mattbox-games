import { DeleteCommand, type DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';

/** Longer than API Gateway's two-hour limit on a connection. */
const CONNECTION_TTL_SECONDS = 3 * 60 * 60;

export type Store = {
  addConnection(connectionId: string, now: number): Promise<void>;
  /** Keeps a connection from expiring. Does nothing if it has already been removed. */
  touchConnection(connectionId: string, now: number): Promise<void>;
  removeConnection(connectionId: string): Promise<void>;
};

const connectionKey = (connectionId: string) => ({ pk: `CONNECTION#${connectionId}`, sk: 'META' });

export function dynamoStore(db: Pick<DynamoDBDocumentClient, 'send'>, tableName: string): Store {
  const connectionAt = (connectionId: string, now: number) => ({
    TableName: tableName,
    Item: {
      ...connectionKey(connectionId),
      lastSeenAt: now,
      ttl: Math.floor(now / 1000) + CONNECTION_TTL_SECONDS,
    },
  });

  return {
    async addConnection(connectionId, now) {
      await db.send(new PutCommand(connectionAt(connectionId, now)));
    },
    async touchConnection(connectionId, now) {
      const ConditionExpression = 'attribute_exists(pk)';
      try {
        await db.send(new PutCommand({ ...connectionAt(connectionId, now), ConditionExpression }));
      } catch (error) {
        // A socket can close while its last message is still being handled.
        if ((error as Error).name !== 'ConditionalCheckFailedException') throw error;
      }
    },
    async removeConnection(connectionId) {
      await db.send(new DeleteCommand({ TableName: tableName, Key: connectionKey(connectionId) }));
    },
  };
}
