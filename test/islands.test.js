import { describe, it, expect } from 'vitest';
import { useSeed, heightAt, getIslands, getSandbars, islandKind } from '../src/world.js';
import { STYLE_LEGACY, STYLE_LATEST, ISLAND_TYPES } from '../src/islands.js';
import { findJettySite } from '../src/jetty.js';
import { rand } from '../src/rng.js';

// A fingerprint of the terrain, the islands and where the random draws ended up.
function fingerprint(seed, style) {
  useSeed(seed, style);
  let sum = 0;
  for (let x = -240; x <= 240; x += 6) {
    for (let z = -240; z <= 240; z += 6) sum += heightAt(x, z) * ((x * 7 + z * 13) % 11);
  }
  return [sum.toFixed(6), getIslands().map((i) => [i.x, i.z, i.off]), getSandbars().length, rand()];
}

describe('legacy islands (links shared before island types)', () => {
  // Recorded from the generator before island types existed. If this fails, old links
  // now open a different island: put the old behaviour back for STYLE_LEGACY.
  it('are exactly the islands they always were', () => {
    expect(fingerprint(1, STYLE_LEGACY)).toEqual([
      '1975.809961',
      [
        [0, 0, 627.0739405881613],
        [185.52153003188587, 3.1892516885223046, 981.0509674716741],
      ],
      2,
      0.7671080259606242,
    ]);
    expect(fingerprint(4242, STYLE_LEGACY)).toEqual([
      '1427.569886',
      [
        [0, 0, 546.7061335220933],
        [-34.617752846084414, 190.50498808772926, 507.22246640361845],
      ],
      2,
      0.3371317512355745,
    ]);
    expect(fingerprint(20261205, STYLE_LEGACY)).toEqual([
      '1520.015738',
      [
        [0, 0, 422.6335780695081],
        [175.3525675331696, 57.81025612156095, 377.413829555735],
      ],
      2,
      0.12292519630864263,
    ]);
  });

  it('have no island type', () => {
    useSeed(42, STYLE_LEGACY);
    expect(islandKind()).toBeNull();
  });
});

describe('island types', () => {
  it('give the same island for the same seed, and not the legacy one', () => {
    const a = fingerprint(4242, STYLE_LATEST);
    fingerprint(777, STYLE_LATEST);
    expect(fingerprint(4242, STYLE_LATEST)).toEqual(a);
    expect(a[0]).not.toEqual(fingerprint(4242, STYLE_LEGACY)[0]);
  });

  it('come in every type, each with a beach for the jetty and land in the middle', () => {
    const seen = new Set();
    for (let seed = 1; seed <= 80; seed++) {
      useSeed(seed, STYLE_LATEST);
      const main = getIslands()[0];
      seen.add(main.shape.type);
      expect(islandKind()).toBe(ISLAND_TYPES[main.shape.type].label);
      expect(heightAt(0, 0)).toBeGreaterThan(1.2);

      // The jetty starts on dry land and reaches water deep enough to moor in.
      const j = findJettySite();
      const at = (r) => heightAt(Math.cos(j.angle) * r, Math.sin(j.angle) * r);
      expect(at(j.start)).toBeGreaterThan(1.3);
      expect(at(j.start + j.len)).toBeLessThan(-2);

      // Never beyond the island's radius, which everything else plans around.
      for (let k = 0; k < 32; k++) {
        const a = (k / 32) * Math.PI * 2;
        expect(heightAt(Math.cos(a) * main.r, Math.sin(a) * main.r)).toBeLessThan(-3);
      }
    }
    expect([...seen].sort()).toEqual(Object.keys(ISLAND_TYPES).sort());
  });
});
