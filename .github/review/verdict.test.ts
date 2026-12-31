import { describe, expect, test } from 'vitest';
import { failedRounds, formatComment, parseReview } from './verdict.ts';

const finding = {
  blocking: true,
  file: 'packages/game/src/a.ts',
  line: 7,
  title: 'Votes count twice',
  detail: 'Sending a vote twice adds two.\nThanks @someone',
};
const answer = (verdict: string, findings: unknown[] = []) =>
  JSON.stringify({ verdict, summary: 'Summary', findings });

describe('parseReview', () => {
  test('passes a clean review', () => {
    expect(parseReview(answer('pass')).outcome).toBe('pass');
  });

  test('passes when the only findings are not blocking', () => {
    expect(parseReview(answer('pass', [{ ...finding, blocking: false }])).outcome).toBe('pass');
  });

  test('fails when the reviewer says so', () => {
    expect(parseReview(answer('fail', [finding])).outcome).toBe('fail');
  });

  test('fails when a pass contradicts its own blocking finding', () => {
    expect(parseReview(answer('pass', [finding])).outcome).toBe('fail');
  });

  test.each([
    ['nothing', ''],
    ['plain text', 'Looks good to me!'],
    ['null', 'null'],
    ['an unknown verdict', answer('maybe')],
    ['a missing list of findings', '{"verdict":"pass","summary":"ok"}'],
    ['a malformed finding', answer('pass', [{ title: 'x' }])],
    ['an extra property', '{"verdict":"pass","summary":"ok","findings":[],"note":"x"}'],
    ['an extra property on a finding', answer('pass', [{ ...finding, blocking: false, note: 1 }])],
  ])('treats %s as unavailable, never as a pass', (_, raw) => {
    expect(parseReview(raw).outcome).toBe('unavailable');
  });
});

test('the comment shows where the problem is and pings nobody', () => {
  const comment = formatComment(parseReview(answer('fail', [finding])), 'abcdef1234');
  expect(comment).toContain('`packages/game/src/a.ts:7`');
  expect(comment).toContain('### Blocking');
  expect(comment).not.toContain('@someone');
});

describe('failedRounds', () => {
  const round = (outcome: 'pass' | 'fail', id: string) =>
    formatComment(parseReview(answer(outcome)), 'a1b2', id);

  test('counts a round that was reported twice only once, and ignores other comments', () => {
    const comments = [round('fail', '1.1'), 'Fixed', round('fail', '1.1'), round('fail', '2.1')];
    expect(failedRounds(comments)).toBe(2);
  });

  test('counts every round, even on one commit and in the same words', () => {
    expect(failedRounds(['7.1', '7.2', '7.3'].map((id) => round('fail', id)))).toBe(3);
  });

  test('ignores reviews that never happened', () => {
    expect(failedRounds([formatComment({ outcome: 'unavailable' }, 'a1')])).toBe(0);
  });

  test('starts again after a pass', () => {
    expect(failedRounds([round('fail', '1.1'), round('pass', '2.1'), round('fail', '3.1')])).toBe(
      1,
    );
  });

  test('is not fooled by a marker quoted inside a comment', () => {
    expect(failedRounds([`Look:\n${round('fail', '1.1')}`])).toBe(0);
  });
});
