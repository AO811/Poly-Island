import * as THREE from 'three';
import { rand } from './rng.js';
import { heightAt, getIslands, getSandbars } from './world.js';
import { waveHeight, sea } from './water.js';
import { makeGlow } from './lantern.js';

// Chests buried on land (find them from a clue, then dig them up on foot), one buried on a
// sandbar (only above water at low tide), and crates floating at sea (collect by boat).
// Nothing marks buried treasure from afar: the clue gets you close, and a glint in the
// ground shows the spot once you're within GLINT_RANGE.

export const GLINT_RANGE = 10; // metres: how close you need to be to see buried treasure glint
export const DIG_RANGE = 2.2; // metres: how close you need to stand to dig
const DIG_TIME = 1.1; // seconds the chest takes to come up

// The circle a hint draws on the map: it contains the treasure, but isn't centred on it.
export const SEARCH_RADIUS = 16;
export function searchArea(spot) {
  const a = spot.id * 2.39996 + 0.7;
  const off = SEARCH_RADIUS * 0.45;
  return { x: spot.x + Math.cos(a) * off, z: spot.z + Math.sin(a) * off, r: SEARCH_RADIUS };
}

const CHESTS_PER_ISLAND = { 'Poly Isles': 6, 'Far Isle': 2 };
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

const chestBody = new THREE.BoxGeometry(1.2, 0.7, 0.8);
const chestLid = new THREE.CylinderGeometry(0.4, 0.4, 1.2, 6, 1, false, 0, Math.PI).rotateZ(Math.PI / 2);
const band = new THREE.BoxGeometry(0.12, 0.75, 0.84);
const crateGeo = new THREE.BoxGeometry(1.3, 1.0, 1.3);
const crateBandGeo = new THREE.BoxGeometry(1.34, 0.14, 1.34);
const moundGeo = new THREE.ConeGeometry(1.1, 0.35, 7);
const sandMat = new THREE.MeshStandardMaterial({ color: 0xd9bf86, flatShading: true });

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

// For the captain's trail: a message in a bottle, a map piece in a scroll case, the chest itself.
const glass = new THREE.MeshStandardMaterial({
  color: 0x5fae7a,
  transparent: true,
  opacity: 0.75,
  roughness: 0.2,
  flatShading: true,
});
function makeBottle() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.6, 8), glass);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.14, 0.25, 8), glass);
  neck.position.y = 0.42;
  const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 6), wood);
  cork.position.y = 0.58;
  const note = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.4, 0.02), sandMat);
  g.add(body, neck, cork, note);
  g.rotation.z = Math.PI / 2 - 0.25; // floating on its side, neck up a little
  g.position.y = 0.15;
  const holder = new THREE.Group();
  holder.add(g);
  return holder;
}
function makeScrollCase() {
  const g = new THREE.Group();
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.9, 8), wood);
  tube.rotation.z = Math.PI / 2;
  tube.position.y = 0.2;
  g.add(tube);
  for (const x of [-0.45, 0.45]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.08, 8), gold);
    cap.rotation.z = Math.PI / 2;
    cap.position.set(x, 0.2, 0);
    g.add(cap);
  }
  return g;
}
function makeCaptainsChest() {
  const g = makeChest();
  g.scale.setScalar(1.45);
  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, 0.06), gold);
  lock.position.set(0, 0.6, 0.42);
  g.add(lock);
  return g;
}

// A four-pointed sparkle, drawn once on first use: bright enough to catch the eye by day.
let sparkleTexture = null;
function getSparkleTexture() {
  if (sparkleTexture) return sparkleTexture;
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const mid = size / 2;
  const core = g.createRadialGradient(mid, mid, 0, mid, mid, mid * 0.35);
  core.addColorStop(0, 'rgba(255,255,255,1)');
  core.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = core;
  g.fillRect(0, 0, size, size);
  g.fillStyle = 'rgba(255,255,255,1)';
  for (const [w, h] of [
    [6, size],
    [size, 6],
  ]) {
    const grad = g.createLinearGradient(mid - w / 2, mid - h / 2, mid + w / 2, mid + h / 2);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.5, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(mid, mid - h / 2);
    g.lineTo(mid + w / 2, mid);
    g.lineTo(mid, mid + h / 2);
    g.lineTo(mid - w / 2, mid);
    g.closePath();
    g.fill();
  }
  sparkleTexture = new THREE.CanvasTexture(c);
  sparkleTexture.colorSpace = THREE.SRGBColorSpace;
  return sparkleTexture;
}

function makeSparkle() {
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: getSparkleTexture(),
      color: 0xfff3c4,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  s.scale.setScalar(1.4);
  return s;
}

