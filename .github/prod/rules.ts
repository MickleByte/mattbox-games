export type State = 'pending' | 'success' | 'failure' | 'error';
export type Status = { state: State; description: string };

export const BROKEN_LABEL = 'prod-broken';
export const FIX_LABEL = 'fixes-prod';

/** `state` is how the latest commit's own prod deploy went, if it had one. */
type Head = { state: State | undefined; frozen: boolean };

const isSettled = (state: State | undefined) => state === 'success' || state === 'failure';

export function shouldDeploy({ state, frozen, forced }: Head & { forced: boolean }): boolean {
  // Only one run happens at a time, so a "pending" left on the commit is from a run that died.
  return !frozen && (forced || !isSettled(state));
}

/**
 * Whether merges must wait. They wait from the moment of the last merge, not from when its deploy
 * starts, so that every merge is deployed and tested by itself. A freeze lets them queue up.
 */
export function isDeploying({ state, frozen }: Head): boolean {
  return state === 'pending' || (!frozen && !isSettled(state));
}

export function gateStatus(prod: { deploying: boolean; broken: boolean; isFix: boolean }): Status {
  if (prod.broken && !prod.isFix) {
    return { state: 'failure', description: `Prod is broken. Only a "${FIX_LABEL}" PR can merge` };
  }
  if (prod.deploying) return { state: 'pending', description: 'Waiting for the prod deploy' };
  return { state: 'success', description: 'Prod is healthy' };
}

type Outcome = {
  release: string;
  lastGood: string;
  releaseResult: string;
  rollbackResult: string;
};

/** `verified` is the version that prod has just passed its tests on, if any. */
export function describeOutcome({ release, lastGood, releaseResult, rollbackResult }: Outcome): {
  verified: string | null;
  status: Status;
  issue: { title: string; summary: string } | null;
} {
  if (releaseResult === 'success') {
    const status: Status = { state: 'success', description: 'Deployed and tested' };
    return { verified: release, status, issue: null };
  }
  const short = release.slice(0, 7);
  let now = 'There was no earlier good version to go back to, so prod may be down.';
  let description = 'Failed, with nothing to roll back to';
  if (rollbackResult === 'success') {
    now = `Prod is back on ${lastGood}, which passed its tests again.`;
    description = `Failed. Rolled back to ${lastGood.slice(0, 7)}`;
  } else if (lastGood) {
    now = `Going back to ${lastGood} failed too, so prod may be down.`;
    description = 'Failed, and so did the rollback';
  }
  return {
    verified: rollbackResult === 'success' ? lastGood : null,
    status: { state: 'failure', description },
    issue: {
      title:
        rollbackResult === 'success' ? `${short} broke prod` : `${short} broke prod, still broken`,
      summary: `Deploying ${release} to prod failed. ${now}`,
    },
  };
}
