import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { heightAt, COLORS, SEABED_Y, WORLD_RADIUS } from './world.js';
import { randomSeed } from './rng.js';
import { createWater, waveHeight } from './water.js';
import { createSky } from './sky.js';
import { createEnvironment } from './environment.js';
import { buildWorld } from './generate.js';
import { createRules } from './rules.js';
import { createInteractions } from './interactions.js';
import { createBoat } from './boat.js';
import { createPlayer } from './player.js';
import { createAudio } from './audio.js';
import { createHud } from './hud.js';
import { createMenus } from './menus.js';
import { createHunt } from './hunt.js';
import { createTouchControls } from './touch.js';
import { loadSettings, saveSettings, detectQuality, QUALITY, QUALITY_ORDER } from './settings.js';
import { recordCatch, dailySeed, formatTime } from './save.js';

const params = new URLSearchParams(location.search);
const settings = loadSettings();
let qualityName = settings.quality === 'auto' ? detectQuality() : settings.quality;
let quality = QUALITY[qualityName];

// ---------- Renderer, scene, camera ----------
const renderer = new THREE.WebGLRenderer({ antialias: quality.antialias });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.pixelRatio));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x8fd3ff, 120, 320);

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 1000);
// Portrait phones need a wider view, or the boat fills the screen.
const fitFov = () => {
  camera.fov = camera.aspect < 1 ? 72 : 55;
  camera.updateProjectionMatrix();
};
fitFov();
camera.position.set(110, 50, 110);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.48; // don't go under the water
controls.minDistance = 8;
controls.maxDistance = 260;
controls.enabled = false;

// ---------- Lights ----------
const hemi = new THREE.HemisphereLight(0xcfefff, 0x3a5a40, 0.9);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(quality.shadowMap, quality.shadowMap);
Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 1, far: 400 });
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);

// ---------- Water, seabed, sky, weather ----------
const water = createWater(scene, { segments: quality.water });

// Ocean floor beyond the terrain meshes, so the translucent water looks the same everywhere.
const seabed = new THREE.Mesh(
  new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ color: COLORS.seabed, roughness: 1 })
);
seabed.position.y = SEABED_Y;
seabed.receiveShadow = true;
scene.add(seabed);

const sky = createSky(scene, { sun, hemi, water });
const audio = createAudio();
audio.setVolume(settings.volume);
const env = createEnvironment(scene, {
  rainCount: quality.rain,
  onThunder: (delay, strength) => audio.play.thunder(delay, strength),
});
if (params.get('weather')) env.force(params.get('weather'));
if (params.get('tide')) env.setTide({ low: -1, high: 1 }[params.get('tide')] ?? Number(params.get('tide')));

// ---------- World, boat, player ----------
let world = null; // everything built from the current seed (see generate.js)
const rules = createRules(() => world);

const boat = createBoat({
  scene,
  isBlocked: rules.boatBlocked,
  floorAt: heightAt,
  waveHeight,
  worldRadius: WORLD_RADIUS,
});
const player = createPlayer({
  camera,
  domElement: renderer.domElement,
  groundAt: rules.groundAt,
  canStand: rules.canStand,
  getObstacles: () => (rules.onGallery ? null : world?.obstacles),
  onStep: () => audio.play.step(rules.surfaceAt(player.state.x, player.state.z)),
});
player.setHeadBob(settings.headBob);
player.setSensitivity(settings.sensitivity);

const hud = createHud();
hud.setShowFps(settings.showFps || params.has('fps'));
const hunt = createHunt();

// ---------- Modes ----------
// 'intro' (start screen, camera circles the island), 'sail' (follow cam),
// 'walk' (first person), 'orbit' (free cam).
let mode = 'intro';
let playMode = 'sail'; // which of sail/walk 'orbit' returns to
let paused = false;
let ignoreUnlock = false; // set when we release the mouse ourselves, so it doesn't open the menu

const HINTS = {
  intro: '',
  sail: 'W sail · S back-paddle · A/D steer · E dock / go ashore / fish · M map · C free camera · Esc menu',
  walk: 'WASD walk · Shift run · Space jump · mouse look · E interact · M map · C free camera · Esc menu',
  orbit: 'Drag to orbit · scroll to zoom · right-drag to pan · C to go back',
};
const ui = {
  hint: document.getElementById('hint'),
  crosshair: document.getElementById('crosshair'),
  lockHint: document.getElementById('lock-hint'),
  camBtn: document.getElementById('camera'),
  jumpBtn: document.getElementById('jump-btn'),
};

