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

// Choose up to two sites on a shaped island. avoid(x, z, r): true if a site of radius r there
// would crowd the jetty or the lighthouse. rand: the world's seeded generator.
export function placeSites(isl, { avoid, rand }) {
  const sites = [];
  for (const kind of PREFER[isl.shape?.type] ?? PREFER.forest) {
    if (sites.length === 2) break;
    const k = SITE_KINDS[kind];
    for (let tries = 0; tries < 500; tries++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * isl.r;
      const x = isl.x + Math.cos(a) * r,
        z = isl.z + Math.sin(a) * r;
      const h = heightAt(x, z);
      if (!k.fits(h, slopeAt(x, z)) || avoid(x, z, k.flat + 2)) continue;
      if (sites.some((s) => Math.hypot(s.x - x, s.z - z) < 30)) continue;
      // Even ground all round, and dry (the shipwreck may sit at the water's edge).
      let even = true;
      for (let j = 0; j < 8 && even; j++) {
        const b = (j / 8) * Math.PI * 2;
        const hr = heightAt(x + Math.cos(b) * k.flat, z + Math.sin(b) * k.flat);
        // A wreck can lie on a sloping beach, half in the water.
        even = kind === 'shipwreck' ? Math.abs(hr - h) < 2.2 : Math.abs(hr - h) < 1.3 && hr > 0.8;
      }
      if (!even) continue;
      sites.push({ kind, name: k.name, label: k.label, for: k.for, x, z, rot: rand() * Math.PI * 2, flat: k.flat });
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

function tower() {
  const stone = 0x9a948a,
    dark = 0x6f6a63;
  const parts = [
    part(new THREE.CylinderGeometry(2.1, 2.4, 5.5, 10), stone, [0, 2.5, 0]),
    part(new THREE.CylinderGeometry(1.7, 1.7, 0.3, 10), 0x4a4640, [0, 5.15, 0]), // the dark, broken-in top
  ];
  // A jagged, broken top.
  [
    [0, 1.6],
    [1.4, 0.8],
    [2.5, 1.9],
    [3.6, 0.5],
    [4.8, 1.2],
  ].forEach(([a, h]) => {
    parts.push(boxAt(1.2, h, 0.6, stone, [Math.cos(a) * 2.1, 5.25 + h / 2, Math.sin(a) * 2.1], [0, -a, 0]));
  });
  parts.push(boxAt(1.0, 1.8, 0.3, 0x2a2622, [0, 0.9, 2.3])); // the doorway
  // Fallen blocks.
  parts.push(boxAt(0.9, 0.6, 0.7, dark, [3.4, 0.2, 1.1], [0.2, 0.5, 0.1]));
  parts.push(boxAt(0.7, 0.5, 0.9, dark, [-3.1, 0.15, -1.6], [0.1, 1.2, 0.3]));
  parts.push(boxAt(0.6, 0.4, 0.6, stone, [2.2, 0.1, -3.0], [0.3, 0.2, 0]));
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
