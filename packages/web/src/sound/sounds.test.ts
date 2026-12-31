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

test('every effect and tune can be played, and mute silences them all', async () => {
  const gains: { gain: { value: number } }[] = [];
  const param = () => ({
    value: 1,
    setValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
  });
  const node = () => ({
    ...fakeNode(),
    gain: param(),
    frequency: param(),
    start: vi.fn(),
    stop: vi.fn(),
    disconnect: vi.fn(),
  });
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'running';
      currentTime = 0;
      sampleRate = 10;
      destination = {};
      createGain = () => {
        const made = node();
        gains.push(made);
        return made;
      };
      createDynamicsCompressor = node;
      createOscillator = node;
      createBiquadFilter = node;
      createBufferSource = node;
      createBuffer = () => ({ getChannelData: () => new Float32Array(10) });
      resume = async () => {};
    },
  );
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const sounds = await load();
  const { effects } = await import('./effects');
  const { tunes } = await import('./tunes');
  sounds.unlock();
  await vi.waitFor(() => expect(sounds.getState().ready).toBe(true));
  // Everything goes through the first one that is made.
  const [master] = gains;
  expect(master?.gain.value).toBeGreaterThan(0);

  for (const name of Object.keys(effects) as (keyof typeof effects)[]) {
    const before = gains.length;
    sounds.play(name, 2)();
    expect(gains.length).toBeGreaterThan(before + 1);
  }
  for (const name of Object.keys(tunes) as (keyof typeof tunes)[]) {
    const before = gains.length;
    sounds.music(name);
    expect(gains.length).toBeGreaterThan(before + 1);
  }
  sounds.music(null);
  expect(warn).not.toHaveBeenCalled();

  sounds.change({ muted: true });
  expect(master?.gain.value).toBe(0);
  warn.mockRestore();
});
