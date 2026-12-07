import { describe, it, expect, beforeEach } from 'vitest';

// A tiny in-memory localStorage for Node.
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const {
  dailySeed,
  formatTime,
  loadIsland,
  saveIsland,
  recordCatch,
  loadJournal,
  recordSighting,
  loadWildlife,
  migrate,
  SAVE_VERSION,
} = await import('../src/save.js');
const { createHunt, HINT_PENALTY } = await import('../src/hunt.js');
const { createTips } = await import('../src/tips.js');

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

  it('logs each animal the first time it is seen, then counts the visits', () => {
    expect(recordSighting('deer')).toEqual({ first: true });
    expect(recordSighting('deer')).toEqual({ first: false });
    expect(recordSighting('crab')).toEqual({ first: true });
    expect(loadWildlife().deer.count).toBe(2);
    expect(Object.keys(loadWildlife())).toEqual(['deer', 'crab']);
  });

  it('keeps the wildlife log through a save upgrade, and gives old saves an empty one', () => {
    expect(migrate({ wildlife: { goat: { count: 1, first: 5 } } }).wildlife.goat.count).toBe(1);
    expect(migrate({ journal: {} }).wildlife).toEqual({});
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

describe('hints', () => {
  it('cost time in a timed hunt, once per treasure, and are saved', () => {
    const hunt = createHunt('treasure-hunt', { timed: true });
    const t = fakeTreasure(3);
    hunt.load(21, t);
    expect(hunt.hint(1)).toBe(HINT_PENALTY);
    expect(hunt.started).toBe(true); // asking for help starts the clock
    expect(hunt.hint(1)).toBe(0); // already shown
    expect(hunt.elapsed).toBe(HINT_PENALTY);
    expect(loadIsland(21).hinted).toEqual([1]);
  });

  it('are free when the mode has no timer', () => {
    const hunt = createHunt('explore', { timed: false });
    hunt.load(22, fakeTreasure(3));
    expect(hunt.hint(0)).toBe(0);
    expect(hunt.hinted).toEqual([0]);
    expect(hunt.elapsed).toBe(0);
  });

  it("can't be used on treasure already found", () => {
    const hunt = createHunt();
    const t = fakeTreasure(2);
    hunt.load(23, t);
    t.foundIds = [0];
    hunt.found(t);
    expect(hunt.hint(0)).toBe(0);
    expect(hunt.hinted).toEqual([]);
  });
});

describe('save versions', () => {
  it('brings an old save up to date without losing progress', () => {
    const old = {
      islands: { 7: { found: [1, 2], elapsed: 90, started: true, best: 300 } },
      journal: { Sardine: { count: 2, bestKg: 0.2 } },
    };
    const now = migrate(old);
    expect(now.version).toBe(SAVE_VERSION);
    expect(now.islands[7]).toMatchObject({ found: [1, 2], best: 300, hinted: [] });
    expect(now.journal.Sardine.count).toBe(2);
  });

  it('reads an unversioned save from storage', () => {
    store.set(
      'poly-isles-save',
      JSON.stringify({ islands: { 5: { found: [3], elapsed: 10, started: true, best: null } } })
    );
    expect(loadIsland(5)).toMatchObject({ found: [3], hinted: [] });
  });
});

describe('tips', () => {
  it('shows a one-off tip only once, even after a reload', () => {
    const shown = [];
    const tips = createTips((text) => shown.push(text));
    expect(tips.once('wind', 'Mind the wind')).toBe(true);
    expect(tips.once('wind', 'Mind the wind')).toBe(false);
    expect(createTips((text) => shown.push(text)).once('wind', 'Mind the wind')).toBe(false);
    expect(shown).toEqual(['Mind the wind']);
  });

  it('repeats a reminder no more often than its interval', () => {
    const shown = [];
    const tips = createTips((text) => shown.push(text));
    tips.every('irons', 'Turn!', 40, 0);
    tips.every('irons', 'Turn!', 40, 10);
    tips.every('irons', 'Turn!', 40, 41);
    expect(shown.length).toBe(2);
  });
});

describe('damaged saves', () => {
  it('start that island fresh instead of breaking the game', () => {
    store.set(
      'poly-isles-save',
      JSON.stringify({ version: 2, islands: { 8: { found: 'lots', hinted: [1, 'x'], elapsed: -5, best: 'fast' } } })
    );
    expect(loadIsland(8)).toMatchObject({ found: [], hinted: [1], elapsed: 0, best: null, started: false });
  });

  it('ignore a save that is not JSON', () => {
    store.set('poly-isles-save', '{not json');
    expect(loadIsland(1)).toMatchObject({ found: [], best: null });
  });
});
