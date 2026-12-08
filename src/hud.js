import * as THREE from 'three';
import { createMinimap } from './minimap.js';
import { formatTime, isDailySeed } from './save.js';
import { headingName } from './clues.js';
import { TRAIL_STEPS } from './trail.js';
import { HINT_PENALTY } from './hunt.js';

// The heads-up display: wind compass, status lines, the action prompt, toasts,
// the frame-rate counter, the minimap, and the clue list shown beside the large map.

const $ = (id) => document.getElementById(id);

// Write text only when it changed: the HUD updates every frame, and touching the DOM
// when nothing changed still costs style and layout work.
function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

// Message priority: a tip waits its turn; game events replace what's showing.
const PRIORITY = { tip: 0, weather: 1, system: 1 };
const priorityOf = (kind) => PRIORITY[kind] ?? 2;

export function createHud({ onHint = () => {} } = {}) {
  const el = {
    prompt: $('prompt'),
    toast: $('toast'),
    arrow: $('arrow'),
    wind: $('wind-text'),
    sail: $('sail-text'),
    mode: $('mode-text'),
    treasure: $('treasure-text'),
    timer: $('timer-text'),
    conditions: $('conditions-text'),
    fish: $('fish-text'),
    island: $('seed-text'),
    fps: $('fps'),
    clues: $('clues'),
    clueList: $('clue-list'),
    clueNote: $('clue-note'),
    trail: $('trail-clues'),
    trailClue: $('trail-clue'),
    trailProgress: $('trail-progress'),
  };
  const minimap = createMinimap($('minimap'), $('map-legend'));

  // ---- Clues, beside the large map ----
  let cluesKey = '';
  el.clueList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-hint]');
    if (btn) onHint(Number(btn.dataset.hint));
  });
  function renderClues(s) {
    const show = minimap.large && s.gameMode !== 'fishing-trip';
    el.clues.hidden = !show;
    if (!show) return;
    const items = s.treasure.items;
    const trail = s.world.trail;
    const key = `${s.world.seed}|${s.gameMode}|${s.treasure.foundIds.join()}|${s.hunt.hinted.join()}|${trail?.step}`;
    if (key === cluesKey) return;
    cluesKey = key;
    el.trail.hidden = !trail;
    if (trail) {
      setText(el.trailProgress, trail.done ? '(complete)' : `(step ${trail.step + 1} of ${TRAIL_STEPS})`);
      setText(el.trailClue, trail.clue ?? "You found the captain's chest at the end of the trail.");
    }
    const cost = s.timedMode ? ` (+${formatTime(HINT_PENALTY)})` : '';
    const progress = `${s.treasure.found} of ${s.treasure.total} found.`;
    setText(
      el.clueNote,
      s.timedMode
        ? `${progress} A hint shows a search area on the map, but adds ${HINT_PENALTY} s to your time.`
        : `${progress} Hints are free in this mode.`
    );
    el.clueList.innerHTML = items
      .map((it) => {
        const hinted = s.hunt.hinted.includes(it.id);
        const action = it.collected
          ? '<span class="clue-done">Found</span>'
          : hinted
            ? '<span class="clue-hinted">Search area on the map</span>'
            : `<button type="button" data-hint="${it.id}">Show search area${cost}</button>`;
        return `<li class="${it.collected ? 'found' : ''}"><span class="clue-text">${it.clue}</span>${action}</li>`;
      })
      .join('');
  }

  // ---- Messages ----
  // One shows at a time. A message replaces the current one unless the current one is more
  // important; tips never interrupt anything and wait in a short queue instead.
  let toastTimer = 0;
  let current = null; // { text, seconds, kind }
  const waiting = [];
  function show(msg) {
    current = msg;
    el.toast.className = 'glass show';
    if (msg.kind) el.toast.classList.add(`event-${msg.kind}`);
    el.toast.textContent = msg.text;
    toastTimer = msg.seconds;
  }
  function toast(text, seconds = 2.5, kind = '') {
    const msg = { text, seconds, kind };
    const busy = current && toastTimer > 0;
    if (!busy) return show(msg);
    if (current.text === text) return (toastTimer = Math.max(toastTimer, seconds));
    if (priorityOf(kind) === 0 || priorityOf(kind) < priorityOf(current.kind)) {
      if (!waiting.some((m) => m.text === text) && waiting.length < 3) waiting.push(msg);
      return;
    }
    // An interrupted tip goes back in the queue rather than being lost.
    if (priorityOf(current.kind) === 0 && toastTimer > 1) waiting.unshift({ ...current, seconds: toastTimer });
    show(msg);
  }

  // Frame-rate counter: averaged over half a second.
  let fpsFrames = 0,
    fpsTime = 0,
    fpsValue = 0;
  function setShowFps(on) {
    el.fps.hidden = !on;
  }

  // kind: the island type ('Volcanic isle'), or null for the legacy style.
  function setIsland(seed, kind = null) {
    const name = isDailySeed(seed) ? `Today's island #${seed}` : `Island #${seed}`;
    setText(el.island, kind ? `${name} · ${kind}` : name);
  }

  const camDir = new THREE.Vector3();
  let mapTimer = 0;
  let lastPrompt = '';

  let arrowDeg = null;

  function sailLine(s, b) {
    if (s.playMode === 'sail') {
      if (b.moored) return 'Moored';
      const current = b.currentAlong > 0.35 ? ' · with current' : b.currentAlong < -0.35 ? ' · against current' : '';
      return `${Math.abs(b.speed).toFixed(1)} kn · ${b.pointOfSail}${current}`;
    }
    if (s.onGallery) return s.perchLabel ?? 'Up the lighthouse';
    return s.swimming ? 'Swimming!' : 'On foot';
  }

  function objectiveLine(s) {
    if (s.gameMode === 'explore') return `Discoveries ${s.discoveries.found} / ${s.discoveries.total}`;
    if (s.gameMode === 'fishing-trip') return `Fishing trip ${s.fishingGoal.caught} / ${s.fishingGoal.target}`;
    return `Treasure ${s.treasure.found} / ${s.treasure.total}`;
  }

  function timerLine(s) {
    const h = s.hunt;
    if (s.timedMode) {
      if (h.done) {
        const best = h.best !== null && h.best < h.elapsed - 0.5 ? ` · best ${formatTime(h.best)}` : '';
        return `Found all in ${formatTime(h.elapsed)}${best}`;
      }
      if (h.started) return `⏱ ${formatTime(h.elapsed)}` + (h.challenge ? ` / beat ${formatTime(h.challenge)}` : '');
      return h.challenge ? `Beat ${formatTime(h.challenge)}` : '⏱ starts when you move';
    }
    if (s.gameMode === 'fishing-trip') return s.fishingGoal.complete ? 'Trip complete!' : 'Catch five fish';
    if (s.gameMode === 'explore') return 'No timer · explore at your pace';
    return '';
  }

  function tideWord(tide) {
    if (tide.level > 0.35) return 'High tide';
    if (tide.level < -0.35) return 'Low tide';
    return tide.rising ? 'Tide rising' : 'Tide falling';
  }

  // s: a snapshot of everything to show; see main.js.
  function update(dt, s) {
    // Compass arrow: where the wind blows, relative to the way the camera faces.
    s.camera.getWorldDirection(camDir);
    const fx = camDir.x,
      fz = camDir.z;
    const wx = -Math.sin(s.wind.angle),
      wz = -Math.cos(s.wind.angle);
    const deg = Math.round(Math.atan2(wx * -fz + wz * fx, wx * fx + wz * fz) * THREE.MathUtils.RAD2DEG);
    if (deg !== arrowDeg) {
      arrowDeg = deg;
      el.arrow.style.transform = `rotate(${deg}deg)`;
    }
    setText(el.wind, `Wind ${Math.round(s.wind.strength * 20)} kn`);

    // Which way you're facing, for following clues.
    const b = s.boat.state;
    const yaw = s.playMode === 'sail' ? -b.heading : Math.atan2(fx, -fz);
    setText(el.sail, `${sailLine(s, b)} · facing ${headingName(yaw)}`);
    setText(el.mode, s.modeLabel);
    setText(el.treasure, objectiveLine(s));
    setText(el.timer, timerLine(s));
    setText(el.conditions, `${tideWord(s.tide)} · ${s.weatherLabel}`);
    const best = s.fishing.best;
    setText(el.fish, `Fish ${s.fishing.caught}` + (best ? ` · best ${best.name.toLowerCase()}` : ''));

    if (el.prompt.hidden !== !s.action) el.prompt.hidden = !s.action;
    if (s.action) {
      const html = `<kbd>E</kbd> ${s.action.label}`;
      if (html !== lastPrompt) {
        el.prompt.innerHTML = html;
        lastPrompt = html;
      }
      el.prompt.classList.toggle('urgent', !!s.action.urgent);
    }

    if (toastTimer > 0) {
      toastTimer -= dt;
      if (toastTimer <= 0) {
        el.toast.classList.remove('show');
        current = null;
      }
    } else if (waiting.length) show(waiting.shift());

    if (!el.fps.hidden) {
      fpsFrames++;
      fpsTime += Math.min(s.frameTime, 1);
      if (fpsTime >= 0.5) {
        fpsValue = fpsFrames / fpsTime;
        fpsFrames = 0;
        fpsTime = 0;
        setText(el.fps, `${Math.round(fpsValue)} fps · ${s.renderer.info.render.calls} draws · ${s.quality}`);
      }
    }

    mapTimer -= dt;
    if (mapTimer <= 0) {
      mapTimer = 0.1; // 10 fps is plenty for a map
      renderClues(s);
      minimap.draw({
        ...s.world,
        gameMode: s.gameMode,
        hinted: s.hunt.hinted,
        boat: s.boat,
        player: s.player,
        playMode: s.playMode,
        cameraYaw: Math.atan2(fx, -fz),
      });
    }
  }

  return { update, toast, setShowFps, setIsland, minimap };
}
