import { useEffect, useState } from 'react';
import { type Connection, connect, loadBackendUrl } from './connection';

/** Longer than a cold start takes. The socket stays open even if the backend fails to answer. */
export const REPLY_MS = 10_000;

export type BackendStatus = 'connecting' | 'ready' | 'lost';

/** Opens a connection and waits for the backend to answer a ping. */
export function useBackendCheck(): BackendStatus {
  const [status, setStatus] = useState<BackendStatus>('connecting');

  useEffect(() => {
    let connection: Connection | undefined;
    let stopped = false;
    let deadline: ReturnType<typeof setTimeout> | undefined;
    const update = (next: BackendStatus) => {
      if (!stopped) setStatus(next);
    };
    loadBackendUrl()
      .then((url) => {
        if (stopped) return;
        const id = Math.random().toString(36).slice(2);
        connection = connect(url, {
          onOpen: () => {
            connection?.send({ type: 'ping', id });
            deadline = setTimeout(() => update('lost'), REPLY_MS);
          },
          onMessage: (message) => {
            if (message.type !== 'pong' || message.id !== id) return;
            clearTimeout(deadline);
            update('ready');
          },
          onClose: () => update('lost'),
        });
      })
      .catch(() => update('lost'));
    return () => {
      stopped = true;
      clearTimeout(deadline);
      connection?.close();
    };
  }, []);

  return status;
}
