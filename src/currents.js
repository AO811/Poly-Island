import * as THREE from 'three';
import { waveHeight } from './water.js';

const smoothstep = (x) => {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};

function directionAt(zone, t) {
  const angle = zone.angle + Math.sin(t * 0.018 + zone.phase) * 0.12;
  const strength = zone.strength * (0.85 + 0.15 * Math.sin(t * 0.012 + zone.phase));
  return { x: Math.sin(angle) * strength, z: Math.cos(angle) * strength };
}

const STREAKS_PER_ZONE = 26;

// Shared by every world, so regenerating the islands doesn't leak GPU memory.
let sharedGeometry = null;
let sharedMaterial = null;

// A flat 1 m long strip lying on the water, pointing along +z.
function streakGeometry() {
  if (!sharedGeometry) sharedGeometry = new THREE.PlaneGeometry(0.28, 1).rotateX(-Math.PI / 2);
  return sharedGeometry;
}

// A soft white dash, tapered at both ends. Additive, so the per-streak colour fades it out.
function streakMaterial() {
  if (sharedMaterial) return sharedMaterial;
  sharedMaterial = new THREE.MeshBasicMaterial({
    color: 0xd8f6ff,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  if (typeof document === 'undefined') return sharedMaterial; // unit tests run without a DOM
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 64;
  const g = c.getContext('2d');
  const across = g.createLinearGradient(0, 0, 16, 0);
  across.addColorStop(0, 'rgba(255,255,255,0)');
  across.addColorStop(0.5, 'rgba(255,255,255,1)');
  across.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = across;
  g.fillRect(0, 0, 16, 64);
  g.globalCompositeOperation = 'destination-in';
  const along = g.createLinearGradient(0, 0, 0, 64);
  along.addColorStop(0, 'rgba(0,0,0,0)');
  along.addColorStop(0.3, 'rgba(0,0,0,1)');
  along.addColorStop(0.75, 'rgba(0,0,0,1)');
  along.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = along;
  g.fillRect(0, 0, 16, 64);
  sharedMaterial.map = new THREE.CanvasTexture(c);
  return sharedMaterial;
}

export function createCurrentField(seed, islands) {
  const main = islands[0];
  const far = islands[1];
  const dx = far.x - main.x;
  const dz = far.z - main.z;
  const length = Math.hypot(dx, dz) || 1;
  const ux = dx / length;
  const uz = dz / length;
  const px = -uz;
  const pz = ux;
  const seedOffset = ((seed % 997) / 997) * 0.12;
  const zones = [
    {
      x: main.x + dx * 0.5 + px * 40,
      z: main.z + dz * 0.5 + pz * 40,
      radius: 30,
      angle: Math.atan2(ux, uz),
      angleX: ux,
      angleZ: uz,
      strength: 2.4,
      phase: seedOffset,
    },
    {
      x: main.x + dx * 0.5 - px * 40,
      z: main.z + dz * 0.5 - pz * 40,
      radius: 30,
      angle: Math.atan2(-ux, -uz),
      angleX: -ux,
      angleZ: -uz,
      strength: 2.4,
      phase: seedOffset + 2.1,
    },
  ];

  const group = new THREE.Group();
  const ringMaterial = new THREE.MeshBasicMaterial({
    color: 0x9fe8ff,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const rings = [];
  for (const zone of zones) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(zone.radius - 0.35, zone.radius, 64), ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(zone.x, 0.85, zone.z);
    ring.userData.ownsGeometry = true;
    group.add(ring);
    rings.push({ mesh: ring, zone });
  }

  // Foam streaks that drift across each zone with the water, so the flow can be seen moving.
  // Each lives on a chord of the circle: it appears at the upstream edge, rides the current
  // across, and fades out at the far side. Purely visual, so Math.random keeps the seeded
  // world draws untouched.
  const streaks = [];
  for (const zone of zones) {
    for (let i = 0; i < STREAKS_PER_ZONE; i++) {
      const s = { zone, u: 0, v: 0, end: 1, speed: 1, length: 1 };
      spawn(s, Math.random());
      streaks.push(s);
    }
  }
  const foam = new THREE.InstancedMesh(streakGeometry(), streakMaterial(), streaks.length);
  foam.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  foam.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(streaks.length * 3), 3);
  foam.frustumCulled = false;
  group.add(foam);

  // Put a streak on a random chord, `progress` (0..1) of the way across.
  function spawn(s, progress = 0) {
    const r = s.zone.radius * 0.92;
    s.u = (Math.random() * 2 - 1) * r * 0.85; // across the flow
    const half = Math.sqrt(r * r - s.u * s.u);
    s.end = half;
    s.v = -half + 2 * half * progress; // along the flow
    s.speed = 0.8 + Math.random() * 0.5;
    s.length = 1.6 + Math.random() * 1.8;
  }

  function sample(x, z, t) {
    let vx = 0;
    let vz = 0;
    for (const zone of zones) {
      const dx = x - zone.x;
      const dz = z - zone.z;
      const distance = Math.hypot(dx, dz);
      if (distance >= zone.radius) continue;
      const weight = 1 - smoothstep(distance / zone.radius);
      const flow = directionAt(zone, t);
      vx += flow.x * weight;
      vz += flow.z * weight;
    }
    return { x: vx, z: vz };
  }

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color();
  let lastT = null;

  function update(t) {
    const dt = lastT === null ? 0 : THREE.MathUtils.clamp(t - lastT, 0, 0.1);
    lastT = t;
    streaks.forEach((s, i) => {
      const flow = directionAt(s.zone, t);
      const strength = Math.hypot(flow.x, flow.z) || 1;
      const fx = flow.x / strength;
      const fz = flow.z / strength;
      // Slower near the edges, like the current itself (see sample()).
      const edge = 1 - smoothstep(Math.hypot(s.u, s.v) / s.zone.radius);
      s.v += strength * s.speed * (0.45 + 0.55 * edge) * dt;
      if (s.v > s.end) spawn(s);
      const x = s.zone.x + fx * s.v - fz * s.u;
      const z = s.zone.z + fz * s.v + fx * s.u;
      pos.set(x, waveHeight(x, z, t) + 0.12, z);
      q.setFromAxisAngle(up, Math.atan2(fx, fz));
      const progress = (s.v + s.end) / (2 * s.end);
      const fade = Math.sin(Math.PI * THREE.MathUtils.clamp(progress, 0, 1));
      scale.set(1, 1, s.length * (0.6 + 0.4 * fade));
      m.compose(pos, q, scale);
      foam.setMatrixAt(i, m);
      foam.setColorAt(i, tint.setScalar(0.75 * fade));
    });
    foam.instanceMatrix.needsUpdate = true;
    foam.instanceColor.needsUpdate = true;
    for (const { mesh, zone } of rings) {
      mesh.position.y = waveHeight(zone.x, zone.z, t) + 0.15;
    }
  }

  return { group, zones, sample, update };
}
