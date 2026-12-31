import type { ClientMessage, ServerMessage } from '@mattbox/game';

export type Connection = { send(message: ClientMessage): void; close(): void };

export type ConnectionEvents = {
  onOpen(): void;
  onMessage(message: ServerMessage): void;
  onClose(): void;
};

/** Each deployment serves its own config.json, so one build works everywhere. */
export async function loadBackendUrl(): Promise<string> {
  const response = await fetch('/config.json');
  if (!response.ok) throw new Error(`config.json: ${response.status}`);
  const { wsUrl } = (await response.json()) as { wsUrl: string };
  return wsUrl;
}

export function connect(url: string, { onOpen, onMessage, onClose }: ConnectionEvents): Connection {
  const socket = new WebSocket(url);
  socket.addEventListener('open', onOpen);
  socket.addEventListener('close', onClose);
  socket.addEventListener('message', ({ data }) => onMessage(JSON.parse(data) as ServerMessage));
  return {
    send: (message) => socket.send(JSON.stringify(message)),
    close: () => socket.close(),
  };
}
