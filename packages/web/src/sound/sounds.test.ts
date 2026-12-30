import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const load = async () => {
  vi.resetModules();
  return (await import('./sounds')).sounds;
};

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

test('volume and mute are remembered', async () => {
  const sounds = await load();
  sounds.change({ volume: 0.25 });
  sounds.change({ muted: true });
  expect((await load()).getState()).toMatchObject({ volume: 0.25, muted: true });
});

test.each(['nonsense', '{"volume":9,"muted":"yes"}', 'null'])(
  'ignores a broken saved setting: %s',
  async (saved) => {
    localStorage.setItem('mattbox-sound', saved);
    expect((await load()).getState()).toMatchObject({ volume: 0.7, muted: false });
  },
);

test('the game carries on when the browser has no sound at all', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const sounds = await load();
  sounds.unlock();
  sounds.music('lobby');
  sounds.play('winner');
  sounds.music(null);
  await Promise.resolve();
  expect(sounds.getState().ready).toBe(false);
  expect(warn).toHaveBeenCalled();
});

const fakeNode = () => {
  const parts = { gain: {}, threshold: {}, ratio: {}, attack: {} };
  return { ...parts, connect: (next: unknown) => next };
};

test('is silent until the browser allows it', async () => {
  const createOscillator = vi.fn();
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'suspended';
      destination = {};
      createGain = () => fakeNode();
      createDynamicsCompressor = () => fakeNode();
      createOscillator = createOscillator;
      resume = async () => {};
    },
  );
  const sounds = await load();
  sounds.play('join');
  sounds.unlock();
  await Promise.resolve();
  sounds.play('join');
  expect(createOscillator).not.toHaveBeenCalled();
});
