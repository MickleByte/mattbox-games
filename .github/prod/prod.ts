import { api } from '../review/github.ts';
import {
  BROKEN_LABEL,
  FIX_LABEL,
  gateStatus,
  type History,
  type State,
  type Status,
} from './rules.ts';

const HISTORY_LENGTH = 100;

type Issue = { number: number; pull_request?: object };
type Pull = { head: { sha: string }; labels: { name: string }[] };

export async function setStatus(sha: string, context: string, status: Status): Promise<void> {
  await api(`statuses/${sha}`, 'POST', { context, ...status });
}

async function prodState(sha: string): Promise<State | undefined> {
  const { statuses } = await api<{ statuses: { context: string; state: State }[] }>(
    `commits/${sha}/status?per_page=100`,
  );
  return statuses.find(({ context }) => context === 'prod')?.state;
}

/** Commits on main, back to the last one that deployed well. */
export async function readHistory(): Promise<History> {
  const commits = await api<{ sha: string }[]>(`commits?sha=main&per_page=${HISTORY_LENGTH}`);
  const history: History = [];
  for (const { sha } of commits) {
    const state = await prodState(sha);
    history.push({ sha, state });
    if (state === 'success') break;
  }
  return history;
}

export async function findBrokenIssue(): Promise<number | undefined> {
  const issues = await api<Issue[]>(`issues?labels=${BROKEN_LABEL}&state=open`);
  return issues.find((issue) => !issue.pull_request)?.number;
}

/** Tells every open pull request whether prod is in a fit state to merge into. */
export async function updateGate(): Promise<void> {
  const [head] = await api<{ sha: string }[]>('commits?sha=main&per_page=1');
  const deploying = head !== undefined && (await prodState(head.sha)) === 'pending';
  const broken = (await findBrokenIssue()) !== undefined;
  for (const { head, labels } of await api<Pull[]>('pulls?state=open&per_page=100')) {
    const isFix = labels.some(({ name }) => name === FIX_LABEL);
    await setStatus(head.sha, 'prod-healthy', gateStatus({ deploying, broken, isFix }));
  }
}
