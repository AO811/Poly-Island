import { describe, it, expect, beforeEach } from 'vitest';

// A tiny in-memory localStorage for Node.
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const { dailySeed, formatTime, loadIsland, saveIsland, recordCatch, loadJournal } = await import('../src/save.js');
const { createHunt } = await import('../src/hunt.js');

// Stand-in for the treasure object the game passes to the hunt.
function fakeTreasure(total) {
  return {
    total,
    foundIds: [],
    restore(ids) {
      this.foundIds = [...ids];
    },
  };
}

beforeEach(() => store.clear());

describe('save', () => {
  it('makes a daily seed from the UTC date', () => {
    expect(dailySeed(new Date(Date.UTC(2026, 11, 5, 23, 59)))).toBe(20261205);
  });

  it('formats times as m:ss', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(252)).toBe('4:12');
    expect(formatTime(59.9)).toBe('0:59');
  });

  it('keeps the heaviest catch per species', () => {
    expect(recordCatch('Snapper', 2)).toMatchObject({ first: true });
    expect(recordCatch('Snapper', 1)).toMatchObject({ first: false, record: false });
    expect(recordCatch('Snapper', 3)).toMatchObject({ record: true });
    expect(loadJournal().Snapper).toMatchObject({ count: 3, bestKg: 3 });
  });

  it('keeps each gameplay mode progress separate from treasure hunt saves', () => {
    saveIsland(42, { found: [1], elapsed: 9, started: true, best: 9 });
    saveIsland(42, { found: [2], elapsed: 5, started: true, best: 5 }, 'storm-run');
    expect(loadIsland(42).found).toEqual([1]);
    expect(loadIsland(42, 'storm-run').found).toEqual([2]);
  });
});

describe('treasure hunt', () => {
  it('times the hunt from the first move and keeps the best time', () => {
    const hunt = createHunt();
    const t = fakeTreasure(2);
    hunt.load(1, t);
    hunt.tick(5);
    expect(hunt.elapsed).toBe(0); // not started yet
    hunt.start();
    hunt.tick(30);
    t.foundIds = [0];
    expect(hunt.found(t).finished).toBe(false);
    hunt.tick(20);
    t.foundIds = [0, 1];
    const r = hunt.found(t);
    expect(r).toMatchObject({ finished: true, newBest: true, time: 50 });
    expect(hunt.best).toBe(50);
    hunt.tick(100); // the clock stops at the last treasure
    expect(hunt.elapsed).toBe(50);
  });

  it('restores progress for the same island', () => {
    const hunt = createHunt();
    const t = fakeTreasure(3);
    hunt.load(9, t);
    hunt.start();
    hunt.tick(12);
    t.foundIds = [2];
    hunt.found(t);

    const again = fakeTreasure(3);
    createHunt().load(9, again);
    expect(again.foundIds).toEqual([2]);
    expect(loadIsland(9).elapsed).toBe(12);
  });

  it('beats a challenge only with a faster time', () => {
    const hunt = createHunt();
    const t = fakeTreasure(1);
    hunt.load(3, t);
    hunt.setChallenge(60);
    hunt.start();
    hunt.tick(45);
    t.foundIds = [0];
    expect(hunt.found(t).beatChallenge).toBe(true);
  });

  it('keeps untimed mode progress without starting a timer or recording a time', () => {
    const explore = createHunt('explore', { timed: false });
    const t = fakeTreasure(1);
    explore.load(10, t);
    explore.start();
    explore.tick(30);
    expect(explore.started).toBe(false);
    expect(explore.elapsed).toBe(0);
    t.foundIds = [0];
    expect(explore.found(t).newBest).toBe(false);
    expect(explore.best).toBe(null);
  });
});
