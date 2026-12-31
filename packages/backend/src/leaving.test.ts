import type { GameId } from '@mattbox/game';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { startTestBackend, type TestBackend, type TestScreen } from '../local/testBackend';

let backend: TestBackend;
beforeAll(async () => {
  backend = await startTestBackend();
});
afterAll(() => backend.stop());

const CLOSED = { reason: 'lost-seat', message: 'This room has closed.' };

async function openRoom(names = ['Jo', 'Dan', 'Priya', 'Theo']) {
  const { tv, phones, code } = await backend.openRoom(names);
  const [jo, dan] = phones;
  if (!jo || !dan) throw new Error('No phones');
  return { tv, phones, code, jo, dan };
}

const viewsIn = ({ inbox }: TestScreen) => inbox.filter(({ type }) => type === 'view').length;

describe('leaving', () => {
  test('frees the place in the lobby, and the same phone can join again', async () => {
    const { tv, code, jo } = await openRoom();
    await jo.send({ type: 'leave' });
    expect(jo.inbox.at(-1)).toEqual({ type: 'left' });
    expect(tv.view().players.map(({ name }) => name)).toEqual(['Dan', 'Priya', 'Theo']);

    const again = await backend.connect();
    await again.send({ type: 'join', code, name: 'Joey', token: jo.seat().token });
    expect(tv.view().players.map(({ name }) => name)).toEqual(['Dan', 'Priya', 'Theo', 'Joey']);
  });

  test.each<GameId>(['bagheads', 'sketch'])(
    'a show of %s goes on without them, until they join again',
    async (game) => {
      const { tv, code, jo, dan } = await openRoom();
      await tv.send({ type: 'choose-game', game });
      await tv.send({ type: 'start', game });
      await jo.send({ type: 'leave' });
      expect(tv.view().players.map(({ gone }) => gone)).toEqual([true, false, false, false]);
      const seen = viewsIn(jo);
      await tv.send({ type: 'skip', step: tv.view().step });
      expect(viewsIn(jo)).toBe(seen);

      const again = await backend.connect();
      await again.send({ type: 'join', code, name: 'Anything', token: jo.seat().token });
      expect(again.view().you).toEqual(jo.view().you);
      expect(dan.view().players[0]).toMatchObject({ name: 'Jo', connected: true, gone: false });
    },
  );

  test('closing the old connection afterwards does not drop the new one', async () => {
    const { tv, code, jo } = await openRoom();
    await tv.send({ type: 'start' });
    await jo.send({ type: 'leave' });
    const again = await backend.connect();
    await again.send({ type: 'join', code, name: 'Jo', token: jo.seat().token });
    await jo.disconnect();
    expect(tv.view().players[0]?.connected).toBe(true);
  });

  test('a late request from before they left does not undo it', async () => {
    const { tv, code, jo } = await openRoom();
    await tv.send({ type: 'start' });
    await jo.send({ type: 'leave' });
    const { token } = jo.seat();
    for (const late of [
      { type: 'rejoin', code, token },
      { type: 'join', code, token, name: 'Jo' },
    ] as const) {
      jo.inbox.length = 0;
      await jo.send(late);
      expect(jo.last('refused')?.reason).toBe('lost-seat');
    }
    expect(tv.view().players[0]).toMatchObject({ connected: false, gone: true });
  });

  test('nobody else can take the place that was left', async () => {
    const { tv, code, jo } = await openRoom();
    await tv.send({ type: 'start' });
    await jo.send({ type: 'leave' });
    const other = await backend.connect();
    await other.send({ type: 'join', code, name: 'Jo' });
    expect(other.last('refused')?.reason).toBe('in-progress');
  });

  test('the TV cannot leave like a player', async () => {
    const { tv } = await openRoom();
    await tv.send({ type: 'leave' });
    expect(tv.last('refused')?.reason).toBe('bad-message');
  });

  test('a screen with no seat has nothing to leave', async () => {
    const stranger = await backend.connect();
    await stranger.send({ type: 'leave' });
    expect(stranger.last('refused')?.reason).toBe('lost-seat');
  });
});

describe('closing the room', () => {
  test.each(['lobby', 'bagheads', 'sketch'] as const)(
    'sends everyone away (%s), and the same TV can open another',
    async (where) => {
      const { tv, phones, code } = await openRoom();
      if (where !== 'lobby') {
        await tv.send({ type: 'choose-game', game: where });
        await tv.send({ type: 'start', game: where });
      }
      await tv.send({ type: 'close-room' });
      expect(tv.inbox.at(-1)).toEqual({ type: 'left' });
      for (const phone of phones) expect(phone.inbox.at(-1)).toMatchObject(CLOSED);

      const late = await backend.connect();
      await late.send({ type: 'join', code, name: 'Late' });
      expect(late.last('refused')?.reason).toBe('no-room');

      const again = await backend.connect();
      await again.send({ type: 'create', timers: {} });
      expect(again.seat().code).not.toBe(code);
    },
  );

  test('only the host can', async () => {
    const { tv, jo } = await openRoom();
    const stranger = await backend.connect();
    for (const screen of [jo, stranger]) await screen.send({ type: 'close-room' });
    expect(jo.last('refused')?.reason).toBe('not-host');
    expect(stranger.last('refused')?.reason).toBe('lost-seat');
    await tv.send({ type: 'start' });
    expect(tv.view().phase.name).toBe('answering');
  });

  test('screens that never heard find out, whatever they do next', async () => {
    const { tv, code, jo, dan } = await openRoom();
    await tv.send({ type: 'close-room' });
    for (const screen of [tv, jo, dan]) screen.inbox.length = 0;
    await tv.send({ type: 'ping', id: '1', seat: 'the-token-of-the-seat' });
    await jo.send({ type: 'ping', id: '1', seat: 'the-token-of-the-seat' });
    await dan.send({ type: 'time-up', step: 0 });
    for (const screen of [tv, jo, dan]) expect(screen.last('refused')).toMatchObject(CLOSED);

    const back = await backend.connect();
    await back.send({ type: 'rejoin', code, token: 'the-token-of-the-seat' });
    expect(back.last('refused')).toMatchObject(CLOSED);
  });

  test('closing it twice does no harm', async () => {
    const { tv, jo } = await openRoom();
    await Promise.all([tv.send({ type: 'close-room' }), tv.send({ type: 'close-room' })]);
    expect(tv.last('left')).toBeDefined();
    expect(jo.last('refused')).toMatchObject(CLOSED);
  });

  test('a phone that joined at the last moment is told too', async () => {
    const { tv, code } = await openRoom();
    const late = await backend.connect();
    const { removeRoom } = backend.store;
    const spy = vi.spyOn(backend.store, 'removeRoom').mockImplementationOnce(async (room) => {
      await late.send({ type: 'join', code, name: 'Late' });
      return removeRoom(room);
    });
    await tv.send({ type: 'close-room' });
    spy.mockRestore();
    expect(late.last('seated')).toBeDefined();
    expect(late.last('refused')).toMatchObject(CLOSED);
  });
});
