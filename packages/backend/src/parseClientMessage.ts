import {
  type ClientMessage,
  type GameId,
  isGameId,
  type Prompt,
  parseDrawing,
  RULES,
} from '@mattbox/game';

const MAX_MESSAGE_BYTES = 4096;
/** Room for the biggest drawing, or every prompt. API Gateway closes a connection that sends 32 KB. */
const MAX_LONG_MESSAGE_BYTES = 28 * 1024;
const LONG_MESSAGES: unknown[] = ['draw', 'admin-switch'];
const MAX_STRING_LENGTH = 500;

type Fields = Record<string, unknown>;

/** Turns untrusted text from a socket into a message. Returns null if it is not one we know. */
export function parseClientMessage(raw: string | null | undefined): ClientMessage | null {
  const size = Buffer.byteLength(raw ?? '');
  if (!raw || size > MAX_LONG_MESSAGE_BYTES) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(data)) return null;
  if (size > MAX_MESSAGE_BYTES && !LONG_MESSAGES.includes(data.type)) return null;
  return toMessage(data);
}

const isObject = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= MAX_STRING_LENGTH;

/** Long enough that nobody can guess it. */
const isToken = (value: unknown): value is string =>
  typeof value === 'string' && /^[\w-]{16,64}$/.test(value);

const isPromptKeys = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.length <= RULES.maxPrompts &&
  value.every((key) => typeof key === 'string' && /^[0-9a-z]{1,13}$/.test(key));

const isCount = (value: unknown): value is number => Number.isInteger(value);

/** An admin page from before there was a choice of game does not say which it means. */
function toGame(game: unknown): GameId | null {
  if (game === undefined) return 'bagheads';
  return isGameId(game) ? game : null;
}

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
  const { password, replaces, change, game, keys, enabled } = fields;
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
    case 'choose-game':
      return isGameId(game) ? { type, game } : null;
    case 'start':
      if (game === undefined) return { type };
      return isGameId(game) ? { type, game } : null;
    case 'play-again':
    case 'end-game':
    case 'leave':
    case 'close-room':
      return { type };
    case 'remove':
      return isText(player) ? { type, player } : null;
    case 'answer':
      return isCount(step) && isCount(prompt) && isText(text) ? { type, step, prompt, text } : null;
    case 'draw': {
      const drawing = parseDrawing(fields.drawing);
      return drawing && isCount(step) ? { type, step, drawing } : null;
    }
    case 'get-drawing':
      return isText(id) ? { type, id } : null;
    case 'vote':
      return isCount(step) && isCount(choice) ? { type, step, choice } : null;
    case 'next':
    case 'skip':
    case 'time-up':
    case 'shown':
      return isCount(step) ? { type, step } : null;
    case 'admin-login': {
      const about = toGame(game);
      return isText(password) && about ? { type, password, game: about } : null;
    }
    case 'admin-prompts': {
      const about = toGame(game);
      return isText(token) && about ? { type, token, game: about } : null;
    }
    case 'admin-save': {
      const about = toGame(game);
      const checked = toPromptChange(change);
      const isAllowed = isText(token) && isText(id) && (replaces === null || isText(replaces));
      if (!checked || !isAllowed || !about) return null;
      return { type, token, game: about, id, replaces, change: checked };
    }
    case 'admin-switch': {
      const isAllowed = isText(token) && isText(id) && isPromptKeys(keys);
      if (!isAllowed || !isGameId(game) || typeof enabled !== 'boolean') return null;
      return { type, token, game, id, keys, enabled };
    }
    default:
      return null;
  }
}
