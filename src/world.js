import * as THREE from 'three';
import { ImprovedNoise } from 'three/examples/jsm/math/ImprovedNoise.js';
import { rand, setSeed } from './rng.js';
import {
  STYLE_LEGACY,
  STYLE_LATEST,
  STYLE_ARCHIPELAGO,
  planShape,
  shapedHeight,
  shapedColor,
  ISLAND_TYPES,
  ISLAND_NAMES,
} from './islands.js';

// The shape of the world: a main island at the centre, a smaller far isle out to sea,
// and sandbars that only show at low tide. From style 4, an archipelago around them: three
// more named islands (one inside a reef), sea stacks and more sandbars.
// heightAt() is what everything else samples.

export const ISLAND_RADIUS = 60; // the main island
export const SEA_FLOOR = -3.5; // terrain height away from all land
export const SEABED_Y = -3.55; // the flat seabed plane, just under SEA_FLOOR
export const WORLD_RADIUS = 280; // how far the boat may sail from the centre

const noise = new ImprovedNoise();
let islands = [];
let sandbars = [];
let style = STYLE_LATEST;

export const getIslands = () => islands;
export const getSandbars = () => sandbars;
export const getStyle = () => style;

// What kind of island the main one is ('Volcanic isle'...), or null for the legacy style.
export function islandKind() {
  const shape = islands[0]?.shape;
  return shape ? ISLAND_TYPES[shape.type].label : null;
}

export const smoothstep = (a, b, x) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Height of one island at (x, z), or SEA_FLOOR outside it.
function islandHeight(isl, x, z) {
  if (isl.shape) return shapedHeight(isl, x, z) + SEA_FLOOR;
  const lx = x - isl.x,
    lz = z - isl.z;
  const d = Math.hypot(lx, lz) / isl.r;
  if (d >= 1) return SEA_FLOOR;
  let n = 0,
    amp = 1,
    freq = isl.freq;
  for (let i = 0; i < 4; i++) {
    n += noise.noise(lx * freq + isl.off, lz * freq + isl.off, isl.off * 0.5) * amp;
    amp *= 0.5;
    freq *= 2;
  }
  const falloff = 1 - smoothstep(0.25, 1.0, d);
  return (n * 0.5 + 0.5) * isl.peak * falloff + falloff * isl.base + SEA_FLOOR;
}

// A reef: a ring of rock just awash around an island, broken by a couple of channels the
// boat can slip through. Its crest stays above the reach of the highest tide's keel.
function reefHeight(isl, x, z) {
  const { r, w, gaps, off } = isl.reef;
  const dx = x - isl.x,
    dz = z - isl.z;
  const across = Math.abs(Math.hypot(dx, dz) - r);
  if (across >= w) return SEA_FLOOR;
  const a = Math.atan2(dz, dx);
  let open = Infinity; // metres along the ring to the nearest channel
  for (const g of gaps) open = Math.min(open, Math.abs(Math.atan2(Math.sin(a - g), Math.cos(a - g))) * r);
  const channel = smoothstep(REEF_CHANNEL, REEF_CHANNEL + 4, open);
  if (channel <= 0) return SEA_FLOOR;
  const crest = Math.max(0.1, 0.4 + 0.6 * noise.noise(Math.cos(a) * 4 + off, Math.sin(a) * 4 - off, 0.7));
  return SEA_FLOOR + (crest - SEA_FLOOR) * smoothstep(0, 0.6, 1 - across / w) * channel;
}

// True on the reef's rock (for its colour).
function onReef(x, z) {
  return islands.some((i) => i.reef && Math.abs(Math.hypot(x - i.x, z - i.z) - i.reef.r) < i.reef.w * 0.8);
}

// A long, low ridge of sand: an ellipse with a flat-ish top just below mean sea level.
function sandbarHeight(b, x, z) {
  const dx = x - b.x,
    dz = z - b.z;
  const u = dx * b.cos + dz * b.sin;
  const v = -dx * b.sin + dz * b.cos;
  const e = (u / b.halfLen) ** 2 + (v / b.halfWidth) ** 2;
  if (e >= 1) return SEA_FLOOR;
  return SEA_FLOOR + (b.peak - SEA_FLOOR) * smoothstep(0, 0.6, 1 - e);
}

export function heightAt(x, z) {
  let h = SEA_FLOOR;
  for (const isl of islands) {
    h = Math.max(h, islandHeight(isl, x, z));
    if (isl.reef) h = Math.max(h, reefHeight(isl, x, z));
  }
  for (const b of sandbars) h = Math.max(h, sandbarHeight(b, x, z));
  return h;
}

