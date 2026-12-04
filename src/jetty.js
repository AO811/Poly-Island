import * as THREE from 'three';
import { rand } from './rng.js';
import { heightAt } from './world.js';
import { makeLantern } from './lantern.js';

// A wooden jetty running from a beach out into deep enough water to moor the boat.

const DECK_Y = 1.5; // clear of the highest tide plus storm waves
const WIDTH = 2.4;

const plankMat = new THREE.MeshStandardMaterial({ color: 0xa27a4f, flatShading: true });
const postMat = new THREE.MeshStandardMaterial({ color: 0x5e4128, flatShading: true });
const plankGeo = new THREE.BoxGeometry(0.46, 0.14, WIDTH);
const postGeo = new THREE.CylinderGeometry(0.14, 0.16, 1, 5);

// Look around the island for a shore that drops off quickly, so the jetty stays short.
export function findJettySite() {
  let best = null;
  for (let k = 0; k < 96; k++) {
    const a = (k / 96) * Math.PI * 2;
    const cx = Math.cos(a),
      sz = Math.sin(a);
    const h = (r) => heightAt(cx * r, sz * r);

    // Outermost land along this ray.
    let shore = -1;
    for (let r = 95; r > 5; r -= 0.5)
      if (h(r) > 0.6) {
        shore = r;
        break;
      }
    if (shore < 0) continue;

    // Start where the ground reaches deck height, but not too far inland.
    let start = shore;
    while (start > shore - 6 && h(start) < DECK_Y - 0.1) start -= 0.25;
    if (h(start) > DECK_Y + 1.2) continue; // cliff, not a beach

    // Shortest length that reaches water deep enough for the boat, with room beyond.
    for (let len = 12; len <= 24; len += 0.5) {
      const end = start + len;
      if (h(end) < -2 && h(end + 4) < -2 && h(end - 3) < -1.6) {
        if (!best || len < best.len) best = { angle: a, start, len };
        break;
      }
    }
  }
  return best ?? { angle: 0, start: 55, len: 14 };
}

export function createJetty() {
  const { angle, start, len } = findJettySite();
  const dir = new THREE.Vector2(Math.cos(angle), Math.sin(angle)); // points out to sea
  const origin = new THREE.Vector2(dir.x * start, dir.y * start);

  // Built along local +X, then rotated to face out to sea.
  const group = new THREE.Group();
  group.position.set(origin.x, 0, origin.y);
  group.rotation.y = -angle;

  for (let u = 0.25; u < len; u += 0.5) {
    const p = new THREE.Mesh(plankGeo, plankMat);
    p.position.set(u, DECK_Y - 0.07 + (rand() - 0.5) * 0.03, 0);
    p.rotation.y = (rand() - 0.5) * 0.04;
    group.add(p);
  }
  for (let u = 0.5; u <= len; u += 3) {
    for (const v of [-WIDTH / 2 + 0.1, WIDTH / 2 - 0.1]) {
      const ground = heightAt(origin.x + dir.x * u, origin.y + dir.y * u);
      const bottom = Math.min(ground, -0.5) - 0.5;
      const top = DECK_Y + (u > len - 1 ? 0.7 : 0); // taller mooring posts at the end
      const post = new THREE.Mesh(postGeo, postMat);
      post.scale.y = top - bottom;
      post.position.set(u, (top + bottom) / 2, v);
      group.add(post);
    }
  }
  // Lamp post at the end, on the side away from the berth.
  const lampPost = new THREE.Mesh(postGeo, postMat);
  lampPost.scale.y = 2.4;
  lampPost.position.set(len - 0.3, DECK_Y + 1.2, -WIDTH / 2 + 0.15);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.7), postMat);
  arm.position.set(len - 0.3, DECK_Y + 2.3, -WIDTH / 2 + 0.45);
  group.add(lampPost, arm);
  group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  const lantern = makeLantern({ range: 18, power: 12 });
  lantern.group.position.set(len - 0.3, DECK_Y + 2.0, -WIDTH / 2 + 0.75);
  group.add(lantern.group);

  // World <-> jetty-local helpers. u runs along the jetty, v across it.
  const toLocal = (x, z) => {
    const dx = x - origin.x,
      dz = z - origin.y;
    return { u: dx * dir.x + dz * dir.y, v: -dx * dir.y + dz * dir.x };
  };
  const toWorld = (u, v) => ({
    x: origin.x + dir.x * u - dir.y * v,
    z: origin.y + dir.y * u + dir.x * v,
  });

  function contains(x, z, margin = 0) {
    const { u, v } = toLocal(x, z);
    return u > -margin && u < len + margin && Math.abs(v) < WIDTH / 2 + margin;
  }

  // Where the boat ties up (alongside, near the end) and where you step off.
  const berth = toWorld(len - 3, WIDTH / 2 + 1.9); // hull side points stay clear of the deck
  berth.heading = Math.atan2(-dir.x, -dir.y); // bow pointing out to sea
  const landing = toWorld(len - 3, 0);
  landing.y = DECK_Y;
  // Facing back towards the island from the landing.
  landing.lookAt = toWorld(len - 10, 0);

  return {
    group,
    angle,
    contains,
    berth,
    landing,
    deckY: DECK_Y,
    setNight: lantern.setNight,
    start: toWorld(0, 0),
    end: toWorld(len, 0), // for the map
  };
}
