import { type EffectName, effects } from './effects';
import { loadSettings, type SoundSettings, saveSettings } from './settings';
import { barSeconds, playBar, type TuneName, tunes } from './tunes';

export type SoundState = SoundSettings & {
  /** Browsers stay silent until somebody clicks. */
  ready: boolean;
};

const MUSIC_VOLUME = 0.35;
const FADE_SECONDS = 0.4;
/** How far ahead bars are handed to the browser, so that a busy page does not miss a beat. */
const LOOK_AHEAD_SECONDS = 0.5;

/** Loud enough for a party, with a limiter so that several sounds at once do not distort. */
export function connectOutput(audio: BaseAudioContext, from: AudioNode): void {
  const boost = audio.createGain();
  boost.gain.value = 3.5;
  const limiter = audio.createDynamicsCompressor();
  limiter.threshold.value = -12;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  const trim = audio.createGain();
  trim.gain.value = 0.8;
  from.connect(boost).connect(limiter).connect(trim).connect(audio.destination);
}

/** Sound for the TV. Any failure leaves the game silent, never stuck. */
class Sounds {
  private state: SoundState = { ...loadSettings(), ready: false };
  private readonly listeners = new Set<() => void>();
  private audio: AudioContext | null = null;
  private master: GainNode | null = null;
  private tune: TuneName | null = null;
  private stopTune: () => void = () => {};

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly getState = () => this.state;

  /** Must be called from a click or key press, or the browser will refuse. */
  unlock(): void {
    if (this.state.ready) return;
    this.safely(async () => {
      if (!this.audio) {
        this.audio = new AudioContext();
        this.master = this.audio.createGain();
        connectOutput(this.audio, this.master);
        this.applyVolume();
      }
      await this.audio.resume();
      if (this.audio.state !== 'running') return;
      this.update({ ready: true });
      const waiting = this.tune;
      this.tune = null;
      this.music(waiting);
    });
  }

  /** Returns a function that stops the effect early. */
  play(name: EffectName, seconds = 1): () => void {
    let stop = () => {};
    this.safely(() => {
      const { audio, master } = this;
      if (!audio || !master || !this.state.ready) return;
      const gain = audio.createGain();
      gain.connect(master);
      effects[name]({ audio, to: gain }, audio.currentTime + 0.01, seconds);
      stop = () => this.safely(() => gain.disconnect());
    });
    return () => stop();
  }

  music(name: TuneName | null): void {
    if (name === this.tune) return;
    this.tune = name;
    this.safely(() => {
      this.stopTune();
      this.stopTune = () => {};
      if (name && this.state.ready) this.stopTune = this.startTune(name);
    });
  }

  change(settings: Partial<SoundSettings>): void {
    this.update(settings);
    const { volume, muted } = this.state;
    saveSettings({ volume, muted });
    this.safely(() => this.applyVolume());
  }

  private startTune(name: TuneName): () => void {
    const { audio, master } = this;
    if (!audio || !master) return () => {};
    const tune = tunes[name];
    const gain = audio.createGain();
    gain.gain.value = MUSIC_VOLUME;
    gain.connect(master);
    let bar = 0;
    let next = audio.currentTime + 0.1;
    const fill = () => {
      // After a sleep, carry on from now rather than catching up on every missed bar.
      if (next < audio.currentTime) next = audio.currentTime + 0.1;
      while (next < audio.currentTime + LOOK_AHEAD_SECONDS) {
        playBar({ audio, to: gain }, tune, bar++, next);
        next += barSeconds(tune);
      }
    };
    fill();
    const timer = setInterval(() => this.safely(fill), 100);
    return () => {
      clearInterval(timer);
      gain.gain.setValueAtTime(MUSIC_VOLUME, audio.currentTime);
      gain.gain.linearRampToValueAtTime(0, audio.currentTime + FADE_SECONDS);
      setTimeout(() => gain.disconnect(), FADE_SECONDS * 1000 + 100);
    };
  }

  private applyVolume(): void {
    const { volume, muted } = this.state;
    // Squared, because that is closer to how loud it sounds.
    if (this.master) this.master.gain.value = muted ? 0 : volume ** 2;
  }

  private update(change: Partial<SoundState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }

  private safely(work: () => void | Promise<void>): void {
    const report = (error: unknown) => console.warn('No sound', error);
    try {
      Promise.resolve(work()).catch(report);
    } catch (error) {
      report(error);
    }
  }
}

export const sounds = new Sounds();