export function slopeAt(x, z) {
  const e = 0.8;
  return Math.hypot(heightAt(x + e, z) - heightAt(x - e, z), heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
}

// Start a new world. Call before building anything else for it: everything is drawn
// from the seeded generator in a fixed order, so a seed always gives the same world.
// style: see islands.js. The legacy style's draws must never change, or old links break.
export function useSeed(seed, worldStyle = STYLE_LATEST) {
  setSeed(seed);
  style = worldStyle;
  islands = [
    {
      name: 'Poly Isles',
      x: 0,
      z: 0,
      r: ISLAND_RADIUS,
      size: 170,
      freq: 0.035,
      off: rand() * 1000,
      peak: 16,
      base: 5,
    },
  ];
  if (style !== STYLE_LEGACY) islands[0].shape = planShape(rand, ISLAND_RADIUS);

  // The far isle: low, sandy and palm-covered, a proper sail away.
  const a = rand() * Math.PI * 2;
  const dist = 175 + rand() * 20;
  islands.push({
    name: 'Far Isle',
    x: Math.cos(a) * dist,
    z: Math.sin(a) * dist,
    r: 34,
    size: 90,
    freq: 0.06,
    off: rand() * 1000,
    peak: 7,
    base: 4.2,
  });

  // Sandbars just off the main island's coast, roughly parallel to the shore.
  sandbars = [];
  for (let k = 0; k < 24 && sandbars.length < 2; k++) {
    const ang = rand() * Math.PI * 2;
    const r = 64 + rand() * 6;
    const x = Math.cos(ang) * r,
      z = Math.sin(ang) * r;
    const along = ang + Math.PI / 2 + (rand() - 0.5) * 0.5;
    const bar = {
      x,
      z,
      cos: Math.cos(along),
      sin: Math.sin(along),
      halfLen: 7 + rand() * 3,
      halfWidth: 2 + rand() * 0.8,
      peak: -0.15,
    };
    if (heightAt(x, z) > -2.2) continue; // only where it's otherwise open water
    if (sandbars.some((s) => Math.hypot(s.x - x, s.z - z) < 30)) continue;
    sandbars.push(bar);
  }

  // Everything above is drawn the same in every style, so style 4 only adds after it.
  if (style >= STYLE_ARCHIPELAGO) addArchipelago();
}

const REEF_CHANNEL = 6; // half-width (m) of a gap in the reef
// Nothing else within this of the centre: the jetty and lighthouse search out to 95 m.
const CLEAR_OF_MAIN = 102;
const range = (a, b) => a + rand() * (b - a);

// Somewhere for a new island of radius `reach` (terrain tile `size` across): in open sea,
// inside the sailing area and the big map, with a channel of at least `gap` metres to every
// other island, and its tile clear of theirs (overlapping seabeds would flicker).
function findIslandSpot(reach, size, minD, maxD, gap) {
  for (let tries = 0; tries < 300; tries++) {
    const a = rand() * Math.PI * 2;
    const d = range(Math.max(minD, CLEAR_OF_MAIN + reach), maxD - reach);
    const x = Math.cos(a) * d,
      z = Math.sin(a) * d;
    const clear = (i) =>
      Math.hypot(i.x - x, i.z - z) > (i.reach ?? i.r) + reach + gap &&
      Math.max(Math.abs(i.x - x), Math.abs(i.z - z)) > (i.size + size) / 2;
    if (islands.every(clear)) return { x, z };
  }
  return null;
}

// Style 4: three islands, one of each type the main island isn't, so each looks different;
// a reef around one of them; a few sea stacks; and a sandbar off each island without a reef.
function addArchipelago() {
  islands[1].charted = false; // everything but the main island starts off the map (charts.js)
  const types = Object.keys(ISLAND_TYPES).filter((k) => k !== islands[0].shape.type);
  for (let i = types.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [types[i], types[j]] = [types[j], types[i]];
  }
  const reefOn = Math.floor(rand() * types.length);
  types.forEach((type, k) => {
    const r = range(26, 36);
    const reefed = k === reefOn;
    const reach = r + (reefed ? 12 : 5);
    const size = 2 * (reach + 10);
    const spot = findIslandSpot(reach, size, 0, 236, 40);
    const names = ISLAND_NAMES[type];
    const name = names[Math.floor(rand() * names.length)];
    const shape = planShape(rand, r, type);
    if (!spot) return;
    const relief = (r / ISLAND_RADIUS) ** 0.6;
    const isl = { name, x: spot.x, z: spot.z, r, reach, size, shape, relief, archipelago: true, charted: false };
    if (reefed) {
      // One channel faces the main island, the other is somewhere round the back.
      const home = Math.atan2(-spot.z, -spot.x);
      isl.reef = { r: r + 9, w: 2.6, gaps: [home, home + Math.PI + range(-1, 1)], off: rand() * 100 };
    }
    islands.push(isl);
  });

  // Sea stacks: hazards to steer round, and somewhere for the gulls.
  for (let k = 0; k < 3; k++) {
    const r = range(6, 9.5);
    const size = 2 * (r + 9);
    const spot = findIslandSpot(r, size, 112, 228, 22);
    const shape = planShape(rand, r, 'islet');
    if (!spot) continue;
    islands.push({ name: 'Sea stack', islet: true, x: spot.x, z: spot.z, r, reach: r, size, shape, charted: false });
  }

  // A sandbar off each island without a reef, uncovered at low tide.
  for (const isl of islands.filter((i) => i.archipelago && !i.reef)) {
    for (let tries = 0; tries < 24; tries++) {
      const ang = rand() * Math.PI * 2;
      const d = isl.r + range(3, 6); // stays on the island's terrain tile
      const x = isl.x + Math.cos(ang) * d,
        z = isl.z + Math.sin(ang) * d;
      const along = ang + Math.PI / 2 + (rand() - 0.5) * 0.5;
      const halfLen = range(5, 7),
        halfWidth = range(1.8, 2.6);
      if (heightAt(x, z) > -2.2 || sandbars.some((s) => Math.hypot(s.x - x, s.z - z) < 30)) continue;
      sandbars.push({ x, z, cos: Math.cos(along), sin: Math.sin(along), halfLen, halfWidth, peak: -0.15 });
      break;
    }
  }
}

export const COLORS = {
  seabed: new THREE.Color(0xc2a66b),
  sand: new THREE.Color(0xf0d999),
  grass: new THREE.Color(0x7cc04f),
  forest: new THREE.Color(0x4f8f3a),
  rock: new THREE.Color(0x8b8378),
  snow: new THREE.Color(0xf6f8fb),
  reef: new THREE.Color(0xc4917c), // coral under the shallows
  reefTop: new THREE.Color(0x8d7d6e), // weathered rock showing above the water
};

// The colour of the ground at (x, z), height h. steep: a slope too steep for plants.
export function groundColor(x, z, h, steep = false) {
  if (h >= -0.8 && onReef(x, z)) return h > 0.2 ? COLORS.reefTop : COLORS.reef;
  if (h >= -0.8) {
    const isl = islands.find((i) => i.shape && Math.hypot(x - i.x, z - i.z) < i.r);
    if (isl) return shapedColor(isl, x, z, h, steep);
  }
  return colorForHeight(h);
}

function colorForHeight(h) {
  if (h < -0.8) return COLORS.seabed;
  if (h < 1.2) return COLORS.sand; // includes the tidal zone and sandbar tops
  if (h < 5) return COLORS.grass;
  if (h < 9.5) return COLORS.forest;
  if (h < 13) return COLORS.rock;
  return COLORS.snow;
}

const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });

