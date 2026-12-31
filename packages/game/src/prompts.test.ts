import { describe, expect, test } from 'vitest';
import { type Prompt, packOf, savePrompt } from './prompts';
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
