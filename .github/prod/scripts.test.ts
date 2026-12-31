/** Runs the scripts that the workflows run, against a stand-in for GitHub's API. */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { BROKEN_LABEL, FIX_LABEL, type State, type Status } from './rules.ts';

type Body = Status & { context: string; title: string; labels: string[] };

let main: string[];
let statuses: Record<string, Record<string, Status>>;
let issues: { number: number; title: string; labels: string[] }[];
let pulls: { head: { sha: string }; labels: { name: string }[] }[];
let written: string[];
/** A commit that has had as many statuses as GitHub allows. */
let full: string;
let afterRead: (path: string) => void;
let beforeWrite: (sha: string, context: string, state: State) => Promise<void> | void;

function get(url: URL, path: string): unknown {
  const page = Number(url.searchParams.get('page') ?? 1);
  const sha = path.match(/^commits\/(\w+)\/status$/)?.[1];
  if (sha) {
    const all = Object.entries(statuses[sha] ?? {});
    return { statuses: all.map(([context, status]) => ({ context, ...status })) };
  }
  if (path === 'commits/main') return { sha: main[0] };
  if (path === 'commits') return main.slice((page - 1) * 100, page * 100).map((sha) => ({ sha }));
  if (path === 'pulls') return page === 1 ? pulls : [];
  if (path === 'issues') return issues;
  throw new Error(`Unexpected GET ${path}`);
}

async function post(path: string, body: Body): Promise<void> {
  const sha = path.match(/^statuses\/(\w+)$/)?.[1];
  if (sha) {
    await beforeWrite(sha, body.context, body.state);
    statuses[sha] = {
      ...statuses[sha],
      [body.context]: { state: body.state, description: body.description },
    };
    written.push(`${sha} ${body.context} ${body.state}`);
  } else if (path === 'issues') {
    issues.push({ number: issues.length + 1, title: body.title, labels: body.labels });
  } else if (!path.endsWith('/comments')) throw new Error(`Unexpected POST ${path}`);
}