// A flat-shaded terrain mesh covering one island (and any sandbars near it).
export function buildTerrain(isl) {
  const segments = Math.round(isl.size / 1.9);
  let geo = new THREE.PlaneGeometry(isl.size, isl.size, segments, segments);
  geo.rotateX(-Math.PI / 2);
  geo.translate(isl.x, 0, isl.z);
  geo = geo.toNonIndexed(); // each triangle gets its own vertices -> flat faces

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  }

  // one colour per triangle, picked from its average height
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    const avg = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
    let base;
    if (isl.shape) {
      // Steepness from the triangle's normal: cliffs and crater walls show bare rock.
      a.fromBufferAttribute(pos, i);
      b.fromBufferAttribute(pos, i + 1);
      n.fromBufferAttribute(pos, i + 2);
      n.sub(b).cross(a.sub(b)).normalize();
      const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
      const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
      base = groundColor(cx, cz, avg, Math.abs(n.y) < 0.7);
    } else base = colorForHeight(avg);
    c.copy(base).offsetHSL(0, 0, (rand() - 0.5) * 0.04);
    for (let k = 0; k < 3; k++) colors.set([c.r, c.g, c.b], (i + k) * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, terrainMat);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

// A small float texture of terrain heights over one island's square,
// so the water shader can tell how deep it is (for foam and shallows).
export function buildHeightTexture(isl, res = 256) {
  const data = new Uint16Array(res * res);
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const x = isl.x + ((i + 0.5) / res - 0.5) * isl.size;
      const z = isl.z + ((j + 0.5) / res - 0.5) * isl.size;
      data[j * res + i] = THREE.DataUtils.toHalfFloat(heightAt(x, z));
    }
  }
  const tex = new THREE.DataTexture(data, res, res, THREE.RedFormat, THREE.HalfFloatType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

// How close (x, z) is to a shoreline at this sea level: 1 right at the waterline, 0.65
// within about 10 m, 0.3 within about 22 m, 0 farther. Drives the sound of the surf.
export function shoreProximity(x, z, level) {
  const selfLand = heightAt(x, z) > level;
  for (const [r, w] of [
    [4, 1],
    [10, 0.65],
    [22, 0.3],
  ]) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      if (heightAt(x + Math.cos(a) * r, z + Math.sin(a) * r) > level !== selfLand) return w;
    }
  }
  return 0;
}
