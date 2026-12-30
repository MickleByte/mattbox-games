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
  const round = (outcome: 'pass' | 'fail', sha: string, title = 'Bug') =>
    formatComment(parseReview(answer(outcome, [{ ...finding, title, blocking: false }])), sha);

  test('counts a round that was reported twice only once, and ignores other comments', () => {
    const comments = [round('fail', 'a1'), 'I fixed it', round('fail', 'a1'), round('fail', 'b2')];
    expect(failedRounds(comments)).toBe(2);
  });

  test('counts every round on a commit that the author defends without changing', () => {
    const comments = ['One', 'Two', 'Three'].map((title) => round('fail', 'a1', title));
    expect(failedRounds(comments)).toBe(3);
  });

  test('ignores reviews that never happened', () => {
    expect(failedRounds([formatComment({ outcome: 'unavailable' }, 'a1')])).toBe(0);
  });

  test('starts again after a pass', () => {
    expect(failedRounds([round('fail', 'a1'), round('pass', 'b2'), round('fail', 'c3')])).toBe(1);
  });

  test('is not fooled by a marker quoted inside a comment', () => {
    expect(failedRounds([`Look:\n${round('fail', 'a1')}`])).toBe(0);
  });
});
