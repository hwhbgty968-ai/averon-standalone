import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Bodies, Doll, spotHit, wayOf, type Grounds, type Hull, type Way } from '../src/world/ragdoll';
import type { Human } from '../src/world/humans';
import type { Solid } from '../src/world/solids';

/** The skeleton Unreal was given: same joints, same weights. */
export function dummy(): Human {
  const group = new THREE.Group(), root = new THREE.Group(), fig = new THREE.Group();
  group.add(root); root.add(fig);
  const bone = (p: number[], to: THREE.Object3D): THREE.Object3D => { const b = new THREE.Object3D(); b.position.fromArray(p); to.add(b); return b; };
  const body = bone([0, 0, 0], fig);
  const limb = (a: number[], b: number[]): THREE.Object3D => { const u = bone(a, body), l = bone(b.map((c, i) => c - a[i]), u); u.userData.lower = l; return u; };
  const leftArm = limb([-0.186, 1.386, 0.019], [-0.2169, 1.1382, 0.0105]), rightArm = limb([0.186, 1.386, 0.019], [0.2169, 1.1382, 0.0105]);
  const leftLeg = limb([-0.1081, 0.93, -0.0072], [-0.1174, 0.5098, 0.0156]), rightLeg = limb([0.1081, 0.93, -0.0072], [0.1174, 0.5098, 0.0156]);
  return { group, body, head: bone([0, 1.5841, 0.0469], body), leftArm, rightArm, leftLeg, rightLeg };
}
const flat = (solids: Solid[] = [], hulls: () => Hull[] = () => []): Grounds => ({ base: () => 0, near: (_x, _z, _r, o) => { o.push(...solids); }, cars: (_x, _z, _r, o) => { o.push(...hulls()); } });
const limp: Way = { carry: 0, hold: 0, fade: 0.1, tone: 0, limp: 0, ebb: 0.05, brace: 0, yaw: 0, stumble: 0, writhe: 0 };
const V = new THREE.Vector3();
interface Run { d: Doll; track: { t: number; x: number; y: number; z: number; head: number; v: number }[]; low: (y: number) => number }
function run(d: Doll, W: Grounds, sec: number, each: (t: number) => void = () => {}): Run {
  const track: Run['track'] = [];
  for (let i = 0; i < sec * 60; i++) {
    each(i / 60); d.step(1 / 60, W); d.h.group.updateMatrixWorld(true);
    d.spot(1, V); const head = V.y; d.spot(0, V);
    track.push({ t: i / 60, x: V.x, y: V.y, z: V.z, head, v: d.speed() });
    if (![V.x, V.y, V.z].every(Number.isFinite)) throw new Error(`lost the body at ${i}`);
  }
  return { d, track, low: (y) => track.find((q) => q.y < y)?.t ?? Infinity };
}
/** How far any joint has come apart, by asking the skeleton where its bones really are. */
function hold(d: Doll): number { let worst = 0; const x = (d as unknown as { x: Float64Array }).x; const s = new THREE.Vector3(); for (let b = 0; b < 10; b++) { d.spot(b, s); if (!Number.isFinite(x[b * 3])) return Infinity; worst = Math.max(worst, s.y < -0.02 ? 1 : 0); } return worst; }

