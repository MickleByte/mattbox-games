/** Runs the scripts that the workflows run, against a stand-in for GitHub's API. */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const pass = JSON.stringify({ verdict: 'pass', summary: 'Fine', findings: [] });
const finding = { blocking: true, file: 'a.ts', line: 1, title: 'Bug', detail: 'It breaks' };
const fail = JSON.stringify({ verdict: 'fail', summary: 'Broken', findings: [finding] });

let comments: { body: string; user: { login: string } }[];
let labels: string[];
let pulls: { number: number; head: { sha: string; repo: { full_name: string } | null } }[];
let runs: {
  id: number;
  status: string;
  conclusion: string;
  run_attempt: number;
  display_title: string;
  head_sha: string;
}[];
let rerun: string[];
let head: string;
let refuseComments: boolean;

function answer(method: string, url: URL, body: { body: string; labels: string[] }): unknown {
  const path = url.pathname.replace('/repos/someone/something/', '');
  if (method === 'GET') {
    if (path === 'pulls/7') return { head: { sha: head } };
    if (path === 'issues/7/comments') return comments;
    if (path === 'pulls') return pulls;
    if (/^issues\/\d+\/comments$/.test(path)) return [];
    if (path === 'actions/workflows/review.yml/runs') {
      // Like GitHub, one page at most, of the runs for this commit if it was asked for.
      const sha = url.searchParams.get('head_sha');
      const found = runs.filter(({ head_sha }) => sha === null || head_sha === sha);
      return { workflow_runs: found.slice(0, 100) };
    }
  }
  if (method === 'POST' && path === 'issues/7/comments') {
    if (refuseComments) return null;
    comments.push({ body: body.body, user: { login: 'github-actions[bot]' } });
    return {};
  }
  if (method === 'POST' && path === 'issues/7/labels') return labels.push(...body.labels);
  if (method === 'POST' && path.endsWith('/rerun')) return rerun.push(path);
  throw new Error(`Unexpected ${method} ${path}`);
}

const pull = (number: number, repo = 'someone/something') => ({
  number,
  head: { sha: 'abc', repo: { full_name: repo } },
});

beforeEach(() => {
  comments = [];
  labels = [];
  pulls = [pull(7)];
  runs = [];
  rerun = [];
  head = 'abc';
  refuseComments = false;
  vi.stubEnv('REPO', 'someone/something');
  vi.stubEnv('GITHUB_TOKEN', 'token');
  vi.stubEnv('PR', '7');
  vi.stubEnv('SHA', 'abc');
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (address: string, { method = 'GET', body }: RequestInit) => {
    const reply = answer(method, new URL(address), JSON.parse(String(body ?? '{}')));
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

test('only a pass passes', async () => {
  expect(await report(fail)).toBe(false);
  expect(await report(pass, '2.1')).toBe(true);
  expect(comments).toHaveLength(2);
});

test.each(['', 'not json', '{"verdict":"pass"}'])('fails on %j', async (review) => {
  expect(await report(review)).toBe(false);
  expect(comments[0]?.body).toContain('Review unavailable');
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

const run = (id: number, number: number, change = {}) => ({
  id,
  status: 'completed',
  conclusion: 'failure',
  run_attempt: 1,
  display_title: `Review #${number}`,
  head_sha: 'abc',
  ...change,
});

test('runs the newest review again when it gave no verdict', async () => {
  await report('');
  runs = [run(1, 70), run(2, 7), run(3, 7)];
  await retry();
  expect(rerun).toEqual(['actions/runs/2/rerun']);
});

test('runs it again even if nothing could be posted', async () => {
  refuseComments = true;
  await expect(report('')).rejects.toThrow('503');
  runs = [run(2, 7)];
  await retry();
  expect(rerun).toEqual(['actions/runs/2/rerun']);
});

test.each([pass, fail])('leaves a pull request with a verdict alone', async (review) => {
  await report(review, '2.1');
  runs = [run(2, 7)];
  await retry();
  expect(rerun).toEqual([]);
});

test('a verdict from an earlier attempt or commit does not stop a retry', async () => {
  await report(pass, '1.1');
  await report(fail, '2.1');
  await report('', '2.2');
  runs = [run(2, 7, { run_attempt: 2 }), run(1, 7)];
  await retry();
  expect(rerun).toEqual(['actions/runs/2/rerun']);
});

test('finds a review however many newer ones other pull requests have had', async () => {
  runs = [
    ...Array.from({ length: 150 }, (_, i) => run(1000 + i, 70, { head_sha: 'xyz' })),
    run(2, 7),
  ];
  await retry();
  expect(rerun).toEqual(['actions/runs/2/rerun']);
});

test('leaves running and cancelled reviews and forks alone', async () => {
  pulls = [pull(7), pull(8), pull(9, 'a/fork')];
  runs = [run(1, 7, { status: 'in_progress' }), run(2, 8, { conclusion: 'cancelled' }), run(3, 9)];
  await retry();
  expect(rerun).toEqual([]);
});

test('runs at most two at once', async () => {
  pulls = [pull(1), pull(2), pull(3)];
  runs = [run(11, 1), run(12, 2), run(13, 3)];
  await retry();
  expect(rerun).toEqual(['actions/runs/11/rerun', 'actions/runs/12/rerun']);
});

test('asks for a person after twelve attempts', async () => {
  runs = [run(2, 7, { run_attempt: 12 })];
  await retry();
  expect(rerun).toEqual([]);
  expect(labels).toEqual(['needs-human']);
});
