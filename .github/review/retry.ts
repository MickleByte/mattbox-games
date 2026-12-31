/**
 * Runs reviews again that gave no verdict, for example because of a spending limit. It goes by what
 * is missing on each pull request, so an outage cannot make it forget one.
 */
import { api, apiList, type Comment, env } from './github.ts';
import { hasVerdict } from './verdict.ts';

const MAX_ATTEMPTS = 12;
/** More at once would hit the reviewer's rate limit, and then none of them would finish. */
const MAX_AT_ONCE = 2;

type Pull = { number: number; head: { sha: string; repo: { full_name: string } | null } };
type Run = {
  id: number;
  status: string;
  conclusion: string | null;
  run_attempt: number;
  display_title: string;
};

/** Newest first. Two pull requests can share a commit, so the commit alone is not enough. */
async function latestReview({ number, head }: Pull): Promise<Run | undefined> {
  const { workflow_runs: runs } = await api<{ workflow_runs: Run[] }>(
    `actions/workflows/review.yml/runs?head_sha=${head.sha}&per_page=100`,
  );
  return runs.find(({ display_title }) => display_title === `Review #${number}`);
}

let started = 0;
for (const pull of await apiList<Pull>('pulls?state=open&direction=asc')) {
  const { number, head } = pull;
  if (started === MAX_AT_ONCE) break;
  if (head.repo?.full_name !== env('REPO')) continue;
  const run = await latestReview(pull);
  // One that somebody cancelled is left alone.
  if (run?.status !== 'completed' || run.conclusion === 'cancelled') continue;
  const comments = (await apiList<Comment>(`issues/${number}/comments`))
    .filter(({ user }) => user.login === 'github-actions[bot]')
    .map(({ body }) => body);
  if (hasVerdict(comments, `${run.id}.${run.run_attempt}`)) continue;
  if (run.run_attempt >= MAX_ATTEMPTS) {
    await api(`issues/${number}/labels`, 'POST', { labels: ['needs-human'] });
    continue;
  }
  console.log(`Running the review of #${number} again`);
  await api(`actions/runs/${run.id}/rerun`, 'POST');
  started++;
}
