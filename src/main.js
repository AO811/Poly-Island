import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { heightAt, useSeed, buildTerrain, buildHeightTexture, COLORS, SEABED_Y } from './world.js';
import { rand, randomSeed } from './rng.js';
import { createWater, waveHeight } from './water.js';
import { createSky } from './sky.js';
import { scatterProps, swayUniforms } from './props.js';
import { createJetty } from './jetty.js';
import { createLighthouse } from './lighthouse.js';
import { createTreasure } from './treasure.js';
import { createFishing } from './fishing.js';
import { createBoat } from './boat.js';
import { createPlayer } from './player.js';
import { createAudio } from './audio.js';
import { createMinimap } from './minimap.js';
import { createTouchControls } from './touch.js';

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
// Portrait phones need a wider view, or the boat fills the screen.
const fitFov = () => { camera.fov = camera.aspect < 1 ? 72 : 55; camera.updateProjectionMatrix(); };
fitFov();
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

// ---------- Water, seabed, sky ----------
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

const sky = createSky(scene, { sun, hemi, water });

// ---------- Wind ----------
// angle uses the boat's heading convention: the wind blows towards (-sin a, -cos a).
const wind = { base: 0, angle: 0, strength: 1 };
let simTime = 0; // seconds of simulation: the sum of clamped frame steps
const windSwing = (t) => 0.5 * Math.sin(t * 0.013) + 0.25 * Math.sin(t * 0.037);
function updateWind(t) {
  wind.angle = wind.base + windSwing(t);
  wind.strength = 0.75 + 0.25 * Math.sin(t * 0.021 + 1);
  // The trees lean the same way the boat is pushed.
  swayUniforms.uTime.value = t;
  swayUniforms.uWind.value.set(-Math.sin(wind.angle), -Math.cos(wind.angle)).multiplyScalar(wind.strength);
}

// ---------- Clouds (atmosphere only: not part of the seeded island) ----------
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

