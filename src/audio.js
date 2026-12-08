// All sound is synthesised with the Web Audio API: no audio files to load.
// Ambient beds (surf, wind, water past the hull) run continuously and are steered
// by update(); one-shots (footsteps, chime, creaks, fishing) are fired on demand.

export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = (localStorage.getItem('poly-isles-muted') ?? localStorage.getItem('poly-island-muted')) === '1';
  let volume = 0.8;
  let paused = false;
  const level = () => (muted ? 0 : volume);
  let white = null;
  let brown = null;
  const beds = {};
  let creakTimer = 4;

  function noiseBuffer(seconds, kind) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'brown') {
        last = (last + 0.02 * w) / 1.02; // integrated noise: deep, rumbly
        d[i] = last * 3.5;
      } else d[i] = w;
    }
    return buf;
  }

  // A looping noise source -> filter -> gain, starting silent.
  function bed(buffer, type, freq, q = 0.7) {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(master);
    src.start(0, Math.random() * buffer.duration);
    return { filter, gain };
  }

  // Browsers only allow audio after a user gesture, so this runs on the first one.
  function start() {
    if (ctx) {
      if (ctx.state === 'suspended' && !paused) ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = level();
    master.connect(ctx.destination);
    white = noiseBuffer(3, 'white');
    brown = noiseBuffer(4, 'brown');
    beds.surf = bed(brown, 'lowpass', 500);
    beds.wind = bed(white, 'bandpass', 500, 0.9);
    beds.hull = bed(white, 'bandpass', 900, 0.6);
    beds.rain = bed(white, 'highpass', 2500, 0.5);
  }
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, start, { passive: true });

  const ramp = (param, value, time = 0.25) => param.setTargetAtTime(value, ctx.currentTime, time);

  // env: { shore 0..1, wind 0..1+, exposure 0..1+, speed (boat), sailing, rain 0..1, t }
  function update(dt, env) {
    if (!ctx) return;
    // Surf comes in sets: swell the volume slowly, louder near the shoreline.
    const swell = 0.6 + 0.4 * Math.sin(env.t * 0.55) * Math.sin(env.t * 0.21 + 1);
    ramp(beds.surf.gain.gain, (0.04 + 0.5 * env.shore) * swell, 0.4);
    ramp(beds.surf.filter.frequency, 350 + 500 * env.shore * swell, 0.4);

    const w = env.wind * env.wind;
    ramp(beds.wind.gain.gain, (0.015 + 0.13 * w) * env.exposure, 0.5);
    ramp(beds.wind.filter.frequency, 300 + 600 * env.wind + Math.sin(env.t * 2.3) * 80, 0.3);

    ramp(beds.rain.gain.gain, (env.rain ?? 0) * 0.22, 0.6);

    const sp = env.sailing ? Math.min(1, Math.abs(env.speed) / 14) : 0;
    ramp(beds.hull.gain.gain, sp * 0.16, 0.3);
    ramp(beds.hull.filter.frequency, 600 + sp * 900, 0.3);

    // The boat creaks now and then, more when it's working hard.
    if (env.sailing) {
      creakTimer -= dt * (0.6 + sp);
      if (creakTimer <= 0) {
        creak(0.12 + sp * 0.2);
        creakTimer = 3 + Math.random() * 6;
      }
    }
  }

  // ---- one-shots ----
  function noiseHit({ type = 'bandpass', freq = 1000, q = 0.7, dur = 0.1, vol = 0.2, sweepTo = null }) {
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = white;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random() * 2, dur + 0.05);
  }

  function tone({ type = 'sine', freq, to = null, dur = 0.2, vol = 0.2, delay = 0 }) {
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  function creak(vol) {
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    const base = 70 + Math.random() * 40;
    o.frequency.setValueAtTime(base, t);
    o.frequency.linearRampToValueAtTime(base * (1.2 + Math.random() * 0.4), t + 0.45);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 500 + Math.random() * 300;
    f.Q.value = 7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.12);
    g.gain.linearRampToValueAtTime(vol * 0.6, t + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    o.connect(f).connect(g).connect(master);
    o.start(t);
    o.stop(t + 0.6);
  }

  const play = {
    step(surface) {
      if (!ctx) return;
      if (surface === 'wood') {
        tone({ freq: 150, to: 90, dur: 0.12, vol: 0.25 });
        noiseHit({ type: 'highpass', freq: 2500, dur: 0.03, vol: 0.06 });
      } else if (surface === 'metal') {
        tone({ type: 'triangle', freq: 420, to: 380, dur: 0.1, vol: 0.08 });
      } else if (surface === 'sand') {
        noiseHit({ freq: 1800, q: 0.6, dur: 0.11, vol: 0.12 });
      } else if (surface === 'rock') {
        noiseHit({ freq: 900, q: 1.2, dur: 0.06, vol: 0.14 });
      } else {
        noiseHit({ type: 'lowpass', freq: 900, dur: 0.1, vol: 0.12 }); // grass
      }
    },
    chime() {
      if (!ctx) return;
      [1046.5, 1318.5, 1568, 2093].forEach((f, i) =>
        tone({ type: 'triangle', freq: f, dur: 1.1, vol: 0.12, delay: i * 0.09 })
      );
    },
    catch() {
      if (!ctx) return;
      [659, 880, 1175].forEach((freq, i) => tone({ type: 'triangle', freq, dur: 0.28, vol: 0.13, delay: i * 0.07 }));
    },
    discovery() {
      if (!ctx) return;
      [523, 784, 1046].forEach((freq, i) => tone({ type: 'sine', freq, dur: 0.45, vol: 0.11, delay: i * 0.1 }));
    },
    weather() {
      if (!ctx) return;
      tone({ type: 'triangle', freq: 330, to: 220, dur: 0.6, vol: 0.12 });
    },
    dock() {
      if (!ctx) return;
      tone({ type: 'triangle', freq: 180, to: 110, dur: 0.22, vol: 0.24 });
      noiseHit({ type: 'highpass', freq: 1400, dur: 0.08, vol: 0.08 });
    },
    fanfare() {
      if (!ctx) return;
      [784, 988, 1175, 1568, 1175, 1568].forEach((f, i) =>
        tone({ type: 'triangle', freq: f, dur: 0.6, vol: 0.12, delay: i * 0.13 })
      );
    },
    ignite() {
      if (!ctx) return;
      noiseHit({ type: 'lowpass', freq: 300, sweepTo: 3200, dur: 0.7, vol: 0.28 });
      tone({ type: 'triangle', freq: 110, to: 160, dur: 0.5, vol: 0.12 });
    },
    splash() {
      if (!ctx) return;
      noiseHit({ type: 'lowpass', freq: 2500, sweepTo: 300, dur: 0.45, vol: 0.3 });
    },
    cast() {
      if (!ctx) return;
      noiseHit({ freq: 600, sweepTo: 3000, q: 1.5, dur: 0.25, vol: 0.12 });
      setTimeout(() => noiseHit({ type: 'lowpass', freq: 1500, sweepTo: 400, dur: 0.15, vol: 0.12 }), 350);
    },
    bite() {
      if (!ctx) return;
      tone({ freq: 880, dur: 0.08, vol: 0.15 });
      tone({ freq: 880, dur: 0.08, vol: 0.15, delay: 0.12 });
    },
    // Thunder: a crack, then a long low rumble. delay in seconds (light travels faster).
    thunder(delay = 1, strength = 1) {
      if (!ctx) return;
      setTimeout(() => {
        noiseHit({ type: 'lowpass', freq: 1800, sweepTo: 200, dur: 0.6, vol: 0.35 * strength });
        const t = ctx.currentTime;
        const src = ctx.createBufferSource();
        src.buffer = brown;
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 220;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.9 * strength, t + 0.25);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 3.5);
        src.connect(f).connect(g).connect(master);
        src.start(t, Math.random() * 2, 3.6);
      }, delay * 1000);
    },
    thud() {
      if (!ctx) return;
      tone({ freq: 90, to: 50, dur: 0.25, vol: 0.35 });
    },
    // A camera shutter: a quick double click.
    shutter() {
      if (!ctx) return;
      noiseHit({ type: 'highpass', freq: 3000, dur: 0.03, vol: 0.18 });
      setTimeout(() => noiseHit({ type: 'highpass', freq: 2200, dur: 0.04, vol: 0.14 }), 70);
    },
    // Three shovelfuls of sand, then the knock of a lid.
    dig() {
      if (!ctx) return;
      for (let i = 0; i < 3; i++) {
        setTimeout(() => noiseHit({ freq: 1400, sweepTo: 500, q: 0.8, dur: 0.2, vol: 0.2 }), i * 320);
      }
      setTimeout(() => tone({ type: 'triangle', freq: 160, to: 120, dur: 0.18, vol: 0.25 }), 1000);
    },
  };

  return {
    update,
    play,
    get muted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      localStorage.setItem('poly-isles-muted', muted ? '1' : '0');
      if (master) ramp(master.gain, level(), 0.05);
      return muted;
    },
    setVolume(v) {
      volume = v;
      if (master) ramp(master.gain, level(), 0.05);
    },
    // Silence the ambient beds (e.g. while paused) without touching the volume setting.
    setPaused(p) {
      paused = p;
      if (!ctx) return;
      if (p) ctx.suspend();
      else ctx.resume();
    },
  };
}
