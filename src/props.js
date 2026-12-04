import * as THREE from 'three';
import { rand } from './rng.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { heightAt, slopeAt } from './world.js';

// Trees and rocks. Each kind is merged into one geometry (with vertex colours)
// and drawn as a single InstancedMesh, so thousands cost a handful of draw calls.

// How many of each to place on an island of the main island's size; smaller islands get
// proportionally fewer (by area), and their own mix (see ISLAND_MIX).
export const PINE_COUNT = 1000;
export const PALM_COUNT = 160;
export const ROCK_COUNT = 320;
const ISLAND_MIX = {
  'Poly Island': { pine: 1, palm: 1, rock: 1 },
  'Far Isle': { pine: 0.25, palm: 3, rock: 0.6 }, // sandy and palm-covered
};

// Bake a little hierarchy of meshes into one geometry, keeping each part's colour.
function bake(group) {
  group.updateMatrixWorld(true);
  const parts = [];
  group.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    const c = o.material.color;
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(g);
  });
  return mergeGeometries(parts);
}

const m = (color) => new THREE.MeshBasicMaterial({ color });

function pineGeometry() {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 1.6, 5), m(0x7a5232));
  trunk.position.y = 0.8;
  g.add(trunk);
  [
    [1.6, 2.4],
    [1.25, 2.0],
    [0.85, 1.6],
  ].forEach(([r, h], i) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), m(0x2f6b3a));
    cone.position.y = 2.2 + i * 1.1;
    cone.rotation.y = i * 0.7;
    g.add(cone);
  });
  return bake(g);
}

function palmGeometry() {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 3.2, 5), m(0x7a5232));
  trunk.position.y = 1.6;
  trunk.rotation.z = 0.15;
  g.add(trunk);
  const top = new THREE.Group();
  top.position.set(-0.45, 3.2, 0);
  g.add(top);
  for (let i = 0; i < 6; i++) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2.6, 3), m(0x5fae3e));
    leaf.scale.set(1, 1, 0.25);
    leaf.rotation.order = 'YXZ';
    leaf.rotation.y = (i / 6) * Math.PI * 2;
    leaf.rotation.x = Math.PI / 2 + 0.35; // droop outward
    leaf.translateY(1.1);
    top.add(leaf);
  }
  return bake(g);
}

function rockGeometry() {
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), m(0x9a948c));
  return bake(rock);
}

const GEOMETRIES = { pine: pineGeometry(), palm: palmGeometry(), rock: rockGeometry() };

// ---- Swaying in the wind ----
// Shared by every tree; main.js updates them each frame from the same wind the boat feels.
export const swayUniforms = {
  uTime: { value: 0 },
  uWind: { value: new THREE.Vector2() }, // direction the wind blows towards, scaled by strength
};

