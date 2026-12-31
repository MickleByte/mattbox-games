import { createRoomCode } from '@mattbox/game';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { startTestBackend, type TestBackend, type TestScreen } from '../local/testBackend';
import { numbersFrom } from './numbersFrom';

let backend: TestBackend;
beforeAll(async () => {
  backend = await startTestBackend();
});
afterAll(() => backend.stop());

const names = (view: { players: { name: string }[] }) => view.players.map(({ name }) => name);

test('answers a ping', async () => {
  const screen = await backend.connect();
  await screen.send({ type: 'ping', id: '7', seat: null });
  expect(screen.last('pong')).toEqual({ type: 'pong', id: '7' });
});

test('does not answer a ping if the connection could not be kept', async () => {
  const screen = await backend.connect();
  const touch = vi.spyOn(backend.store, 'touchConnection').mockRejectedValueOnce(new Error('down'));
  await expect(screen.send({ type: 'ping', id: '7', seat: null })).rejects.toThrow('down');
  touch.mockRestore();
  expect(screen.last('pong')).toBeUndefined();
});

test.each(['rubbish', undefined])('refuses %s without writing anything', async (body) => {
  const screen = await backend.connect();
  const touch = vi.spyOn(backend.store, 'touchConnection');
  await screen.sendRaw(body);
  expect(screen.last('refused')?.reason).toBe('bad-message');
  expect(touch).not.toHaveBeenCalled();
  touch.mockRestore();
});

describe('joining', () => {
  test('every screen sees the lobby fill up', async () => {
    const { tv, phones } = await backend.openRoom(['Jo', 'Dan', 'Priya']);
    for (const screen of [tv, ...phones]) {
      expect(names(screen.view())).toEqual(['Jo', 'Dan', 'Priya']);
    }
    expect(tv.view().you).toEqual({ role: 'host' });
  });

  test('eight phones joining at the same moment all get in, and a ninth does not', async () => {
    const { tv, code } = await backend.openRoom();
    const phones = await Promise.all(Array.from({ length: 9 }, () => backend.connect()));
    await Promise.all(phones.map((phone, i) => phone.send({ type: 'join', code, name: `P${i}` })));

    const seated = phones.filter((phone) => phone.last('seated'));
    const refused = phones.filter((phone) => phone.last('refused'));
    expect([seated.length, refused.length]).toEqual([8, 1]);
    expect(refused[0]?.last('refused')?.reason).toBe('room-full');
    expect(tv.view().players).toHaveLength(8);
    expect(new Set(tv.view().players.map((player) => player.monster)).size).toBe(8);
  });

  test('only one of two phones can take a name at the same moment', async () => {
    const { tv, code } = await backend.openRoom();
    const phones = [await backend.connect(), await backend.connect()];
    await Promise.all(phones.map((phone) => phone.send({ type: 'join', code, name: 'Jo' })));
    expect(phones.filter((phone) => phone.last('refused')?.reason === 'name-taken')).toHaveLength(
      1,
    );
    expect(names(tv.view())).toEqual(['Jo']);
  });

  test('a double tap does not seat the same phone twice', async () => {
    const { tv, code } = await backend.openRoom();
    const phone = await backend.connect();
    const join = { type: 'join', code, name: 'Jo' } as const;
    await Promise.all([phone.send(join), phone.send(join)]);
    expect(names(tv.view())).toEqual(['Jo']);
  });

  test.each(['BBBB', 'nonsense', ''])('the code %j gets a clear message', async (code) => {
    const phone = await backend.connect();
    await phone.send({ type: 'join', code, name: 'Jo' });
    expect(phone.last('refused')).toMatchObject({
      reason: 'no-room',
      message: expect.stringContaining('no show with that code'),
    });
  });

  test('a code typed in lower case works', async () => {
    const { tv, code } = await backend.openRoom();
    const phone = await backend.connect();
    await phone.send({ type: 'join', code: code.toLowerCase(), name: 'Jo' });
    expect(names(tv.view())).toEqual(['Jo']);
  });

  test('rooms expire by themselves', async () => {
    const { code } = await backend.openRoom();
    const before = backend.clock.now;
    backend.clock.now += 7 * 60 * 60 * 1000;
    const phone = await backend.connect();
    await phone.send({ type: 'join', code, name: 'Jo' });
    backend.clock.now = before;
    expect(phone.last('refused')?.reason).toBe('no-room');
  });
});

