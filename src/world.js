import * as THREE from 'three';
import { ImprovedNoise } from 'three/examples/jsm/math/ImprovedNoise.js';
import { rand, setSeed } from './rng.js';

// Terrain shape, colours and the height function everything else samples.

export const ISLAND_RADIUS = 60;
export const TERRAIN_SIZE = 170; // the terrain mesh spans ±85 on X and Z
export const SEABED_Y = -3.55; // where the terrain flattens out to, offshore

const noise = new ImprovedNoise();
let offset = 0; // where in the (fixed) noise field this island is sampled from

// Start a new island. Call before building anything else for it.
export function useSeed(seed) {
  setSeed(seed);
  offset = rand() * 1000;
}

export const smoothstep = (a, b, x) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function heightAt(x, z) {
  const d = Math.hypot(x, z) / ISLAND_RADIUS;
  let n = 0, amp = 1, freq = 0.035;
  for (let i = 0; i < 4; i++) {
    n += noise.noise(x * freq + offset, z * freq + offset, offset * 0.5) * amp;
    amp *= 0.5;
    freq *= 2;
  }
  const falloff = 1 - smoothstep(0.25, 1.0, d);
  return (n * 0.5 + 0.5) * 16 * falloff + falloff * 5 - 3.5;
}

export function slopeAt(x, z) {
  const e = 0.8;
  return Math.hypot(heightAt(x + e, z) - heightAt(x - e, z), heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
}

export const COLORS = {
  seabed: new THREE.Color(0xc2a66b),
  sand: new THREE.Color(0xf0d999),
  grass: new THREE.Color(0x7cc04f),
  forest: new THREE.Color(0x4f8f3a),
  rock: new THREE.Color(0x8b8378),
  snow: new THREE.Color(0xf6f8fb),
};

function colorForHeight(h) {
  if (h < 0) return COLORS.seabed;
  if (h < 1.2) return COLORS.sand;
  if (h < 5) return COLORS.grass;
  if (h < 9.5) return COLORS.forest;
  if (h < 13) return COLORS.rock;
  return COLORS.snow;
}

const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });

export function buildTerrain() {
  let geo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, 90, 90);
  geo.rotateX(-Math.PI / 2);
  geo = geo.toNonIndexed(); // each triangle gets its own vertices -> flat faces

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  }

  // one colour per triangle, picked from its average height
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i += 3) {
    const avg = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
    c.copy(colorForHeight(avg)).offsetHSL(0, 0, (rand() - 0.5) * 0.04);
    for (let k = 0; k < 3; k++) colors.set([c.r, c.g, c.b], (i + k) * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, terrainMat);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

// A small float texture of terrain heights, so shaders can tell how deep the water is.
export function buildHeightTexture(size = 256) {
  const data = new Uint16Array(size * size);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = ((i + 0.5) / size - 0.5) * TERRAIN_SIZE;
      const z = ((j + 0.5) / size - 0.5) * TERRAIN_SIZE;
      data[j * size + i] = THREE.DataUtils.toHalfFloat(heightAt(x, z));
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RedFormat, THREE.HalfFloatType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}
