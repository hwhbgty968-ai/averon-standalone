import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GUNS } from '../src/systems/crime';
import { newCare } from '../src/systems/inventory';
import { EYES } from '../src/world/eyes';
import { Gunplay, lean, letGo, rigOf } from '../src/world/gunplay';
import type { Human } from '../src/world/humans';

/** Shoulders, elbows and knuckles where the real ones are; nothing to look at. */
function body(): Human {
  const bone = (x: number, y: number, z: number, to?: THREE.Object3D): THREE.Bone => { const b = new THREE.Bone(); b.position.set(x, y, z); to?.add(b); return b; };
  const arm = (s: number): THREE.Bone => { const a = bone(s * 0.19, 1.42, 0.019), low = bone(s * 0.03, -0.27, 0, a); bone(-0.005 * s, -0.335, 0.054, low); a.userData.lower = low; return a; };
  return { group: new THREE.Group(), leftArm: arm(-1), rightArm: arm(1), leftLeg: bone(0, 0, 0), rightLeg: bone(0, 0, 0) } as Human;
}
const palm = (arm: THREE.Object3D): THREE.Vector3 => { const low = arm.userData.lower as THREE.Object3D; return new THREE.Vector3(0, -0.315, 0.02).applyEuler(low.rotation).add(low.position).applyQuaternion(arm.quaternion).add(arm.position); };

describe('a gun, seen from behind it', () => {
  for (const g of GUNS) for (const sight of [false, true]) {
    it(`${g.name}${sight ? ' with a red dot' : ''}: aiming puts the sights in the middle of the view, and both hands on it`, () => {
      const p = new Gunplay(), h = body();
      p.ammo = { owned: () => true, spare: () => 90, take: (_, n) => n, quiet: () => false, care: () => ({ ...newCare(), sight }) };
      p.attach(h.group); p.equip(g.id);
      p.eyes = { yaw: 0, run: false, going: 0, width: 1.6 };
      const settle = (): void => { for (let i = 0; i < 120; i++) p.hold(h, 1 / 60, 0, 0); };
      settle();
      expect(p.sighted).toBeLessThan(0.01);
      expect(p.model!.position.x).toBeLessThan(-0.05); // held to the right of the view
      p.aiming = true; settle();
      const m = p.model!, r = rigOf(m), at = new THREE.Vector3(0, sight ? r.sight.position.y + 0.022 : r.line, 0.1).applyQuaternion(m.quaternion).add(m.position).sub(EYES);
      expect(p.sighted).toBeGreaterThan(0.99);
      expect(Math.abs(at.x)).toBeLessThan(0.001);
      expect(Math.abs(at.y)).toBeLessThan(0.003);
      expect(palm(h.leftArm).distanceTo(m.position)).toBeLessThan(0.17);
      const fore = r.fore.clone().applyQuaternion(m.quaternion).add(m.position);
      expect(palm(h.rightArm).distanceTo(fore)).toBeLessThan(0.12);
      // Put away, or seen from behind again, the shoulder goes back where it was
      lean(h, 0); letGo(h);
      expect(h.rightArm.position.z).toBeCloseTo(0.019);
      expect((h.leftArm.userData.lower as THREE.Object3D).rotation.y).toBe(0);
    });
  }

  it('stays in the hand of somebody falling, and is back in both when they are up', () => {
    const p = new Gunplay(), h = body(), spine = new THREE.Bone();
    h.group.add(spine); spine.add(h.leftArm, h.rightArm);
    p.ammo = { owned: () => true, spare: () => 90, take: (_, n) => n, quiet: () => false, care: () => newCare() };
    p.attach(h.group, spine); p.equip('sidewinder'); p.wear(null, 'drover');
    p.hold(h, 1 / 60, 0, 0);
    const m = p.model!, low = h.leftArm.userData.lower as THREE.Object3D, gap = (): number => { h.group.updateWorldMatrix(true, true); return m.getWorldPosition(new THREE.Vector3()).distanceTo(low.getWorldPosition(new THREE.Vector3())); };
    const was = gap(), slung = spine.children.find((c) => !(c as THREE.Bone).isBone)!;
    expect(slung.visible).toBe(true); // bends with the back it hangs on
    p.cling(h); spine.rotation.x = 1.4; h.leftArm.rotation.x += 1;
    expect(gap()).toBeCloseTo(was);
    spine.rotation.x = 0; p.hold(h, 1 / 60, 0, 0);
    expect(m.parent).toBe(h.group);
  });
});
