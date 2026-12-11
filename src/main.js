import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { heightAt, shoreProximity, COLORS, SEABED_Y, WORLD_RADIUS } from './world.js';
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
import { recordCatch, recordSighting, loadWildlife, dailySeed, formatTime, isDailySeed } from './save.js';
import { WILDLIFE } from './animals.js';
import {
  createSpyglass,
  findSubject,
  groundBetween,
  treesBetween,
  SPYGLASS_RANGE,
  EYE_RANGE,
  LENS,
} from './spyglass.js';
import { addPhoto } from './photos.js';
import { TRAIL_STEPS } from './trail.js';
import { createTips } from './tips.js';
import { STYLE_LEGACY, STYLE_LATEST, STYLE_ARCHIPELAGO, styleFromLink } from './islands.js';
import { restoreCharts, saveCharts, islandsToChart } from './charts.js';
import { createOrientationGate } from './orientation.js';
import { createKeyboard, emptyInput, isMoving } from './keyboard.js';
import { createCameraRig } from './cameras.js';
import { formatResult, shareOrCopy } from './results.js';
import {
  GAME_MODES,
  createDiscoveryTracker,
  createFishingGoal,
  getDailyRule,
  isTimedGameMode,
  normalizeGameMode,
} from './game-modes.js';

const params = new URLSearchParams(location.search);
const settings = loadSettings();
let qualityName = settings.quality === 'auto' ? detectQuality() : settings.quality;
let quality = QUALITY[qualityName];

// ---------- Renderer, scene, camera ----------
// Without WebGL there's no game: say so plainly instead of leaving a blank page.
function failToStart(err) {
  const box = document.getElementById('loading');
  box.innerHTML = `<div class="startup-error">
    <h1>Poly Isles can't start</h1>
    <p>Your browser couldn't start 3D graphics (WebGL).</p>
    <p>Try turning on hardware acceleration in your browser's settings, updating your browser, or another browser.</p>
  </div>`;
  throw err;
}
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: quality.antialias });
} catch (err) {
  failToStart(err);
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.pixelRatio));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

// Phones can take the GPU away (memory pressure, too many tabs). Ask for it back, say
// what's happening, and carry on once three.js has rebuilt its GPU resources.
const gfxLost = document.getElementById('gfx-lost');
renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault(); // allows the context to be restored
  gfxLost.hidden = false;
});
renderer.domElement.addEventListener('webglcontextrestored', () => {
  gfxLost.hidden = true;
});

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x8fd3ff, 120, 320);

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 1000);
// Portrait phones need a wider view, or the boat fills the screen.
// (The spyglass narrows it from this each frame.)
const baseFov = () => (camera.aspect < 1 ? 72 : 55);
const fitFov = () => {
  camera.fov = baseFov();
  camera.updateProjectionMatrix();
};
fitFov();
camera.position.set(110, 50, 110);
const spyglass = createSpyglass({
  camera,
  getBaseFov: baseFov,
  overlay: document.getElementById('spyglass'),
  label: document.getElementById('spy-label'),
});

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
let lastWeatherLabel = env.label;
// ---------- World, boat, player ----------
let world = null; // everything built from the current seed (see generate.js)
const seenHere = new Set(); // animals seen on this island visit (see spotWildlife)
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

const hud = createHud({ onHint });
hud.setShowFps(settings.showFps || params.has('fps'));
const tips = createTips((text, seconds) => hud.toast(text, seconds, 'tip'));
let gameMode = normalizeGameMode(params.get('mode'));
let hunt = createHunt(gameMode, { timed: isTimedGameMode(gameMode) });
let fishingGoal = createFishingGoal();
let discoveries = createDiscoveryTracker();

// ---------- Modes ----------
// 'intro' (start screen, camera circles the island), 'sail' (follow cam),
// 'walk' (first person), 'orbit' (free cam).
let mode = 'intro';
let playMode = 'sail'; // which of sail/walk 'orbit' returns to
let paused = false;
let ignoreUnlock = false; // set when we release the mouse ourselves, so it doesn't open the menu

const HINTS = {
  intro: '',
  sail: 'W sail · S back-paddle · A/D steer · E dock / go ashore / fish · Z spyglass · M map & clues · C free camera · Esc menu',
  walk: 'WASD walk · Shift run · Space jump · mouse look · E dig / interact · Z spyglass · M map & clues · C free camera · Esc menu',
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
  spyglass.set(false);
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
  // Sailing is keyboard-driven, so hide the mouse over the view (buttons and menus still show it).
  renderer.domElement.style.cursor = mode === 'sail' && !paused ? 'none' : '';
}

