import type { Prompt } from '@mattbox/game';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { startTestBackend, TEST_PASSWORD, type TestBackend } from '../local/testBackend';

let backend: TestBackend;
beforeEach(async () => {
  backend = await startTestBackend();
});
afterEach(() => backend.stop());

const NEW: Prompt = { text: 'A brand new prompt', kind: 'normal', enabled: true };

async function logIn(address?: string) {
  const screen = await backend.connect(address);
  await screen.send({ type: 'admin-login', password: TEST_PASSWORD });
  const token = screen.last('admin')?.token ?? '';
  const prompts = () => screen.last('prompts')?.prompts ?? [];
  const save = (replaces: string | null, prompt: Prompt) =>
    screen.send({ type: 'admin-save', token, replaces, prompt });
  return { ...screen, token, prompts, save };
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
      await screen.send({ type: 'admin-prompts', token });
      expect(screen.last('refused')?.reason).toBe('admin-expired');
      await screen.send({ type: 'admin-save', token, replaces: null, prompt: NEW });
      expect(screen.last('refused')?.reason).toBe('admin-expired');
    }
    expect(screen.last('prompts')).toBeUndefined();
    expect((await backend.store.loadPrompts()).normal).not.toContain(NEW.text);
  });

  test('a login runs out', async () => {
    const admin = await logIn();
    backend.clock.now += 13 * 60 * 60 * 1000;
    await admin.send({ type: 'admin-prompts', token: admin.token });
    expect(admin.last('refused')?.reason).toBe('admin-expired');
  });

  test('guessing is cut off, even with many guesses at once, and even if one is right', async () => {
    const guesser = await backend.connect('203.0.113.9');
    const guess = (password: string) => guesser.send({ type: 'admin-login', password });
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