beforeEach(() => {
  main = ['first'];
  statuses = {};
  issues = [];
  pulls = [{ head: { sha: 'pr' }, labels: [] }];
  written = [];
  full = '';
  afterRead = () => {};
  beforeWrite = () => {};
  vi.stubEnv('REPO', 'someone/something');
  vi.stubEnv('GITHUB_TOKEN', 'token');
  vi.stubEnv('RUN_URL', 'https://example.com/run');
  vi.stubEnv('FROZEN', '');
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (address: string, { method, body }: RequestInit) => {
    const url = new URL(address);
    const path = url.pathname.replace('/repos/someone/something/', '');
    if (method === 'GET') {
      const answer = Response.json(get(url, path));
      afterRead(path);
      return answer;
    }
    if (path === `statuses/${full}`) return new Response('Too many statuses', { status: 422 });
    await post(path, JSON.parse(String(body)));
    return Response.json({});
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function run(script: 'plan' | 'record' | 'gate', env: Record<string, string> = {}) {
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  vi.resetModules();
  await import(`./${script}.ts`);
}

async function plan(forced = false) {
  const output = join(mkdtempSync(join(tmpdir(), 'plan-')), 'output');
  writeFileSync(output, '');
  await run('plan', { GITHUB_OUTPUT: output, FORCED: String(forced) });
  const lines = readFileSync(output, 'utf8').trim().split('\n').filter(Boolean);
  const outputs = Object.fromEntries(lines.map((line) => line.split('=')));
  return { release: outputs.release ?? '', lastGood: outputs['last-good'] ?? '' };
}

/** One whole run of the Prod workflow. */
async function deploy(result: 'success' | 'failure', rollback = 'skipped', forced = false) {
  const { release, lastGood } = await plan(forced);
  if (!release) return null;
  await run('record', {
    RELEASE: release,
    LAST_GOOD: lastGood,
    RELEASE_RESULT: result,
    ROLLBACK_RESULT: rollback,
  });
  return { release, lastGood };
}

const gate = (sha = 'pr') => statuses[sha]?.['prod-healthy']?.state;

test('deploys each merge once, and holds other merges meanwhile', async () => {
  expect(await plan()).toEqual({ release: 'first', lastGood: '' });
  expect(gate()).toBe('pending');
  await deploy('success');
  expect(gate()).toBe('success');
  expect(await plan()).toEqual({ release: '', lastGood: '' });
});

test('a merge holds the next one even before its deploy starts', async () => {
  await deploy('success');
  main.unshift('second');
  await run('gate');
  expect(gate()).toBe('pending');
});

test('a bad release goes back to the last good one, and only a fix can merge', async () => {
  await deploy('success');
  main.unshift('bad');
  pulls.push({ head: { sha: 'fix' }, labels: [{ name: FIX_LABEL }] });
  expect(await deploy('failure', 'success')).toEqual({ release: 'bad', lastGood: 'first' });
  expect(issues).toMatchObject([{ title: 'bad broke prod', labels: [BROKEN_LABEL] }]);
  expect([gate(), gate('fix')]).toEqual(['failure', 'success']);

  issues = [];
  main.unshift('fixed');
  expect(await deploy('success')).toEqual({ release: 'fixed', lastGood: 'first' });
  expect(gate()).toBe('success');
});

test('remembers the last good version after redeploying it has failed', async () => {
  await deploy('success');
  await deploy('failure', 'success', true);
  main.unshift('next');
  expect((await plan()).lastGood).toBe('first');
});

test('finds the last good version however many commits ago it was', async () => {
  await deploy('success');
  main = [...Array.from({ length: 250 }, (_, i) => `c${i}`), 'first'];
  expect(await plan()).toEqual({ release: 'c0', lastGood: 'first' });
});

test('a freeze lets merges in without deploying them, and lifting it deploys the latest', async () => {
  await deploy('success');
  main.unshift('second');
  vi.stubEnv('FROZEN', 'true');
  expect(await deploy('success')).toBeNull();
  await run('gate');
  expect(gate()).toBe('success');
  vi.stubEnv('FROZEN', '');
  expect((await plan()).release).toBe('second');
});

test('a slow gate run cannot leave merges open during a deploy', async () => {
  await deploy('success');
  vi.stubEnv('FROZEN', 'true');
  main.unshift('second');
  statuses.pr = {};
  // The gate has read that prod is healthy. Before it writes that down, a deploy starts.
  beforeWrite = (sha, context, state) => {
    if (sha !== 'pr' || context !== 'prod-healthy' || state !== 'success') return;
    beforeWrite = () => {};
    const status: Status = { state: 'pending', description: '' };
    statuses.second = { prod: status };
    statuses.pr = { 'prod-healthy': status };
  };
  await run('gate');
  expect(gate()).toBe('pending');
});

test('a merge during a gate run never opens the gate for a PR updated onto it', async () => {
  await deploy('success');
  afterRead = (path) => {
    if (path !== 'commits/main') return;
    afterRead = () => {};
    main.unshift('second');
    pulls = [{ head: { sha: 'updated' }, labels: [] }];
  };
  await run('gate');
  expect(written.filter((status) => status.startsWith('updated'))).toEqual([
    'updated prod-healthy pending',
  ]);
});

test('writes a status only when it changes, as GitHub limits how many a commit can have', async () => {
  await deploy('success');
  written = [];
  await run('gate');
  await plan();
  expect(written).toEqual([]);
});

test('a freeze opens the gate that was waiting for a deploy', async () => {
  await deploy('success');
  main.unshift('second');
  await run('gate');
  expect(gate()).toBe('pending');
  vi.stubEnv('FROZEN', 'true');
  await plan();
  expect(gate()).toBe('success');
});

test('a deploy that died does not hold merges through a freeze', async () => {
  await plan();
  vi.stubEnv('FROZEN', 'true');
  await plan();
  expect(gate()).toBe('success');
  vi.stubEnv('FROZEN', '');
  expect((await plan()).release).toBe('first');
});

test('a PR that can take no more statuses does not hold up prod or other PRs', async () => {
  pulls.unshift({ head: { sha: 'old' }, labels: [] });
  full = 'old';
  expect((await deploy('success'))?.release).toBe('first');
  expect([gate('old'), gate()]).toEqual([undefined, 'success']);
});
