import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { heightAt, newSeed, buildTerrain, buildHeightTexture, smoothstep, COLORS, SEABED_Y } from './world.js';
import { createWater, waveHeight } from './water.js';
import { scatterProps } from './props.js';
import { createJetty } from './jetty.js';
import { createTreasure } from './treasure.js';
import { createBoat } from './boat.js';
import { createPlayer } from './player.js';

// ---------- Renderer, scene, camera ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x8fd3ff, 120, 320);

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(70, 45, 90);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.48; // don't go under the water
controls.minDistance = 8;
controls.maxDistance = 220;
controls.enabled = false;

// ---------- Lights ----------
const hemi = new THREE.HemisphereLight(0xcfefff, 0x3a5a40, 0.9);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 1, far: 400 });
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);

// ---------- Water & seabed ----------
const water = createWater(scene);

// Ocean floor beyond the terrain mesh, at the height the terrain flattens out to,
// so the translucent water looks the same everywhere.
const seabed = new THREE.Mesh(
  new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ color: COLORS.seabed, roughness: 1 })
);
seabed.position.y = SEABED_Y;
seabed.receiveShadow = true;
scene.add(seabed);

// ---------- Wind ----------
// angle uses the boat's heading convention: the wind blows towards (-sin a, -cos a).
const wind = { base: Math.random() * Math.PI * 2, angle: 0, strength: 1 };
let simTime = 0; // seconds of simulation: the sum of clamped frame steps
const windSwing = (t) => 0.5 * Math.sin(t * 0.013) + 0.25 * Math.sin(t * 0.037);
function updateWind(t) {
  wind.angle = wind.base + windSwing(t);
  wind.strength = 0.75 + 0.25 * Math.sin(t * 0.021 + 1);
}

// ---------- Clouds ----------
const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, transparent: true, opacity: 0.95 });
const cloudGeo = new THREE.IcosahedronGeometry(1, 0);
const clouds = new THREE.Group();
for (let i = 0; i < 14; i++) {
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
  c.position.set((Math.random() - 0.5) * 300, 32 + Math.random() * 14, (Math.random() - 0.5) * 300);
  c.userData.speed = 2 + Math.random() * 2;
  clouds.add(c);
}
scene.add(clouds);

function updateClouds(dt) {
  const wx = -Math.sin(wind.angle), wz = -Math.cos(wind.angle);
  for (const c of clouds.children) {
    const v = c.userData.speed * wind.strength * dt;
    c.position.x += wx * v;
    c.position.z += wz * v;
    c.rotation.y = -wind.angle;
    // Wrap around a 340-unit square so the sky never empties.
    if (c.position.x > 170) c.position.x -= 340;
    if (c.position.x < -170) c.position.x += 340;
    if (c.position.z > 170) c.position.z -= 340;
    if (c.position.z < -170) c.position.z += 340;
  }
}

// ---------- Birds ----------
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
  b.userData = { left, right, radius: 18 + Math.random() * 25, height: 18 + Math.random() * 8, phase: Math.random() * 10, speed: 0.25 + Math.random() * 0.2 };
  scene.add(b);
  birds.push(b);
}

function updateBirds(t) {
  for (const b of birds) {
    const u = b.userData;
    const a = t * u.speed + u.phase;
    b.position.set(Math.cos(a) * u.radius, u.height + Math.sin(a * 2) * 1.5, Math.sin(a) * u.radius);
    b.rotation.y = -a; // face along the circle
    const flap = Math.sin(t * 10 + u.phase) * 0.5;
    u.left.rotation.z = flap;
    u.right.rotation.z = -flap;
  }
}

// ---------- Stars ----------
const starGeo = new THREE.BufferGeometry();
const starPos = [];
for (let i = 0; i < 1500; i++) {
  const v = new THREE.Vector3().randomDirection();
  v.y = Math.abs(v.y);
  v.multiplyScalar(450);
  starPos.push(v.x, v.y, v.z);
}
starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.4, transparent: true, opacity: 0, fog: false }));
scene.add(stars);

// ---------- World rules shared by the boat and the walker ----------
let jetty = null;
let props = null;
let treasure = null;

