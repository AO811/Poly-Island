import * as THREE from 'three';
import { smoothstep } from './world.js';

// Sky dome (gradient + sun disc + moon), stars, and the sun/moon light.
// update() returns how dark it is, so lanterns and beams can respond.

const PALETTE = {
  dayTop: new THREE.Color(0x3d8be0),
  dayHorizon: new THREE.Color(0xbfe6ff),
  duskTop: new THREE.Color(0x4a5c9a),
  duskHorizon: new THREE.Color(0xff9a6b),
  nightTop: new THREE.Color(0x03081a),
  nightHorizon: new THREE.Color(0x0f1d3d),
};

export function createSky(scene, { sun, hemi, water }) {
  const uniforms = {
    uTop: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3() },
    uSunColor: { value: new THREE.Color() },
    uMoonDir: { value: new THREE.Vector3() },
    uMoonAmt: { value: 0 },
  };

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(480, 32, 16),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop, uHorizon, uSunDir, uSunColor, uMoonDir;
        uniform float uMoonAmt;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.55, d.y));

          float sd = max(dot(d, uSunDir), 0.0);
          col += uSunColor * (pow(sd, 10.0) * 0.3 + pow(sd, 300.0) * 0.6); // halo
          col += uSunColor * smoothstep(0.9990, 0.9994, sd) * 1.5;         // disc

          float md = max(dot(d, uMoonDir), 0.0);
          col += vec3(0.55, 0.65, 1.0) * pow(md, 50.0) * 0.12 * uMoonAmt;
          col = mix(col, vec3(0.92, 0.94, 1.0), smoothstep(0.9993, 0.9996, md) * uMoonAmt);

          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    })
  );
  dome.renderOrder = -1; // drawn first; everything else lands on top
  dome.frustumCulled = false;
  scene.add(dome);

  // Stars sit just inside the dome and travel with the camera.
  const starPos = [];
  for (let i = 0; i < 1500; i++) {
    const v = new THREE.Vector3().randomDirection();
    v.y = Math.abs(v.y);
    v.multiplyScalar(450);
    starPos.push(v.x, v.y, v.z);
  }
  const stars = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3)),
    new THREE.PointsMaterial({
      color: 0xffffff,
      size: 1.4,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
    })
  );
  stars.frustumCulled = false;
  scene.add(stars);

  const grey = new THREE.Color();
  const STORM_GREY = new THREE.Color(0x6d7884);
  const FLASH = new THREE.Color(0xdfe8ff);
  const sunDir = new THREE.Vector3();
  const moonDir = new THREE.Vector3();
  const glint = new THREE.Color();
  const moonColor = new THREE.Color(0x9fb4ff);

  // timeOfDay: 0..1 (0.5 = noon). focus: where shadows should be sharpest.
  // overcast: 0..1 from the weather; flash: 0..1 lightning brightness.
  function update(timeOfDay, focus, cameraPos, overcast = 0, flash = 0) {
    const angle = (timeOfDay - 0.25) * Math.PI * 2;
    const elev = Math.sin(angle); // -1..1
    sunDir.set(Math.cos(angle), elev, 0.33).normalize();
    moonDir.set(-Math.cos(angle), -elev, 0.33).normalize();

    const day = smoothstep(-0.05, 0.35, elev);
    const dusk = 1 - Math.min(1, Math.abs(elev) / 0.25);
    const night = 1 - smoothstep(-0.25, 0.02, elev);

    uniforms.uTop.value
      .copy(PALETTE.nightTop)
      .lerp(PALETTE.dayTop, day)
      .lerp(PALETTE.duskTop, dusk * 0.5);
    uniforms.uHorizon.value
      .copy(PALETTE.nightHorizon)
      .lerp(PALETTE.dayHorizon, day)
      .lerp(PALETTE.duskHorizon, dusk * 0.7);
    // Cloud cover greys the whole sky (darker at night) and hides the sun and moon.
    grey.copy(STORM_GREY).multiplyScalar(0.15 + 0.85 * day);
    uniforms.uTop.value.lerp(grey, overcast * 0.85);
    uniforms.uHorizon.value.lerp(grey, overcast * 0.75);
    uniforms.uTop.value.lerp(FLASH, flash * 0.6);
    uniforms.uHorizon.value.lerp(FLASH, flash * 0.5);
    uniforms.uSunDir.value.copy(sunDir);
    uniforms.uSunColor.value
      .setHSL(0.09, 1, 0.55 + 0.35 * smoothstep(0, 0.4, elev))
      .multiplyScalar(smoothstep(-0.08, 0.05, elev) * (1 - overcast));
    uniforms.uMoonDir.value.copy(moonDir);
    uniforms.uMoonAmt.value = night * (1 - overcast);

    scene.fog.color.copy(uniforms.uHorizon.value);
    dome.position.copy(cameraPos);
    stars.position.copy(cameraPos);
    stars.material.opacity = night * (1 - overcast);

    // One directional light plays the sun by day and the moon by night.
    const lightDir = elev > -0.05 ? sunDir : moonDir;
    sun.target.position.set(focus.x, 0, focus.z);
    sun.position.set(focus.x + lightDir.x * 150, lightDir.y * 150, focus.z + lightDir.z * 150);
    if (elev > -0.05) {
      sun.intensity = 2.4 * smoothstep(-0.05, 0.2, elev) * (1 - 0.85 * overcast);
      sun.color.setHSL(0.09, 1, 0.5 + 0.5 * smoothstep(0, 0.4, elev));
    } else {
      sun.intensity = 0.45 * night * (1 - 0.8 * overcast);
      sun.color.copy(moonColor);
    }
    hemi.intensity = (0.2 + 0.8 * day) * (1 - 0.1 * overcast);

    // The water reflects the horizon and glints with the sun (or a softer moon).
    if (elev > -0.05) glint.copy(uniforms.uSunColor.value);
    else glint.copy(moonColor).multiplyScalar(0.5 * night * (1 - overcast));
    water.setSky(uniforms.uHorizon.value, elev > -0.05 ? sunDir : moonDir, glint);

    return { night, elev };
  }

  return { update };
}
