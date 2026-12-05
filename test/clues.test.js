import { describe, it, expect } from 'vitest';
import { bearing, compassPoint, headingName, roundTo, writeClue } from '../src/clues.js';
import { searchArea, SEARCH_RADIUS } from '../src/treasure.js';

// Unit vector for a 16-point compass name: north is -z, east is +x.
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
function step(direction) {
  const a = (POINTS.indexOf(direction) * 22.5 * Math.PI) / 180;
  return { x: Math.sin(a), z: -Math.cos(a) };
}

const landmarks = [
  { name: 'the lighthouse', x: 40, z: 10, island: 'Poly Isles', for: ['land', 'sea'] },
  { name: 'the foot of the jetty', x: -30, z: 45, island: 'Poly Isles', for: ['land'] },
  { name: 'the end of the jetty', x: -36, z: 62, island: null, for: ['sea'] },
  { name: 'the cairn', x: 150, z: -90, island: 'Far Isle', for: ['land', 'sea'] },
];
const ctx = {
  landmarks,
  islandAt: (x, z) => (Math.hypot(x, z) < 90 ? 'Poly Isles' : Math.hypot(x - 150, z + 90) < 50 ? 'Far Isle' : null),
  groundAt: () => 4,
  cover: () => 0,
};

describe('compass', () => {
  it('measures bearings clockwise from north, with north as -z', () => {
    expect(bearing(0, -1)).toBeCloseTo(0);
    expect(bearing(1, 0)).toBeCloseTo(90);
    expect(bearing(0, 1)).toBeCloseTo(180);
    expect(bearing(-1, 0)).toBeCloseTo(270);
  });

  it('names the nearest of 16 points', () => {
    expect(compassPoint(0, -5)).toBe('north');
    expect(compassPoint(5, -5)).toBe('north-east');
    expect(compassPoint(-5, 0)).toBe('west');
    expect(compassPoint(1, 2.4)).toBe('south-south-east');
    expect(compassPoint(5, -5, { short: true })).toBe('NE');
  });

  it('gives an 8-point heading for a yaw', () => {
    expect(headingName(0)).toBe('N');
    expect(headingName(Math.PI / 2)).toBe('E');
    expect(headingName(-Math.PI / 2)).toBe('W');
    expect(headingName(Math.PI * 3)).toBe('S');
  });

  it('rounds distances to a step, never to zero', () => {
    expect(roundTo(22, 5)).toBe(20);
    expect(roundTo(23, 5)).toBe(25);
    expect(roundTo(1, 5)).toBe(5);
  });
});

describe('clues', () => {
  it('lead back to the treasure, within the rounding of distance and direction', () => {
    for (let k = 0; k < 200; k++) {
      // Spots spread over the main island.
      const a = k * 2.39996;
      const r = 8 + (k % 9) * 8;
      const spot = { id: k, kind: 'land', x: Math.cos(a) * r, z: Math.sin(a) * r };
      const clue = writeClue(spot, ctx);
      const d = step(clue.direction);
      const gx = clue.landmark.x + d.x * clue.distance;
      const gz = clue.landmark.z + d.z * clue.distance;
      const trueDist = Math.hypot(spot.x - clue.landmark.x, spot.z - clue.landmark.z);
      // 2.5 m of distance rounding, plus up to 11.25 degrees of direction rounding.
      const allowed = 2.5 + 2 * trueDist * Math.sin((11.25 * Math.PI) / 180) + 0.01;
      expect(Math.hypot(gx - spot.x, gz - spot.z)).toBeLessThanOrEqual(allowed);
      expect(clue.text).toContain(`${clue.distance} m ${clue.direction} of ${clue.landmark.name}`);
    }
  });

  it('use the nearest landmark on the same island', () => {
    const clue = writeClue({ id: 0, kind: 'land', x: 145, z: -80 }, ctx);
    expect(clue.landmark.name).toBe('the cairn');
    expect(clue.text.startsWith('Far Isle:')).toBe(true);
    // Closer to the lighthouse than to the foot of the jetty.
    expect(writeClue({ id: 1, kind: 'land', x: 35, z: 0 }, ctx).landmark.name).toBe('the lighthouse');
  });

  it('describe the ground the chest is buried in', () => {
    const at = (groundAt, cover) => writeClue({ id: 0, kind: 'land', x: 35, z: 0 }, { ...ctx, groundAt, cover }).text;
    expect(
      at(
        () => 1,
        () => 0
      )
    ).toContain('in the sand above the beach');
    expect(
      at(
        () => 5,
        () => 0.6
      )
    ).toContain('among the trees');
    expect(
      at(
        () => 11,
        () => 0
      )
    ).toContain('high on the rocky slopes');
    expect(
      at(
        () => 5,
        () => 0
      )
    ).toContain('in open ground');
  });

  it('say sea crates are adrift and give distances to 10 m', () => {
    const clue = writeClue({ id: 9, kind: 'sea', x: -36, z: 140 }, ctx);
    expect(clue.landmark.name).toBe('the end of the jetty');
    expect(clue.distance % 10).toBe(0);
    expect(clue.text.startsWith('Adrift:')).toBe(true);
  });

  it('tell you to dig on the sandbar at low tide', () => {
    expect(writeClue({ id: 8, kind: 'sandbar', x: 60, z: 40 }, ctx).text).toMatch(/sandbar.*low tide/);
  });
});

describe('hint search areas', () => {
  it('always contain the treasure, but are not centred on it', () => {
    for (let id = 0; id < 50; id++) {
      const spot = { id, x: id * 3, z: -id * 2 };
      const area = searchArea(spot);
      const off = Math.hypot(area.x - spot.x, area.z - spot.z);
      expect(area.r).toBe(SEARCH_RADIUS);
      expect(off).toBeGreaterThan(2);
      expect(off).toBeLessThan(area.r - 2);
    }
  });
});
