import * as THREE from 'three';
import { TERRAIN_SIZE, SEABED_Y } from './world.js';

// The same wave formula runs in JS (for floating things) and in the vertex shader.
export function waveHeight(x, z, t) {
  return Math.sin(x * 0.08 + t * 0.9) * 0.35 + Math.cos(z * 0.11 + t * 1.2) * 0.3;
}

const WAVE_GLSL = /* glsl */ `
  float waveH(vec2 p, float t) {
    return sin(p.x * 0.08 + t * 0.9) * 0.35 + cos(p.y * 0.11 + t * 1.2) * 0.3;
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

export function createWater(scene) {
  const uniforms = {
    uTime: { value: 0 },
    uHeightMap: { value: null },
    uTerrainSize: { value: TERRAIN_SIZE },
    uSeabed: { value: SEABED_Y },
    uShallow: { value: new THREE.Color(0x4fd8d0) },
    // Set every frame by the sky: what the water reflects.
    uSkyColor: { value: new THREE.Color(0x8fd3ff) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color(0xffffff) },
  };

  // A normal lit material, extended: lighting, shadows and fog all keep working.
  const material = new THREE.MeshStandardMaterial({
    color: 0x2a8fd0, transparent: true, opacity: 0.8,
    flatShading: true, roughness: 0.3, metalness: 0.1,
  });

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        varying vec3 vWaterWorld;
        ${WAVE_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 waterWorld0 = modelMatrix * vec4(transformed, 1.0);
        transformed.y += waveH(waterWorld0.xz, uTime);
        vWaterWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        uniform sampler2D uHeightMap;
        uniform float uTerrainSize;
        uniform float uSeabed;
        uniform vec3 uShallow;
        uniform vec3 uSkyColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        varying vec3 vWaterWorld;
        ${NOISE_GLSL}
        float terrainH(vec2 xz) {
          vec2 uv = xz / uTerrainSize + 0.5;
          if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return uSeabed;
          return texture2D(uHeightMap, uv).r;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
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

        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), foam);
        diffuseColor.a = mix(diffuseColor.a * (1.0 - shallow * 0.25), 0.95, foam);`)
      .replace('#include <opaque_fragment>', `
        // Reflections: at grazing angles water mirrors the sky (Fresnel), and the
        // sun leaves a sharp glint. This is what makes distant water read as sea.
        vec3 wN = normalize(cross(dFdx(vWaterWorld), dFdy(vWaterWorld)));
        if (wN.y < 0.0) wN = -wN;
        vec3 wV = normalize(cameraPosition - vWaterWorld);
        float fresnel = pow(1.0 - max(dot(wV, wN), 0.0), 4.0) * (1.0 - foam);
        outgoingLight = mix(outgoingLight, uSkyColor, fresnel * 0.75);
        float glint = pow(max(dot(reflect(-wV, wN), uSunDir), 0.0), 180.0);
        outgoingLight += uSunColor * glint * 1.5 * (1.0 - foam);
        diffuseColor.a = mix(diffuseColor.a, 1.0, fresnel);
        #include <opaque_fragment>`);
  };

  const geo = new THREE.PlaneGeometry(600, 600, 200, 200).rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  scene.add(mesh);

  return {
    mesh,
    setHeightMap(tex) {
      uniforms.uHeightMap.value?.dispose();
      uniforms.uHeightMap.value = tex;
    },
    update(t) {
      uniforms.uTime.value = t;
    },
    // skyColor: horizon colour; sunDir: unit vector to the sun (or moon); sunColor: glint colour * strength
    setSky(skyColor, sunDir, sunColor) {
      uniforms.uSkyColor.value.copy(skyColor);
      uniforms.uSunDir.value.copy(sunDir);
      uniforms.uSunColor.value.copy(sunColor);
    },
  };
}
