import * as THREE from 'three';
import { ImprovedNoise } from 'three/examples/jsm/math/ImprovedNoise.js';

// Island styles. A seed's island depends on the style it was made with, so a link shared
// before a style change still opens the island it showed:
//   1 (legacy): a round island with one central mountain under an even forest.
//   2: one of the ISLAND_TYPES, with its own shape, colours and plants, open groves and
//      meadows.
//   3: the same, plus landmarks (a shipwreck, a ruined tower...) and the captain's trail.
//   4: an archipelago: the same main island and Far Isle, plus three named islands of the
//      other types (one ringed by a reef), sea stacks, more sandbars and harbour lights,
//      with the landmarks spread across the islands.
export const STYLE_LEGACY = 1;
export const STYLE_LANDMARKS = 3;
export const STYLE_ARCHIPELAGO = 4;
export const STYLE_LATEST = 4;

// The style a link asks for: v=N if it's one we know; a seed without v= is from before
// island types (legacy); no seed at all is a fresh island in the latest style.
export function styleFromLink(params) {
  const v = Number.parseInt(params.get('v'), 10);
  if (v >= STYLE_LEGACY && v <= STYLE_LATEST) return v;
  return params.has('seed') && !params.has('v') ? STYLE_LEGACY : STYLE_LATEST;
}

const noise = new ImprovedNoise();
const smooth = (a, b, x) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Plant counts are for an island the size of the main one (radius 60).
// groves: roughly the share of the land that is woodland (the rest is open meadow).
export const ISLAND_TYPES = {
  forest: {
    label: 'Forest isle',
    weight: 3,
    peaks: [1, 2],
    peakHeight: [4, 7],
    peakRadius: [0.35, 0.55],
    peakSpread: 0.3,
    squash: [0.75, 1],
    base: 8.5,
    rough: 4,
    shore: 0.3,
    bayChance: 0.5,
    treeline: 11,
    snowline: 16,
    rockTop: 13,
    groves: 0.5,
    palette: { sand: 0xf0d999, grass: 0x7cc04f, forest: 0x4f8f3a, rock: 0x8b8378, snow: 0xf6f8fb },
    rockTint: 1,
    plants: { pine: 560, broadleaf: 200, palm: 130, bush: 170, rock: 240, flower: 140 },
  },
  highland: {
    label: 'Highland isle',
    weight: 2,
    peaks: [2, 3],
    peakHeight: [7, 11],
    peakRadius: [0.3, 0.42],
    ridge: true, // peaks in a line along the island's long axis
    squash: [0.55, 0.75],
    base: 8,
    rough: 4,
    shore: 0.3,
    cliff: true, // one side drops steeply into the sea
    bayChance: 0.35,
    treeline: 9,
    snowline: 13.5,
    rockTop: 16,
    groves: 0.45,
    palette: { sand: 0xe6d3a0, grass: 0x86b85a, forest: 0x46803a, rock: 0x857f78, snow: 0xf6f8fb },
    rockTint: 1,
    plants: { pine: 420, broadleaf: 60, palm: 60, bush: 220, rock: 420, flower: 90 },
  },
  volcanic: {
    label: 'Volcanic isle',
    weight: 2,
    peaks: [1, 1],
    peakHeight: [12, 15],
    peakRadius: [0.55, 0.62],
    peakSpread: 0.12,
    cone: true, // straight-sided, with a crater at the top
    squash: [0.85, 1],
    base: 7.5,
    rough: 2,
    shore: 0.3,
    bayChance: 0.4,
    treeline: 7,
    snowline: Infinity,
    rockTop: 30,
    groves: 0.45,
    palette: { sand: 0x5e5853, grass: 0x8aa24e, forest: 0x557f37, rock: 0x4d4844, snow: 0x4d4844 },
    rockTint: 0.6,
    plants: { pine: 90, broadleaf: 90, palm: 220, bush: 180, rock: 460, flower: 50 },
  },
  meadow: {
    label: 'Meadow isle',
    weight: 2,
    peaks: [2, 3],
    peakHeight: [2, 4],
    peakRadius: [0.3, 0.45],
    peakSpread: 0.45,
    squash: [0.7, 1],
    base: 8,
    rough: 2.5,
    shore: 0.3,
    bayChance: 0.6,
    treeline: 12,
    snowline: Infinity,
    rockTop: 13,
    groves: 0.2,
    palette: { sand: 0xf3dda0, grass: 0x8fcf5a, forest: 0x5f9e44, rock: 0x8b8378, snow: 0xf6f8fb },
    rockTint: 1,
    plants: { pine: 40, broadleaf: 90, palm: 150, bush: 130, rock: 150, flower: 900 },
  },
};