// Freeze the game (menus, the result card, the rotate-your-phone screen) or carry on.
function setPaused(p) {
  paused = p;
  document.body.classList.toggle('paused', p);
  audio.setPaused(p);
  if (p) releaseMouse();
  updateLockHint();
}

const lookEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const touch = createTouchControls({
  canvas: renderer.domElement,
  getMode: () => mode,
  onLook: (dx, dy) => {
    if (spyglass.up && mode === 'sail') return spyglass.aim(dx * settings.sensitivity, dy * settings.sensitivity);
    if (mode !== 'walk') return;
    // Same feel as mouse look: yaw on X, pitch on Y, no roll (steadier through the spyglass).
    const k = 0.005 * settings.sensitivity * spyglass.steady;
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
  onDock: () => {
    audio.play.dock();
    hud.toast('Docked at the jetty', 2, 'dock');
  },
  onDig: () => audio.play.dig(),
  onBeacon: () => {
    audio.play.ignite();
    hud.toast('The beacon is lit! After dark you can see it from far out at sea.', 4, 'treasure');
  },
  canDig: () => gameMode !== 'fishing-trip',
});

// Opening the large map on foot frees the mouse, so you can read the clues and press their buttons.
hud.minimap.onToggle((large) => {
  if (large && mode === 'walk') releaseMouse();
  updateLockHint();
});

// A hint: show a treasure's search area on the map (costs time in timed modes).
function onHint(id) {
  const cost = hunt.hint(id);
  hud.toast(cost ? `Search area marked on the map (+${cost} s)` : 'Search area marked on the map', 2.5, 'treasure');
}

// ---------- Input ----------
const input = emptyInput();
const NO_INPUT = emptyInput();
let action = null;

function runAction() {
  if (!action || paused) return;
  hunt.start();
  action.run();
}

const keyboard = createKeyboard({
  onPress(e) {
    if (e.code === 'Escape') return spyglass.up && !paused ? spyglass.set(false) : menus.escape();
    if (e.code === 'KeyN') return audio.toggleMute();
    if (paused || mode === 'intro') return;
    if (e.code === 'KeyC') toggleOrbit();
    if (e.code === 'KeyE') runAction();
    if (e.code === 'KeyM') hud.minimap.toggle();
    if (e.code === 'KeyJ') menus.openJournal();
    if (e.code === 'KeyZ') toggleSpyglass();
    if (e.code === 'KeyF') takePhoto();
  },
});
document.getElementById('prompt').addEventListener('click', runAction);

function readInput() {
  keyboard.read(input);
  touch.apply(input);
  if (isMoving(input)) hunt.start(); // the hunt's clock starts with your first move
}

// ---------- Cameras ----------
const cameras = createCameraRig(camera);

// ---------- Building islands ----------
const initialSeed = parseInt(params.get('seed'), 10) > 0 ? parseInt(params.get('seed'), 10) : dailySeed();
// Links from before island types (a seed but no v=) keep their original island.
const initialStyle = styleFromLink(params);

// Saved progress is per island: the same number in another style is another island.
const progressKey = (seed, style) => (style === STYLE_LEGACY ? seed : `${seed}v${style}`);

// keepPlace: rebuild in place (e.g. after a quality change) without moving the boat or you.
// style: STYLE_LATEST for new islands; rebuilding the current one passes world.style.
function generate(seed, { keepPlace = false, style = STYLE_LATEST } = {}) {
  hunt.save();
  if (world) {
    scene.remove(world.group);
    world.dispose();
  }
  world = buildWorld(seed, quality, style);
  seenHere.clear();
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

  hunt.load(progressKey(seed, style), world.treasure);
  world.treasure.group.visible = gameMode !== 'fishing-trip';
  if (world.trail) {
    world.trail.restore(hunt.trail);
    world.trail.group.visible = gameMode !== 'fishing-trip';
  }
  restoreCharts(progressKey(seed, style), world.islands);
  for (const el of document.querySelectorAll('.archipelago-only')) el.hidden = style < STYLE_ARCHIPELAGO;
  discoveries.setTotal(discoveryList().length);
  hud.minimap.paintTerrain();
  hud.setIsland(seed, world.kind);

  // Put the seed in the address bar so the link rebuilds this exact island.
  const url = new URL(location.href);
  url.searchParams.set('seed', seed);
  if (style === STYLE_LEGACY) url.searchParams.delete('v');
  else url.searchParams.set('v', style);
  if (seed !== initialSeed) url.searchParams.delete('beat');
  history.replaceState(null, '', url);
}

function changeIsland(seed, { stayOnStart = false } = {}) {
  const s = gameMode === 'daily-challenge' ? dailySeed() : (seed ?? randomSeed());
  if (s !== initialSeed) params.delete('beat');
  fishingGoal = createFishingGoal();
  discoveries = createDiscoveryTracker();
  generate(s);
  resetRunClock();
  applyModeEnvironment(s);
  setModeChallenge(s);
  if (stayOnStart) menus.showStart({ seed: s, best: hunt.best, challenge: hunt.challenge, mode: gameMode });
  else {
    setMode('sail');
    hud.toast(world.kind ? `Welcome to island #${s}, a ${world.kind.toLowerCase()}` : `Welcome to island #${s}`);
  }
}

function setModeChallenge(seed) {
  const rule = gameMode === 'daily-challenge' ? getDailyRule(seed) : null;
  const linkChallenge = Number.parseInt(params.get('beat'), 10);
  hunt.setChallenge(Number.isFinite(linkChallenge) && linkChallenge > 0 ? linkChallenge : (rule?.target ?? null));
}

function applyModeEnvironment(seed) {
  env.resetWeather();
  env.resetTide();
  const dailyRule = gameMode === 'daily-challenge' ? getDailyRule(seed) : null;
  if (gameMode === 'storm-run') env.force('storm');
  else if (dailyRule) env.force(dailyRule.weather);
  else if (params.get('weather')) env.force(params.get('weather'));

  if (dailyRule?.tide !== null && dailyRule?.tide !== undefined) env.setTide(dailyRule.tide);
  else if (params.get('tide')) env.setTide({ low: -1, high: 1 }[params.get('tide')] ?? Number(params.get('tide')));
}

function launchGameplay() {
  setPaused(false);
  resetRunClock();
  applyModeEnvironment(world.seed);
  lastWeatherLabel = env.label;
  setMode('sail');
  const messages = {
    explore: 'Discover the lighthouse, the Far Isle and its cairn. Take your time.',
    'treasure-hunt': hunt.done
      ? 'You found everything here. Explore, fish, or try another island.'
      : `The treasure is buried. ${touch.enabled ? 'Tap the map' : 'Press M'} to read the clues. The clock starts when you move.`,
    'storm-run': `Find every treasure in the storm. ${touch.enabled ? 'Tap the map' : 'Press M'} for the clues.`,
    'fishing-trip': 'Catch five fish to complete your trip.',
    'daily-challenge': `Today's rule: ${getDailyRule(world.seed).label}. Find every treasure!`,
  };
  hud.toast(messages[gameMode], 4);
}

const orientation = createOrientationGate({ isTouch: () => touch.enabled, onLaunch: launchGameplay });

async function startGameplay() {
  if (await orientation.check()) launchGameplay();
  else setPaused(true); // waiting on the rotate-your-phone screen
}

function changeGameMode(nextMode) {
  const next = normalizeGameMode(nextMode);
  if (next === gameMode) {
    menus.setGameMode(next, world?.seed);
    if (menus.startOpen) menus.updateStartDetails({ seed: world.seed, best: hunt.best, challenge: hunt.challenge });
    return;
  }

  hunt.save();
  gameMode = next;
  hunt = createHunt(gameMode, { timed: isTimedGameMode(gameMode) });
  fishingGoal = createFishingGoal();
  discoveries = createDiscoveryTracker();
  const daily = gameMode === 'daily-challenge';
  const seed = daily ? dailySeed() : world.seed;
  menus.setGameMode(next, seed);
  params.delete('beat');
  generate(seed, { style: daily ? STYLE_LATEST : world.style });
  resetRunClock();
  applyModeEnvironment(seed);
  setModeChallenge(seed);
  if (menus.startOpen) menus.updateStartDetails({ seed, best: hunt.best, challenge: hunt.challenge });
  const url = new URL(location.href);
  if (gameMode === 'treasure-hunt') url.searchParams.delete('mode');
  else url.searchParams.set('mode', gameMode);
  url.searchParams.set('seed', seed);
  url.searchParams.delete('beat');
  history.replaceState(null, '', url);
}

// Everything Explore mode counts as a discovery: the landmarks, the lighthouse, and each island.
function discoveryList() {
  const main = world.islands[0].name;
  return [
    ...world.sites.map((s) => ({
      // Two islands can each have, say, standing stones: tell them apart by island.
      id: s.island && s.island !== main ? `${s.kind}@${s.island}` : s.kind,
      name: s.island && s.island !== main ? `${s.label}, ${s.island}` : s.label,
      x: s.x,
      z: s.z,
      reach: 12,
    })),
    { id: 'lighthouse', name: 'Lighthouse', x: world.lighthouse.x, z: world.lighthouse.z, reach: 12 },
    { id: 'far-isle', name: 'Far Isle', x: world.islands[1].x, z: world.islands[1].z, reach: world.islands[1].r },
    { id: 'cairn', name: 'Far Isle cairn', x: world.cairn.position.x, z: world.cairn.position.z, reach: 8 },
    ...world.islands
      .filter((isl) => isl.archipelago)
      .map((isl) => ({ id: `island:${isl.name}`, name: isl.name, x: isl.x, z: isl.z, reach: isl.r })),
  ];
}

// Fill in the map (style 4): islands you sail close to, or pick out through the spyglass.
let chartTimer = 0;
let spied = null; // the landmark in the spyglass, by name
function updateCharts(dt) {
  if ((chartTimer -= dt) > 0) return;
  chartTimer = 0.3;
  const actor = playMode === 'walk' ? player.state : boat.state;
  const found = islandsToChart(world.islands, actor.x, actor.z, spyglass.up ? spied : null);
  if (!found.length) return;
  for (const isl of found) {
    isl.charted = true;
    if (isl.islet) continue;
    audio.play.discovery();
    hud.toast(`Charted: ${isl.name}. It's on your map now.`, 3, 'discovery');
  }
  saveCharts(progressKey(world.seed, world.style), world.islands);
  hud.minimap.paintTerrain();
}

function updateDiscoveries() {
  if (gameMode !== 'explore') return;
  const actor = playMode === 'walk' ? player.state : boat.state;
  for (const landmark of discoveryList()) {
    if (Math.hypot(actor.x - landmark.x, actor.z - landmark.z) >= landmark.reach) continue;
    if (!discoveries.discover(landmark.id)) continue;
    const complete = discoveries.found === discoveries.total;
    audio.play.discovery();
    if (complete) {
      audio.play.fanfare();
      showResultSoon('Every landmark discovered!', 'Keep exploring, or try a treasure hunt next.');
    }
    hud.toast(
      complete ? `All landmarks discovered! ${landmark.name}` : `Discovered: ${landmark.name}`,
      3,
      complete ? 'goal' : 'discovery'
    );
  }
}

function shareLink() {
  const url = new URL(location.href);
  for (const k of ['time', 'weather', 'tide', 'fps', 'play']) url.searchParams.delete(k);
  if (gameMode === 'treasure-hunt') url.searchParams.delete('mode');
  else url.searchParams.set('mode', gameMode);
  if (isTimedGameMode(gameMode) && hunt.best !== null) url.searchParams.set('beat', Math.ceil(hunt.best));
  else url.searchParams.delete('beat');
  return url.toString();
}

// The run summary for the result card and for sharing.
function modeTitle() {
  return gameMode === 'daily-challenge'
    ? `Daily challenge (${getDailyRule(world.seed).label})`
    : GAME_MODES.find((entry) => entry.id === gameMode).label;
}
function resultText() {
  return formatResult({
    modeTitle: modeTitle(),
    gameMode,
    seed: world.seed,
    daily: isDailySeed(world.seed),
    date: new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' }),
    treasure: { found: world.treasure.found, total: world.treasure.total },
    timed: isTimedGameMode(gameMode),
    elapsed: hunt.elapsed,
    hints: hunt.hinted.length,
    discoveries: { found: discoveries.found, total: discoveries.total },
    fish: { caught: world.fishing.caught, best: world.fishing.best },
    link: shareLink(),
  });
}

// When a run is complete: a moment to see the last find, then the result card.
function showResultSoon(title, summary) {
  setTimeout(() => menus.showResult({ title, summary, text: resultText() }), 1600);
}

async function shareResult(text) {
  const how = await shareOrCopy({ text, copy: text, preferSheet: touch.enabled });
  if (how === 'copied') hud.toast('Result copied: paste it anywhere', 2.5);
  // 'failed': the text is on the card, to copy by hand.
}

// Share this island: the result once a timed run is done, otherwise a link (with a time to
// beat, if you have one).
async function share() {
  if (hunt.done && isTimedGameMode(gameMode)) return shareResult(resultText());
  const url = shareLink();
  const challenge = hunt.best !== null && isTimedGameMode(gameMode);
  const text = challenge
    ? `I finished ${modeTitle()} on Poly Isles #${world.seed} in ${formatTime(hunt.best)}. Can you beat it?`
    : `Come play ${modeTitle()} on Poly Isles #${world.seed} with me.`;
  const how = await shareOrCopy({ text, url, copy: url, preferSheet: touch.enabled });
  if (how === 'copied')
    hud.toast(challenge ? 'Challenge link copied!' : 'Link copied: anyone who opens it gets this island');
  if (how === 'failed') hud.toast(url, 6);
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
    hud.toast(text, 1.8, 'catch');
  }
  if (kind === 'catch') {
    audio.play.splash();
    audio.play.catch();
    const { first, record } = recordCatch(fish.name, fish.kg);
    if (gameMode === 'fishing-trip') {
      const complete = fishingGoal.catchFish();
      if (complete) {
        audio.play.fanfare();
        showResultSoon('Fishing trip complete!', 'Five fish in the boat. Check your journal for new species.');
      }
      hud.toast(
        complete ? 'Fishing trip complete! Five fish caught.' : `${text} ${fishingGoal.caught} / ${fishingGoal.target}`,
        3,
        complete ? 'goal' : 'catch'
      );
    } else {
      hud.toast(first ? `${text} New species for your journal!` : record ? `${text} A new record!` : text, 3, 'catch');
    }
  }
}

