import * as THREE from 'three';
import { heightAt, slopeAt, getIslands } from './world.js';
import { groveAt } from './islands.js';
import { waveHeight, sea } from './water.js';
import { bake } from './props.js';

// Wildlife: crabs on the beaches, deer and rabbits in the meadows, goats on the high rocks,
// birds that take off when you come close, dolphins that sometimes swim with the boat, and
// fireflies after dark. Animals wander and graze, run from you, and take shelter in the rain.
//
// Placement uses its own random stream (seeded from the island's seed), so adding animals
// never moves a tree or a treasure. Each species is drawn as a few InstancedMeshes, one per
// moving part (body, head, each leg, each wing), so the whole zoo is a handful of draw calls.

// Everything in the wildlife log, in the order it's listed. hint: shown until you've seen it,
// so you know where to look. spot: how close (m) you need to be to count it as seen.
export const WILDLIFE = [
  { kind: 'crab', name: 'Shore crab', hint: 'Scuttles along sandy beaches', spot: 8 },
  { kind: 'rabbit', name: 'Rabbit', hint: 'Hops about in open meadows', spot: 12 },
  { kind: 'bird', name: 'Dove', hint: 'Pecks in the grass, and flies off if you come close', spot: 14 },
  { kind: 'deer', name: 'Deer', hint: 'Grazes where the meadows meet the woods', spot: 25 },
  { kind: 'goat', name: 'Wild goat', hint: 'Keeps to the high, rocky slopes', spot: 25 },
  { kind: 'dolphin', name: 'Dolphin', hint: 'Swims alongside boats sailing fast in open water', spot: 30 },
  { kind: 'firefly', name: 'Firefly', hint: 'Glows over the meadows after dark', spot: 20 },
];
const SPOT_RANGE = Object.fromEntries(WILDLIFE.map((w) => [w.kind, w.spot]));
// Coats vary a little from one animal to the next (multiplied over the model's colours).
const TINTS = Object.fromEntries(
  Object.entries({
    crab: [0xffffff, 0xf0e0d0, 0xffe8c8],
    deer: [0xffffff, 0xe8dccf, 0xffeedd, 0xd8c8b8],
    goat: [0xffffff, 0xd8d2ca, 0xb89a80, 0x8a8480],
    rabbit: [0xffffff, 0xd8ccc0, 0xece4dc, 0x9a8e84],
    bird: [0xffffff, 0xe0dcd8, 0xc8c4c0],
  }).map(([k, list]) => [k, list.map((c) => new THREE.Color(c))])
);
const BODY_HEIGHT = { crab: 0.15, rabbit: 0.25, bird: 0.15, deer: 1.0, goat: 0.7 }; // where to aim

// ---------- Models: each faces +z, standing on y = 0 ----------
const box = (w, h, d, color, x = 0, y = 0, z = 0) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color }));
  mesh.position.set(x, y, z);
  return mesh;
};
const blob = (r, color, x, y, z, sx = 1, sy = 1, sz = 1) => {
  const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), new THREE.MeshBasicMaterial({ color }));
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  return mesh;
};
const group = (...parts) => {
  const g = new THREE.Group();
  g.add(...parts);
  return bake(g);
};

// A flat outline (in x, y) extruded to a thin slab, centred on its thickness: fins, ears, flukes.
const slab = (points, depth, color) => {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color }));
};
// A body of revolution along +z, from a profile of [radius, z] pairs (tail first).
const lathe = (profile, color, segments = 8) => {
  const g = new THREE.LatheGeometry(
    profile.map(([r, z]) => new THREE.Vector2(r, z)),
    segments
  ).rotateX(Math.PI / 2);
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color }));
};
const flat = (mesh) => {
  mesh.rotation.x = Math.PI / 2; // an outline drawn in x, y laid flat, y pointing forward
  return mesh;
};
const eyes = (r, x, y, z, color = 0x1a1410) => [-1, 1].map((s) => blob(r, color, s * x, y, z));

// A leg hanging down from its hip at the origin: thigh, shank and hoof.
const leg = (w, len, color, hoof = 0x2a221c) =>
  group(
    box(w * 1.7, len * 0.4, w * 1.9, color, 0, -len * 0.18, 0),
    box(w, len * 0.9, w, color, 0, -len * 0.5, 0),
    box(w * 1.15, len * 0.12, w * 1.3, hoof, 0, -len * 0.94, 0.01)
  );

