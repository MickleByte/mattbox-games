import { type GameId, type Prompt, promptKey, RULES } from '@mattbox/game';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { startTestBackend, TEST_PASSWORD, type TestBackend } from '../local/testBackend';
import { createAdmin } from './admin';
import { hashPassword } from './password';

let backend: TestBackend;
beforeEach(async () => {
  backend = await startTestBackend();
});
afterEach(() => backend.stop());

const NEW: Prompt = { text: 'A brand new prompt', kind: 'normal', enabled: true };

async function logIn(address?: string, game: GameId = 'bagheads') {
  const screen = await backend.connect(address);
  await screen.send({ type: 'admin-login', password: TEST_PASSWORD, game });
  const token = screen.last('admin')?.token ?? '';
  /** The newest list, put back together from its pages. */
  const prompts = () => {
    const all = screen.inbox.filter((message) => message.type === 'prompts');
    const first = all.findLastIndex(({ from }) => from === 0);
    return all.slice(first).flatMap((page) => page.prompts);
  };
  const save = (replaces: string | null, change: Partial<Prompt>) =>
    screen.send({ type: 'admin-save', token, game, id: 'save-1', replaces, change });
  const switchMany = (texts: string[], enabled: boolean) =>
    screen.send({
      type: 'admin-switch',
      token,
      game,
      id: 'switch-1',
      keys: prompts()
        .filter(({ text }) => texts.includes(text))
        .map(promptKey),
      enabled,
    });
  return { ...screen, token, prompts, save, switchMany };
}

describe('getting in', () => {
  test('the password opens the list of prompts', async () => {
    const admin = await logIn();
    expect(admin.token).not.toBe('');
    expect(admin.prompts().length).toBeGreaterThan(150);
  });

  test('without a valid login, nothing can be read or changed', async () => {
    const screen = await backend.connect();
    for (const token of ['', 'made-up']) {
      await screen.send({ type: 'admin-prompts', token, game: 'bagheads' });
      expect(screen.last('refused')?.reason).toBe('admin-expired');
      await screen.send({
        type: 'admin-save',
        token,
        game: 'bagheads',
        id: '1',
        replaces: null,
        change: NEW,
      });
      expect(screen.last('refused')?.reason).toBe('admin-expired');
      screen.inbox.length = 0;
      await screen.send({
        type: 'admin-switch',
        token,
        game: 'bagheads',
        id: '1',
        keys: ['abc'],
        enabled: false,
      });
      expect(screen.last('refused')?.reason).toBe('admin-expired');
    }
    expect(screen.last('prompts')).toBeUndefined();
    expect((await backend.store.loadPrompts()).normal).not.toContain(NEW.text);
  });

  test('a login runs out', async () => {
    const admin = await logIn();
    backend.clock.now += 13 * 60 * 60 * 1000;
    await admin.send({ type: 'admin-prompts', token: admin.token, game: 'bagheads' });
    expect(admin.last('refused')?.reason).toBe('admin-expired');
  });

  test('changing or removing the password ends every login', async () => {
    const { token } = await logIn();
    for (const passwordHash of [hashPassword('another'), '']) {
      const { store } = backend;
      const admin = createAdmin({
        store,
        now: () => backend.clock.now,
        newId: () => 'x',
        passwordHash,
      });
      await expect(
        admin({ type: 'admin-prompts', token, game: 'bagheads' }, 'here'),
      ).rejects.toMatchObject({
        reason: 'admin-expired',
      });
    }
  });

  test('guessing is cut off, even with many guesses at once, and even if one is right', async () => {
    const guesser = await backend.connect('203.0.113.9');
    const guess = (password: string) =>
      guesser.send({ type: 'admin-login', password, game: 'bagheads' });
    await Promise.all(Array.from({ length: 12 }, (_, i) => guess(`guess ${i}`)));
    const reasons = guesser.inbox.map((message) => 'reason' in message && message.reason);
    expect(reasons.filter((why) => why === 'wrong-password')).toHaveLength(10);
    expect(reasons.filter((why) => why === 'too-many-tries')).toHaveLength(2);
    await guess(TEST_PASSWORD);
    expect(guesser.last('admin')).toBeUndefined();

    // Someone else can still get in, and so can they once they have waited.
    expect((await logIn('198.51.100.4')).token).not.toBe('');
    backend.clock.now += 16 * 60 * 1000;
    await guess(TEST_PASSWORD);
    expect(guesser.last('admin')).toBeDefined();
  });
});

