// On a phone held upright, try to switch to landscape before play starts. If the browser
// can't (most can't without fullscreen), show a "rotate to landscape" screen that lets you
// carry on in portrait, and start by itself as soon as the phone is turned.

export function createOrientationGate({ isTouch, onLaunch }) {
  const gate = document.getElementById('orientation-gate');
  const retry = document.getElementById('orientation-retry');
  const carryOn = document.getElementById('orientation-continue');
  let pending = false;

  const isPortraitTouch = () => isTouch() && window.matchMedia('(orientation: portrait)').matches;

  // Ask the browser for landscape. Resolves true if we're no longer in portrait.
  async function requestLandscape() {
    if (!isPortraitTouch()) return true;
    const orientation = window.screen.orientation;
    if (!orientation || typeof orientation.lock !== 'function') return false;

    let enteredFullscreen = false;
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
      try {
        await document.documentElement.requestFullscreen();
        enteredFullscreen = true;
      } catch {
        // Some browsers allow the orientation request without fullscreen.
      }
    }
    try {
      await orientation.lock('landscape');
      await new Promise((resolve) => requestAnimationFrame(resolve));
    } catch {
      if (enteredFullscreen && document.fullscreenElement && document.exitFullscreen) {
        try {
          await document.exitFullscreen();
        } catch {
          // The rotate screen stays available if fullscreen can't be left.
        }
      }
    }
    return !isPortraitTouch();
  }

  function launch() {
    pending = false;
    gate.hidden = true;
    onLaunch();
  }

  retry.addEventListener('click', async () => {
    if (await requestLandscape()) launch();
    else retry.focus();
  });
  carryOn.addEventListener('click', launch);

  // Keep keyboard focus inside the screen; Escape carries on in portrait.
  gate.addEventListener('keydown', (event) => {
    if (event.code === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      launch();
      return;
    }
    if (event.code !== 'Tab') return;
    const buttons = gate.querySelectorAll('button:not([disabled])');
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  // Turning the phone while the screen is up starts play.
  const onRotate = () => {
    if (pending && !isPortraitTouch()) launch();
  };
  window.addEventListener('orientationchange', onRotate);
  window.screen.orientation?.addEventListener?.('change', onRotate);
  window.matchMedia('(orientation: portrait)').addEventListener?.('change', onRotate);

  return {
    // Resolves true if play can start now. Otherwise shows the screen, and onLaunch runs
    // when the player turns the phone or chooses to carry on.
    async check() {
      if (!isPortraitTouch() || (await requestLandscape())) return true;
      pending = true;
      gate.hidden = false;
      retry.focus();
      return false;
    },
    get open() {
      return !gate.hidden;
    },
  };
}
