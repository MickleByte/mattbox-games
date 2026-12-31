import {
  type AdminMessage,
  type GameId,
  type Prompt,
  Refusal,
  type ServerMessage,
  savePrompt,
  switchPrompts,
} from '@mattbox/game';
import { isPassword } from './password';
import type { PromptBook, Store } from './store';

export type AdminDependencies = {
  store: Store;
  now: () => number;
  /** Makes an unguessable string. */
  newId: () => string;
  /** Made by `hashPassword`. Empty switches the admin panel off. */
  passwordHash: string;
};

/** API Gateway counts in frames of 32 KB. This many of the longest prompts come to under 30. */
const PROMPTS_PER_MESSAGE = 75;
const MAX_SAVE_ATTEMPTS = 10;
const TRIES_PER_ADDRESS = 10;
/** Stops one person guessing from many addresses. */
const TRIES_IN_TOTAL = 200;

/** Handles the prompt admin panel. Everything but logging in needs a valid token, every time. */
export function createAdmin({ store, now, newId, passwordHash }: AdminDependencies) {
  /** A login ends when the password changes, because this then stands for something else. */
  const session = (token: string) => `${passwordHash} ${token}`;

  async function isLoggedIn(token: string): Promise<boolean> {
    return passwordHash !== '' && (await store.isAdminToken(session(token), now()));
  }

  async function logIn(password: string, address: string): Promise<string> {
    // Counted before checking, so that guesses sent all at once are counted too.
    const tries = await store.countLogin(address, now());
    const total = await store.countLogin('everyone', now());
    if (tries > TRIES_PER_ADDRESS || total > TRIES_IN_TOTAL) throw new Refusal('too-many-tries');
    if (!isPassword(password, passwordHash)) throw new Refusal('wrong-password');
    await store.forgetLogins(address, now());
    const token = newId();
    await store.saveAdminToken(session(token), now());
    return token;
  }

  async function save(game: GameId, change: (prompts: Prompt[]) => Prompt[]): Promise<PromptBook> {
    for (let attempt = 0; attempt < MAX_SAVE_ATTEMPTS; attempt++) {
      const book = await store.loadPromptBook(game);
      const prompts = change(book.prompts);
      if (await store.savePromptBook(game, prompts, book.version)) {
        return { prompts, version: book.version + 1 };
      }
    }
    throw new Error('Gave up saving the prompts');
  }

  return async (message: AdminMessage, address: string): Promise<ServerMessage[]> => {
    const { game } = message;
    if (message.type === 'admin-login') {
      const token = await logIn(message.password, address);
      return [{ type: 'admin', token }, ...pages(game, await store.loadPromptBook(game))];
    }
    if (!(await isLoggedIn(message.token))) throw new Refusal('admin-expired');
    if (message.type === 'admin-prompts') return pages(game, await store.loadPromptBook(game));
    const book = await save(game, (prompts) =>
      message.type === 'admin-switch'
        ? switchPrompts(prompts, message.keys, message.enabled, game)
        : savePrompt(prompts, message.replaces, message.change, game),
    );
    return pages(game, book, message.id);
  };
}

function pages(
  game: GameId,
  { prompts, version }: PromptBook,
  saved: string | null = null,
): ServerMessage[] {
  const total = prompts.length;
  const starts = Array.from({ length: Math.max(1, Math.ceil(total / PROMPTS_PER_MESSAGE)) });
  return starts.map((_, page) => {
    const from = page * PROMPTS_PER_MESSAGE;
    const some = prompts.slice(from, from + PROMPTS_PER_MESSAGE);
    return { type: 'prompts', game, version, from, total, prompts: some, saved };
  });
}
