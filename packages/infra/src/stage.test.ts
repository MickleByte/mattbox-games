import { expect, test } from 'vitest';
import { parseStage, stackName } from './stage';

test.each(['prod', 'pr-1', 'pr-42'])('accepts stage %s', (value) => {
  expect(stackName(parseStage(value))).toBe(`mattbox-${value}`);
});

test.each([undefined, '', 'production', 'pr-', 'pr-0', 'pr-1; rm'])('rejects stage %j', (value) => {
  expect(() => parseStage(value)).toThrow('Stage must be');
});