function releaseMouse() {
  if (!player.look.isLocked) return;
  ignoreUnlock = true;
  player.look.unlock();
}

function setMode(next) {
  if (next !== 'walk') releaseMouse();
  controls.enabled = next === 'orbit';
  if (next === 'orbit') {
    controls.target.copy(playMode === 'walk' ? camera.position : boat.object.position);
    if (playMode === 'walk') camera.position.add(new THREE.Vector3(0, 8, 14)); // step back to see yourself
  } else if (next === 'sail' || next === 'walk') {
    playMode = next;
  }
  if (next !== 'walk') rules.onGallery = false;
  mode = next;
  ui.hint.textContent = HINTS[mode];
  ui.camBtn.innerHTML =
    mode === 'orbit' ? 'Back <span class="key">(C)</span>' : 'Free camera <span class="key">(C)</span>';
  ui.crosshair.hidden = mode !== 'walk';
  ui.jumpBtn.hidden = mode !== 'walk';
  updateLockHint();
}

function updateLockHint() {
  ui.lockHint.hidden = !(mode === 'walk' && !player.look.isLocked && !touch.enabled && !paused);
}

const lookEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const touch = createTouchControls({
  canvas: renderer.domElement,
  getMode: () => mode,
  onLook: (dx, dy) => {
    // Same feel as mouse look: yaw on X, pitch on Y, no roll.
    const k = 0.005 * settings.sensitivity;
    lookEuler.setFromQuaternion(camera.quaternion);
    lookEuler.y -= dx * k;
    lookEuler.x = THREE.MathUtils.clamp(lookEuler.x - dy * k, -1.4, 1.4);
    camera.quaternion.setFromEuler(lookEuler);
  },
});

player.look.addEventListener('lock', updateLockHint);
player.look.addEventListener('unlock', () => {
  // Escape while the mouse is captured never reaches the page, so treat losing it as "pause".
  if (!ignoreUnlock && mode === 'walk' && !paused) menus.openPause();
  ignoreUnlock = false;
  updateLockHint();
});
renderer.domElement.addEventListener('click', () => {
  if (mode === 'walk' && !player.look.isLocked && !touch.enabled && !paused) player.look.lock();
});

function toggleOrbit() {
  if (mode === 'intro') return;
  setMode(mode === 'orbit' ? playMode : 'orbit');
}
ui.camBtn.addEventListener('click', (e) => {
  e.currentTarget.blur();
  toggleOrbit();
});

const interactions = createInteractions({
  getWorld: () => world,
  rules,
  boat,
  player,
  audio,
  getMode: () => mode,
  getPlayMode: () => playMode,
  setMode,
});

// ---------- Input ----------
const keys = new Set();
const input = { forward: false, back: false, left: false, right: false, run: false, jump: false };
const NO_INPUT = { forward: false, back: false, left: false, right: false, run: false, jump: false };
let action = null;

function runAction() {
  if (!action || paused) return;
  hunt.start();
  action.run();
}

window.addEventListener('keydown', (e) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.code === 'Escape') {
    menus.escape();
    return;
  }
  if (!e.repeat && !paused && mode !== 'intro') {
    if (e.code === 'KeyC') toggleOrbit();
    if (e.code === 'KeyE') runAction();
    if (e.code === 'KeyM') hud.minimap.toggle();
    if (e.code === 'KeyJ') menus.openJournal();
  }
  if (!e.repeat && e.code === 'KeyN') audio.toggleMute();
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
document.getElementById('prompt').addEventListener('click', runAction);

function readInput() {
  input.forward = keys.has('KeyW') || keys.has('ArrowUp');
  input.back = keys.has('KeyS') || keys.has('ArrowDown');
  input.left = keys.has('KeyA') || keys.has('ArrowLeft');
  input.right = keys.has('KeyD') || keys.has('ArrowRight');
  input.run = keys.has('ShiftLeft') || keys.has('ShiftRight');
  input.jump = keys.has('Space');
  touch.apply(input);
  // The hunt's clock starts with your first move.
  if (input.forward || input.back || input.left || input.right || input.jump) hunt.start();
}

