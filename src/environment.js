import * as THREE from 'three';
import { sea, stirSea } from './water.js';
import { swayUniforms } from './props.js';

// Everything the sky and sea are doing: wind, weather, tides, clouds, birds, rain and lightning.
// None of it is seeded: weather is something that happens to an island, not part of it.

export const WEATHER = {
  clear: { label: 'Clear', wind: 1, waves: 1, overcast: 0, rain: 0, storm: 0, fogNear: 120, fogFar: 320 },
  breezy: { label: 'Breezy', wind: 1.3, waves: 1.2, overcast: 0.25, rain: 0, storm: 0, fogNear: 110, fogFar: 300 },
  rain: { label: 'Rain', wind: 1.15, waves: 1.15, overcast: 0.7, rain: 0.7, storm: 0, fogNear: 60, fogFar: 230 },
  storm: { label: 'Storm', wind: 1.6, waves: 1.45, overcast: 1, rain: 1, storm: 1, fogNear: 30, fogFar: 170 },
};
// How likely each kind of weather is to come next.
const ODDS = [
  ['clear', 45],
  ['breezy', 25],
  ['rain', 20],
  ['storm', 10],
];

export const TIDE_PERIOD = 240; // seconds from high water to high water
export const TIDE_RANGE = 0.55; // metres above and below mean sea level

const windSwing = (t) => 0.5 * Math.sin(t * 0.013) + 0.25 * Math.sin(t * 0.037);

