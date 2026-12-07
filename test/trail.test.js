import { describe, it, expect } from 'vitest';

// Just enough of a canvas for the glow and sparkle textures treasure makes.
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };

const { useSeed, getIslands, heightAt } = await import('../src/world.js');
const { rand } = await import('../src/rng.js');
const { STYLE_LEGACY, STYLE_LATEST, styleFromLink } = await import('../src/islands.js');
const { placeSites, footprint, SITE_KINDS } = await import('../src/landmarks.js');
const { planTrail, createTrail, TRAIL_STEPS } = await import('../src/trail.js');

const link = (q) => new URLSearchParams(q);

describe('island styles from links', () => {
  it('keeps old links on the island they always showed', () => {
    expect(styleFromLink(link('seed=42'))).toBe(STYLE_LEGACY);
    expect(styleFromLink(link('seed=42&v=2'))).toBe(2);
    expect(styleFromLink(link('seed=42&v=3'))).toBe(3);
    expect(styleFromLink(link(''))).toBe(STYLE_LATEST);
    expect(styleFromLink(link('seed=42&v=99'))).toBe(STYLE_LATEST);
  });
});

describe('landmarks', () => {
  it('puts two on most islands, on ground that suits them, well apart', () => {
    let two = 0;
    for (let seed = 1; seed <= 30; seed++) {
      useSeed(seed, STYLE_LATEST);
      const sites = placeSites(getIslands()[0], { rand, avoid: () => false });
      if (sites.length === 2) two++;
      for (const s of sites) expect(SITE_KINDS[s.kind].fits(heightAt(s.x, s.z), 0)).toBe(true);
      if (sites.length === 2) expect(Math.hypot(sites[0].x - sites[1].x, sites[0].z - sites[1].z)).toBeGreaterThan(30);
    }
    expect(two).toBeGreaterThan(25);
  });

  it('turns its footprint with it', () => {
    const [a] = footprint({ kind: 'shipwreck', x: 10, z: 0, rot: Math.PI / 2 }); // bow along +z, turned to +x
    expect(a.x).toBeCloseTo(10 - 2, 5);
    expect(a.z).toBeCloseTo(0, 5);
  });
});

describe("the captain's trail", () => {
  function plan(seed) {
    useSeed(seed, STYLE_LATEST);
    const [main, far] = getIslands();
    const sites = placeSites(main, { rand, avoid: () => false });
    return { steps: planTrail({ rand, isClear: () => true, taken: [], sites, main, far }), far, sites };
  }

  it('starts with a bottle at sea and ends with a chest by a landmark', () => {
    for (const seed of [1, 5, 10, 11, 4242]) {
      const { steps, far, sites } = plan(seed);
      expect(steps).toHaveLength(TRAIL_STEPS);
      expect(steps[0]).toMatchObject({ kind: 'sea', look: 'bottle' });
      expect(heightAt(steps[0].x, steps[0].z)).toBeLessThan(-2.5);
      expect(Math.hypot(steps[2].x - far.x, steps[2].z - far.z)).toBeLessThan(far.r);
      expect(steps[3].look).toBe('captain');
      if (sites[1]) expect(Math.hypot(steps[3].x - sites[1].x, steps[3].z - sites[1].z)).toBeLessThan(19);
    }
  });

  it('shows one step at a time, and remembers how far you got', () => {
    const { steps } = plan(11);
    const trail = createTrail(steps.map((s, i) => ({ ...s, clue: `clue ${i}` })));
    expect(trail.clue).toBe('clue 0');
    expect(trail.treasure.items.map((i) => i.locked)).toEqual([false, true, true, true]);

    // Sail up to the bottle.
    expect(trail.update(0.1, 0, null, { x: steps[0].x, z: steps[0].z })).toBe(1);
    expect(trail.clue).toBe('clue 1');
    expect(trail.treasure.items[1].locked).toBe(false);
    // Standing on the next piece does nothing until it's dug up.
    expect(trail.treasure.diggable(steps[2].x, steps[2].z)).toBeNull();
    const dig = trail.treasure.diggable(steps[1].x, steps[1].z);
    expect(dig.item.id).toBe(1);

    // A fresh trail restored to two steps done picks up at step 3.
    const again = createTrail(steps.map((s, i) => ({ ...s, clue: `clue ${i}` })));
    again.restore(2);
    expect(again.step).toBe(2);
    expect(again.clue).toBe('clue 2');
    expect(again.treasure.foundIds).toEqual([0, 1]);
    again.restore(TRAIL_STEPS);
    expect(again.done).toBe(true);
    expect(again.clue).toBeNull();
  });
});