const onJetty = (x, z) => jetty.contains(x, z, 0);
const groundAt = (x, z) => (onJetty(x, z) ? Math.max(jetty.deckY, heightAt(x, z)) : heightAt(x, z));
const canStand = (x, z) => onJetty(x, z) || heightAt(x, z) > -0.35;
const boatBlocked = (x, z) => heightAt(x, z) > -0.6 || jetty.contains(x, z, 0.9);

// ---------- Boat & player ----------
const boat = createBoat({ scene, isBlocked: boatBlocked, waveHeight });
const player = createPlayer({
  camera, domElement: renderer.domElement, groundAt, canStand, getObstacles: () => props?.obstacles,
});

// ---------- Modes: 'sail' (follow cam), 'walk' (first person), 'orbit' (free cam) ----------
let mode = 'sail';
let playMode = 'sail'; // which of sail/walk 'orbit' returns to

const ui = {
  prompt: document.getElementById('prompt'),
  toast: document.getElementById('toast'),
  hint: document.getElementById('hint'),
  arrow: document.getElementById('arrow'),
  wind: document.getElementById('wind-text'),
  sail: document.getElementById('sail-text'),
  treasure: document.getElementById('treasure-text'),
  crosshair: document.getElementById('crosshair'),
  lockHint: document.getElementById('lock-hint'),
  camBtn: document.getElementById('camera'),
};

const HINTS = {
  sail: 'W sail · S back-paddle · A/D steer · E dock / go ashore · C free camera',
  walk: 'WASD walk · Shift run · Space jump · mouse look · E board boat · C free camera',
  orbit: 'Drag to orbit · scroll to zoom · right-drag to pan · C to go back',
};

function setMode(next) {
  if (next !== 'walk') player.look.unlock();
  controls.enabled = next === 'orbit';
  if (next === 'orbit') {
    controls.target.copy(playMode === 'walk' ? camera.position : boat.object.position);
    if (playMode === 'walk') {
      // Step the camera back so there's something to orbit around.
      camera.position.add(new THREE.Vector3(0, 8, 14));
    }
  } else {
    playMode = next;
  }
  mode = next;
  ui.hint.textContent = HINTS[mode];
  ui.camBtn.textContent = mode === 'orbit' ? 'Back (C)' : 'Free camera (C)';
  ui.crosshair.hidden = mode !== 'walk';
  updateLockHint();
}

function updateLockHint() {
  ui.lockHint.hidden = !(mode === 'walk' && !player.look.isLocked);
}
player.look.addEventListener('lock', updateLockHint);
player.look.addEventListener('unlock', updateLockHint);
renderer.domElement.addEventListener('click', () => {
  if (mode === 'walk' && !player.look.isLocked) player.look.lock();
});

function toggleOrbit() {
  setMode(mode === 'orbit' ? playMode : 'orbit');
}
ui.camBtn.addEventListener('click', toggleOrbit);

// ---------- Getting on and off the boat ----------
function goAshore(x, z) {
  // Face away from the boat, towards the island.
  const ax = x - boat.state.x, az = z - boat.state.z;
  const len = Math.hypot(ax, az) || 1;
  player.placeAt(x, z, x + (ax / len) * 10, z + (az / len) * 10);
  setMode('walk');
}

// Nearest spot you could step onto, within reach of the boat.
function nearestLanding() {
  let best = null;
  for (let r = 2; r <= 7; r += 1) {
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const x = boat.state.x + Math.cos(a) * r, z = boat.state.z + Math.sin(a) * r;
      if (heightAt(x, z) > 0.2 && !props.obstacles.near(x, z, 0.4)) {
        best = { x, z };
        break;
      }
    }
    if (best) break;
  }
  return best;
}

