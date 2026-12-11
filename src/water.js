import * as THREE from 'three';
import { SEABED_Y } from './world.js';

// The sea's current state, shared by everything that floats or wades:
// level rises and falls with the tide; amp grows with the weather.
export const sea = { level: 0, amp: 1 };

// The waves are eight wave trains, each running a fixed way across the sea with its own
// wavelength. The wind decides which of them are up: trains running downwind build, the
// rest die down to a low cross-swell. So when the wind swings round, the old waves fade and
// new ones build from the new direction, over half a minute or so, as on a real sea; nothing
// slides or jumps. Speeds follow deep-water physics (longer waves run faster), slowed a little.
const WAVES = [0.06, 0.13, 0.085, 0.17, 0.07, 0.15, 0.1, 0.2].map((k, i) => {
  const a = (i * Math.PI) / 4 + 0.35;
  return {
    dx: Math.cos(a),
    dz: Math.sin(a),
    k,
    speed: Math.sqrt(9.8 * k) * 0.75,
    phase: i * 1.7,
    size: 0.38 * Math.sqrt(0.08 / k), // longer waves stand taller
    mix: 0.3, // share of this train, eased towards what the wind wants
    h: 0, // its height right now (size × mix × weather), m
  };
});
export const WAVE_COUNT = WAVES.length;
const MIX_TOTAL = 2.4;
let seaRms = 0.2;
for (const w of WAVES) w.h = w.size * w.mix;

// Each frame, from the environment: let the wind build the waves running its way.
// angle: the wind's angle (blowing towards (-sin a, -cos a)); strength: about 0.5-2.
export function stirSea(dt, angle, strength) {
  const wx = -Math.sin(angle),
    wz = -Math.cos(angle);
  const want = WAVES.map((w) => 0.12 + Math.max(0, w.dx * wx + w.dz * wz) ** 2 * (0.6 + 0.4 * strength));
  const total = want.reduce((s, v) => s + v, 0);
  const k = 1 - Math.exp(-dt / 25);
  let sq = 0;
  WAVES.forEach((w, i) => {
    w.mix += ((want[i] / total) * MIX_TOTAL - w.mix) * k;
    w.h = w.size * w.mix * sea.amp;
    sq += w.h * w.h;
  });
  seaRms = Math.sqrt(sq / 2);
}

// The same wave formula runs in JS (for floating things) and in the vertex shader.
// (The shader also pinches the crests sideways a little; floating things don't need that.)
export function waveHeight(x, z, t) {
  let h = sea.level;
  for (const w of WAVES) h += w.h * Math.sin(w.k * (x * w.dx + z * w.dz) - w.speed * t + w.phase);
  return h;
}

const WAVE_GLSL = /* glsl */ `
  uniform float uLevel;
  uniform vec4 uWaves[${WAVE_COUNT}];  // xy: direction, z: wavenumber, w: height
  uniform float uWaveRms;
  // Returns the offset of a point on the flat sea; crest: how high it rides, in typical waves.
  vec3 waveOffset(vec2 p, float t, out float crest) {
    vec3 o = vec3(0.0);
    for (int i = 0; i < ${WAVE_COUNT}; i++) {
      vec4 w = uWaves[i];
      float th = w.z * dot(p, w.xy) - sqrt(9.8 * w.z) * 0.75 * t + float(i) * 1.7;
      o.y += w.w * sin(th);
      o.xz += w.xy * (w.w * 1.2 * cos(th)); // Gerstner: water gathers under the crests
    }
    crest = o.y / max(uWaveRms, 0.01);
    o.y += uLevel;
    return o;
  }
`;

const NOISE_GLSL = /* glsl */ `
  float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float wNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x),
               mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), f.x), f.y);
  }
`;

// Each island has its own height texture; the shader checks which one covers a point.
// Enough for the archipelago: main island, Far Isle, three more and three sea stacks.
const MAX_MAPS = 8;
const MAP_INDEXES = [...Array(MAX_MAPS).keys()];