function crabModel() {
  const red = 0xd8572a;
  const parts = [blob(0.22, red, 0, 0.13, 0, 1.4, 0.55, 1), blob(0.16, 0xf0a070, 0, 0.09, 0, 1.3, 0.35, 0.9)];
  for (const s of [-1, 1]) {
    // Claw: arm, then a big pincer with a hinged finger.
    const arm = box(0.16, 0.05, 0.05, red, s * 0.25, 0.13, 0.16);
    arm.rotation.y = s * -0.6;
    parts.push(arm, blob(0.09, 0xe8693a, s * 0.33, 0.15, 0.27, 1, 0.75, 1.3));
    const finger = box(0.03, 0.03, 0.13, 0xe8693a, s * 0.3, 0.2, 0.36);
    finger.rotation.x = -0.35;
    parts.push(finger);
    // Eyes on stalks.
    parts.push(box(0.025, 0.1, 0.025, red, s * 0.07, 0.22, 0.15), blob(0.03, 0x1a1410, s * 0.07, 0.28, 0.15));
    for (const z of [-0.12, 0, 0.12]) {
      const l = box(0.26, 0.03, 0.03, red, s * 0.32, 0.08, z);
      l.rotation.z = s * -0.55;
      l.rotation.y = s * z * 2;
      parts.push(l);
    }
  }
  return { body: group(...parts) };
}

function deerModel() {
  const coat = 0xa0703f;
  const dark = 0x7d5430;
  const pale = 0xeadfcc;
  const neck = box(0.17, 0.52, 0.19, coat, 0, 0.2, 0.08);
  neck.rotation.x = 0.45;
  const ears = [-1, 1].map((s) => {
    const e = slab(
      [
        [0, 0],
        [0.05, 0.08],
        [0, 0.2],
        [-0.05, 0.08],
      ],
      0.025,
      0x8a5e34
    );
    e.position.set(s * 0.1, 0.52, 0.16);
    e.rotation.set(0, 0, s * -0.9);
    return e;
  });
  // Antlers: a beam each side with two tines.
  const antlers = [-1, 1].flatMap((s) => {
    const beam = box(0.03, 0.32, 0.03, 0xd8c8a8, s * 0.1, 0.7, 0.16);
    beam.rotation.set(-0.25, 0, s * -0.4);
    const tine1 = box(0.025, 0.14, 0.025, 0xd8c8a8, s * 0.12, 0.72, 0.24);
    tine1.rotation.set(0.7, 0, s * -0.2);
    const tine2 = box(0.025, 0.12, 0.025, 0xd8c8a8, s * 0.2, 0.86, 0.12);
    tine2.rotation.set(-0.3, 0, s * -0.7);
    return [beam, tine1, tine2];
  });
  return {
    body: group(
      blob(0.32, coat, 0, 0.98, 0, 0.72, 0.72, 1.6),
      blob(0.28, pale, 0, 0.93, 0.02, 0.68, 0.45, 1.4), // pale belly showing underneath
      blob(0.22, coat, 0, 1.02, 0.34, 0.95, 1.05, 1), // chest and shoulders
      blob(0.13, pale, 0, 1.02, -0.47, 0.9, 1.05, 0.5), // white rump
      box(0.09, 0.15, 0.05, coat, 0, 1.12, -0.54) // tail
    ),
    head: group(
      neck,
      blob(0.13, coat, 0, 0.47, 0.24, 0.85, 0.85, 1.55),
      blob(0.07, dark, 0, 0.42, 0.42, 0.9, 0.8, 1),
      box(0.05, 0.04, 0.03, 0x1a1410, 0, 0.43, 0.48),
      ...eyes(0.03, 0.085, 0.5, 0.29),
      ...ears,
      ...antlers
    ),
    headPivot: [0, 1.08, 0.42],
    leg: leg(0.075, 0.82, dark),
    hips: [
      [-0.14, 0.86, 0.36],
      [0.14, 0.86, 0.36],
      [-0.14, 0.86, -0.36],
      [0.14, 0.86, -0.36],
    ],
  };
}

function goatNeck(coat) {
  const neck = box(0.16, 0.38, 0.18, coat, 0, 0.14, 0.08);
  neck.rotation.x = 0.3;
  return neck;
}

function goatModel() {
  const coat = 0xe8e2d6;
  const horn = 0x5a4a3a;
  // Horns sweep up and back in two segments.
  const horns = [-1, 1].flatMap((s) => {
    const a = box(0.055, 0.18, 0.055, horn, s * 0.07, 0.5, 0.13);
    a.rotation.set(-0.5, 0, s * -0.25);
    const b = box(0.045, 0.16, 0.045, horn, s * 0.09, 0.62, 0.02);
    b.rotation.set(-1.1, 0, s * -0.3);
    return [a, b];
  });
  const ears = [-1, 1].map((s) => {
    const e = box(0.14, 0.035, 0.06, coat, s * 0.13, 0.4, 0.14);
    e.rotation.z = s * -0.35;
    return e;
  });
  return {
    body: group(
      blob(0.28, coat, 0, 0.74, 0, 0.72, 0.75, 1.45),
      blob(0.2, coat, 0, 0.78, 0.24, 0.95, 1, 0.9),
      box(0.07, 0.12, 0.05, coat, 0, 0.9, -0.4) // tail, cocked up
    ),
    head: group(
      goatNeck(coat),
      blob(0.11, coat, 0, 0.36, 0.2, 0.85, 0.85, 1.5),
      box(0.08, 0.07, 0.07, 0xd4ccbe, 0, 0.32, 0.34), // muzzle
      box(0.05, 0.13, 0.05, 0xb8b0a2, 0, 0.25, 0.3), // beard
      ...eyes(0.025, 0.075, 0.4, 0.25, 0x3a2a10),
      ...ears,
      ...horns
    ),
    headPivot: [0, 0.82, 0.32],
    leg: leg(0.065, 0.6, 0xcfc8ba, 0x3a3128),
    hips: [
      [-0.12, 0.62, 0.26],
      [0.12, 0.62, 0.26],
      [-0.12, 0.62, -0.26],
      [0.12, 0.62, -0.26],
    ],
  };
}

