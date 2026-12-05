import * as THREE from 'three';
import { rand } from './rng.js';
import { useSeed, getIslands, buildTerrain, buildHeightTexture } from './world.js';
import { Obstacles, scatterProps, makeCairn } from './props.js';
import { createJetty } from './jetty.js';
import { createLighthouse } from './lighthouse.js';
import { planTreasure, createTreasure } from './treasure.js';
import { createFishing } from './fishing.js';
import { createCurrentField } from './currents.js';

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

  const treasure = createTreasure(
    planTreasure((x, z) => !jetty.contains(x, z, 3) && !nearLighthouse(x, z, 5) && !obstacles.near(x, z, 1.0))
  );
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
    windAngle,
    dispose() {
      group.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
        else if (o.userData.ownsGeometry) o.geometry.dispose();
      });
    },
  };
}
