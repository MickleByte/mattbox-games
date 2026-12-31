import type { ClientMessage, GameId, Prompt, ServerMessage } from '@mattbox/game';
import { useEffect, useRef, useState } from 'react';
import { loadBackendUrl } from '../backendUrl';

const TOKEN_KEY = 'mattbox-admin';
const RETRY_MS = 1000;

export const REPLY_WITHIN_MS = 10_000;

type State = {
  online: boolean;
  /** Waiting for an answer. One thing at a time, so that answers cannot cross. */
  busy: boolean;
  /** The login has run out. What is on screen stays, so that nothing half-typed is lost. */
  expired: boolean;
  game: GameId;
  /** The lists we have so far. Each comes when its game is first opened. */
  prompts: Partial<Record<GameId, Prompt[]>>;
  problem: string | null;
  saved: string[];
};

/** Talks to the backend for the admin panel, and stays logged in until the tab closes. */
export function useAdmin() {
  const [state, setState] = useState<State>({
    online: false,
    busy: false,
    expired: false,
    game: 'bagheads',
    prompts: {},
    problem: null,
    saved: [],
  });
  const send = useRef<(message: ClientMessage) => void>(() => {});
  /** The game on screen, for when there is a new connection. */
  const current = useRef<GameId>('bagheads');
  /** The games whose lists came over this connection. While it was down, any could have changed. */
  const fresh = useRef(new Set<GameId>());
  const lastId = useRef(0);

  useEffect(() => {
    let stopped = false;
    let socket: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout>;
    let replyTimer: ReturnType<typeof setTimeout>;
    let isSaving = false;
    const lists: Record<GameId, { version: number; prompts: Prompt[] }> = {
      bagheads: { version: 0, prompts: [] },
      sketch: { version: 0, prompts: [] },
    };
    const update = (change: Partial<State>) => {
      if (!stopped) setState((old) => ({ ...old, ...change }));
    };

    const answered = () => {
      clearTimeout(replyTimer);
      isSaving = false;
      update({ busy: false });
    };

    /** Gives up on this connection, whether it was closed or has only gone quiet. */
    const drop = () => {
      if (isSaving) update({ problem: 'The connection dropped. Check whether that was saved.' });
      answered();
      fresh.current.clear();
      update({ online: false });
      const old = socket;
      socket = null;
      old?.close();
      clearTimeout(retryTimer);
      if (!stopped) retryTimer = setTimeout(connect, RETRY_MS);
    };

    const awaitReply = () => {
      clearTimeout(replyTimer);
      replyTimer = setTimeout(drop, REPLY_WITHIN_MS);
    };

    const post = (message: ClientMessage) => {
      isSaving = message.type === 'admin-save';
      update({ busy: true });
      awaitReply();
      socket?.send(JSON.stringify(message));
    };

    send.current = (message) => {
      if (socket?.readyState === WebSocket.OPEN) {
        update({ problem: null });
        post(message);
      } else update({ problem: 'Reconnecting. Try again in a moment.' });
    };

    const receive = (message: ServerMessage) => {
      if (message.type === 'admin') {
        sessionStorage.setItem(TOKEN_KEY, message.token);
        update({ expired: false });
      } else if (message.type === 'prompts') {
        const { game, version, from, total, saved } = message;
        // True whichever list this is, so it must not wait for the rest of it.
        if (saved && from === 0 && !stopped) {
          isSaving = false;
          setState((old) => ({ ...old, saved: [...old.saved, saved] }));
        }
        // An older list than the one we have can still be on its way.
        if (version < lists[game].version) return answered();
        if (from === 0) lists[game] = { version, prompts: [] };
        const list = lists[game];
        if (version !== list.version || from !== list.prompts.length) return;
        list.prompts.push(...message.prompts);
        const { prompts } = list;
        if (prompts.length < total) return;
        fresh.current.add(game);
        if (!stopped) setState((old) => ({ ...old, prompts: { ...old.prompts, [game]: prompts } }));
        answered();
      } else if (message.type === 'refused') {
        answered();
        if (message.reason === 'admin-expired') {
          sessionStorage.removeItem(TOKEN_KEY);
          update({ expired: true });
        }
        update({ problem: message.message });
      }
    };

    const connect = async () => {
      awaitReply();
      try {
        const url = await loadBackendUrl();
        if (stopped) return;
        const opened = new WebSocket(url);
        socket = opened;
        const isCurrent = () => socket === opened;
        opened.addEventListener('open', () => {
          if (!isCurrent()) return;
          clearTimeout(replyTimer);
          update({ online: true });
          const token = sessionStorage.getItem(TOKEN_KEY);
          if (token) post({ type: 'admin-prompts', token, game: current.current });
        });
        opened.addEventListener('message', ({ data }) => {
          if (isCurrent()) receive(JSON.parse(data));
        });
        opened.addEventListener('close', () => {
          if (isCurrent()) drop();
        });
      } catch {
        drop();
      }
    };
    connect();
    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      clearTimeout(replyTimer);
      socket?.close();
    };
  }, []);

  return {
    ...state,
    logIn: (password: string) =>
      send.current({ type: 'admin-login', password, game: current.current }),
    open: (game: GameId) => {
      current.current = game;
      // A new connection asks for the game on screen, and shows any problem we had with the last.
      if (!state.online) return setState((old) => ({ ...old, game }));
      setState((old) => ({ ...old, game, problem: null }));
      if (fresh.current.has(game)) return;
      const token = sessionStorage.getItem(TOKEN_KEY) ?? '';
      send.current({ type: 'admin-prompts', token, game });
    },
    save: (replaces: string | null, change: Partial<Prompt>): string => {
      const id = String(++lastId.current);
      const token = sessionStorage.getItem(TOKEN_KEY) ?? '';
      send.current({ type: 'admin-save', token, game: state.game, id, replaces, change });
      return id;
    },
  };
}
