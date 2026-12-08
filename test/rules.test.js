import { describe, it, expect, afterEach } from 'vitest';
import { useSeed, getSandbars, heightAt } from '../src/world.js';
import { sea } from '../src/water.js';
import { createRules } from '../src/rules.js';
import { TIDE_RANGE } from '../src/environment.js';

// Just enough of a world for the rules: no jetty in the way, a lighthouse that's never involved.
const world = {
  jetty: { contains: () => false, deckY: 1.5 },
  lighthouse: { galleryY: 20, onGallery: () => false },
};
const rules = createRules(() => world);

// A seed with a sandbar.
function sandbar() {
  for (let seed = 1; seed < 50; seed++) {
    useSeed(seed);
    const bar = getSandbars()[0];
    if (bar) return bar;
  }
  throw new Error('no sandbar in the first 50 seeds');
}

afterEach(() => {
  sea.level = 0;
});

describe('rules and the tide', () => {
  it('uncovers the sandbar at low tide: you can stand on it and boats run aground', () => {
    const bar = sandbar();
    sea.level = -TIDE_RANGE;
    expect(rules.canStand(bar.x, bar.z)).toBe(true);
    expect(rules.isSwimming(bar.x, bar.z)).toBe(false);
    expect(rules.isLanding(bar.x, bar.z)).toBe(true);
    expect(rules.boatBlocked(bar.x, bar.z)).toBe(true);
  });

  it('covers the sandbar at high tide: you have to swim, and boats sail over it', () => {
    const bar = sandbar();
    sea.level = TIDE_RANGE;
    expect(rules.isSwimming(bar.x, bar.z)).toBe(true);
    expect(rules.boatBlocked(bar.x, bar.z)).toBe(false);
  });

  it('never lets a boat into the middle of the island, at any tide', () => {
    useSeed(42);
    for (const level of [-TIDE_RANGE, 0, TIDE_RANGE]) {
      sea.level = level;
      expect(rules.boatBlocked(0, 0)).toBe(true);
      expect(rules.canStand(0, 0)).toBe(true);
    }
  });

  it('stands you on a perch (the lighthouse or the tower top) until you climb down', () => {
    useSeed(42);
    const perch = { y: 30, surface: 'rock', contains: (x) => x > 1 && x < 2 };
    rules.perch = perch;
    expect(rules.onGallery).toBe(true);
    expect(rules.groundAt(1.5, 0)).toBe(30);
    expect(rules.canStand(1.5, 0)).toBe(true);
    expect(rules.canStand(3, 0)).toBe(false);
    expect(rules.surfaceAt(1.5, 0)).toBe('rock');
    expect(rules.isSwimming(1.5, 0)).toBe(false);
    rules.onGallery = false; // what leaving walk mode does
    expect(rules.perch).toBe(null);
    expect(rules.groundAt(0, 0)).toBe(heightAt(0, 0));
  });

  it('names the surface underfoot from the height', () => {
    useSeed(42);
    let sand = null;
    for (let r = 40; r < 80 && !sand; r += 0.5) if (heightAt(r, 0) > 0.2 && heightAt(r, 0) < 1.2) sand = r;
    if (sand) expect(rules.surfaceAt(sand, 0)).toBe('sand');
    expect(['grass', 'rock']).toContain(rules.surfaceAt(0, 0));
  });
});
