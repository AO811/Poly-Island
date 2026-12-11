import * as THREE from 'three';
import { rand } from './rng.js';
import { useSeed, getIslands, buildTerrain, buildHeightTexture, heightAt, islandKind } from './world.js';
import { STYLE_LEGACY, STYLE_LATEST, STYLE_LANDMARKS, STYLE_ARCHIPELAGO } from './islands.js';
import { placeSites, footprint, createSiteMeshes } from './landmarks.js';
import { planTrail, trailClues, createTrail } from './trail.js';
import { Obstacles, scatterProps, makeCairn } from './props.js';
import { createJetty } from './jetty.js';
import { createLighthouse } from './lighthouse.js';
import { createRuin } from './ruin.js';
import { createHarbourLights } from './harbour.js';
import { planTreasure, createTreasure } from './treasure.js';
import { createFishing } from './fishing.js';
import { createCurrentField } from './currents.js';
import { createWildlife } from './animals.js';
import { writeClue } from './clues.js';

// Build everything that belongs to one seed: terrain, jetty, lighthouse, trees, treasure,
// fishing spots, and which way the wind starts. Every random draw happens here, in a fixed
// order, and quality only changes what is drawn, so a seed always gives the same world.
// style: which generation of island to build (see islands.js). Old links ask for the legacy one.
export function buildWorld(seed, quality, style = STYLE_LATEST) {
  useSeed(seed, style);
  const islands = getIslands();
  const legacy = style === STYLE_LEGACY;

  const makeTerrain = () => ({
    terrains: islands.map((isl) => {
      const mesh = buildTerrain(isl);
      mesh.userData.ownsGeometry = true;
      return mesh;
    }),
    heightMaps: islands.map((isl, i) => ({
      texture: buildHeightTexture(isl, i === 0 ? 256 : isl.islet ? 48 : isl.archipelago ? 128 : 160),
      x: isl.x,
      z: isl.z,
      size: isl.size,
    })),
  });

  // The legacy order of draws is fixed forever (terrain first); the newer style places the
  // jetty and lighthouse first.
  let terrain = legacy ? makeTerrain() : null;
  const jetty = createJetty();
  const lighthouse = createLighthouse(jetty.angle);
  const nearLighthouse = (x, z, r) => Math.hypot(x - lighthouse.x, z - lighthouse.z) < r;
  terrain ??= makeTerrain();
  const { terrains, heightMaps } = terrain;

  const obstacles = new Obstacles();
  const archipelago = style >= STYLE_ARCHIPELAGO;
  // Landmarks (style 3 on): placed before the trees, which then keep clear of them. Style 3
  // puts two on the main island; an archipelago one on each island, each of a different kind.
  const avoidMain = (x, z, r) => jetty.contains(x, z, r) || nearLighthouse(x, z, r + 20);
  let sites = [];
  if (archipelago) {
    // The smaller islands first, the most rugged (fewest kinds fit) before the gentlest; the
    // main island can take whichever is left.
    const fussy = { volcanic: 0, forest: 1, highland: 2, meadow: 3 };
    const smaller = islands.filter((i) => i.archipelago).sort((a, b) => fussy[a.shape.type] - fussy[b.shape.type]);
    for (const isl of smaller) {
      sites.push(...placeSites(isl, { rand, avoid: () => false, max: 1, exclude: sites.map((s) => s.kind) }));
    }
    sites.push(...placeSites(islands[0], { rand, avoid: avoidMain, max: 1, exclude: sites.map((s) => s.kind) }));
    // An island left without one tries again on rougher ground; failing that, it may share a
    // kind that is only named in land clues (always with the island's name), never the tower
    // or wreck, which clues at sea point to.
    for (const isl of smaller.filter((i) => !sites.some((s) => s.island === i.name))) {
      const used = sites.map((s) => s.kind);
      let more = placeSites(isl, { rand, avoid: () => false, max: 1, exclude: used, lenient: true });
      if (!more.length)
        more = placeSites(isl, { rand, avoid: () => false, max: 1, exclude: ['tower', 'shipwreck'], lenient: true });
      sites.push(...more);
    }
  } else if (style >= STYLE_LANDMARKS) sites = placeSites(islands[0], { rand, avoid: avoidMain });
  for (const site of sites) for (const c of footprint(site)) obstacles.add(c.x, c.z, c.r);
  const nearSite = (x, z) => sites.some((s) => Math.hypot(x - s.x, z - s.z) < s.flat + 1.5);
  // Harbour lights (archipelago): no random draws, so they move nothing else.
  const harbour = archipelago ? createHarbourLights(islands, (x, z) => nearSite(x, z)) : null;
  const harbourLights = harbour?.lights ?? [];
  for (const l of harbourLights) obstacles.add(l.x, l.z, l.radius);
  const nearHarbour = (x, z) => harbourLights.some((l) => Math.hypot(x - l.x, z - l.z) < 3);
  const avoid = (x, z) => jetty.contains(x, z, 2.5) || nearLighthouse(x, z, 5) || nearSite(x, z) || nearHarbour(x, z);
  const propGroups = islands.map((isl) =>
    scatterProps(isl, {
      obstacles,
      avoid,
      density: quality.density,
      shadows: quality.propShadows,
    })
  );
  obstacles.add(lighthouse.x, lighthouse.z, lighthouse.radius);
  const cairn = makeCairn(islands[1], obstacles);

  const isClear = (x, z) => !jetty.contains(x, z, 3) && !nearLighthouse(x, z, 5) && !obstacles.near(x, z, 1.0);
  const plan = planTreasure(isClear);
  const landmarks = findLandmarks({ islands, jetty, lighthouse, cairn, sites, harbourLights });
  const clueContext = {
    landmarks,
    groundAt: heightAt,
    islandAt: (x, z) => islands.find((isl) => Math.hypot(x - isl.x, z - isl.z) < isl.r * 1.5)?.name ?? null,
    // How much of a small ring around the spot is taken up by trees and rocks.
    cover: (x, z) => {
      let hits = 0;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        if (obstacles.near(x + Math.cos(a) * 3.5, z + Math.sin(a) * 3.5, 0.5)) hits++;
      }
      return hits / 8;
    },
  };
  const treasure = createTreasure(plan.map((spot) => ({ ...spot, clue: writeClue(spot, clueContext).text })));
  const fishing = createFishing();
  const currents = createCurrentField(seed, islands);
  const wildlife = createWildlife(seed, { obstacles }); // its own random stream: moves nothing else

  // Start with a breeze across the jetty, so you can sail straight off.
  const windAngle = jetty.berth.heading + ((rand() < 0.5 ? 1 : -1) * Math.PI) / 2 + (rand() - 0.5) * 0.6;

  // The captain's trail (style 3 on): a bonus hunt from a message in a bottle.
  let trail = null;
  if (style >= STYLE_LANDMARKS) {
    // In an archipelago the trail hops between islands: the map halves and the chest go near
    // landmarks away from the main island.
    const away = sites.filter((s) => s.island !== islands[0].name);
    const trailSites = archipelago && away.length >= 2 ? away : sites;
    const steps = planTrail({ rand, isClear, taken: plan, sites: trailSites, main: islands[0], far: islands[1] });
    if (steps) {
      const clues = trailClues(steps, clueContext, { mainName: archipelago ? islands[0].name : null });
      trail = createTrail(steps.map((step, i) => ({ ...step, clue: clues[i] })));
    }
  }
  const siteMeshes = createSiteMeshes(sites);
  // The ruined tower can be climbed, and has a beacon on top to light.
  const towerSite = sites.find((s) => s.kind === 'tower');
  const ruin = towerSite ? createRuin(towerSite) : null;

  const group = new THREE.Group();
  group.add(
    ...terrains,
    jetty.group,
    lighthouse.group,
    ...propGroups,
    cairn,
    treasure.group,
    fishing.group,
    currents.group,
    wildlife.group,
    siteMeshes
  );
  if (trail) group.add(trail.group);
  if (ruin) group.add(ruin.group);
  if (harbour) group.add(harbour.group);

  return {
    seed,
    style,
    kind: islandKind(),
    islands,
    group,
    heightMaps,
    jetty,
    lighthouse,
    obstacles,
    treasure,
    fishing,
    currents,
    wildlife,
    cairn,
    landmarks,
    sites,
    ruin,
    harbour,
    trail,
    windAngle,
    dispose() {
      group.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
        else if (o.userData.ownsGeometry) o.geometry.dispose();
      });
    },
  };
}