// A soft glow: on a crate it's a lantern-like light after dark; on buried treasure it's
// the glint that shows the spot when you're close.
function decorate(g, glowSize, glowY) {
  const glow = makeGlow(0xffc94a, glowSize);
  glow.position.y = glowY;
  g.add(glow);
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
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
    // The archipelago's islands: one chest on a small one, two on a bigger one; none on a sea stack.
    const want = isl.islet ? 0 : isl.archipelago ? (isl.r < 31 ? 1 : 2) : (CHESTS_PER_ISLAND[isl.name] ?? 2);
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
    const afloat = spot.kind === 'sea';
    const ground = heightAt(spot.x, spot.z);
    const holder = new THREE.Group();
    holder.position.set(spot.x, afloat ? 0 : ground - 0.05, spot.z);
    holder.rotation.y = (spot.id * 2.39996) % (Math.PI * 2); // varied, and no extra random draws
    const obj = afloat
      ? spot.look === 'bottle'
        ? decorate(makeBottle(), 2.5, 0.4)
        : decorate(makeCrate(), 4, 1.2)
      : spot.look === 'scroll'
        ? makeScrollCase()
        : spot.look === 'captain'
          ? makeCaptainsChest()
          : makeChest();
    holder.add(obj);
    let glint = null;
    let mound = null;
    if (!afloat) {
      obj.visible = false; // buried
      obj.position.y = -1;
      glint = makeSparkle();
      glint.position.y = 0.45;
      holder.add(glint);
      // The heap of sand you leave once it's dug up.
      mound = new THREE.Mesh(moundGeo, sandMat);
      mound.position.set(1.1, 0.1, 0.3);
      mound.scale.setScalar(0.001);
      mound.visible = false;
      holder.add(mound);
    }
    group.add(holder);
    // locked: not there yet (a later step of the captain's trail); unlock() reveals it.
    holder.visible = !spot.locked;
    return {
      ...spot,
      locked: !!spot.locked,
      holder,
      obj,
      glint,
      mound,
      sea: afloat,
      collected: false,
      digging: -1,
      fade: 0,
      near: 0,
    };
  });

  const total = items.length;
  let found = 0;
  let night = 0;
  let glinting = false;

  // For restoring saved progress: mark these ids found without any animation.
  function restore(ids) {
    for (const it of items) {
      if (!ids.includes(it.id) || it.collected) continue;
      it.collected = true;
      it.obj.visible = false;
      if (it.glint) it.glint.visible = false;
      if (it.mound) {
        it.mound.visible = true;
        it.mound.scale.setScalar(1);
      }
      found++;
    }
  }

  // Under water right now (the sandbar chest at anything but low tide).
  const submerged = (it) => heightAt(it.x, it.z) < sea.level - 0.05;

  // The buried treasure within digging reach of (x, z), if any: { item, submerged }.
  function diggable(x, z) {
    for (const it of items) {
      if (it.sea || it.locked || it.collected || it.digging >= 0) continue;
      if (Math.hypot(x - it.x, z - it.z) < DIG_RANGE) return { item: it, submerged: submerged(it) };
    }
    return null;
  }

  // Start digging: the chest comes up over DIG_TIME and counts as found when it's out.
  function dig(it) {
    if (it.collected || it.digging >= 0 || submerged(it)) return false;
    it.digging = 0;
    it.obj.visible = true;
    it.mound.visible = true;
    return true;
  }

  // player / boat: {x, z} or null. Returns the items found this frame.
  function update(dt, t, player, boat) {
    const picked = [];
    glinting = false;
    for (const it of items) {
      if (it.locked) continue;
      const o = it.obj;
      if (it.digging >= 0 && !it.collected) {
        // Digging: the mound grows and the chest rises out of the ground.
        it.digging = Math.min(1, it.digging + dt / DIG_TIME);
        const k = it.digging;
        it.mound.scale.setScalar(Math.max(0.001, k));
        o.position.y = -1 + k * 1.05;
        o.rotation.z = Math.sin(t * 30) * 0.04 * (1 - k);
        it.glint.material.opacity = 0.9 * (1 - k);
        if (k >= 1) {
          it.collected = true;
          found++;
          picked.push(it);
        }
        continue;
      }
      if (it.collected) {
        if (!o.visible) continue;
        // Found: lift away and shrink.
        it.fade += dt / 0.8;
        o.position.y += dt * 4;
        o.scale.setScalar(Math.max(0.001, 1 - it.fade));
        if (it.fade >= 1) {
          o.visible = false;
          if (it.glint) it.glint.visible = false;
        }
        continue;
      }
      if (it.sea) {
        it.holder.position.y = waveHeight(it.x, it.z, t) - 0.25;
        it.holder.rotation.z = Math.sin(t * 1.3 + it.z) * 0.08;
        it.holder.rotation.x = Math.cos(t * 1.1 + it.x) * 0.08;
        if (boat && Math.hypot(boat.x - it.x, boat.z - it.z) < 4) {
          it.collected = true;
          found++;
          picked.push(it);
        }
        continue;
      }
      // Buried: a twinkle in the ground, only when you're close (and not under water).
      const d = player ? Math.hypot(player.x - it.x, player.z - it.z) : Infinity;
      it.near = submerged(it) ? 0 : THREE.MathUtils.clamp(1 - d / GLINT_RANGE, 0, 1);
      if (it.near > 0) glinting = true;
      const twinkle = 0.6 + 0.4 * Math.sin(t * 5 + it.id * 1.7) * Math.sin(t * 3.1 + it.id);
      it.glint.material.opacity = Math.min(1, it.near * 2) * twinkle;
      it.glint.material.rotation = t * 0.8 + it.id;
      it.glint.scale.setScalar((1.1 + 0.9 * twinkle) * (1 + 0.3 * night));
    }
    return picked;
  }

  // Crates glow after dark so they can be found at night.
  function setNight(n) {
    night = n;
    gold.emissiveIntensity = 1 + 2 * n;
    for (const it of items) if (it.sea) it.obj.userData.glow.material.opacity = 0.75 * n;
  }

  function unlock(id) {
    const it = items.find((i) => i.id === id);
    if (!it || !it.locked) return;
    it.locked = false;
    it.holder.visible = true;
  }

  return {
    group,
    update,
    restore,
    unlock,
    setNight,
    diggable,
    dig,
    items,
    get found() {
      return found;
    },
    get foundIds() {
      return items.filter((i) => i.collected).map((i) => i.id);
    },
    // True while some buried treasure is glinting near you.
    get glinting() {
      return glinting;
    },
    total,
  };
}