// ---------- Cameras ----------
const camGoal = new THREE.Vector3();
function updateFollowCamera(dt) {
  const { x, z, heading } = boat.state;
  const cx = x + Math.sin(heading) * 16,
    cz = z + Math.cos(heading) * 16;
  // Rise over the land (and its trees) between camera and boat, so the view stays clear.
  let ground = -Infinity;
  for (let i = 0.25; i <= 1; i += 0.25) ground = Math.max(ground, heightAt(x + (cx - x) * i, z + (cz - z) * i));
  camGoal.set(cx, Math.max(7.5, ground + 10), cz);
  camera.position.lerp(camGoal, 1 - Math.exp(-3 * dt));
  camera.lookAt(x, 2, z);
}

// Behind the start screen: a slow circle around the main island.
function updateIntroCamera(t) {
  const a = t * 0.04 + 0.6;
  camera.position.set(Math.cos(a) * 125, 48, Math.sin(a) * 125);
  camera.lookAt(0, 2, 0);
}

// ---------- Building islands ----------
const initialSeed = parseInt(params.get('seed'), 10) > 0 ? parseInt(params.get('seed'), 10) : dailySeed();

// keepPlace: rebuild in place (e.g. after a quality change) without moving the boat or you.
function generate(seed, { keepPlace = false } = {}) {
  hunt.save();
  if (world) {
    scene.remove(world.group);
    world.dispose();
  }
  world = buildWorld(seed, quality);
  scene.add(world.group);
  water.setHeightMaps(world.heightMaps);
  world.fishing.onEvent(onFishingEvent);
  env.aimWind(world.windAngle, simTime);

  if (!keepPlace) {
    rules.onGallery = false;
    boat.moorAt(world.jetty.berth.x, world.jetty.berth.z, world.jetty.berth.heading);
    if (playMode === 'walk') {
      const l = world.jetty.landing;
      player.placeAt(l.x, l.z, l.lookAt.x, l.lookAt.z);
    }
  }

  hunt.load(seed, world.treasure);
  hud.minimap.paintTerrain();
  hud.setIsland(seed);

  // Put the seed in the address bar so the link rebuilds this exact island.
  const url = new URL(location.href);
  url.searchParams.set('seed', seed);
  if (seed !== initialSeed) url.searchParams.delete('beat');
  history.replaceState(null, '', url);
}

function changeIsland(seed, { stayOnStart = false } = {}) {
  const s = seed ?? randomSeed();
  hunt.setChallenge(null);
  generate(s);
  if (stayOnStart) menus.showStart({ seed: s, best: hunt.best, challenge: null });
  else {
    setMode('sail');
    hud.toast(`Welcome to island #${s}`);
  }
}

function shareLink() {
  const url = new URL(location.href);
  for (const k of ['time', 'weather', 'tide', 'fps', 'play']) url.searchParams.delete(k);
  if (hunt.best !== null) url.searchParams.set('beat', Math.ceil(hunt.best));
  else url.searchParams.delete('beat');
  return url.toString();
}

async function share() {
  const url = shareLink();
  const text =
    hunt.best !== null
      ? `I found all the treasure on Poly Island #${world.seed} in ${formatTime(hunt.best)}. Can you beat it?`
      : `Come explore Poly Island #${world.seed} with me.`;
  try {
    if (navigator.share && touch.enabled) await navigator.share({ title: 'Poly Island', text, url });
    else {
      await navigator.clipboard.writeText(url);
      hud.toast(hunt.best !== null ? 'Challenge link copied!' : 'Link copied: anyone who opens it gets this island');
    }
  } catch {
    hud.toast(url, 6);
  }
}
document.getElementById('share').addEventListener('click', (e) => {
  e.currentTarget.blur();
  share();
});

// ---------- Events from the world ----------
function onFishingEvent(kind, text, fish) {
  if (kind === 'cast') audio.play.cast();
  if (kind === 'bite') audio.play.bite();
  if (kind === 'miss') {
    audio.play.splash();
    hud.toast(text, 1.8);
  }
  if (kind === 'catch') {
    audio.play.splash();
    const { first, record } = recordCatch(fish.name, fish.kg);
    hud.toast(first ? `${text} New species for your journal!` : record ? `${text} A new record!` : text, 3);
  }
}