// A step of the captain's trail is done (1: the bottle ... 4: the chest).
function onTrailStep(step) {
  hunt.setTrail(step);
  const clues = touch.enabled ? 'Open the map to read it.' : 'Press M to read it.';
  if (step >= TRAIL_STEPS) {
    audio.play.fanfare();
    hud.toast("The captain's chest! You've followed the captain's trail to the end.", 5, 'goal');
    return;
  }
  audio.play.discovery();
  hud.toast(step === 1 ? `A message in a bottle! ${clues}` : `A piece of the captain's map! ${clues}`, 4, 'treasure');
}

function onTreasure(picked) {
  const result = hunt.found(world.treasure);
  if (!isTimedGameMode(gameMode)) {
    audio.play.chime();
    hud.toast(`Treasure found! ${world.treasure.found} / ${world.treasure.total}`, 2.5, 'treasure');
    return;
  }
  if (result.finished) {
    audio.play.fanfare();
    const time = formatTime(result.time);
    showResultSoon(
      'All treasure found!',
      result.beatChallenge
        ? `${time}: you beat the challenge!`
        : result.newBest
          ? `${time}: a new best for this island.`
          : `${time}. Your best here is ${formatTime(hunt.best)}.`
    );
    hud.toast(
      result.beatChallenge
        ? `All treasure in ${time}: you beat the challenge!`
        : result.newBest
          ? `All treasure in ${time}: a new best!`
          : `All treasure found in ${time}`,
      5,
      'goal'
    );
  } else {
    audio.play.chime();
    const sunk = picked.some((p) => p.kind === 'sandbar');
    hud.toast(
      `${sunk ? 'Sunken treasure!' : 'Treasure found!'} ${world.treasure.found} / ${world.treasure.total}`,
      2.5,
      'treasure'
    );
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
  if (rebuild && world) generate(world.seed, { keepPlace: true, style: world.style });
}

const menus = createMenus({
  settings,
  onStart: startGameplay,
  onPause: setPaused,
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
  islandKind: () => world?.kind ?? null,
  onModeChange: changeGameMode,
  onRestart: () => {
    hunt.reset();
    fishingGoal = createFishingGoal();
    discoveries = createDiscoveryTracker();
    generate(world.seed, { style: world.style });
    resetRunClock();
    applyModeEnvironment(world.seed);
    setModeChallenge(world.seed);
    setMode('sail');
    hud.toast(gameMode === 'fishing-trip' ? 'Fishing trip restarted. Catch five fish.' : 'The run has restarted.', 3);
  },
  onShare: share,
  onShareResult: shareResult,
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
    hud.toast('Lowered graphics quality for smoother play', 2.5, 'system');
  }
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  fitFov();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
window.addEventListener('pagehide', () => hunt.save());

// Leaving the tab: pause the game (so the hunt clock and the tide don't run on without
// you) and hush the sound. Coming back finds the pause menu waiting.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hunt.save();
    if (!paused && (mode === 'sail' || mode === 'walk' || mode === 'orbit')) menus.openPause();
    audio.setPaused(true);
  } else if (!paused) audio.setPaused(false);
});

