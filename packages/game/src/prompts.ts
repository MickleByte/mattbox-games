import { cleanText } from './cleanText';
import type { PromptPack } from './deck';
import { Refusal } from './refusal';
import { RULES } from './rules';

export type PromptKind = keyof PromptPack;
/** A prompt as the admin panel sees it. Switched-off prompts are kept, but never dealt. */
export type Prompt = { text: string; kind: PromptKind; enabled: boolean };

/** Enough for the biggest game without repeats. */
const MIN_ENABLED: Record<PromptKind, number> = {
  normal: RULES.maxPlayers * RULES.normalRounds,
  final: 1,
};

const NEW: Prompt = { text: '', kind: 'normal', enabled: true };

const plain = (text: string) => text.toLocaleLowerCase('en').replace(/[^\p{L}\p{N}]/gu, '');

/** Adds a prompt, or changes the one whose text is `replaces`. */
export function savePrompt(
  prompts: Prompt[],
  replaces: string | null,
  change: Partial<Prompt>,
): Prompt[] {
  const index = prompts.findIndex((each) => each.text === replaces);
  if (replaces !== null && index === -1) throw new Refusal('prompt-gone');
  const prompt: Prompt = { ...(prompts[index] ?? NEW), ...change };
  const text = cleanText(prompt.text, RULES.maxPromptLength);
  if (!text) throw new Refusal('prompt-invalid');
  if (prompts.some((each, i) => i !== index && plain(each.text) === plain(text))) {
    throw new Refusal('prompt-taken');
  }
  if (index === -1 && prompts.length >= RULES.maxPrompts) throw new Refusal('prompts-full');

  const saved = { ...prompt, text };
  const next = index === -1 ? [saved, ...prompts] : prompts.with(index, saved);
  for (const kind of ['normal', 'final'] as const) {
    const enabled = packOf(next)[kind].length;
    // Only refuse a change that makes things worse, or a short list could never be fixed.
    if (enabled < MIN_ENABLED[kind] && enabled < packOf(prompts)[kind].length) {
      throw new Refusal('prompts-needed');
    }
  }
  return next;
}

/** What games are dealt from. */
export function packOf(prompts: Prompt[]): PromptPack {
  const textOf = (kind: PromptKind) =>
    prompts.filter((prompt) => prompt.enabled && prompt.kind === kind).map(({ text }) => text);
  return { normal: textOf('normal'), final: textOf('final') };
}
