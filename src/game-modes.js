export const GAME_MODES = [
  { id: 'explore', label: 'Explore', description: 'Sail freely, discover landmarks and fish without a timer.' },
  { id: 'treasure-hunt', label: 'Treasure Hunt', description: 'Find every treasure and set a personal best.' },
  { id: 'storm-run', label: 'Storm Run', description: 'Find every treasure in a storm.' },
  { id: 'fishing-trip', label: 'Fishing Trip', description: 'Catch five fish to complete the trip.' },
  {
    id: 'daily-challenge',
    label: 'Daily Challenge',
    description: 'A shared island with a rotating treasure-hunt rule.',
  },
];

const DAILY_RULES = [
  { id: 'storm', label: 'Storm start', weather: 'storm', tide: 0, target: null },
  { id: 'low-tide', label: 'Low tide', weather: 'clear', tide: -1, target: null },
  { id: 'time-trial', label: 'Four-minute time trial', weather: 'breezy', tide: 0, target: 240 },
];

export function normalizeGameMode(mode) {
  return GAME_MODES.some((entry) => entry.id === mode) ? mode : 'treasure-hunt';
}

export function getDailyRule(seed) {
  return DAILY_RULES[seed % DAILY_RULES.length];
}

export function isTimedGameMode(mode) {
  return mode === 'treasure-hunt' || mode === 'storm-run' || mode === 'daily-challenge';
}

export function createFishingGoal(target = 5) {
  let caught = 0;
  let complete = false;
  return {
    get caught() {
      return caught;
    },
    get target() {
      return target;
    },
    get complete() {
      return complete;
    },
    catchFish() {
      if (complete) return false;
      caught++;
      complete = caught >= target;
      return complete;
    },
  };
}

// total: how many landmarks this island has (3, plus any from islands.js style 3).
export function createDiscoveryTracker(total = 3) {
  const found = new Set();
  return {
    get found() {
      return found.size;
    },
    get total() {
      return total;
    },
    setTotal(n) {
      total = n;
    },
    discover(id) {
      if (found.has(id)) return false;
      found.add(id);
      return true;
    },
  };
}
