import { describe, it, expect } from 'vitest';
import { sailEfficiency, pointOfSail } from '../src/boat.js';

describe('sail curve', () => {
  it('stays between 0 and 1 at every angle', () => {
    for (let d = 0; d <= 180; d++) {
      expect(sailEfficiency(d)).toBeGreaterThanOrEqual(0);
      expect(sailEfficiency(d)).toBeLessThanOrEqual(1);
    }
  });

  it('barely moves straight into the wind', () => {
    expect(sailEfficiency(0)).toBeLessThan(0.15);
    expect(sailEfficiency(20)).toBeLessThan(0.15);
  });

  it('is fastest on a beam reach', () => {
    const best = Math.max(...Array.from({ length: 181 }, (_, d) => sailEfficiency(d)));
    expect(sailEfficiency(90)).toBeGreaterThan(0.95);
    expect(best).toBe(sailEfficiency(100));
  });

  it('gets faster as you bear away from the wind, up to the beam', () => {
    for (let d = 1; d <= 100; d++) expect(sailEfficiency(d)).toBeGreaterThanOrEqual(sailEfficiency(d - 1));
  });

  it('runs slower dead downwind than on a reach, but still well', () => {
    expect(sailEfficiency(180)).toBeLessThan(sailEfficiency(90));
    expect(sailEfficiency(180)).toBeGreaterThan(0.5);
  });

  it('has no jumps', () => {
    for (let d = 1; d <= 180; d++) expect(Math.abs(sailEfficiency(d) - sailEfficiency(d - 1))).toBeLessThan(0.05);
  });

  it('names the points of sail', () => {
    expect(pointOfSail(10)).toBe('In irons');
    expect(pointOfSail(45)).toBe('Close-hauled');
    expect(pointOfSail(90)).toBe('Beam reach');
    expect(pointOfSail(140)).toBe('Broad reach');
    expect(pointOfSail(175)).toBe('Running');
  });
});
