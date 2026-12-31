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
    const stop = () => {
      stopped = true;
      clearTimeout(deadline);
      connection?.close();
    };
    const lose = () => {
      if (stopped) return;
      stop();
      setStatus('lost');
    };
    const deadline = setTimeout(lose, READY_WITHIN_MS);
    loadBackendUrl()
      .then((url) => {
        if (stopped) return;
        const id = Math.random().toString(36).slice(2);
        connection = connect(url, {
          onOpen: () => connection?.send({ type: 'ping', id }),
          onMessage: (message) => {
            if (stopped || message.type !== 'pong' || message.id !== id) return;
            clearTimeout(deadline);
            setStatus('ready');
          },
          onClose: lose,
        });
      })
      .catch(lose);
    return stop;
  }, []);

  return status;
}
