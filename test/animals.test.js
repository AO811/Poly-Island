import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { useSeed, heightAt } from '../src/world.js';
import { Obstacles } from '../src/props.js';
import { createWildlife } from '../src/animals.js';
import { rand } from '../src/rng.js';
import { STYLE_LATEST, STYLE_LEGACY } from '../src/islands.js';

function wildlife(seed, style = STYLE_LATEST) {
  useSeed(seed, style);
  return createWildlife(seed, { obstacles: new Obstacles() });
}

const calm = (extra = {}) => ({
  camera: new THREE.Vector3(0, 10, 0),
  player: null,
  boat: { x: 300, z: 0, heading: 0, speed: 0 },
  sailing: false,
  night: 0,
  rain: 0,
  ...extra,
});

describe('wildlife', () => {
  it('puts the same animals in the same places for a seed', () => {
    const spots = (w) => w.animals.map((a) => [a.kind, a.x, a.z]);
    expect(spots(wildlife(4242))).toEqual(spots(wildlife(4242)));
  });

  it("doesn't use the island's random numbers", () => {
    useSeed(77, STYLE_LEGACY);
    const expected = rand();
    useSeed(77, STYLE_LEGACY);
    createWildlife(77, { obstacles: new Obstacles() });
    expect(rand()).toBe(expected);
  });

  it('puts crabs on the beach and the rest on dry land', () => {
    for (const seed of [1, 5, 10, 11, 4242]) {
      const w = wildlife(seed);
      expect(w.animals.some((a) => a.kind === 'crab')).toBe(true);
      for (const a of w.animals) {
        const h = heightAt(a.x, a.z);
        expect(h).toBeGreaterThan(0);
        if (a.kind === 'crab') expect(h).toBeLessThan(1.6);
      }
    }
  });

  it('sends deer running when you walk up to them, and birds into the air', () => {
    const w = wildlife(9);
    const deer = w.animals.find((a) => a.kind === 'deer');
    const bird = w.animals.find((a) => a.kind === 'bird');
    expect(deer).toBeDefined();
    expect(bird).toBeDefined();
    const startDeer = { x: deer.x, z: deer.z };
    const me = { x: deer.x + 3, z: deer.z };
    for (let i = 0; i < 20; i++)
      w.update(0.05, i * 0.05, calm({ camera: new THREE.Vector3(me.x, 2, me.z), player: me }));
    expect(deer.mode).toBe('flee');
    expect(Math.hypot(deer.x - me.x, deer.z - me.z)).toBeGreaterThan(
      Math.hypot(startDeer.x - me.x, startDeer.z - me.z)
    );

    const nearBird = { x: bird.x + 2, z: bird.z };
    w.update(0.05, 2, calm({ camera: new THREE.Vector3(nearBird.x, 2, nearBird.z), player: nearBird }));
    expect(bird.flight).not.toBeNull();
  });

  it('brings dolphins alongside a boat sailing fast in deep water', () => {
    const w = wildlife(4242);
    const boat = { x: 150, z: -150, heading: 0, speed: 8 };
    let joined = false;
    for (let t = 0; t < 140 && !joined; t += 0.1) {
      boat.z -= boat.speed * 0.1; // heading 0 sails towards -z
      w.update(0.1, t, calm({ boat, sailing: true, camera: new THREE.Vector3(boat.x, 5, boat.z) }));
      joined = w.dolphins;
    }
    expect(joined).toBe(true);
  });

  it('shelters from the rain', () => {
    const w = wildlife(10);
    for (let i = 0; i < 40; i++) w.update(0.1, i * 0.1, calm({ rain: 1 }));
    expect(w.animals.every((a) => a.shown === 0)).toBe(true);
  });
});
