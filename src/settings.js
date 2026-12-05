// Player settings, kept in localStorage, and the graphics quality presets.

const KEY = 'poly-isles-settings';
const LEGACY_KEY = 'poly-island-settings';

export const DEFAULTS = {
  quality: 'auto', // 'auto' | 'low' | 'medium' | 'high'
  volume: 0.8, // 0..1
  sensitivity: 1, // mouse / touch look speed multiplier
  dayLength: 180, // seconds for a full day; 0 = time stands still
  headBob: true,
  showFps: false,
};

// What each preset changes. None of it affects where things are placed on the island,
// so a shared link gives the same island on a phone and a desktop.
export const QUALITY = {
  low: { pixelRatio: 1, shadowMap: 1024, propShadows: false, density: 0.45, rain: 1200, water: 120, antialias: false },
  medium: {
    pixelRatio: 1.5,
    shadowMap: 1024,
    propShadows: true,
    density: 0.7,
    rain: 2000,
    water: 160,
    antialias: true,
  },
  high: { pixelRatio: 2, shadowMap: 2048, propShadows: true, density: 1, rain: 3000, water: 200, antialias: true },
};
export const QUALITY_ORDER = ['low', 'medium', 'high'];

// A first guess from the device; 'auto' also steps down if the frame rate is poor.
export function detectQuality() {
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  const small = Math.min(window.screen.width, window.screen.height) < 500;
  const memory = navigator.deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency ?? 8;
  if ((coarse && small) || memory <= 2) return 'low';
  if (coarse || memory <= 4 || cores <= 4) return 'medium';
  return 'high';
}

export function loadSettings() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_KEY) ?? '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Private browsing or storage full: settings just won't persist.
  }
}
