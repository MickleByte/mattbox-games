import { api, apiList } from '../review/github.ts';
import {
  BROKEN_LABEL,
  FIX_LABEL,
  gateStatus,
  isDeploying,
  type State,
  type Status,
} from './rules.ts';

/** Set when a version passes its tests in prod, and never taken back. */
const VERIFIED = 'prod-verified';

export const isFrozen = () => process.env.FROZEN === 'true';

type Issue = { number: number; pull_request?: object };
type Pull = { head: { sha: string }; labels: { name: string }[] };

export async function setStatus(sha: string, context: string, status: Status): Promise<void> {
  await api(`statuses/${sha}`, 'POST', { context, ...status });
}

async function readStatus(sha: string, context: string): Promise<Status | undefined> {
  const { statuses } = await api<{ statuses: (Status & { context: string })[] }>(
    `commits/${sha}/status?per_page=100`,
  );
  return statuses.find((status) => status.context === context);
}

export async function readHead(): Promise<{ sha: string; state: State | undefined }> {
  const { sha } = await api<{ sha: string }>('commits/main');
  return { sha, state: (await readStatus(sha, 'prod'))?.state };
}

export async function markVerified(sha: string): Promise<void> {
  await setStatus(sha, VERIFIED, { state: 'success', description: 'Passed its tests in prod' });
}

/** The newest version that ever passed in prod, however long ago that was. */
export async function findLastGood(): Promise<string> {
  for (let page = 1; ; page++) {
    const commits = await api<{ sha: string }[]>(`commits?sha=main&per_page=100&page=${page}`);
    for (const { sha } of commits) {
      if ((await readStatus(sha, VERIFIED))?.state === 'success') return sha;
    }
    if (commits.length < 100) return '';
  }
}

export async function findBrokenIssue(): Promise<number | undefined> {
  const issues = await api<Issue[]>(`issues?labels=${BROKEN_LABEL}&state=open`);
  return issues.find((issue) => !issue.pull_request)?.number;
}

async function readGate() {
  const { state } = await readHead();
  const deploying = isDeploying({ state, frozen: isFrozen() });
  return { deploying, broken: (await findBrokenIssue()) !== undefined };
}

/**
 * Tells every open pull request whether prod is in a fit state to merge into.
 *
 * The pull requests are listed before prod is read. If something merges after that read, every
 * commit in the list is out of date with `main` and cannot merge, whatever is written on it here.
 * Only a redeploy by hand leaves `main` where it was. A merge that slips in then does no harm: it
 * is deployed and tested by itself once the redeploy has ended.
 */
export async function updateGate(): Promise<void> {
  let pulls = await apiList<Pull>('pulls?state=open');
  let prod = await readGate();
  for (;;) {
    for (const { head, labels } of pulls) {
      const isFix = labels.some(({ name }) => name === FIX_LABEL);
      await changeStatus(head.sha, 'prod-healthy', gateStatus({ ...prod, isFix }));
    }
    // Another run may have written newer statuses while these went out. The last to write checks.
    pulls = await apiList<Pull>('pulls?state=open');
    const now = await readGate();
    if (now.deploying === prod.deploying && now.broken === prod.broken) return;
    prod = now;
  }
}

/**
 * GitHub takes at most 1000 statuses per commit and context, so this only writes changes. A pull
 * request that still gets there needs a new commit. It must not hold up prod or the others.
 */
async function changeStatus(sha: string, context: string, status: Status): Promise<void> {
  const old = await readStatus(sha, context);
  if (old?.state === status.state && old.description === status.description) return;
  try {
    await setStatus(sha, context, status);
  } catch (error) {
    if (!String(error).includes(': 422 ')) throw error;
    console.log(`::warning::GitHub refused a status on ${sha}. Push a new commit there. ${error}`);
  }
}
