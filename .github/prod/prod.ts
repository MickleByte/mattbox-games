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

async function stateOf(sha: string, context: string): Promise<State | undefined> {
  const { statuses } = await api<{ statuses: { context: string; state: State }[] }>(
    `commits/${sha}/status?per_page=100`,
  );
  return statuses.find((status) => status.context === context)?.state;
}

export async function readHead(): Promise<{ sha: string; state: State | undefined }> {
  const { sha } = await api<{ sha: string }>('commits/main');
  return { sha, state: await stateOf(sha, 'prod') };
}

export async function markVerified(sha: string): Promise<void> {
  await setStatus(sha, VERIFIED, { state: 'success', description: 'Passed its tests in prod' });
}

/** The newest version that ever passed in prod, however long ago that was. */
export async function findLastGood(): Promise<string> {
  for (let page = 1; ; page++) {
    const commits = await api<{ sha: string }[]>(`commits?sha=main&per_page=100&page=${page}`);
    for (const { sha } of commits) {
      if ((await stateOf(sha, VERIFIED)) === 'success') return sha;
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

/** Tells every open pull request whether prod is in a fit state to merge into. */
export async function updateGate(): Promise<void> {
  let prod = await readGate();
  for (;;) {
    for (const { head, labels } of await apiList<Pull>('pulls?state=open')) {
      const isFix = labels.some(({ name }) => name === FIX_LABEL);
      await setStatus(head.sha, 'prod-healthy', gateStatus({ ...prod, isFix }));
    }
    // Another run may have written newer statuses while these went out. The last to write checks.
    const now = await readGate();
    if (now.deploying === prod.deploying && now.broken === prod.broken) return;
    prod = now;
  }
}
