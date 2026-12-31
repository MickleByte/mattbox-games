import {
  type ApiGatewayManagementApiClient,
  GoneException,
  PostToConnectionCommand,
} from '@aws-sdk/client-apigatewaymanagementapi';
import type { ServerMessage } from '@mattbox/game';

/** Sends a message to one connection. Resolves to false if that connection has gone. */
export type Send = (connectionId: string, message: ServerMessage) => Promise<boolean>;

export function apiGatewaySender(client: Pick<ApiGatewayManagementApiClient, 'send'>): Send {
  return async (connectionId, message) => {
    try {
      await client.send(
        new PostToConnectionCommand({ ConnectionId: connectionId, Data: JSON.stringify(message) }),
      );
      return true;
    } catch (error) {
      if (error instanceof GoneException) return false;
      throw error;
    }
  };
}