// Bend each vertex after the instance transform, so the push is in world space
// (every tree leans the same way) while the height used is the tree's own.
function addSway(material) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, swayUniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform vec2 uWind;`
      )
      .replace(
        '#include <project_vertex>',
        `
        vec4 mvPosition = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        float bendH = max(transformed.y - 0.6, 0.0);   // trunk base stays put
        float phase = mvPosition.x * 0.21 + mvPosition.z * 0.17; // neighbours out of step
        float gust = 0.65 + 0.35 * sin(uTime * 1.3 + phase);
        float flutter = sin(uTime * 4.0 + phase * 3.0 + transformed.y) * 0.25;
        mvPosition.xz += uWind * bendH * bendH * 0.012 * (gust + flutter * 0.3);
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`
      );
  };
  return material;
}

const treeMat = addSway(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.9,
    side: THREE.DoubleSide, // palm leaves are flat
  })
);
// Shadows are drawn with a separate depth material: give it the same sway so they move too.
const treeDepthMat = addSway(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });

// Spatial hash so walkers can bump into trunks cheaply.
// Every obstacle is kept, even for trees that aren't drawn at lower quality, so
// placement (which must not depend on quality) can still see them all; only drawn
// ones block walking.
export class Obstacles {
  constructor(cell = 4) {
    this.cell = cell;
    this.map = new Map();
  }
  key(ix, iz) {
    return (ix * 73856093) ^ (iz * 19349663);
  }
  add(x, z, r, solid = true) {
    const k = this.key(Math.floor(x / this.cell), Math.floor(z / this.cell));
    if (!this.map.has(k)) this.map.set(k, []);
    this.map.get(k).push({ x, z, r, solid });
  }
  // Push a circle at (p.x, p.z) out of any solid obstacle it overlaps. Mutates p.
  resolve(p, radius) {
    const cx = Math.floor(p.x / this.cell),
      cz = Math.floor(p.z / this.cell);
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        const list = this.map.get(this.key(cx + dx, cz + dz));
        if (!list) continue;
        for (const o of list) {
          if (!o.solid) continue;
          const ox = p.x - o.x,
            oz = p.z - o.z;
          const d = Math.hypot(ox, oz),
            min = o.r + radius;
          if (d < min && d > 1e-5) {
            p.x = o.x + (ox / d) * min;
            p.z = o.z + (oz / d) * min;
          }
        }
      }
  }
  // Is anything (drawn or not) within radius of (x, z)?
  near(x, z, radius) {
    const cx = Math.floor(x / this.cell),
      cz = Math.floor(z / this.cell);
    const reach = Math.ceil((radius + 2) / this.cell);
    for (let dx = -reach; dx <= reach; dx++)
      for (let dz = -reach; dz <= reach; dz++) {
        const list = this.map.get(this.key(cx + dx, cz + dz));
        if (list && list.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + radius)) return true;
      }
    return false;
  }
}

// Draw only a fraction of the placements, picked evenly (golden-ratio spacing),
// so lower quality thins the forest uniformly instead of leaving bald patches.
const keep = (i, density) => density >= 1 || (i * 0.6180339887) % 1 < density;

function instanced(kind, placements, castShadow) {
  const sways = kind !== 'rock';
  const mesh = new THREE.InstancedMesh(GEOMETRIES[kind], sways ? treeMat : rockMat, Math.max(1, placements.length));
  mesh.count = placements.length;
  if (sways) mesh.customDepthMaterial = treeDepthMat;
  const mat = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const col = new THREE.Color();
  placements.forEach((p, i) => {
    q.setFromAxisAngle(up, p.rot);
    if (p.tilt) q.multiply(new THREE.Quaternion().setFromEuler(p.tilt));
    mat.compose(pos.set(p.x, p.y, p.z), q, scl.set(p.sx, p.sy, p.sz));
    mesh.setMatrixAt(i, mat);
    mesh.setColorAt(i, col.setRGB(p.tint[0], p.tint[1], p.tint[2]));
  });
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  return mesh;
}

// Scatter trees and rocks over one island.
// avoid(x, z) -> true for spots that must stay clear (the jetty, the lighthouse...).
// density (0..1) and shadows come from the quality setting and only affect drawing.
export function scatterProps(isl, { obstacles, avoid = () => false, density = 1, shadows = true }) {
  const mix = ISLAND_MIX[isl.name] ?? ISLAND_MIX['Poly Island'];
  const area = (isl.r / 60) ** 2;
  const target = (n, m) => Math.round(n * m * area);
  const lists = { pine: [], palm: [], rock: [] };

  const place = (kind, count, accept, make, attempts) => {
    const list = lists[kind];
    for (let i = 0; i < attempts && list.length < count; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * isl.r;
      const x = isl.x + Math.cos(a) * r,
        z = isl.z + Math.sin(a) * r;
      const h = heightAt(x, z);
      if (!accept(h, x, z) || avoid(x, z)) continue;
      const p = make(x, h, z);
      const v = 0.85 + rand() * 0.25;
      p.tint = [v, v + (rand() - 0.5) * 0.12, v];
      p.drawn = keep(list.length, density);
      list.push(p);
      obstacles.add(x, z, p.radius, p.drawn);
    }
  };

  const pines = target(PINE_COUNT, mix.pine);
  const palms = target(PALM_COUNT, mix.palm);
  const rocks = target(ROCK_COUNT, mix.rock);

  place(
    'pine',
    pines,
    (h, x, z) => h > 1.5 && h < 10 && slopeAt(x, z) < 1.0,
    (x, h, z) => {
      const s = 0.6 + rand() * 0.7;
      return { x, y: h - 0.1, z, rot: rand() * 6.3, sx: s, sy: s * (0.85 + rand() * 0.3), sz: s, radius: 0.35 * s };
    },
    pines * 12
  );

  place(
    'palm',
    palms,
    (h) => h > 0.9 && h < 2.2, // above the high-tide line
    (x, h, z) => {
      const s = 0.8 + rand() * 0.5;
      return { x, y: h - 0.1, z, rot: rand() * 6.3, sx: s, sy: s, sz: s, radius: 0.25 * s };
    },
    palms * 40
  );

  place(
    'rock',
    rocks,
    (h) => h > -0.5 && h < 13,
    (x, h, z) => ({
      x,
      y: h - 0.1,
      z,
      rot: rand() * 6.3,
      tilt: new THREE.Euler(rand() * 3, 0, rand() * 3),
      sx: 0.5 + rand(),
      sy: 0.4 + rand() * 0.6,
      sz: 0.5 + rand(),
      radius: 0.8,
    }),
    rocks * 10
  );

  const group = new THREE.Group();
  for (const kind of ['pine', 'palm', 'rock']) {
    group.add(
      instanced(
        kind,
        lists[kind].filter((p) => p.drawn),
        shadows || kind === 'rock'
      )
    );
  }
  return group;
}

// A stone cairn with a flag on the far isle's highest point: something to sail towards.
const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8d877e, flatShading: true });
const flagMat = new THREE.MeshStandardMaterial({ color: 0xd6402f, side: THREE.DoubleSide, flatShading: true });
export function makeCairn(isl, obstacles) {
  // Highest point on a coarse grid over the island.
  let best = { x: isl.x, z: isl.z, h: -Infinity };
  for (let i = -8; i <= 8; i++)
    for (let j = -8; j <= 8; j++) {
      const x = isl.x + (i / 8) * isl.r * 0.7,
        z = isl.z + (j / 8) * isl.r * 0.7;
      const h = heightAt(x, z);
      if (h > best.h) best = { x, z, h };
    }
  const g = new THREE.Group();
  g.position.set(best.x, best.h - 0.2, best.z);
  const sizes = [1.1, 0.85, 0.65, 0.45];
  let y = 0;
  sizes.forEach((s, i) => {
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), stoneMat);
    stone.scale.y = 0.6;
    stone.position.set((rand() - 0.5) * 0.2, y + s * 0.5, (rand() - 0.5) * 0.2);
    stone.rotation.y = i;
    y += s * 0.9;
    g.add(stone);
  });
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.06, 4, 5),
    new THREE.MeshStandardMaterial({ color: 0x5e4128 })
  );
  pole.position.y = y + 1.8;
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.8).translate(0.7, 0, 0), flagMat);
  flag.position.y = y + 3.3;
  g.add(pole, flag);
  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      o.userData.ownsGeometry = true;
    }
  });
  g.userData.flag = flag;
  obstacles.add(best.x, best.z, 1.2);
  return g;
}
