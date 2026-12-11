import { describe, it, expect, beforeEach } from 'vitest';

// Just enough of a canvas for the glow and sparkle textures the world makes.
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };

const { useSeed, getIslands, getSandbars, heightAt, WORLD_RADIUS } = await import('../src/world.js');
const { STYLE_LANDMARKS, STYLE_ARCHIPELAGO, ISLAND_TYPES, ISLAND_NAMES } = await import('../src/islands.js');
const { buildWorld } = await import('../src/generate.js');
const { TIDE_RANGE } = await import('../src/environment.js');
const { islandsToChart, restoreCharts, saveCharts, CHART_RANGE } = await import('../src/charts.js');

const QUALITY = { density: 0.2, propShadows: false };
const round = (v) => Math.round(v * 1000) / 1000;

describe('style 3 islands (links shared before the archipelago)', () => {
  // Recorded before style 4 existed. If this fails, old links now open a different world.
  it('are exactly the worlds they always were', () => {
    const w = buildWorld(4242, QUALITY, STYLE_LANDMARKS);
    expect(w.islands.map((i) => [i.name, round(i.x), round(i.z), i.r])).toEqual([
      ['Poly Isles', 0, 0, 60],
      ['Far Isle', 181.62, -6.668, 34],
    ]);
    expect(w.sites.map((s) => [s.kind, round(s.x), round(s.z)])).toEqual([
      ['hut', 29.195, 5.669],
      ['tower', -1.591, -17.197],
    ]);
    expect(w.trail.treasure.items.map((it) => [round(it.x), round(it.z)])).toEqual([
      [-34.737, -83.193],
      [20.58, -7.828],
      [192.325, -17.308],
      [2.64, -7.708],
    ]);
    expect(w.treasure.items[0].clue).toBe('Poly Isles: buried among the trees, about 10 m north of the summit.');
    expect(round(w.windAngle)).toBe(-0.286);
  });
});

