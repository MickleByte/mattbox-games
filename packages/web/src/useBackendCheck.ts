import { useEffect, useState } from 'react';
import { type Connection, connect, loadBackendUrl } from './connection';

/** Covers everything from the first request to the answer. Longer than a cold start takes. */
export const READY_WITHIN_MS = 10_000;

export type BackendStatus = 'connecting' | 'ready' | 'lost';

/** Opens a connection and waits for the backend to answer a ping. */
export function useBackendCheck(): BackendStatus {
  const [status, setStatus] = useState<BackendStatus>('connecting');

  useEffect(() => {
    let connection: Connection | undefined;
    let stopped = false;
    const update = (next: BackendStatus) => {
      if (!stopped) setStatus(next);
    };
    const deadline = setTimeout(() => update('lost'), READY_WITHIN_MS);
    loadBackendUrl()
      .then((url) => {
        if (stopped) return;
        const id = Math.random().toString(36).slice(2);
        connection = connect(url, {
          onOpen: () => connection?.send({ type: 'ping', id }),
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