function rabbitModel() {
  const fur = 0xb59a7a;
  const ear = (s) => {
    const outer = box(0.05, 0.22, 0.07, fur, s * 0.045, 0.47, 0.11);
    const inner = box(0.02, 0.17, 0.045, 0xe8b4a8, s * 0.045, 0.47, 0.138);
    outer.rotation.set(-0.35, 0, s * -0.18);
    inner.rotation.set(-0.35, 0, s * -0.18);
    return [outer, inner];
  };
  return {
    body: group(
      blob(0.17, fur, 0, 0.17, -0.02, 1, 0.9, 1.25),
      blob(0.12, fur, 0, 0.12, -0.12, 1.25, 0.9, 1), // haunches
      blob(0.1, fur, 0, 0.3, 0.16, 1, 0.95, 1.15),
      blob(0.04, 0xd89890, 0, 0.29, 0.27), // nose
      ...eyes(0.02, 0.065, 0.33, 0.21),
      ...ear(-1),
      ...ear(1),
      box(0.07, 0.04, 0.16, 0xa08868, -0.07, 0.02, -0.08), // hind feet
      box(0.07, 0.04, 0.16, 0xa08868, 0.07, 0.02, -0.08),
      blob(0.065, 0xf4efe6, 0, 0.2, -0.22)
    ),
  };
}

function tailFan() {
  const tail = slab(
    [
      [-0.05, 0],
      [0.05, 0],
      [0.08, -0.17],
      [-0.08, -0.17],
    ],
    0.02,
    0x5e5a56
  );
  tail.rotation.x = Math.PI / 2 - 0.25;
  tail.position.set(0, 0.16, -0.13);
  return tail;
}

function birdModel() {
  const grey = 0x8d8a86;
  const wing = (s) =>
    group(
      flat(
        slab(
          [
            [0, -0.06],
            [s * 0.3, -0.04],
            [s * 0.34, 0.02],
            [0, 0.07],
          ],
          0.02,
          0x6e6a66
        )
      ),
      box(0.1, 0.022, 0.08, 0x3e3a36, s * 0.29, 0, -0.03) // dark wingtips
    );
  return {
    body: group(
      blob(0.1, grey, 0, 0.14, 0, 1, 0.9, 1.6),
      blob(0.08, 0xb8b4ae, 0, 0.12, 0.02, 0.9, 0.7, 1.4), // pale breast
      blob(0.07, grey, 0, 0.24, 0.13),
      box(0.03, 0.03, 0.07, 0xe0a030, 0, 0.23, 0.21),
      ...eyes(0.013, 0.05, 0.26, 0.16),
      tailFan(),
      box(0.02, 0.1, 0.02, 0xd08a40, -0.03, 0.05, 0),
      box(0.02, 0.1, 0.02, 0xd08a40, 0.03, 0.05, 0)
    ),
    wings: [wing(-1), wing(1)],
    wingPivots: [
      [-0.06, 0.18, 0],
      [0.06, 0.18, 0],
    ],
  };
}

