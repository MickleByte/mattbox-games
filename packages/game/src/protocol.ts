/** Messages a screen or phone sends to the backend. */
export type ClientMessage = { type: 'ping'; id: string };

/** Messages the backend sends to a screen or phone. */
export type ServerMessage = { type: 'pong'; id: string } | { type: 'error'; message: string };
