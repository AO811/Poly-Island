import * as THREE from 'three';
import { rand } from './rng.js';
import { useSeed, getIslands, buildTerrain, buildHeightTexture, heightAt, islandKind } from './world.js';
import { STYLE_LEGACY, STYLE_LATEST } from './islands.js';
import { Obstacles, scatterProps, makeCairn } from './props.js';
import { createJetty } from './jetty.js';
import { createLighthouse } from './lighthouse.js';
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
      texture: buildHeightTexture(isl, i === 0 ? 256 : 160),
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
  const avoid = (x, z) => jetty.contains(x, z, 2.5) || nearLighthouse(x, z, 5);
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

  const plan = planTreasure(
    (x, z) => !jetty.contains(x, z, 3) && !nearLighthouse(x, z, 5) && !obstacles.near(x, z, 1.0)
  );
  const landmarks = findLandmarks({ islands, jetty, lighthouse, cairn });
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
    wildlife.group
  );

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
export function findLandmarks({ islands, jetty, lighthouse, cairn }) {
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
  ];
}