describe('asking again because the answer got lost', () => {
  const token = 'the-same-token-both-times';

  test('a phone gets the seat it already has, even once the show is on', async () => {
    const { tv, code } = await backend.openRoom(['Dan', 'Priya']);
    const jo = await backend.connect();
    await jo.send({ type: 'join', code, name: 'Jo', token });
    await jo.disconnect();
    await tv.send({ type: 'start' });

    const again = await backend.connect();
    await again.send({ type: 'join', code, name: 'Jo', token });
    expect(again.last('refused')).toBeUndefined();
    expect(names(tv.view())).toEqual(['Dan', 'Priya', 'Jo']);
    expect(tv.view().players[2]?.connected).toBe(true);
  });

  test('a request that arrives late does not take the seat back to a closed connection', async () => {
    const { tv, code } = await backend.openRoom();
    const beforeRefresh = await backend.connect();
    const jo = await backend.connect();
    const join = { type: 'join', code, name: 'Jo', token } as const;
    await jo.send(join);
    beforeRefresh.vanish();
    await beforeRefresh.send(join);
    await beforeRefresh.send({ type: 'rejoin', code, token });

    expect(tv.view().players).toMatchObject([{ name: 'Jo', connected: true }]);
    expect(jo.last('replaced')).toBeUndefined();
    await tv.disconnect();
    expect(jo.view().hostConnected).toBe(false);
  });

  test('an older connection hears that a newer one has the seat, and gets it once that has gone', async () => {
    const { phones, code } = await backend.openRoom(['Jo']);
    const token = phones[0]?.seat().token ?? '';
    await phones[0]?.disconnect();
    const older = await backend.connect();
    const newer = await backend.connect();
    await newer.send({ type: 'rejoin', code, token });
    await older.send({ type: 'rejoin', code, token });
    expect(older.last('replaced')).toBeDefined();
    expect(older.last('seated')).toBeUndefined();

    await newer.disconnect();
    await older.send({ type: 'rejoin', code, token });
    expect(older.seat().token).toBe(token);
  });

  test('a copied join that takes a seat tells the screen that had it', async () => {
    const { code } = await backend.openRoom();
    const first = await backend.connect();
    const copy = await backend.connect();
    await first.send({ type: 'join', code, name: 'Jo', token });
    await copy.send({ type: 'join', code, name: 'Jo', token });
    expect(copy.seat().token).toBe(token);
    expect(first.last('replaced')).toBeDefined();
  });

  test('a screen that takes another seat in its room gives up the first', async () => {
    const { tv, phones, code } = await backend.openRoom(['Jo', 'Dan']);
    const [jo, dan] = phones;
    await dan?.send({ type: 'rejoin', code, token: jo?.seat().token ?? '' });
    expect(tv.view().players).toMatchObject([{ connected: true }, { connected: false }]);
    expect(jo?.last('replaced')).toBeDefined();
  });

  test('a connection that has a seat cannot take one in another room', async () => {
    const one = await backend.openRoom(['Jo']);
    const two = await backend.openRoom();
    const [jo] = one.phones;
    await jo?.send({ type: 'join', code: two.code, name: 'Jo', token });
    expect(jo?.last('refused')).toMatchObject({ reason: 'bad-message' });
    expect(jo?.view().code).toBe(one.code);
    expect(one.tv.view().players).toMatchObject([{ connected: true }]);
    expect(two.tv.view().players).toEqual([]);
    expect(jo?.inbox.filter(({ type }) => type === 'refused')).toHaveLength(1);
  });

  test('two joins at once from one connection leave it in one room', async () => {
    const rooms = [await backend.openRoom(), await backend.openRoom()];
    const phone = await backend.connect();
    await Promise.all(
      rooms.map(({ code }, i) =>
        phone.send({ type: 'join', code, name: 'Jo', token: `${i}${token}` }),
      ),
    );
    const { code } = phone.seat();
    expect(phone.inbox.filter(({ type }) => type === 'seated')).toHaveLength(1);
    for (const message of phone.inbox) {
      if (message.type === 'view') expect(message.view.code).toBe(code);
    }
    for (const room of rooms) {
      expect(room.tv.view().players).toHaveLength(room.code === code ? 1 : 0);
    }
  });

  test('a screen that never heard it was replaced finds out with its next ping', async () => {
    const { phones, code } = await backend.openRoom(['Jo']);
    const [jo] = phones;
    const seat = jo?.seat().token ?? '';
    const copy = await backend.connect();
    await copy.send({ type: 'rejoin', code, token: jo?.seat().token ?? '' });
    if (jo) jo.inbox.length = 0;
    await jo?.send({ type: 'ping', id: '1', seat });
    expect(jo?.last('replaced')).toBeDefined();
    expect(copy.last('replaced')).toBeUndefined();

    // One that is still joining has nothing to lose.
    if (jo) jo.inbox.length = 0;
    await jo?.send({ type: 'ping', id: '2', seat: null });
    expect(jo?.last('replaced')).toBeUndefined();
  });

  test('a TV gets the room it already has, with everyone still in it', async () => {
    const tv = await backend.connect();
    const create = { type: 'create', timers: {}, token } as const;
    await Promise.all([tv.send(create), tv.send(create)]);
    const { code } = tv.seat();
    expect(new Set(tv.inbox.flatMap((m) => (m.type === 'seated' ? m.code : [])))).toHaveLength(1);
    const jo = await backend.connect();
    await jo.send({ type: 'join', code, name: 'Jo' });
    await tv.disconnect();

    const again = await backend.connect();
    await again.send(create);
    expect(again.seat().code).toBe(code);
    expect(names(again.view())).toEqual(['Jo']);
  });

  test('a TV whose code is in use by another show is asked to try again', async () => {
    const { tv, code } = await backend.openRoom(['Jo']);
    const stored = await backend.store.loadRoom(code, backend.clock.now);
    if (!stored) throw new Error('No room');
    // Another TV's room, under the code that this token leads to.
    const token = 'a-token-that-leads-to-a-taken-code';
    const taken = createRoomCode(numbersFrom(token));
    await backend.store.saveRoom(
      { room: { ...stored.room, code: taken }, version: 1 },
      0,
      backend.clock.now,
    );
    const other = await backend.connect();
    await other.send({ type: 'create', timers: {}, token });
    expect(other.last('refused')?.reason).toBe('code-taken');
    expect(other.last('seated')).toBeUndefined();
    expect(names(tv.view())).toEqual(['Jo']);
  });

  test('another TV gets another room', async () => {
    const [a, b] = [await backend.openRoom(), await backend.openRoom()];
    expect(a.code).not.toBe(b.code);
  });
});

