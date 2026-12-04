import { describe, it, expect } from 'vitest';
import { useSeed, heightAt } from '../src/world.js';
import { findJettySite } from '../src/jetty.js';

describe('jetty', () => {
  for (const seed of [1, 7, 42, 777, 1234, 99999, 20261205]) {
    it(`starts on the beach and ends in deep water (seed ${seed})`, () => {
      useSeed(seed);
      const { angle, start, len } = findJettySite();
      const at = (r) => heightAt(Math.cos(angle) * r, Math.sin(angle) * r);
      expect(at(start)).toBeGreaterThan(0); // dry land at the foot
      expect(at(start + len)).toBeLessThan(-2); // deep enough for the boat at the end
      expect(len).toBeLessThanOrEqual(24);
    });
  }
});
