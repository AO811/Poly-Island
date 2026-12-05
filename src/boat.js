import * as THREE from 'three';
import { makeLantern } from './lantern.js';

// A small low-poly sailboat. Local forward is -Z, stern is +Z.
function buildBoatMesh() {
  const boat = new THREE.Group();

  // Hull: top-down outline extruded upward, then the bottom is pinched in.
  const outline = new THREE.Shape();
  outline.moveTo(-0.9, -2.2);
  outline.lineTo(0.9, -2.2);
  outline.lineTo(1.0, 0.6);
  outline.lineTo(0.6, 1.9);
  outline.lineTo(0, 2.8);
  outline.lineTo(-0.6, 1.9);
  outline.lineTo(-1.0, 0.6);
  outline.closePath();

  const hullGeo = new THREE.ExtrudeGeometry(outline, { depth: 1.1, bevelEnabled: false });
  hullGeo.rotateX(-Math.PI / 2); // extrusion depth becomes height, outline +Y becomes -Z (bow)
  const p = hullGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) < 0.01) {
      p.setX(i, p.getX(i) * 0.45);
      p.setZ(i, p.getZ(i) * 0.85);
    }
  }
  hullGeo.computeVertexNormals();

  const deckMat = new THREE.MeshStandardMaterial({ color: 0xc89b6a, flatShading: true });
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xb8342f, flatShading: true });
  const hull = new THREE.Mesh(hullGeo, [deckMat, hullMat]); // group 0 = caps, 1 = sides
  hull.position.y = -0.45;
  boat.add(hull);

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, flatShading: true });
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 5, 5), woodMat);
  mast.position.set(0, 3.1, -0.4);
  boat.add(mast);

  // Sail + boom swing together around the mast.
  const rig = new THREE.Group();
  rig.position.set(0, 0, -0.4);
  boat.add(rig);

  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 4), woodMat);
  boom.rotation.x = Math.PI / 2;
  boom.position.set(0, 1.1, 1.2);
  rig.add(boom);

  const sailGeo = new THREE.BufferGeometry();
  // Three triangles around a bulged centre point so the sail looks filled with wind.
  const head = [0, 5.4, 0.05],
    tack = [0, 1.2, 0.05],
    clew = [0, 1.2, 2.3],
    belly = [0.45, 2.6, 0.8];
  sailGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [...head, ...tack, ...belly, ...tack, ...clew, ...belly, ...clew, ...head, ...belly],
      3
    )
  );
  sailGeo.computeVertexNormals();
  const sail = new THREE.Mesh(
    sailGeo,
    new THREE.MeshStandardMaterial({ color: 0xf7f3e8, side: THREE.DoubleSide, flatShading: true })
  );
  rig.add(sail);

  // The flag hangs off a pivot at the masthead and streams downwind.
  const flag = new THREE.Group();
  flag.position.set(0, 5.45, -0.4);
  boat.add(flag);
  const cloth = new THREE.Mesh(
    new THREE.PlaneGeometry(0.6, 0.35).rotateY(Math.PI / 2).translate(0, 0, 0.32),
    new THREE.MeshStandardMaterial({ color: 0xf2c230, side: THREE.DoubleSide })
  );
  flag.add(cloth);

  // Stern lantern on a short pole.
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 4), woodMat);
  pole.position.set(0.55, 1.2, 1.7);
  boat.add(pole);

  boat.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  const lantern = makeLantern({ range: 14, power: 8 });
  lantern.group.scale.setScalar(0.8);
  lantern.group.position.set(0.55, 2.0, 1.7);
  boat.add(lantern.group);

  return { boat, rig, flag, lantern };
}

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// How well the boat sails at a given angle off the wind (degrees, 0 = straight into it).
const POLAR = [
  [0, 0.06],
  [30, 0.1],
  [45, 0.6],
  [70, 0.95],
  [100, 1],
  [135, 0.9],
  [180, 0.65],
];
export function sailEfficiency(deg) {
  for (let i = 1; i < POLAR.length; i++) {
    const [a1, e1] = POLAR[i];
    if (deg <= a1) {
      const [a0, e0] = POLAR[i - 1];
      return e0 + (e1 - e0) * ((deg - a0) / (a1 - a0));
    }
  }
  return POLAR[POLAR.length - 1][1];
}

export function pointOfSail(deg) {
  if (deg < 35) return 'In irons';
  if (deg < 60) return 'Close-hauled';
  if (deg < 110) return 'Beam reach';
  if (deg < 155) return 'Broad reach';
  return 'Running';
}

