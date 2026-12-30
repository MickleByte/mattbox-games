/** No vowels, so codes rarely spell words, and no digits to mistake for letters. */
export const ROOM_CODE_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ';
export const ROOM_CODE_LENGTH = 4;

const RUDE_FRAGMENTS = ['FCK', 'CNT', 'DCK', 'CCK', 'SHT', 'TWT', 'WNK', 'FGT', 'NGR', 'KKK'];

/** Returns a whole number from 0 up to, but not including, `max`. */
export type RandomInt = (max: number) => number;

export function isRude(code: string): boolean {
  return RUDE_FRAGMENTS.some((fragment) => code.includes(fragment));
}

export function createRoomCode(randomInt: RandomInt): string {
  for (;;) {
    let code = '';
    while (code.length < ROOM_CODE_LENGTH) {
      code += ROOM_CODE_ALPHABET.charAt(randomInt(ROOM_CODE_ALPHABET.length));
    }
    if (!isRude(code)) return code;
  }
}

/** Tidies what a player typed. Returns null if it cannot be a room code. */
export function parseRoomCode(input: string): string | null {
  const code = input.replace(/[\s-]/g, '').toUpperCase();
  const valid =
    code.length === ROOM_CODE_LENGTH &&
    [...code].every((letter) => ROOM_CODE_ALPHABET.includes(letter));
  return valid ? code : null;
}