// What E would do right now, if anything.
function currentAction() {
  if (mode === 'sail') {
    const b = boat.state;
    if (Math.hypot(b.x - jetty.berth.x, b.z - jetty.berth.z) < 10 && Math.abs(b.speed) < 7) {
      return {
        label: 'Dock at the jetty',
        run: () => {
          boat.moorAt(jetty.berth.x, jetty.berth.z, jetty.berth.heading);
          player.placeAt(jetty.landing.x, jetty.landing.z, jetty.landing.lookAt.x, jetty.landing.lookAt.z);
          setMode('walk');
        },
      };
    }
    if (Math.abs(b.speed) < 8) {
      const spot = nearestLanding();
      if (spot) return { label: 'Drop anchor and go ashore', run: () => { boat.anchor(); goAshore(spot.x, spot.z); } };
    }
  } else if (mode === 'walk') {
    const p = player.state;
    if (Math.hypot(p.x - boat.state.x, p.z - boat.state.z) < 7.5) {
      return { label: 'Board the boat', run: () => setMode('sail') };
    }
  }
  return null;
}

// ---------- Keyboard ----------
const keys = new Set();
const input = { forward: false, back: false, left: false, right: false, run: false, jump: false };
let action = null;

window.addEventListener('keydown', (e) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (!e.repeat) {
    if (e.code === 'KeyC') toggleOrbit();
    if (e.code === 'KeyE' && action) action.run();
  }
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

function readInput() {
  input.forward = keys.has('KeyW') || keys.has('ArrowUp');
  input.back = keys.has('KeyS') || keys.has('ArrowDown');
  input.left = keys.has('KeyA') || keys.has('ArrowLeft');
  input.right = keys.has('KeyD') || keys.has('ArrowRight');
  input.run = keys.has('ShiftLeft') || keys.has('ShiftRight');
  input.jump = keys.has('Space');
}
const NO_INPUT = { forward: false, back: false, left: false, right: false, run: false, jump: false };

// ---------- Follow camera ----------
const camGoal = new THREE.Vector3();
function updateFollowCamera(dt) {
  const { x, z, heading } = boat.state;
  // Sit behind (+Z local) and above the boat.
  const cx = x + Math.sin(heading) * 16, cz = z + Math.cos(heading) * 16;
  // Rise over the land (and its trees) between camera and boat, so the view stays clear.
  let ground = -Infinity;
  for (let i = 0.25; i <= 1; i += 0.25) ground = Math.max(ground, heightAt(x + (cx - x) * i, z + (cz - z) * i));
  camGoal.set(cx, Math.max(7.5, ground + 10), cz);
  camera.position.lerp(camGoal, 1 - Math.exp(-3 * dt));
  camera.lookAt(x, 2, z);
}

// ---------- HUD ----------
let toastTimer = 0;
function toast(text) {
  ui.toast.textContent = text;
  ui.toast.classList.add('show');
  toastTimer = 2.5;
}

const camDir = new THREE.Vector3();
function updateHud(dt) {
  // Compass arrow: where the wind blows, relative to the way the camera faces.
  camera.getWorldDirection(camDir);
  const fx = camDir.x, fz = camDir.z;
  const wx = -Math.sin(wind.angle), wz = -Math.cos(wind.angle);
  const deg = Math.atan2(wx * -fz + wz * fx, wx * fx + wz * fz) * THREE.MathUtils.RAD2DEG;
  ui.arrow.style.transform = `rotate(${deg}deg)`;
  ui.wind.textContent = `Wind ${Math.round(wind.strength * 20)} kn`;

  const b = boat.state;
  ui.sail.textContent = playMode === 'sail'
    ? (b.moored ? 'Moored' : `${Math.abs(b.speed).toFixed(1)} kn · ${b.pointOfSail}`)
    : 'On foot';

  ui.treasure.textContent = `Treasure ${treasure.found} / ${treasure.total}`;

  ui.prompt.hidden = !action;
  if (action) ui.prompt.innerHTML = `<kbd>E</kbd> ${action.label}`;

  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) ui.toast.classList.remove('show');
  }
}

