import { describe, it, expect } from 'vitest';
import { useSeed, heightAt, getIslands, getSandbars, shoreProximity, SEA_FLOOR } from '../src/world.js';

// Sample the terrain on a coarse grid covering both islands.
function snapshot(seed) {
  useSeed(seed);
  const heights = [];
  for (let x = -240; x <= 240; x += 12) {
    for (let z = -240; z <= 240; z += 12) heights.push(heightAt(x, z));
  }
  return { islands: structuredClone(getIslands()), sandbars: structuredClone(getSandbars()), heights };
}

describe('island generation', () => {
  it('gives the same island for the same seed', () => {
    const a = snapshot(1234);
    snapshot(98765); // something else in between must not leak into the next build
    const b = snapshot(1234);
    expect(b).toEqual(a);
  });

  it('gives a different island for a different seed', () => {
    expect(snapshot(1).heights).not.toEqual(snapshot(2).heights);
  });

  it('puts land on the main island and open sea far away', () => {
    for (const seed of [1, 42, 20261205]) {
      useSeed(seed);
      expect(heightAt(0, 0)).toBeGreaterThan(2);
      expect(heightAt(0, 260)).toBeCloseTo(SEA_FLOOR, 1);
    }
  });

  it('places the far isle a long sail away, with land of its own', () => {
    for (const seed of [1, 42, 777, 20261205]) {
      useSeed(seed);
      const far = getIslands()[1];
      expect(Math.hypot(far.x, far.z)).toBeGreaterThanOrEqual(175);
      expect(heightAt(far.x, far.z)).toBeGreaterThan(1);
    }
  });

  it('keeps sandbars below the sea, so the tide can cover them', () => {
    for (let seed = 1; seed <= 20; seed++) {
      useSeed(seed);
      for (const bar of getSandbars()) {
        const h = heightAt(bar.x, bar.z);
        expect(h).toBeLessThan(0);
        expect(h).toBeGreaterThan(-0.55); // uncovered at low tide (TIDE_RANGE)
      }
    }
  });
});

describe('shore proximity (for the sound of the surf)', () => {
  it('is loudest at the waterline and silent far out at sea or deep inland', () => {
    useSeed(42);
    let coast = null;
    for (let r = 30; r < 90 && coast === null; r += 0.25) if (heightAt(r, 0) < 0) coast = r;
    expect(shoreProximity(coast, 0, 0)).toBe(1);
    expect(shoreProximity(0, 260, 0)).toBe(0);
    expect(shoreProximity(0, 0, 0)).toBe(0);
  });
});
