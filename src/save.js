// Progress kept in the browser: per-island treasure found, hunt times, and the fish journal.

const KEY = 'poly-isles-save';
const LEGACY_KEY = 'poly-island-save';
const MAX_ISLANDS = 60; // keep the save small: forget the least recently played beyond this

function read() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_KEY) ?? '{}');
    return { islands: data.islands ?? {}, journal: data.journal ?? {} };
  } catch {
    return { islands: {}, journal: {} };
  }
}

function write(data) {
  const entries = Object.entries(data.islands);
  if (entries.length > MAX_ISLANDS) {
    entries.sort((a, b) => (b[1].played ?? 0) - (a[1].played ?? 0));
    data.islands = Object.fromEntries(entries.slice(0, MAX_ISLANDS));
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Storage unavailable: progress just won't persist.
  }
}

const blank = () => ({ found: [], elapsed: 0, started: false, best: null, played: Date.now() });

export function loadIsland(seed) {
  return { ...blank(), ...read().islands[seed] };
}

export function saveIsland(seed, progress) {
  const data = read();
  data.islands[seed] = { ...progress, played: Date.now() };
  write(data);
}

// Start this island's hunt over, keeping its best time.
export function resetIsland(seed) {
  const data = read();
  const best = data.islands[seed]?.best ?? null;
  data.islands[seed] = { ...blank(), best };
  write(data);
}

// Record a catch. Returns { first, record } so the game can celebrate.
export function recordCatch(name, kg) {
  const data = read();
  const prev = data.journal[name];
  const entry = { count: (prev?.count ?? 0) + 1, bestKg: Math.max(prev?.bestKg ?? 0, kg) };
  data.journal[name] = entry;
  write(data);
  return { first: !prev, record: !!prev && kg > prev.bestKg };
}

export function loadJournal() {
  return read().journal;
}

// The daily island: the same seed for everyone on a given UTC date, e.g. 20261205.
export function dailySeed(date = new Date()) {
  return date.getUTCFullYear() * 10000 + (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
}

export const isDailySeed = (seed) => seed === dailySeed();

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}
