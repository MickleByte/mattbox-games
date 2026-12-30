import { describe, expect, test } from 'vitest';
import { describeOutcome, gateStatus, type History, planRelease } from './rules.ts';

const normally = { frozen: false, forced: false };

describe('planRelease', () => {
  const behind: History = [
    { sha: 'new', state: undefined },
    { sha: 'bad', state: 'failure' },
    { sha: 'good', state: 'success' },
  ];

  test('deploys a new commit, ready to go back to the last one that passed', () => {
    expect(planRelease(behind, normally)).toEqual({ release: 'new', lastGood: 'good' });
  });

  test('has nothing to go back to on the first deploy', () => {
    const first: History = [{ sha: 'new', state: undefined }];
    expect(planRelease(first, normally)).toEqual({ release: 'new', lastGood: '' });
  });

  test.each(['success', 'failure'] as const)('leaves a commit alone after a %s', (state) => {
    expect(planRelease([{ sha: 'new', state }], normally).release).toBe('');
  });

  test('tries again when asked to, or when the last run died', () => {
    const failed: History = [{ sha: 'new', state: 'failure' }];
    expect(planRelease(failed, { frozen: false, forced: true }).release).toBe('new');
    expect(planRelease([{ sha: 'new', state: 'pending' }], normally).release).toBe('new');
  });

  test.each([true, false])('deploys nothing during a freeze (forced: %s)', (forced) => {
    expect(planRelease(behind, { frozen: true, forced }).release).toBe('');
  });
});

describe('gateStatus', () => {
  test('lets PRs merge while prod is healthy', () => {
    expect(gateStatus({ deploying: false, broken: false, isFix: false }).state).toBe('success');
  });

  test('holds every PR during a deploy', () => {
    expect(gateStatus({ deploying: true, broken: false, isFix: false }).state).toBe('pending');
    expect(gateStatus({ deploying: true, broken: true, isFix: true }).state).toBe('pending');
  });

  test('lets only the fix through while prod is broken', () => {
    expect(gateStatus({ deploying: false, broken: true, isFix: false }).state).toBe('failure');
    expect(gateStatus({ deploying: false, broken: true, isFix: true }).state).toBe('success');
  });
});

describe('describeOutcome', () => {
  const outcome = (releaseResult: string, rollbackResult: string, lastGood = 'abcdef1234') =>
    describeOutcome({ release: '1234567890', lastGood, releaseResult, rollbackResult });

  test('raises no issue for a good release', () => {
    const { status, issue } = outcome('success', 'skipped');
    expect(status.state).toBe('success');
    expect(issue).toBeNull();
  });

  test('says when prod went back to the last good version', () => {
    const { status, issue } = outcome('failure', 'success');
    expect(status).toEqual({ state: 'failure', description: 'Failed. Rolled back to abcdef1' });
    expect(issue?.title).toBe('1234567 broke prod');
  });

  test.each([
    ['the rollback failed', outcome('failure', 'failure'), 'failed too'],
    ['there was nothing to go back to', outcome('failure', 'skipped', ''), 'no earlier'],
    ['the run was cancelled', outcome('cancelled', 'cancelled'), 'failed too'],
  ])('warns that prod may be down when %s', (_, { status, issue }, reason) => {
    expect(status.state).toBe('failure');
    expect(issue?.title).toContain('still broken');
    expect(issue?.summary).toContain(reason);
    expect(issue?.summary).toContain('prod may be down');
  });
});
