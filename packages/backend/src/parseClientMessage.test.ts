import { expect, test } from 'vitest';
import { parseClientMessage } from './parseClientMessage';

test('accepts a ping and drops unknown fields', () => {
  expect(parseClientMessage('{"type":"ping","id":"1","admin":true}')).toEqual({
    type: 'ping',
    id: '1',
    isSeated: false,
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
