import { describe, it, expect } from 'vitest';
import { formatResult } from '../src/results.js';

const base = {
  modeTitle: 'Treasure Hunt',
  gameMode: 'treasure-hunt',
  seed: 777,
  daily: false,
  date: '5 Dec',
  treasure: { found: 13, total: 13 },
  timed: true,
  elapsed: 252,
  hints: 0,
  discoveries: { found: 0, total: 3 },
  fish: { caught: 0, best: null },
  link: 'https://poly-isles.vercel.app/?seed=777&beat=252',
};

describe('result card text', () => {
  it('sums up a timed hunt, ending with the link', () => {
    expect(formatResult(base).split('\n')).toEqual([
      'Poly Isles · Treasure Hunt · Island #777',
      '💰 13/13 treasure in 4:12 (no hints)',
      'https://poly-isles.vercel.app/?seed=777&beat=252',
    ]);
  });

  it('counts hints, and names today’s island by date', () => {
    const text = formatResult({ ...base, daily: true, hints: 2 });
    expect(text).toContain("Today's island, 5 Dec");
    expect(text).toContain('(2 hints)');
    expect(formatResult({ ...base, hints: 1 })).toContain('(1 hint)');
  });

  it('adds the catch when there is one', () => {
    const text = formatResult({ ...base, fish: { caught: 3, best: { name: 'Red snapper', kg: 2.4 } } });
    expect(text).toMatch(/🎣 3 fish · biggest: red snapper, 2\.4 ?kg/);
  });

  it('describes explore and fishing runs in their own terms', () => {
    const explore = formatResult({ ...base, gameMode: 'explore', timed: false, discoveries: { found: 3, total: 3 } });
    expect(explore).toContain('🧭 3/3 landmarks');
    const trip = formatResult({ ...base, gameMode: 'fishing-trip', timed: false, fish: { caught: 5, best: null } });
    expect(trip).not.toContain('💰');
    expect(trip).toContain('🎣 5 fish');
  });
});
