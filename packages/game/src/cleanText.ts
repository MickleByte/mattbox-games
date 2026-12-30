/** Control characters, and invisible ones that can reorder or fake text. */
const UNPRINTABLE = /[\p{Cc}\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/gu;

/** Tidies text a player typed, or returns null if it is empty or too long. */
export function cleanText(input: string, maxLength: number): string | null {
  const text = input.replace(/\s+/g, ' ').replace(UNPRINTABLE, '').trim();
  return text.length > 0 && text.length <= maxLength ? text : null;
}