// Every shape there is: the island types, plus small rocky sea stacks (style 4), which are
// never picked at random for a main island.
export const SHAPE_TYPES = {
  ...ISLAND_TYPES,
  islet: {
    label: 'Sea stack',
    peaks: [1, 2],
    peakHeight: [6, 10],
    peakRadius: [0.45, 0.65],
    peakSpread: 0.2,
    squash: [0.6, 1],
    base: 4,
    rough: 3,
    shore: 0.55, // a flat-ish top that drops steeply into the sea
    bayChance: 0,
    treeline: -10, // bare rock above a ring of shingle
    snowline: Infinity,
    rockTop: 30,
    groves: 0,
    palette: { sand: 0xcabd9f, grass: 0x7f786f, forest: 0x7f786f, rock: 0x7a736a, snow: 0x7a736a },
    rockTint: 0.9,
    plants: { rock: 500, bush: 200 },
  },
};

// Names for the archipelago's islands, by type. Each island draws one.
export const ISLAND_NAMES = {
  forest: ['Pinewood Isle', 'Fernhollow', 'Greenhaven'],
  highland: ['Gull Rock', 'Crag Isle', 'Highcliff'],
  volcanic: ['Ember Isle', 'Ashcone', 'Cinder Isle'],
  meadow: ['Clover Isle', 'Bramble Key', 'Sunny Key'],
};

// THREE.Color versions of each palette, made once.
const PALETTES = Object.fromEntries(
  Object.entries(SHAPE_TYPES).map(([k, t]) => [
    k,
    Object.fromEntries(Object.entries(t.palette).map(([name, hex]) => [name, new THREE.Color(hex)])),
  ])
);

// Pick a type and lay out its shape. rand: the seeded generator. r: the island's radius,
// which the land never goes beyond. type: a SHAPE_TYPES key to use instead of picking one
// (the archipelago's islands); main islands always pick, with the same draws as ever.
export function planShape(rand, r, type = null) {
  if (!type) {
    const total = Object.values(ISLAND_TYPES).reduce((s, t) => s + t.weight, 0);
    let pick = rand() * total;
    type = Object.keys(ISLAND_TYPES).find((k) => (pick -= ISLAND_TYPES[k].weight) < 0) ?? 'forest';
  }
  const t = SHAPE_TYPES[type];
  const range = ([a, b]) => a + rand() * (b - a);

  const shape = {
    type,
    rot: rand() * Math.PI * 2,
    squash: range(t.squash),
    // How far the coastline wanders in and out (bays and headlands); less on a small islet.
    warp: range([5, 9]) * Math.min(1, r / 30),
    warpOff: rand() * 1000,
    groveOff: rand() * 1000,
    peaks: [],
    bay: null,
    cliff: null,
    crater: null,
  };

  // Peaks, in the island's own frame (u along its long axis, v across, both as if round).
  const count = t.peaks[0] + Math.floor(rand() * (t.peaks[1] - t.peaks[0] + 1));
  for (let i = 0; i < count; i++) {
    let u, v;
    if (t.ridge) {
      u = (i - (count - 1) / 2) * 0.34 * r + (rand() - 0.5) * 0.1 * r;
      v = (rand() - 0.5) * 0.15 * r;
    } else {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * t.peakSpread * r;
      u = Math.cos(a) * d;
      v = Math.sin(a) * d;
    }
    shape.peaks.push({ u, v, h: range(t.peakHeight), r: range(t.peakRadius) * r });
  }
  if (t.cone) shape.crater = { r: 0.15 * r, depth: 6 };
  if (rand() < t.bayChance)
    shape.bay = { a: rand() * Math.PI * 2, d: range([0.72, 0.88]) * r, r: range([0.3, 0.42]) * r };
  if (t.cliff) shape.cliff = { a: rand() * Math.PI * 2 };
  return shape;
}

