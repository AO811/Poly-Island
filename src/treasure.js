import * as THREE from 'three';
import { rand } from './rng.js';
import { heightAt, ISLAND_RADIUS } from './world.js';
import { waveHeight } from './water.js';
import { makeGlow } from './lantern.js';

// Chests hidden on land (collect on foot) and crates floating at sea (collect by boat).

export const LAND_CHESTS = 7;
export const SEA_CRATES = 5;

const wood = new THREE.MeshStandardMaterial({ color: 0x7a4a24, flatShading: true });
const gold = new THREE.MeshStandardMaterial({ color: 0xf5c542, emissive: 0x6b4a00, metalness: 0.6, roughness: 0.35, flatShading: true });
const beamMat = new THREE.MeshBasicMaterial({
  color: 0xffd76a, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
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
  g.traverse((o) => { if (o.isMesh && o !== beam) o.castShadow = true; });
  g.userData.coin = coin;
  g.userData.glow = glow;
  return g;
}

// isClear(x, z) -> false where a chest would sit inside a tree, on the jetty, etc.
export function createTreasure(isClear) {
  const group = new THREE.Group();
  const items = [];

  for (let tries = 0; items.length < LAND_CHESTS && tries < 5000; tries++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * ISLAND_RADIUS;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = heightAt(x, z);
    if (h < 0.4 || h > 12 || !isClear(x, z)) continue;
    if (items.some((it) => Math.hypot(it.x - x, it.z - z) < 15)) continue; // spread them out
    const obj = decorate(makeChest());
    obj.position.set(x, h - 0.05, z);
    obj.rotation.y = rand() * Math.PI * 2;
    group.add(obj);
    items.push({ obj, x, z, sea: false, collected: false, fade: 0 });
  }

  for (let tries = 0; items.filter((i) => i.sea).length < SEA_CRATES && tries < 5000; tries++) {
    const a = rand() * Math.PI * 2;
    const r = 75 + rand() * 45; // keep crates inside the minimap
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (heightAt(x, z) > -2.2) continue;
    if (items.some((it) => Math.hypot(it.x - x, it.z - z) < 25)) continue;
    const obj = decorate(makeCrate());
    obj.position.set(x, 0, z);
    group.add(obj);
    items.push({ obj, x, z, sea: true, collected: false, fade: 0 });
  }

  const total = items.length;
  let found = 0;

  // player / boat: {x, z} or null. Returns how many were picked up this frame.
  function update(dt, t, player, boat) {
    let picked = 0;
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
        picked++;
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
    setNight,
    items,
    get found() { return found; },
    total,
  };
}
