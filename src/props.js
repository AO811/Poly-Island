import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { heightAt, slopeAt, ISLAND_RADIUS } from './world.js';

// Trees and rocks. Each kind is merged into one geometry (with vertex colours)
// and drawn as a single InstancedMesh, so thousands cost a handful of draw calls.

export const PINE_COUNT = 1000;
export const PALM_COUNT = 160;
export const ROCK_COUNT = 320;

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
  [[1.6, 2.4], [1.25, 2.0], [0.85, 1.6]].forEach(([r, h], i) => {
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
const propMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });
propMat.side = THREE.DoubleSide; // palm leaves are flat

// Simple spatial hash so walkers can bump into trunks cheaply.
class Obstacles {
  constructor(cell = 4) { this.cell = cell; this.map = new Map(); }
  key(ix, iz) { return ix * 73856093 ^ iz * 19349663; }
  add(x, z, r) {
    const k = this.key(Math.floor(x / this.cell), Math.floor(z / this.cell));
    if (!this.map.has(k)) this.map.set(k, []);
    this.map.get(k).push({ x, z, r });
  }
  // Push a circle at (p.x, p.z) out of any obstacle it overlaps. Mutates p.
  resolve(p, radius) {
    const cx = Math.floor(p.x / this.cell), cz = Math.floor(p.z / this.cell);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const list = this.map.get(this.key(cx + dx, cz + dz));
      if (!list) continue;
      for (const o of list) {
        const ox = p.x - o.x, oz = p.z - o.z;
        const d = Math.hypot(ox, oz), min = o.r + radius;
        if (d < min && d > 1e-5) {
          p.x = o.x + (ox / d) * min;
          p.z = o.z + (oz / d) * min;
        }
      }
    }
  }
  near(x, z, radius) {
    const p = { x, z };
    this.resolve(p, radius);
    return p.x !== x || p.z !== z;
  }
}

function randomIslandPoint() {
  const a = Math.random() * Math.PI * 2;
  const r = Math.sqrt(Math.random()) * ISLAND_RADIUS;
  return [Math.cos(a) * r, Math.sin(a) * r];
}

function instanced(kind, placements) {
  const mesh = new THREE.InstancedMesh(GEOMETRIES[kind], propMat, placements.length);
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
    const v = 0.85 + Math.random() * 0.25;
    mesh.setColorAt(i, col.setRGB(v, v + (Math.random() - 0.5) * 0.12, v));
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// avoid(x, z) -> true for spots that must stay clear (e.g. the jetty).
export function scatterProps(avoid = () => false) {
  const obstacles = new Obstacles();
  const pines = [], palms = [], rocks = [];

  const place = (list, target, accept, make, attempts) => {
    for (let i = 0; i < attempts && list.length < target; i++) {
      const [x, z] = randomIslandPoint();
      const h = heightAt(x, z);
      if (!accept(h, x, z) || avoid(x, z)) continue;
      const p = make(x, h, z);
      list.push(p);
      obstacles.add(x, z, p.radius);
    }
  };

  place(pines, PINE_COUNT, (h, x, z) => h > 1.5 && h < 10 && slopeAt(x, z) < 1.0,
    (x, h, z) => {
      const s = 0.6 + Math.random() * 0.7;
      return { x, y: h - 0.1, z, rot: Math.random() * 6.3, sx: s, sy: s * (0.85 + Math.random() * 0.3), sz: s, radius: 0.35 * s };
    }, PINE_COUNT * 12);

  place(palms, PALM_COUNT, (h) => h > 0.3 && h < 1.6,
    (x, h, z) => {
      const s = 0.8 + Math.random() * 0.5;
      return { x, y: h - 0.1, z, rot: Math.random() * 6.3, sx: s, sy: s, sz: s, radius: 0.25 * s };
    }, PALM_COUNT * 40);

  place(rocks, ROCK_COUNT, (h) => h > -0.5 && h < 13,
    (x, h, z) => ({
      x, y: h - 0.1, z, rot: Math.random() * 6.3,
      tilt: new THREE.Euler(Math.random() * 3, 0, Math.random() * 3),
      sx: 0.5 + Math.random(), sy: 0.4 + Math.random() * 0.6, sz: 0.5 + Math.random(), radius: 0.8,
    }), ROCK_COUNT * 10);

  const group = new THREE.Group();
  group.add(instanced('pine', pines), instanced('palm', palms), instanced('rock', rocks));
  return { group, obstacles, counts: { pines: pines.length, palms: palms.length, rocks: rocks.length } };
}
