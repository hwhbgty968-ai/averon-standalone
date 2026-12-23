import * as THREE from 'three';
import { fist, type Human } from './humans';

/**
 * How people fight. Every punch starts in the back foot: weight drops, the hips turn, the shoulder follows and the fist
 * arrives last, then all of it comes back to guard. The blow lands at IMPACT, not when the button goes down, so it can be
 * seen coming, blocked, or missed.
 */
export type Move = 'jab' | 'cross' | 'hook' | 'upper' | 'shove';
export const MOVE_SEC: Record<Move, number> = { jab: 0.34, cross: 0.46, hook: 0.56, upper: 0.6, shove: 0.5 };
/** Where in the move the fist arrives. */
export const IMPACT: Record<Move, number> = { jab: 0.38, cross: 0.46, hook: 0.5, upper: 0.52, shove: 0.45 };
export const FORCE: Record<Move, { dmg: number; push: number; reach: number }> = {
  jab: { dmg: 6, push: 1.2, reach: 2.1 }, cross: { dmg: 10, push: 2.6, reach: 2.2 }, hook: { dmg: 14, push: 3.4, reach: 1.95 }, upper: { dmg: 19, push: 4.6, reach: 1.8 }, shove: { dmg: 2, push: 7, reach: 1.9 },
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
  h.leftLeg.rotation.z = h.rightLeg.rotation.z = 0;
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

/** What being hit does: the head goes first, then everything it is attached to. k 0 to 1, side -1 or 1. */
export function reel(h: Human, move: Move, k: number, side: number): void {
  const snap = Math.sin(clamp(k * 2.6) * Math.PI) * (1 - k * 0.4), sway = Math.sin(clamp(k) * Math.PI);
  const big = move === 'jab' ? 0.55 : move === 'cross' ? 0.8 : 1;
  if (h.head) { h.head.rotation.x += (move === 'upper' ? -0.85 : -0.42) * snap * big; h.head.rotation.y += (move === 'hook' ? 0.95 : 0.3) * side * snap * big; h.head.rotation.z += 0.22 * side * snap * big; }
  if (h.body) { h.body.rotation.x += -0.24 * sway * big; h.body.rotation.y += 0.35 * side * sway * big; h.body.position.z -= 0.12 * sway * big; }
  for (const a of [h.leftArm, h.rightArm]) { a.rotation.x += 0.5 * sway * big; bend(a, mix(lowOf(a)?.rotation.x ?? 0, -0.7, sway * big * 0.8)); fist(a, 1 - sway * 0.8); }
  h.rightLeg.rotation.x += 0.3 * sway * big;
}

/** Going down: knees first, then the hips, then flat. `t` seconds since the blow. Returns how far the figure has tipped, in radians. */
export function fall(h: Human, t: number, seed = 0): number {
  unwind(h);
  const knees = ease(t / 0.32), over = ease((t - 0.14) / 0.42), settle = t > 0.56 ? Math.exp(-(t - 0.56) * 7) * Math.sin((t - 0.56) * 24) * 0.05 : 0, s = seed % 2 ? 1 : -1;
  for (const [l, q] of [[h.leftLeg, 1], [h.rightLeg, 0.45]] as const) { l.rotation.x = -0.75 * knees * (1 - over * 0.55) * q; bend(l, 1.5 * knees * (1 - over * 0.45) * q); l.rotation.z = 0.12 * over * (l === h.leftLeg ? -1 : 1); }
  arm(h.leftArm, mix(-0.6, -0.35, over), 0, mix(-1.2, -0.5, over), -0.75 * over); arm(h.rightArm, mix(-0.9, 0.1, over), 0, mix(-1.4, -0.95, over), 0.95 * over);
  fist(h.leftArm, 0.4); fist(h.rightArm, 0.3);
  if (h.head) { h.head.rotation.y = 0.7 * s * over; h.head.rotation.x = 0.35 * knees * (1 - over); }
  if (h.body) { h.body.position.y = -0.36 * knees * (1 - over); h.body.rotation.y = 0.15 * s * over; }
  return -(Math.PI / 2) * over + settle;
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
interface Mark { m: THREE.Mesh; t: number }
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
      this.root.add(m); this.marks.push({ m, t: 0 });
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
  spot(x: number, z: number, y: number, size: number): void {
    if (!Blood.on) return;
    const q = this.marks[this.at++ % this.marks.length];
    q.t = 90; q.m.visible = true;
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
  static clean(h: Human): void { const g = h.head?.userData.hurt as THREE.Group | undefined; if (g) { g.userData.n = 0; g.children.forEach((c) => { c.visible = false; }); } }

  update(dt: number): void {
    this.root.visible = Blood.on;
    let n = 0;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.t += dt; d.vy -= 9.8 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (d.y <= d.floor || d.t > 2) { if (d.t < 2 && Math.random() < 0.4) this.spot(d.x, d.z, d.floor, 0.05 + Math.random() * 0.14); this.drops.splice(i, 1); continue; }
      this.o.position.set(d.x, d.y, d.z); this.o.scale.set(1, 1 + Math.min(1.6, Math.abs(d.vy) * 0.4), 1); this.o.updateMatrix();
      this.inst.setMatrixAt(n++, this.o.matrix);
    }
    this.inst.count = n; this.inst.instanceMatrix.needsUpdate = true;
    for (const q of this.marks) if (q.t > 0) { q.t -= dt; const m = q.m.material as THREE.MeshStandardMaterial; m.opacity = Math.min(1, q.t / 12); m.roughness = 0.22 + Math.min(0.6, (90 - q.t) * 0.02); if (q.t <= 0) q.m.visible = false; }
    for (let i = this.faces.length - 1; i >= 0; i--) if ((this.faces[i].t -= dt) <= 0) { this.faces[i].m.children.forEach((c) => { c.visible = false; }); this.faces[i].m.userData.n = 0; this.faces.splice(i, 1); }
  }
}
