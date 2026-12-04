import * as THREE from 'three';
import { rand } from './rng.js';
import { heightAt, getIslands, getSandbars } from './world.js';
import { waveHeight } from './water.js';
import { makeGlow } from './lantern.js';

// Chests hidden on land (collect on foot), one on a sandbar (reachable on foot only at
// low tide), and crates floating at sea (collect by boat).

const CHESTS_PER_ISLAND = { 'Poly Island': 6, 'Far Isle': 2 };
export const SEA_CRATES = 4;
const HIGH_WATER = 1.0; // chests sit above this, clear of the highest tide

const wood = new THREE.MeshStandardMaterial({ color: 0x7a4a24, flatShading: true });
const gold = new THREE.MeshStandardMaterial({
  color: 0xf5c542,
  emissive: 0x6b4a00,
  metalness: 0.6,
  roughness: 0.35,
  flatShading: true,
});
const beamMat = new THREE.MeshBasicMaterial({
  color: 0xffd76a,
  transparent: true,
  opacity: 0.18,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  side: THREE.DoubleSide,
});

const chestBody = new THREE.BoxGeometry(1.2, 0.7, 0.8);
const chestLid = new THREE.CylinderGeometry(0.4, 0.4, 1.2, 6, 1, false, 0, Math.PI).rotateZ(Math.PI / 2);
const band = new THREE.BoxGeometry(0.12, 0.75, 0.84);
const crateGeo = new THREE.BoxGeometry(1.3, 1.0, 1.3);
const crateBandGeo = new THREE.BoxGeometry(1.34, 0.14, 1.34);
const coinGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.08, 10).rotateX(Math.PI / 2);
const beamGeo = new THREE.CylinderGeometry(0.5, 0.5, 30, 8, 1, true).translate(0, 15, 0);

function makeChest() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(chestBody, wood);
  body.position.y = 0.35;
  const lid = new THREE.Mesh(chestLid, wood);
  lid.position.y = 0.7;
  g.add(body, lid);
  for (const x of [-0.4, 0.4]) {
    const b = new THREE.Mesh(band, gold);
    b.position.set(x, 0.38, 0);
    g.add(b);
  }
  return g;
}

function makeCrate() {
  const g = new THREE.Group();
  const c = new THREE.Mesh(crateGeo, wood);
  c.position.y = 0.2;
  const b = new THREE.Mesh(crateBandGeo, gold);
  b.position.y = 0.45;
  g.add(c, b);
  return g;
}

function decorate(g) {
  const coin = new THREE.Mesh(coinGeo, gold);
  coin.position.y = 2;
  const beam = new THREE.Mesh(beamGeo, beamMat);
  const glow = makeGlow(0xffc94a, 4);
  glow.position.y = 2;
  g.add(coin, beam, glow);
  g.traverse((o) => {
    if (o.isMesh && o !== beam) o.castShadow = true;
  });
  g.userData.coin = coin;
  g.userData.glow = glow;
  return g;
}

// Where the treasure goes. Pure (no meshes), so tests can check it.
// isClear(x, z) -> false where a chest would sit in a tree, on the jetty, etc.
// Returns [{ id, kind: 'land' | 'sandbar' | 'sea', x, z }] in a fixed order: ids are stable per seed.
export function planTreasure(isClear) {
  const spots = [];
  const add = (kind, x, z) => spots.push({ id: spots.length, kind, x, z });

  for (const isl of getIslands()) {
    const want = CHESTS_PER_ISLAND[isl.name] ?? 2;
    const spacing = isl.r * 0.25;
    let placed = 0;
    for (let tries = 0; placed < want && tries < 5000; tries++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * isl.r;
      const x = isl.x + Math.cos(a) * r,
        z = isl.z + Math.sin(a) * r;
      const h = heightAt(x, z);
      if (h < HIGH_WATER || h > 12 || !isClear(x, z)) continue;
      if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < spacing)) continue;
      add('land', x, z);
      placed++;
    }
  }

  // Sunken treasure on the first sandbar: underwater at high tide.
  const bar = getSandbars()[0];
  if (bar) add('sandbar', bar.x, bar.z);

  // Crates drifting at sea, clear of every island.
  const islands = getIslands();
  let crates = 0;
  for (let tries = 0; crates < SEA_CRATES && tries < 5000; tries++) {
    const a = rand() * Math.PI * 2;
    const r = 75 + rand() * 95;
    const x = Math.cos(a) * r,
      z = Math.sin(a) * r;
    if (heightAt(x, z) > -2.2) continue;
    if (islands.some((isl) => Math.hypot(isl.x - x, isl.z - z) < isl.r + 12)) continue;
    if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 25)) continue;
    add('sea', x, z);
    crates++;
  }
  return spots;
}

export function createTreasure(plan) {
  const group = new THREE.Group();
  const items = plan.map((spot) => {
    const sea = spot.kind === 'sea';
    const obj = decorate(sea ? makeCrate() : makeChest());
    obj.position.set(spot.x, sea ? 0 : heightAt(spot.x, spot.z) - 0.05, spot.z);
    obj.rotation.y = (spot.id * 2.39996) % (Math.PI * 2); // varied, and no extra random draws
    group.add(obj);
    return { ...spot, obj, sea, collected: false, fade: 0 };
  });

  const total = items.length;
  let found = 0;

  // For restoring saved progress: mark these ids found without the pickup animation.
  function restore(ids) {
    for (const it of items) {
      if (!ids.includes(it.id) || it.collected) continue;
      it.collected = true;
      it.obj.visible = false;
      found++;
    }
  }

  // player / boat: {x, z} or null. Returns the items picked up this frame.
  function update(dt, t, player, boat) {
    const picked = [];
    for (const it of items) {
      const o = it.obj;
      if (it.collected) {
        if (!o.visible) continue;
        it.fade += dt / 0.8;
        o.position.y += dt * 4;
        o.scale.setScalar(Math.max(0.001, 1 - it.fade));
        if (it.fade >= 1) o.visible = false;
        continue;
      }
      o.userData.coin.rotation.y = t * 2;
      o.userData.coin.position.y = 2 + Math.sin(t * 2 + it.x) * 0.15;
      if (it.sea) {
        o.position.y = waveHeight(it.x, it.z, t) - 0.25;
        o.rotation.z = Math.sin(t * 1.3 + it.z) * 0.08;
        o.rotation.x = Math.cos(t * 1.1 + it.x) * 0.08;
      }
      const who = it.sea ? boat : player;
      const reach = it.sea ? 4 : 2;
      if (who && Math.hypot(who.x - it.x, who.z - it.z) < reach) {
        it.collected = true;
        found++;
        picked.push(it);
      }
    }
    return picked;
  }

  // Brighter beams and a glow around each coin after dark, so they're findable at night.
  function setNight(n) {
    beamMat.opacity = 0.18 + 0.12 * n;
    gold.emissiveIntensity = 1 + 2 * n;
    for (const it of items) it.obj.userData.glow.material.opacity = 0.15 + 0.75 * n;
  }

  return {
    group,
    update,
    restore,
    setNight,
    items,
    get found() {
      return found;
    },
    get foundIds() {
      return items.filter((i) => i.collected).map((i) => i.id);
    },
    total,
  };
}
