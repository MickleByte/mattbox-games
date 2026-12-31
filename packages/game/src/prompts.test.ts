import { describe, expect, test } from 'vitest';
import { type Prompt, packOf, promptKey, savePrompt, switchPrompts } from './prompts';
import { RULES } from './rules';

const prompt = (text: string, change: Partial<Prompt> = {}): Prompt => ({
  text,
  kind: 'normal',
  enabled: true,
  ...change,
});
const BOOK = [
  ...Array.from({ length: 17 }, (_, i) => prompt(`Prompt ${i}`)),
  prompt('Last words', { kind: 'final' }),
];
const reason = (value: string) => expect.objectContaining({ reason: value });

describe('saving a prompt', () => {
  test('adds a new one, tidied, at the top', () => {
    expect(savePrompt(BOOK, null, prompt('  A  bad\nidea '))[0]).toEqual(prompt('A bad idea'));
  });

  test('replaces the one being edited, in place', () => {
    const next = savePrompt(BOOK, 'Prompt 3', prompt('Better', { kind: 'final' }));
    expect(next).toHaveLength(BOOK.length);
    expect(next[3]).toEqual(prompt('Better', { kind: 'final' }));
  });

  test('switching one off keeps it but stops it being dealt', () => {
    const next = savePrompt(BOOK, 'Prompt 3', prompt('Prompt 3', { enabled: false }));
    expect(next).toHaveLength(BOOK.length);
    expect(packOf(next).normal).not.toContain('Prompt 3');
  });

  test('changes only what it is asked to', () => {
    const off = savePrompt(BOOK, 'Prompt 3', { enabled: false });
    expect(savePrompt(off, 'Prompt 3', { text: 'Better' })[3]).toEqual(
      prompt('Better', { enabled: false }),
    );
  });

  test.each([
    ['empty', null, prompt('   '), 'prompt-invalid'],
    ['too long', null, prompt('x'.repeat(RULES.maxPromptLength + 1)), 'prompt-invalid'],
    ['the same as another', null, prompt('PROMPT 3!'), 'prompt-taken'],
    ['renamed to match another', 'Prompt 1', prompt('Prompt 2'), 'prompt-taken'],
    ['no longer there', 'Never was', prompt('New'), 'prompt-gone'],
    ['the last final', 'Last words', prompt('Last words', { enabled: false }), 'prompts-needed'],
  ])('refuses one that is %s', (_, replaces, next, why) => {
    expect(() => savePrompt(BOOK, replaces, next)).toThrow(reason(why));
  });

  test('always leaves enough for a full game, but lets a short list grow', () => {
    const off = (i: number) => prompt(`Prompt ${i}`, { enabled: false });
    const sixteen = savePrompt(BOOK, 'Prompt 0', off(0));
    expect(() => savePrompt(sixteen, 'Prompt 1', off(1))).toThrow(reason('prompts-needed'));
    expect(savePrompt([], null, prompt('First'))).toHaveLength(1);
  });

  test('stops at the limit', () => {
    const full = Array.from({ length: RULES.maxPrompts }, (_, i) => prompt(`Prompt ${i}`));
    expect(() => savePrompt(full, null, prompt('One more'))).toThrow(reason('prompts-full'));
    expect(savePrompt(full, 'Prompt 1', prompt('Changed'))).toHaveLength(RULES.maxPrompts);
  });
});

describe('saving something to draw', () => {
  const DRAW = Array.from({ length: 9 }, (_, i) => prompt(`Draw ${i}`));

  test('is held to what fits above a drawing', () => {
    const fits = 'x'.repeat(RULES.maxAnswerLength);
    expect(savePrompt(DRAW, null, prompt(fits), 'sketch')[0]?.text).toBe(fits);
    expect(() => savePrompt(DRAW, null, prompt(`${fits}x`), 'sketch')).toThrow(
      reason('sketch-prompt-invalid'),
    );
  });

  test('refuses the same thing twice, and anything for a final', () => {
    expect(() => savePrompt(DRAW, null, prompt('draw 3!'), 'sketch')).toThrow(
      reason('prompt-taken'),
    );
    expect(() => savePrompt(DRAW, null, prompt('New', { kind: 'final' }), 'sketch')).toThrow(
      reason('bad-message'),
    );
  });

  test('always leaves one for each of eight players', () => {
    const eight = savePrompt(DRAW, 'Draw 0', { enabled: false }, 'sketch');
    expect(packOf(eight).normal).toHaveLength(RULES.maxPlayers);
    expect(() => savePrompt(eight, 'Draw 1', { enabled: false }, 'sketch')).toThrow(
      reason('sketch-prompts-needed'),
    );
  });
});

