import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const KEY_LENGTH = 32;
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

const derive = (password: string, salt: string) =>
  scryptSync(password.normalize('NFKC'), salt, KEY_LENGTH, COST);

/** A salted, slow hash. This is all that AWS ever gets. */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${derive(password, salt).toString('hex')}`;
}

export function isPassword(password: string, hash: string): boolean {
  const [salt, key] = hash.split(':');
  if (!salt || key?.length !== KEY_LENGTH * 2) return false;
  return timingSafeEqual(derive(password, salt), Buffer.from(key, 'hex'));
}
