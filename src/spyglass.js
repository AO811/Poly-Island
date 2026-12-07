import * as THREE from 'three';
import { heightAt } from './world.js';

// The spyglass: narrows the view to bring far things close, names what's in the middle of
// the lens, and is the camera for wildlife photos. On foot you aim it with your own look;
// in the boat it moves the view to the deck and you aim it by dragging.

export const ZOOM_MIN = 2;
export const ZOOM_MAX = 8;
export const SPYGLASS_RANGE = 220; // metres: how far you can make out an animal through it
export const EYE_RANGE = 40; // ... and with the naked eye
export const LENS = 0.42; // the lens's radius, as a share of the screen's shorter side (see #spyglass CSS)
const DECK_EYE = 2.6; // eye height standing in the boat

// Is the ground in the way between a and b ({ x, y, z })? Trees don't count.
export function groundBetween(a, b) {
  for (let i = 1; i < 16; i++) {
    const t = i / 16;
    const x = a.x + (b.x - a.x) * t,
      z = a.z + (b.z - a.z) * t;
    if (heightAt(x, z) > a.y + (b.y - a.y) * t + 0.2) return true;
  }
  return false;
}

// Is a tree or rock in the way? Only near the ground: a sight line more than 6 m up clears
// the treetops. The last metre or so is the subject's own spot.
export function treesBetween(obstacles, a, b) {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  for (let s = 1; s < d - 1.2; s += 0.7) {
    const t = s / d;
    const x = a.x + (b.x - a.x) * t,
      z = a.z + (b.z - a.z) * t;
    if (a.y + (b.y - a.y) * t - heightAt(x, z) < 6 && obstacles.near(x, z, 0.15)) return true;
  }
  return false;
}

// The candidate nearest the middle of the view, inside a circle of radius `lens` (a share of
// the screen's shorter side) and within `range` metres, with no hill in the way; or null.
// candidates: [{ x, y, z, ... }]. Returns that candidate plus { distance }.
const v = new THREE.Vector3();
export function findSubject(camera, candidates, { range, lens = LENS, blocked = groundBetween }) {
  camera.updateMatrixWorld();
  const short = Math.min(camera.aspect, 1);
  let best = null,
    bestScore = Infinity;
  for (const c of candidates) {
    const distance = camera.position.distanceTo(v.set(c.x, c.y, c.z));
    if (distance > range || distance < 0.5) continue;
    v.project(camera);
    if (v.z > 1) continue; // behind the camera
    const off = Math.hypot((v.x * camera.aspect) / 2, v.y / 2) / short;
    if (off > lens) continue;
    const score = off + distance * 0.0005;
    if (score >= bestScore || blocked(camera.position, c)) continue;
    best = { ...c, distance };
    bestScore = score;
  }
  return best;
}

// camera: the scene camera. getBaseFov(): its field of view without the spyglass.
// overlay: the lens vignette element; label: the text under the lens.
export function createSpyglass({ camera, getBaseFov, overlay, label }) {
  let up = false;
  let zoom = 4;
  let amount = 0; // eases 0 (lowered) .. 1 (fully up)
  let aimYaw = 0,
    aimPitch = 0;
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');

  function set(on, { heading = 0 } = {}) {
    if (on === up) return;
    up = on;
    if (up) {
      aimYaw = heading; // in the boat, start looking over the bow
      aimPitch = 0;
    }
    overlay.classList.toggle('up', up);
    document.body.classList.toggle('spyglass', up);
    if (!up) label.textContent = '';
  }

  return {
    get up() {
      return up;
    },
    // How much slower to turn while zoomed in, so aiming stays steady.
    get steady() {
      return 1 / THREE.MathUtils.lerp(1, zoom, amount);
    },
    get zoom() {
      return zoom;
    },
    set,
    toggle(opts) {
      set(!up, opts);
    },
    zoomBy(factor) {
      zoom = THREE.MathUtils.clamp(zoom * factor, ZOOM_MIN, ZOOM_MAX);
    },
    // Drag to aim (in the boat): dx, dy in pixels.
    aim(dx, dy) {
      const k = 0.004 / zoom;
      aimYaw -= dx * k;
      aimPitch = THREE.MathUtils.clamp(aimPitch - dy * k, -0.6, 0.5);
    },
    setLabel(text) {
      if (label.textContent !== text) label.textContent = text;
    },
    // After the cameras have moved for this frame. boat: its state while sailing, else null.
    apply(dt, boat) {
      amount += ((up ? 1 : 0) - amount) * Math.min(1, dt * 8);
      if (!up && amount < 0.002) amount = 0;
      const fov = getBaseFov() / THREE.MathUtils.lerp(1, zoom, amount);
      if (Math.abs(camera.fov - fov) > 1e-3) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      overlay.style.opacity = amount.toFixed(3);
      if (up && boat) {
        camera.position.set(boat.x, boat.y + DECK_EYE, boat.z);
        camera.quaternion.setFromEuler(euler.set(aimPitch, aimYaw, 0));
      }
    },
  };
}
