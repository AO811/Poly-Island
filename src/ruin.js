import * as THREE from 'three';
import { heightAt } from './world.js';
import { makeGlow } from './lantern.js';
import { TOWER } from './landmarks.js';

// The ruined tower's interactive side: climb up from the doorway (like the lighthouse) and
// light the old signal beacon on top. Once lit, it burns for the rest of the visit and can be
// seen from far out at sea after dark: a light to steer home by.

const iron = new THREE.MeshStandardMaterial({ color: 0x2e2a27, flatShading: true, metalness: 0.4, roughness: 0.6 });
const logMat = new THREE.MeshStandardMaterial({ color: 0x5a3b22, flatShading: true });
const charMat = new THREE.MeshStandardMaterial({ color: 0x2a211b, flatShading: true });

const STAND_IN = 0.6; // keep clear of the brazier
const STAND_OUT = 1.75; // inside the parapet

export function createRuin(site) {
  const baseY = heightAt(site.x, site.z) - 0.15; // as landmarks.js sets the model
  const topY = baseY + TOWER.top;
  const out = { x: Math.sin(site.rot), z: Math.cos(site.rot) }; // the doorway's direction
  const door = { x: site.x + out.x * TOWER.door, z: site.z + out.z * TOWER.door };

  const group = new THREE.Group();
  group.position.set(site.x, topY, site.z);
  group.rotation.y = site.rot;

  // Brazier: three legs, an iron bowl and a stack of logs.
  const brazier = new THREE.Group();
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.75, 4), iron);
    leg.position.set(Math.cos(a) * 0.3, 0.37, Math.sin(a) * 0.3);
    leg.rotation.set(Math.sin(a) * 0.18, 0, -Math.cos(a) * 0.18);
    brazier.add(leg);
  }
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.28, 0.32, 8, 1, true), iron);
  bowl.material = iron.clone();
  bowl.material.side = THREE.DoubleSide;
  bowl.position.y = 0.86;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.04, 4, 8).rotateX(Math.PI / 2), iron);
  rim.position.y = 1.02;
  const ashBed = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.05, 8), charMat);
  ashBed.position.y = 0.82;
  brazier.add(bowl, rim, ashBed);
  for (let k = 0; k < 4; k++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.62, 5), logMat);
    log.rotation.set(Math.PI / 2 - 0.35, (k / 4) * Math.PI * 2, 0);
    log.position.set(Math.cos((k / 4) * Math.PI * 2) * 0.1, 1.0, Math.sin((k / 4) * Math.PI * 2) * 0.1);
    brazier.add(log);
  }
  group.add(brazier);

  // Fire: layered cones that flicker, a light, a close glow and a wide halo for distance.
  const flames = new THREE.Group();
  flames.position.y = 0.92;
  const flameParts = [
    [0.3, 0.6, 0xff5a14, 0],
    [0.21, 0.78, 0xff9a2a, 0.9],
    [0.11, 0.5, 0xffe07a, 2.1],
  ].map(([r, h, color, phase]) => {
    const m = new THREE.Mesh(
      new THREE.ConeGeometry(r, h, 6).translate(0, h / 2, 0),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92, depthWrite: false })
    );
    m.userData.phase = phase;
    flames.add(m);
    return m;
  });
  flames.visible = false;
  const light = new THREE.PointLight(0xff9a3c, 0, 34, 1.5);
  light.position.y = 1.4;
  const glow = makeGlow(0xffa040, 2.6);
  glow.position.y = 1.25;
  const halo = makeGlow(0xff9038, 16); // only from a distance: it would fill the view up close
  halo.position.y = 1.4;
  group.add(flames, light, glow, halo);

  group.traverse((o) => {
    if (!o.isMesh) return;
    o.userData.ownsGeometry = true;
    if (!flameParts.includes(o)) o.castShadow = o.receiveShadow = true;
  });

  let lit = false;
  let night = 0;
  const dist = (x, z) => Math.hypot(x - site.x, z - site.z);

  const ruin = {
    group,
    lit: () => lit,
    light() {
      lit = true;
      flames.visible = true;
    },
    nearDoor: (x, z) => Math.hypot(x - door.x, z - door.z) < 2.0,
    // Standing on the walkway, on the doorway side, looking across the beacon.
    topStart: {
      x: site.x + out.x * 1.55,
      z: site.z + out.z * 1.55,
      lookX: site.x - out.x * 30,
      lookZ: site.z - out.z * 30,
    },
    perch: {
      label: 'Up the ruined tower',
      surface: 'rock',
      y: topY,
      contains: (x, z) => {
        const d = dist(x, z);
        return d > STAND_IN && d < STAND_OUT;
      },
      exit: {
        x: door.x + out.x * 1.4,
        z: door.z + out.z * 1.4,
        lookX: site.x + out.x * 40,
        lookZ: site.z + out.z * 40,
      },
    },
    setNight(n) {
      night = n;
    },
    // viewer: the camera position, so the far-off halo can fade out as you come close.
    update(t, viewer) {
      if (!lit) {
        light.intensity = 0;
        glow.material.opacity = 0;
        halo.material.opacity = 0;
        return;
      }
      const flicker = 1 + Math.sin(t * 17) * 0.07 + Math.sin(t * 9.3 + 1) * 0.06;
      for (const f of flameParts) {
        const p = f.userData.phase;
        f.scale.set(1 + Math.sin(t * 11 + p) * 0.08, 1 + Math.sin(t * 13.7 + p * 2) * 0.16, 1);
        f.rotation.y = t * 0.8 + p;
      }
      light.intensity = (5 + 40 * night) * flicker;
      glow.material.opacity = (0.45 + 0.5 * night) * flicker;
      const far = viewer ? Math.hypot(viewer.x - site.x, viewer.z - site.z) : Infinity;
      halo.material.opacity = 0.75 * night * THREE.MathUtils.smoothstep(far, 10, 40);
    },
  };
  ruin.perch.beacon = ruin;
  return ruin;
}
