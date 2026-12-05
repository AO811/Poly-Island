import * as THREE from 'three';
import { heightAt } from './world.js';
import { sea } from './water.js';

// The two automatic cameras: following the boat, and the slow circle behind the start screen.
// (Walking uses the player's own first-person camera; free camera uses OrbitControls.)

export function createCameraRig(camera) {
  const goal = new THREE.Vector3();

  return {
    // Behind and above the boat, easing towards its spot so turns feel smooth.
    follow(dt, { x, z, heading }) {
      const sx = Math.sin(heading),
        sz = Math.cos(heading);
      // Stay over the water if we can: with the shore behind the boat, pull in closer
      // rather than hang over the forest.
      let dist = 16;
      while (dist > 7 && heightAt(x + sx * dist, z + sz * dist) > sea.level - 0.5) dist -= 1.5;
      const cx = x + sx * dist,
        cz = z + sz * dist;
      // Rise over any land (and its trees, up to about 9 m) between camera and boat.
      let ground = -Infinity;
      for (let i = 0.25; i <= 1; i += 0.25) ground = Math.max(ground, heightAt(x + (cx - x) * i, z + (cz - z) * i));
      goal.set(cx, Math.max(7.5, ground > sea.level ? ground + 13 : ground + 10), cz);
      camera.position.lerp(goal, 1 - Math.exp(-3 * dt));
      camera.lookAt(x, 2, z);
    },

    // Behind the start screen: a slow circle around the main island.
    intro(t) {
      const a = t * 0.04 + 0.6;
      camera.position.set(Math.cos(a) * 125, 48, Math.sin(a) * 125);
      camera.lookAt(0, 2, 0);
    },
  };
}