// ---------- Island (re)generation ----------
let island = null;
function generate() {
  if (island) {
    scene.remove(island);
    island.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      else if (o.userData.ownsGeometry) o.geometry.dispose();
    });
  }
  newSeed();
  const terrain = buildTerrain();
  terrain.userData.ownsGeometry = true;
  water.setHeightMap(buildHeightTexture());
  jetty = createJetty();
  props = scatterProps((x, z) => jetty.contains(x, z, 2.5));
  treasure = createTreasure((x, z) => !jetty.contains(x, z, 3) && !props.obstacles.near(x, z, 1.0));

  island = new THREE.Group();
  island.add(terrain, jetty.group, props.group, treasure.group);
  scene.add(island);

  // Start (or restart) tied up at the jetty, with a breeze blowing across it so
  // you can sail straight off (not stuck pointing into the wind).
  boat.moorAt(jetty.berth.x, jetty.berth.z, jetty.berth.heading);
  const across = jetty.berth.heading + (Math.random() < 0.5 ? 1 : -1) * Math.PI / 2;
  wind.base = across + (Math.random() - 0.5) * 0.6 - windSwing(simTime);
  if (playMode === 'walk') {
    player.placeAt(jetty.landing.x, jetty.landing.z, jetty.landing.lookAt.x, jetty.landing.lookAt.z);
  }
}
generate();
document.getElementById('regen').addEventListener('click', (e) => { e.currentTarget.blur(); generate(); });

// ---------- Day / night ----------
const SKY = {
  day: new THREE.Color(0x8fd3ff),
  dusk: new THREE.Color(0xff9a6b),
  night: new THREE.Color(0x0b1430),
};
const skyColor = new THREE.Color();
let timeOfDay = 0.3; // 0..1, 0.25 = sunrise-ish, 0.5 = noon
let timeRunning = true;

function updateSky() {
  const angle = (timeOfDay - 0.25) * Math.PI * 2;
  const elev = Math.sin(angle); // -1..1
  // Keep the shadow area centred on whatever the camera is looking at.
  const focus = mode === 'orbit' ? controls.target : mode === 'walk' ? camera.position : boat.object.position;
  sun.target.position.set(focus.x, 0, focus.z);
  sun.position.set(focus.x + Math.cos(angle) * 120, elev * 120, focus.z + 40);

  const dayAmt = smoothstep(-0.05, 0.35, elev);
  const duskAmt = 1 - Math.min(1, Math.abs(elev) / 0.25);

  skyColor.copy(SKY.night).lerp(SKY.day, dayAmt).lerp(SKY.dusk, duskAmt * 0.6);
  scene.background = skyColor;
  scene.fog.color.copy(skyColor);

  sun.intensity = 2.4 * smoothstep(-0.05, 0.2, elev);
  sun.color.setHSL(0.09, 1, 0.5 + 0.5 * smoothstep(0, 0.4, elev));
  hemi.intensity = 0.25 + 0.75 * dayAmt;
  stars.material.opacity = 1 - smoothstep(-0.2, 0.05, elev);
}

// ---------- UI buttons ----------
const cycleBtn = document.getElementById('cycle');
cycleBtn.addEventListener('click', () => {
  cycleBtn.blur();
  timeRunning = !timeRunning;
  cycleBtn.textContent = timeRunning ? 'Pause time' : 'Resume time';
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

setMode('sail');

// ---------- Loop ----------
let last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = THREE.MathUtils.clamp((now - last) / 1000, 0, 0.1); // no huge jumps after a stall
  last = now;
  const t = (simTime += dt);

  if (timeRunning) timeOfDay = (timeOfDay + dt / 90) % 1; // full day in 90s
  updateWind(t);
  updateSky();
  water.update(t);
  updateClouds(dt);
  updateBirds(t);

  readInput();
  boat.update(dt, t, mode === 'sail' ? input : NO_INPUT, wind);
  if (mode === 'walk') player.update(dt, input);

  const picked = treasure.update(
    dt, t,
    playMode === 'walk' ? player.state : null,
    playMode === 'sail' ? boat.state : null
  );
  if (picked) {
    toast(treasure.found === treasure.total
      ? 'All treasure found! Try a new island.'
      : `Treasure found! ${treasure.found} / ${treasure.total}`);
  }

  action = currentAction();

  if (mode === 'sail') updateFollowCamera(dt);
  else if (mode === 'orbit') controls.update();

  updateHud(dt);
  renderer.render(scene, camera);
});
