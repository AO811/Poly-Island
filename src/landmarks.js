import * as THREE from 'three';
import { heightAt, slopeAt } from './world.js';
import { bake } from './props.js';

// Landmarks that make each island its own place (style 3 and later): a shipwreck on the beach,
// a ruined tower on high ground, a fisher's hut near the shore and a ring of standing stones.
// Each island gets two, chosen to suit its type. Treasure clues and the captain's trail point
// to them, and the spyglass names them.

// fits(h, slope): where it can stand. flat: how far around it the ground must be even.
// footprint: [x, z, radius] circles (before turning) you can't walk through.
export const SITE_KINDS = {
  shipwreck: {
    name: 'the shipwreck',
    label: 'Shipwreck',
    for: ['land', 'sea'],
    fits: (h, s) => h > 0.5 && h < 1.8 && s < 0.5,
    flat: 3.5,
    footprint: [
      [0, -2, 1.2],
      [0, 0, 1.3],
      [0, 2.2, 1.1],
    ],
  },
  tower: {
    name: 'the ruined tower',
    label: 'Ruined tower',
    for: ['land', 'sea'],
    fits: (h, s) => h > 5 && h < 13 && s < 0.45,
    flat: 3,
    footprint: [[0, 0, 2.5]],
  },
  hut: {
    name: "the fisher's hut",
    label: "Fisher's hut",
    for: ['land'],
    fits: (h, s) => h > 1.6 && h < 4.5 && s < 0.3,
    flat: 3,
    footprint: [
      [0, 0, 1.9],
      [2.6, 0.4, 0.3],
    ],
  },
  stones: {
    name: 'the standing stones',
    label: 'Standing stones',
    for: ['land'],
    fits: (h, s) => h > 2 && h < 9 && s < 0.3,
    flat: 4.5,
    footprint: Array.from({ length: 7 }, (_, i) => {
      const a = (i / 7) * Math.PI * 2;
      return [Math.cos(a) * 4, Math.sin(a) * 4, 0.45];
    }),
  },
};

// The two an island of each type tries first (in order), then the rest.
const PREFER = {
  forest: ['hut', 'tower', 'shipwreck', 'stones'],
  highland: ['stones', 'tower', 'shipwreck', 'hut'],
  volcanic: ['shipwreck', 'tower', 'stones', 'hut'],
  meadow: ['stones', 'hut', 'shipwreck', 'tower'],
};

// Choose up to `max` sites on a shaped island (two on a style 3 island; one on each island of
// an archipelago). avoid(x, z, r): true if a site of radius r there would crowd the jetty or
// the lighthouse. rand: the world's seeded generator. exclude: kinds already used elsewhere.
// lenient: accept steeper, less even ground (for a small, rugged island that has nothing else).
export function placeSites(isl, { avoid, rand, max = 2, exclude = [], lenient = false }) {
  const slopeK = lenient ? 0.6 : 1,
    evenK = lenient ? 1.6 : 1;
  const sites = [];
  for (const kind of PREFER[isl.shape?.type] ?? PREFER.forest) {
    if (sites.length === max) break;
    if (exclude.includes(kind)) continue;
    const k = SITE_KINDS[kind];
    for (let tries = 0; tries < 500; tries++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * isl.r;
      const x = isl.x + Math.cos(a) * r,
        z = isl.z + Math.sin(a) * r;
      const h = heightAt(x, z);
      if (!k.fits(h, slopeAt(x, z) * slopeK) || avoid(x, z, k.flat + 2)) continue;
      if (sites.some((s) => Math.hypot(s.x - x, s.z - z) < 30)) continue;
      // Even ground all round, and dry (the shipwreck may sit at the water's edge).
      let even = true;
      for (let j = 0; j < 8 && even; j++) {
        const b = (j / 8) * Math.PI * 2;
        const hr = heightAt(x + Math.cos(b) * k.flat, z + Math.sin(b) * k.flat);
        // A wreck can lie on a sloping beach, half in the water.
        even = kind === 'shipwreck' ? Math.abs(hr - h) < 2.2 * evenK : Math.abs(hr - h) < 1.3 * evenK && hr > 0.8;
      }
      if (!even) continue;
      const rot = rand() * Math.PI * 2;
      sites.push({ kind, name: k.name, label: k.label, for: k.for, x, z, rot, flat: k.flat, island: isl.name });
      break;
    }
  }
  return sites;
}

// The circles of a site you bump into, in world space.
export function footprint(site) {
  const c = Math.cos(site.rot),
    s = Math.sin(site.rot);
  return SITE_KINDS[site.kind].footprint.map(([x, z, r]) => ({
    x: site.x + x * c + z * s,
    z: site.z - x * s + z * c,
    r,
  }));
}

