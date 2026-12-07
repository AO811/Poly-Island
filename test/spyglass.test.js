import { describe, it, expect, beforeEach } from 'vitest';
import * as THREE from 'three';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const { findSubject, createSpyglass, ZOOM_MIN, ZOOM_MAX } = await import('../src/spyglass.js');
const { addPhoto, loadPhotos, PHOTOS_PER_KIND } = await import('../src/photos.js');

// A camera at the origin, 2 m up, looking north (-z).
function lookingNorth() {
  const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 1000);
  camera.position.set(0, 2, 0);
  camera.lookAt(0, 2, -10);
  return camera;
}
const open = () => false; // nothing in the way

describe('what the lens sees', () => {
  it('picks the subject nearest the middle of the view', () => {
    const subject = findSubject(
      lookingNorth(),
      [
        { kind: 'deer', x: 6, y: 2, z: -30 },
        { kind: 'goat', x: 0.5, y: 2, z: -40 },
      ],
      { range: 100, blocked: open }
    );
    expect(subject.kind).toBe('goat');
    expect(subject.distance).toBeCloseTo(40, 0);
  });

  it('ignores what is behind you, out of range, outside the lens or behind a hill', () => {
    const camera = lookingNorth();
    expect(findSubject(camera, [{ x: 0, y: 2, z: 20 }], { range: 100, blocked: open })).toBeNull();
    expect(findSubject(camera, [{ x: 0, y: 2, z: -150 }], { range: 100, blocked: open })).toBeNull();
    expect(findSubject(camera, [{ x: 30, y: 2, z: -10 }], { range: 100, blocked: open })).toBeNull();
    expect(findSubject(camera, [{ x: 0, y: 2, z: -30 }], { range: 100, blocked: () => true })).toBeNull();
  });
});

describe('spyglass', () => {
  function make() {
    const camera = lookingNorth();
    const el = () => ({ classList: { toggle() {} }, style: {}, textContent: '' });
    globalThis.document ??= { body: { classList: { toggle() {} } } };
    return { camera, glass: createSpyglass({ camera, getBaseFov: () => 55, overlay: el(), label: el() }) };
  }

  it('narrows the view when raised and gives it back when lowered', () => {
    const { camera, glass } = make();
    glass.set(true);
    for (let i = 0; i < 60; i++) glass.apply(0.05, null);
    expect(camera.fov).toBeCloseTo(55 / glass.zoom, 1);
    glass.set(false);
    for (let i = 0; i < 60; i++) glass.apply(0.05, null);
    expect(camera.fov).toBeCloseTo(55, 1);
  });

  it('keeps the zoom within its limits', () => {
    const { glass } = make();
    for (let i = 0; i < 40; i++) glass.zoomBy(2);
    expect(glass.zoom).toBe(ZOOM_MAX);
    for (let i = 0; i < 40; i++) glass.zoomBy(0.5);
    expect(glass.zoom).toBe(ZOOM_MIN);
  });

  it('looks from the deck, over the bow, in the boat', () => {
    const { camera, glass } = make();
    glass.set(true, { heading: Math.PI / 2 }); // bow pointing west (-x)
    glass.apply(0.05, new THREE.Vector3(10, 0, 5));
    expect(camera.position.x).toBe(10);
    expect(camera.position.y).toBeGreaterThan(2);
    const dir = camera.getWorldDirection(new THREE.Vector3());
    expect(dir.x).toBeCloseTo(-1, 3);
  });
});

describe('photos', () => {
  beforeEach(() => store.clear());

  it('keeps the newest few photos of each animal', () => {
    expect(addPhoto('deer', 'data:image/jpeg;a', 1)).toEqual({ first: true, saved: true });
    for (let i = 2; i <= 5; i++) expect(addPhoto('deer', `data:image/jpeg;${i}`, i).first).toBe(false);
    const deer = loadPhotos().deer;
    expect(deer).toHaveLength(PHOTOS_PER_KIND);
    expect(deer[0].when).toBe(5);
  });

  it('says so when storage is full', () => {
    const setItem = localStorage.setItem;
    localStorage.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    expect(addPhoto('crab', 'data:image/jpeg;x').saved).toBe(false);
    localStorage.setItem = setItem;
  });
});

describe('sight lines', () => {
  it('are blocked by a tree near the ground, but not by one far below', async () => {
    const { treesBetween } = await import('../src/spyglass.js');
    const { Obstacles } = await import('../src/props.js');
    const { useSeed } = await import('../src/world.js');
    useSeed(1);
    const trees = new Obstacles();
    trees.add(250, -250, 0.4); // far out at sea: ground there is the sea floor
    const a = { x: 240, y: 2, z: -250 };
    const b = { x: 260, y: 2, z: -250 };
    expect(treesBetween(trees, a, b)).toBe(true);
    expect(treesBetween(trees, { ...a, y: 30 }, { ...b, y: 30 })).toBe(false);
    expect(treesBetween(new Obstacles(), a, b)).toBe(false);
  });
});