function updateClouds(dt, night) {
  const wx = -Math.sin(wind.angle), wz = -Math.cos(wind.angle);
  cloudMat.color.setScalar(1 - 0.75 * night);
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

// ---------- World rules shared by the boat and the walker ----------
let jetty = null;
let lighthouse = null;
let props = null;
let treasure = null;
let fishing = null;
let onGallery = false; // standing up on the lighthouse

const onJetty = (x, z) => jetty.contains(x, z, 0);
const groundAt = (x, z) => {
  if (onGallery) return lighthouse.galleryY;
  return onJetty(x, z) ? Math.max(jetty.deckY, heightAt(x, z)) : heightAt(x, z);
};
const canStand = (x, z) => (onGallery ? lighthouse.onGallery(x, z) : onJetty(x, z) || heightAt(x, z) > -0.35);
const boatBlocked = (x, z) => heightAt(x, z) > -0.6 || jetty.contains(x, z, 0.9);

function surfaceAt(x, z) {
  if (onGallery) return 'metal';
  if (onJetty(x, z)) return 'wood';
  const h = heightAt(x, z);
  if (h < 1.2) return 'sand';
  if (h > 9.5) return 'rock';
  return 'grass';
}

// ---------- Boat, player, sound ----------
const audio = createAudio();
const boat = createBoat({ scene, isBlocked: boatBlocked, waveHeight });
const player = createPlayer({
  camera, domElement: renderer.domElement, groundAt, canStand,
  getObstacles: () => (onGallery ? null : props?.obstacles),
  onStep: () => audio.play.step(surfaceAt(player.state.x, player.state.z)),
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
  fish: document.getElementById('fish-text'),
  seed: document.getElementById('seed-text'),
  crosshair: document.getElementById('crosshair'),
  lockHint: document.getElementById('lock-hint'),
  camBtn: document.getElementById('camera'),
  muteBtn: document.getElementById('mute'),
  jumpBtn: document.getElementById('jump-btn'),
};

const HINTS = {
  sail: 'W sail · S back-paddle · A/D steer · E dock / go ashore / fish · M map · C free camera',
  walk: 'WASD walk · Shift run · Space jump · mouse look · E interact · M map · C free camera',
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
  ui.camBtn.innerHTML = mode === 'orbit' ? 'Back <span class="key">(C)</span>' : 'Free camera <span class="key">(C)</span>';
  ui.crosshair.hidden = mode !== 'walk';
  ui.jumpBtn.hidden = mode !== 'walk';
  updateLockHint();
}

function updateLockHint() {
  ui.lockHint.hidden = !(mode === 'walk' && !player.look.isLocked && !touch.enabled);
}

const touch = createTouchControls({
  canvas: renderer.domElement,
  getMode: () => mode,
  onLook: (dx, dy) => {
    // Same feel as mouse look: yaw on X, pitch on Y, no roll.
    lookEuler.setFromQuaternion(camera.quaternion);
    lookEuler.y -= dx * 0.005;
    lookEuler.x = THREE.MathUtils.clamp(lookEuler.x - dy * 0.005, -1.4, 1.4);
    camera.quaternion.setFromEuler(lookEuler);
  },
});
const lookEuler = new THREE.Euler(0, 0, 0, 'YXZ');

player.look.addEventListener('lock', updateLockHint);
player.look.addEventListener('unlock', updateLockHint);
renderer.domElement.addEventListener('click', () => {
  if (mode === 'walk' && !player.look.isLocked && !touch.enabled) player.look.lock();
});

function toggleOrbit() {
  setMode(mode === 'orbit' ? playMode : 'orbit');
}
ui.camBtn.addEventListener('click', (e) => { e.currentTarget.blur(); toggleOrbit(); });

// ---------- Getting on and off the boat, up and down the lighthouse ----------
function goAshore(x, z) {
  // Face away from the boat, towards the island.
  const ax = x - boat.state.x, az = z - boat.state.z;
  const len = Math.hypot(ax, az) || 1;
  player.placeAt(x, z, x + (ax / len) * 10, z + (az / len) * 10);
  setMode('walk');
}

// Nearest spot you could step onto, within reach of the boat.
function nearestLanding() {
  for (let r = 2; r <= 7; r += 1) {
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const x = boat.state.x + Math.cos(a) * r, z = boat.state.z + Math.sin(a) * r;
      if (heightAt(x, z) > 0.2 && !props.obstacles.near(x, z, 0.4)) return { x, z };
    }
  }
  return null;
}

// Who is holding the rod right now (the boat when stopped, or you on foot).
function angler() {
  if (playMode === 'sail') {
    const b = boat.state;
    return { x: b.x, z: b.z, y: boat.object.position.y, canFish: Math.abs(b.speed) < 1.5 };
  }
  const p = player.state;
  return { x: p.x, z: p.z, y: p.y, canFish: !onGallery };
}

// What E (or tapping the prompt) would do right now, if anything.
function currentAction() {
  if (mode === 'orbit') return null;
  const fish = fishing.action(angler());
  if (fishing.busy) return fish; // mid-cast: reel in / strike take priority

  if (mode === 'sail') {
    const b = boat.state;
    if (Math.hypot(b.x - jetty.berth.x, b.z - jetty.berth.z) < 10 && Math.abs(b.speed) < 7) {
      return {
        label: 'Dock at the jetty',
        run: () => {
          boat.moorAt(jetty.berth.x, jetty.berth.z, jetty.berth.heading);
          audio.play.thud();
          player.placeAt(jetty.landing.x, jetty.landing.z, jetty.landing.lookAt.x, jetty.landing.lookAt.z);
          setMode('walk');
        },
      };
    }
    if (fish) return fish;
    if (Math.abs(b.speed) < 8) {
      const spot = nearestLanding();
      if (spot) return { label: 'Drop anchor and go ashore', run: () => { boat.anchor(); goAshore(spot.x, spot.z); } };
    }
    return null;
  }

  // On foot.
  const p = player.state;
  if (onGallery) {
    return {
      label: 'Climb down',
      run: () => {
        onGallery = false;
        const d = lighthouse.doorStep;
        player.placeAt(d.x, d.z, d.lookX, d.lookZ);
      },
    };
  }
  if (lighthouse.nearDoor(p.x, p.z)) {
    return {
      label: 'Climb the lighthouse',
      run: () => {
        onGallery = true;
        const g = lighthouse.galleryStart;
        player.placeAt(g.x, g.z, g.lookX, g.lookZ);
      },
    };
  }
  if (Math.hypot(p.x - boat.state.x, p.z - boat.state.z) < 7.5) {
    return { label: 'Board the boat', run: () => setMode('sail') };
  }
  return fish;
}

// ---------- Keyboard ----------
const keys = new Set();
const input = { forward: false, back: false, left: false, right: false, run: false, jump: false };
let action = null;

function runAction() {
  if (action) action.run();
}

window.addEventListener('keydown', (e) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (!e.repeat) {
    if (e.code === 'KeyC') toggleOrbit();
    if (e.code === 'KeyE') runAction();
    if (e.code === 'KeyM') minimap.toggle();
    if (e.code === 'KeyN') toggleMute();
  }
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
ui.prompt.addEventListener('click', runAction);

function readInput() {
  input.forward = keys.has('KeyW') || keys.has('ArrowUp');
  input.back = keys.has('KeyS') || keys.has('ArrowDown');
  input.left = keys.has('KeyA') || keys.has('ArrowLeft');
  input.right = keys.has('KeyD') || keys.has('ArrowRight');
  input.run = keys.has('ShiftLeft') || keys.has('ShiftRight');
  input.jump = keys.has('Space');
  touch.apply(input);
}
const NO_INPUT = { forward: false, back: false, left: false, right: false, run: false, jump: false };

// ---------- Follow camera ----------
const camGoal = new THREE.Vector3();
function updateFollowCamera(dt) {
  const { x, z, heading } = boat.state;
  const cx = x + Math.sin(heading) * 16, cz = z + Math.cos(heading) * 16;
  // Rise over the land (and its trees) between camera and boat, so the view stays clear.
  let ground = -Infinity;
  for (let i = 0.25; i <= 1; i += 0.25) ground = Math.max(ground, heightAt(x + (cx - x) * i, z + (cz - z) * i));
  camGoal.set(cx, Math.max(7.5, ground + 10), cz);
  camera.position.lerp(camGoal, 1 - Math.exp(-3 * dt));
  camera.lookAt(x, 2, z);
}

// ---------- HUD ----------
const minimap = createMinimap(document.getElementById('minimap'));

let toastTimer = 0;
function toast(text, seconds = 2.5) {
  ui.toast.textContent = text;
  ui.toast.classList.add('show');
  toastTimer = seconds;
}

function toggleMute() {
  const m = audio.toggleMute();
  ui.muteBtn.innerHTML = `${m ? 'Sound off' : 'Sound on'} <span class="key">(N)</span>`;
}
ui.muteBtn.innerHTML = `${audio.muted ? 'Sound off' : 'Sound on'} <span class="key">(N)</span>`;
ui.muteBtn.addEventListener('click', (e) => { e.currentTarget.blur(); toggleMute(); });

const camDir = new THREE.Vector3();
let mapTimer = 0;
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
    : onGallery ? 'Up the lighthouse' : 'On foot';

  ui.treasure.textContent = `Treasure ${treasure.found} / ${treasure.total}`;
  const best = fishing.best;
  ui.fish.textContent = `Fish ${fishing.caught}` + (best ? ` · best ${best.name.toLowerCase()}` : '');

  ui.prompt.hidden = !action;
  if (action) {
    ui.prompt.innerHTML = `<kbd>E</kbd> ${action.label}`;
    ui.prompt.classList.toggle('urgent', !!action.urgent);
  }

  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) ui.toast.classList.remove('show');
  }

  mapTimer -= dt;
  if (mapTimer <= 0) {
    mapTimer = 0.1; // 10 fps is plenty for a map
    minimap.draw({
      jetty, lighthouse, fishing, treasure, boat, player, playMode,
      cameraYaw: Math.atan2(fx, -fz),
    });
  }
}

