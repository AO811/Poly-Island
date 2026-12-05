import { describe, expect, it } from 'vitest';
import {
  createDiscoveryTracker,
  createFishingGoal,
  getDailyRule,
  isTimedGameMode,
  normalizeGameMode,
} from '../src/game-modes.js';
import { createCurrentField } from '../src/currents.js';

describe('game modes', () => {
  it('uses the existing treasure hunt as the fallback mode', () => {
    expect(normalizeGameMode('storm-run')).toBe('storm-run');
    expect(normalizeGameMode('unknown')).toBe('treasure-hunt');
    expect(isTimedGameMode('storm-run')).toBe(true);
    expect(isTimedGameMode('explore')).toBe(false);
  });

  it('selects a stable daily rule for a seed', () => {
    expect(getDailyRule(20261205)).toEqual(getDailyRule(20261205));
    expect(new Set([0, 1, 2].map((seed) => getDailyRule(seed).id)).size).toBe(3);
  });

  it('completes the fishing goal exactly at its target', () => {
    const goal = createFishingGoal(2);
    expect(goal.catchFish()).toBe(false);
    expect(goal.caught).toBe(1);
    expect(goal.catchFish()).toBe(true);
    expect(goal.catchFish()).toBe(false);
    expect(goal.caught).toBe(2);
  });

  it('counts each discovery only once', () => {
    const tracker = createDiscoveryTracker();
    expect(tracker.discover('lighthouse')).toBe(true);
    expect(tracker.discover('lighthouse')).toBe(false);
    expect(tracker.found).toBe(1);
    expect(tracker.total).toBe(3);
  });
});

describe('ocean currents', () => {
  it('creates stable opposing route currents that fade outside their lanes', () => {
    const islands = [
      { x: 0, z: 0 },
      { x: 100, z: 0 },
    ];
    const a = createCurrentField(42, islands);
    const b = createCurrentField(42, islands);
    const first = a.zones[0];
    const second = a.zones[1];
    expect(a.zones).toEqual(b.zones);
    expect(a.sample(first.x, first.z, 0).x).toBeGreaterThan(0);
    expect(a.sample(second.x, second.z, 0).x).toBeLessThan(0);
    expect(a.sample(500, 500, 0)).toEqual({ x: 0, z: 0 });
    expect(a.sample(first.x, first.z, 0)).not.toEqual(a.sample(first.x, first.z, 100));
  });
});
