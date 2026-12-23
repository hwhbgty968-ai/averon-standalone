import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { around, buildCar, buildTruck, CAR_SCALE } from '../src/world/cars';

const at = (x: number, z: number, ry: number, s = 1): THREE.Matrix4 => new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(s, s, s));
const box = (g: THREE.BufferGeometry): THREE.Box3 => { g.computeBoundingBox(); return g.boundingBox!; };

describe('camera inside a vehicle', () => {
  it('knows when a bus queuing behind you has swallowed the camera', () => {
    const b = box(buildTruck('bus')), m = at(-161.9, 6.2, Math.PI / 2); // where it happened: a bus facing along the road
    expect(around(new THREE.Vector3(-157.5, 2.53, 6.2), m, b)).toBe(true);
    expect(around(new THREE.Vector3(-155.2, 2.53, 6.2), m, b)).toBe(false); // well ahead of its nose
    expect(around(new THREE.Vector3(-157.5, 2.53, 9), m, b)).toBe(false); // in the next lane
    expect(around(new THREE.Vector3(-157.5, 5, 6.2), m, b)).toBe(false); // over its roof
  });
  it('allows for the way a car is turned and its scale', () => {
    const b = box(buildCar('sedan').body), eye = new THREE.Vector3(2.4, 1.1, 0);
    expect(around(eye, at(0, 0, Math.PI / 2, CAR_SCALE), b)).toBe(true);
    expect(around(eye, at(0, 0, 0, CAR_SCALE), b)).toBe(false);
  });
  it('gives every vehicle, and its lamps, the size the shader needs', () => {
    for (const g of [buildCar('suv').body, buildCar('suv').lights, buildTruck('bus'), buildTruck('van')]) {
      const a = g.getAttribute('aBox');
      expect(a.count).toBe(g.getAttribute('position').count);
      expect(a.getX(0)).toBeGreaterThan(0.7);
      expect(a.getW(0) - a.getZ(0)).toBeGreaterThan(4);
    }
  });
});