// ---------- Island (re)generation ----------
let island = null;
let seed = 0;

function generate(newSeed) {
  if (island) {
    scene.remove(island);
    island.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      else if (o.userData.ownsGeometry) o.geometry.dispose();
    });
  }
  seed = newSeed;
  // Everything below draws from the seeded generator in a fixed order,
  // so the same seed always rebuilds the same island.
  useSeed(seed);
  const terrain = buildTerrain();
  terrain.userData.ownsGeometry = true;
  water.setHeightMap(buildHeightTexture());
  jetty = createJetty();
  lighthouse = createLighthouse(jetty.angle);
  const nearLighthouse = (x, z, r) => Math.hypot(x - lighthouse.x, z - lighthouse.z) < r;
  props = scatterProps((x, z) => jetty.contains(x, z, 2.5) || nearLighthouse(x, z, 5));
  props.obstacles.add(lighthouse.x, lighthouse.z, lighthouse.radius);
  treasure = createTreasure((x, z) => !jetty.contains(x, z, 3) && !nearLighthouse(x, z, 5) && !props.obstacles.near(x, z, 1.0));
  fishing = createFishing();
  fishing.onEvent(onFishingEvent);

  island = new THREE.Group();
  island.add(terrain, jetty.group, lighthouse.group, props.group, treasure.group, fishing.group);
  scene.add(island);

  // Start (or restart) tied up at the jetty, with a breeze blowing across it so
  // you can sail straight off (not stuck pointing into the wind).
  boat.moorAt(jetty.berth.x, jetty.berth.z, jetty.berth.heading);
  const across = jetty.berth.heading + (rand() < 0.5 ? 1 : -1) * Math.PI / 2;
  wind.base = across + (rand() - 0.5) * 0.6 - windSwing(simTime);
  onGallery = false;
  if (playMode === 'walk') {
    player.placeAt(jetty.landing.x, jetty.landing.z, jetty.landing.lookAt.x, jetty.landing.lookAt.z);
  }

  minimap.paintTerrain();
  ui.seed.textContent = `Island #${seed}`;
  // Put the seed in the address bar so the link rebuilds this exact island.
  const url = new URL(location.href);
  url.searchParams.set('seed', seed);
  history.replaceState(null, '', url);
}

