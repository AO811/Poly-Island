import * as THREE from 'three';
import { heightAt, slopeAt } from './world.js';
import { makeGlow } from './lantern.js';

// A striped lighthouse on a headland. Walk up to it and climb to the gallery for a view;
// at night its lamp lights up and a beam sweeps the sea.

const TOWER_HEIGHT = 13;
const BASE_RADIUS = 1.9;
const GALLERY_INNER = 1.5;
const GALLERY_OUTER = 2.3;

const white = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, flatShading: true });
const red = new THREE.MeshStandardMaterial({ color: 0xc8372d, flatShading: true });
const dark = new THREE.MeshStandardMaterial({ color: 0x2d2d33, flatShading: true, metalness: 0.3 });

// Vertical gradient for the beam's alpha: the cone's UV v runs from 0 (far end) to 1 (tip).
function beamFade() {
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, '#fff');
  grad.addColorStop(0.5, '#555');
  grad.addColorStop(1, '#000');
  g.fillStyle = grad;
  g.fillRect(0, 0, 1, 64);
  return new THREE.CanvasTexture(c);
}

// A spot near the shore, high enough to be seen, ideally opposite the jetty.
function findSite(avoidAngle) {
  let best = null;
  for (let k = 0; k < 64; k++) {
    const a = (k / 64) * Math.PI * 2;
    const cx = Math.cos(a),
      sz = Math.sin(a);
    let shore = -1;
    for (let r = 95; r > 5; r -= 0.5)
      if (heightAt(cx * r, sz * r) > 0.6) {
        shore = r;
        break;
      }
    if (shore < 12) continue;
    for (let back = 4; back <= 14; back += 2) {
      const r = shore - back;
      const x = cx * r,
        z = sz * r,
        h = heightAt(x, z);
      if (h < 1.5 || h > 9 || slopeAt(x, z) > 0.7) continue;
      const apart = Math.abs(Math.atan2(Math.sin(a - avoidAngle), Math.cos(a - avoidAngle))); // 0..π
      const score = apart * 2 + h * 0.15 - back * 0.05;
      if (!best || score > best.score) best = { x, z, score, angle: a };
      break;
    }
  }
  return best ?? { x: 30, z: 0, angle: 0 };
}

export function createLighthouse(jettyAngle) {
  const site = findSite(jettyAngle);
  // Sink the base to the lowest ground under the footprint, so it never floats.
  let baseY = Infinity;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    baseY = Math.min(baseY, heightAt(site.x + Math.cos(a) * BASE_RADIUS, site.z + Math.sin(a) * BASE_RADIUS));
  }
  baseY -= 0.3;

  const group = new THREE.Group();
  group.position.set(site.x, baseY, site.z);

  // Tower in alternating bands, tapering as it rises.
  const bands = 5;
  for (let i = 0; i < bands; i++) {
    const h = TOWER_HEIGHT / bands;
    const r0 = THREE.MathUtils.lerp(BASE_RADIUS, 1.3, i / bands);
    const r1 = THREE.MathUtils.lerp(BASE_RADIUS, 1.3, (i + 1) / bands);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, h, 10), i % 2 ? red : white);
    band.position.y = h * i + h / 2;
    group.add(band);
  }

  // Door, facing out to sea.
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.7, 0.3), dark);
  const out = new THREE.Vector2(Math.cos(site.angle), Math.sin(site.angle));
  door.position.set(out.x * (BASE_RADIUS - 0.05), 0.3 + 0.85, out.y * (BASE_RADIUS - 0.05));
  door.lookAt(out.x * 10, door.position.y, out.y * 10);
  group.add(door);

  // Gallery: platform + railing.
  const galleryY = TOWER_HEIGHT;
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(GALLERY_OUTER + 0.1, GALLERY_OUTER, 0.25, 14), dark);
  deck.position.y = galleryY - 0.12;
  group.add(deck);
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1, 4), dark);
    post.position.set(Math.cos(a) * GALLERY_OUTER, galleryY + 0.5, Math.sin(a) * GALLERY_OUTER);
    group.add(post);
  }
  const rail = new THREE.Mesh(new THREE.TorusGeometry(GALLERY_OUTER, 0.05, 4, 20).rotateX(Math.PI / 2), dark);
  rail.position.y = galleryY + 1;
  group.add(rail);

  // Lamp room and roof.
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: 0xffc04a,
    emissiveIntensity: 0.1,
    transparent: true,
    opacity: 0.75,
    flatShading: true,
  });
  const lampRoom = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 1.5, 8), glassMat);
  lampRoom.position.y = galleryY + 0.75;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.35, 1.2, 8), red);
  roof.position.y = galleryY + 2.1;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 4), dark);
  knob.position.y = galleryY + 2.8;
  group.add(lampRoom, roof, knob);

  group.traverse((o) => {
    if (o.isMesh && o !== lampRoom) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  // The lamp: a light, a glow, and two beams sweeping round.
  const lampY = galleryY + 0.75;
  const light = new THREE.PointLight(0xffd27a, 0, 45, 1.4);
  light.position.y = lampY;
  const glow = makeGlow(0xffd27a, 7);
  glow.position.y = lampY;
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffe2a0,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    alphaMap: beamFade(), // bright at the lamp, fading to nothing at the far end
  });
  // A cone lying along +X with its tip at the lamp.
  const beamGeo = new THREE.ConeGeometry(4, 60, 16, 1, true).translate(0, -30, 0).rotateZ(Math.PI / 2);
  const beams = new THREE.Group();
  beams.position.y = lampY;
  const b1 = new THREE.Mesh(beamGeo, beamMat);
  const b2 = new THREE.Mesh(beamGeo, beamMat);
  b2.rotation.y = Math.PI;
  beams.add(b1, b2);
  group.add(light, glow, beams);

  const toLocal = (x, z) => Math.hypot(x - site.x, z - site.z);

  return {
    group,
    x: site.x,
    z: site.z,
    radius: BASE_RADIUS,
    galleryY: baseY + galleryY,
    // Standing spot on the gallery, on the landward side, looking across the island.
    galleryStart: {
      x: site.x - out.x * 1.9,
      z: site.z - out.y * 1.9,
      lookX: 0,
      lookZ: 0,
    },
    // Where you end up after climbing down: just outside the door.
    doorStep: {
      x: site.x + out.x * (BASE_RADIUS + 1.2),
      z: site.z + out.y * (BASE_RADIUS + 1.2),
      lookX: site.x + out.x * 30,
      lookZ: site.z + out.y * 30,
    },
    onGallery(x, z) {
      const d = toLocal(x, z);
      return d > GALLERY_INNER && d < GALLERY_OUTER - 0.2;
    },
    nearDoor(x, z) {
      return toLocal(x, z) < BASE_RADIUS + 2.2;
    },
    setNight(n) {
      light.intensity = 60 * n;
      glow.material.opacity = n;
      glassMat.emissiveIntensity = 0.1 + 3 * n;
      beamMat.opacity = 0.2 * n;
      beams.visible = n > 0.02;
    },
    update(t) {
      beams.rotation.y = t * 0.6;
    },
  };
}
