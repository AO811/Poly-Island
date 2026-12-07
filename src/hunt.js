import { loadIsland, saveIsland, resetIsland } from './save.js';

// The treasure hunt for the current island: a timer that starts when you first move,
// stops at the last treasure, and the progress and best time kept between visits.
// A shared link can carry a time to beat (?beat=252).
// A hint shows a treasure's search area on the map; in timed modes it costs HINT_PENALTY.

export const HINT_PENALTY = 30; // seconds

export function createHunt(mode = 'treasure-hunt', { timed = true } = {}) {
  let seed = null;
  let progress = null;
  let total = 0;
  let saveTimer = 0;
  let challenge = null;

  function save() {
    if (seed !== null) saveIsland(seed, progress, mode);
  }

  return {
    // Call after building a world: restores found treasure for this seed.
    load(newSeed, treasure) {
      seed = newSeed;
      total = treasure.total;
      progress = loadIsland(seed, mode);
      treasure.restore(progress.found);
    },
    setChallenge(seconds) {
      challenge = seconds > 0 ? seconds : null;
    },
    get challenge() {
      return challenge;
    },

    get elapsed() {
      return progress.elapsed;
    },
    get best() {
      return progress.best;
    },
    get done() {
      return progress.found.length >= total;
    },
    get started() {
      return progress.started;
    },
    get running() {
      return progress.started && progress.found.length < total;
    },
    get hinted() {
      return progress.hinted;
    },
    // Steps of the captain's trail done (a bonus: it doesn't count towards the hunt).
    get trail() {
      return progress.trail;
    },
    setTrail(steps) {
      progress.trail = steps;
      save();
    },

    // Reveal a treasure's search area. Returns the seconds it cost (0 if untimed or already shown).
    hint(id) {
      if (progress.hinted.includes(id) || progress.found.includes(id)) return 0;
      progress.hinted = [...progress.hinted, id];
      let cost = 0;
      if (timed && progress.found.length < total) {
        progress.started = true;
        progress.elapsed += HINT_PENALTY;
        cost = HINT_PENALTY;
      }
      save();
      return cost;
    },

    // The first move of a fresh hunt starts the clock.
    start() {
      if (!timed) return;
      if (progress.started || progress.found.length >= total) return;
      progress.started = true;
      save();
    },

    tick(dt) {
      if (!this.running) return;
      progress.elapsed += dt;
      saveTimer -= dt;
      if (saveTimer <= 0) {
        saveTimer = 5;
        save();
      }
    },

    // After treasure is picked up. Returns { finished, time, newBest, beatChallenge }.
    found(treasure) {
      progress.found = treasure.foundIds;
      const finished = progress.found.length >= total;
      let newBest = false;
      if (finished && timed) {
        newBest = progress.best === null || progress.elapsed < progress.best;
        if (newBest) progress.best = progress.elapsed;
      }
      save();
      return {
        finished,
        time: progress.elapsed,
        newBest,
        beatChallenge: finished && challenge !== null && progress.elapsed < challenge,
      };
    },

    // Start this island's hunt over (the caller rebuilds the world so the treasure returns).
    reset() {
      resetIsland(seed, mode);
      progress = loadIsland(seed, mode);
    },

    save,
  };
}
