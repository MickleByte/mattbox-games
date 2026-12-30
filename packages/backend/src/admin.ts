import {
  type AdminMessage,
  type Prompt,
  Refusal,
  type ServerMessage,
  savePrompt,
} from '@mattbox/game';
import { isPassword } from './password';
import type { Store } from './store';

export type AdminDependencies = {
  store: Store;
  now: () => number;
  /** Makes an unguessable string. */
  newId: () => string;
  /** Made by `hashPassword`. Empty switches the admin panel off. */
  passwordHash: string;
};

const MAX_SAVE_ATTEMPTS = 10;
const TRIES_PER_ADDRESS = 10;
/** Stops one person guessing from many addresses. */
const TRIES_IN_TOTAL = 200;

/** Handles the prompt admin panel. Everything but logging in needs a valid token, every time. */
export function createAdmin({ store, now, newId, passwordHash }: AdminDependencies) {
  async function logIn(password: string, address: string): Promise<string> {
    // Counted before checking, so that guesses sent all at once are counted too.
    const tries = await store.countLogin(address, now());
    const total = await store.countLogin('everyone', now());
    if (tries > TRIES_PER_ADDRESS || total > TRIES_IN_TOTAL) throw new Refusal('too-many-tries');
    if (!isPassword(password, passwordHash)) throw new Refusal('wrong-password');
    await store.forgetLogins(address, now());
    const token = newId();
    await store.saveAdminToken(token, now());
    return token;
  }

  async function save(replaces: string | null, prompt: Prompt): Promise<Prompt[]> {
    for (let attempt = 0; attempt < MAX_SAVE_ATTEMPTS; attempt++) {
      const book = await store.loadPromptBook();
      const prompts = savePrompt(book.prompts, replaces, prompt);
      if (await store.savePromptBook(prompts, book.version)) return prompts;
    }
    throw new Error('Gave up saving a prompt');
  }

  return async (message: AdminMessage, address: string): Promise<ServerMessage[]> => {
    if (message.type === 'admin-login') {
      const token = await logIn(message.password, address);
      const { prompts } = await store.loadPromptBook();
      return [
        { type: 'admin', token },
        { type: 'prompts', prompts },
      ];
    }
    if (!(await store.isAdminToken(message.token, now()))) throw new Refusal('admin-expired');
    const prompts =
      message.type === 'admin-save'
        ? await save(message.replaces, message.prompt)
        : (await store.loadPromptBook()).prompts;
    return [{ type: 'prompts', prompts }];
  };
}
