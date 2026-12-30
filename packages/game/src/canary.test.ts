import { expect, test } from 'vitest';

test('CI goes red when a test fails', () => {
  expect('red').toBe('green');
});