// A bottlenose dolphin, about 2.4 m: a smooth body with a pale belly, a beak, a curved
// dorsal fin, flippers and tail flukes. Faces +z, centred on its middle.
function dolphinModel() {
  const back = 0x5d7a8c;
  const fins = 0x4c6676;
  const belly = 0xd5dfe4;
  const profile = [
    [0.0, -1.24],
    [0.06, -1.18],
    [0.11, -0.95],
    [0.21, -0.55],
    [0.32, -0.1],
    [0.36, 0.25],
    [0.33, 0.58],
    [0.25, 0.86],
    [0.13, 1.0],
    [0.0, 1.04],
  ];
  const body = lathe(profile, back, 9);
  body.scale.set(0.85, 1, 1);
  const under = lathe(
    profile.map(([r, z]) => [r * 0.92, z * 0.97]),
    belly,
    9
  );
  under.scale.set(0.84, 0.8, 1);
  under.position.y = -0.1;
  const beak = lathe(
    [
      [0.0, 0.0],
      [0.075, 0.03],
      [0.06, 0.22],
      [0.0, 0.26],
    ],
    0x6c8898,
    6
  );
  beak.position.set(0, -0.08, 0.98);
  // Dorsal fin: x runs forward, y up; turned to lie along the body.
  const dorsal = slab(
    [
      [0.28, 0],
      [-0.2, 0],
      [-0.4, 0.42],
      [-0.27, 0.4],
      [0.04, 0.2],
    ],
    0.05,
    fins
  );
  dorsal.rotation.y = -Math.PI / 2;
  dorsal.position.set(0, 0.28, -0.05);
  // Flukes: flat, spread sideways behind the tail.
  const flukes = slab(
    [
      [0, 0],
      [0.42, 0.26],
      [0.36, 0.36],
      [0.1, 0.24],
      [0, 0.17],
      [-0.1, 0.24],
      [-0.36, 0.36],
      [-0.42, 0.26],
    ],
    0.035,
    fins
  );
  flukes.rotation.x = -Math.PI / 2;
  flukes.position.set(0, 0, -1.12);
  const flippers = [-1, 1].map((s) => {
    const f = slab(
      [
        [0, 0.08],
        [s * 0.34, -0.1],
        [s * 0.3, -0.16],
        [0, -0.06],
      ],
      0.03,
      fins
    );
    f.rotation.set(-Math.PI / 2 + 0.2, 0, s * -0.45);
    f.position.set(s * 0.22, -0.16, 0.42);
    return f;
  });
  return {
    body: group(body, under, beak, dorsal, flukes, ...flippers, ...eyes(0.035, 0.24, 0.02, 0.72, 0x14181c)),
  };
}

// A drop of spray, for dolphins breaking the surface.
const sprayModel = () => group(blob(0.07, 0xffffff, 0, 0, 0));

// Built once and shared by every island, so changing island never leaks GPU memory.
let MODELS = null;
const animalModels = () =>
  (MODELS ??= {
    crab: crabModel(),
    deer: deerModel(),
    goat: goatModel(),
    rabbit: rabbitModel(),
    bird: birdModel(),
    dolphin: dolphinModel(),
    spray: sprayModel(),
  });

const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 });

// ---------- How each species behaves ----------
// walk/run: m/s. flee: how close you can get before it runs. range: how far it wanders from home.
const SPECIES = {
  crab: { walk: 0.6, run: 2.2, flee: 4, range: 6, turn: 6, stride: 14, radius: 0.25, sideways: true },
  deer: { walk: 0.9, run: 6, flee: 14, range: 18, turn: 3, stride: 2.6, radius: 0.5, grazes: true },
  goat: { walk: 0.6, run: 3.5, flee: 8, range: 10, turn: 3, stride: 3.4, radius: 0.4, grazes: true },
  rabbit: { walk: 0.8, run: 5, flee: 6, range: 8, turn: 8, stride: 3, radius: 0.2, hops: true },
  bird: { walk: 0.35, run: 0.35, flee: 6, range: 4, turn: 6, stride: 10, radius: 0.15, flies: true },
};

// Where each can stand. h: ground height, s: slope, g: how wooded (0 meadow, 1 grove).
const HABITAT = {
  crab: (h) => h > sea.level + 0.15 && h < 1.6,
  deer: (h, s) => h > 1.5 && h < 8 && s < 0.45,
  goat: (h, s) => h > 6.5 && h < 22 && s < 1.4,
  rabbit: (h, s, g) => h > 1.4 && h < 7 && s < 0.5 && g < 0.6,
  bird: (h, s, g) => h > 1.0 && h < 6 && s < 0.5 && g < 0.5,
};

