import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocket, WebSocketServer } from 'ws';
import type { SocketEvent } from '../src/createHandler';

/** API Gateway's own limit on a message. */
const MAX_BODY_BYTES = 128 * 1024;

type Handler = (event: SocketEvent) => Promise<{ statusCode: number }>;

/** Returns null if there is too much of it. */
async function readBody(request: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString();
}

/**
 * Stands in for API Gateway: turns sockets into Lambda events, and accepts the same
 * "post to connection" calls the AWS SDK makes.
 */
export function startGateway(port: number, handler: Handler) {
  const sockets = new Map<string, WebSocket>();

  const answer = async (request: IncomingMessage, response: ServerResponse) => {
    const connectionId = request.url?.match(/^\/@connections\/([^/?]+)/)?.[1];
    if (request.method !== 'POST' || !connectionId) {
      response.writeHead(request.url === '/health' ? 200 : 404).end();
      return;
    }
    const id = decodeURIComponent(connectionId);
    const data = await readBody(request);
    if (data === null) {
      response.writeHead(413, { connection: 'close' }).end();
      return;
    }
    // Looked up last, because the socket can close while the message is still arriving.
    const socket = sockets.get(id);
    if (socket?.readyState !== WebSocket.OPEN) {
      response.writeHead(410, { 'x-amzn-errortype': 'GoneException' }).end('{}');
      return;
    }
    socket.send(data);
    response.writeHead(200).end();
  };
  // A request that cannot be read, such as a malformed ID, must not stop the server.
  const http = createServer((request, response) => {
    answer(request, response).catch(() => {
      if (!response.headersSent) response.writeHead(400);
      response.end();
    });
  });

  new WebSocketServer({ server: http, maxPayload: 32 * 1024 }).on('connection', (socket) => {
    const connectionId = randomUUID();
    const connectedAt = Date.now();
    const run = async (
      eventType: SocketEvent['requestContext']['eventType'],
      body?: string,
    ): Promise<void> => {
      try {
        const event = { requestContext: { connectionId, connectedAt, eventType } };
        await handler(body === undefined ? event : { ...event, body });
      } catch (error) {
        console.error(`${eventType} failed`, error);
        if (eventType === 'CONNECT') socket.close(1011);
      }
    };

    sockets.set(connectionId, socket);
    const connected = run('CONNECT');
    const underWay = new Set([connected]);
    socket.on('message', (data) => {
      const handled = connected.then(() => run('MESSAGE', data.toString()));
      underWay.add(handled);
      handled.then(() => underWay.delete(handled));
    });
    socket.on('error', () => socket.close());
    socket.on('close', () => {
      sockets.delete(connectionId);
      // Last, so that a message still being handled cannot bring the connection back.
      Promise.all(underWay).then(() => run('DISCONNECT'));
    });
  });

  type Gateway = { address: string; port: number; stop: () => void };
  return new Promise<Gateway>((resolve) => {
    // This computer only, because anybody who can reach it could send messages as the backend.
    http.listen(port, 'localhost', () => {
      const listening = http.address() as AddressInfo;
      resolve({
        address: listening.address,
        port: listening.port,
        stop: () => {
          for (const socket of sockets.values()) socket.terminate();
          http.close();
        },
      });
    });
  });
}
