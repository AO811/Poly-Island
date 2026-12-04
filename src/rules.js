import { heightAt } from './world.js';
import { sea } from './water.js';

// Where things can go, given the current world and the tide.
// getWorld() returns the world from buildWorld(); the sea level moves with the tide.
export function createRules(getWorld) {
  const rules = {
    onGallery: false, // standing up on the lighthouse

    onJetty: (x, z) => getWorld().jetty.contains(x, z, 0),

    groundAt(x, z) {
      const w = getWorld();
      if (rules.onGallery) return w.lighthouse.galleryY;
      const h = heightAt(x, z);
      return rules.onJetty(x, z) ? Math.max(w.jetty.deckY, h) : h;
    },

    // You can wade a little way in, but not into deep water.
    canStand(x, z) {
      if (rules.onGallery) return getWorld().lighthouse.onGallery(x, z);
      return rules.onJetty(x, z) || heightAt(x, z) > sea.level - 0.5;
    },

    // Out of your depth: the tide came in around you.
    isSwimming(x, z) {
      return !rules.onGallery && !rules.onJetty(x, z) && heightAt(x, z) < sea.level - 0.5;
    },

    // Land, shallows and the jetty stop the boat. (The boat lets you back off into deeper water.)
    boatBlocked: (x, z) => heightAt(x, z) > sea.level - 0.6 || getWorld().jetty.contains(x, z, 0.5),

    // Somewhere dry enough to step off the boat onto.
    isLanding: (x, z) => heightAt(x, z) > sea.level + 0.2,

    surfaceAt(x, z) {
      if (rules.onGallery) return 'metal';
      if (rules.onJetty(x, z)) return 'wood';
      const h = heightAt(x, z);
      if (h < 1.2) return 'sand';
      if (h > 9.5) return 'rock';
      return 'grass';
    },
  };
  return rules;
}
