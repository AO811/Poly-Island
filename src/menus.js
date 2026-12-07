import { SPECIES, formatKg } from './fishing.js';
import { loadJournal, loadWildlife, formatTime, isDailySeed, dailySeed } from './save.js';
import { WILDLIFE } from './animals.js';
import { loadPhotos } from './photos.js';
import { GAME_MODES, getDailyRule, normalizeGameMode } from './game-modes.js';

// The start screen, the pause menu (with settings), the journal (fish and wildlife), and the
// result card.
// All game actions go through the callbacks passed in.

const $ = (id) => document.getElementById(id);

export function createMenus({
  settings,
  onStart,
  onResume,
  onPause,
  onSettings,
  onIsland,
  islandKind, // () -> the current island type, for the start screen
  onRestart,
  onShare,
  onShareResult = () => {},
  onModeChange,
}) {
  const start = $('start');
  const pause = $('pause');
  const journal = $('journal');
  const result = $('result');
  const startModeOptions = $('start-mode-options');
  const pauseModeOptions = $('pause-mode-options');
  const modeDescription = $('mode-description');
  const currentModeName = $('current-mode-name');
  const pauseModePanel = $('pause-mode-panel');
  const modeConfirm = $('mode-confirm');
  const modeConfirmText = $('mode-confirm-text');
  const changeModeButton = $('change-mode-btn');
  let selectedMode = 'treasure-hunt';
  let pendingMode = null;
  const modeCards = GAME_MODES.map(
    (mode) => `
      <button class="mode-card" type="button" data-mode="${mode.id}" aria-pressed="false">
        <strong>${mode.label}</strong>
        <span>${mode.description}</span>
      </button>`
  ).join('');
  startModeOptions.innerHTML = modeCards;
  pauseModeOptions.innerHTML = modeCards;
  function syncCards(container) {
    for (const card of container.querySelectorAll('[data-mode]')) {
      card.setAttribute('aria-pressed', String(card.dataset.mode === selectedMode));
    }
  }
  function setSelectedMode(mode, seed) {
    const selected = normalizeGameMode(mode);
    selectedMode = selected;
    syncCards(startModeOptions);
    syncCards(pauseModeOptions);
    const modeEntry = GAME_MODES.find((item) => item.id === selected);
    currentModeName.textContent = modeEntry.label;
    modeDescription.textContent = modeEntry.description;
    if (selected === 'daily-challenge' && seed !== undefined) {
      modeDescription.textContent = `Daily challenge: ${getDailyRule(seed).label}. Find every treasure.`;
    }
    $('start-random').hidden = selected === 'daily-challenge';
    $('menu-random').hidden = selected === 'daily-challenge';
  }
  startModeOptions.addEventListener('click', (event) => {
    const card = event.target.closest('[data-mode]');
    if (card) onModeChange(card.dataset.mode);
  });
  pauseModeOptions.addEventListener('click', (event) => {
    const card = event.target.closest('[data-mode]');
    if (!card || card.dataset.mode === selectedMode) return;
    pendingMode = normalizeGameMode(card.dataset.mode);
    const entry = GAME_MODES.find((mode) => mode.id === pendingMode);
    modeConfirmText.textContent = `Switch to ${entry.label}? Your current run will be saved before switching.`;
    modeConfirm.hidden = false;
    $('mode-confirm-button').focus();
  });
  changeModeButton.addEventListener('click', () => {
    pauseModePanel.hidden = !pauseModePanel.hidden;
    changeModeButton.setAttribute('aria-expanded', String(!pauseModePanel.hidden));
    if (!pauseModePanel.hidden) pauseModeOptions.querySelector('[data-mode]:not([aria-pressed="true"])')?.focus();
    else {
      pendingMode = null;
      modeConfirm.hidden = true;
    }
  });
  $('mode-cancel').addEventListener('click', () => {
    pendingMode = null;
    modeConfirm.hidden = true;
    pauseModeOptions.querySelector(`[data-mode="${selectedMode}"]`)?.focus();
  });
  $('mode-confirm-button').addEventListener('click', () => {
    if (!pendingMode) return;
    const nextMode = pendingMode;
    pendingMode = null;
    modeConfirm.hidden = true;
    pauseModePanel.hidden = true;
    changeModeButton.setAttribute('aria-expanded', 'false');
    onModeChange(nextMode);
    changeModeButton.focus();
  });

  // ---- Start screen ----
  function updateStartDetails({ seed, best, challenge }) {
    const date = new Date().toLocaleDateString(undefined, { month: 'long', day: 'numeric', timeZone: 'UTC' });
    const name = isDailySeed(seed) ? `Today's island · ${date}` : `Island #${seed}`;
    const kind = islandKind?.();
    $('start-island').textContent = kind ? `${name} · ${kind}` : name;
    const lines = [];
    if (challenge) lines.push(`A friend found every treasure in ${formatTime(challenge)}. Can you beat it?`);
    if (best !== null) lines.push(`Your best: ${formatTime(best)}`);
    $('start-best').textContent = lines.join(' · ');
    $('start-best').hidden = !lines.length;
    $('start-daily').hidden = isDailySeed(seed);
  }
  function showStart({ seed, best, challenge, mode }) {
    setSelectedMode(mode, seed);
    updateStartDetails({ seed, best, challenge });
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
    if (!start.hidden || !pause.hidden || !result.hidden) return;
    fillForm();
    pauseModePanel.hidden = true;
    modeConfirm.hidden = true;
    pendingMode = null;
    changeModeButton.setAttribute('aria-expanded', 'false');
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

  // ---- Journal: a tab for fish caught, a tab for wildlife seen ----
  let journalTab = 'fish';
  function showJournalTab(tab) {
    journalTab = tab;
    for (const t of ['fish', 'wildlife']) $(`journal-tab-${t}`).setAttribute('aria-selected', String(t === tab));
    if (tab === 'fish') renderFish();
    else renderWildlife();
  }
  $('journal-tab-fish').addEventListener('click', () => showJournalTab('fish'));
  $('journal-tab-wildlife').addEventListener('click', () => showJournalTab('wildlife'));

  function renderWildlife() {
    const seen = loadWildlife();
    const photos = loadPhotos();
    const found = WILDLIFE.filter((w) => seen[w.kind]).length;
    const snapped = WILDLIFE.filter((w) => photos[w.kind]?.length).length;
    $('journal-summary').textContent =
      `${found} of ${WILDLIFE.length} animals seen` + (snapped ? ` · ${snapped} photographed` : '');
    const date = (ms) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    $('journal-list').innerHTML = WILDLIFE.map((w) => {
      const s = seen[w.kind];
      const islands = s ? `Seen on ${s.count} island${s.count === 1 ? '' : 's'} · first ${date(s.first)}` : w.hint;
      // Photos are data: URLs this game made, so they're safe to put in src.
      const pics = (photos[w.kind] ?? [])
        .filter((p) => typeof p?.image === 'string' && p.image.startsWith('data:image/jpeg'))
        .map((p) => `<img src="${p.image}" alt="Your photo of a ${w.name.toLowerCase()}, ${date(p.when)}" />`)
        .join('');
      return `<li class="${s ? 'caught' : ''}">
        <span class="fish-name">${s ? w.name : '???'}</span>
        <span class="fish-stats">${islands}</span>
        ${pics ? `<span class="wild-photos">${pics}</span>` : ''}
      </li>`;
    }).join('');
  }

  // tab: 'fish' or 'wildlife'; by default the one you last looked at.
  function openJournal(tab = journalTab) {
    showJournalTab(tab);
    journal.hidden = false;
    if (pause.hidden) onPause(true);
    $('journal-close').focus();
  }

  function renderFish() {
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

  // ---- Result card: shown when a run is complete ----
  let resultText = '';
  function showResult({ title, summary, text }) {
    if (!start.hidden) return;
    resultText = text;
    $('result-title').textContent = title;
    $('result-summary').textContent = summary;
    $('result-text').textContent = text;
    result.hidden = false;
    if (pause.hidden && journal.hidden) onPause(true);
    $('result-share').focus();
  }
  function closeResult() {
    if (result.hidden) return;
    result.hidden = true;
    if (pause.hidden && journal.hidden) {
      onPause(false);
      onResume();
    }
  }
  $('result-share').addEventListener('click', () => onShareResult(resultText));
  $('result-close').addEventListener('click', closeResult);

  return {
    showStart,
    hideStart,
    setGameMode: setSelectedMode,
    updateStartDetails,
    openPause,
    closePause,
    openJournal,
    closeJournal,
    showResult,
    closeResult,
    get resultOpen() {
      return !result.hidden;
    },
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
      if (!result.hidden) closeResult();
      else if (!journal.hidden) closeJournal();
      else if (!pause.hidden) closePause();
      else openPause();
    },
  };
}
