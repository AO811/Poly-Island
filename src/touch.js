// Touch controls for phones and tablets:
// - left half: a floating thumbstick (appears where you touch) to sail or walk
// - right half: drag to look around while walking
// - on-screen Jump button while walking; the action prompt is tappable everywhere.
// Turned on at load on touch-first devices, or by the first touch anywhere,
// so mouse-and-keyboard players never see it.

const STICK_RADIUS = 55;

export function createTouchControls({ canvas, getMode, onLook }) {
  const stick = { x: 0, y: 0 }; // -1..1, y negative = forward
  let enabled = false;
  let jumpQueued = false;
  let stickId = null;
  let stickOrigin = null;
  let lookId = null;
  let lookLast = null;

  const base = document.getElementById('stick');
  const knob = document.getElementById('stick-knob');
  const jumpBtn = document.getElementById('jump-btn');

  function enable() {
    if (enabled) return;
    enabled = true;
    document.body.classList.add('touch');
  }

  if (window.matchMedia?.('(hover: none) and (pointer: coarse)').matches) enable();
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'touch') enable();
    },
    { capture: true }
  );

  function setKnob(dx, dy) {
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    enable();
    const mode = getMode();
    if (mode === 'orbit') return; // OrbitControls handles touch itself
    if (e.clientX < window.innerWidth * 0.45 && stickId === null) {
      stickId = e.pointerId;
      stickOrigin = { x: e.clientX, y: e.clientY };
      base.style.left = `${e.clientX}px`;
      base.style.top = `${e.clientY}px`;
      base.hidden = false;
      setKnob(0, 0);
    } else if ((mode === 'walk' || mode === 'sail') && lookId === null) {
      // (In the boat, a drag only does something with the spyglass up: it aims it.)
      lookId = e.pointerId;
      lookLast = { x: e.clientX, y: e.clientY };
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId === stickId) {
      let dx = e.clientX - stickOrigin.x,
        dy = e.clientY - stickOrigin.y;
      const len = Math.hypot(dx, dy);
      if (len > STICK_RADIUS) {
        dx *= STICK_RADIUS / len;
        dy *= STICK_RADIUS / len;
      }
      stick.x = dx / STICK_RADIUS;
      stick.y = dy / STICK_RADIUS;
      setKnob(dx, dy);
    } else if (e.pointerId === lookId) {
      onLook(e.clientX - lookLast.x, e.clientY - lookLast.y);
      lookLast = { x: e.clientX, y: e.clientY };
    }
  });

  const end = (e) => {
    if (e.pointerId === stickId) {
      stickId = null;
      stick.x = stick.y = 0;
      base.hidden = true;
    }
    if (e.pointerId === lookId) lookId = null;
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  jumpBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    jumpQueued = true;
  });

  return {
    get enabled() {
      return enabled;
    },
    // Merge into the keyboard input. Pushing the stick all the way runs.
    apply(input) {
      if (!enabled) return;
      const dead = 0.3;
      input.forward ||= stick.y < -dead;
      input.back ||= stick.y > dead;
      input.left ||= stick.x < -dead;
      input.right ||= stick.x > dead;
      input.run ||= Math.hypot(stick.x, stick.y) > 0.95;
      if (jumpQueued) {
        input.jump = true;
        jumpQueued = false;
      }
    },
  };
}
