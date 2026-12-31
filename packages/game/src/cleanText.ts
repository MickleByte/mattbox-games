/** Characters that leave no mark of their own. Some can reorder or fake text. */
export const INVISIBLE = /[\p{Cc}\p{Default_Ignorable_Code_Point}]/gu;
/** The same, less those that emoji and some languages need: joiners, styles, and tags in flags. */
const UNPRINTABLE =
  /(?!\u200c|\u200d|\ufe0f|[\u{e0020}-\u{e007f}])[\p{Cc}\p{Default_Ignorable_Code_Point}]/gu;
/** Anything but spaces, blanks and accents without a letter. */
const HAS_INK = /[^\s\p{M}]/u;

/** Tidies text a player typed, or returns null if it is empty or too long. */
export function cleanText(input: string, maxLength: number): string | null {
  // The same letters can be spelt in more than one way. Settle on one, so lengths and names agree.
  const text = input
    .normalize('NFC')
    // A Braille blank looks just like a space.
    .replace(/[\s\u2800]+/g, ' ')
    .replace(UNPRINTABLE, '')
    // Again, because an invisible character can keep two spaces apart.
    .replace(/ +/g, ' ')
    .trim();
  return HAS_INK.test(text.replace(INVISIBLE, '')) && text.length <= maxLength ? text : null;
}
