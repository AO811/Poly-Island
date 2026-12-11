// Charting the archipelago (style 4): every island but the main one starts as "uncharted" on
// the map, a dashed outline with a question mark. Sail close to one, or pick it out through
// the spyglass, and it's drawn on the map for good. Kept per island (seed and style), so a
// returning player's map stays filled in.

const KEY = 'poly-isles-charted';
const MAX_WORLDS = 40; // oldest forgotten first

// How close (m) to an island's edge you must come to chart it by eye.
export const CHART_RANGE = 45;

function readAll() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

// Mark the islands charted on an earlier visit. key: the world's progress key.
export function restoreCharts(key, islands) {
  const saved = readAll()[key];
  if (!Array.isArray(saved)) return;
  for (const i of saved) if (islands[i]?.charted === false) islands[i].charted = true;
}

export function saveCharts(key, islands) {
  const all = readAll();
  delete all[key]; // re-added last, as the most recent
  all[key] = islands.flatMap((isl, i) => (isl.charted === true ? [i] : []));
  const keys = Object.keys(all);
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX_WORLDS))) delete all[old];
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Private mode or full storage: the map just won't be remembered.
  }
}

// The uncharted islands to chart now: those within reach of (x, z), and the one in the
// spyglass (spied: a landmark name from the lens, or null).
export function islandsToChart(islands, x, z, spied = null) {
  return islands.filter((isl) => {
    if (isl.charted !== false) return false;
    if (Math.hypot(x - isl.x, z - isl.z) < (isl.reach ?? isl.r) + CHART_RANGE) return true;
    return spied !== null && (spied === isl.name || spied === `the ${isl.name}`);
  });
}
