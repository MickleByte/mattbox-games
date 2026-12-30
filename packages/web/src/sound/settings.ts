export type SoundSettings = { volume: number; muted: boolean };

const KEY = 'mattbox-sound';
const DEFAULTS: SoundSettings = { volume: 0.7, muted: false };

export function loadSettings(): SoundSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    const isVolume = typeof saved.volume === 'number' && saved.volume >= 0 && saved.volume <= 1;
    return {
      volume: isVolume ? saved.volume : DEFAULTS.volume,
      muted: typeof saved.muted === 'boolean' ? saved.muted : DEFAULTS.muted,
    };
  } catch {
    return DEFAULTS;
  }
}

export function saveSettings(settings: SoundSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Private browsing can refuse storage. The setting still lasts until a refresh.
  }
}