// ---------- Ambient sound inputs ----------
let shore = 0;
let shoreTimer = 0;

// ---------- Start ----------
let simTime = 0; // seconds of simulation: the sum of frame steps, frozen while paused
let timeOfDay = 0.3; // 0..1, 0.25 = sunrise-ish, 0.5 = noon
// ?time=0.9 starts at a given time of day (0.5 = noon, 0.0 = midnight).
const timeParam = parseFloat(params.get('time'));
if (Number.isFinite(timeParam)) timeOfDay = ((timeParam % 1) + 1) % 1;

function resetRunClock() {
  simTime = 0;
  timeOfDay = Number.isFinite(timeParam) ? ((timeParam % 1) + 1) % 1 : 0.3;
  env.aimWind(world.windAngle, simTime);
}

generate(initialSeed, { style: initialStyle });
document.getElementById('loading')?.remove();
resetRunClock();
applyModeEnvironment(initialSeed);
setModeChallenge(initialSeed);
setMode('intro');
if (params.has('play')) {
  menus.hideStart();
  startGameplay();
} // skip the start screen
else menus.showStart({ seed: initialSeed, best: hunt.best, challenge: hunt.challenge, mode: gameMode });

// ---------- Spyglass and wildlife photos ----------
const spyBtn = document.getElementById('spy-btn');
const photoBtn = document.getElementById('photo-btn');
const photoFlash = document.getElementById('photo-flash');

