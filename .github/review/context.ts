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
for (const [, number] of (pr.body ?? '').matchAll(/\bcloses #(\d+)/gi)) {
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

mkdirSync('.review', { recursive: true });
writeFileSync(
  '.review/context.md',
  [
    `# Pull request: ${pr.title}\n\n${pr.body ?? ''}`,
    ...issues,
    `# Discussion so far, oldest first\n\n${discussion.join('\n\n') || 'None'}`,
  ].join('\n\n---\n\n'),
);
writeFileSync(
  '.review/diff.patch',
  execFileSync(
    'git',
    ['diff', `${pr.base.sha}...HEAD`, '--', '.', ':!package-lock.json', ':!*.svg', ':!*.png'],
    { maxBuffer: 64 * 1024 * 1024 },
  ),
);
