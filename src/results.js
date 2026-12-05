import { formatTime } from './save.js';
import { formatKg } from './fishing.js';

// The run summary shown on the result card and shared with friends. Plain text, so it
// pastes anywhere. Pure, so it can be tested.
//
// run: {
//   modeTitle, gameMode, seed, daily (true for today's island), date (e.g. "5 Dec"),
//   treasure: { found, total }, timed, elapsed (seconds), hints,
//   discoveries: { found, total }, fish: { caught, best: { name, kg } | null }, link
// }
export function formatResult(run) {
  const island = run.daily ? `Today's island, ${run.date}` : `Island #${run.seed}`;
  const lines = [`Poly Isles · ${run.modeTitle} · ${island}`];
  const t = run.treasure;
  if (run.gameMode === 'explore') {
    lines.push(`🧭 ${run.discoveries.found}/${run.discoveries.total} landmarks · 💰 ${t.found}/${t.total} treasure`);
  } else if (run.gameMode !== 'fishing-trip') {
    const n = run.hints;
    const time = run.timed ? ` in ${formatTime(run.elapsed)}` : '';
    lines.push(`💰 ${t.found}/${t.total} treasure${time} (${n ? `${n} hint${n > 1 ? 's' : ''}` : 'no hints'})`);
  }
  if (run.fish.caught) {
    const best = run.fish.best;
    lines.push(
      `🎣 ${run.fish.caught} fish` + (best ? ` · biggest: ${best.name.toLowerCase()}, ${formatKg(best.kg)}` : '')
    );
  }
  lines.push(run.link);
  return lines.join('\n');
}

// Share with the system share sheet where there is one (phones), otherwise copy `copy` to
// the clipboard. Resolves 'shared', 'copied' or 'failed'.
export async function shareOrCopy({ text, url, copy, preferSheet }) {
  try {
    if (preferSheet && navigator.share) {
      await navigator.share({ title: 'Poly Isles', text, url });
      return 'shared';
    }
    await navigator.clipboard.writeText(copy);
    return 'copied';
  } catch {
    return 'failed';
  }
}