function toggleSpyglass() {
  if (paused || (mode !== 'sail' && mode !== 'walk')) return;
  spyglass.toggle({ heading: boat.state.heading });
  tips.once(
    'spyglass',
    touch.enabled
      ? 'Drag to aim. Tap Photo to snap an animal for your journal.'
      : `${mode === 'sail' ? 'Drag to aim, s' : 'S'}croll to zoom. Press F to photograph an animal for your journal.`,
    5
  );
}
spyBtn.addEventListener('click', (e) => {
  e.currentTarget.blur();
  toggleSpyglass();
});
photoBtn.addEventListener('click', (e) => {
  e.currentTarget.blur();
  takePhoto();
});
// Zoom with the wheel while it's up.
window.addEventListener(
  'wheel',
  (e) => {
    if (!spyglass.up || paused) return;
    e.preventDefault();
    spyglass.zoomBy(e.deltaY > 0 ? 1 / 1.15 : 1.15);
  },
  { passive: false }
);
// Aim with a mouse drag in the boat (on foot, mouse look aims it; touch drags come via touch.js).
let aimDrag = null;
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && spyglass.up && mode === 'sail') aimDrag = { x: e.clientX, y: e.clientY };
});
window.addEventListener('pointermove', (e) => {
  if (!aimDrag || !spyglass.up) return;
  spyglass.aim((e.clientX - aimDrag.x) * settings.sensitivity, (e.clientY - aimDrag.y) * settings.sensitivity);
  aimDrag = { x: e.clientX, y: e.clientY };
});
window.addEventListener('pointerup', () => (aimDrag = null));

