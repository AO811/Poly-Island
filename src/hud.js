import * as THREE from 'three';
import { createMinimap } from './minimap.js';
import { formatTime, isDailySeed } from './save.js';

// The heads-up display: wind compass, status lines, the action prompt, toasts,
// the frame-rate counter, and the minimap.

const $ = (id) => document.getElementById(id);

export function createHud() {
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
  };
  const minimap = createMinimap($('minimap'), $('map-legend'));

  let toastTimer = 0;
  function toast(text, seconds = 2.5, kind = '') {
    el.toast.className = 'glass';
    el.toast.textContent = text;
    el.toast.classList.add('show');
    if (kind) el.toast.classList.add(`event-${kind}`);
    toastTimer = seconds;
  }

  // Frame-rate counter: averaged over half a second.
  let fpsFrames = 0,
    fpsTime = 0,
    fpsValue = 0;
  function setShowFps(on) {
    el.fps.hidden = !on;
  }

  function setIsland(seed) {
    el.island.textContent = isDailySeed(seed) ? `Today's island #${seed}` : `Island #${seed}`;
  }

  const camDir = new THREE.Vector3();
  let mapTimer = 0;
  let lastPrompt = '';

  // s: a snapshot of everything to show; see main.js.
  function update(dt, s) {
    // Compass arrow: where the wind blows, relative to the way the camera faces.
    s.camera.getWorldDirection(camDir);
    const fx = camDir.x,
      fz = camDir.z;
    const wx = -Math.sin(s.wind.angle),
      wz = -Math.cos(s.wind.angle);
    const deg = Math.atan2(wx * -fz + wz * fx, wx * fx + wz * fz) * THREE.MathUtils.RAD2DEG;
    el.arrow.style.transform = `rotate(${deg}deg)`;
    el.wind.textContent = `Wind ${Math.round(s.wind.strength * 20)} kn`;

    const b = s.boat.state;
    el.sail.textContent =
      s.playMode === 'sail'
        ? b.moored
          ? 'Moored'
          : `${Math.abs(b.speed).toFixed(1)} kn · ${b.pointOfSail}` +
            (b.currentAlong > 0.35 ? ' · with current' : b.currentAlong < -0.35 ? ' · against current' : '')
        : s.onGallery
          ? 'Up the lighthouse'
          : s.swimming
            ? 'Swimming!'
            : 'On foot';

    el.mode.textContent = s.modeLabel;
    el.treasure.textContent =
      s.gameMode === 'explore'
        ? `Discoveries ${s.discoveries.found} / ${s.discoveries.total}`
        : s.gameMode === 'fishing-trip'
          ? `Fishing trip ${s.fishingGoal.caught} / ${s.fishingGoal.target}`
          : `Treasure ${s.treasure.found} / ${s.treasure.total}`;
    const h = s.hunt;
    el.timer.textContent = s.timedMode
      ? h.done
        ? `Found all in ${formatTime(h.elapsed)}` +
          (h.best !== null && h.best < h.elapsed - 0.5 ? ` · best ${formatTime(h.best)}` : '')
        : h.started
          ? `⏱ ${formatTime(h.elapsed)}` + (h.challenge ? ` / beat ${formatTime(h.challenge)}` : '')
          : h.challenge
            ? `Beat ${formatTime(h.challenge)}`
            : '⏱ starts when you move'
      : s.gameMode === 'fishing-trip'
        ? s.fishingGoal.complete
          ? 'Trip complete!'
          : 'Catch five fish'
        : s.gameMode === 'explore'
          ? 'No timer · explore at your pace'
          : '';

    const tideWord =
      s.tide.level > 0.35
        ? 'High tide'
        : s.tide.level < -0.35
          ? 'Low tide'
          : s.tide.rising
            ? 'Tide rising'
            : 'Tide falling';
    el.conditions.textContent = `${tideWord} · ${s.weatherLabel}`;

    const best = s.fishing.best;
    el.fish.textContent = `Fish ${s.fishing.caught}` + (best ? ` · best ${best.name.toLowerCase()}` : '');

    el.prompt.hidden = !s.action;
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
      if (toastTimer <= 0) el.toast.classList.remove('show');
    }

    if (!el.fps.hidden) {
      fpsFrames++;
      fpsTime += Math.min(s.frameTime, 1);
      if (fpsTime >= 0.5) {
        fpsValue = fpsFrames / fpsTime;
        fpsFrames = 0;
        fpsTime = 0;
        el.fps.textContent = `${Math.round(fpsValue)} fps · ${s.renderer.info.render.calls} draws · ${s.quality}`;
      }
    }

    mapTimer -= dt;
    if (mapTimer <= 0) {
      mapTimer = 0.1; // 10 fps is plenty for a map
      minimap.draw({
        ...s.world,
        gameMode: s.gameMode,
        boat: s.boat,
        player: s.player,
        playMode: s.playMode,
        cameraYaw: Math.atan2(fx, -fz),
      });
    }
  }

  return { update, toast, setShowFps, setIsland, minimap };
}
