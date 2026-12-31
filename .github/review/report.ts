/** Posts the verdict on the PR, then passes or fails the review-openai check. */
import { api, apiList, type Comment, env } from './github.ts';
import {
  failedRounds,
  formatComment,
  isUnavailable,
  MAX_FAILED_ROUNDS,
  parseReview,
} from './verdict.ts';

async function report(): Promise<boolean> {
  const pr = env('PR');
  const sha = env('SHA');
  const { head } = await api<{ head: { sha: string } }>(`pulls/${pr}`);
  if (head.sha !== sha) {
    console.log('A newer commit has replaced this one, so this review does not count.');
    return false;
  }

  const review = parseReview(process.env.REVIEW ?? '');
  console.log(`Review outcome: ${review.outcome}`);
  // GitHub sets these itself, so they are there even if an older version of the workflow is run again.
  const attempt = `${env('GITHUB_RUN_ID')}.${env('GITHUB_RUN_ATTEMPT')}`;
  const comment = formatComment(review, sha, process.env.ROUND, attempt);
  const previous = (await apiList<Comment>(`issues/${pr}/comments`)).filter(
    ({ user }) => user.login === 'github-actions[bot]',
  );
  const rounds = failedRounds([...previous.map(({ body }) => body), comment]);
  if (review.outcome === 'fail' && rounds >= MAX_FAILED_ROUNDS) {
    await api(`issues/${pr}/labels`, 'POST', { labels: ['needs-human'] });
  }
  // Last, because retry.ts takes a comment to mean that everything here has been done.
  const last = previous.at(-1);
  if (review.outcome === 'unavailable' && last && isUnavailable(last.body, sha)) {
    // Retries would otherwise repeat the same comment.
    await api(`issues/comments/${last.id}`, 'PATCH', { body: comment });
  } else {
    await api(`issues/${pr}/comments`, 'POST', { body: comment });
  }
  return review.outcome === 'pass';
}

process.exitCode = (await report()) ? 0 : 1;