// mulberry32, separate from the world's generator.
function makeRng(seed) {
  let state = (seed ^ 0x5bd1e995) >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const angleTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

function fireflyTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.3, 'rgba(255,255,255,0.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

// obstacles: trees and rocks to walk around and not to spawn in.
export function createWildlife(seed, { obstacles }) {
  const rand = makeRng(seed);
  const root = new THREE.Group();
  const islands = getIslands();
  const animals = [];

  const groveOf = (isl, x, z) => (isl.shape ? groveAt(isl, x, z) : 0.3);
  const fits = (kind, isl, x, z) => {
    const h = heightAt(x, z);
    return HABITAT[kind](h, slopeAt(x, z), groveOf(isl, x, z)) && !obstacles.near(x, z, 0.4);
  };

  // A spot this species likes on this island, near (cx, cz) if given.
  function findSpot(kind, isl, near = null, spread = 0) {
    for (let tries = 0; tries < 400; tries++) {
      const a = rand() * Math.PI * 2;
      const r = near ? rand() * spread : Math.sqrt(rand()) * isl.r;
      const x = (near ? near.x : isl.x) + Math.cos(a) * r;
      const z = (near ? near.z : isl.z) + Math.sin(a) * r;
      if (fits(kind, isl, x, z)) return { x, z };
    }
    return null;
  }

  // groupSize > 1: a herd or flock that starts together.
  function spawn(kind, isl, count, groupSize = 1) {
    let leader = null;
    for (let i = 0; i < count; i++) {
      if (i % groupSize === 0) leader = findSpot(kind, isl);
      if (!leader) continue;
      const spot = i % groupSize === 0 ? leader : findSpot(kind, isl, leader, 6);
      if (!spot) continue;
      animals.push({
        kind,
        isl,
        x: spot.x,
        z: spot.z,
        y: heightAt(spot.x, spot.z),
        home: { ...spot },
        yaw: rand() * Math.PI * 2,
        targetYaw: 0,
        side: rand() < 0.5 ? -1 : 1, // which way a crab scuttles
        mode: 'idle',
        timer: rand() * 4,
        speed: 0,
        phase: rand() * 10,
        head: 0, // 0 up, 1 down grazing
        scale: 0.85 + rand() * 0.3,
        tint: TINTS[kind][Math.floor(rand() * TINTS[kind].length)],
        shown: 1, // fades to 0 while sheltering from the rain
        flight: null,
      });
      animals.at(-1).targetYaw = animals.at(-1).yaw;
    }
  }

  const [main, far] = islands;
  spawn('crab', main, 10);
  spawn('deer', main, 4, 2);
  spawn('goat', main, 4, 2);
  spawn('rabbit', main, 6);
  spawn('bird', main, 7, 7);
  if (far) {
    spawn('crab', far, 6);
    spawn('bird', far, 4, 4);
  }
  // The archipelago (style 4): crabs and birds everywhere, goats on the rugged islands,
  // rabbits on the gentle ones, and gulls on the sea stacks.
  for (const isl of islands.slice(2)) {
    if (isl.islet) {
      spawn('bird', isl, 3, 3);
      continue;
    }
    spawn('crab', isl, 4);
    spawn('bird', isl, 4, 4);
    if (isl.shape.type === 'highland' || isl.shape.type === 'volcanic') spawn('goat', isl, 2, 2);
    else spawn('rabbit', isl, 3);
  }

  // ---------- Instanced parts ----------
  const M = animalModels();
  const parts = []; // { mesh, kind, pivot, pose(animal, t) -> [rx, rz], members }
  function addPart(kind, geometry, pivot, pose) {
    const members = animals.filter((a) => a.kind === kind);
    if (!members.length) return;
    const mesh = new THREE.InstancedMesh(geometry, material, members.length);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    members.forEach((a, i) => mesh.setColorAt(i, a.tint));
    mesh.castShadow = kind !== 'crab' && kind !== 'bird';
    mesh.frustumCulled = false; // they move: a stale bounding sphere would cull them wrongly
    root.add(mesh);
    parts.push({ mesh, pivot: new THREE.Vector3(...(pivot ?? [0, 0, 0])), pose, members });
  }
  const still = () => [0, 0];
  for (const kind of ['crab', 'rabbit', 'deer', 'goat', 'bird']) addPart(kind, M[kind].body, null, still);
  for (const kind of ['deer', 'goat']) {
    const m = M[kind];
    addPart(kind, m.head, m.headPivot, (a) => [a.head * 1.15, 0]);
    // Diagonal pairs swing together: front-left with back-right.
    m.hips.forEach((hip, i) => {
      const sign = i === 0 || i === 3 ? 1 : -1;
      addPart(kind, m.leg, hip, (a) => [sign * Math.sin(a.phase) * Math.min(0.6, a.speed * 0.25), 0]);
    });
  }
  M.bird.wings.forEach((wing, i) => {
    const s = i === 0 ? -1 : 1;
    addPart('bird', wing, M.bird.wingPivots[i], (a, t) =>
      a.flight ? [0, s * Math.sin(t * 16 + a.phase) * 0.9] : [0, s * -1.25]
    );
  });

  // ---------- Dolphins ----------
  // The model is a 2.4 m bottlenose; drawn a little larger so they read well beside the boat.
  const DOLPHIN_SCALE = 1.2;
  const pod = Array.from({ length: 3 }, (_, i) => ({
    side: i === 1 ? -1 : 1,
    off: 4 + i * 2.4,
    ahead: 3 - i * 3.8,
    phase: i * 1.3,
    y: -3,
    x: 0,
    z: 0,
    up: false, // above the surface last frame
  }));
  const dolphinMesh = new THREE.InstancedMesh(M.dolphin.body, material, pod.length);
  dolphinMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  dolphinMesh.frustumCulled = false;
  dolphinMesh.visible = false;
  root.add(dolphinMesh);
  // Spray thrown up as a dolphin leaves or re-enters the water.
  const drops = Array.from({ length: 48 }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0 }));
  const sprayMesh = new THREE.InstancedMesh(M.spray.body, material, drops.length);
  sprayMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  sprayMesh.frustumCulled = false;
  sprayMesh.visible = false;
  root.add(sprayMesh);
  let nextDrop = 0;
  function splash(x, y, z, vx, vz, n) {
    for (let k = 0; k < n; k++) {
      const d = drops[nextDrop];
      nextDrop = (nextDrop + 1) % drops.length;
      const a = rand() * Math.PI * 2;
      const out = 0.6 + rand() * 1.4;
      Object.assign(d, {
        x: x + Math.cos(a) * 0.25,
        y,
        z: z + Math.sin(a) * 0.25,
        vx: vx * 0.4 + Math.cos(a) * out,
        vy: 1.8 + rand() * 2.6,
        vz: vz * 0.4 + Math.sin(a) * out,
        life: 1,
        size: 0.6 + rand() * 0.9,
      });
    }
  }
  let podTimer = 25 + rand() * 30; // until they can next appear
  let podActive = 0; // seconds left with the boat
  let podSeen = false;

  // ---------- Fireflies ----------
  const flies = [];
  for (let i = 0; i < 70; i++) {
    const spot = findSpot('rabbit', main);
    if (spot) flies.push({ ...spot, y: heightAt(spot.x, spot.z), phase: rand() * 20 });
  }
  const flyPos = new Float32Array(flies.length * 3);
  const flyCol = new Float32Array(flies.length * 3);
  const flyGeo = new THREE.BufferGeometry();
  flyGeo.setAttribute('position', new THREE.BufferAttribute(flyPos, 3));
  flyGeo.setAttribute('color', new THREE.BufferAttribute(flyCol, 3));
  const fireflies = new THREE.Points(
    flyGeo,
    new THREE.PointsMaterial({
      size: 0.65,
      map: typeof document === 'undefined' ? null : fireflyTexture(),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  fireflies.frustumCulled = false;
  fireflies.userData.ownsGeometry = true;
  fireflies.visible = false;
  root.add(fireflies);

  // ---------- Behaviour ----------
  function chooseNext(a, sp) {
    if (sp.flies && a.shown === 1 && rand() < 0.15) return fly(a); // not while sheltering
    if (a.mode === 'walk' || a.mode === 'flee' || rand() < 0.4) {
      a.mode = sp.grazes && rand() < 0.6 ? 'graze' : 'idle';
      a.timer = 2 + rand() * 5;
      return;
    }
    // Wander to somewhere it likes near home.
    for (let k = 0; k < 8; k++) {
      const ang = rand() * Math.PI * 2;
      const r = rand() * sp.range;
      const tx = a.home.x + Math.cos(ang) * r,
        tz = a.home.z + Math.sin(ang) * r;
      if (!fits(a.kind, a.isl, tx, tz)) continue;
      a.mode = 'walk';
      setHeading(a, sp, Math.atan2(tx - a.x, tz - a.z));
      a.timer = Math.hypot(tx - a.x, tz - a.z) / sp.walk;
      return;
    }
    a.mode = 'idle';
    a.timer = 2;
  }

  // Face so that it travels along `dir` (crabs travel sideways).
  function setHeading(a, sp, dir) {
    a.targetYaw = dir - (sp.sideways ? (a.side * Math.PI) / 2 : 0);
  }

  // A bird takes off for another spot on its island.
  function fly(a) {
    const to = findSpot('bird', a.isl, a, 45) ?? findSpot('bird', a.isl);
    if (!to) return;
    const dist = Math.hypot(to.x - a.x, to.z - a.z);
    a.flight = { from: { x: a.x, y: a.y, z: a.z }, to: { ...to, y: heightAt(to.x, to.z) }, t: 0, dur: 1.5 + dist / 9 };
    a.flight.top = 5 + dist * 0.15;
    a.home = { ...to };
    a.mode = 'fly';
  }

  function updateBirdFlight(a, dt) {
    const f = a.flight;
    f.t += dt / f.dur;
    const u = Math.min(1, f.t);
    const e = u * u * (3 - 2 * u);
    a.x = THREE.MathUtils.lerp(f.from.x, f.to.x, e);
    a.z = THREE.MathUtils.lerp(f.from.z, f.to.z, e);
    a.y = THREE.MathUtils.lerp(f.from.y, f.to.y, e) + Math.sin(Math.PI * u) * f.top;
    a.yaw = Math.atan2(f.to.x - f.from.x, f.to.z - f.from.z);
    if (u >= 1) {
      a.flight = null;
      a.mode = 'idle';
      a.timer = 3 + rand() * 4;
    }
  }

  // threat: where you are on foot (or null).
  function updateGround(a, dt, t, threat) {
    const sp = SPECIES[a.kind];
    if (a.flight) return updateBirdFlight(a, dt);

    if (threat && a.shown > 0.5) {
      const d = Math.hypot(a.x - threat.x, a.z - threat.z);
      if (d < sp.flee) {
        if (sp.flies) return fly(a);
        if (a.mode !== 'flee') a.timer = 1.5 + rand() * 1.5;
        a.mode = 'flee';
        setHeading(a, sp, Math.atan2(a.x - threat.x, a.z - threat.z));
      }
    }

    a.timer -= dt;
    if (a.timer <= 0) chooseNext(a, sp);
    if (a.flight) return;

    const target = a.mode === 'walk' ? sp.walk : a.mode === 'flee' ? sp.run : 0;
    a.speed += (target - a.speed) * Math.min(1, dt * 4);
    a.yaw += angleTo(a.yaw, a.targetYaw) * Math.min(1, dt * sp.turn);
    a.head += ((a.mode === 'graze' ? 1 : 0) - a.head) * Math.min(1, dt * 3);

    if (a.speed > 0.02) {
      const dir = a.yaw + (sp.sideways ? (a.side * Math.PI) / 2 : 0);
      const nx = a.x + Math.sin(dir) * a.speed * dt,
        nz = a.z + Math.cos(dir) * a.speed * dt;
      if (fits(a.kind, a.isl, nx, nz)) {
        pos.set(nx, 0, nz);
        obstacles.resolve(pos, sp.radius);
        a.x = pos.x;
        a.z = pos.z;
      } else if (a.mode === 'flee') {
        setHeading(a, sp, dir + (rand() < 0.5 ? -1.3 : 1.3)); // cornered: try another way
      } else {
        a.mode = 'idle';
        a.timer = 1 + rand() * 2;
      }
      a.phase += a.speed * dt * sp.stride;
    } else if (sp.flies) {
      a.phase += dt * 6; // pecking about
    }
    a.y = heightAt(a.x, a.z);
  }

  // ---------- Drawing ----------
  const pos = new THREE.Vector3();
  const base = new THREE.Matrix4();
  const local = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler(0, 0, 0, 'YXZ');
  const scl = new THREE.Vector3();
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);

  function baseMatrix(a) {
    const sp = SPECIES[a.kind];
    let lift = 0,
      pitch = 0,
      roll = 0;
    if (sp.hops && a.speed > 0.1) lift = Math.abs(Math.sin(a.phase * 1.6)) * 0.25;
    if (sp.sideways && a.speed > 0.05) roll = Math.sin(a.phase) * 0.08;
    if (sp.flies && !a.flight) pitch = Math.max(0, Math.sin(a.phase)) * 0.5; // pecking
    if (a.kind === 'deer' && a.mode === 'flee') lift = Math.abs(Math.sin(a.phase)) * 0.3;
    e.set(pitch, a.yaw, roll);
    q.setFromEuler(e);
    const s = a.scale * a.shown;
    return base.compose(pos.set(a.x, a.y + lift, a.z), q, scl.set(s, s, s));
  }

  function draw(t) {
    for (const part of parts) {
      part.members.forEach((a, i) => {
        if (a.shown <= 0.01) return part.mesh.setMatrixAt(i, hidden);
        const [rx, rz] = part.pose(a, t);
        e.set(rx, 0, rz);
        local.compose(part.pivot, q.setFromEuler(e), scl.set(1, 1, 1));
        part.mesh.setMatrixAt(i, local.premultiply(baseMatrix(a)));
      });
      part.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // ---------- Per frame ----------
  // ctx: { camera (Vector3), player (on foot, or null), boat (state), sailing, night 0..1, rain 0..1 }
  function update(dt, t, ctx) {
    const shelter = ctx.rain > 0.5;
    for (const a of animals) {
      a.shown = THREE.MathUtils.clamp(a.shown + (shelter ? -dt : dt) * 0.5, 0, 1);
      // Far from the camera nothing is worth simulating.
      if (Math.hypot(a.x - ctx.camera.x, a.z - ctx.camera.z) > 160) continue;
      updateGround(a, dt, t, ctx.player);
    }
    draw(t);
    updateDolphins(dt, t, ctx);
    updateFireflies(t, ctx);
  }

  function updateDolphins(dt, t, { boat, sailing }) {
    const fast = sailing && Math.abs(boat.speed) > 3;
    const deep = heightAt(boat.x, boat.z) < -3.2;
    if (podActive > 0) {
      podActive -= dt;
      if (!fast || !deep) podActive = Math.min(podActive, 0);
    } else {
      podTimer -= dt;
      if (podTimer <= 0 && fast && deep) {
        podActive = 14 + rand() * 8;
        podTimer = 50 + rand() * 60;
        podSeen = true;
        const fx = -Math.sin(boat.heading),
          fz = -Math.cos(boat.heading);
        for (const d of pod) {
          d.x = boat.x - fx * 12 + fz * d.side * d.off;
          d.z = boat.z - fz * 12 - fx * d.side * d.off;
        }
      }
    }
    const away = podActive <= 0;
    let anyUp = false;
    const fx = -Math.sin(boat.heading),
      fz = -Math.cos(boat.heading);
    const yaw = Math.atan2(fx, fz);
    const run = Math.max(3, Math.abs(boat.speed));
    pod.forEach((d, i) => {
      // Keep station off the bow, leaping in turn; once done, they dive and stay down.
      const tx = boat.x + fx * d.ahead + fz * d.side * d.off;
      const tz = boat.z + fz * d.ahead - fx * d.side * d.off;
      d.x += (tx - d.x) * Math.min(1, dt * 1.5);
      d.z += (tz - d.z) * Math.min(1, dt * 1.5);
      d.phase += dt * 1.9;
      const surface = waveHeight(d.x, d.z, t);
      // Mostly just under the surface, then a clean arc clear of the water.
      const s = Math.sin(d.phase);
      const leap = s > 0 ? s : s * 0.5;
      d.y = away ? Math.max(d.y - dt * 2, -4) : surface - 0.55 + 1.75 * leap;
      if (d.y > surface - 1.5) anyUp = true;
      // Nose follows the arc: up on the way out, down on the way back in.
      const climb = (s > 0 ? 1 : 0.5) * 1.75 * 1.9 * Math.cos(d.phase);
      const pitch = -Math.atan2(climb, run);
      const up = d.y > surface;
      if (up !== d.up && !away) splash(d.x, surface, d.z, fx * run, fz * run, up ? 7 : 10);
      d.up = up;
      e.set(pitch, yaw, Math.sin(d.phase * 0.5 + i) * 0.12);
      base.compose(pos.set(d.x, d.y, d.z), q.setFromEuler(e), scl.setScalar(DOLPHIN_SCALE));
      dolphinMesh.setMatrixAt(i, base);
    });
    dolphinMesh.instanceMatrix.needsUpdate = true;
    dolphinMesh.visible = anyUp;

    let anySpray = false;
    drops.forEach((d, i) => {
      if (d.life <= 0) return sprayMesh.setMatrixAt(i, hidden);
      anySpray = true;
      d.vy -= 9.8 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      d.life -= dt * 1.1;
      if (d.vy < 0 && d.y < waveHeight(d.x, d.z, t)) d.life = 0;
      const sz = d.size * Math.max(0, d.life);
      base.compose(pos.set(d.x, d.y, d.z), q.identity(), scl.set(sz, sz, sz));
      sprayMesh.setMatrixAt(i, d.life > 0 ? base : hidden);
    });
    sprayMesh.instanceMatrix.needsUpdate = true;
    sprayMesh.visible = anySpray;
  }

  const glow = new THREE.Color(0xd8ff6a);
  let fireflyStrength = 0;
  function updateFireflies(t, { night, rain }) {
    const strength = (fireflyStrength = THREE.MathUtils.clamp((night - 0.45) * 3, 0, 1) * (1 - rain));
    fireflies.visible = strength > 0.01;
    if (!fireflies.visible) return;
    flies.forEach((f, i) => {
      const p = f.phase;
      flyPos[i * 3] = f.x + Math.sin(t * 0.5 + p) * 1.6;
      flyPos[i * 3 + 1] = f.y + 0.9 + Math.sin(t * 1.1 + p * 1.7) * 0.5;
      flyPos[i * 3 + 2] = f.z + Math.cos(t * 0.4 + p * 1.3) * 1.6;
      const blink = Math.max(0, Math.sin(t * 2.2 + p * 3)) ** 3 * strength;
      flyCol[i * 3] = glow.r * blink;
      flyCol[i * 3 + 1] = glow.g * blink;
      flyCol[i * 3 + 2] = glow.b * blink;
    });
    flyGeo.attributes.position.needsUpdate = true;
    flyGeo.attributes.color.needsUpdate = true;
  }

  draw(0);
  return {
    group: root,
    animals,
    update,
    // True once dolphins have joined the boat (for a first-time tip).
    get dolphins() {
      return podActive > 0 && podSeen;
    },
    // Everything that could be photographed right now: [{ kind, x, y, z }], y at mid-body.
    subjects() {
      const list = [];
      for (const a of animals) {
        if (a.shown > 0.5) list.push({ kind: a.kind, x: a.x, y: a.y + BODY_HEIGHT[a.kind] * a.scale, z: a.z });
      }
      if (dolphinMesh.visible && podActive > 0)
        for (const d of pod) list.push({ kind: 'dolphin', x: d.x, y: d.y, z: d.z });
      if (fireflyStrength > 0.3) {
        for (let i = 0; i < flies.length; i++) {
          list.push({ kind: 'firefly', x: flyPos[i * 3], y: flyPos[i * 3 + 1], z: flyPos[i * 3 + 2] });
        }
      }
      return list;
    },
    // The kinds you can see from `you` ({ x, z }) right now, for the wildlife log.
    spotted(you) {
      const kinds = new Set();
      const near = (x, z, kind) => Math.hypot(x - you.x, z - you.z) < SPOT_RANGE[kind];
      for (const a of animals) if (a.shown > 0.5 && near(a.x, a.z, a.kind)) kinds.add(a.kind);
      if (dolphinMesh.visible && podActive > 0 && pod.some((d) => near(d.x, d.z, 'dolphin'))) kinds.add('dolphin');
      if (fireflyStrength > 0.3 && flies.some((f) => near(f.x, f.z, 'firefly'))) kinds.add('firefly');
      return kinds;
    },
  };
}
