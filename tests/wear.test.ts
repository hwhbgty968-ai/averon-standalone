import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Wear, addKnock, depthOf, pullOf, wornWord, type Knock } from '../src/world/wear';
import { buildCar } from '../src/world/cars';
import type { CarRig } from '../src/world/carFx';

const rig = (): CarRig => {
  const g = buildCar('sedan', 'plain', false, true), shell = new THREE.Group(), body = new THREE.Mesh(g.body), lights = new THREE.Mesh(g.lights), glass = new THREE.Mesh(g.glass);
  body.userData.panel = 'body'; lights.userData.panel = 'lamp'; glass.userData.panel = 'glass';
  shell.add(body, lights, glass);
  return { drive: { uSpin: { value: 0 }, uSteer: { value: 0 }, uGrime: { value: 0 } }, shell, driver: new THREE.Mesh(), brakes: new THREE.Mesh(), body };
};
describe('car wear', () => {
  it('knocks in one place get deeper, and only so many are kept', () => {
    const l: Knock[] = [];
    addKnock(l, 0, 1, depthOf(40)); addKnock(l, 0.05, 1, depthOf(40));
    expect(l.length).toBe(1);
    expect(l[0][2]).toBeGreaterThan(depthOf(40));
    for (let i = 0; i < 30; i++) addKnock(l, Math.cos(i), Math.sin(i), 0.1);
    expect(l.length).toBeLessThanOrEqual(8);
    expect(depthOf(400)).toBeLessThan(0.5);
  });
  it('a bent corner drags the car towards the damage', () => {
    expect(pullOf([[0.6, 0.8, 0.3]])).toBeGreaterThan(0);
    expect(pullOf([[-0.6, 0.8, 0.3]])).toBeLessThan(0);
    expect(pullOf([[0.6, -0.8, 0.3]])).toBeCloseTo(0);
  });
  it('bends the nose in, leaves the tail and wheels alone, and mends completely', () => {
    const r = rig(), was = r.body.geometry, w = new Wear(r);
    w.hit(0, 1, 90);
    const a = was.getAttribute('position'), b = r.body.geometry.getAttribute('position'), hub = was.getAttribute('aHub');
    let nose = 0, tail = 0, wheels = 0;
    for (let i = 0; i < a.count; i++) {
      const d = Math.hypot(a.getX(i) - b.getX(i), a.getY(i) - b.getY(i), a.getZ(i) - b.getZ(i));
      expect(Number.isFinite(d)).toBe(true);
      if (hub.getW(i) > 0.5) wheels = Math.max(wheels, d); else if (a.getZ(i) > 2) nose = Math.max(nose, d); else if (a.getZ(i) < -1) tail = Math.max(tail, d);
    }
    expect(nose).toBeGreaterThan(0.12);
    expect(tail).toBeLessThan(0.02);
    expect(wheels).toBe(0);
    expect(w.lamps).toBeLessThan(1);
    w.mend();
    expect(r.body.geometry).toBe(was);
    expect(r.shell.children.length).toBe(3);
  });
  it('dirt builds off the road and rain takes it off', () => {
    const w = new Wear(rig());
    for (let i = 0; i < 600; i++) w.road(0.1, 20, true, 0);
    expect(w.dirt).toBeGreaterThan(0.5);
    const was = w.dirt;
    for (let i = 0; i < 100; i++) w.road(0.1, 5, false, 1);
    expect(w.dirt).toBeLessThan(was);
    expect(wornWord([], 0)).toBe('clean');
  });
});
