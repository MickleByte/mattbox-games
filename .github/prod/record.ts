/** Records how a prod deploy went, and raises an issue if it had to be undone. */
import { api, env } from '../review/github.ts';
import { findBrokenIssue, markVerified, setStatus, updateGate } from './prod.ts';
import { BROKEN_LABEL, describeOutcome, FIX_LABEL } from './rules.ts';

const release = env('RELEASE');
const { verified, status, issue } = describeOutcome({
  release,
  lastGood: process.env.LAST_GOOD ?? '',
  releaseResult: env('RELEASE_RESULT'),
  rollbackResult: env('ROLLBACK_RESULT'),
});

// The issue comes first: from here on, nothing else may merge.
if (issue) {
  const body = `${issue.summary}

- [The failed run](${env('RUN_URL')})
- Nothing else can merge until this issue is closed.
- Label the PR that fixes or reverts it \`${FIX_LABEL}\`, and have it close this issue.`;
  const open = await findBrokenIssue();
  if (open) await api(`issues/${open}/comments`, 'POST', { body });
  else await api('issues', 'POST', { title: issue.title, body, labels: [BROKEN_LABEL] });
}
if (verified) await markVerified(verified);
await setStatus(release, 'prod', status);
await updateGate();
