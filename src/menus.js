import { SPECIES, formatKg } from './fishing.js';
import { loadJournal, formatTime, isDailySeed, dailySeed } from './save.js';
import { GAME_MODES, getDailyRule, normalizeGameMode } from './game-modes.js';

// The start screen, the pause menu (with settings), and the fish journal.
// All game actions go through the callbacks passed in.

const $ = (id) => document.getElementById(id);

export function createMenus({
  settings,
  onStart,
  onResume,
  onPause,
  onSettings,
  onIsland,
  onRestart,
  onShare,
  onModeChange,
}) {
  const start = $('start');
  const pause = $('pause');
  const journal = $('journal');
  const startMode = $('start-mode');
  const pauseMode = $('pause-mode');
  const modeDescription = $('mode-description');
  const options = GAME_MODES.map((mode) => `<option value="${mode.id}">${mode.label}</option>`).join('');
  startMode.innerHTML = options;
  pauseMode.innerHTML = options;
  function setSelectedMode(mode, seed) {
    const selected = normalizeGameMode(mode);
    startMode.value = selected;
    pauseMode.value = selected;
    modeDescription.textContent = GAME_MODES.find((entry) => entry.id === selected).description;
    if (selected === 'daily-challenge' && seed !== undefined) {
      modeDescription.textContent = `Daily challenge: ${getDailyRule(seed).label}. Find every treasure.`;
    }
    $('start-random').hidden = selected === 'daily-challenge';
    $('menu-random').hidden = selected === 'daily-challenge';
  }
  startMode.addEventListener('change', () => onModeChange(startMode.value));
  pauseMode.addEventListener('change', () => onModeChange(pauseMode.value));

  // ---- Start screen ----
  function showStart({ seed, best, challenge, mode }) {
    setSelectedMode(mode, seed);
    const date = new Date().toLocaleDateString(undefined, { month: 'long', day: 'numeric', timeZone: 'UTC' });
    $('start-island').textContent = isDailySeed(seed) ? `Today's island · ${date}` : `Island #${seed}`;
    const lines = [];
    if (challenge) lines.push(`A friend found every treasure in ${formatTime(challenge)}. Can you beat it?`);
    if (best !== null) lines.push(`Your best: ${formatTime(best)}`);
    $('start-best').textContent = lines.join(' · ');
    $('start-best').hidden = !lines.length;
    $('start-daily').hidden = isDailySeed(seed);
    start.hidden = false;
    document.body.classList.add('intro');
    $('start-go').focus();
  }
  function hideStart() {
    start.hidden = true;
    document.body.classList.remove('intro');
  }
  $('start-go').addEventListener('click', () => {
    hideStart();
    onStart();
  });
  $('start-daily').addEventListener('click', () => onIsland(dailySeed(), { stayOnStart: true }));
  $('start-random').addEventListener('click', () => onIsland(null, { stayOnStart: true }));

  // ---- Pause menu ----
  const form = {
    quality: $('set-quality'),
    volume: $('set-volume'),
    sensitivity: $('set-sens'),
    dayLength: $('set-day'),
    headBob: $('set-bob'),
    showFps: $('set-fps'),
  };
  function fillForm() {
    form.quality.value = settings.quality;
    form.volume.value = settings.volume;
    form.sensitivity.value = settings.sensitivity;
    form.dayLength.value = settings.dayLength;
    form.headBob.checked = settings.headBob;
    form.showFps.checked = settings.showFps;
  }
  for (const [key, input] of Object.entries(form)) {
    input.addEventListener(input.type === 'range' ? 'input' : 'change', () => {
      const v =
        input.type === 'checkbox'
          ? input.checked
          : input.type === 'range' || key === 'dayLength'
            ? Number(input.value)
            : input.value;
      onSettings({ [key]: v });
    });
  }

  function openPause() {
    if (!start.hidden || !pause.hidden) return;
    fillForm();
    pauseMode.value = startMode.value;
    pause.hidden = false;
    onPause(true);
    $('resume').focus();
  }
  function closePause() {
    if (pause.hidden) return;
    pause.hidden = true;
    closeJournal();
    onPause(false);
    onResume();
  }
  $('resume').addEventListener('click', closePause);
  $('menu-btn').addEventListener('click', (e) => {
    e.currentTarget.blur();
    openPause();
  });
  $('menu-daily').addEventListener('click', () => {
    closePause();
    onIsland(dailySeed());
  });
  $('menu-random').addEventListener('click', () => {
    closePause();
    onIsland(null);
  });
  $('menu-restart').addEventListener('click', () => {
    closePause();
    onRestart();
  });
  $('menu-restart').textContent = 'Restart run';
  $('menu-share').addEventListener('click', () => onShare());
  $('open-journal').addEventListener('click', () => openJournal());

  // ---- Fish journal ----
  function openJournal() {
    const caught = loadJournal();
    const found = SPECIES.filter((f) => caught[f.name]).length;
    $('journal-summary').textContent = `${found} of ${SPECIES.length} species caught`;
    $('journal-list').innerHTML = SPECIES.map((f) => {
      const c = caught[f.name];
      return `<li class="${c ? 'caught' : ''}">
        <span class="fish-name">${c ? f.name : '???'}</span>
        <span class="fish-rarity ${f.rarity.toLowerCase()}">${f.rarity}</span>
        <span class="fish-stats">${c ? `${c.count} caught · best ${formatKg(c.bestKg)}` : 'Not caught yet'}</span>
      </li>`;
    }).join('');
    journal.hidden = false;
    if (pause.hidden) onPause(true);
    $('journal-close').focus();
  }
  function closeJournal() {
    if (journal.hidden) return;
    journal.hidden = true;
    if (pause.hidden) {
      onPause(false);
      onResume();
    }
  }
  $('journal-close').addEventListener('click', closeJournal);

  return {
    showStart,
    hideStart,
    setGameMode: setSelectedMode,
    openPause,
    closePause,
    openJournal,
    closeJournal,
    get startOpen() {
      return !start.hidden;
    },
    get pauseOpen() {
      return !pause.hidden;
    },
    get journalOpen() {
      return !journal.hidden;
    },
    // Escape: close whatever is open, or open the pause menu.
    escape() {
      if (!start.hidden) return;
      if (!journal.hidden) closeJournal();
      else if (!pause.hidden) closePause();
      else openPause();
    },
  };
}
