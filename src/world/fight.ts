import * as THREE from 'three';
import { FALLS } from './fallData';
import { fist, type Human } from './humans';

/**
 * How people fight. Every punch starts in the back foot: weight drops, the hips turn, the shoulder follows and the fist
 * arrives last, then all of it comes back to guard. The blow lands at IMPACT, not when the button goes down, so it can be
 * seen coming, blocked, or missed.
 */
export type Move = 'jab' | 'cross' | 'hook' | 'upper' | 'shove' | 'kick' | 'slap';
export const MOVE_SEC: Record<Move, number> = { jab: 0.34, cross: 0.46, hook: 0.56, upper: 0.6, shove: 0.5, kick: 0.62, slap: 0.52 };
/** Where in the move the fist arrives. */
export const IMPACT: Record<Move, number> = { jab: 0.38, cross: 0.46, hook: 0.5, upper: 0.52, shove: 0.45, kick: 0.46, slap: 0.5 };
export const FORCE: Record<Move, { dmg: number; push: number; reach: number }> = {
  jab: { dmg: 6, push: 1.2, reach: 2.1 }, cross: { dmg: 10, push: 2.6, reach: 2.2 }, hook: { dmg: 14, push: 3.4, reach: 1.95 }, upper: { dmg: 19, push: 4.6, reach: 1.8 }, shove: { dmg: 2, push: 7, reach: 1.9 }, kick: { dmg: 13, push: 7.5, reach: 2.3 }, slap: { dmg: 3, push: 0.8, reach: 1.8 },
};
/** One, two, and then something that ends it. */
export const COMBO: Move[] = ['jab', 'cross', 'hook', 'jab', 'cross', 'upper'];

