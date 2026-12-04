import * as THREE from 'three';
import { rand } from './rng.js';
import { heightAt } from './world.js';
import { waveHeight } from './water.js';

// Fishing spots in the shallows: ripples and circling fish show where they are.
// Cast from the boat (stopped) or from the shore/jetty, wait for a bite, then strike.

const SPOT_COUNT = 6;
const REACH = 8; // how close you must be to cast

const SPECIES = [
  { name: 'Sardine', weight: 40, kg: [0.1, 0.3] },
  { name: 'Mackerel', weight: 30, kg: [0.3, 1.2] },
  { name: 'Sea bream', weight: 16, kg: [0.5, 2.5] },
  { name: 'Red snapper', weight: 9, kg: [1, 6] },
  { name: 'Bluefin tuna', weight: 4, kg: [20, 90] },
  { name: 'Golden grouper', weight: 1, kg: [5, 25] },
];

function pickSpecies() {
  const total = SPECIES.reduce((s, f) => s + f.weight, 0);
  let r = Math.random() * total;
  for (const f of SPECIES) if ((r -= f.weight) <= 0) return f;
  return SPECIES[0];
}

const rippleGeo = new THREE.RingGeometry(0.9, 1.0, 20).rotateX(-Math.PI / 2);
const fishGeo = new THREE.SphereGeometry(0.5, 6, 4).scale(0.45, 0.15, 1.2);
const fishMat = new THREE.MeshBasicMaterial({ color: 0x0b3046, transparent: true, opacity: 0.55, depthWrite: false });

function findSpot(others) {
  for (let tries = 0; tries < 400; tries++) {
    const a = rand() * Math.PI * 2;
    const r = 50 + rand() * 45;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = heightAt(x, z);
    if (h > -1.2 || h < -3.4) continue; // the shallows, reachable from shore
    if (others.some((s) => s && Math.hypot(s.x - x, s.z - z) < 20)) continue;
    return { x, z };
  }
  return { x: 70, z: 0 };
}

export function createFishing() {
  const group = new THREE.Group();
  const spots = [];

  function makeSpot(pos) {
    const g = new THREE.Group();
    g.position.set(pos.x, 0, pos.z);
    const ripples = [0, 1, 2].map((i) => {
      const m = new THREE.Mesh(rippleGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
      m.userData.offset = i / 3;
      g.add(m);
      return m;
    });
    const fish = [0, 1, 2].map((i) => {
      const f = new THREE.Mesh(fishGeo, fishMat);
      f.userData.phase = (i / 3) * Math.PI * 2;
      g.add(f);
      return f;
    });
    group.add(g);
    return { ...pos, g, ripples, fish };
  }

  for (let i = 0; i < SPOT_COUNT; i++) spots.push(makeSpot(findSpot(spots)));

  // Bobber and line.
  const bobber = new THREE.Group();
  const bobTop = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe8352b }));
  const bobBottom = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffffff }));
  bobber.add(bobTop, bobBottom);
  bobber.visible = false;
  const lineGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3));
  const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }));
  line.visible = false;
  line.frustumCulled = false;
  group.add(bobber, line);

  // idle -> waiting -> bite -> idle
  const s = { state: 'idle', timer: 0, spot: null, caught: 0, best: null };
  let notify = () => {};

  function nearestSpot(p) {
    let best = null, bestD = Infinity;
    for (const sp of spots) {
      const d = Math.hypot(sp.x - p.x, sp.z - p.z);
      if (d < bestD) { best = sp; bestD = d; }
    }
    return bestD < REACH ? best : null;
  }

  function stop() {
    s.state = 'idle';
    s.spot = null;
    bobber.visible = line.visible = false;
  }

  function cast(spot) {
    s.state = 'waiting';
    s.spot = spot;
    s.timer = 1.5 + Math.random() * 3.5;
    bobber.visible = line.visible = true;
    notify('cast');
  }

  function strike() {
    const f = pickSpecies();
    const kg = f.kg[0] + Math.random() * (f.kg[1] - f.kg[0]);
    s.caught++;
    if (!s.best || kg > s.best.kg) s.best = { name: f.name, kg };
    const spot = s.spot;
    stop();
    // This spot is fished out: move it somewhere else.
    const idx = spots.indexOf(spot);
    group.remove(spot.g);
    spots[idx] = makeSpot(findSpot(spots.filter((o) => o !== spot)));
    notify('catch', `Caught a ${f.name}! ${kg < 1 ? (kg * 1000).toFixed(0) + ' g' : kg.toFixed(1) + ' kg'}`);
  }

  // angler: { x, z, y, canFish } — the boat or the player. Returns what E would do, or null.
  function action(angler) {
    if (!angler || !angler.canFish) return null;
    if (s.state === 'idle') {
      const spot = nearestSpot(angler);
      return spot ? { label: 'Cast a line', run: () => cast(spot) } : null;
    }
    if (s.state === 'waiting') return { label: 'Reel in', run: () => { stop(); notify('reel'); } };
    if (s.state === 'bite') return { label: 'Strike!', run: strike, urgent: true };
    return null;
  }

  function update(dt, t, angler) {
    for (const sp of spots) {
      for (const r of sp.ripples) {
        const k = (t * 0.4 + r.userData.offset) % 1;
        r.scale.setScalar(0.5 + k * 3);
        r.material.opacity = 0.5 * (1 - k);
        r.position.y = waveHeight(sp.x, sp.z, t) + 0.04;
      }
      for (const f of sp.fish) {
        const a = t * 0.8 + f.userData.phase;
        f.position.set(Math.cos(a) * 2, waveHeight(sp.x, sp.z, t) - 0.35, Math.sin(a) * 2);
        f.rotation.y = -a; // swim along the circle
      }
    }

    if (s.state === 'idle') return;
    // Walked or sailed away: the line comes in.
    if (!angler || !angler.canFish || Math.hypot(s.spot.x - angler.x, s.spot.z - angler.z) > REACH + 4) {
      stop();
      return;
    }

    const by = waveHeight(s.spot.x, s.spot.z, t);
    s.timer -= dt;
    let dip = 0;
    if (s.state === 'waiting') {
      dip = Math.sin(t * 3) * 0.03;
      if (s.timer <= 0) {
        s.state = 'bite';
        s.timer = 0.9; // react within this long
        notify('bite');
      }
    } else if (s.state === 'bite') {
      dip = -0.25 + Math.sin(t * 30) * 0.08; // bobber yanked under
      if (s.timer <= 0) {
        stop();
        notify('miss', 'It got away…');
        return;
      }
    }
    bobber.position.set(s.spot.x, by + 0.05 + dip, s.spot.z);
    const p = lineGeo.attributes.position;
    p.setXYZ(0, angler.x, angler.y + 2.2, angler.z);
    p.setXYZ(1, bobber.position.x, bobber.position.y + 0.1, bobber.position.z);
    p.needsUpdate = true;
  }

  return {
    group,
    spots,
    action,
    update,
    get caught() { return s.caught; },
    get best() { return s.best; },
    get busy() { return s.state !== 'idle'; },
    onEvent(fn) { notify = fn; },
  };
}
