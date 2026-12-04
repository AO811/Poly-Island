import * as THREE from 'three';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';

// First-person walking: mouse look via pointer lock, WASD to move, feet follow the ground.

const EYE = 1.65;
const RADIUS = 0.35;
const WALK = 5;
const RUN = 10;
const GRAVITY = 20;
const JUMP = 7;

// groundAt(x, z) -> height to stand on; canStand(x, z) -> false for deep water, etc.
// obstacles.resolve(p, r) pushes p out of trees and rocks.
// onStep() fires on each footfall (and on landing), for footstep sounds.
export function createPlayer({ camera, domElement, groundAt, canStand, getObstacles, onStep = () => {} }) {
  const look = new PointerLockControls(camera, domElement);
  const state = { x: 0, z: 0, y: 0, vy: 0, onGround: true, bob: 0 };
  let headBob = true;

  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  function placeAt(x, z, lookAtX, lookAtZ) {
    state.x = x;
    state.z = z;
    state.y = groundAt(x, z);
    state.vy = 0;
    camera.position.set(x, state.y + EYE, z);
    camera.lookAt(lookAtX, state.y + EYE, lookAtZ);
  }

  function tryMove(nx, nz) {
    const p = { x: nx, z: nz };
    getObstacles()?.resolve(p, RADIUS);
    if (canStand(p.x, p.z)) {
      state.x = p.x;
      state.z = p.z;
      return;
    }
    // Slide along the shoreline: try each axis on its own.
    if (canStand(nx, state.z)) state.x = nx;
    else if (canStand(state.x, nz)) state.z = nz;
  }

  function update(dt, input) {
    camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    right.crossVectors(forward, up);

    const mx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const mz = (input.forward ? 1 : 0) - (input.back ? 1 : 0);
    const speed = input.run ? RUN : WALK;
    let dx = forward.x * mz + right.x * mx;
    let dz = forward.z * mz + right.z * mx;
    const len = Math.hypot(dx, dz);
    const moving = len > 0;
    if (moving) {
      dx = (dx / len) * speed * dt;
      dz = (dz / len) * speed * dt;
      tryMove(state.x + dx, state.z + dz);
    }

    // Vertical: gravity, jumping, and snapping onto the ground.
    const ground = groundAt(state.x, state.z);
    if (input.jump && state.onGround) {
      state.vy = JUMP;
      state.onGround = false;
    }
    state.vy -= GRAVITY * dt;
    state.y += state.vy * dt;
    if (state.y <= ground) {
      if (!state.onGround && state.vy < -4) onStep(); // landing from a jump
      state.y = ground;
      state.vy = 0;
      state.onGround = true;
    } else if (state.onGround && state.y - ground < 0.6 && state.vy <= 0) {
      // Walking downhill: stick to the ground rather than floating off it.
      state.y = ground;
      state.vy = 0;
    } else {
      state.onGround = false;
    }

    const before = Math.sin(state.bob);
    state.bob += moving && state.onGround ? dt * speed * 1.6 : 0;
    if (before < 0 !== Math.sin(state.bob) < 0) onStep(); // each half bob cycle is a footfall
    const bob = headBob ? Math.sin(state.bob) * 0.06 : 0;
    camera.position.set(state.x, state.y + EYE + bob, state.z);
  }

  return {
    state,
    look,
    placeAt,
    update,
    setHeadBob(on) {
      headBob = on;
    },
    setSensitivity(s) {
      look.pointerSpeed = s;
    },
  };
}