// The highest point of an island, scanning every 2 m.
function summitOf(isl) {
  let summit = { x: isl.x, z: isl.z, h: -Infinity };
  for (let x = isl.x - isl.r; x <= isl.x + isl.r; x += 2) {
    for (let z = isl.z - isl.r; z <= isl.z + isl.r; z += 2) {
      const h = heightAt(x, z);
      if (h > summit.h) summit = { x, z, h };
    }
  }
  return summit;
}

// Things you can see from a distance and find on the map, for treasure clues.
// No random draws here: adding or changing landmarks never moves anything else.
export function findLandmarks({ islands, jetty, lighthouse, cairn, sites = [], harbourLights = [] }) {
  const main = islands[0];
  const far = islands[1];
  const summit = summitOf(main);
  return [
    { name: 'the lighthouse', x: lighthouse.x, z: lighthouse.z, island: main.name, for: ['land', 'sea'] },
    { name: 'the foot of the jetty', x: jetty.start.x, z: jetty.start.z, island: main.name, for: ['land'] },
    { name: 'the end of the jetty', x: jetty.end.x, z: jetty.end.z, island: null, for: ['sea'] },
    { name: 'the summit', x: summit.x, z: summit.z, island: main.name, for: ['land'] },
    { name: 'the cairn', x: cairn.position.x, z: cairn.position.z, island: far.name, for: ['land', 'sea'] },
    { name: 'the Far Isle', x: far.x, z: far.z, island: null, for: ['sea'] },
    ...sites.map((s) => ({ name: s.name, x: s.x, z: s.z, island: s.island ?? main.name, for: s.for })),
    // The archipelago: each island seen from the sea, its summit, and its harbour light.
    ...islands
      .filter((isl) => isl.archipelago)
      .flatMap((isl) => {
        const top = summitOf(isl);
        return [
          { name: isl.name, x: isl.x, z: isl.z, island: null, for: ['sea'] },
          { name: 'the summit', x: top.x, z: top.z, island: isl.name, for: ['land'] },
        ];
      }),
    ...harbourLights.map((l) => ({ name: l.name, x: l.x, z: l.z, island: l.island, for: ['land', 'sea'] })),
  ];
}