type Body = THREE.Object3D;
const lowOf = (m: Body): Body | undefined => m.userData.lower as Body | undefined;
const bend = (m: Body, r: number): void => { const l = lowOf(m); if (l) l.rotation.x = r; };
const clamp = (v: number): number => Math.max(0, Math.min(1, v));
const ease = (v: number): number => { const t = clamp(v); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

/** Shoulders, spine and knees back where walking expects them. */
export function unwind(h: Human): void {
  h.leftArm.rotation.y = h.rightArm.rotation.y = h.leftArm.rotation.z = h.rightArm.rotation.z = 0;
  h.leftLeg.rotation.z = h.rightLeg.rotation.z = h.leftLeg.rotation.y = h.rightLeg.rotation.y = 0;
  for (const m of [h.leftArm, h.rightArm, h.leftLeg, h.rightLeg]) { const l = lowOf(m); if (l) l.rotation.y = l.rotation.z = 0; }
  if (h.body) { h.body.rotation.set(0, 0, 0); h.body.position.set(0, 0, 0); }
  if (h.head) h.head.rotation.set(0, 0, 0);
}

/** Hands up, chin down, knees soft, bouncing a little. `t` is any running clock. */
export function guard(h: Human, t: number, tight = false): void {
  unwind(h);
  const b = Math.sin(t * 7) * 0.5 + 0.5;
  arm(h.leftArm, -0.95, 0.42, -2.05, -0.12); arm(h.rightArm, -0.85, -0.42, -2.15, 0.12);
  if (tight) { arm(h.leftArm, -1.5, 0.62, -2.2, 0); arm(h.rightArm, -1.5, -0.62, -2.2, 0); }
  stance(h, 0.05 + b * 0.025);
  if (h.body) { h.body.rotation.y = 0.28; h.body.rotation.x = tight ? 0.1 : 0.05; }
  if (h.head) { h.head.rotation.x = tight ? 0.32 : 0.14; h.head.rotation.y = -0.24; }
  fist(h.leftArm, 1); fist(h.rightArm, 1);
}
function arm(a: Body, x: number, y: number, low: number, z: number): void { a.rotation.set(x, y, z); bend(a, low); }
function stance(h: Human, dip: number): void {
  // One foot forward, one back, both bent
  h.leftLeg.rotation.x = -0.34 - dip * 2.2; bend(h.leftLeg, 0.36 + dip * 4.4);
  h.rightLeg.rotation.x = 0.2 - dip * 2.2; bend(h.rightLeg, 0.42 + dip * 4.4);
  if (h.body) h.body.position.y = -0.03 - dip;
}

/** The whole body throws it. k runs 0 to 1 over the move. `flip` swaps which side it comes from. */
export function strike(h: Human, move: Move, k: number, t = 0, flip = false): void {
  if (move === 'kick') return kick(h, k, t, flip);
  if (move === 'slap') return slap(h, k, flip);
  guard(h, t);
  const hit = IMPACT[move], wind = ease(k / (hit * 0.55)), out = ease((k - hit * 0.55) / (hit * 0.45)), back = ease((k - hit - 0.1) / (0.9 - hit));
  const load = wind * (1 - out), go = out * (1 - back);
  // The jab comes from the front hand, everything heavier from the back one
  const lead = move === 'jab' ? !flip : flip;
  const a = lead ? h.leftArm : h.rightArm, s = lead ? 1 : -1, body = h.body, head = h.head;
  const put = (x: number, y: number, low: number, z: number, wx: number, wy: number, wl: number): void => {
    a.rotation.x = a.rotation.x + (wx - a.rotation.x) * load; a.rotation.y += (wy - a.rotation.y) * load;
    const l = lowOf(a), l0 = l ? l.rotation.x + (wl - l.rotation.x) * load : 0;
    a.rotation.x = mix(a.rotation.x, x, go); a.rotation.y = mix(a.rotation.y, y, go); a.rotation.z = mix(a.rotation.z, z, go);
    if (l) l.rotation.x = mix(l0, low, go);
  };
  let twist = 0, lean = 0, dip = 0.05, step = 0;
  if (move === 'jab') { put(-1.56, 0.1 * s, -0.06, 0, -0.8, 0.5 * s, -2.25); twist = -0.12 * s * load + 0.42 * s * go; lean = 0.1 * go; step = 0.16 * go; }
  else if (move === 'cross') { put(-1.58, 0.12 * s, -0.04, 0, -0.55, 0.3 * s, -2.3); twist = -0.3 * s * load + 0.95 * s * go; lean = 0.16 * go; step = 0.26 * go; dip += 0.03 * load; }
  else if (move === 'hook') { put(-1.5, 1.15 * s, -1.45, -0.25 * s, -0.7, -0.35 * s, -1.7); twist = -0.62 * s * load + 1.15 * s * go; lean = 0.08 * go; step = 0.2 * go; dip += 0.05 * load; }
  else if (move === 'upper') { put(-1.75, 0.25 * s, -1.75, 0, 0.35, 0.2 * s, -1.7); twist = -0.42 * s * load + 0.7 * s * go; lean = 0.16 * load - 0.12 * go; dip = 0.05 + 0.15 * load - 0.07 * go; step = 0.2 * go; }
  else { // both hands, flat, from the hips
    for (const [q, z] of [[h.leftArm, 1], [h.rightArm, -1]] as const) { q.rotation.x = mix(mix(q.rotation.x, -0.7, load), -1.45, go); q.rotation.y = 0.08 * z; bend(q, mix(mix(-2.05, -2.2, load), -0.12, go)); fist(q, 0.15); }
    lean = -0.08 * load + 0.26 * go; step = 0.28 * go;
  }
  stance(h, dip);
  // Drive off the back foot
  const rear = lead ? h.rightLeg : h.leftLeg;
  if (move !== 'jab') { rear.rotation.x += 0.35 * go; bend(rear, 0.25 + 0.2 * (1 - go)); }
  if (body) { body.rotation.y = (move === 'shove' ? 0 : 0.28) * (1 - go) + twist * (lead ? -1 : 1) * -1; body.rotation.x = 0.05 + lean; body.position.z = step - 0.06 * load; }
  if (head) { head.rotation.y = -(body?.rotation.y ?? 0) * 0.85; head.rotation.x = 0.1 - lean * 0.5; }
}

/** Knee up to the chest, then the heel goes out in a straight line and comes back the way it went. */
function kick(h: Human, k: number, t: number, flip: boolean): void {
  guard(h, t);
  const hit = IMPACT.kick, up = ease(k / (hit * 0.62)), out = ease((k - hit * 0.6) / (hit * 0.4)), back = ease((k - hit - 0.08) / 0.34), down = ease((k - hit - 0.24) / 0.3);
  const go = out * (1 - back), held = up * (1 - down), leg = flip ? h.leftLeg : h.rightLeg, stand = flip ? h.rightLeg : h.leftLeg, s = flip ? -1 : 1;
  leg.rotation.x = mix(leg.rotation.x, -1.75 + 0.28 * go, held); bend(leg, mix(lowOf(leg)?.rotation.x ?? 0.4, 2.05 - 1.98 * go, held));
  stand.rotation.x = mix(stand.rotation.x, 0.22 + 0.2 * go, held); bend(stand, mix(0.4, 0.34 - 0.2 * go, held)); stand.rotation.z = 0.06 * s * held;
  if (h.body) { h.body.rotation.x = 0.06 * held - 0.46 * go; h.body.rotation.y = mix(0.28, -0.35 * s, held); h.body.position.y = -0.05 - 0.05 * held; h.body.position.z = 0.12 * up * (1 - down) + 0.2 * go; }
  if (h.head) { h.head.rotation.x = 0.1 + 0.4 * go; h.head.rotation.y = 0.3 * s * held; }
  // arms swing out to keep the balance
  const a = flip ? h.rightArm : h.leftArm, b = flip ? h.leftArm : h.rightArm;
  a.rotation.x += 0.35 * go; bend(a, mix(-2.05, -1.35, go)); b.rotation.x = mix(b.rotation.x, 0.75, go); b.rotation.y *= 1 - go; b.rotation.z = -0.35 * s * go * -1; bend(b, mix(-2.1, -0.7, go));
}
/** Open hand, all wrist and indignation. No guard: this is not that kind of fight. */
function slap(h: Human, k: number, flip: boolean): void {
  const hit = IMPACT.slap, wind = ease(k / (hit * 0.7)), out = ease((k - hit * 0.62) / (hit * 0.55)), back = ease((k - hit - 0.18) / 0.3), a = flip ? h.leftArm : h.rightArm, s = flip ? 1 : -1;
  unwind(h);
  const load = wind * (1 - out), go = out * (1 - back);
  a.rotation.x = -1.15 * load - 1.5 * go; a.rotation.y = (-0.95 * load + 0.85 * go) * s * -1 * -1; a.rotation.z = (1.05 * load + 0.15 * go) * -s; bend(a, -0.95 * load - 0.35 * go);
  fist(a, 0);
  if (h.body) { h.body.rotation.y = (-0.5 * load + 0.6 * go) * -s * -1; h.body.rotation.x = 0.07 * go; h.body.position.z = 0.1 * go; }
  if (h.head) { h.head.rotation.y = -(h.body?.rotation.y ?? 0) * 0.9; h.head.rotation.x = 0.06; }
  h.leftLeg.rotation.x = -0.12 * go; h.rightLeg.rotation.x = 0.16 * go;
}

/** What being hit does: the head goes first, then everything it is attached to. k 0 to 1, side -1 or 1. */
export function reel(h: Human, move: Move, k: number, side: number): void {
  const snap = Math.sin(clamp(k * 2.6) * Math.PI) * (1 - k * 0.4), sway = Math.sin(clamp(k) * Math.PI);
  if (move === 'kick') { // folded in the middle
    if (h.body) { h.body.rotation.x += 0.62 * sway; h.body.position.z -= 0.2 * sway; h.body.position.y -= 0.07 * sway; }
    if (h.head) h.head.rotation.x += 0.35 * snap - 0.2 * sway;
    for (const [a, q] of [[h.leftArm, 1], [h.rightArm, -1]] as const) { a.rotation.x = mix(a.rotation.x, -0.55, sway); a.rotation.y = 0.75 * q * sway; bend(a, mix(lowOf(a)?.rotation.x ?? 0, -1.75, sway)); }
    for (const l of [h.leftLeg, h.rightLeg]) { l.rotation.x -= 0.4 * sway; bend(l, (lowOf(l)?.rotation.x ?? 0) + 0.7 * sway); }
    return;
  }
  const big = move === 'slap' ? 0.7 : move === 'jab' ? 0.55 : move === 'cross' ? 0.8 : 1;
  if (h.head) { h.head.rotation.x += (move === 'upper' ? -0.85 : -0.42) * snap * big; h.head.rotation.y += (move === 'hook' || move === 'slap' ? 0.95 : 0.3) * side * snap * big; h.head.rotation.z += 0.22 * side * snap * big; }
  if (h.body) { h.body.rotation.x += -0.24 * sway * big; h.body.rotation.y += 0.35 * side * sway * big; h.body.position.z -= 0.12 * sway * big; }
  for (const a of [h.leftArm, h.rightArm]) { a.rotation.x += 0.5 * sway * big; bend(a, mix(lowOf(a)?.rotation.x ?? 0, -0.7, sway * big * 0.8)); fist(a, 1 - sway * 0.8); }
  h.rightLeg.rotation.x += 0.3 * sway * big;
}

// ---------------------------------------------------------------- Falling

/** Every way of going down, worked out with real weights and joints in Unreal and played back here. */
export type Fall = keyof typeof FALLS;
const FPS = 24, ROW = 33;
interface Clip { n: number; at: (f: number, k: number) => number }
const clips = new Map<Fall, Clip>();
function clip(kind: Fall): Clip {
  let c = clips.get(kind);
  if (!c) { const raw = atob(FALLS[kind]), b = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i); const v = new DataView(b.buffer); clips.set(kind, (c = { n: b.length / 2 / ROW, at: (f, k) => v.getInt16((f * ROW + k) * 2, true) })); }
  return c;
}
export const fallSec = (kind: Fall): number => (clip(kind).n - 1) / FPS;
/** Which way somebody goes down, from what did it. Kept on the figure until they are up again. */
export function fell(h: Human, kind: Fall, flip = Math.random() < 0.5): void { h.group.userData.fell = { kind, flip }; }
export const FALL_OF: Record<Move, Fall[]> = { jab: ['knees', 'back'], cross: ['back', 'knees', 'back'], hook: ['spin'], upper: ['lift'], shove: ['back'], kick: ['gut'], slap: ['spin'] };
const QA = new THREE.Quaternion(), QB = new THREE.Quaternion(), QC = new THREE.Quaternion(), PV = new THREE.Vector3();
const SWAP = [0, 1, 4, 5, 2, 3, 8, 9, 6, 7];
function bones(h: Human): (Body | undefined)[] { return [h.body, h.head, h.leftArm, lowOf(h.leftArm), h.rightArm, lowOf(h.rightArm), h.leftLeg, lowOf(h.leftLeg), h.rightLeg, lowOf(h.rightLeg)]; }
function quat(c: Clip, f: number, b: number, flip: boolean, out: THREE.Quaternion): THREE.Quaternion {
  const o = 3 + (flip ? SWAP[b] : b) * 3, x = c.at(f, o) / 32767, y = c.at(f, o + 1) / 32767, z = c.at(f, o + 2) / 32767;
  return out.set(x, flip ? -y : y, flip ? -z : z, Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z)));
}
/** Puts the figure `t` seconds into a fall, mixed in by `w`. */
function lay(h: Human, kind: Fall, flip: boolean, t: number, w: number): void {
  const c = clip(kind), at = Math.max(0, Math.min(c.n - 1, t * FPS)), f = Math.floor(at), g = Math.min(c.n - 1, f + 1), u = at - f;
  bones(h).forEach((b, i) => { if (!b) return; QC.copy(b.quaternion); quat(c, f, i, flip, QA).slerp(quat(c, g, i, flip, QB), u); b.quaternion.copy(QC.slerp(QA, w)); });
  if (h.body) {
    PV.set((mix(c.at(f, 0), c.at(g, 0), u) / 1000) * (flip ? -1 : 1), mix(c.at(f, 1), c.at(g, 1), u) / 1000 + 0.045 * ease(t * 2), mix(c.at(f, 2), c.at(g, 2), u) / 1000);
    h.body.position.lerp(PV, w);
  }
}
/** Going down, `t` seconds since the blow. Starts from however they were standing. */
export function fall(h: Human, t: number, seed = 0): void {
  const q = (h.group.userData.fell ??= { kind: (['back', 'knees', 'spin'] as const)[Math.abs(Math.floor(seed)) % 3], flip: Math.floor(seed) % 2 === 0 }) as { kind: Fall; flip: boolean };
  lay(h, q.kind, q.flip, t, ease(t / 0.12));
  fist(h.leftArm, 0.35); fist(h.rightArm, 0.25);
}
/** Picks a way down that fits the blow and the room: `yaw` is the way they were knocked, `facing` the way they were looking. */
export function choose(h: Human, move: Move | 'shot' | 'car', yaw: number, facing: number, x: number, z: number, clear: (x: number, z: number) => boolean): void {
  const pushed = Math.cos(yaw - facing), list: Fall[] = move === 'car' ? ['car'] : move === 'shot' ? (pushed > 0.3 ? ['front', 'knees'] : ['shot', 'knees', 'back']) : pushed > 0.3 ? ['front', 'knees'] : FALL_OF[move], first = Math.random() < 0.5;
  const off = Math.floor(Math.random() * list.length), all: Fall[] = [...list.map((_, i) => list[(i + off) % list.length]), 'knees', 'back', 'front'];
  for (const kind of all) for (const flip of [first, !first]) {
    fell(h, kind, flip);
    const l = landed(h), wx = x + Math.cos(facing) * l.x + Math.sin(facing) * l.z, wz = z - Math.sin(facing) * l.x + Math.cos(facing) * l.z;
    if (clear(wx, wz) && clear((x + wx) / 2, (z + wz) / 2)) return;
  }
  fell(h, 'knees', first);
}
/** Where somebody's hips are now, in the world, so whoever moves them can start them getting up from there. */
export function restAt(h: Human, x: number, z: number, yaw: number): { x: number; z: number } { const l = landed(h); return { x: x + Math.cos(yaw) * l.x + Math.sin(yaw) * l.z, z: z - Math.sin(yaw) * l.x + Math.cos(yaw) * l.z }; }

