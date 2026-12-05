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
  const arrowMaterial = new THREE.MeshBasicMaterial({
    color: 0xc3f3ff,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
  });
  const markers = [];
  const rings = [];
  for (const zone of zones) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(zone.radius - 0.35, zone.radius, 64), ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(zone.x, 0.85, zone.z);
    ring.userData.ownsGeometry = true;
    group.add(ring);
    rings.push({ mesh: ring, zone });

    for (const [ox, oz] of [
      [-12, -8],
      [0, -13],
      [12, -8],
      [-8, 9],
      [8, 9],
    ]) {
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.8, 3), arrowMaterial);
      arrow.geometry.rotateX(Math.PI / 2);
      arrow.position.set(zone.x + ox, 1, zone.z + oz);
      arrow.userData.ownsGeometry = true;
      group.add(arrow);
      markers.push({ arrow, zone });
    }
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

  function update(t) {
    for (const { arrow, zone } of markers) {
      const flow = directionAt(zone, t);
      arrow.rotation.y = Math.atan2(flow.x, flow.z);
      arrow.position.y = waveHeight(arrow.position.x, arrow.position.z, t) + 0.2;
    }
    for (const { mesh, zone } of rings) {
      mesh.position.y = waveHeight(zone.x, zone.z, t) + 0.15;
    }
  }

  return { group, zones, sample, update };
}
