import { describe, expect, test } from 'vitest';
import { describeOutcome, gateStatus, isDeploying, shouldDeploy } from './rules.ts';

describe('shouldDeploy', () => {
  const normally = { frozen: false, forced: false };

  test('deploys a new commit, or one whose run died', () => {
    expect(shouldDeploy({ ...normally, state: undefined })).toBe(true);
    expect(shouldDeploy({ ...normally, state: 'pending' })).toBe(true);
  });

  test.each(['success', 'failure'] as const)('after a %s, only deploys when asked to', (state) => {
    expect(shouldDeploy({ ...normally, state })).toBe(false);
    expect(shouldDeploy({ ...normally, state, forced: true })).toBe(true);
  });

  test.each([true, false])('deploys nothing during a freeze (forced: %s)', (forced) => {
    expect(shouldDeploy({ state: undefined, frozen: true, forced })).toBe(false);
  });
});

describe('isDeploying', () => {
  test('holds merges from the last merge until its deploy has ended', () => {
    const states = [undefined, 'pending', 'success', 'failure'] as const;
    const held = states.map((state) => isDeploying({ state, frozen: false }));
    expect(held).toEqual([true, true, false, false]);
  });

  test('lets merges queue up during a freeze, once any deploy under way has ended', () => {
    expect(isDeploying({ state: undefined, frozen: true })).toBe(false);
    expect(isDeploying({ state: 'pending', frozen: true })).toBe(true);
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
    const { verified, status, issue } = outcome('success', 'skipped');
    expect(verified).toBe('1234567890');
    expect(status.state).toBe('success');
    expect(issue).toBeNull();
  });

  test('says when prod went back to the last good version', () => {
    const { verified, status, issue } = outcome('failure', 'success');
    expect(verified).toBe('abcdef1234');
    expect(status).toEqual({ state: 'failure', description: 'Failed. Rolled back to abcdef1' });
    expect(issue?.title).toBe('1234567 broke prod');
  });

  test('a version that fails when deployed again, then passes as the rollback, is still good', () => {
    const again = { release: 'good', lastGood: 'good', releaseResult: 'failure' };
    expect(describeOutcome({ ...again, rollbackResult: 'success' }).verified).toBe('good');
  });

  test.each([
    ['the rollback failed', outcome('failure', 'failure'), 'failed too'],
    ['there was nothing to go back to', outcome('failure', 'skipped', ''), 'no earlier'],
    ['the run was cancelled', outcome('cancelled', 'cancelled'), 'failed too'],
  ])('warns that prod may be down when %s', (_, { verified, status, issue }, reason) => {
    expect(verified).toBeNull();
    expect(status.state).toBe('failure');
    expect(issue?.title).toContain('still broken');
    expect(issue?.summary).toContain(reason);
    expect(issue?.summary).toContain('prod may be down');
  });
});