function onTreasure(picked) {
  const result = hunt.found(world.treasure);
  if (result.finished) {
    audio.play.fanfare();
    const time = formatTime(result.time);
    hud.toast(
      result.beatChallenge
        ? `All treasure in ${time}: you beat the challenge!`
        : result.newBest
          ? `All treasure in ${time}: a new best!`
          : `All treasure found in ${time}`,
      5
    );
  } else {
    audio.play.chime();
    const sunk = picked.some((p) => p.kind === 'sandbar');
    hud.toast(`${sunk ? 'Sunken treasure!' : 'Treasure found!'} ${world.treasure.found} / ${world.treasure.total}`);
  }
}

// ---------- Menus and settings ----------
function applyQuality(name, { rebuild }) {
  qualityName = name;
  quality = QUALITY[name];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.pixelRatio));
  if (sun.shadow.mapSize.x !== quality.shadowMap) {
    sun.shadow.mapSize.set(quality.shadowMap, quality.shadowMap);
    sun.shadow.map?.dispose();
    sun.shadow.map = null; // recreated at the new size on the next render
  }
  env.setRainCount(quality.rain);
  water.setDetail(quality.water);
  // Tree density needs the world rebuilt (same seed, same places, just more or fewer drawn).
  if (rebuild && world) generate(world.seed, { keepPlace: true });
}

const menus = createMenus({
  settings,
  onStart: () => {
    setMode('sail');
    hud.toast(
      hunt.done
        ? 'You found everything here. Explore, fish, or try another island.'
        : 'Find all the treasure! The clock starts when you move.',
      4
    );
  },
  onPause: (p) => {
    paused = p;
    document.body.classList.toggle('paused', p);
    audio.setPaused(p);
    if (p) releaseMouse();
    updateLockHint();
  },
  onResume: () => {
    if (mode === 'walk' && !touch.enabled) player.look.lock();
  },
  onSettings: (change) => {
    Object.assign(settings, change);
    saveSettings(settings);
    if ('quality' in change) {
      const name = settings.quality === 'auto' ? detectQuality() : settings.quality;
      applyQuality(name, { rebuild: true });
    }
    if ('volume' in change) audio.setVolume(settings.volume);
    if ('sensitivity' in change) player.setSensitivity(settings.sensitivity);
    if ('headBob' in change) player.setHeadBob(settings.headBob);
    if ('showFps' in change) hud.setShowFps(settings.showFps);
  },
  onIsland: (seed, opts) => changeIsland(seed, opts),
  onRestart: () => {
    hunt.reset();
    generate(world.seed);
    setMode('sail');
    hud.toast('The treasure is back. The clock starts when you move.');
  },
  onShare: share,
});

// 'auto' quality: if it's struggling, step down a level (once every few seconds at most).
let perfFrames = 0,
  perfTime = 0;
function adaptQuality(frameTime) {
  if (settings.quality !== 'auto' || paused || mode === 'intro' || qualityName === 'low') return;
  if (frameTime > 1) return; // a hidden tab or a stall, not the frame rate
  perfFrames++;
  perfTime += frameTime;
  if (perfTime < 4) return;
  const fps = perfFrames / perfTime;
  perfFrames = perfTime = 0;
  if (fps < 28) {
    applyQuality(QUALITY_ORDER[QUALITY_ORDER.indexOf(qualityName) - 1], { rebuild: false });
    hud.toast('Lowered graphics quality for smoother play', 2.5);
  }
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  fitFov();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
window.addEventListener('pagehide', () => hunt.save());

// ---------- Ambient sound inputs ----------
// How close the listener is to a shoreline: 1 right at the waterline, 0 far away.
function shoreProximity(x, z, level) {
  const selfLand = heightAt(x, z) > level;
  let best = 0;
  for (const [r, w] of [
    [4, 1],
    [10, 0.65],
    [22, 0.3],
  ]) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      if (heightAt(x + Math.cos(a) * r, z + Math.sin(a) * r) > level !== selfLand) {
        best = Math.max(best, w);
        break;
      }
    }
    if (best) break;
  }
  return best;
}
let shore = 0;
let shoreTimer = 0;

// ---------- Start ----------
let simTime = 0; // seconds of simulation: the sum of frame steps, frozen while paused
let timeOfDay = 0.3; // 0..1, 0.25 = sunrise-ish, 0.5 = noon
// ?time=0.9 starts at a given time of day (0.5 = noon, 0.0 = midnight).
const timeParam = parseFloat(params.get('time'));
if (Number.isFinite(timeParam)) timeOfDay = ((timeParam % 1) + 1) % 1;

