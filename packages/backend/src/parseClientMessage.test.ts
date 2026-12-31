import {
  type Drawing,
  drawingSize,
  MAX_DRAWING_BYTES,
  makeStroke,
  promptKey,
  RULES,
} from '@mattbox/game';
import { describe, expect, test, vi } from 'vitest';
import { parseClientMessage } from './parseClientMessage';

test('accepts a ping and drops unknown fields', () => {
  expect(parseClientMessage('{"type":"ping","id":"1","admin":true}')).toEqual({
    type: 'ping',
    id: '1',
    seat: null,
  });
});

const token = 'a1b2c3d4e5f60718';

test.each([
  ['nothing', undefined],
  ['text that is not JSON', 'hello'],
  ['JSON that is not an object', 'null'],
  ['an unknown type', '{"type":"launch"}'],
  ['a missing id', '{"type":"ping"}'],
  ['an id of the wrong type', '{"type":"ping","id":1}'],
  ['a join without a name', JSON.stringify({ type: 'join', token, code: 'KVTR' })],
  ['a join without a token', '{"type":"join","code":"KVTR","name":"Jo"}'],
  ['a room with a token anyone could guess', '{"type":"create","token":"1234"}'],
  ['a list', '[]'],
  ['an answer that is not text', '{"type":"answer","step":1,"prompt":0,"text":{}}'],
  ['a vote for half an answer', '{"type":"vote","step":1,"choice":0.5}'],
  ['a game that does not exist', '{"type":"choose-game","game":"poker"}'],
  ['a start of a game that does not exist', '{"type":"start","game":"poker"}'],
  [
    'a game with the name of something every object has',
    '{"type":"choose-game","game":"toString"}',
  ],
  ['a request for no drawing', '{"type":"get-drawing"}'],
  [
    'an overlong field',
    JSON.stringify({ type: 'join', token, code: 'KVTR', name: 'x'.repeat(501) }),
  ],
  ['an oversized message', JSON.stringify({ type: 'ping', id: '1', pad: 'x'.repeat(5000) })],
])('rejects %s', (_, raw) => {
  expect(parseClientMessage(raw)).toBeNull();
});

test('timers that are not an object are ignored', () => {
  expect(parseClientMessage(JSON.stringify({ type: 'create', token, timers: 7 }))).toEqual({
    type: 'create',
    token,
    timers: {},
  });
});

describe('drawings', () => {
  const line = makeStroke(0, 1, [
    [0, 0],
    [1000, 1000],
  ]);
  const draw = (drawing: unknown, more = {}) =>
    JSON.stringify({ type: 'draw', step: 1, drawing, ...more });

  test('one of the biggest size gets through', () => {
    const drawing: Drawing = [];
    while (drawingSize([...drawing, line]) <= MAX_DRAWING_BYTES) drawing.push(line);
    expect(draw(drawing).length).toBeGreaterThan(MAX_DRAWING_BYTES);
    expect(parseClientMessage(draw(drawing))).toEqual({ type: 'draw', step: 1, drawing });
    expect(parseClientMessage(draw([...drawing, line]))).toBeNull();
  });

  test.each([
    ['nothing', undefined],
    ['no strokes', []],
    ['something else', 'a cat'],
    ['a colour that does not exist', [[99, 1, line[2]]]],
    ['points that are not points', [[0, 1, '<b>']]],
  ])('%s is not a drawing', (_, drawing) => {
    expect(parseClientMessage(draw(drawing))).toBeNull();
  });

  test('has to say which step it is for', () => {
    expect(parseClientMessage(draw([line], { step: '1' }))).toBeNull();
  });

  test('no other message may be as big', () => {
    const pad = 'x'.repeat(5000);
    expect(parseClientMessage(draw([line], { pad }))).toMatchObject({ type: 'draw' });
    expect(parseClientMessage(JSON.stringify({ type: 'start', pad }))).toBeNull();
  });

  test('nothing over 28 KB is even parsed', () => {
    const parse = vi.spyOn(JSON, 'parse');
    expect(parseClientMessage(draw([line], { pad: 'x'.repeat(28 * 1024) }))).toBeNull();
    // Counted in bytes, because these take up three each.
    expect(parseClientMessage(draw([line], { pad: '€'.repeat(10_000) }))).toBeNull();
    expect(parse).not.toHaveBeenCalled();
    parse.mockRestore();
  });
});

describe('switching many prompts', () => {
  const message = { type: 'admin-switch', token: 'abc', game: 'sketch', id: '1', enabled: false };
  const withKeys = (keys: unknown, change = {}) =>
    parseClientMessage(JSON.stringify({ ...message, keys, ...change }));

  test('every prompt there can be fits in one message', () => {
    const wide = (i: number) => `${i}`.padEnd(RULES.maxPromptLength, '語');
    const keys = Array.from({ length: RULES.maxPrompts }, (_, i) =>
      promptKey({ text: wide(i), kind: 'normal', enabled: true }),
    );
    expect(withKeys(keys)).toEqual({ ...message, keys });
    expect(withKeys([...keys, 'more'])).toBeNull();
  });

  test.each([
    ['no list', undefined],
    ['an empty list', []],
    ['one that is not a list', 'abc'],
    ['numbers', [1, 2]],
    ['something too long', ['a'.repeat(14)]],
    ['something that is not a key', ['A <b>']],
    ['one bad key among good ones', ['abc', null]],
  ])('%s is refused', (_, keys) => {
    expect(withKeys(keys)).toBeNull();
  });

  test('has to say which game, and whether it is on or off', () => {
    for (const change of [{ game: undefined }, { game: 'poker' }, { enabled: 'no' }, { id: 1 }]) {
      expect(withKeys(['abc'], change)).toBeNull();
    }
  });
});

test('an admin page that does not say which game it means gets Bagheads', () => {
  const ask = { type: 'admin-prompts', token: 'abc' };
  expect(parseClientMessage(JSON.stringify(ask))).toEqual({ ...ask, game: 'bagheads' });
  expect(parseClientMessage(JSON.stringify({ ...ask, game: 'sketch' }))).toEqual({
    ...ask,
    game: 'sketch',
  });
});

test.each([
  { type: 'admin-login', password: 'abc' },
  { type: 'admin-prompts', token: 'abc' },
  { type: 'admin-save', token: 'abc', id: '1', replaces: null, change: { text: 'A cow' } },
])('$type about a game that does not exist is not taken to mean Bagheads', (message) => {
  expect(parseClientMessage(JSON.stringify(message))).toEqual({ ...message, game: 'bagheads' });
  for (const game of ['poker', 'toString', null, 1, '']) {
    expect(parseClientMessage(JSON.stringify({ ...message, game }))).toBeNull();
  }
});
