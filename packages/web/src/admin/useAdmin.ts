import type { ClientMessage, Prompt, ServerMessage } from '@mattbox/game';
import { useEffect, useRef, useState } from 'react';
import { loadBackendUrl } from '../backendUrl';

const TOKEN_KEY = 'mattbox-admin';
const RETRY_MS = 1000;

type State = { online: boolean; prompts: Prompt[] | null; problem: string | null; saves: number };

/** Talks to the backend for the admin panel, and stays logged in until the tab closes. */
export function useAdmin() {
  const [state, setState] = useState<State>({
    online: false,
    prompts: null,
    problem: null,
    saves: 0,
  });
  const socket = useRef<WebSocket | null>(null);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const update = (change: Partial<State>) => {
      if (!stopped) setState((old) => ({ ...old, ...change }));
    };

    const receive = (message: ServerMessage) => {
      if (message.type === 'admin') sessionStorage.setItem(TOKEN_KEY, message.token);
      else if (message.type === 'prompts') {
        const { prompts } = message;
        if (!stopped) {
          setState((old) => ({ ...old, prompts, problem: null, saves: old.saves + 1 }));
        }
      } else if (message.type === 'refused') {
        if (message.reason === 'admin-expired') {
          sessionStorage.removeItem(TOKEN_KEY);
          update({ prompts: null });
        }
        update({ problem: message.message });
      }
    };

    const connect = async () => {
      const retry = () => {
        update({ online: false });
        if (!stopped) timer = setTimeout(connect, RETRY_MS);
      };
      try {
        const opened = new WebSocket(await loadBackendUrl());
        if (stopped) return opened.close();
        socket.current = opened;
        opened.addEventListener('open', () => {
          update({ online: true });
          const token = sessionStorage.getItem(TOKEN_KEY);
          if (token) opened.send(JSON.stringify({ type: 'admin-prompts', token }));
        });
        opened.addEventListener('message', ({ data }) => receive(JSON.parse(data)));
        opened.addEventListener('close', retry);
      } catch {
        retry();
      }
    };
    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      socket.current?.close();
    };
  }, []);

  const send = (message: ClientMessage) => {
    if (socket.current?.readyState === WebSocket.OPEN) {
      setState((old) => ({ ...old, problem: null }));
      socket.current.send(JSON.stringify(message));
    } else setState((old) => ({ ...old, problem: 'Reconnecting. Try again in a moment.' }));
  };

  return {
    ...state,
    logIn: (password: string) => send({ type: 'admin-login', password }),
    save: (replaces: string | null, prompt: Prompt) =>
      send({
        type: 'admin-save',
        token: sessionStorage.getItem(TOKEN_KEY) ?? '',
        replaces,
        prompt,
      }),
  };
}
