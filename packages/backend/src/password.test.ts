import { expect, test } from 'vitest';
import { hashPassword, isPassword } from './password';

test('accepts only the right password', () => {
  const hash = hashPassword('correct horse');
  expect(isPassword('correct horse', hash)).toBe(true);
  expect(isPassword('Correct horse', hash)).toBe(false);
  expect(isPassword('', hash)).toBe(false);
});

test('the hash is salted and does not hold the password', () => {
  const hash = hashPassword('correct horse');
  expect(hash).not.toContain('correct');
  expect(hashPassword('correct horse')).not.toBe(hash);
});

test.each(['', ':', 'salt', 'salt:abcd'])(
  'a missing or broken hash (%j) lets nobody in',
  (hash) => {
    expect(isPassword('', hash)).toBe(false);
    expect(isPassword('anything', hash)).toBe(false);
  },
);
