// Clues for the treasure hunt: a line of directions from a landmark you can see,
// in compass points and metres, e.g. "Far Isle: buried among the trees,
// about 15 m south-south-west of the cairn."
// Pure functions and no random draws, so the same seed always gives the same clues.

// The map is north-up: north is -z and east is +x.
const POINTS = [
  'north',
  'north-north-east',
  'north-east',
  'east-north-east',
  'east',
  'east-south-east',
  'south-east',
  'south-south-east',
  'south',
  'south-south-west',
  'south-west',
  'west-south-west',
  'west',
  'west-north-west',
  'north-west',
  'north-north-west',
];
const SHORT = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

// Degrees clockwise from north for a step of (dx, dz).
export function bearing(dx, dz) {
  return ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
}

// The nearest of the 16 compass points, as words ('north-north-east') or short ('NNE').
export function compassPoint(dx, dz, { short = false } = {}) {
  const i = Math.round(bearing(dx, dz) / 22.5) % 16;
  return short ? SHORT[i] : POINTS[i];
}

// The 8-point heading for a yaw (radians clockwise from north), for the HUD.
export function headingName(yaw) {
  const i = Math.round(((((yaw * 180) / Math.PI) % 360) + 360) / 45) % 8;
  return SHORT[i * 2];
}

export const roundTo = (d, step) => Math.max(step, Math.round(d / step) * step);

// Where a land chest is buried, in a few words.
function setting(h, cover) {
  if (h < 1.8) return 'buried in the sand above the beach';
  if (cover >= 0.4) return 'buried among the trees';
  if (h > 9) return 'buried high on the rocky slopes';
  return 'buried in open ground';
}

// spot: { kind: 'land' | 'sandbar' | 'sea', x, z }
// ctx: {
//   landmarks: [{ name, x, z, island: name | null, for: ['land', 'sea'] }],
//   islandAt(x, z) -> island name or null,
//   groundAt(x, z) -> terrain height,
//   cover(x, z) -> 0..1, how much trees and rocks surround the spot
// }
// Returns { text, landmark, distance, direction }.
export function writeClue(spot, ctx) {
  const use = spot.kind === 'land' ? 'land' : 'sea';
  const island = spot.kind === 'land' ? ctx.islandAt(spot.x, spot.z) : null;
  let candidates = ctx.landmarks.filter((l) => l.for.includes(use) && (!island || l.island === island));
  if (!candidates.length) candidates = ctx.landmarks;

  let landmark = candidates[0];
  let best = Infinity;
  for (const l of candidates) {
    const d = Math.hypot(spot.x - l.x, spot.z - l.z);
    if (d < best) {
      best = d;
      landmark = l;
    }
  }
  const distance = roundTo(best, spot.kind === 'sea' ? 10 : 5);
  const direction = compassPoint(spot.x - landmark.x, spot.z - landmark.z);
  const where = `about ${distance} m ${direction} of ${landmark.name}`;

  let text;
  if (spot.kind === 'sea') text = `Adrift: a crate floating ${where}.`;
  else if (spot.kind === 'sandbar') text = `Sunken: buried on a sandbar ${where}. Dig at low tide.`;
  else text = `${island ?? 'At sea'}: ${setting(ctx.groundAt(spot.x, spot.z), ctx.cover(spot.x, spot.z))}, ${where}.`;
  return { text, landmark, distance, direction };
}
