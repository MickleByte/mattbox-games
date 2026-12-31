import type { ClientMessage, Prompt } from '@mattbox/game';

const MAX_MESSAGE_BYTES = 4096;
const MAX_STRING_LENGTH = 500;

type Fields = Record<string, unknown>;

/** Turns untrusted text from a socket into a message. Returns null if it is not one we know. */
export function parseClientMessage(raw: string | null | undefined): ClientMessage | null {
  if (!raw || Buffer.byteLength(raw) > MAX_MESSAGE_BYTES) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  return isObject(data) ? toMessage(data) : null;
}

const isObject = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= MAX_STRING_LENGTH;

/** Long enough that nobody can guess it. */
const isToken = (value: unknown): value is string =>
  typeof value === 'string' && /^[\w-]{16,64}$/.test(value);

const isCount = (value: unknown): value is number => Number.isInteger(value);

function toPromptChange(value: unknown): Partial<Prompt> | null {
  if (!isObject(value)) return null;
  const { text, kind, enabled } = value;
  if (text !== undefined && !isText(text)) return null;
  if (kind !== undefined && kind !== 'normal' && kind !== 'final') return null;
  if (enabled !== undefined && typeof enabled !== 'boolean') return null;
  return {
    ...(text === undefined ? {} : { text }),
    ...(kind === undefined ? {} : { kind }),
    ...(enabled === undefined ? {} : { enabled }),
  };
}

function toMessage(fields: Fields): ClientMessage | null {
  const { type, id, code, name, token, timers, seat, step, prompt, text, choice, player } = fields;
  const { password, replaces, change } = fields;
  switch (type) {
    case 'ping':
      return isText(id) ? { type, id, seat: isToken(seat) ? seat : null } : null;
    case 'create':
      // The game checks the values; here we only make sure there is an object to look at.
      return isToken(token) ? { type, token, timers: isObject(timers) ? timers : {} } : null;
    case 'join':
      return isToken(token) && isText(code) && isText(name) ? { type, token, code, name } : null;
    case 'rejoin':
      return isText(code) && isText(token) ? { type, code, token } : null;
    case 'start':
    case 'play-again':
    case 'end-game':
      return { type };
    case 'remove':
      return isText(player) ? { type, player } : null;
    case 'answer':
      return isCount(step) && isCount(prompt) && isText(text) ? { type, step, prompt, text } : null;
    case 'vote':
      return isCount(step) && isCount(choice) ? { type, step, choice } : null;
    case 'skip':
    case 'time-up':
    case 'shown':
      return isCount(step) ? { type, step } : null;
    case 'admin-login':
      return isText(password) ? { type, password } : null;
    case 'admin-prompts':
      return isText(token) ? { type, token } : null;
    case 'admin-save': {
      const checked = toPromptChange(change);
      const isAllowed = isText(token) && isText(id) && (replaces === null || isText(replaces));
      return checked && isAllowed ? { type, token, id, replaces, change: checked } : null;
    }
    default:
      return null;
  }
}