// Height above the sea floor of a shaped island at (x, z): 0 outside it.
export function shapedHeight(isl, x, z) {
  const s = isl.shape;
  const t = SHAPE_TYPES[s.type];
  const lx = x - isl.x,
    lz = z - isl.z;
  const dist = Math.hypot(lx, lz);
  if (dist >= isl.r) return 0;

  // Bend the coastline, then turn and stretch the island.
  const f = 0.025,
    o = s.warpOff;
  const wx = lx + s.warp * noise.noise(lx * f + o, lz * f + o, 0.5);
  const wz = lz + s.warp * noise.noise(lx * f + o + 40, lz * f + o - 40, 1.5);
  const c = Math.cos(s.rot),
    sn = Math.sin(s.rot);
  const u = wx * c + wz * sn;
  const v = (-wx * sn + wz * c) / s.squash;
  const d = Math.hypot(u, v) / (isl.r - s.warp * 0.7);
  if (d >= 1) return 0;

  // How far in the land starts to slope down to the sea; much farther out on a cliff side.
  let shore = t.shore;
  if (s.cliff) shore += (0.8 - shore) * smooth(0.3, 0.9, Math.cos(Math.atan2(v, u) - s.cliff.a));
  let fall = 1 - smooth(shore, 1, d);
  if (s.bay) {
    const bd = Math.hypot(lx - Math.cos(s.bay.a) * s.bay.d, lz - Math.sin(s.bay.a) * s.bay.d) / s.bay.r;
    fall *= smooth(0.6, 1.2, bd);
  }
  fall *= 1 - smooth(0.93 * isl.r, isl.r, dist);

  let hills = 0;
  for (const p of s.peaks) {
    const dist = Math.hypot(u - p.u, v - p.v);
    if (dist >= p.r) continue;
    if (!t.cone) {
      const q = dist / p.r;
      hills += p.h * (1 - q * q) ** 2;
      continue;
    }
    // A cone, cut off at the crater's rim: a bowl inside, with a raised lip around it.
    const rim = s.crater ? s.crater.r : 0;
    hills += p.h * (1 - Math.max(dist, rim) / p.r) ** 1.3;
    if (s.crater) {
      const qc = dist / rim;
      if (qc < 1) hills -= s.crater.depth * (1 - qc * qc);
      hills += 1.5 * Math.exp(-(((qc - 1) / 0.3) ** 2));
    }
  }

  let n = 0,
    amp = 1,
    freq = 0.045;
  for (let i = 0; i < 3; i++) {
    n += noise.noise(lx * freq + o, lz * freq - o, o * 0.3) * amp;
    amp *= 0.5;
    freq *= 2;
  }
  // relief: smaller archipelago islands are lower, so they keep gentle beaches and slopes.
  return fall * (t.base + hills + (n * 0.5 + 0.5) * t.rough) * (isl.relief ?? 1);
}

// 0 in open meadow, 1 deep in a grove: where the trees gather.
export function groveAt(isl, x, z) {
  const o = isl.shape.groveOff;
  const n = noise.noise(x * 0.03 + o, z * 0.03 - o, 7.1) + 0.5 * noise.noise(x * 0.07 - o, z * 0.07 + o, 3.3);
  const cut = (0.5 - SHAPE_TYPES[isl.shape.type].groves) * 0.8;
  return smooth(cut - 0.1, cut + 0.1, n);
}

// The ground's colour on a shaped island. steep: too steep for plants (bare rock).
export function shapedColor(isl, x, z, h, steep = false) {
  const t = SHAPE_TYPES[isl.shape.type];
  const p = PALETTES[isl.shape.type];
  if (h < 1.2) return p.sand;
  if (h > t.snowline) return p.snow;
  if (h > t.treeline + 1.5 || steep) return p.rock;
  return groveAt(isl, x, z) > 0.5 ? p.forest : p.grass;
}
