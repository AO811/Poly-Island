// Which keys are held, turned into movement input; and single presses for actions.

const MOVES = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  run: ['ShiftLeft', 'ShiftRight'],
  jump: ['Space'],
};
// Keys the browser would otherwise use to scroll the page.
const NO_SCROLL = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export const emptyInput = () => ({ forward: false, back: false, left: false, right: false, run: false, jump: false });

// onPress(event): a key went down (not a repeat from holding it).
export function createKeyboard({ onPress }) {
  const held = new Set();

  window.addEventListener('keydown', (e) => {
    // Arrow keys on a settings slider move the slider, not the boat (Escape still closes the menu).
    const inField = e.target instanceof HTMLElement && e.target.matches('input, select, textarea');
    if (inField && e.code !== 'Escape') return;
    if (NO_SCROLL.has(e.code)) e.preventDefault();
    held.add(e.code);
    if (!e.repeat) onPress(e);
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  // Keys released while the window wasn't looking would otherwise stay "held".
  window.addEventListener('blur', () => held.clear());
  document.addEventListener('visibilitychange', () => held.clear());

  return {
    // Fill in an input object ({ forward, back, ... }) from the keys held now.
    read(input) {
      for (const [name, codes] of Object.entries(MOVES)) input[name] = codes.some((c) => held.has(c));
      return input;
    },
  };
}

export const isMoving = (input) => input.forward || input.back || input.left || input.right || input.jump;
