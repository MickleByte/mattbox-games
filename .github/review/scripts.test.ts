/** Runs the scripts that the workflows run, against a stand-in for GitHub's API. */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const pass = JSON.stringify({ verdict: 'pass', summary: 'Fine', findings: [] });
const finding = { blocking: true, file: 'a.ts', line: 1, title: 'Bug', detail: 'It breaks' };
const fail = JSON.stringify({ verdict: 'fail', summary: 'Broken', findings: [finding] });

let comments: { body: string; user: { login: string } }[];
let labels: string[];
let runs: { id: number; status: string; run_attempt: number; display_title: string }[];
let rerun: string[];
let head: string;
let refuseComments: boolean;
let failures: number;

function answer(method: string, path: string, body: { body: string; labels: string[] }): unknown {
  if (method === 'GET') {
    if (path === 'pulls/7') return { head: { sha: head } };
    if (path === 'issues/7/comments') return comments;
    if (path === 'issues') return [{ number: 7, pull_request: {} }, { number: 8 }];
    if (path === 'actions/workflows/review.yml/runs') return { workflow_runs: runs };
  }
  if (method === 'POST' && path === 'issues/7/comments') {
    if (refuseComments) return null;
    comments.push({ body: body.body, user: { login: 'github-actions[bot]' } });
    return {};
  }
  if (method === 'POST' && path === 'issues/7/labels') return labels.push(...body.labels);
  if (method === 'DELETE' && path === 'issues/7/labels/review-retry') {
    labels = labels.filter((label) => label !== 'review-retry');
    return {};
  }
  if (method === 'POST' && path.endsWith('/rerun')) return rerun.push(path);
  throw new Error(`Unexpected ${method} ${path}`);
}

beforeEach(() => {
  comments = [];
  labels = [];
  runs = [];
  rerun = [];
  head = 'abc';
  refuseComments = false;
  failures = 0;
  // No need to really wait between attempts.
  vi.stubGlobal('setTimeout', (then: () => void) => queueMicrotask(then));
  vi.stubEnv('REPO', 'someone/something');
  vi.stubEnv('GITHUB_TOKEN', 'token');
  vi.stubEnv('PR', '7');
  vi.stubEnv('SHA', 'abc');
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (address: string, { method = 'GET', body }: RequestInit) => {
    if (method === 'POST' && failures-- > 0) return new Response('Down', { status: 503 });
    const path = new URL(address).pathname.replace('/repos/someone/something/', '');
    const reply = answer(method, path, JSON.parse(String(body ?? '{}')));
    return reply === null ? new Response('Down', { status: 503 }) : Response.json(reply);
  });
});

afterEach(() => {
  process.exitCode = 0;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Returns whether the review-openai check passes. */
async function report(review: string, round = '1.1'): Promise<boolean> {
  vi.stubEnv('REVIEW', review);
  vi.stubEnv('ROUND', round);
  vi.resetModules();
  await import('./report.ts');
  return process.exitCode === 0;
}

async function retry(): Promise<void> {
  vi.resetModules();
  await import('./retry.ts');
}

test('only a pass passes, and it clears the retry label', async () => {
  labels = ['review-retry'];
  expect(await report(fail)).toBe(false);
  labels = ['review-retry'];
  expect(await report(pass, '2.1')).toBe(true);
  expect(labels).toEqual([]);
  expect(comments).toHaveLength(2);
});

test.each(['', 'not json', '{"verdict":"pass"}'])('fails and retries on %j', async (review) => {
  expect(await report(review)).toBe(false);
  expect(labels).toEqual(['review-retry']);
});

test('retries even if the comment cannot be posted', async () => {
  refuseComments = true;
  await expect(report('')).rejects.toThrow('503');
  expect(labels).toEqual(['review-retry']);
});

test('a short outage does not lose the retry label or the comment', async () => {
  failures = 3;
  expect(await report('')).toBe(false);
  expect(labels).toEqual(['review-retry']);
  expect(comments).toHaveLength(1);
});

test('a verdict on an older commit does not count', async () => {
  head = 'newer';
  expect(await report(pass)).toBe(false);
  expect(comments).toEqual([]);
});

test('asks for a person after ten failed rounds in the same words', async () => {
  for (let round = 1; round < 10; round++) await report(fail, `${round}.1`);
  expect(labels).toEqual([]);
  await report(fail, '10.1');
  expect(labels).toEqual(['needs-human']);
});

const run = { status: 'completed', run_attempt: 1 };

test('retries the newest review of this pull request, not of another one', async () => {
  runs = [
    { ...run, id: 1, display_title: 'Review #70' },
    { ...run, id: 2, display_title: 'Review #7' },
    { ...run, id: 3, display_title: 'Review #7' },
  ];
  await retry();
  expect(rerun).toEqual(['actions/runs/2/rerun']);
});

test('leaves a running review alone, and gives up after twelve attempts', async () => {
  runs = [{ ...run, id: 2, display_title: 'Review #7', status: 'in_progress' }];
  await retry();
  runs = [{ ...run, id: 2, display_title: 'Review #7', run_attempt: 12 }];
  await retry();
  expect(rerun).toEqual([]);
  expect(labels).toEqual(['needs-human']);
});
