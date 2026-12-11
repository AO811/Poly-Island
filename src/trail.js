import { heightAt } from './world.js';
import { createTreasure } from './treasure.js';
import { writeClue } from './clues.js';

// The captain's trail (style 3 islands): a bonus hunt, apart from the island's treasure.
//   0. a message in a bottle drifting at sea (sail up to it),
//   1. half a map, buried near one landmark,
//   2. the other half, buried on Far Isle,
//   3. the captain's chest, buried near the other landmark.
// Only the current step is there to find; each find reveals the next clue.

export const TRAIL_STEPS = 4;

// Where each step goes. rand: the world's seeded generator. isClear(x, z): not in a tree, on
// the jetty, etc. taken: spots already used by the island's treasure (kept apart).
// sites: the island's landmarks; far: the Far Isle; main: the main island.
// Returns [{ kind, x, z, look }] in order, or null if there's no room for it.
export function planTrail({ rand, isClear, taken, sites, main, far }) {
  const used = [...taken];
  const apart = (x, z, d) => used.every((s) => Math.hypot(s.x - x, s.z - z) >= d);

  function landNear(cx, cz, rMin, rMax) {
    for (let tries = 0; tries < 800; tries++) {
      const a = rand() * Math.PI * 2;
      const r = rMin + rand() * (rMax - rMin);
      const x = cx + Math.cos(a) * r,
        z = cz + Math.sin(a) * r;
      const h = heightAt(x, z);
      if (h < 1.2 || h > 12 || !isClear(x, z) || !apart(x, z, 8)) continue;
      return { x, z };
    }
    return null;
  }

  // The bottle: out at sea off the main island, where you'll pass on the way somewhere.
  let bottle = null;
  for (let tries = 0; tries < 800 && !bottle; tries++) {
    const a = rand() * Math.PI * 2;
    const r = main.r + 25 + rand() * 40;
    const x = main.x + Math.cos(a) * r,
      z = main.z + Math.sin(a) * r;
    if (heightAt(x, z) < -2.5 && apart(x, z, 25)) bottle = { x, z };
  }
  if (!bottle) return null;
  used.push(bottle);

  const [first, second] = sites;
  const pieceA = first ? landNear(first.x, first.z, 8, 18) : landNear(main.x, main.z, 0, main.r);
  if (!pieceA) return null;
  used.push(pieceA);
  const pieceB = landNear(far.x, far.z, 0, far.r * 0.8);
  if (!pieceB) return null;
  used.push(pieceB);
  const chest = second ? landNear(second.x, second.z, 8, 18) : landNear(main.x, main.z, 0, main.r);
  if (!chest) return null;

  return [
    { kind: 'sea', look: 'bottle', ...bottle },
    { kind: 'land', look: 'scroll', ...pieceA },
    { kind: 'land', look: 'scroll', ...pieceB },
    { kind: 'land', look: 'captain', ...chest },
  ];
}

// The clue for each step, from the same landmark directions as the treasure clues.
// mainName (archipelagos): name the island when a landmark is on any other, since the trail
// hops between islands there.
export function trailClues(plan, clueContext, { mainName = null } = {}) {
  return plan.map((spot, i) => {
    const { landmark, distance, direction } = writeClue(spot, clueContext);
    const elsewhere = mainName && spot.kind === 'land' && landmark.island && landmark.island !== mainName;
    const where = `about ${distance} m ${direction} of ${landmark.name}${elsewhere ? ` on ${landmark.island}` : ''}`;
    return [
      `A message in a bottle is drifting ${where}. Sail up to it to fish it out.`,
      `Inside the bottle, a torn map: "Half of my map lies buried ${where}."`,
      `The first half shows Far Isle: "The rest of the map is buried ${where}."`,
      `The map is whole! "My chest lies buried ${where}." It's signed by a captain.`,
    ][i];
  });
}

// steps: planTrail's result with clues added ({ ..., clue }).
export function createTrail(steps) {
  const treasure = createTreasure(steps.map((s, i) => ({ ...s, id: i, locked: i > 0 })));
  let step = 0; // how many steps are done

  return {
    group: treasure.group,
    treasure,
    get step() {
      return step;
    },
    get done() {
      return step >= steps.length;
    },
    // The clue to follow now, or null once the chest is found.
    get clue() {
      return step < steps.length ? steps[step].clue : null;
    },
    get glinting() {
      return treasure.glinting;
    },
    // Saved progress: n steps already done.
    restore(n) {
      step = Math.max(0, Math.min(steps.length, n | 0));
      const ids = [];
      for (let i = 0; i < step; i++) ids.push(i);
      for (let i = 0; i <= step && i < steps.length; i++) treasure.unlock(i);
      treasure.restore(ids);
    },
    // Returns the step just finished (1..TRAIL_STEPS), or 0.
    update(dt, t, player, boat) {
      let finished = 0;
      for (const it of treasure.update(dt, t, player, boat)) {
        step = Math.max(step, it.id + 1);
        finished = step;
        if (step < steps.length) treasure.unlock(step);
      }
      return finished;
    },
    setNight: (n) => treasure.setNight(n),
  };
}