describe('the archipelago (style 4)', () => {
  it('keeps the main island and Far Isle, and adds three named islands of the other types', () => {
    for (let seed = 1; seed <= 12; seed++) {
      useSeed(seed, STYLE_LANDMARKS);
      const before = getIslands().map((i) => [i.x, i.z]);
      useSeed(seed, STYLE_ARCHIPELAGO);
      const islands = getIslands();
      expect(islands.slice(0, 2).map((i) => [i.x, i.z])).toEqual(before);
      const added = islands.filter((i) => i.archipelago);
      expect(added).toHaveLength(3);
      const types = added.map((i) => i.shape.type);
      expect(new Set(types).size).toBe(3);
      expect(types).not.toContain(islands[0].shape.type);
      for (const isl of added) {
        expect(Object.keys(ISLAND_TYPES)).toContain(isl.shape.type);
        expect(ISLAND_NAMES[isl.shape.type]).toContain(isl.name);
      }
    }
  });

  it('spaces the islands out inside the sailing area, clear of the main island', () => {
    for (let seed = 1; seed <= 12; seed++) {
      useSeed(seed, STYLE_ARCHIPELAGO);
      const islands = getIslands();
      for (const isl of islands.slice(2)) {
        const reach = isl.reach ?? isl.r;
        expect(Math.hypot(isl.x, isl.z) - reach).toBeGreaterThan(100); // the jetty and lighthouse look to 95 m
        expect(Math.hypot(isl.x, isl.z) + reach).toBeLessThan(WORLD_RADIUS - 30);
        for (const other of islands) {
          if (other === isl) continue;
          // Terrain tiles never overlap (overlapping seabeds would flicker).
          expect(Math.max(Math.abs(other.x - isl.x), Math.abs(other.z - isl.z))).toBeGreaterThan(
            (other.size + isl.size) / 2 - 1e-9
          );
        }
      }
    }
  });

  it('adds three sea stacks and a sandbar off each island without a reef', () => {
    useSeed(7, STYLE_ARCHIPELAGO);
    const islands = getIslands();
    const stacks = islands.filter((i) => i.islet);
    expect(stacks).toHaveLength(3);
    for (const s of stacks) expect(heightAt(s.x, s.z)).toBeGreaterThan(3);
    expect(getSandbars().length).toBe(2 + islands.filter((i) => i.archipelago && !i.reef).length);
  });

  it('rings one island with a reef that stops the boat except at its channels, at any tide', () => {
    for (let seed = 1; seed <= 12; seed++) {
      useSeed(seed, STYLE_ARCHIPELAGO);
      const reefed = getIslands().filter((i) => i.reef);
      expect(reefed).toHaveLength(1);
      const isl = reefed[0];
      const { r, gaps } = isl.reef;
      const at = (a) => heightAt(isl.x + Math.cos(a) * r, isl.z + Math.sin(a) * r);
      // A boat is stopped where the ground is above sea level - 0.6 (rules.boatBlocked).
      for (const g of gaps) expect(at(g)).toBeLessThan(-TIDE_RANGE - 0.6);
      for (let k = 0; k < 72; k++) {
        const a = (k / 72) * Math.PI * 2;
        const toGap = Math.min(...gaps.map((g) => Math.abs(Math.atan2(Math.sin(a - g), Math.cos(a - g))) * r));
        if (toGap > 12) expect(at(a)).toBeGreaterThan(TIDE_RANGE - 0.6);
      }
      // One channel faces home.
      const home = Math.atan2(-isl.z, -isl.x);
      expect(gaps.some((g) => Math.abs(Math.atan2(Math.sin(g - home), Math.cos(g - home))) < 1e-9)).toBe(true);
    }
  });

  it('gives every island a harbour light, landmarks for its clues, and names them', () => {
    for (const seed of [1, 2, 3]) {
      const w = buildWorld(seed, QUALITY, STYLE_ARCHIPELAGO);
      const added = w.islands.filter((i) => i.archipelago);
      expect(w.harbour.lights).toHaveLength(added.length);
      for (const isl of added) {
        expect(w.landmarks.some((l) => l.name === isl.name && l.for.includes('sea'))).toBe(true);
        expect(w.landmarks.some((l) => l.island === isl.name && l.for.includes('land'))).toBe(true);
      }
      // No kind of landmark you can see from the sea appears twice.
      for (const kind of ['tower', 'shipwreck']) expect(w.sites.filter((s) => s.kind === kind).length).toBeLessThan(2);
      // Clues for chests on the new islands name the island.
      const clues = w.treasure.items.map((it) => it.clue);
      for (const isl of added) expect(clues.some((c) => c.startsWith(`${isl.name}:`))).toBe(true);
    }
  });

  it('is the same world every time for the same seed', () => {
    const sig = (w) =>
      JSON.stringify([w.islands.map((i) => [i.name, i.x, i.z]), w.sites, w.treasure.items.map((i) => i.clue)]);
    expect(sig(buildWorld(99, QUALITY, STYLE_ARCHIPELAGO))).toBe(sig(buildWorld(99, QUALITY, STYLE_ARCHIPELAGO)));
  });
});

describe('charting the archipelago', () => {
  const store = {};
  beforeEach(() => {
    for (const k of Object.keys(store)) delete store[k];
    globalThis.localStorage = {
      getItem: (k) => store[k] ?? null,
      setItem: (k, v) => (store[k] = String(v)),
    };
  });

  it('starts with only the main island on the map', () => {
    useSeed(5, STYLE_ARCHIPELAGO);
    const [main, ...rest] = getIslands();
    expect(main.charted).toBeUndefined();
    for (const isl of rest) expect(isl.charted).toBe(false);
  });

  it('charts an island when you come close, or spot it through the spyglass', () => {
    useSeed(5, STYLE_ARCHIPELAGO);
    const isl = getIslands().find((i) => i.archipelago);
    expect(islandsToChart(getIslands(), 0, 0)).toEqual([]);
    const near = isl.reach + CHART_RANGE - 5;
    expect(islandsToChart(getIslands(), isl.x + near, isl.z)).toContain(isl);
    expect(islandsToChart(getIslands(), 0, 0, isl.name)).toEqual([isl]);
  });

  it('remembers what was charted on the next visit', () => {
    useSeed(5, STYLE_ARCHIPELAGO);
    getIslands()[3].charted = true;
    saveCharts('5v4', getIslands());
    useSeed(5, STYLE_ARCHIPELAGO);
    expect(getIslands()[3].charted).toBe(false);
    restoreCharts('5v4', getIslands());
    expect(getIslands()[3].charted).toBe(true);
    expect(getIslands()[2].charted).toBe(false);
  });
});