describe('starting', () => {
  test('the TV can start with three players', async () => {
    const { tv, phones } = await backend.openRoom(['Jo', 'Dan', 'Priya']);
    await tv.send({ type: 'start' });
    expect(phones[0]?.view().phase.name).toBe('answering');
  });

  test('a phone cannot start the show', async () => {
    const { tv, phones } = await backend.openRoom(['Jo', 'Dan', 'Priya']);
    await phones[0]?.send({ type: 'start' });
    expect(phones[0]?.last('refused')?.reason).toBe('not-host');
    expect(tv.view().phase.name).toBe('lobby');
  });

  test('a screen that never joined cannot start anything', async () => {
    const stranger = await backend.connect();
    await stranger.send({ type: 'start' });
    expect(stranger.last('refused')?.reason).toBe('lost-seat');
  });
});

describe('coming back', () => {
  test('a dropped phone shows as disconnected, then takes the same seat', async () => {
    const { tv, phones, code } = await backend.openRoom(['Jo', 'Dan', 'Priya']);
    const [jo] = phones;
    if (!jo) throw new Error('No Jo');
    await tv.send({ type: 'start' });
    await jo.disconnect();
    expect(tv.view().players[0]).toMatchObject({ name: 'Jo', connected: false });

    const again = await backend.connect();
    await again.send({ type: 'rejoin', code, token: jo.seat().token });
    expect(tv.view().players[0]).toMatchObject({ name: 'Jo', connected: true });
    expect(tv.view().players).toHaveLength(3);
    expect(again.view()).toMatchObject({ you: jo.view().you, phase: { name: 'answering' } });
  });

  test('a phone that drops out while it is joining does not look connected for ever', async () => {
    const { tv, code } = await backend.openRoom(['Jo']);
    const early = await backend.connect();
    await early.disconnect();
    await early.send({ type: 'join', code, name: 'Early' });

    const dan = await backend.connect();
    const { saveRoom } = backend.store;
    const save = vi.spyOn(backend.store, 'saveRoom').mockImplementationOnce(async (...saving) => {
      // The disconnect is handled just before the seat is saved.
      await dan.disconnect();
      return saveRoom(...saving);
    });
    await dan.send({ type: 'join', code, name: 'Dan' });
    save.mockRestore();
    expect(tv.view().players).toMatchObject([
      { name: 'Jo', connected: true },
      { name: 'Dan', connected: false },
    ]);
  });

  test('a seat in a room that has expired is lost, not a room that was never there', async () => {
    const { phones, code } = await backend.openRoom(['Jo']);
    const token = phones[0]?.seat().token ?? '';
    const again = await backend.connect();
    const before = backend.clock.now;
    backend.clock.now += 7 * 60 * 60 * 1000;
    await again.send({ type: 'rejoin', code, token });
    await phones[0]?.send({ type: 'start' });
    backend.clock.now = before;
    expect(again.last('refused')?.reason).toBe('lost-seat');
    expect(phones[0]?.last('refused')?.reason).toBe('lost-seat');
  });

  test('the next ping finds out about a phone whose disconnect was never reported', async () => {
    const { tv, phones } = await backend.openRoom(['Jo', 'Dan']);
    phones[0]?.vanish();
    expect(tv.view().players[0]?.connected).toBe(true);
    await phones[1]?.send({ type: 'ping', id: '1', seat: null });
    expect(tv.view().players).toMatchObject([{ connected: false }, { connected: true }]);
  });

  test('the TV can come back too', async () => {
    const { tv, phones, code } = await backend.openRoom(['Jo']);
    await tv.disconnect();
    expect(phones[0]?.view().hostConnected).toBe(false);
    const again = await backend.connect();
    await again.send({ type: 'rejoin', code, token: tv.seat().token });
    expect(again.view().you).toEqual({ role: 'host' });
    expect(phones[0]?.view().hostConnected).toBe(true);
  });

  test('the old tab is told, and closing it late does not drop the new one', async () => {
    const { tv, phones, code } = await backend.openRoom(['Jo']);
    const [old] = phones;
    if (!old) throw new Error('No Jo');
    const fresh = await backend.connect();
    await fresh.send({ type: 'rejoin', code, token: old.seat().token });
    expect(old.last('replaced')).toBeDefined();
    await old.disconnect();
    expect(tv.view().players[0]?.connected).toBe(true);
  });

  test('a made-up token is refused', async () => {
    const { code } = await backend.openRoom(['Jo']);
    const stranger = await backend.connect();
    await stranger.send({ type: 'rejoin', code, token: 'guess' });
    expect(stranger.last('refused')?.reason).toBe('lost-seat');
    expect(stranger.last('view')).toBeUndefined();
  });
});

