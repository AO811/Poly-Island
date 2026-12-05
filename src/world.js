import * as THREE from 'three';
import { ImprovedNoise } from 'three/examples/jsm/math/ImprovedNoise.js';
import { rand, setSeed } from './rng.js';
import { STYLE_LEGACY, STYLE_LATEST, planShape, shapedHeight, shapedColor, ISLAND_TYPES } from './islands.js';

// The shape of the world: a main island at the centre, a smaller far isle out to sea,
// and sandbars that only show at low tide. heightAt() is what everything else samples.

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
  for (const isl of islands) h = Math.max(h, islandHeight(isl, x, z));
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
}

export const COLORS = {
  seabed: new THREE.Color(0xc2a66b),
  sand: new THREE.Color(0xf0d999),
  grass: new THREE.Color(0x7cc04f),
  forest: new THREE.Color(0x4f8f3a),
  rock: new THREE.Color(0x8b8378),
  snow: new THREE.Color(0xf6f8fb),
};

// The colour of the ground at (x, z), height h. steep: a slope too steep for plants.
export function groundColor(x, z, h, steep = false) {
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
