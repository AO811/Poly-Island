import * as THREE from 'three';
import { rand } from './rng.js';
import { useSeed, getIslands, buildTerrain, buildHeightTexture, heightAt } from './world.js';
import { Obstacles, scatterProps, makeCairn } from './props.js';
import { createJetty } from './jetty.js';
import { createLighthouse } from './lighthouse.js';
import { planTreasure, createTreasure } from './treasure.js';
import { createFishing } from './fishing.js';
import { createCurrentField } from './currents.js';
import { writeClue } from './clues.js';

// Build everything that belongs to one seed: terrain, jetty, lighthouse, trees, treasure,
// fishing spots, and which way the wind starts. Every random draw happens here, in a fixed
// order, and quality only changes what is drawn, so a seed always gives the same world.
export function buildWorld(seed, quality) {
  useSeed(seed);
  const islands = getIslands();

  const terrains = islands.map((isl) => {
    const mesh = buildTerrain(isl);
    mesh.userData.ownsGeometry = true;
    return mesh;
  });
  const heightMaps = islands.map((isl, i) => ({
    texture: buildHeightTexture(isl, i === 0 ? 256 : 160),
    x: isl.x,
    z: isl.z,
    size: isl.size,
  }));

  const jetty = createJetty();
  const lighthouse = createLighthouse(jetty.angle);
  const nearLighthouse = (x, z, r) => Math.hypot(x - lighthouse.x, z - lighthouse.z) < r;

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
    currents.group
  );

  return {
    seed,
    islands,
    group,
    heightMaps,
    jetty,
    lighthouse,
    obstacles,
    treasure,
    fishing,
    currents,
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

// Things you can see from a distance and find on the map, for treasure clues.
// No random draws here: adding or changing landmarks never moves anything else.
export function findLandmarks({ islands, jetty, lighthouse, cairn }) {
  const main = islands[0];
  const far = islands[1];
  let summit = { x: main.x, z: main.z, h: -Infinity };
  for (let x = main.x - main.r; x <= main.x + main.r; x += 2) {
    for (let z = main.z - main.r; z <= main.z + main.r; z += 2) {
      const h = heightAt(x, z);
      if (h > summit.h) summit = { x, z, h };
    }
  }
  return [
    { name: 'the lighthouse', x: lighthouse.x, z: lighthouse.z, island: main.name, for: ['land', 'sea'] },
    { name: 'the foot of the jetty', x: jetty.start.x, z: jetty.start.z, island: main.name, for: ['land'] },
    { name: 'the end of the jetty', x: jetty.end.x, z: jetty.end.z, island: null, for: ['sea'] },
    { name: 'the summit', x: summit.x, z: summit.z, island: main.name, for: ['land'] },
    { name: 'the cairn', x: cairn.position.x, z: cairn.position.z, island: far.name, for: ['land', 'sea'] },
    { name: 'the Far Isle', x: far.x, z: far.z, island: null, for: ['sea'] },
  ];
}
