import { useEffect, useState } from 'react';
import { type Connection, connect, loadBackendUrl } from './connection';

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
    loadBackendUrl()
      .then((url) => {
        if (stopped) return;
        const id = Math.random().toString(36).slice(2);
        connection = connect(url, {
          onOpen: () => connection?.send({ type: 'ping', id }),
          onMessage: (message) => {
            if (message.type === 'pong' && message.id === id) update('ready');
          },
          onClose: () => update('lost'),
        });
      })
      .catch(() => update('lost'));
    return () => {
      stopped = true;
      connection?.close();
    };
  }, []);

  return status;
}