describe('changing prompts', () => {
  test('adds, edits and switches off a prompt', async () => {
    const admin = await logIn();
    await admin.save(null, NEW);
    expect((await backend.store.loadPrompts()).normal).toContain(NEW.text);

    const final: Prompt = { ...NEW, text: 'Edited', kind: 'final' };
    await admin.save(NEW.text, final);
    const pack = await backend.store.loadPrompts();
    expect(pack.normal).not.toContain(NEW.text);
    expect(pack.final).toContain('Edited');

    await admin.save('Edited', { ...final, enabled: false });
    expect((await backend.store.loadPrompts()).final).not.toContain('Edited');
    expect(admin.prompts()).toContainEqual({ ...final, enabled: false });

    await admin.save('Edited', { enabled: true });
    expect((await backend.store.loadPrompts()).final).toContain('Edited');
  });

  test('leaves the prompts for Sketchy Lines alone', async () => {
    const before = await backend.store.loadPrompts('sketch');
    const admin = await logIn();
    const text = 'Only for Bagheads';
    await admin.save(null, { ...NEW, text });
    expect((await backend.store.loadPrompts()).normal).toContain(text);
    expect(await backend.store.loadPrompts('sketch')).toEqual(before);
    expect(before.normal.length).toBeGreaterThanOrEqual(60);
  });

  test('works the same for Sketchy Lines, and leaves Bagheads alone', async () => {
    const before = await backend.store.loadPrompts();
    const admin = await logIn(undefined, 'sketch');
    expect(admin.prompts().length).toBeGreaterThanOrEqual(60);
    expect(admin.last('prompts')?.game).toBe('sketch');
    await admin.save(null, { ...NEW, text: 'A snail on a skateboard' });
    await admin.save('A snail on a skateboard', { text: 'Two snails on a skateboard' });
    expect((await backend.store.loadPrompts('sketch')).normal).toContain(
      'Two snails on a skateboard',
    );
    await admin.save('Two snails on a skateboard', { enabled: false });
    expect((await backend.store.loadPrompts('sketch')).normal).not.toContain(
      'Two snails on a skateboard',
    );
    expect(admin.prompts()).toContainEqual({
      text: 'Two snails on a skateboard',
      kind: 'normal',
      enabled: false,
    });
    expect(await backend.store.loadPrompts()).toEqual(before);
  });

  test('one login opens both games', async () => {
    const admin = await logIn();
    await admin.send({ type: 'admin-prompts', token: admin.token, game: 'sketch' });
    expect(admin.last('prompts')?.game).toBe('sketch');
  });

  test('a change of wording does not switch a prompt back on', async () => {
    const [a, b] = [await logIn(), await logIn()];
    await a.save(null, NEW);
    await a.save(NEW.text, { enabled: false });
    await b.save(NEW.text, { text: 'Better words' });
    expect(b.prompts()).toContainEqual({ ...NEW, text: 'Better words', enabled: false });
    expect(b.last('prompts')?.saved).toBe('save-1');
  });

  test('the longest possible list fits in what API Gateway will send', async () => {
    const wide = (i: number) => `${i}`.padEnd(RULES.maxPromptLength, '語');
    const normal = Array.from({ length: RULES.maxPrompts - 1 }, (_, i) => wide(i));
    await backend.overwritePrompts({ normal, final: [wide(999)] });
    const admin = await logIn();
    expect(admin.prompts()).toHaveLength(RULES.maxPrompts);
    for (const message of admin.inbox) {
      expect(Buffer.byteLength(JSON.stringify(message))).toBeLessThan(32 * 1024);
    }
  });

  test('two people saving at the same moment both succeed', async () => {
    const [a, b] = [await logIn(), await logIn()];
    await Promise.all([
      a.save(null, { ...NEW, text: 'From A' }),
      b.save(null, { ...NEW, text: 'From B' }),
    ]);
    const { normal } = await backend.store.loadPrompts();
    expect(normal).toEqual(expect.arrayContaining(['From A', 'From B']));
  });

  test.each<GameId>(['bagheads', 'sketch'])('switches many in %s off and on', async (game) => {
    const admin = await logIn(undefined, game);
    const before = await backend.store.loadPrompts(game);
    const some = before.normal.slice(0, 20);
    await admin.switchMany(some, false);
    expect(admin.last('prompts')?.saved).toBe('switch-1');
    expect(admin.prompts().filter(({ enabled }) => !enabled)).toHaveLength(20);
    expect((await backend.store.loadPrompts(game)).normal).toEqual(before.normal.slice(20));
    await admin.switchMany(some, true);
    expect((await backend.store.loadPrompts(game)).normal.toSorted()).toEqual(
      before.normal.toSorted(),
    );
  });

  test('switches none of them off if that would leave too few', async () => {
    const admin = await logIn();
    const before = await backend.store.loadPrompts();
    await admin.switchMany(before.normal, false);
    expect(admin.last('refused')?.reason).toBe('prompts-needed');
    expect(await backend.store.loadPrompts()).toEqual(before);
  });

  test('switching many does not undo what someone else saves at that moment', async () => {
    const [a, b] = [await logIn(), await logIn()];
    const some = (await backend.store.loadPrompts()).normal.slice(0, 5);
    await Promise.all([
      a.switchMany(some, false),
      b.save(some[0] ?? '', { text: 'Reworded', kind: 'normal' }),
      b.save(null, NEW),
    ]);
    const { normal } = await backend.store.loadPrompts();
    expect(normal).toContain(NEW.text);
    for (const text of some) expect(normal).not.toContain(text);
  });

  test('a bad prompt gets a clear message', async () => {
    const admin = await logIn();
    await admin.save(null, { ...NEW, text: ' ' });
    expect(admin.last('refused')?.reason).toBe('prompt-invalid');
  });

  test('works on prompts saved by the version before this one', async () => {
    const normal = Array.from({ length: 20 }, (_, i) => `Old ${i}`);
    await backend.overwritePrompts({ normal, final: ['Old final'] });
    const admin = await logIn();
    await admin.save('Old 3', { text: 'Old 3', kind: 'normal', enabled: false });
    expect(admin.prompts()).toHaveLength(21);
    expect((await backend.store.loadPrompts()).normal).toHaveLength(19);
  });
});
