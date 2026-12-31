/** Runs the scripts that the workflows run, against a stand-in for GitHub's API. */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const pass = JSON.stringify({ verdict: 'pass', summary: 'Fine', findings: [] });
const finding = { blocking: true, file: 'a.ts', line: 1, title: 'Bug', detail: 'It breaks' };
const fail = JSON.stringify({ verdict: 'fail', summary: 'Broken', findings: [finding] });

let comments: { id: number; body: string; user: { login: string } }[];
let labels: string[];
let pulls: { number: number; head: { sha: string; repo: { full_name: string } | null } }[];
let runs: {
  id: number;
  status: string;
  conclusion: string;
  run_attempt: number;
  display_title: string;
  head_sha: string;
  updated_at: string;
}[];
let rerun: string[];
let head: string;
let refuseComments: boolean;
let refuseLabels: boolean;
let expired: string;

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
    comments.push({ id: comments.length, body: body.body, user: { login: 'github-actions[bot]' } });
    return {};
  }
  if (method === 'POST' && path === 'issues/7/labels') {
    return refuseLabels ? null : labels.push(...body.labels);
  }
  if (method === 'PATCH' && path.startsWith('issues/comments/')) {
    const comment = comments[Number(path.split('/').at(-1))];
    if (refuseComments || !comment) return null;
    comment.body = body.body;
    return {};
  }
  if (method === 'POST' && /^actions\/runs\/\d+\/rerun(-failed-jobs)?$/.test(path)) {
    return path === expired ? null : rerun.push(path.replace('actions/runs/', ''));
  }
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
  refuseLabels = false;
  expired = '';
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
async function report(review: string, round = '1.1', attempt = round): Promise<boolean> {
  vi.stubEnv('REVIEW', review);
  vi.stubEnv('ROUND', round);
  const [run = '', count = ''] = attempt.split('.');
  vi.stubEnv('GITHUB_RUN_ID', run);
  vi.stubEnv('GITHUB_RUN_ATTEMPT', count);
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
  updated_at: '2026-12-31T00:00:00Z',
  ...change,
});

test('runs the newest review again when it gave no verdict', async () => {
  await report('', '2.1');
  runs = [run(1, 70), run(2, 7), run(3, 7)];
  await retry();
  expect(rerun).toEqual(['2/rerun']);
});

test('keeps one comment through many attempts without a verdict', async () => {
  await report('', '2.1');
  await report('', '2.2');
  expect(comments).toHaveLength(1);
  runs = [run(2, 7, { run_attempt: 2 })];
  await retry();
  expect(rerun).toEqual(['2/rerun']);
});

test('reports a verdict again, without a new review, if it could not be posted', async () => {
  refuseComments = true;
  await expect(report(fail)).rejects.toThrow('503');
  refuseComments = false;
  runs = [run(1, 7)];
  await retry();
  expect(rerun).toEqual(['1/rerun-failed-jobs']);

  await report(fail, '1.1', '1.2');
  runs = [run(1, 7, { run_attempt: 2 })];
  await retry();
  expect(rerun).toHaveLength(1);
});

test('the tenth failure asks for a person, whatever goes wrong while reporting it', async () => {
  for (let round = 1; round < 10; round++) await report(fail, `${round}.1`);
  refuseLabels = true;
  await expect(report(fail, '10.1')).rejects.toThrow('503');
  runs = [run(10, 7)];
  await retry();
  refuseLabels = false;
  refuseComments = true;
  await expect(report(fail, '10.1', '10.2')).rejects.toThrow('503');
  runs = [run(10, 7, { run_attempt: 2 })];
  await retry();
  refuseComments = false;
  await report(fail, '10.1', '10.3');
  runs = [run(10, 7, { run_attempt: 3 })];
  await retry();
  // The verdict was only ever reported again, never replaced.
  expect(rerun).toEqual(['10/rerun-failed-jobs', '10/rerun-failed-jobs']);
  expect(labels).toEqual(['needs-human', 'needs-human']);
  expect(comments).toHaveLength(10);
});

test('a verdict from before comments named the attempt is reported again, not replaced', async () => {
  const marker = '<!-- mattbox-review outcome=fail sha=abc round=1.1 -->';
  comments = [{ id: 0, body: marker, user: { login: 'github-actions[bot]' } }];
  runs = [run(1, 7, { run_attempt: 2 })];
  await retry();
  expect(rerun).toEqual(['1/rerun-failed-jobs']);
});

test.each(['success', 'cancelled'])(
  'leaves a review alone that ended in %s',
  async (conclusion) => {
    runs = [run(1, 7, { conclusion })];
    await retry();
    expect(rerun).toEqual([]);
  },
);

test.each([pass, fail])('an earlier verdict does not stop a retry', async (review) => {
  await report(review, '2.1');
  await report('', '2.2');
  runs = [run(2, 7, { run_attempt: 2 })];
  await retry();
  expect(rerun).toEqual(['2/rerun']);
});

test('finds a review however many newer ones other pull requests have had', async () => {
  const others = Array.from({ length: 150 }, (_, i) => run(1000 + i, 70, { head_sha: 'xyz' }));
  runs = [...others, run(2, 7)];
  await retry();
  expect(rerun).toHaveLength(1);
});

test('leaves running reviews and forks alone', async () => {
  pulls = [pull(7), pull(9, 'a/fork')];
  runs = [run(1, 7, { status: 'in_progress' }), run(3, 9)];
  await retry();
  expect(rerun).toEqual([]);
});

test('runs at most two at once, counting those that are still going', async () => {
  pulls = [pull(1), pull(2), pull(3)];
  runs = [run(11, 1), run(12, 2), run(13, 3)];
  await retry();
  expect(rerun).toHaveLength(2);
  runs = [run(11, 1, { status: 'in_progress' }), run(12, 2, { status: 'queued' }), run(13, 3)];
  await retry();
  expect(rerun).toHaveLength(2);
  runs = [run(11, 1, { conclusion: 'success' }), run(12, 2, { status: 'queued' }), run(13, 3)];
  await retry();
  expect(rerun.at(-1)).toContain('13/');
});

test('one that GitHub refuses to run again does not hold up the others', async () => {
  pulls = [pull(1), pull(2)];
  runs = [run(11, 1), run(12, 2)];
  expired = 'actions/runs/11/rerun-failed-jobs';
  await retry();
  expect(rerun).toEqual(['12/rerun-failed-jobs']);
});

test('goes on asking for a verdict, and never gives up on reporting one', async () => {
  refuseComments = true;
  await expect(report('', '2.1', '2.12')).rejects.toThrow('503');
  runs = [run(2, 7, { run_attempt: 12 })];
  await retry();
  refuseComments = false;
  await report('', '2.1', '2.13');
  runs = [run(2, 7, { run_attempt: 13 })];
  await retry();
  expect(rerun).toEqual(['2/rerun-failed-jobs', '2/rerun']);
});

test('those that keep failing do not hold up the others', async () => {
  pulls = [pull(1), pull(2), pull(3)];
  runs = [
    run(11, 1, { updated_at: '2026-12-31T00:15:00Z' }),
    run(12, 2, { updated_at: '2026-12-31T00:15:00Z' }),
    run(13, 3),
  ];
  await retry();
  expect(rerun[0]).toContain('13/');
});
