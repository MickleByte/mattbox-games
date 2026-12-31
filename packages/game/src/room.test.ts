import { describe, expect, test } from 'vitest';
import { addPlayer, createRoom, type Room, setConnection, startShow, viewFor } from './room';
import { resolveTimers } from './timers';

const newRoom = () =>
  createRoom({
    code: 'KVTR',
    timers: resolveTimers(),
    host: { token: 'host-secret', connectionId: 'tv', connectedAt: 0 },
  });
const join = (room: Room, name: string) =>
  addPlayer(room, {
    id: `id-${name}`,
    token: `secret-${name}`,
    connectionId: `phone-${name}`,
    connectedAt: 0,
    name,
  });
const roomWith = (count: number) =>
  Array.from({ length: count }, (_, i) => `P${i}`).reduce(join, newRoom());

describe('joining', () => {
  test('gives each player their own monster', () => {
    expect(roomWith(8).players.map((player) => player.monster)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  test('refuses a ninth player', () => {
    expect(() => join(roomWith(8), 'Nine')).toThrow(
      expect.objectContaining({ reason: 'room-full' }),
    );
  });

  test.each(['Jose\u0301', 'Jose\u200d\u0301', 'JOSE\u00ad\u0301'])(
    'refuses %j when José is already in',
    (name) => {
      expect(() => join(join(newRoom(), 'Jos\u00e9'), name)).toThrow(
        expect.objectContaining({ reason: 'name-taken' }),
      );
    },
  );

  test.each(['jo', ' JO ', 'J\u200do', 'Jo\u00ad', 'Jo \u200d', 'Jo\u2800', '\uff2a\uff4f'])(
    'refuses %j when Jo is already in',
    (name) => {
      expect(() => join(join(newRoom(), 'Jo'), name)).toThrow(
        expect.objectContaining({ reason: 'name-taken' }),
      );
    },
  );

  test.each(['', ' ', 'A name that is too long'])('refuses the name %j', (name) => {
    expect(() => join(newRoom(), name)).toThrow(
      expect.objectContaining({ reason: 'name-invalid' }),
    );
  });

  test('refuses newcomers once the show has started', () => {
    expect(() => join(startShow(roomWith(3)), 'Late')).toThrow(
      expect.objectContaining({ reason: 'in-progress' }),
    );
  });
});

describe('starting', () => {
  test('needs three players', () => {
    expect(() => startShow(roomWith(2))).toThrow(expect.objectContaining({ reason: 'too-few' }));
    expect(startShow(roomWith(3)).phase.name).toBe('playing');
  });

  test('pressing start twice changes nothing', () => {
    const started = startShow(roomWith(3));
    expect(startShow(started)).toBe(started);
  });
});

describe('what each screen sees', () => {
  test('never includes a token or connection', () => {
    const room = roomWith(3);
    for (const member of [{ role: 'host' }, { role: 'player', id: 'id-P0' }] as const) {
      expect(JSON.stringify(viewFor(room, member))).not.toMatch(/secret|phone-|"tv"/);
    }
  });

  test('shows who is disconnected', () => {
    const room = setConnection(roomWith(3), { role: 'player', id: 'id-P1' }, null);
    const { players } = viewFor(room, { role: 'host' });
    expect(players.map((player) => player.connected)).toEqual([true, false, true]);
  });
});
