import { describe, it, expect } from 'vitest';
import { useSeed, heightAt } from '../src/world.js';
import { planTreasure } from '../src/treasure.js';

const plan = (seed) => {
  useSeed(seed);
  return planTreasure(() => true);
};

describe('treasure plan', () => {
  it('is the same for the same seed', () => {
    expect(plan(4321)).toEqual(plan(4321));
  });

  it('puts land chests above high water and sea crates in deep water', () => {
    for (const seed of [1, 42, 777, 20261205]) {
      const spots = plan(seed);
      expect(spots.filter((s) => s.kind === 'land').length).toBe(8);
      expect(spots.filter((s) => s.kind === 'sea').length).toBe(4);
      for (const s of spots) {
        const h = heightAt(s.x, s.z);
        if (s.kind === 'land') expect(h).toBeGreaterThanOrEqual(1);
        if (s.kind === 'sea') expect(h).toBeLessThan(-2);
        if (s.kind === 'sandbar') expect(h).toBeLessThan(0);
      }
    }
  });

  it('has stable ids in order', () => {
    plan(5).forEach((s, i) => expect(s.id).toBe(i));
  });
});
