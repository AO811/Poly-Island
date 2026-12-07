// Progress kept in the browser: per-island treasure found, hunt times, the fish journal and
// the wildlife log.

const KEY = 'poly-isles-save';
const LEGACY_KEY = 'poly-island-save';
const MAX_ISLANDS = 60; // keep the save small: forget the least recently played beyond this

// Bump this when the shape of the save changes, and add a step to migrate().
export const SAVE_VERSION = 2;

// Bring a save from any older version up to SAVE_VERSION.
export function migrate(data) {
  const out = {
    islands: data.islands ?? {},
    modeIslands: data.modeIslands ?? {},
    journal: data.journal ?? {},
    wildlife: data.wildlife ?? {}, // added later without a version bump: older saves just have none
  };
  const from = data.version ?? 1;
  if (from < 2) {
    // v2: treasure became buried, with clues. Old saves keep what they found and their best
    // times; hunts in progress simply have no hints used yet.
    for (const islands of [out.islands, ...Object.values(out.modeIslands)]) {
      for (const progress of Object.values(islands)) progress.hinted ??= [];
    }
  }
  out.version = SAVE_VERSION;
  return out;
}

function read() {
  try {
    return migrate(JSON.parse(localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_KEY) ?? '{}'));
  } catch {
    return migrate({});
  }
}

function write(data) {
  const entries = Object.entries(data.islands);
  if (entries.length > MAX_ISLANDS) {
    entries.sort((a, b) => (b[1].played ?? 0) - (a[1].played ?? 0));
    data.islands = Object.fromEntries(entries.slice(0, MAX_ISLANDS));
  }
  for (const [mode, islands] of Object.entries(data.modeIslands)) {
    const modeEntries = Object.entries(islands);
    if (modeEntries.length > MAX_ISLANDS) {
      modeEntries.sort((a, b) => (b[1].played ?? 0) - (a[1].played ?? 0));
      data.modeIslands[mode] = Object.fromEntries(modeEntries.slice(0, MAX_ISLANDS));
    }
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Storage unavailable: progress just won't persist.
  }
}

// trail: how many steps of the captain's trail are done (style 3 islands).
const blank = () => ({ found: [], hinted: [], trail: 0, elapsed: 0, started: false, best: null, played: Date.now() });

// One island's progress, with anything malformed replaced by a fresh start's value.
function cleanProgress(p) {
  const out = blank();
  if (!p || typeof p !== 'object') return out;
  const ids = (v) => (Array.isArray(v) ? v.filter(Number.isInteger) : []);
  out.found = ids(p.found);
  out.hinted = ids(p.hinted);
  if (Number.isInteger(p.trail) && p.trail >= 0 && p.trail <= 10) out.trail = p.trail;
  if (Number.isFinite(p.elapsed) && p.elapsed >= 0) out.elapsed = p.elapsed;
  out.started = p.started === true;
  if (Number.isFinite(p.best) && p.best > 0) out.best = p.best;
  if (Number.isFinite(p.played)) out.played = p.played;
  return out;
}

export function loadIsland(seed, mode = 'treasure-hunt') {
  const data = read();
  return cleanProgress(mode === 'treasure-hunt' ? data.islands[seed] : data.modeIslands[mode]?.[seed]);
}

export function saveIsland(seed, progress, mode = 'treasure-hunt') {
  const data = read();
  if (mode === 'treasure-hunt') data.islands[seed] = { ...progress, played: Date.now() };
  else {
    data.modeIslands[mode] ??= {};
    data.modeIslands[mode][seed] = { ...progress, played: Date.now() };
  }
  write(data);
}

// Start this island's hunt over, keeping its best time.
export function resetIsland(seed, mode = 'treasure-hunt') {
  const data = read();
  if (mode === 'treasure-hunt') {
    const best = data.islands[seed]?.best ?? null;
    data.islands[seed] = { ...blank(), best };
  } else {
    data.modeIslands[mode] ??= {};
    const best = data.modeIslands[mode][seed]?.best ?? null;
    data.modeIslands[mode][seed] = { ...blank(), best };
  }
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

// Record seeing an animal (once per island visit is enough). Returns { first } so the game
// can celebrate a new entry in the wildlife log.
export function recordSighting(kind) {
  const data = read();
  const prev = data.wildlife[kind];
  data.wildlife[kind] = { count: (prev?.count ?? 0) + 1, first: prev?.first ?? Date.now() };
  write(data);
  return { first: !prev };
}

// { kind: { count, first } }: count is how many island visits it was seen on.
export function loadWildlife() {
  return read().wildlife;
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
