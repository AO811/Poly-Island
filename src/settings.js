// Player settings, kept in localStorage, and the graphics quality presets.

const KEY = 'poly-isles-settings';
const LEGACY_KEY = 'poly-island-settings';

// People who ask their system for less motion start with head bob off.
const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export const DEFAULTS = {
  quality: 'auto', // 'auto' | 'low' | 'medium' | 'high'
  volume: 0.8, // 0..1
  sensitivity: 1, // mouse / touch look speed multiplier
  dayLength: 180, // seconds for a full day; 0 = time stands still
  headBob: !reducedMotion(),
  showFps: false,
};
const DAY_LENGTHS = [0, 90, 180, 360, 720];

// What each preset changes. None of it affects where things are placed on the island,
// so a shared link gives the same island on a phone and a desktop.
export const QUALITY = {
  low: {
    pixelRatio: 1,
    shadowMap: 1024,
    propShadows: false,
    density: 0.45,
    rain: 1200,
    water: 120,
    antialias: false,
  },
  medium: {
    pixelRatio: 1.5,
    shadowMap: 1024,
    propShadows: true,
    density: 0.7,
    rain: 2000,
    water: 160,
    antialias: true,
  },
  high: {
    pixelRatio: 2,
    shadowMap: 2048,
    propShadows: true,
    density: 1,
    rain: 3000,
    water: 200,
    antialias: true,
  },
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

// Keep only values the game understands, so an old or hand-edited save can't break it.
export function sanitizeSettings(raw) {
  const s = { ...DEFAULTS };
  if (!raw || typeof raw !== 'object') return s;
  const num = (v, min, max, fallback) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback);
  if (raw.quality === 'auto' || Object.hasOwn(QUALITY, raw.quality)) s.quality = raw.quality;
  s.volume = num(raw.volume, 0, 1, s.volume);
  s.sensitivity = num(raw.sensitivity, 0.3, 2.5, s.sensitivity);
  if (DAY_LENGTHS.includes(raw.dayLength)) s.dayLength = raw.dayLength;
  if (typeof raw.headBob === 'boolean') s.headBob = raw.headBob;
  if (typeof raw.showFps === 'boolean') s.showFps = raw.showFps;
  return s;
}

export function loadSettings() {
  try {
    return sanitizeSettings(JSON.parse(localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_KEY) ?? '{}'));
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
