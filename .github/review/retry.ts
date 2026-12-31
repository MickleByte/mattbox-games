/** Re-runs reviews that could not happen, for example because of a spending limit. */
import { api, apiList } from './github.ts';

const MAX_ATTEMPTS = 12;

type Issue = { number: number; pull_request?: object };
type Run = { id: number; status: string; run_attempt: number; display_title: string };

const { workflow_runs: runs } = await api<{ workflow_runs: Run[] }>(
  'actions/workflows/review.yml/runs?per_page=100',
);
for (const issue of await apiList<Issue>('issues?labels=review-retry&state=open')) {
  if (!issue.pull_request) continue;
  // Newest first. If it was for an older commit, running it again reports that and changes nothing.
  const run = runs.find((each) => each.display_title === `Review #${issue.number}`);
  if (run?.status !== 'completed') continue;
  if (run.run_attempt >= MAX_ATTEMPTS) {
    await api(`issues/${issue.number}/labels`, 'POST', { labels: ['needs-human'] });
    continue;
  }
  console.log(`Retrying the review of #${issue.number}`);
  await api(`actions/runs/${run.id}/rerun`, 'POST');
}
