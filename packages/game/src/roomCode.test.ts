import { describe, expect, test } from 'vitest';
import type { RandomInt } from './random';
import { createRoomCode, parseRoomCode, ROOM_CODE_ALPHABET } from './roomCode';

/** Spells out the given letters, one per call. */
const spelling = (letters: string): RandomInt => {
  const queue = [...letters];
  return () => ROOM_CODE_ALPHABET.indexOf(queue.shift() ?? 'B');
};

describe('createRoomCode', () => {
  test('makes four letters from the alphabet', () => {
    expect(createRoomCode(spelling('KVTR'))).toBe('KVTR');
  });

  test('skips rude codes and tries again', () => {
    expect(createRoomCode(spelling('FCKRKVTR'))).toBe('KVTR');
  });
});

describe('parseRoomCode', () => {
  test.each(['KVTR', 'kvtr', ' kv tr ', 'KV-TR'])('accepts %j', (input) => {
    expect(parseRoomCode(input)).toBe('KVTR');
  });

  test.each(['', 'KVT', 'KVTRX', 'KV1R', 'KVAR'])('rejects %j', (input) => {
    expect(parseRoomCode(input)).toBeNull();
  });
});
