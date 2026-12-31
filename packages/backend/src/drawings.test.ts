import { type Drawing, makeStroke } from '@mattbox/game';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { startTestBackend, type TestBackend, type TestScreen } from '../local/testBackend';
import { SKETCH_PACK } from './sketchPack';

let backend: TestBackend;
beforeAll(async () => {
  backend = await startTestBackend();
});
afterAll(() => backend.stop());

/** One that can be told apart from the rest. */
const drawingOf = (x: number): Drawing => [
  makeStroke(0, 1, [
    [x, 0],
    [x, 1000],
  ]),
];

async function openSketch() {
  const room = await backend.openRoom(['Jo', 'Dan', 'Priya']);
  await room.tv.send({ type: 'choose-game', game: 'sketch' });
  await room.tv.send({ type: 'start' });
  return room;
}

const draw = (phone: TestScreen, drawing: Drawing, step = phone.view().step) =>
  phone.send({ type: 'draw', step, drawing });

/** The drawing that a phone has to describe. */
function given(phone: TestScreen): string {
  const { phase } = phone.view();
  if (phase.name !== 'captioning' || !phase.yours) throw new Error(`Nothing in ${phase.name}`);
  return phase.yours.sketch;
}

const hasSent = (phone: TestScreen) => {
  const { phase } = phone.view();
  return phase.name === 'sketching' && phase.yours?.sent;
};

test('drawings go to the next player, and nobody else', async () => {
  const { tv, phones } = await openSketch();
  await Promise.all(phones.map((phone, i) => draw(phone, drawingOf(i))));
  const ids = phones.map(given);
  expect(new Set(ids).size).toBe(3);

  for (const screen of [tv, ...phones]) {
    for (const id of ids) {
      await screen.send({ type: 'get-drawing', id });
      const isTheirs = screen !== tv && given(screen) === id;
      const drawing = isTheirs ? expect.any(Array) : null;
      expect(screen.last('drawing')).toEqual({ type: 'drawing', id, drawing });
    }
  }
  await Promise.all(phones.map((phone) => phone.send({ type: 'get-drawing', id: given(phone) })));
  const received = phones.map((phone) => phone.last('drawing')?.drawing);
  expect(received).toEqual(expect.arrayContaining([0, 1, 2].map(drawingOf)));
  // Nobody was sent the one they had made.
  for (const [i, drawing] of received.entries()) expect(drawing).not.toEqual(drawingOf(i));
});

test('IDs say nothing about who drew what', async () => {
  const { phones } = await openSketch();
  await Promise.all(phones.map((phone, i) => draw(phone, drawingOf(i))));
  for (const phone of phones) {
    for (const { id } of phone.view().players) expect(given(phone)).not.toContain(id);
  }
});

test('the same drawing sent twice counts once', async () => {
  const { phones } = await openSketch();
  const [jo] = phones as [TestScreen];
  const save = vi.spyOn(backend.store, 'saveDrawing');
  await draw(jo, drawingOf(1));
  await draw(jo, drawingOf(2));
  expect(save).toHaveBeenCalledTimes(1);
  save.mockRestore();
  expect(jo.last('refused')).toBeUndefined();
  expect(phones.map(hasSent)).toEqual([true, false, false]);
});

test('two at the same moment count once', async () => {
  const { phones } = await openSketch();
  const [jo] = phones as [TestScreen];
  await Promise.all([draw(jo, drawingOf(1)), draw(jo, drawingOf(2))]);
  expect(jo.last('refused')).toBeUndefined();
  expect(hasSent(jo)).toBe(true);
});

test('the room does not mention a drawing that could not be saved', async () => {
  const { phones } = await openSketch();
  const [jo] = phones as [TestScreen];
  const save = vi.spyOn(backend.store, 'saveDrawing').mockRejectedValueOnce(new Error('down'));
  await expect(draw(jo, drawingOf(1))).rejects.toThrow('down');
  save.mockRestore();
  expect(hasSent(jo)).toBe(false);
  await draw(jo, drawingOf(1));
  expect(hasSent(jo)).toBe(true);
});

test('nothing is kept from someone who may not draw', async () => {
  const { tv, phones } = await openSketch();
  const [jo] = phones as [TestScreen];
  const save = vi.spyOn(backend.store, 'saveDrawing');
  await tv.send({ type: 'draw', step: tv.view().step, drawing: drawingOf(1) });
  expect(tv.last('refused')?.reason).toBe('bad-message');
  await draw(jo, drawingOf(1), 0);
  expect(jo.last('refused')?.reason).toBe('too-late');
  const stranger = await backend.connect();
  await draw(stranger, drawingOf(1), 1);
  expect(stranger.last('refused')?.reason).toBe('lost-seat');
  await stranger.send({ type: 'get-drawing', id: 'any' });
  expect(stranger.last('drawing')).toBeUndefined();
  expect(save).not.toHaveBeenCalled();
  save.mockRestore();
});

test('one that arrives in time counts, however long it takes to save', async () => {
  const { phones } = await openSketch();
  const [jo] = phones as [TestScreen];
  const before = backend.clock.now;
  const { saveDrawing } = backend.store;
  const save = vi.spyOn(backend.store, 'saveDrawing').mockImplementationOnce(async (...args) => {
    await saveDrawing(...args);
    backend.clock.now += 76_000;
  });
  await draw(jo, drawingOf(1));
  save.mockRestore();
  backend.clock.now = before;
  expect(jo.last('refused')).toBeUndefined();
});

test('starting prompts come from the pack for this game, and do not repeat', async () => {
  const { tv, phones } = await openSketch();
  const given = () =>
    phones.map((phone) => {
      const { phase } = phone.view();
      return phase.name === 'sketching' ? (phase.yours?.line ?? '') : '';
    });
  const first = given();
  expect(SKETCH_PACK.normal).toEqual(expect.arrayContaining(first));
  await tv.send({ type: 'end-game' });
  await tv.send({ type: 'start' });
  expect(new Set([...first, ...given()]).size).toBe(6);
});

test('a start that crosses with a change of game does nothing', async () => {
  const { tv } = await backend.openRoom(['Jo', 'Dan', 'Priya']);
  const { loadPrompts } = backend.store;
  const load = vi.spyOn(backend.store, 'loadPrompts').mockImplementationOnce(async (game) => {
    await tv.send({ type: 'choose-game', game: 'sketch' });
    return loadPrompts(game);
  });
  await tv.send({ type: 'start' });
  load.mockRestore();
  expect(tv.view()).toMatchObject({ game: 'sketch', phase: { name: 'lobby' } });
});

test('only the TV chooses the game', async () => {
  const { phones } = await backend.openRoom(['Jo']);
  await phones[0]?.send({ type: 'choose-game', game: 'sketch' });
  expect(phones[0]?.last('refused')?.reason).toBe('not-host');
});

test('a show starts only if it is the one that the TV was showing', async () => {
  const { tv } = await backend.openRoom(['Jo', 'Dan', 'Priya']);
  await tv.send({ type: 'choose-game', game: 'sketch' });
  await tv.send({ type: 'start', game: 'bagheads' });
  expect(tv.view()).toMatchObject({ game: 'sketch', phase: { name: 'lobby' } });
  await tv.send({ type: 'start', game: 'sketch' });
  expect(tv.view().phase.name).toBe('sketching');
});