generate(initialSeed);
hunt.setChallenge(parseInt(params.get('beat'), 10));
setMode('intro');
if (params.has('play')) {
  menus.hideStart();
  setMode('sail');
} // skip the start screen
else menus.showStart({ seed: initialSeed, best: hunt.best, challenge: hunt.challenge });

// ---------- Loop ----------
let last = performance.now();
let night = 0;
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const frameTime = Math.max(0, (now - last) / 1000);
  const realDt = Math.min(frameTime, 0.1); // the game never jumps more than this after a stall
  last = now;
  const dt = paused ? 0 : realDt;
  const t = (simTime += dt);

  if (settings.dayLength > 0) timeOfDay = (timeOfDay + dt / settings.dayLength) % 1;
  const weather = env.update(dt, t, camera, night);
  const focus =
    mode === 'orbit'
      ? controls.target
      : mode === 'walk'
        ? camera.position
        : mode === 'intro'
          ? world.islands[0]
          : boat.object.position;
  ({ night } = sky.update(timeOfDay, focus, camera.position, weather.overcast, env.flash));
  water.update(t);

  world.jetty.setNight(night, t);
  boat.setNight(night, t + 1.7);
  world.treasure.setNight(night);
  world.lighthouse.setNight(night);
  world.lighthouse.update(t);
  const flag = world.cairn.userData.flag;
  flag.rotation.y = Math.atan2(Math.cos(env.wind.angle), -Math.sin(env.wind.angle)) + Math.sin(t * 7) * 0.15;

  const playing = !paused && (mode === 'sail' || mode === 'walk');
  if (playing) readInput();
  boat.update(dt, t, playing && mode === 'sail' ? input : NO_INPUT, env.wind);
  if (playing && mode === 'walk') player.update(dt, input);

  const picked = world.treasure.update(
    dt,
    t,
    playMode === 'walk' && mode !== 'intro' ? player.state : null,
    playMode === 'sail' && mode !== 'intro' ? boat.state : null
  );
  if (picked.length) onTreasure(picked);
  hunt.tick(dt);

  world.fishing.update(dt, t, interactions.angler());
  action = playing ? interactions.current() : null;

  if (mode === 'intro') updateIntroCamera(t);
  else if (mode === 'sail') updateFollowCamera(dt);
  else if (mode === 'orbit') controls.update();

  // Sound follows whoever you are: the boat, or your ears on foot.
  shoreTimer -= realDt;
  const listener = mode === 'intro' ? { x: 70, z: 0 } : playMode === 'sail' ? boat.state : player.state;
  if (shoreTimer <= 0) {
    shoreTimer = 0.2;
    shore = shoreProximity(listener.x, listener.z, env.tide.level);
  }
  const height = playMode === 'walk' ? player.state.y : 0;
  audio.update(realDt, {
    t,
    shore,
    wind: env.wind.strength,
    rain: weather.rain,
    exposure: playMode === 'sail' ? 1 : rules.onGallery ? 1.4 : 0.35 + THREE.MathUtils.clamp(height / 14, 0, 0.65),
    sailing: playMode === 'sail' && !boat.state.moored && !paused,
    speed: boat.state.speed,
  });

  hud.update(realDt, {
    camera,
    renderer,
    boat,
    player,
    playMode,
    action,
    frameTime,
    world,
    wind: env.wind,
    tide: env.tide,
    weatherLabel: env.label,
    treasure: world.treasure,
    fishing: world.fishing,
    hunt,
    onGallery: rules.onGallery,
    swimming: playMode === 'walk' && rules.isSwimming(player.state.x, player.state.z),
    quality: qualityName,
  });
  adaptQuality(frameTime);
  renderer.render(scene, camera);
});

// Dev-server only (stripped from production builds): a handle for poking at the game from the console.
if (import.meta.env.DEV) {
  window.__poly = {
    boat,
    player,
    setMode,
    camera,
    controls,
    env,
    hunt,
    rules,
    menus,
    get world() {
      return world;
    },
    get action() {
      return action;
    },
    get mode() {
      return mode;
    },
    get quality() {
      return qualityName;
    },
    setTime(v) {
      timeOfDay = v;
    },
  };
}
