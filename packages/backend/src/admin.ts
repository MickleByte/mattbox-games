import {
  type AdminMessage,
  type Prompt,
  Refusal,
  type ServerMessage,
  savePrompt,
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

/** API Gateway sends at most 128 KB at once. This many of the longest prompts come to under 70. */
const PROMPTS_PER_MESSAGE = 200;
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

  async function save(replaces: string | null, change: Partial<Prompt>): Promise<PromptBook> {
    for (let attempt = 0; attempt < MAX_SAVE_ATTEMPTS; attempt++) {
      const book = await store.loadPromptBook();
      const prompts = savePrompt(book.prompts, replaces, change);
      if (await store.savePromptBook(prompts, book.version)) {
        return { prompts, version: book.version + 1 };
      }
    }
    throw new Error('Gave up saving a prompt');
  }

  return async (message: AdminMessage, address: string): Promise<ServerMessage[]> => {
    if (message.type === 'admin-login') {
      const token = await logIn(message.password, address);
      return [{ type: 'admin', token }, ...pages(await store.loadPromptBook())];
    }
    if (!(await isLoggedIn(message.token))) throw new Refusal('admin-expired');
    if (message.type === 'admin-prompts') return pages(await store.loadPromptBook());
    return pages(await save(message.replaces, message.change), message.id);
  };
}

function pages({ prompts, version }: PromptBook, saved: string | null = null): ServerMessage[] {
  const total = prompts.length;
  const starts = Array.from({ length: Math.max(1, Math.ceil(total / PROMPTS_PER_MESSAGE)) });
  return starts.map((_, page) => {
    const from = page * PROMPTS_PER_MESSAGE;
    const some = prompts.slice(from, from + PROMPTS_PER_MESSAGE);
    return { type: 'prompts', version, from, total, prompts: some, saved };
  });
}