// ---------- Models ----------
const col = (color) => new THREE.MeshBasicMaterial({ color });
function part(geometry, color, [x, y, z] = [0, 0, 0], [rx, ry, rz] = [0, 0, 0]) {
  const mesh = new THREE.Mesh(geometry, col(color));
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  return mesh;
}
const boxAt = (w, h, d, color, pos, rot) => part(new THREE.BoxGeometry(w, h, d), color, pos, rot);
const baked = (...meshes) => {
  const g = new THREE.Group();
  g.add(...meshes);
  return bake(g);
};

function shipwreck() {
  const wood = 0x6b4a2b,
    dark = 0x4a321d;
  const hull = new THREE.Group();
  hull.add(
    boxAt(2.2, 1.1, 5.4, wood, [0, 0.4, -0.3]),
    boxAt(1.8, 0.2, 5.0, dark, [0, 0.9, -0.3]),
    part(new THREE.ConeGeometry(1.15, 1.8, 4), wood, [0, 0.45, 3.2], [Math.PI / 2, Math.PI / 4, 0])
  );
  // Broken ribs standing up out of the planking on one side.
  for (let i = 0; i < 4; i++) hull.add(boxAt(0.14, 1.4, 0.14, dark, [-0.95, 1.4, -2 + i * 1.2], [0, 0, 0.2]));
  hull.add(part(new THREE.CylinderGeometry(0.12, 0.16, 3.6, 6), dark, [0.2, 1.6, 0.8], [0.9, 0, 0.3]));
  hull.rotation.z = 0.32; // keeled over
  return baked(hull);
}

// The tower's walkway height and size (ruin.js puts the beacon and the climb up there).
export const TOWER = { top: 6.4, walkRadius: 2.0, door: 2.6 };

// Wall radius at height y: the tower tapers from 2.4 at the foot to 2.1 at the top.
const towerRadius = (y) => 2.4 - (0.3 * Math.min(y, TOWER.top)) / TOWER.top;
// Turn a thin piece at angle a around the tower so it lies flat against the wall.
const faceOut = (a) => [0, Math.PI / 2 - a, 0];
// ... or so its width runs along the wall (for blocks on the parapet).
const alongWall = (a) => [0, -a - Math.PI / 2, 0];
const around = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r];

function tower() {
  const stones = [0x9c968b, 0x918b81, 0xa39d92, 0x8b857b];
  const dark = 0x6f6a63,
    shadow = 0x221f1c,
    trim = 0xb2ac9f,
    ivy = [0x3d7536, 0x4c8a42, 0x35672f];
  const { top } = TOWER;
  const parts = [];

  // Plinth, then four stone courses stepping in slightly as they rise.
  parts.push(part(new THREE.CylinderGeometry(2.48, 2.55, 0.4, 14), 0x7d776e, [0, 0.2, 0]));
  const courses = 4;
  const ch = (top - 0.6) / courses;
  for (let i = 0; i < courses; i++) {
    const y0 = 0.4 + i * ch;
    const r0 = towerRadius(y0),
      r1 = towerRadius(y0 + ch);
    parts.push(part(new THREE.CylinderGeometry(r1, r0, ch, 14), stones[i % stones.length], [0, y0 + ch / 2, 0]));
  }
  // Corbelled ledge under the walkway, and the worn stone walkway itself.
  parts.push(part(new THREE.CylinderGeometry(2.32, 2.12, 0.35, 14), trim, [0, top - 0.32, 0]));
  parts.push(part(new THREE.CylinderGeometry(2.3, 2.3, 0.18, 14), dark, [0, top - 0.06, 0]));

  // Parapet: twelve wall blocks with merlons on every other one. Two at the back have fallen.
  const segs = 12,
    pr = 2.15;
  const segW = 2 * pr * Math.tan(Math.PI / segs) + 0.04;
  for (let k = 0; k < segs; k++) {
    const a = (k / segs) * Math.PI * 2 + Math.PI / segs;
    const broken = k === 8 || k === 9; // around the back (local -z)
    const tone = stones[(k * 7) % stones.length];
    if (broken) {
      parts.push(boxAt(segW, 0.18, 0.3, tone, around(a, pr, top + 0.09), alongWall(a))); // stub
      continue;
    }
    parts.push(boxAt(segW, 0.55, 0.32, tone, around(a, pr, top + 0.27), alongWall(a)));
    if (k % 2 === 0) {
      const h = k === 10 ? 0.35 : 0.7; // one merlon snapped off
      parts.push(boxAt(segW * 0.82, h, 0.34, tone, around(a, pr, top + 0.55 + h / 2), alongWall(a)));
    }
  }

  // Arched doorway on local +z, with a light stone surround and a step.
  const dz = TOWER.door;
  parts.push(boxAt(1.1, 1.75, 0.42, shadow, [0, 0.88, dz - 0.1]));
  parts.push(
    part(
      new THREE.CylinderGeometry(0.55, 0.55, 0.42, 8, 1, false, Math.PI / 2, Math.PI),
      shadow,
      [0, 1.75, dz - 0.1],
      [Math.PI / 2, 0, 0]
    )
  );
  parts.push(part(new THREE.TorusGeometry(0.67, 0.12, 4, 8, Math.PI), trim, [0, 1.75, dz + 0.09]));
  for (const s of [-1, 1]) parts.push(boxAt(0.22, 1.75, 0.3, trim, [s * 0.67, 0.88, dz + 0.0]));
  parts.push(boxAt(1.6, 0.16, 0.7, dark, [0, 0.08, dz + 0.35]));

  // Arrow slits.
  for (const [a, y] of [
    [0.4, 3.0],
    [2.7, 3.4],
    [-0.9, 4.7],
    [4.0, 2.4],
    [1.57, 4.4],
  ]) {
    parts.push(boxAt(0.16, 0.8, 0.12, shadow, around(a, towerRadius(y) - 0.02, y), faceOut(a)));
  }

  // Ivy creeping up one side.
  [
    [3.3, 0.9, 1.3, 1.6],
    [3.5, 2.1, 1.0, 1.4],
    [3.15, 3.0, 0.8, 1.2],
    [3.6, 3.7, 0.6, 1.0],
    [3.35, 4.5, 0.55, 0.8],
    [3.8, 1.2, 0.7, 1.4],
  ].forEach(([a, y, w, h], i) => {
    parts.push(boxAt(w, h, 0.08, ivy[i % ivy.length], around(a, towerRadius(y) + 0.03, y), faceOut(a)));
  });
  // Moss at the foot.
  for (const a of [0.9, 2.2, 3.5, 5.2]) {
    parts.push(boxAt(0.9, 0.12, 0.25, ivy[1], around(a, 2.5, 0.42), alongWall(a)));
  }

  // Rubble: mostly below the fallen parapet at the back, a few stones elsewhere.
  [
    [-0.7, 0.25, -3.2, 0.9, 0.5, 0.7, 0.3],
    [0.5, 0.2, -3.6, 0.7, 0.4, 0.6, 1.1],
    [0.1, 0.55, -3.0, 0.6, 0.35, 0.5, 0.6],
    [-1.6, 0.15, -2.9, 0.5, 0.3, 0.5, 2.0],
    [1.3, 0.15, -3.1, 0.55, 0.3, 0.4, 0.4],
    [3.2, 0.2, 1.0, 0.7, 0.4, 0.6, 0.8],
    [-3.0, 0.15, 0.9, 0.5, 0.3, 0.6, 1.5],
  ].forEach(([x, y, z, w, h, d, r], i) => {
    parts.push(boxAt(w, h, d, i % 2 ? dark : stones[i % stones.length], [x, y, z], [0.15 * (i % 3), r, 0.1]));
  });
  return baked(...parts);
}

