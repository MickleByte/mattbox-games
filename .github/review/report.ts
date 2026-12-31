/** Posts the verdict on the PR, then passes or fails the review-openai check. */
import { api, apiList, type Comment, env } from './github.ts';
import { failedRounds, formatComment, MAX_FAILED_ROUNDS, parseReview } from './verdict.ts';

const RETRY_LABEL = 'review-retry';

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
  // First, so that the review runs again even if nothing else here works.
  if (review.outcome === 'unavailable') {
    await api(`issues/${pr}/labels`, 'POST', { labels: [RETRY_LABEL] });
  }
  const comment = formatComment(review, sha, process.env.ROUND);
  const previous = (await apiList<Comment>(`issues/${pr}/comments`))
    .filter(({ user }) => user.login === 'github-actions[bot]')
    .map(({ body }) => body);
  // Retries of an unavailable review would otherwise repeat the same comment.
  if (previous.at(-1) !== comment) {
    await api(`issues/${pr}/comments`, 'POST', { body: comment });
  }

  if (review.outcome === 'unavailable') return false;
  await api(`issues/${pr}/labels/${RETRY_LABEL}`, 'DELETE');
  if (review.outcome === 'fail' && failedRounds([...previous, comment]) >= MAX_FAILED_ROUNDS) {
    await api(`issues/${pr}/labels`, 'POST', { labels: ['needs-human'] });
  }
  return review.outcome === 'pass';
}

process.exitCode = (await report()) ? 0 : 1;
