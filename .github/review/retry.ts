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

const { workflow_runs: runs } = await api<{ workflow_runs: Run[] }>(
  'actions/workflows/review.yml/runs?per_page=100',
);
let started = 0;
// One that is stacked on another pull request is reviewed again anyway once it is aimed at main.
for (const { number, head } of await apiList<Pull>('pulls?state=open&base=main&direction=asc')) {
  if (started === MAX_AT_ONCE) break;
  if (head.repo?.full_name !== env('REPO')) continue;
  // Newest first. One that somebody cancelled is left alone.
  const run = runs.find(({ display_title }) => display_title === `Review #${number}`);
  if (run?.status !== 'completed' || run.conclusion === 'cancelled') continue;
  const comments = (await apiList<Comment>(`issues/${number}/comments`))
    .filter(({ user }) => user.login === 'github-actions[bot]')
    .map(({ body }) => body);
  if (hasVerdict(comments, head.sha)) continue;
  if (run.run_attempt >= MAX_ATTEMPTS) {
    await api(`issues/${number}/labels`, 'POST', { labels: ['needs-human'] });
    continue;
  }
  console.log(`Running the review of #${number} again`);
  await api(`actions/runs/${run.id}/rerun`, 'POST');
  started++;
}