export function createEnvironment(scene, { rainCount = 3000, onThunder = () => {} } = {}) {
  // angle uses the boat's heading convention: the wind blows towards (-sin a, -cos a).
  const wind = { base: 0, angle: 0, strength: 1 };
  const now = { ...WEATHER.clear }; // blended values right now
  let target = 'clear';
  let nextChange = 60 + Math.random() * 60;
  let forced = false;
  // The wind turns right round between day and night, like a sea breeze giving way to a
  // land breeze: it dies away at dusk, swings round, and fills in again from the other side
  // (and back at dawn). flip runs 0 (day wind) to 1 (night wind).
  let flip = 0;
  let snapFlip = true; // a fresh island starts with the right wind for the hour, not mid-turn
  // Each change of weather also brings a shift (a "veer"), eased in over half a minute or so.
  let veer = 0;
  let veerGoal = 0;
  const VEER_MAX = 1.1;
  let lastT = 0;
  const tide = { level: 0, rising: true, phase: Math.random() * Math.PI * 2 };

  // ---- Clouds ----
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    flatShading: true,
    transparent: true,
    opacity: 0.95,
  });
  const cloudGeo = new THREE.IcosahedronGeometry(1, 0);
  const clouds = new THREE.Group();
  for (let i = 0; i < 24; i++) {
    const c = new THREE.Group();
    const puffs = 3 + Math.floor(Math.random() * 4);
    for (let j = 0; j < puffs; j++) {
      const puff = new THREE.Mesh(cloudGeo, cloudMat);
      puff.castShadow = true;
      const s = 2 + Math.random() * 3;
      puff.scale.set(s, s * 0.7, s);
      puff.position.set(j * 2.8 - puffs * 1.4, Math.random() * 1.5, (Math.random() - 0.5) * 3);
      c.add(puff);
    }
    c.position.set((Math.random() - 0.5) * 520, 32 + Math.random() * 14, (Math.random() - 0.5) * 520);
    c.userData.speed = 2 + Math.random() * 2;
    clouds.add(c);
  }
  scene.add(clouds);

  // ---- Birds ----
  const birdMat = new THREE.MeshBasicMaterial({ color: 0x222222, side: THREE.DoubleSide });
  const wingGeo = new THREE.BufferGeometry().setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, -0.3, 0, 0, 0.3, 1.4, 0, 0], 3)
  );
  const birds = [];
  for (let i = 0; i < 6; i++) {
    const b = new THREE.Group();
    const left = new THREE.Mesh(wingGeo, birdMat);
    const right = new THREE.Mesh(wingGeo, birdMat);
    right.scale.x = -1;
    b.add(left, right);
    b.userData = {
      left,
      right,
      radius: 18 + Math.random() * 25,
      height: 18 + Math.random() * 8,
      phase: Math.random() * 10,
      speed: 0.25 + Math.random() * 0.2,
    };
    scene.add(b);
    birds.push(b);
  }

  // ---- Rain: short streaks in a box that travels with the camera ----
  const BOX = { x: 35, yLow: -6, yHigh: 28 };
  let drops = null;
  let rainGeo = null;
  const rain = new THREE.LineSegments(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0xb8cfe6, transparent: true, opacity: 0, depthWrite: false })
  );
  rain.frustumCulled = false;
  scene.add(rain);
  function setRainCount(n) {
    drops = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      drops[i * 3] = (Math.random() * 2 - 1) * BOX.x;
      drops[i * 3 + 1] = BOX.yLow + Math.random() * (BOX.yHigh - BOX.yLow);
      drops[i * 3 + 2] = (Math.random() * 2 - 1) * BOX.x;
    }
    rainGeo?.dispose();
    rainGeo = new THREE.BufferGeometry().setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(n * 6), 3)
    );
    rain.geometry = rainGeo;
  }
  setRainCount(rainCount);

  // ---- Lightning: a brief flash of cold light, thunder a moment later ----
  const flashLight = new THREE.AmbientLight(0xdde6ff, 0);
  scene.add(flashLight);
  let flash = 0;
  let lightningTimer = 6;

  function pickNext() {
    const total = ODDS.reduce((s, [, w]) => s + w, 0);
    let r = Math.random() * total;
    for (const [name, w] of ODDS) if ((r -= w) <= 0) return name;
    return 'clear';
  }

  function update(dt, t, camera, night) {
    // Weather drifts towards its target over ~10 seconds, and changes every minute or two.
    if (!forced) {
      nextChange -= dt;
      if (nextChange <= 0) {
        target = pickNext();
        nextChange = 70 + Math.random() * 90;
        const shift = (0.45 + Math.random() * (WEATHER[target].storm ? 0.9 : 0.6)) * (Math.random() < 0.5 ? -1 : 1);
        // Turn back the other way if this would take the wind too far round.
        veerGoal = Math.abs(veerGoal + shift) > VEER_MAX ? veerGoal - shift : veerGoal + shift;
      }
    }
    const goal = WEATHER[target];
    const k = 1 - Math.exp(-dt / 10);
    for (const key of ['wind', 'waves', 'overcast', 'rain', 'storm', 'fogNear', 'fogFar']) {
      now[key] += (goal[key] - now[key]) * k;
    }

    // Wind: day or night wind, plus the shift each weather change brings and a slow swing;
    // strength scaled by the weather, gusty in a storm, and slack while it turns.
    const flipGoal = night > 0.5 ? 1 : 0;
    flip = snapFlip ? flipGoal : flip + Math.sign(flipGoal - flip) * Math.min(Math.abs(flipGoal - flip), dt / 25);
    snapFlip = false;
    const turn = flip * flip * (3 - 2 * flip);
    veer += (veerGoal - veer) * (1 - Math.exp(-dt / 20));
    wind.angle = wind.base + Math.PI * turn + veer + windSwing(t);
    const gust = now.storm * 0.25 * Math.max(0, Math.sin(t * 0.9) * Math.sin(t * 2.3 + 1));
    const slack = 1 - 0.65 * Math.sin(Math.PI * turn);
    wind.strength = ((0.75 + 0.25 * Math.sin(t * 0.021 + 1)) * now.wind + gust) * slack;
    swayUniforms.uTime.value = t;
    swayUniforms.uWind.value.set(-Math.sin(wind.angle), -Math.cos(wind.angle)).multiplyScalar(wind.strength);

    // Sea: tide raises and lowers the whole surface; weather builds the waves.
    lastT = t;
    const phase = (t / TIDE_PERIOD) * Math.PI * 2 + tide.phase;
    tide.level = TIDE_RANGE * Math.sin(phase);
    tide.rising = Math.cos(phase) > 0;
    sea.level = tide.level;
    sea.amp = now.waves;
    stirSea(dt, wind.angle, wind.strength);

    scene.fog.near = now.fogNear;
    scene.fog.far = now.fogFar;

    // Clouds: more of them and darker as it clouds over, all blown downwind.
    const wx = -Math.sin(wind.angle),
      wz = -Math.cos(wind.angle);
    const shown = Math.round(10 + 14 * now.overcast);
    cloudMat.color.setScalar((1 - 0.75 * night) * (1 - 0.55 * now.overcast));
    clouds.children.forEach((c, i) => {
      c.visible = i < shown;
      const v = c.userData.speed * wind.strength * dt;
      c.position.x += wx * v;
      c.position.z += wz * v;
      c.rotation.y = -wind.angle;
      // Wrap around a 520-unit square so the sky never empties, even over the far isle.
      if (c.position.x > 260) c.position.x -= 520;
      if (c.position.x < -260) c.position.x += 520;
      if (c.position.z > 260) c.position.z -= 520;
      if (c.position.z < -260) c.position.z += 520;
    });

    // Birds circle the main island; they shelter at night and in the rain.
    const birdsOut = night < 0.7 && now.rain < 0.3;
    for (const b of birds) {
      b.visible = birdsOut;
      if (!birdsOut) continue;
      const u = b.userData;
      const a = t * u.speed + u.phase;
      b.position.set(Math.cos(a) * u.radius, u.height + Math.sin(a * 2) * 1.5, Math.sin(a) * u.radius);
      b.rotation.y = -a; // face along the circle
      const flap = Math.sin(t * 10 + u.phase) * 0.5;
      u.left.rotation.z = flap;
      u.right.rotation.z = -flap;
    }

    // Rain
    rain.visible = now.rain > 0.02;
    if (rain.visible) {
      const n = drops.length / 3;
      const vx = wx * wind.strength * 7,
        vz = wz * wind.strength * 7,
        vy = -30;
      const out = rainGeo.attributes.position.array;
      const cx = camera.position.x,
        cy = camera.position.y,
        cz = camera.position.z;
      for (let i = 0; i < n; i++) {
        let x = drops[i * 3] + vx * dt,
          y = drops[i * 3 + 1] + vy * dt,
          z = drops[i * 3 + 2] + vz * dt;
        if (y < BOX.yLow) y += BOX.yHigh - BOX.yLow;
        if (x > BOX.x) x -= 2 * BOX.x;
        else if (x < -BOX.x) x += 2 * BOX.x;
        if (z > BOX.x) z -= 2 * BOX.x;
        else if (z < -BOX.x) z += 2 * BOX.x;
        drops[i * 3] = x;
        drops[i * 3 + 1] = y;
        drops[i * 3 + 2] = z;
        // Each drop is a streak along its velocity.
        out[i * 6] = cx + x;
        out[i * 6 + 1] = cy + y;
        out[i * 6 + 2] = cz + z;
        out[i * 6 + 3] = cx + x - vx * 0.03;
        out[i * 6 + 4] = cy + y - vy * 0.03;
        out[i * 6 + 5] = cz + z - vz * 0.03;
      }
      rainGeo.attributes.position.needsUpdate = true;
      rainGeo.setDrawRange(0, Math.floor(n * Math.min(1, now.rain)) * 2);
      rain.material.opacity = 0.5 * Math.min(1, now.rain) * (1 - 0.5 * night);
    }

    // Lightning
    if (now.storm > 0.6) {
      lightningTimer -= dt;
      if (lightningTimer <= 0) {
        flash = 1;
        lightningTimer = 5 + Math.random() * 10;
        onThunder(0.4 + Math.random() * 2.2, 0.6 + Math.random() * 0.4);
      }
    }
    flash *= Math.exp(-dt * 9);
    flashLight.intensity = flash * (2.5 + Math.sin(t * 60) * 0.8);

    return now;
  }

  return {
    wind,
    tide,
    weather: now,
    update,
    setRainCount,
    get label() {
      return WEATHER[target].label;
    },
    get flash() {
      return flash;
    },
    // Point the wind somewhere (the angle it blows towards) for a fresh island.
    aimWind(angle, t) {
      wind.base = angle - windSwing(t);
      veer = veerGoal = 0;
      snapFlip = true;
    },
    // Lock the weather (e.g. from ?weather=storm), arriving instantly.
    force(name) {
      if (!WEATHER[name]) return;
      target = name;
      forced = true;
      Object.assign(now, WEATHER[name]);
    },
    resetWeather() {
      target = 'clear';
      forced = false;
      nextChange = 60 + Math.random() * 60;
      Object.assign(now, WEATHER.clear);
    },
    resetTide(t = 0) {
      lastT = t;
      tide.phase = Math.random() * Math.PI * 2;
    },
    // Jump the tide to a level from -1 (low water) to 1 (high water), rising.
    setTide(f) {
      const target = Math.asin(Math.max(-1, Math.min(1, f)));
      tide.phase = target - (lastT / TIDE_PERIOD) * Math.PI * 2;
    },
  };
}
