/**
 * Runs reviews again that gave no verdict, for example because of a spending limit. It goes by what
 * is missing on each pull request, so an outage cannot make it forget one.
 */
import { api, apiList, type Comment, env } from './github.ts';
import { reportedBy } from './verdict.ts';

/** More at once would hit the reviewer's rate limit, and then none of them would finish. */
const MAX_AT_ONCE = 2;

type Pull = { number: number; head: { sha: string; repo: { full_name: string } | null } };
type Run = {
  id: number;
  status: string;
  conclusion: string | null;
  run_attempt: number;
  display_title: string;
  updated_at: string;
};

/** Newest first. Two pull requests can share a commit, so the commit alone is not enough. */
async function latestReview({ number, head }: Pull): Promise<Run | undefined> {
  const { workflow_runs: runs } = await api<{ workflow_runs: Run[] }>(
    `actions/workflows/review.yml/runs?head_sha=${head.sha}&per_page=100`,
  );
  return runs.find(({ display_title }) => display_title === `Review #${number}`);
}

async function retry({ number }: Pull, run: Run): Promise<boolean> {
  // One that somebody cancelled is left alone.
  if (run.conclusion === 'success' || run.conclusion === 'cancelled') return false;
  const comments = (await apiList<Comment>(`issues/${number}/comments`))
    .filter(({ user }) => user.login === 'github-actions[bot]')
    .map(({ body }) => body);
  const outcome = reportedBy(comments, `${run.id}.${run.run_attempt}`);
  // A run also fails when the reviewer asks for changes. Then it is the author's turn.
  if (outcome === 'fail') return false;
  // With nothing posted, there may still be a verdict. Then only the jobs that failed run again, so
  // that it is reported rather than replaced.
  const how = outcome === 'unavailable' ? 'rerun' : 'rerun-failed-jobs';
  console.log(`Review of #${number}: ${how}`);
  await api(`actions/runs/${run.id}/${how}`, 'POST');
  return true;
}

const waiting: { pull: Pull; run: Run }[] = [];
let running = 0;
for (const pull of await apiList<Pull>('pulls?state=open&direction=asc')) {
  if (pull.head.repo?.full_name !== env('REPO')) continue;
  const run = await latestReview(pull);
  if (run?.status === 'completed') waiting.push({ pull, run });
  else if (run) running++;
}
// Whoever has waited longest goes first, so that one that keeps failing cannot hold up the rest.
waiting.sort((a, b) => a.run.updated_at.localeCompare(b.run.updated_at));
for (const { pull, run } of waiting) {
  if (running >= MAX_AT_ONCE) break;
  try {
    if (await retry(pull, run)) running++;
  } catch (error) {
    // GitHub refuses to repeat a run more than 50 times, or after 30 days.
    console.log(`::warning::Could not retry the review of #${pull.number}: ${error}`);
  }
}
