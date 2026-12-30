/** Gathers what the reviewer needs into .review/, using only text from people we trust. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { api, type Comment, env } from './github.ts';

const owner = env('REPO').split('/')[0];
const trusted = new Set([owner, 'github-actions[bot]']);
const pr = await api<{ title: string; body: string | null; base: { sha: string } }>(
  `pulls/${env('PR')}`,
);
const comments = await api<Comment[]>(`issues/${env('PR')}/comments?per_page=100`);

const issues: string[] = [];
for (const [, number] of (pr.body ?? '').matchAll(/\b(?:closes|part of) #(\d+)/gi)) {
  const issue = await api<{ title: string; body: string | null; user: { login: string } }>(
    `issues/${number}`,
  );
  if (trusted.has(issue.user.login)) {
    issues.push(`# Issue ${number}: ${issue.title}\n\n${issue.body ?? ''}`);
  }
}

const discussion = comments
  .filter((comment) => trusted.has(comment.user.login))
  .map((comment) => `## ${comment.user.login}\n\n${comment.body}`);

const git = (...args: string[]) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const range = `${pr.base.sha}...HEAD`;

mkdirSync('.review', { recursive: true });
writeFileSync(
  '.review/context.md',
  [
    `# Pull request: ${pr.title}\n\n${pr.body ?? ''}`,
    ...issues,
    `# Every changed file\n\n${git('diff', '--stat=200', '--summary', range)}`,
    `# Discussion so far, oldest first\n\n${discussion.join('\n\n') || 'None'}`,
  ].join('\n\n---\n\n'),
);
// Generated files and drawings would drown out the rest. The list above still names them.
writeFileSync(
  '.review/diff.patch',
  git('diff', range, '--', '.', ':!package-lock.json', ':!*.svg', ':!*.png'),
);
