/** Where a browser blocks storage, even naming it can throw. */
export type OpenStorage = () => Storage;

export function read<T>(open: OpenStorage, key: string): T | null {
  try {
    return JSON.parse(open().getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

export function write(open: OpenStorage, key: string, value: unknown) {
  try {
    if (value) open().setItem(key, JSON.stringify(value));
    else open().removeItem(key);
  } catch {
    // Private browsing can refuse storage. The game still works until a refresh.
  }
}