test('no screen is ever sent another seat’s token', async () => {
  const { tv, phones } = await backend.openRoom(['Jo', 'Dan', 'Priya']);
  const screens = [tv, ...phones];
  for (const screen of screens) {
    const others = screens.filter((other) => other !== screen).map((other) => other.seat().token);
    for (const token of others) expect(JSON.stringify(screen.inbox)).not.toContain(token);
  }
});

describe('playing', () => {
  /** Every phone answers everything it was asked, all at the same moment. */
  const answerAtOnce = (phones: TestScreen[]) =>
    Promise.all(
      phones.flatMap((phone) => {
        const { phase, step } = phone.view();
        if (phase.name !== 'answering') throw new Error(`In ${phase.name}`);
        return phase.yours.map(({ index, prompt }) =>
          phone.send({ type: 'answer', step, prompt: index, text: `Re: ${prompt}`.slice(0, 45) }),
        );
      }),
    );

  async function started(names: string[]) {
    const room = await backend.openRoom(names);
    await room.tv.send({ type: 'start' });
    return room;
  }

  test('sixteen answers sent at the same moment are all kept', async () => {
    const { tv, phones } = await started(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
    await answerAtOnce(phones);
    const { phase } = tv.view();
    expect(phase).toMatchObject({ name: 'voting', number: 1, of: 8 });
    if (phase.name === 'voting') expect(phase.answers.every(Boolean)).toBe(true);
  });

  test('an answer that arrives in time counts, even if saving it runs past the deadline', async () => {
    const { phones } = await started(['A', 'B', 'C']);
    const [phone] = phones;
    if (!phone) throw new Error('No phone');
    const { phase, step } = phone.view();
    if (phase.name !== 'answering') throw new Error('Not answering');
    const before = backend.clock.now;
    // Somebody else saves first, and the clock runs out before the second try.
    const save = vi.spyOn(backend.store, 'saveRoom').mockImplementationOnce(async () => {
      backend.clock.now += 10 * 60_000;
      return false;
    });
    const prompt = phase.yours[0]?.index ?? -1;
    await phone.send({ type: 'answer', step, prompt, text: 'Just in time' });
    backend.clock.now = before;
    expect(save).toHaveBeenCalledTimes(2);
    save.mockRestore();
    expect(phone.last('refused')).toBeUndefined();
    expect(phone.view().phase).toMatchObject({ yours: [{ answered: true }, { answered: false }] });
  });

  test('a report that time is up cannot overtake an answer that is being saved', async () => {
    const { tv, phones } = await started(['A', 'B', 'C']);
    const [phone] = phones;
    if (!phone) throw new Error('No phone');
    const { phase, step } = phone.view();
    if (phase.name !== 'answering') throw new Error('Not answering');
    const before = backend.clock.now;
    const { saveRoom } = backend.store;
    const save = vi.spyOn(backend.store, 'saveRoom').mockImplementationOnce(async (...saving) => {
      // The TV reports the deadline as late as it can without moving the show on.
      backend.clock.now += phase.movesOnInMs - 1;
      await tv.send({ type: 'time-up', step });
      return saveRoom(...saving);
    });
    const prompt = phase.yours[0]?.index ?? -1;
    await phone.send({ type: 'answer', step, prompt, text: 'Just in time' });
    save.mockRestore();
    expect(phone.last('refused')).toBeUndefined();
    expect(phone.view().phase).toMatchObject({ yours: [{ answered: true }, { answered: false }] });
    backend.clock.now += 1;
    await tv.send({ type: 'time-up', step });
    backend.clock.now = before;
    expect(tv.view().step).toBe(step + 1);
  });

  test('when every screen reports that time is up, the show moves on once', async () => {
    const { tv, phones } = await started(['A', 'B', 'C', 'D']);
    await answerAtOnce(phones);
    const { step } = tv.view();
    const before = backend.clock.now;
    backend.clock.now += 22_000;
    await Promise.all([tv, ...phones].map((screen) => screen.send({ type: 'time-up', step })));
    backend.clock.now = before;
    expect(tv.view()).toMatchObject({ step: step + 1, phase: { name: 'reveal', number: 1 } });
  });

  test('a report that comes too early only refreshes the screen that sent it', async () => {
    const { tv, phones } = await started(['A', 'B', 'C']);
    const [phone] = phones;
    const { step } = tv.view();
    const [tvMessages, phoneMessages] = [tv.inbox.length, phone?.inbox.length ?? 0];
    await phone?.send({ type: 'time-up', step });
    expect(tv.inbox).toHaveLength(tvMessages);
    expect(phone?.inbox).toHaveLength(phoneMessages + 1);
    expect(tv.view().step).toBe(step);
  });

  test('coming back mid-round shows what was already answered', async () => {
    const { phones, code } = await started(['A', 'B', 'C']);
    const [phone] = phones;
    if (!phone) throw new Error('No phone');
    const { phase, step } = phone.view();
    if (phase.name !== 'answering') throw new Error('Not answering');
    const prompt = phase.yours[0]?.index ?? -1;
    await phone.send({ type: 'answer', step, prompt, text: 'Done one' });
    await phone.disconnect();
    const again = await backend.connect();
    await again.send({ type: 'rejoin', code, token: phone.seat().token });
    const { phase: resumed } = again.view();
    if (resumed.name !== 'answering') throw new Error('Not answering');
    expect(resumed.yours.map(({ answered }) => answered)).toEqual([true, false]);
  });

  test('nobody but the seated host can make the backend load the prompts', async () => {
    const { phones } = await backend.openRoom(['A', 'B', 'C']);
    const stranger = await backend.connect();
    const load = vi.spyOn(backend.store, 'loadPrompts');
    await stranger.send({ type: 'start' });
    await phones[0]?.send({ type: 'start' });
    expect(stranger.last('refused')?.reason).toBe('lost-seat');
    expect(phones[0]?.last('refused')?.reason).toBe('not-host');
    expect(load).not.toHaveBeenCalled();
    load.mockRestore();
  });

  test('the TV cannot answer or vote', async () => {
    const { tv } = await started(['A', 'B', 'C']);
    const { step } = tv.view();
    await tv.send({ type: 'answer', step, prompt: 0, text: 'Cheeky' });
    expect(tv.last('refused')?.reason).toBe('bad-message');
  });
});

describe('prompts', () => {
  test('a new database is filled once, and never overwritten', async () => {
    const first = await backend.store.loadPrompts();
    expect(first.normal.length).toBeGreaterThan(100);
    const edited = { normal: ['Only this'], final: ['And this'] };
    await backend.overwritePrompts(edited);
    expect(await backend.store.loadPrompts()).toEqual(edited);
    await backend.overwritePrompts(first);
  });
});

describe('host controls', () => {
  const REMOVED = { reason: 'lost-seat', message: 'The host has taken you out of this show.' };

  test('the host can skip, remove a player and end the show', async () => {
    const { tv, phones } = await backend.openRoom(['Jo', 'Dan', 'Priya', 'Theo']);
    await tv.send({ type: 'start' });
    const [jo] = tv.view().players;
    await tv.send({ type: 'remove', player: jo?.id ?? '' });
    expect(tv.view().players.map(({ gone }) => gone)).toEqual([true, false, false, false]);
    expect(phones[0]?.last('refused')).toMatchObject(REMOVED);

    const viewsBefore = phones[0]?.inbox.filter(({ type }) => type === 'view').length;
    await tv.send({ type: 'skip', step: tv.view().step });
    expect(tv.view().phase.name).toBe('scoreboard');
    await tv.send({ type: 'end-game' });
    expect(phones[1]?.view().phase.name).toBe('suspense');
    await phones[1]?.send({ type: 'shown', step: tv.view().step });
    expect(phones[1]?.last('refused')?.reason).toBe('not-host');
    await tv.send({ type: 'shown', step: tv.view().step });
    expect(phones[1]?.view().phase.name).toBe('winner');
    expect(phones[0]?.inbox.filter(({ type }) => type === 'view')).toHaveLength(viewsBefore ?? 0);
  });

  test('a removed phone cannot come back with its old seat', async () => {
    const { tv, phones, code } = await backend.openRoom(['Jo', 'Dan', 'Priya', 'Theo']);
    await tv.send({ type: 'start' });
    await tv.send({ type: 'remove', player: tv.view().players[0]?.id ?? '' });
    const again = await backend.connect();
    await again.send({ type: 'rejoin', code, token: phones[0]?.seat().token ?? '' });
    expect(again.last('refused')?.reason).toBe('lost-seat');
  });

  test.each(['lobby', 'show'])(
    'a phone that never heard it was removed from the %s finds out',
    async (where) => {
      const { tv, phones } = await backend.openRoom(['Jo', 'Dan', 'Priya', 'Theo']);
      if (where === 'show') await tv.send({ type: 'start' });
      const [jo] = phones;
      const seat = jo?.seat().token ?? '';
      await tv.send({ type: 'remove', player: tv.view().players[0]?.id ?? '' });
      if (jo) jo.inbox.length = 0;
      await jo?.send({ type: 'ping', id: '1', seat });
      expect(jo?.last('refused')).toMatchObject(REMOVED);
      expect(jo?.last('replaced')).toBeUndefined();
    },
  );

  test('removing someone too late, once there is a winner, does nothing', async () => {
    const { tv, phones } = await backend.openRoom(['Jo', 'Dan', 'Priya', 'Theo']);
    await tv.send({ type: 'start' });
    await tv.send({ type: 'end-game' });
    await tv.send({ type: 'remove', player: tv.view().players[0]?.id ?? '' });
    expect(phones[0]?.last('refused')).toBeUndefined();
    expect(tv.view().players[0]?.connected).toBe(true);
  });

  test('players cannot use them', async () => {
    const { tv, phones } = await backend.openRoom(['Jo', 'Dan', 'Priya', 'Theo']);
    await tv.send({ type: 'start' });
    const { step, players } = tv.view();
    const [jo] = phones;
    if (!jo) throw new Error('No Jo');
    for (const message of [
      { type: 'skip', step },
      { type: 'end-game' },
      { type: 'remove', player: players[1]?.id ?? '' },
    ] as const) {
      await jo.send(message);
      expect(jo.inbox.at(-1)).toMatchObject({ type: 'refused', reason: 'not-host' });
    }
    expect(tv.view()).toMatchObject({ step, players });
  });
});