// Hills, trees and rocks all hide an animal.
const hidden = (a, b) => groundBetween(a, b) || treesBetween(world.obstacles, a, b);

// What's in the middle of the view: animals (by name) and, through the spyglass, landmarks.
function lensSubjects() {
  const animals = world.wildlife.subjects().map((a) => ({ ...a, name: WILDLIFE.find((w) => w.kind === a.kind).name }));
  return animals;
}
function landmarkSubjects() {
  return world.landmarks.map((l) => ({ ...l, kind: null, y: Math.max(heightAt(l.x, l.z), 0) + 2 }));
}
let labelTimer = 0;
function updateSpyLabel(dt) {
  if (!spyglass.up || (labelTimer -= dt) > 0) return;
  labelTimer = 0.25;
  const seen =
    findSubject(camera, lensSubjects(), { range: SPYGLASS_RANGE, lens: 0.12, blocked: hidden }) ??
    findSubject(camera, landmarkSubjects(), { range: 400, lens: 0.12 });
  spied = seen?.name ?? null;
  if (!seen) return spyglass.setLabel('');
  const name = seen.name.charAt(0).toUpperCase() + seen.name.slice(1);
  spyglass.setLabel(`${name} · ${Math.round(seen.distance)} m`);
}

// Asked for now; taken just after the next frame is drawn, while the picture is still there.
let photoWanted = null;
function takePhoto() {
  if (paused || (mode !== 'sail' && mode !== 'walk')) return;
  const subject = findSubject(camera, lensSubjects(), {
    range: spyglass.up ? SPYGLASS_RANGE : EYE_RANGE,
    lens: spyglass.up ? LENS : 0.3,
    blocked: hidden,
  });
  audio.play.shutter();
  photoFlash.classList.add('on');
  requestAnimationFrame(() => photoFlash.classList.remove('on'));
  if (!subject) {
    hud.toast(spyglass.up ? 'No animal in the lens' : 'No animal close enough: try the spyglass (Z)', 2.5);
    return;
  }
  photoWanted = subject;
}