/** How far from where they were standing they ended up, on the ground, before turning with the figure. */
export function landed(h: Human): { x: number; z: number } {
  const q = h.group.userData.fell as { kind: Fall; flip: boolean } | undefined;
  if (!q) return { x: 0, z: 0 };
  const c = clip(q.kind), f = c.n - 1, r = quat(c, f, 0, q.flip, QA), v = PV.set(0, 0.95, 0).applyQuaternion(r);
  return { x: (c.at(f, 0) / 1000) * (q.flip ? -1 : 1) + v.x, z: c.at(f, 2) / 1000 + v.z };
}
/**
 * Up off the ground from whatever position they came to rest in: an elbow, a knee, a hand on it, and standing.
 * k 0 to 1. `moved` is set once whoever owns the figure has moved it to where the hips are.
 */
export function getUp(h: Human, k: number): void {
  const q = h.group.userData.fell as { kind: Fall; flip: boolean } | undefined;
  if (!q) { upFrom(h, k, null); return; }
  if (k < 0.5) { const at = landed(h); lay(h, q.kind, q.flip, 99, 1); const r = restPose(h); r.p.x -= at.x; r.p.z -= at.z; upFrom(h, k, r); } else upFrom(h, k, null);
  if (k >= 1) delete h.group.userData.fell;
}
/** The shape somebody is lying in, to get up from. */
export interface Lying { p: THREE.Vector3; q: THREE.Quaternion[] }
export function restPose(h: Human): Lying { return { p: h.body?.position.clone() ?? new THREE.Vector3(), q: bones(h).map((b) => b?.quaternion.clone() ?? new THREE.Quaternion()) }; }
/** Up off the ground from whatever shape they are in, with the figure standing where their hips are. */
export function upFrom(h: Human, k: number, from: Lying | null): void {
  unwind(h);
  const kneel = ease(k / 0.5), stand = ease((k - 0.42) / 0.58), a = 1 - stand;
  // One knee down, one foot flat, a hand pushing on it
  h.leftLeg.rotation.x = -1.5 * a; bend(h.leftLeg, 1.65 * a); h.rightLeg.rotation.x = -0.12 * a; bend(h.rightLeg, 1.75 * a);
  arm(h.leftArm, -0.95 * a, 0.1 * a, -0.65 * a, 0); arm(h.rightArm, -0.35 * a, 0, -0.35 * a, 0.25 * a);
  if (h.head) h.head.rotation.x = 0.35 * a - 0.2 * Math.sin(clamp(k) * Math.PI);
  if (h.body) { h.body.rotation.x = 0.5 * a; h.body.position.set(0, -0.44 * a, -0.4 * a); }
  if (from && kneel < 1) {
    bones(h).forEach((b, i) => { if (b) { QC.copy(b.quaternion); b.quaternion.copy(from.q[i]).slerp(QC, i ? ease(k / 0.38) : kneel); } });
    if (h.body) { PV.copy(h.body.position); h.body.position.copy(from.p).lerp(PV, kneel); }
  }
  if (k >= 1) unwind(h);
}

