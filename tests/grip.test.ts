import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { bend, lay, laid, palmAt, place, reachFor, type Touch } from '../src/world/grip';
import { buildHuman, fist, type Human } from '../src/world/humans';

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const POLES = [V(-0.35, -1, -0.25), V(0.35, -1, -0.25)];
const somebody = (): Human => { const h = buildHuman(3, false); h.group.updateMatrixWorld(true); return h; };
const low = (a: THREE.Object3D): THREE.Object3D => a.userData.lower as THREE.Object3D;
/** A limb across in front of them. */
const limb = (at: THREE.Vector3, axis: THREE.Vector3, r = 0.047): Touch => ({ at, axis: axis.normalize(), into: V(0, 0, 1), r, curl: 0.52, thumb: 0.9 });

describe('hands on things', () => {
  it('puts the palm on it, wherever it is', () => {
    const h = somebody();
    for (const i of [0, 1]) for (const [y, z] of [[1.1, 0.42], [1.35, 0.4], [0.95, 0.3]]) for (const axis of [V(0, 1, 0), V(1, 0.4, 0), V(-0.5, 1, 0.3)]) {
      const arm = i ? h.rightArm : h.leftArm, g = laid(), at = V((i ? 1 : -1) * 0.16, y, z);
      place(arm, limb(at, axis), POLES[i], g);
      expect(lay(arm, g, POLES[i], 1)).toBeLessThan(0.001);
      expect(palmAt(arm, g, V(0, 0, 0)).distanceTo(at)).toBeLessThan(0.02);
    }
  });
  it('wraps the fingers round it instead of through it', () => {
    const h = somebody(), at = V(0.16, 1.15, 0.4), axis = V(0, 1, 0), g = laid();
    place(h.rightArm, limb(at, axis), POLES[1], g); lay(h.rightArm, g, POLES[1], 1); h.group.updateMatrixWorld(true);
    const [knuckle] = low(h.rightArm).children, tip = knuckle.children[0];
    for (const p of [knuckle, tip].map((b) => b.getWorldPosition(V(0, 0, 0)))) {
      const d = p.sub(at); d.addScaledVector(axis, -d.dot(axis));
      expect(d.length()).toBeGreaterThan(0.044); expect(d.length()).toBeLessThan(0.1);
    }
  });
  it('does not turn a wrist further than wrists go', () => {
    const h = somebody();
    for (let n = 0; n < 24; n++) {
      const a = (n / 24) * Math.PI * 2, g = laid();
      place(h.leftArm, { ...limb(V(-0.1, 1.2, 0.38), V(Math.cos(a), Math.sin(a), 0.2)), into: V(Math.sin(a), 0, Math.cos(a)) }, POLES[0], g); lay(h.leftArm, g, POLES[0], 1);
      expect(2 * Math.acos(Math.min(1, Math.abs((low(h.leftArm).userData.palm as THREE.Object3D).quaternion.w)))).toBeLessThan(1.36);
    }
  });
  it('lets go completely', () => {
    const h = somebody(), was = low(h.leftArm).children[0].position.clone(), g = laid();
    place(h.leftArm, limb(V(-0.1, 1.2, 0.38), V(0, 1, 0)), POLES[0], g); lay(h.leftArm, g, POLES[0], 1);
    expect(low(h.leftArm).children[0].position.distanceTo(was)).toBeGreaterThan(0.005);
    fist(h.leftArm, 0.2);
    expect(low(h.leftArm).children[0].position.distanceTo(was)).toBeLessThan(1e-6);
    for (const b of low(h.leftArm).children.slice(1, 3)) expect(Math.abs(b.quaternion.w)).toBeCloseTo(1, 6);
  });
  it('leans in to reach, no more than it needs to, without lifting a foot', () => {
    const h = somebody(), most = { lean: 0.6, step: 0.45, dip: 0.32 }, near = reachFor(h, [V(-0.2, 1.1, 0.35), null], most);
    expect(near.every((n) => n === 0)).toBe(true);
    const to = V(0.15, 0.75, 0.75), s = reachFor(h, [null, to], most), feet = (): number[] => [h.leftLeg, h.rightLeg].map((l) => low(l).localToWorld(V(0, -0.45, 0)).y), before = feet();
    bend(h, s);
    expect(h.rightArm.getWorldPosition(V(0, 0, 0)).distanceTo(to)).toBeLessThan(0.52);
    feet().forEach((y, n) => expect(Math.abs(y - before[n])).toBeLessThan(0.05));
  });
});