// The middle of the frame (the lens), shrunk to a small JPEG for the journal.
const thumb = document.createElement('canvas');
thumb.width = thumb.height = 160;
function capturePhoto() {
  const subject = photoWanted;
  photoWanted = null;
  const src = renderer.domElement;
  const side = Math.min(src.width, src.height) * (spyglass.up ? LENS * 2 : 0.6);
  thumb
    .getContext('2d')
    .drawImage(src, (src.width - side) / 2, (src.height - side) / 2, side, side, 0, 0, thumb.width, thumb.height);
  const { first, saved } = addPhoto(subject.kind, thumb.toDataURL('image/jpeg', 0.75));
  if (!seenHere.has(subject.kind)) {
    seenHere.add(subject.kind);
    recordSighting(subject.kind);
  }
  if (!saved) hud.toast('Photo not saved: browser storage is full', 3, 'system');
  else
    hud.toast(
      first
        ? `First photo of a ${subject.name.toLowerCase()}! It's in your journal.`
        : `Photo of a ${subject.name.toLowerCase()} saved to your journal`,
      3,
      'discovery'
    );
  if (first && saved) audio.play.discovery();
}

// ---------- Wildlife log ----------
// Each kind counts once per island visit (seenHere); the first sighting ever goes in the journal.
let spotTimer = 0;
function spotWildlife(dt) {
  spotTimer -= dt;
  if (spotTimer > 0) return;
  spotTimer = 0.5;
  const you = playMode === 'walk' ? player.state : boat.state;
  for (const kind of world.wildlife.spotted(you)) {
    if (seenHere.has(kind)) continue;
    seenHere.add(kind);
    if (!recordSighting(kind).first) continue;
    const entry = WILDLIFE.find((w) => w.kind === kind);
    const count = Object.keys(loadWildlife()).length;
    const where = touch.enabled ? 'the journal' : 'the journal (J)';
    hud.toast(`New in ${where}: ${entry.name} (${count} of ${WILDLIFE.length} animals)`, 3.5, 'discovery');
    audio.play.discovery();
  }
}