/** One good leg: a short step on the bad one, a dip, and a hand on it. `bad` is 1 for the left. */
export function limp(h: Human, phase: number, bad: number, k = 1): void {
  const l = bad > 0 ? h.leftLeg : h.rightLeg, a = bad > 0 ? h.leftArm : h.rightArm, on = Math.max(0, Math.sin(phase) * bad);
  l.rotation.x *= 1 - 0.55 * k; bend(l, (lowOf(l)?.rotation.x ?? 0) * (1 - 0.6 * k) + 0.12 * k);
  if (h.body) { h.body.position.y -= (0.02 + 0.07 * on) * k; h.body.rotation.z += (0.05 + 0.1 * on) * bad * k; h.body.rotation.x += 0.12 * k; }
  arm(a, mix(a.rotation.x, -0.42, k), a.rotation.y, mix(lowOf(a)?.rotation.x ?? 0, -0.35, k), 0);
}
/** Getting up again: k 0 to 1. Returns the tilt. */
export function rise(h: Human, k: number): number {
  unwind(h);
  const q = ease(k), kneel = Math.sin(clamp(k) * Math.PI);
  h.leftLeg.rotation.x = -1.35 * kneel; bend(h.leftLeg, 1.6 * kneel); h.rightLeg.rotation.x = 0.2 * kneel; bend(h.rightLeg, 1.75 * kneel);
  arm(h.leftArm, -0.7 * kneel, 0, -0.3, -0.15); arm(h.rightArm, -0.35 * kneel, 0, -0.5, 0.2);
  if (h.body) { h.body.position.y = -0.4 * kneel; h.body.rotation.x = 0.4 * kneel; }
  return -(Math.PI / 2) * (1 - q);
}

