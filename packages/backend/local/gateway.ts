import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { text } from 'node:stream/consumers';
import { type WebSocket, WebSocketServer } from 'ws';
import type { SocketEvent } from '../src/createHandler';

type Handler = (event: SocketEvent) => Promise<{ statusCode: number }>;

/**
 * Stands in for API Gateway: turns sockets into Lambda events, and accepts the same
 * "post to connection" calls the AWS SDK makes.
 */
export function startGateway(port: number, handler: Handler) {
  const sockets = new Map<string, WebSocket>();

  const http = createServer(async (request, response) => {
    const connectionId = request.url?.match(/^\/@connections\/([^/?]+)/)?.[1];
    if (request.method !== 'POST' || !connectionId) {
      response.writeHead(request.url === '/health' ? 200 : 404).end();
      return;
    }
    const socket = sockets.get(decodeURIComponent(connectionId));
    if (!socket) {
      response.writeHead(410, { 'x-amzn-errortype': 'GoneException' }).end('{}');
      return;
    }
    socket.send(await text(request));
    response.writeHead(200).end();
  });

  new WebSocketServer({ server: http, maxPayload: 32 * 1024 }).on('connection', (socket) => {
    const connectionId = randomUUID();
    const run = async (
      eventType: SocketEvent['requestContext']['eventType'],
      body?: string,
    ): Promise<void> => {
      try {
        const event = { requestContext: { connectionId, eventType } };
        await handler(body === undefined ? event : { ...event, body });
      } catch (error) {
        console.error(`${eventType} failed`, error);
        if (eventType === 'CONNECT') socket.close(1011);
      }
    };

    sockets.set(connectionId, socket);
    const connected = run('CONNECT');
    socket.on('message', (data) => connected.then(() => run('MESSAGE', data.toString())));
    socket.on('error', () => socket.close());
    socket.on('close', () => {
      sockets.delete(connectionId);
      connected.then(() => run('DISCONNECT'));
    });
  });

  return new Promise<{ port: number; stop: () => void }>((resolve) => {
    http.listen(port, () => {
      const address = http.address();
      resolve({
        port: typeof address === 'object' && address ? address.port : port,
        stop: () => {
          for (const socket of sockets.values()) socket.terminate();
          http.close();
        },
      });
    });
  });
}