describe('switching many at once', () => {
  const keys = (...texts: string[]) =>
    texts.map((text) => promptKey(bigger.find((p) => p.text === text) ?? prompt(text)));
  const off = (prompts: Prompt[]) => prompts.filter((p) => !p.enabled).map(({ text }) => text);
  const bigger = [...BOOK, ...Array.from({ length: 5 }, (_, i) => prompt(`Extra ${i}`))];

  test('changes those, and nothing else', () => {
    const next = switchPrompts(bigger, keys('Prompt 2', 'Extra 1'), false, 'bagheads');
    expect(off(next)).toEqual(['Prompt 2', 'Extra 1']);
    expect(next.map((p) => ({ ...p, enabled: true }))).toEqual(bigger);
    const switched = next.filter((p) => !p.enabled).map(promptKey);
    expect(switchPrompts(next, switched, true, 'bagheads')).toEqual(bigger);
  });

  test('leaves out any that have gone, and does the rest', () => {
    expect(off(switchPrompts(bigger, keys('Gone', 'Extra 1'), false, 'bagheads'))).toEqual([
      'Extra 1',
    ]);
  });

  test('leaves out any that have changed in another way, which cannot stop the rest', () => {
    // Someone else has just made the only final prompt a different one.
    const now = bigger.map((p): Prompt => {
      if (p.text === 'Last words') return { ...p, kind: 'normal' };
      if (p.text === 'Extra 1') return { ...p, kind: 'final' };
      return p.text === 'Extra 2' ? { ...p, enabled: false } : p;
    });
    const seen = keys('Extra 0', 'Extra 1', 'Extra 2');
    expect(off(switchPrompts(now, seen, false, 'bagheads'))).toEqual(['Extra 0', 'Extra 2']);
    const alreadyOff = bigger.map((p) => (p.text === 'Extra 0' ? { ...p, enabled: false } : p));
    expect(off(switchPrompts(alreadyOff, seen, true, 'bagheads'))).toEqual(['Extra 0']);
  });

  test('changes none of them if that would leave too few', () => {
    const extras = bigger.slice(-5).map(({ text }) => text);
    const many = keys(...extras, 'Prompt 1', 'Prompt 2');
    expect(() => switchPrompts(bigger, many, false, 'bagheads')).toThrow(reason('prompts-needed'));
    const final = keys('Extra 1', 'Last words');
    expect(() => switchPrompts(bigger, final, false, 'bagheads')).toThrow(reason('prompts-needed'));
    const nine = Array.from({ length: 9 }, (_, i) => prompt(`Draw ${i}`));
    expect(off(switchPrompts(nine, keys('Draw 0'), false, 'sketch'))).toEqual(['Draw 0']);
    expect(() => switchPrompts(nine, keys('Draw 0', 'Draw 1'), false, 'sketch')).toThrow(
      reason('sketch-prompts-needed'),
    );
  });

  test('a list that is already too short can still be added to', () => {
    const few = [prompt('One', { enabled: false }), prompt('Two', { enabled: false })];
    expect(off(switchPrompts(few, few.map(promptKey), true, 'bagheads'))).toEqual([]);
  });

  test('no two prompts share a key, however alike they are', () => {
    const many = Array.from({ length: 20_000 }, (_, i) => prompt(`Prompt ${i}`));
    expect(new Set(many.map(promptKey)).size).toBe(many.length);
    expect(promptKey(prompt('ab'))).not.toBe(promptKey(prompt('ba')));
  });
});
