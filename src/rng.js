// Seeded random numbers, so the same seed always rebuilds the same island.
// Everything that shapes an island must draw from rand(), never Math.random(),
// and in the same order every time.

let state = 1;

export function setSeed(seed) {
  state = (seed >>> 0) || 1;
}

// mulberry32: tiny, fast, good enough for scattering trees.
export function rand() {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const randomSeed = () => 1 + Math.floor(Math.random() * 999999);