function onFishingEvent(kind, text) {
  if (kind === 'cast') audio.play.cast();
  if (kind === 'bite') audio.play.bite();
  if (kind === 'catch') { audio.play.splash(); toast(text); }
  if (kind === 'miss') { audio.play.splash(); toast(text, 1.8); }
}

function seedFromUrl() {
  const n = parseInt(new URLSearchParams(location.search).get('seed'), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}
generate(seedFromUrl() ?? randomSeed());

document.getElementById('regen').addEventListener('click', (e) => { e.currentTarget.blur(); generate(randomSeed()); });
document.getElementById('share').addEventListener('click', async (e) => {
  e.currentTarget.blur();
  try {
    await navigator.clipboard.writeText(location.href);
    toast('Link copied: anyone who opens it gets this island');
  } catch {
    toast(location.href, 5);
  }
});

// ---------- Time of day ----------
let timeOfDay = 0.3; // 0..1, 0.25 = sunrise-ish, 0.5 = noon
let timeRunning = true;
const cycleBtn = document.getElementById('cycle');
cycleBtn.addEventListener('click', () => {
  cycleBtn.blur();
  timeRunning = !timeRunning;
  cycleBtn.textContent = timeRunning ? 'Pause time' : 'Resume time';
});
// ?time=0.9 starts at a given time of day (0.5 = noon, 0.0 = midnight); handy for screenshots.
const timeParam = parseFloat(new URLSearchParams(location.search).get('time'));
if (Number.isFinite(timeParam)) timeOfDay = ((timeParam % 1) + 1) % 1;

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  fitFov();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- Ambient sound inputs ----------
// How close the listener is to a shoreline: 1 right at the waterline, 0 far away.
function shoreProximity(x, z) {
  const selfLand = heightAt(x, z) > 0;
  let best = 0;
  for (const [r, w] of [[4, 1], [10, 0.65], [22, 0.3]]) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      if (heightAt(x + Math.cos(a) * r, z + Math.sin(a) * r) > 0 !== selfLand) { best = Math.max(best, w); break; }
    }
    if (best) break;
  }
  return best;
}
let shore = 0;
let shoreTimer = 0;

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
  const focus = mode === 'orbit' ? controls.target : mode === 'walk' ? camera.position : boat.object.position;
  const { night } = sky.update(timeOfDay, focus, camera.position);
  water.update(t);
  updateClouds(dt, night);
  updateBirds(t);
  for (const b of birds) b.visible = night < 0.7;

  jetty.setNight(night, t);
  boat.setNight(night, t + 1.7);
  treasure.setNight(night);
  lighthouse.setNight(night);
  lighthouse.update(t);

  readInput();
  boat.update(dt, t, mode === 'sail' ? input : NO_INPUT, wind);
  if (mode === 'walk') player.update(dt, input);

  const picked = treasure.update(
    dt, t,
    playMode === 'walk' ? player.state : null,
    playMode === 'sail' ? boat.state : null
  );
  if (picked) {
    if (treasure.found === treasure.total) {
      audio.play.fanfare();
      toast('All treasure found! Try a new island.', 4);
    } else {
      audio.play.chime();
      toast(`Treasure found! ${treasure.found} / ${treasure.total}`);
    }
  }

  fishing.update(dt, t, angler());
  action = currentAction();

  if (mode === 'sail') updateFollowCamera(dt);
  else if (mode === 'orbit') controls.update();

  // Sound follows whoever you are: the boat, or your ears on foot.
  shoreTimer -= dt;
  const listener = playMode === 'sail' ? boat.state : player.state;
  if (shoreTimer <= 0) { shoreTimer = 0.2; shore = shoreProximity(listener.x, listener.z); }
  const height = playMode === 'walk' ? player.state.y : 0;
  audio.update(dt, {
    t,
    shore,
    wind: wind.strength,
    exposure: playMode === 'sail' ? 1 : onGallery ? 1.4 : 0.35 + THREE.MathUtils.clamp(height / 14, 0, 0.65),
    sailing: playMode === 'sail' && !boat.state.moored,
    speed: boat.state.speed,
  });

  updateHud(dt);
  renderer.render(scene, camera);
});

// Dev-server only (stripped from production builds): a handle for poking at the game from the console.
if (import.meta.env.DEV) {
  window.__poly = {
    boat, player, setMode, camera, controls,
    get jetty() { return jetty; },
    get lighthouse() { return lighthouse; },
    get fishing() { return fishing; },
    get treasure() { return treasure; },
    get action() { return action; },
    setTime(v) { timeOfDay = v; },
  };
}