// ---------------------------------------------------------------- Blood

const splat = (seed: number): THREE.CanvasTexture => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!; let q = seed * 7919 + 17;
  const r = (): number => ((q = (q * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#fff';
  const blob = (x: number, y: number, s: number): void => { g.beginPath(); for (let i = 0; i <= 14; i++) { const a = (i / 14) * 6.283, d = s * (0.72 + r() * 0.5); g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); } g.fill(); };
  blob(64, 64, 17 + r() * 9);
  for (let i = 0; i < 20; i++) { const a = r() * 6.283, d = 20 + r() * 38, s = 5.5 * (1 - d / 70) + r() * 2; blob(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, Math.max(0.8, s)); if (r() < 0.35) { g.lineWidth = Math.max(0.8, s * 0.7); g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(64 + Math.cos(a) * 15, 64 + Math.sin(a) * 15); g.lineTo(64 + Math.cos(a) * d, 64 + Math.sin(a) * d); g.stroke(); } }
  return new THREE.CanvasTexture(c);
};

interface Drop { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; floor: number }
interface Mark { m: THREE.Mesh; t: number; grow: number }
/** Drops in the air, spots on the ground and marks on faces. All of it dries, and all of it can be turned off. */
export class Blood {
  static on = true;
  private drops: Drop[] = [];
  private inst: THREE.InstancedMesh;
  private marks: Mark[] = [];
  private at = 0;
  private faces: { m: THREE.Object3D; t: number }[] = [];
  private static tex: THREE.CanvasTexture[] | null = null;
  readonly root = new THREE.Group();
  private o = new THREE.Object3D();

  constructor(private ground: (x: number, z: number, y: number) => number) {
    const tex = (Blood.tex ??= [1, 2, 3, 4].map(splat));
    this.inst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.014, 5, 4), new THREE.MeshStandardMaterial({ color: '#7a0b0b', roughness: 0.25 }), 70);
    this.inst.frustumCulled = false; this.inst.count = 0;
    this.root.add(this.inst);
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    for (let i = 0; i < 46; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#350303', alphaMap: tex[i % 4], transparent: true, roughness: 0.22, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
      m.visible = false; m.receiveShadow = true; m.renderOrder = 2;
      this.root.add(m); this.marks.push({ m, t: 0, grow: 0 });
    }
  }
  /** Everything that must stay out of depth-only passes. */
  get soft(): THREE.Object3D[] { return [this.root]; }

  /** A blow to the face at this height, travelling this way. */
  spray(x: number, y: number, z: number, yaw: number, force: number): void {
    if (!Blood.on) return;
    const n = Math.round(5 + force * 11), floor = this.ground(x, z, y);
    for (let i = 0; i < n && this.drops.length < 70; i++) {
      const a = yaw + (Math.random() - 0.5) * 1.1, v = (0.7 + Math.random() * 2.2) * (0.6 + force);
      this.drops.push({ x, y: y + (Math.random() - 0.5) * 0.08, z, vx: Math.sin(a) * v, vy: 0.4 + Math.random() * 1.7, vz: Math.cos(a) * v, t: 0, floor });
    }
  }
  /** A pool that takes its time: it is still spreading when you have stopped looking at it. */
  pool(x: number, z: number, y: number, size: number): void {
    if (!Blood.on) return;
    this.spot(x, z, y, 0.12);
    const q = this.marks[(this.at - 1) % this.marks.length];
    q.t = 240; q.grow = 0.5 + size * 0.75; q.m.scale.set(0.12, 1, 0.12 * (0.8 + Math.random() * 0.4));
  }
  spot(x: number, z: number, y: number, size: number): void {
    if (!Blood.on) return;
    const q = this.marks[this.at++ % this.marks.length];
    q.t = 90; q.grow = 0; q.m.visible = true;
    q.m.position.set(x, y + 0.012 + (this.at % 7) * 0.0012, z);
    q.m.rotation.y = Math.random() * 6.283;
    q.m.scale.set(size, 1, size * (0.7 + Math.random() * 0.5));
  }
  /** Nose, lip, brow: up to three marks on somebody's face, more with every bad hit. */
  face(h: Human, n: number): void {
    if (!Blood.on || !h.head) return;
    let g = h.head.userData.hurt as THREE.Group | undefined;
    if (!g) {
      g = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color: '#6b0a0a', roughness: 0.3, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, alphaMap: (Blood.tex ??= [1, 2, 3, 4].map(splat))[1] });
      const f = (h.head.userData.face as { nose: number[]; r: number } | undefined) ?? { nose: [0, 0.09, 0.115], r: 0.1 };
      const [nx, ny, nz] = f.nose;
      for (const [x, y, w, t, tilt] of [[0.004, -0.03, 0.036, 0.062, 0], [-0.03, 0.062, 0.05, 0.05, 0.2], [0.022, -0.052, 0.05, 0.04, -0.2]] as const) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, t), mat);
        m.position.set(nx + x, ny + y, nz + 0.004 - Math.abs(x) * 0.55 - (y > 0 ? 0.012 : 0.006)); m.rotation.set(y < 0 ? 0.12 : -0.2, x * 14, tilt);
        g.add(m);
      }
      h.head.add(g);
      h.head.userData.hurt = g;
    }
    const lvl = Math.max(Number(g.userData.n ?? 0), Math.min(3, n));
    g.userData.n = lvl;
    g.children.forEach((c, i) => { c.visible = i < lvl; });
    const f = this.faces.find((q) => q.m === g);
    if (f) f.t = 120; else this.faces.push({ m: g, t: 120 });
  }
  private static palm: THREE.CanvasTexture | null = null;
  /** A red handprint across one cheek: side is 1 for their left. It fades over a couple of minutes. */
  hand(h: Human, side: number): void {
    if (!h.head) return;
    const key = side > 0 ? 'handL' : 'handR';
    let m = h.head.userData[key] as THREE.Mesh | undefined;
    if (!m) {
      if (!Blood.palm) {
        const c = document.createElement('canvas'); c.width = c.height = 128;
        const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128); g.strokeStyle = g.fillStyle = '#fff'; g.lineCap = 'round'; g.filter = 'blur(2.5px)';
        g.beginPath(); g.ellipse(58, 86, 25, 23, 0, 0, 7); g.fill();
        for (const [x0, y0, x1, y1, w] of [[40, 70, 30, 30, 13], [53, 64, 49, 16, 14], [67, 65, 69, 18, 13.5], [80, 72, 89, 34, 11.5], [80, 96, 112, 74, 14]]) { g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
        Blood.palm = new THREE.CanvasTexture(c);
      }
      // Laid over the real shape of the face, point by point
      const skin: THREE.Mesh[] = []; h.head.updateWorldMatrix(true, true); h.head.traverse((o) => { if (o instanceof THREE.Mesh && !o.userData.mark && o.visible) skin.push(o); });
      const f = { r: 0.1, ...((h.head.userData.face as { nose: number[]; r?: number } | undefined) ?? { nose: [0, 0.09, 0.115] }) }, N = 9, pos: number[] = [], uv: number[] = [], ix: number[] = [], ray = new THREE.Raycaster(), inv = h.head.matrixWorld.clone().invert(), v = new THREE.Vector3(), mid = new THREE.Vector3(0, f.nose[1] - 0.078, f.nose[2] - f.r);
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const a = side * (0.86 - (i / N - 0.5) * 0.9), y = mid.y + (0.5 - j / N) * 0.112, d = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), from = new THREE.Vector3(mid.x, y, mid.z).addScaledVector(d, 0.3);
        ray.set(from.clone().applyMatrix4(h.head.matrixWorld), d.clone().negate().transformDirection(h.head.matrixWorld)); ray.far = 0.4;
        const hit = ray.intersectObjects(skin, false)[0];
        if (hit) v.copy(hit.point).applyMatrix4(inv).addScaledVector(d, 0.0022); else v.set(mid.x, y, mid.z).addScaledVector(d, f.r * 0.82);
        pos.push(v.x, v.y, v.z); uv.push(side > 0 ? 1 - i / N : i / N, 1 - j / N);
        if (i < N && j < N) { const k = j * (N + 1) + i; ix.push(k, k + 1, k + N + 1, k + 1, k + N + 2, k + N + 1); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
      m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#a8232a', alphaMap: Blood.palm, transparent: true, opacity: 0.55, roughness: 0.6, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
      m.userData.mark = true; h.head.add(m); h.head.userData[key] = m;
    }
    m.visible = true;
    const had = this.hands.find((q) => q.m === m); if (had) had.t = 150; else this.hands.push({ m, t: 150 });
  }
  private hands: { m: THREE.Mesh; t: number }[] = [];
  get marked(): boolean { return this.hands.length > 0; }
  static clean(h: Human): void { const g = h.head?.userData.hurt as THREE.Group | undefined; if (g) { g.userData.n = 0; g.children.forEach((c) => { c.visible = false; }); } }

  update(dt: number): void {
    this.root.visible = Blood.on;
    for (let i = this.hands.length - 1; i >= 0; i--) { const q = this.hands[i]; q.t -= dt; (q.m.material as THREE.MeshStandardMaterial).opacity = 0.55 * Math.min(1, Math.max(0, q.t / 70)); if (q.t <= 0) { q.m.visible = false; this.hands.splice(i, 1); } }
    let n = 0;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.t += dt; d.vy -= 9.8 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (d.y <= d.floor || d.t > 2) { if (d.t < 2 && Math.random() < 0.4) this.spot(d.x, d.z, d.floor, 0.05 + Math.random() * 0.14); this.drops.splice(i, 1); continue; }
      this.o.position.set(d.x, d.y, d.z); this.o.scale.set(1, 1 + Math.min(1.6, Math.abs(d.vy) * 0.4), 1); this.o.updateMatrix();
      this.inst.setMatrixAt(n++, this.o.matrix);
    }
    this.inst.count = n; this.inst.instanceMatrix.needsUpdate = true;
    for (const q of this.marks) if (q.t > 0) { q.t -= dt; if (q.grow) { const s = q.m.scale, k = 1 + Math.max(0, q.grow - s.x) * dt * 0.16 / Math.max(0.05, s.x); s.x *= k; s.z *= k; } const m = q.m.material as THREE.MeshStandardMaterial; m.opacity = Math.min(1, q.t / 12); m.roughness = 0.22 + Math.max(0, Math.min(0.6, (90 - q.t) * 0.02)); if (q.t <= 0) q.m.visible = false; }
    for (let i = this.faces.length - 1; i >= 0; i--) if ((this.faces[i].t -= dt) <= 0) { this.faces[i].m.children.forEach((c) => { c.visible = false; }); this.faces[i].m.userData.n = 0; this.faces.splice(i, 1); }
  }
}