// Points around the hull (local x, z; forward is -z) that must stay in open water.
const HULL_POINTS = [
  [0, 0],
  [0, -2.6],
  [0, 2.1],
  [-0.9, 0.3],
  [0.9, 0.3],
];

// isBlocked(x, z) -> true for land, the jetty, or anything else the hull can't pass.
// floorAt(x, z) -> terrain height, so a boat left aground by a falling tide can still
// move towards deeper water instead of being stuck.
// A soft white ring on transparent, for the wake. Made on first use.
let foamRing = null;
function makeFoamRingTexture() {
  if (foamRing) return foamRing;
  const size = 64;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.15)');
  grad.addColorStop(0.78, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  foamRing = new THREE.CanvasTexture(c);
  return foamRing;
}

export function createBoat({ scene, isBlocked, floorAt, waveHeight, worldRadius = 280 }) {
  const { boat, rig, flag, lantern } = buildBoatMesh();
  scene.add(boat);

  const state = {
    x: 0,
    z: 0,
    heading: 0, // radians around Y; forward = (-sin, -cos)
    speed: 0,
    pitch: 0,
    roll: 0,
    moored: false, // tied up (at the jetty or anchored off a beach)
    offWind: 90, // degrees between bow and where the wind comes from
    efficiency: 1,
    pointOfSail: '',
    current: 0,
    currentAlong: 0,
  };

  const MAX_SPEED = 16;
  const MAX_REVERSE = -3;

  // ----- Wake: a pool of soft foam rings that spawn at the stern and fade -----
  // Spaced by distance travelled, not time, so it stays even at any frame rate.
  const WAKE_SPACING = 0.8; // metres between rings
  const wakeGeo = new THREE.PlaneGeometry(1.6, 1.6).rotateX(-Math.PI / 2);
  const wakeTexture = makeFoamRingTexture();
  const wake = [];
  for (let i = 0; i < 48; i++) {
    const m = new THREE.Mesh(
      wakeGeo,
      new THREE.MeshBasicMaterial({
        map: wakeTexture,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    m.visible = false;
    m.userData.age = 0;
    scene.add(m);
    wake.push(m);
  }
  let wakeIndex = 0;
  let wakeTravel = 0;
  let lastStern = null;

  function spawnWake(x, z, t, age = 0) {
    const m = wake[wakeIndex];
    wakeIndex = (wakeIndex + 1) % wake.length;
    m.position.set(x, waveHeight(x, z, t) + 0.05, z);
    m.userData.age = age;
    m.visible = true;
  }

  // Would the hull at (x, z, heading) hit something? A point only counts as hitting if it
  // is blocked AND no deeper than where that same point is now, so you can always back
  // off into deeper water.
  function hullHits(x, z, heading, cx, cz, cHeading) {
    const s = Math.sin(heading),
      c = Math.cos(heading);
    const cs = Math.sin(cHeading),
      cc = Math.cos(cHeading);
    for (const [lx, lz] of HULL_POINTS) {
      const px = x + lx * c + lz * s,
        pz = z - lx * s + lz * c;
      if (!isBlocked(px, pz)) continue;
      const qx = cx + lx * cc + lz * cs,
        qz = cz - lx * cs + lz * cc;
      if (floorAt(px, pz) >= floorAt(qx, qz) - 0.01) return true;
    }
    return false;
  }

  function moorAt(x, z, heading) {
    state.x = x;
    state.z = z;
    state.heading = heading;
    state.speed = 0;
    state.moored = true;
  }

  function anchor() {
    state.speed = 0;
    state.moored = true;
  }

  // input: { forward, back, left, right } — wind: { angle, strength }
  function update(dt, t, input, wind, current = { x: 0, z: 0 }) {
    // Where is the wind relative to the bow?
    const rel = wrapAngle(wind.angle - state.heading); // direction it blows towards, boat-relative
    state.offWind = Math.abs(wrapAngle(state.heading - (wind.angle + Math.PI))) * THREE.MathUtils.RAD2DEG;
    state.efficiency = sailEfficiency(state.offWind);
    state.pointOfSail = pointOfSail(state.offWind);
    const fx = -Math.sin(state.heading);
    const fz = -Math.cos(state.heading);
    state.current = Math.hypot(current.x, current.z);
    state.currentAlong = current.x * fx + current.z * fz;

    if (state.moored && (input.forward || input.back || input.left || input.right)) state.moored = false;

    const steer = state.moored ? 0 : (input.left ? 1 : 0) - (input.right ? 1 : 0);

    if (!state.moored) {
      // W trims the sail in and the wind drives you; S back-paddles.
      let target = 0;
      if (input.forward) target = MAX_SPEED * wind.strength * state.efficiency;
      else if (input.back) target = MAX_REVERSE;
      const rate = Math.abs(target) > Math.abs(state.speed) ? 0.6 : 0.9;
      state.speed += (target - state.speed) * (1 - Math.exp(-rate * dt));

      // Steering works better with some way on, like a real rudder.
      // (a little steerage even when stopped, so you can turn out of irons)
      const grip = 0.6 + 0.4 * Math.min(1, Math.abs(state.speed) / 6);
      const newHeading = state.heading + steer * 1.3 * grip * Math.sign(state.speed || 1) * dt;
      if (!hullHits(state.x, state.z, newHeading, state.x, state.z, state.heading)) state.heading = newHeading;

      // Move, unless that would run us aground or off the edge of the world.
      const nx = state.x + (fx * state.speed + current.x) * dt;
      const nz = state.z + (fz * state.speed + current.z) * dt;
      if (hullHits(nx, nz, state.heading, state.x, state.z, state.heading) || Math.hypot(nx, nz) > worldRadius) {
        state.speed *= -0.3; // bump
      } else {
        state.x = nx;
        state.z = nz;
      }
    }

    // Float on the waves: sample bow/stern and port/starboard for tilt.
    const bow = waveHeight(state.x + fx * 2, state.z + fz * 2, t);
    const stern = waveHeight(state.x - fx * 2, state.z - fz * 2, t);
    const port = waveHeight(state.x + fz * 0.9, state.z - fx * 0.9, t);
    const star = waveHeight(state.x - fz * 0.9, state.z + fx * 0.9, t);
    const heel =
      input.forward && !state.moored ? Math.sign(Math.sin(rel)) * 0.12 * wind.strength * state.efficiency : 0;
    const targetPitch = Math.atan2(bow - stern, 4);
    const targetRoll =
      Math.atan2(star - port, 1.8) + heel + steer * 0.08 * Math.min(1, Math.abs(state.speed) / MAX_SPEED);
    const k = 1 - Math.exp(-6 * dt);
    state.pitch += (targetPitch - state.pitch) * k;
    state.roll += (targetRoll - state.roll) * k;

    boat.position.set(state.x, (bow + stern + port + star) / 4, state.z);
    boat.rotation.set(state.pitch, state.heading, state.roll, 'YXZ');

    // The boom swings out to the downwind side; further out the more the wind is behind you.
    const side = Math.sin(rel) > 0 ? -1 : 1;
    const out = 0.12 + 1.2 * THREE.MathUtils.smoothstep(state.offWind, 30, 180);
    const luff = input.forward ? 0 : Math.sin(t * 11) * 0.06; // sail flaps when not trimmed
    rig.rotation.y += (side * out + luff - rig.rotation.y) * (1 - Math.exp(-2.5 * dt));
    rig.scale.x = rig.rotation.y >= 0 ? 1 : -1; // belly of the sail faces downwind

    flag.rotation.y = rel + Math.PI + Math.sin(t * 9) * 0.15 * wind.strength;

    // Wake: drop a ring every WAKE_SPACING metres of the stern's path, filling in between
    // after a slow frame so the trail never breaks into steps.
    const sternX = state.x + Math.sin(state.heading) * 2.3;
    const sternZ = state.z + Math.cos(state.heading) * 2.3;
    if (Math.abs(state.speed) > 1.5 && lastStern) {
      const dx = sternX - lastStern.x,
        dz = sternZ - lastStern.z;
      const moved = Math.hypot(dx, dz);
      if (moved < 10) {
        wakeTravel += moved;
        while (wakeTravel >= WAKE_SPACING) {
          wakeTravel -= WAKE_SPACING;
          const back = moved > 0 ? wakeTravel / moved : 0; // how far back along this frame's path
          spawnWake(sternX - dx * back, sternZ - dz * back, t, dt * back);
        }
      }
    } else wakeTravel = 0;
    lastStern = { x: sternX, z: sternZ };
    for (const m of wake) {
      if (!m.visible) continue;
      m.userData.age += dt;
      const a = m.userData.age / 1.6;
      if (a >= 1) {
        m.visible = false;
        continue;
      }
      m.scale.setScalar(0.8 + a * 3.2);
      m.material.opacity = 0.55 * (1 - a) * (1 - a);
      m.position.y = waveHeight(m.position.x, m.position.z, t) + 0.05;
    }
  }

  return { object: boat, state, update, moorAt, anchor, setNight: lantern.setNight };
}
