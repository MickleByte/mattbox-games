import type { ClientMessage } from '@mattbox/game';

const MAX_MESSAGE_BYTES = 4096;
const MAX_ID_LENGTH = 64;

/** Turns untrusted text from a socket into a message. Returns null if it is not one we know. */
export function parseClientMessage(raw: string | null | undefined): ClientMessage | null {
  if (!raw || Buffer.byteLength(raw) > MAX_MESSAGE_BYTES) return null;

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;

  const { type, id } = data as Record<string, unknown>;
  if (type === 'ping' && typeof id === 'string' && id.length <= MAX_ID_LENGTH) {
    return { type, id };
  }
  return null;
}