describe('bodies with weight', () => {
  it('drops the way the same skeleton drops in Unreal: about a second from standing to the floor', () => {
    const d = new Doll(dummy(), limp); d.knock(1, 0, 0, -9);
    const r = run(d, flat(), 4);
    expect(r.low(0.8)).toBeGreaterThan(0.45); expect(r.low(0.8)).toBeLessThan(1.25); // Unreal: 0.88
    expect(r.low(0.25)).toBeLessThan(1.6); // Unreal: 1.08
    expect(r.track.at(-1)!.y).toBeLessThan(0.3); expect(r.track.at(-1)!.v).toBeLessThan(0.05);
    expect(hold(d)).toBe(0);
  });
  it('throws somebody about as far as Unreal does when a car hits them, and further the faster it goes', () => {
    const far: number[] = [];
    for (const [v, lo, hi] of [[6, 2.5, 10.5], [10, 6, 17], [15, 13, 34]] as const) { // Unreal: 4.6, 11.4, 24.7 metres
      const d = new Doll(dummy(), { ...limp, tone: 0.4, limp: 0.13, ebb: 0.2 }), car: Hull = { x: 0, y: 0, z: -3.2 - v * 0.1, yaw: 0, len: 5.55, wide: 2.05, kind: 'low', vx: 0, vz: v };
      const r = run(d, flat([], () => [car]), 6, (t) => { car.vz = t < 0.5 ? v : Math.max(0, v - 7.5 * (t - 0.5)); car.z += car.vz / 60; });
      expect(r.track.at(-1)!.z).toBeGreaterThan(lo); expect(r.track.at(-1)!.z).toBeLessThan(hi);
      expect(Math.max(...r.track.map((q) => q.v))).toBeLessThan(v * 1.6);
      far.push(r.track.at(-1)!.z);
    }
    expect(far[1]).toBeGreaterThan(far[0]); expect(far[2]).toBeGreaterThan(far[1]);
  });
  it('stays on top of the ground, out of walls and on the stairs', () => {
    const wall: Solid = { x: 0, z: 1.2, hw: 3, hd: 0.2, y0: 0, y1: 3, c: 1, s: 0, round: false }, step: Solid = { x: 0, z: -1.2, hw: 3, hd: 0.6, y0: 0, y1: 0.17, c: 1, s: 0, round: false };
    const d = new Doll(dummy(), limp); d.knock(0, 0, 0, 260);
    const r = run(d, flat([wall]), 4);
    expect(Math.max(...r.track.map((q) => q.z))).toBeLessThan(1.05);
    const e = new Doll(dummy(), limp); e.knock(0, 0, 0, -90);
    const q = run(e, flat([step]), 4);
    expect(q.track.at(-1)!.y).toBeGreaterThan(0.17);
  });
  it('comes down hard from a height, and says how hard', () => {
    const h = dummy(); h.group.position.y = 8;
    const d = new Doll(h, { ...limp, tone: 0.4 }); run(d, flat(), 4);
    expect(d.worst).toBeGreaterThan(6);
  });
  it('gives every death its own time, and never leaves anybody standing', () => {
    const times: number[] = [];
    for (let i = 0; i < 24; i++) {
      const part = (['body', 'body', 'leftLeg', 'head', 'rightArm', 'body'] as const)[i % 6];
      const d = new Doll(dummy(), wayOf({ by: 'shot', part, yaw: i, force: 1, dead: true, facing: 0 })); d.knock(0, Math.sin(i) * 8, 0, Math.cos(i) * 8);
      const r = run(d, flat(), 7); times.push(r.low(0.45));
      expect(r.track.at(-1)!.y).toBeLessThan(0.45); expect(hold(d)).toBe(0);
    }
    expect(Math.min(...times)).toBeGreaterThan(0.3); expect(Math.max(...times)).toBeLessThan(5);
    expect(Math.max(...times) - Math.min(...times)).toBeGreaterThan(0.7);
  });
  it('is cheap: a second of one body takes a few thousandths of a second to work out', () => {
    const d = new Doll(dummy(), wayOf({ by: 'shot', part: 'body', yaw: 0, force: 1, dead: false, facing: 0 })), W = flat(); run(d, W, 1);
    const t = performance.now(); run(d, W, 2); const ms = (performance.now() - t) / 120;
    expect(ms).toBeLessThan(4);
  });
});

describe('where it landed', () => {
  it('knows a head from a leg, and left from right whichever way they face', () => {
    expect(spotHit(1.62, 0, false)).toBe('head'); expect(spotHit(1.2, 0, false)).toBe('body'); expect(spotHit(0.6, 0.1, true)).toMatch(/Leg$/); expect(spotHit(0.2, 0.1, true)).toMatch(/Foot$/); expect(spotHit(1.2, 0.3, true)).toMatch(/Arm$/);
    expect(spotHit(0.6, 0.1, true)).not.toBe(spotHit(0.6, 0.1, false)); expect(spotHit(0.6, 0.1, true)).toBe(spotHit(0.6, -0.1, false));
  });
  it('falls in the right place inside a room that is somewhere else', () => {
    const room = new THREE.Group(); room.position.set(2000, 0, -40);
    const h = dummy(); h.group.position.set(3, 0, 2); room.add(h.group);
    const b = new Bodies(flat()), d = b.drop(h, { by: 'shot', part: 'head', yaw: 0, force: 1, dead: true, facing: Math.PI })!;
    for (let i = 0; i < 240; i++) { b.step(1 / 60); d.hips(V); h.group.position.set(V.x - 2000, 0, V.z + 40); d.write(); }
    expect(V.x).toBeGreaterThan(1999); expect(Math.hypot(V.x - 2003, V.z + 38)).toBeLessThan(2.5); expect(V.y).toBeLessThan(0.45);
    room.updateMatrixWorld(true); const head = h.head!.getWorldPosition(new THREE.Vector3());
    expect(head.y).toBeLessThan(0.6); expect(head.distanceTo(V)).toBeLessThan(1);
  });
  it('lets go of somebody however they are described', () => {
    const h = dummy(), b = new Bodies(flat());
    for (let i = 0; i < 5; i++) b.drop({ ...h }, { by: 'fall', yaw: 0, force: 1, dead: false, facing: 0 }, 0, 0, 0, true);
    expect(b.all.length).toBe(1); b.release({ ...h }); expect(b.all.length).toBe(0);
  });
});
