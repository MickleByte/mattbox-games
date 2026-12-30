export type State = 'pending' | 'success' | 'failure' | 'error';
export type Status = { state: State; description: string };

/** Newest first. `state` is how that commit's own prod deploy went, if it had one. */
export type History = { sha: string; state: State | undefined }[];

export const BROKEN_LABEL = 'prod-broken';
export const FIX_LABEL = 'fixes-prod';

/** Which commit to deploy, and which to go back to if it fails. Empty means none. */
export function planRelease(history: History, options: { frozen: boolean; forced: boolean }) {
  const head = history[0];
  const lastGood = history.find(({ state }) => state === 'success')?.sha ?? '';
  // Only one run happens at a time, so a "pending" left on the commit is from a run that died.
  const isSettled = head?.state === 'success' || head?.state === 'failure';
  const release = !options.frozen && (options.forced || !isSettled) ? (head?.sha ?? '') : '';
  return { release, lastGood };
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

export function describeOutcome({ release, lastGood, releaseResult, rollbackResult }: Outcome): {
  status: Status;
  issue: { title: string; summary: string } | null;
} {
  if (releaseResult === 'success') {
    return { status: { state: 'success', description: 'Deployed and tested' }, issue: null };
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
    status: { state: 'failure', description },
    issue: {
      title:
        rollbackResult === 'success' ? `${short} broke prod` : `${short} broke prod, still broken`,
      summary: `Deploying ${release} to prod failed. ${now}`,
    },
  };
}