export function createWater(scene, { segments = 200 } = {}) {
  const uniforms = {
    uTime: { value: 0 },
    uLevel: { value: 0 },
    uWaves: { value: WAVES.map(() => new THREE.Vector4()) },
    uWaveRms: { value: 0.2 },
    uSeabed: { value: SEABED_Y },
    uWind: { value: new THREE.Vector2() }, // direction the wind blows towards, times its strength
    uShallow: { value: new THREE.Color(0x4fd8d0) },
    ...Object.fromEntries(MAP_INDEXES.map((i) => [`uMap${i}`, { value: null }])),
    uMapRect: { value: MAP_INDEXES.map(() => new THREE.Vector4(0, 0, 1, 0)) }, // centre x, z, size, enabled
    // Set every frame by the sky: what the water reflects.
    uSkyColor: { value: new THREE.Color(0x8fd3ff) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color(0xffffff) },
  };

  // A normal lit material, extended: lighting, shadows and fog all keep working.
  const material = new THREE.MeshStandardMaterial({
    color: 0x2a8fd0,
    transparent: true,
    opacity: 0.8,
    flatShading: true,
    roughness: 0.3,
    metalness: 0.1,
  });

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        varying vec3 vWaterWorld;
        varying float vCrest;
        ${WAVE_GLSL}`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 waterWorld0 = modelMatrix * vec4(transformed, 1.0);
        transformed += waveOffset(waterWorld0.xz, uTime, vCrest);
        vWaterWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        ${MAP_INDEXES.map((i) => `uniform sampler2D uMap${i};`).join('\n')}
        uniform vec4 uMapRect[${MAX_MAPS}];
        uniform float uSeabed;
        uniform vec2 uWind;
        uniform vec3 uShallow;
        uniform vec3 uSkyColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        varying vec3 vWaterWorld;
        varying float vCrest;
        ${NOISE_GLSL}
        bool inRect(vec2 uv) { return all(greaterThanEqual(uv, vec2(0.0))) && all(lessThanEqual(uv, vec2(1.0))); }
        float terrainH(vec2 xz) {
          float h = uSeabed;
          vec2 uv;
          ${MAP_INDEXES.map(
            (i) => `uv = (xz - uMapRect[${i}].xy) / uMapRect[${i}].z + 0.5;
          if (uMapRect[${i}].w > 0.5 && inRect(uv)) h = max(h, texture2D(uMap${i}, uv).r);`
          ).join('\n')}
          return h;
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float depth = vWaterWorld.y - terrainH(vWaterWorld.xz);

        // Shallow water turns turquoise and clearer.
        float shallow = 1.0 - smoothstep(0.0, 3.5, depth);
        diffuseColor.rgb = mix(diffuseColor.rgb, uShallow, shallow * 0.75);

        // Foam: a ragged band at the waterline plus stripes rolling in to shore.
        float n = wNoise(vWaterWorld.xz * 0.7 + uTime * 0.4);
        float edge = 1.0 - smoothstep(0.0, 0.35 + 0.45 * n, depth);
        float stripes = smoothstep(0.7, 0.95, sin(depth * 5.0 + uTime * 2.5 + n * 2.5))
                      * (1.0 - smoothstep(0.4, 2.2, depth));
        float foam = clamp(edge + stripes * 0.75, 0.0, 1.0);

        // The wind on open water: darker ripple patches ("cat's paws") blowing downwind,
        // and whitecaps breaking on the wave crests once it's blowing hard.
        float wStr = length(uWind);
        vec2 wDir = uWind / max(wStr, 1e-3);
        vec2 wp = vec2(dot(vWaterWorld.xz, wDir), dot(vWaterWorld.xz, vec2(-wDir.y, wDir.x)));
        float deep = 1.0 - shallow;
        float paws = wNoise(vec2(wp.x * 0.045 - uTime * 0.5 * wStr, wp.y * 0.09))
                   * wNoise(vec2(wp.x * 0.1 - uTime * 0.9 * wStr, wp.y * 0.04) + 7.3);
        diffuseColor.rgb *= 1.0 - smoothstep(0.18, 0.5, paws) * 0.16 * min(wStr, 1.6) * deep;
        // Whitecaps: streaks (stretched downwind) that break only near the tops of the crests.
        float capNoise = wNoise(vec2(wp.x * 0.25 - uTime * 1.2 * wStr, wp.y * 0.9))
                       * wNoise(vec2(wp.x * 0.6 - uTime * 2.0 * wStr, wp.y * 1.7) + 3.1);
        float capOn = smoothstep(0.9, 1.5, wStr) * deep;
        float caps = smoothstep(1.5 - 0.2 * wStr, 2.3 - 0.2 * wStr, vCrest) * smoothstep(0.3, 0.6, capNoise);
        foam = max(foam, caps * capOn * 0.8);

        // Ripples: short wind waves too small for the mesh, drawn into the shading only.
        // They spread around the wind direction, grow with it, and fade out with distance
        // (where they would only shimmer).
        float rippleOn = (1.0 - smoothstep(30.0, 160.0, length(cameraPosition.xz - vWaterWorld.xz)))
                       * (0.35 + 0.65 * min(wStr, 1.8));
        vec2 slope = vec2(0.0);
        for (int i = 0; i < 4; i++) {
          float fi = float(i);
          float ang = (fi - 1.5) * 0.45;
          vec2 d = vec2(wDir.x * cos(ang) - wDir.y * sin(ang), wDir.x * sin(ang) + wDir.y * cos(ang));
          float k = 0.55 * pow(1.55, fi);
          float th = k * dot(vWaterWorld.xz, d) - sqrt(9.8 * k) * 0.75 * uTime + fi * 2.3;
          slope += d * cos(th) * (0.09 / pow(1.3, fi));
        }
        slope *= rippleOn * (1.0 - foam);
        diffuseColor.rgb *= 1.0 + clamp(vCrest, -1.5, 1.5) * 0.04 * deep; // crests catch a little more light

        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), foam);
        diffuseColor.a = mix(diffuseColor.a * (1.0 - shallow * 0.25), 0.95, foam);`
      )
      .replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
        normal = normalize(normal + (viewMatrix * vec4(-slope.x, 0.0, -slope.y, 0.0)).xyz);`
      )
      .replace(
        '#include <opaque_fragment>',
        `
        // Reflections: at grazing angles water mirrors the sky (Fresnel), and the
        // sun leaves a sharp glint. This is what makes distant water read as sea.
        vec3 wN = normalize(cross(dFdx(vWaterWorld), dFdy(vWaterWorld)));
        if (wN.y < 0.0) wN = -wN;
        wN = normalize(wN + vec3(-slope.x, 0.0, -slope.y));
        vec3 wV = normalize(cameraPosition - vWaterWorld);
        float fresnel = pow(1.0 - max(dot(wV, wN), 0.0), 4.0) * (1.0 - foam);
        outgoingLight = mix(outgoingLight, uSkyColor, fresnel * 0.75);
        float glint = pow(max(dot(reflect(-wV, wN), uSunDir), 0.0), 180.0);
        outgoingLight += uSunColor * glint * 1.5 * (1.0 - foam);
        diffuseColor.a = mix(diffuseColor.a, 1.0, fresnel);
        #include <opaque_fragment>`
      );
  };

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(600, 600, segments, segments).rotateX(-Math.PI / 2), material);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false; // displaced in the shader, so its bounds aren't reliable
  scene.add(mesh);

  return {
    mesh,
    // maps: [{ texture, x, z, size }] — one per island, at most MAX_MAPS.
    setHeightMaps(maps) {
      for (let i = 0; i < MAX_MAPS; i++) {
        const key = `uMap${i}`;
        uniforms[key].value?.dispose();
        const m = maps[i];
        uniforms[key].value = m ? m.texture : null;
        uniforms.uMapRect.value[i].set(m ? m.x : 0, m ? m.z : 0, m ? m.size : 1, m ? 1 : 0);
      }
    },
    setDetail(segs) {
      mesh.geometry.dispose();
      mesh.geometry = new THREE.PlaneGeometry(600, 600, segs, segs).rotateX(-Math.PI / 2);
    },
    // wind: { angle, strength } from the environment (angle in the boat's heading convention).
    update(t, wind = null) {
      uniforms.uTime.value = t;
      if (wind) uniforms.uWind.value.set(-Math.sin(wind.angle), -Math.cos(wind.angle)).multiplyScalar(wind.strength);
      uniforms.uLevel.value = sea.level;
      WAVES.forEach((w, i) => uniforms.uWaves.value[i].set(w.dx, w.dz, w.k, w.h));
      uniforms.uWaveRms.value = seaRms;
    },
    // skyColor: horizon colour; sunDir: unit vector to the sun (or moon); sunColor: glint colour * strength
    setSky(skyColor, sunDir, sunColor) {
      uniforms.uSkyColor.value.copy(skyColor);
      uniforms.uSunDir.value.copy(sunDir);
      uniforms.uSunColor.value.copy(sunColor);
    },
  };
}