// ---------- Coaching for new players ----------
let ironsTime = 0;
function coach(dt) {
  const b = boat.state;
  if (mode === 'sail' && !b.moored && Math.abs(b.speed) > 1) {
    tips.once(
      'wind',
      'The arrow at the top right shows the wind. You sail fastest with it blowing across the boat (a beam reach).',
      6
    );
  }
  if (mode === 'sail' && b.current > 1) {
    tips.once(
      'current',
      'A current: it carries the boat. Sail with it to go faster. Foam streaks show which way it flows.',
      6
    );
  }
  if (world.wildlife.dolphins) tips.once('dolphins', 'Dolphins are swimming with the boat!', 4);
  // Sailing straight into the wind gets you nowhere: say so, and how to fix it.
  ironsTime = mode === 'sail' && input.forward && b.pointOfSail === 'In irons' ? ironsTime + dt : 0;
  if (ironsTime > 2.5) {
    tips.every(
      'irons',
      "You're head to wind: the sail can't fill. Steer until the wind arrow points across the boat.",
      40,
      simTime,
      5
    );
  }
  if (mode === 'walk' && gameMode !== 'fishing-trip' && (world.treasure.glinting || world.trail?.glinting)) {
    const how = touch.enabled ? 'tap Dig here' : 'press E to dig';
    tips.once('glint', `Something glints in the ground nearby. Stand on the spot and ${how}.`, 5);
  }
}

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
  if (env.label !== lastWeatherLabel) {
    lastWeatherLabel = env.label;
    audio.play.weather();
    hud.toast(`Weather changed: ${lastWeatherLabel}`, 2.8, 'weather');
  }
  const focus =
    mode === 'orbit'
      ? controls.target
      : mode === 'walk'
        ? camera.position
        : mode === 'intro'
          ? world.islands[0]
          : boat.object.position;
  ({ night } = sky.update(timeOfDay, focus, camera.position, weather.overcast, env.flash));
  water.update(t, env.wind);

  world.jetty.setNight(night, t);
  boat.setNight(night, t + 1.7);
  world.treasure.setNight(night);
  world.trail?.setNight(night);
  world.lighthouse.setNight(night);
  world.lighthouse.update(t);
  world.ruin?.setNight(night);
  world.ruin?.update(t, camera.position);
  world.harbour?.setNight(night, t);
  world.currents.update(t);
  world.wildlife.update(dt, t, {
    camera: camera.position,
    player: !paused && playMode === 'walk' && mode !== 'intro' ? player.state : null,
    boat: boat.state,
    sailing: playMode === 'sail' && !boat.state.moored && mode !== 'intro',
    night,
    rain: weather.rain,
  });
  const flag = world.cairn.userData.flag;
  flag.rotation.y = Math.atan2(Math.cos(env.wind.angle), -Math.sin(env.wind.angle)) + Math.sin(t * 7) * 0.15;

  const playing = !paused && (mode === 'sail' || mode === 'walk');
  if (playing) readInput();
  const current = world.currents.sample(boat.state.x, boat.state.z, t);
  boat.update(dt, t, playing && mode === 'sail' ? input : NO_INPUT, env.wind, current);
  if (playing && mode === 'walk') player.update(dt, input);
  if (playing) updateDiscoveries();
  if (playing) updateCharts(dt);
  if (playing) coach(dt);
  if (playing) spotWildlife(dt);

  const picked = world.treasure.update(
    dt,
    t,
    gameMode !== 'fishing-trip' && playMode === 'walk' && mode !== 'intro' ? player.state : null,
    gameMode !== 'fishing-trip' && playMode === 'sail' && mode !== 'intro' ? boat.state : null
  );
  if (picked.length) onTreasure(picked);
  if (world.trail && gameMode !== 'fishing-trip') {
    const step = world.trail.update(
      dt,
      t,
      playMode === 'walk' && mode !== 'intro' ? player.state : null,
      playMode === 'sail' && mode !== 'intro' ? boat.state : null
    );
    if (step) onTrailStep(step);
  }
  hunt.tick(dt);

  world.fishing.update(dt, t, interactions.angler());
  action = playing ? interactions.current() : null;

  if (mode === 'intro') cameras.intro(t);
  else if (mode === 'sail') cameras.follow(dt, boat.state);
  else if (mode === 'orbit') controls.update();
  spyglass.apply(realDt, mode === 'sail' ? boat.object.position : null);
  boat.object.visible = !(spyglass.up && mode === 'sail'); // you're standing in it: it would fill the lens
  player.setSensitivity(settings.sensitivity * spyglass.steady);
  spyBtn.setAttribute('aria-pressed', String(spyglass.up));
  photoBtn.hidden = !spyglass.up;
  if (!paused) updateSpyLabel(realDt);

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

  // Real time (not game time), so messages stay up as long on a slow device as a fast one.
  hud.update(Math.min(frameTime, 0.5), {
    camera,
    renderer,
    boat,
    player,
    playMode,
    action,
    frameTime,
    world,
    gameMode,
    wind: env.wind,
    tide: env.tide,
    weatherLabel: env.label,
    treasure: world.treasure,
    fishing: world.fishing,
    hunt,
    timedMode: isTimedGameMode(gameMode),
    modeLabel:
      gameMode === 'daily-challenge'
        ? `Daily · ${getDailyRule(world.seed).label}`
        : GAME_MODES.find((entry) => entry.id === gameMode).label,
    fishingGoal,
    discoveries,
    onGallery: rules.onGallery,
    perchLabel: rules.perch?.label,
    swimming: playMode === 'walk' && rules.isSwimming(player.state.x, player.state.z),
    quality: qualityName,
  });
  adaptQuality(frameTime);
  renderer.render(scene, camera);
  if (photoWanted) capturePhoto();
});

// Dev-server only (stripped from production builds): a handle for poking at the game from the console.
if (import.meta.env.DEV) {
  window.__poly = {
    hud,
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
