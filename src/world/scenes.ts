import * as THREE from 'three';
import { playSfx } from '../systems/audio';
import { rise } from './fight';
import { buildHuman, personReady, type Human, type Uniform } from './humans';

type Pt = { x: number; z: number };
export interface ScenesHost {
  scene: THREE.Scene;
  me: () => Human;
  pos: THREE.Vector3;
  turn: (yaw: number, now?: boolean) => void;
  gait: (h: Human, swing: number) => void;
  ground: (x: number, z: number) => number;
  blocked: (x: number, z: number, r: number) => boolean;
  watch: (at: THREE.Vector3 | null, look?: THREE.Vector3) => void;
  say: (who: string, text: string) => void;
  police: () => { group: THREE.Group; lights: THREE.MeshBasicMaterial[] };
}
const low = (m: THREE.Object3D, r: number): void => { const l = m.userData.lower as THREE.Object3D | undefined; if (l) l.rotation.x = r; };
const COP: Uniform = { jacket: '#1b2a4a', pants: '#151c2c', hat: '#111827', stripe: '#c8d2e0' };
const OFFICERS = [3, 9];
const RIGHTS = [
  ['You are under arrest. Hands behind your back.', 'You do not have to say anything. Nobody ever takes us up on that.'],
  ['Stay still. It is much less undignified if you stay still.', 'Anything you say will be written down by somebody with bad handwriting.'],
  ['That is enough. Hands. Both of them.', 'Mind your head on the car. Everybody forgets about the car.'],
];

/** The bits in between: lying where you landed, being walked to a door, being walked to a police car. */
export class Scenes {
  private bed: { at: THREE.Vector3; yaw: number; up: number; done: (() => void) | null } | null = null;
  private walk: { path: Pt[]; by: Human; at: THREE.Vector3; speed: number; gap: number; cuffed: boolean; t: number; done: () => void } | null = null;
  private cops: Human[] = [];
  private car: ReturnType<ScenesHost['police']> | null = null;
  private lit = 0;
  private time = 0;
  private turnNo = 0;
  constructor(private host: ScenesHost) {}

  get busy(): boolean { return !!this.bed || !!this.walk; }
  get lying(): boolean { return !!this.bed; }

  /** On your back at `at`, feet there and head the other way from `yaw`. */
  lie(at: THREE.Vector3, yaw: number): void { this.bed = { at: at.clone(), yaw, up: -1, done: null }; this.host.turn(yaw, true); }
  getUp(done: () => void): void { if (this.bed) { this.bed.up = 0; this.bed.done = done; } else done(); }

  /** Somebody walks you along a path. They go first, unless you are in handcuffs. `at` is where they are in the city, and it moves. */
  lead(by: Human, at: THREE.Vector3, path: Pt[], o: { cuffed?: boolean; speed?: number }, done: () => void): void {
    this.walk = { path: path.slice(), by, at, speed: o.speed ?? 2.3, gap: o.cuffed ? -0.75 : 1.15, cuffed: !!o.cuffed, t: 0, done };
  }
  skip(): void { const w = this.walk; if (w && w.t > 0.8) { const e = w.path[w.path.length - 1]; if (!w.cuffed) this.host.pos.set(e.x, this.host.pos.y, e.z); this.end(); } }
  private end(): void { const w = this.walk; this.walk = null; w?.done(); }
  /** Whatever was going on, it is not now. */
  stop(): void { this.bed = null; this.walk = null; this.host.watch(null); this.clear(); }
  private clear(): void { for (const c of this.cops) c.group.visible = false; if (this.car) this.car.group.visible = false; }

