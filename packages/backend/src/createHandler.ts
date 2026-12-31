import type { ServerMessage } from '@mattbox/game';
import { parseClientMessage } from './parseClientMessage';
import type { Send } from './sender';
import type { Store } from './store';

export type Dependencies = { store: Store; send: Send; now: () => number };

/** The parts of an API Gateway WebSocket event that we use. */
export type SocketEvent = {
  requestContext: { connectionId: string; eventType: 'CONNECT' | 'DISCONNECT' | 'MESSAGE' };
  body?: string;
};

export function createHandler({ store, send, now }: Dependencies) {
  async function reply(connectionId: string, raw: string | undefined): Promise<ServerMessage> {
    const message = parseClientMessage(raw);
    if (!message) return { type: 'error', message: 'That message made no sense.' };

    await store.touchConnection(connectionId, now());
    return { type: 'pong', id: message.id };
  }

  return async ({ requestContext, body }: SocketEvent): Promise<{ statusCode: number }> => {
    const { connectionId, eventType } = requestContext;
    if (eventType === 'CONNECT') {
      await store.touchConnection(connectionId, now());
    } else if (eventType === 'DISCONNECT') {
      await store.removeConnection(connectionId);
    } else {
      await send(connectionId, await reply(connectionId, body));
    }
    return { statusCode: 200 };
  };
}
