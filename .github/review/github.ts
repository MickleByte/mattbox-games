export type Comment = { body: string; user: { login: string } };

const ATTEMPTS = 5;
/** Then four, nine and sixteen times as long. */
const WAIT_MS = 2_000;

export function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

/** GitHub has short outages. Without this, one of them could leave a pull request stuck. */
async function fetchPatiently(url: string, init: RequestInit): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, init).catch((error: Error) => error);
    if (response instanceof Response && response.status < 500) return response;
    if (attempt === ATTEMPTS) {
      if (response instanceof Response) return response;
      throw response;
    }
    await new Promise((resolve) => setTimeout(resolve, WAIT_MS * attempt ** 2));
  }
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetchPatiently(`https://api.github.com/repos/${env('REPO')}/${path}`, {
    method,
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${env('GITHUB_TOKEN')}`,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok && !(method === 'DELETE' && response.status === 404)) {
    throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
  }
  const text = await response.text();
  return (text ? JSON.parse(text) : null) as T;
}

/** Fetches every page of a list. */
export async function apiList<T>(path: string): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; ; page++) {
    const join = path.includes('?') ? '&' : '?';
    const items = await api<T[]>(`${path}${join}per_page=100&page=${page}`);
    all.push(...items);
    if (items.length < 100) return all;
  }
}
