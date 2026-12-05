// Coaching for new players. once() shows a tip the first time only (remembered between
// visits); every() repeats one, but no more often than its interval, for mistakes worth
// pointing out again (like sailing straight into the wind).

const KEY = 'poly-isles-tips';

function loadSeen() {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) || '[]'));
  } catch {
    return new Set();
  }
}

// show(text, seconds): how to display a tip (a HUD toast in the game).
export function createTips(show) {
  const seen = loadSeen();
  const lastShown = new Map();

  return {
    once(id, text, seconds = 5) {
      if (seen.has(id)) return false;
      seen.add(id);
      try {
        localStorage.setItem(KEY, JSON.stringify([...seen]));
      } catch {
        // Storage unavailable: the tip may show again next time.
      }
      show(text, seconds);
      return true;
    },
    // now: seconds on any clock that only moves forward.
    every(id, text, interval, now, seconds = 5) {
      const last = lastShown.get(id);
      if (last !== undefined && now - last < interval) return false;
      lastShown.set(id, now);
      show(text, seconds);
      return true;
    },
    seen: (id) => seen.has(id),
  };
}