function hut() {
  const wall = 0xa27a4f,
    roof = 0x6e4a2e,
    post = 0x5e4128;
  const parts = [
    boxAt(3.2, 2.2, 3.0, wall, [0, 1.1, 0]),
    boxAt(3.7, 0.15, 2.0, roof, [0, 2.75, 0.75], [0.62, 0, 0]),
    boxAt(3.7, 0.15, 2.0, roof, [0, 2.75, -0.75], [-0.62, 0, 0]),
    boxAt(0.9, 1.6, 0.1, 0x3a2a1c, [0, 0.8, 1.52]), // door
    boxAt(0.6, 0.5, 0.1, 0xbfe3ff, [-1.0, 1.4, 1.52]), // window
  ];
  // A net hung out to dry on two posts.
  parts.push(boxAt(0.12, 1.8, 0.12, post, [2.6, 0.9, -0.5]), boxAt(0.12, 1.8, 0.12, post, [2.6, 0.9, 1.3]));
  parts.push(boxAt(0.06, 0.06, 1.9, post, [2.6, 1.75, 0.4]), boxAt(0.04, 1.0, 1.7, 0x3d5560, [2.6, 1.2, 0.4]));
  return baked(...parts);
}

function stones() {
  const grey = 0x8d877e;
  const parts = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const h = 2.0 + ((i * 37) % 5) * 0.18;
    parts.push(boxAt(0.8, h, 0.5, grey, [Math.cos(a) * 4, h / 2 - 0.5, Math.sin(a) * 4], [0.05 * (i % 3), -a, 0.06]));
  }
  parts.push(boxAt(1.6, 0.4, 1.0, 0x7c766d, [0, 0, 0], [0, 0.4, 0])); // the altar stone
  return baked(...parts);
}

let MODELS = null;
const models = () => (MODELS ??= { shipwreck: shipwreck(), tower: tower(), hut: hut(), stones: stones() });
const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });

export function createSiteMeshes(sites) {
  const group = new THREE.Group();
  for (const site of sites) {
    const mesh = new THREE.Mesh(models()[site.kind], material);
    const sink = site.kind === 'shipwreck' ? 0.45 : 0.15;
    mesh.position.set(site.x, heightAt(site.x, site.z) - sink, site.z);
    mesh.rotation.y = site.rot;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
