import * as THREE from 'three';

// Shared bits for things that glow at night: lanterns, treasure, the lighthouse.

let glowTexture = null;
// A soft round glow, drawn once and shared.
export function getGlowTexture() {
  if (glowTexture) return glowTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  glowTexture = new THREE.CanvasTexture(c);
  glowTexture.colorSpace = THREE.SRGBColorSpace;
  return glowTexture;
}

export function makeGlow(color, size) {
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: getGlowTexture(),
      color,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  s.scale.setScalar(size);
  return s;
}

const frameMat = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, flatShading: true, metalness: 0.4 });
const frameGeo = new THREE.BoxGeometry(0.32, 0.06, 0.32);
const bulbGeo = new THREE.BoxGeometry(0.22, 0.3, 0.22);

// A small hanging lantern with a real light. setNight(0..1) fades it in after dusk.
export function makeLantern({ range = 16, power = 10 } = {}) {
  const group = new THREE.Group();
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffe2a8, emissive: 0xffa640, emissiveIntensity: 0.2 });
  const bulb = new THREE.Mesh(bulbGeo, bulbMat);
  const top = new THREE.Mesh(frameGeo, frameMat);
  top.position.y = 0.18;
  const bottom = new THREE.Mesh(frameGeo, frameMat);
  bottom.position.y = -0.18;
  const light = new THREE.PointLight(0xffb45c, 0, range, 1.6);
  light.position.y = -0.1;
  const glow = makeGlow(0xffb45c, 2.2);
  group.add(bulb, top, bottom, light, glow);

  return {
    group,
    setNight(n, t = 0) {
      const flicker = 1 + Math.sin(t * 13.0) * 0.04 + Math.sin(t * 7.3) * 0.04;
      light.intensity = power * n * flicker;
      bulbMat.emissiveIntensity = 0.2 + 2.5 * n;
      glow.material.opacity = 0.9 * n;
    },
  };
}
