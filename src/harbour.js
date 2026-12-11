import * as THREE from 'three';
import { heightAt, slopeAt } from './world.js';
import { makeGlow } from './lantern.js';

// Harbour lights (style 4): a small white light tower on the shore of each of the
// archipelago's islands, on the side facing the main island. At night its lamp glows, so
// you can pick out each island from the sea and steer between them.
// No random draws: placing them never moves anything else in the world.

const RADIUS = 0.75;
const HEIGHT = 4.2;

const white = new THREE.MeshStandardMaterial({ color: 0xf2efe8, flatShading: true });
const red = new THREE.MeshStandardMaterial({ color: 0xc23a2e, flatShading: true });
const stone = new THREE.MeshStandardMaterial({ color: 0x8a847a, flatShading: true });
const dark = new THREE.MeshStandardMaterial({ color: 0x2d2d33, flatShading: true, metalness: 0.3 });

// A dry, fairly flat spot just in from the shore, as close as possible to facing home.
// avoid(x, z): true where something else (a landmark) already stands.
function findSpot(isl, avoid) {
  const home = Math.atan2(-isl.z, -isl.x);
  for (let k = 0; k < 40; k++) {
    // Try straight towards home first, then fan out either side.
    const a = home + Math.ceil(k / 2) * 0.16 * (k % 2 ? 1 : -1);
    const cx = Math.cos(a),
      sz = Math.sin(a);
    let shore = -1;
    for (let r = isl.r; r > 2; r -= 0.5)
      if (heightAt(isl.x + cx * r, isl.z + sz * r) > 1.3) {
        shore = r;
        break;
      }
    if (shore < 0) continue;
    for (let back = 1.5; back <= 9; back += 1.5) {
      const x = isl.x + cx * (shore - back),
        z = isl.z + sz * (shore - back);
      const h = heightAt(x, z);
      if (h < 1.3 || h > 6 || slopeAt(x, z) > 0.8 || avoid(x, z)) continue;
      return { x, z, facing: a };
    }
  }
  return null;
}

// islands: the world's islands; avoid(x, z) as above. Returns { group, lights, setNight, update }.
export function createHarbourLights(islands, avoid = () => false) {
  const group = new THREE.Group();
  const lights = [];
  const lampMats = [];
  const glows = [];

  for (const isl of islands) {
    if (!isl.archipelago) continue;
    const spot = findSpot(isl, avoid);
    if (!spot) continue;
    // Sink the base to the lowest ground around it, so it never floats on a slope.
    let y = Infinity;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      y = Math.min(y, heightAt(spot.x + Math.cos(a) * RADIUS, spot.z + Math.sin(a) * RADIUS));
    }
    const tower = new THREE.Group();
    tower.position.set(spot.x, y - 0.2, spot.z);

    const add = (geometry, material, py) => {
      const m = new THREE.Mesh(geometry, material);
      m.position.y = py;
      m.castShadow = m.receiveShadow = true;
      m.userData.ownsGeometry = true;
      tower.add(m);
      return m;
    };
    add(new THREE.CylinderGeometry(RADIUS + 0.25, RADIUS + 0.35, 0.6, 8), stone, 0.3);
    add(new THREE.CylinderGeometry(RADIUS * 0.7, RADIUS, HEIGHT * 0.5, 8), white, 0.6 + HEIGHT * 0.25);
    add(new THREE.CylinderGeometry(RADIUS * 0.55, RADIUS * 0.7, HEIGHT * 0.25, 8), red, 0.6 + HEIGHT * 0.625);
    add(new THREE.CylinderGeometry(RADIUS * 0.45, RADIUS * 0.55, HEIGHT * 0.25, 8), white, 0.6 + HEIGHT * 0.875);
    const top = 0.6 + HEIGHT;
    add(new THREE.CylinderGeometry(RADIUS * 0.75, RADIUS * 0.75, 0.1, 8), dark, top + 0.05);
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfff1c4,
      emissive: 0xffc04a,
      emissiveIntensity: 0.15,
      flatShading: true,
    });
    lampMats.push(lampMat);
    add(new THREE.CylinderGeometry(0.32, 0.32, 0.55, 6), lampMat, top + 0.38);
    add(new THREE.ConeGeometry(0.48, 0.5, 6), red, top + 0.9);
    const glow = makeGlow(0xffd27a, 5);
    glow.position.y = top + 0.4;
    tower.add(glow);
    glows.push(glow);

    group.add(tower);
    lights.push({ x: spot.x, z: spot.z, radius: RADIUS + 0.35, island: isl.name, name: `the ${isl.name} light` });
  }

  return {
    group,
    lights,
    // n: 0 by day .. 1 at night. A slow pulse, each light a little out of step with the others.
    setNight(n, t = 0) {
      lampMats.forEach((m, i) => {
        const pulse = 0.75 + 0.25 * Math.sin(t * 1.6 + i * 2.1);
        m.emissiveIntensity = 0.15 + 2.6 * n * pulse;
        glows[i].material.opacity = 0.95 * n * pulse;
      });
    },
  };
}
