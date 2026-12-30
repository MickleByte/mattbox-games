/** Small instruments. Every sound in the game is made here from scratch, so there are no files. */
export type Out = { audio: BaseAudioContext; to: AudioNode };
type Tone = { wave?: OscillatorType; volume?: number; slideTo?: number; attack?: number };

const frequency = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export function tone(
  { audio, to }: Out,
  at: number,
  midi: number,
  seconds: number,
  { wave = 'triangle', volume = 0.3, slideTo, attack = 0.008 }: Tone = {},
): void {
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = wave;
  oscillator.frequency.setValueAtTime(frequency(midi), at);
  if (slideTo !== undefined) {
    oscillator.frequency.exponentialRampToValueAtTime(frequency(slideTo), at + seconds);
  }
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(seconds, attack * 2));
  oscillator.connect(gain).connect(to);
  oscillator.start(at);
  oscillator.stop(at + seconds + 0.05);
}

const noises = new WeakMap<BaseAudioContext, AudioBuffer>();

function noiseFor(audio: BaseAudioContext): AudioBuffer {
  const made = noises.get(audio);
  if (made) return made;
  const buffer = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  noises.set(audio, buffer);
  return buffer;
}

/** A burst of hiss. Low `pitch` thuds, high `pitch` rustles. */
export function hiss(
  { audio, to }: Out,
  at: number,
  seconds: number,
  pitch: number,
  volume = 0.3,
): void {
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  source.buffer = noiseFor(audio);
  source.loop = true;
  filter.type = 'bandpass';
  filter.frequency.value = pitch;
  gain.gain.setValueAtTime(volume, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  source.connect(filter).connect(gain).connect(to);
  source.start(at, Math.random() * 0.5);
  source.stop(at + seconds + 0.02);
}