  /** The two officers and their car, made once. */
  private muster(): void {
    const h = this.host;
    if (!this.cops.length) for (const i of OFFICERS) { const c = buildHuman(i, false, COP); c.group.rotation.order = 'YXZ'; c.group.visible = false; this.cops.push(c); h.scene.add(c.group); }
    if (!this.car) { this.car = h.police(); this.car.group.visible = false; h.scene.add(this.car.group); }
  }
  private below = 0;
  private forced: THREE.Object3D[] = [];
  private settle(): void { this.below = 0; for (const o of this.forced) o.frustumCulled = true; this.forced = []; this.clear(); }
  /** Behind the title screen: make them, and draw them for a moment under the city, so a first arrest does not hold up the game. */
  prewarm(): void {
    this.muster();
    for (const g of [...this.cops.map((c) => c.group), this.car!.group]) {
      g.position.set(0, -14, -90); g.visible = true;
      g.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; this.forced.push(o); } }); // drawn whichever way the camera is facing
    }
    this.below = 4;
    for (const lod of [1, 0]) for (const i of OFFICERS) personReady(i, COP, lod);
  }

  /** Cuffed, told your rights, and walked to the car. */
  arrest(done: () => void): void {
    const p = this.host.pos, h = this.host;
    this.muster(); this.settle();
    // Somewhere near with room for a car, and a clear walk to it
    let best: { x: number; z: number; a: number; s: number } | null = null;
    for (let i = 0; i < 16; i++) for (const r of [5.5, 8]) {
      const a = (i / 16) * Math.PI * 2, x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r;
      let ok = Math.abs(h.ground(x, z) - h.ground(p.x, p.z)) < 0.6;
      for (const [u, v] of [[0, 0], [1.9, 0], [-1.9, 0], [0, 0.9], [0, -0.9]]) if (ok && h.blocked(x + Math.cos(a) * u + Math.sin(a) * v, z - Math.sin(a) * u + Math.cos(a) * v, 0.5)) ok = false;
      for (let q = 1; ok && q < r - 1.6; q += 0.7) if (h.blocked(p.x + Math.sin(a) * q, p.z + Math.cos(a) * q, 0.3)) ok = false;
      const s = h.ground(x, z) * 6 + r * 0.05;
      if (ok && (!best || s < best.s)) best = { x, z, a, s };
    }
    if (!best) { done(); return; }
    const g = this.car!.group, to = { x: best.x - Math.sin(best.a) * 1.55, z: best.z - Math.cos(best.a) * 1.55 };
    g.position.set(best.x, h.ground(best.x, best.z), best.z); g.rotation.set(0, best.a + Math.PI / 2, 0); g.visible = true; this.lit = 60;
    const b = this.cops[1].group; // the other one holds the door
    const sx = Math.cos(best.a), sz = -Math.sin(best.a);
    b.position.set(to.x + sx * 1.15, h.ground(to.x + sx * 1.15, to.z + sz * 1.15), to.z + sz * 1.15); b.rotation.y = best.a + Math.PI; b.visible = true;
    const c = this.cops[0].group; c.visible = true;
    c.position.set(p.x - Math.sin(best.a) * 0.75, p.y, p.z - Math.cos(best.a) * 0.75); c.rotation.y = best.a;
    h.turn(best.a, true);
    // From the side the camera has most room on
    const mid = new THREE.Vector3((p.x + best.x) / 2, 1.1, (p.z + best.z) / 2);
    // the pavement side, or a passing taxi gets most of the shot
    const bad = (q: number): number => [3.5, 5.6].reduce((n, r) => { const x = mid.x + sx * r * q, z = mid.z + sz * r * q; return n + (h.blocked(x, z, 0.4) ? 5 : 0) + (h.ground(x, z) < 0.15 ? 2 : 0); }, 0);
    const side = bad(-1) < bad(1) ? -1 : 1;
    h.watch(new THREE.Vector3(mid.x + sx * 5.6 * side - Math.sin(best.a) * 1.4, h.ground(p.x, p.z) + 2.1, mid.z + sz * 5.6 * side - Math.cos(best.a) * 1.4), mid);
    const lines = RIGHTS[this.turnNo++ % RIGHTS.length];
    playSfx('clang'); h.say('Officer', lines[0]);
    window.setTimeout(() => { if (this.walk?.cuffed) h.say('Officer', lines[1]); }, 2300);
    this.lead(this.cops[0], this.cops[0].group.position, [to], { cuffed: true, speed: 1.35 }, () => { playSfx('door'); done(); window.setTimeout(() => { this.clear(); this.host.watch(null); }, 1200); });
    this.walk!.t = -1.9; // stand still for the first part of it
  }

  /** Moves whoever is leading. Before the player is drawn. */
  update(dt: number): void {
    this.time += dt;
    if (this.below > 0 && --this.below === 0) this.settle();
    if (this.lit > 0 && this.car?.group.visible) { this.lit -= dt; const on = Math.floor(this.time * 6) % 2 === 0; this.car.lights[0].color.set(on ? '#ff1e1e' : '#3a0505'); this.car.lights[1].color.set(on ? '#0b1a55' : '#2a5bff'); }
    const w = this.walk;
    if (!w) return;
    w.t += dt;
    const p = this.host.pos, g = w.by.group, at = w.at;
    if (w.t < 0) { this.stand(w.by, true); return; }
    const to = w.path[0], front = w.cuffed ? p : at, dx = to.x - front.x, dz = to.z - front.z, d = Math.hypot(dx, dz), step = Math.min(d, w.speed * dt), yaw = Math.atan2(dx, dz), s = Math.sin(this.time * 7);
    if (d < 0.12) { w.path.shift(); if (!w.path.length) return this.end(); return; }
    front.x += (dx / d) * step; front.z += (dz / d) * step;
    if (w.cuffed) {
      this.host.turn(yaw);
      at.set(p.x - Math.sin(yaw) * 0.75, this.host.ground(p.x, p.z), p.z - Math.cos(yaw) * 0.75);
      p.y = this.host.ground(p.x, p.z);
    } else {
      const ex = at.x - p.x, ez = at.z - p.z, e = Math.hypot(ex, ez);
      if (e > w.gap) { const k = Math.min(e - w.gap, w.speed * 1.25 * dt); p.x += (ex / e) * k; p.z += (ez / e) * k; }
      this.host.turn(Math.atan2(ex, ez));
    }
    g.rotation.y += Math.atan2(Math.sin(yaw - g.rotation.y), Math.cos(yaw - g.rotation.y)) * Math.min(1, dt * 9);
    this.host.gait(w.by, s * 0.4);
    if (w.cuffed) this.stand(w.by, false);
  }
  private stand(h: Human, legs: boolean): void {
    if (legs) this.host.gait(h, 0);
    h.leftArm.rotation.x = -0.95; h.rightArm.rotation.x = -0.75; low(h.leftArm, -0.3); low(h.rightArm, -0.6);
  }
  /** After the player is drawn: flat on your back, on your way up, or with your hands behind you. */
  pose(dt: number): void {
    const me = this.host.me(), g = me.group, b = this.bed;
    if (b) {
      if (b.up >= 0) b.up += dt / 1.5;
      const k = Math.max(0, b.up);
      const tilt = rise(me, k), q = k * k * (3 - 2 * k);
      g.position.lerpVectors(b.at, this.host.pos, q);
      g.rotation.set(tilt, b.yaw, 0, 'YXZ');
      if (k >= 1) { const f = b.done; this.bed = null; f?.(); }
      return;
    }
    const w = this.walk;
    if (!w) return;
    if (w.cuffed) for (const [a, s] of [[me.leftArm, 1], [me.rightArm, -1]] as const) { a.rotation.x = 0.62; a.rotation.z = 0.22 * -s; low(a, -0.75); }
    if (w.t > 0) this.legs(me);
  }
  private legs(me: Human): void { const s = Math.sin(this.time * 7) * 0.4; me.leftLeg.rotation.x = -s; me.rightLeg.rotation.x = s; low(me.leftLeg, Math.max(0, s) * 1.7 + 0.05); low(me.rightLeg, Math.max(0, -s) * 1.7 + 0.05); }
}
