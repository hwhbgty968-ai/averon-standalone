import * as THREE from 'three';
import { ArrestScene, type ArrestHost, type BustOpts, type Ending } from './arrest';
import type { Takedown } from '../systems/arrest';
import { rise } from './fight';
import { buildHuman, personReady, type Human, type Uniform } from './humans';

type Pt = { x: number; z: number };
export interface ScenesHost extends ArrestHost {
  police: () => { group: THREE.Group; lights: THREE.MeshBasicMaterial[] };
}
const low = (m: THREE.Object3D, r: number): void => { const l = m.userData.lower as THREE.Object3D | undefined; if (l) l.rotation.x = r; };
const COP: Uniform = { jacket: '#1b2a4a', pants: '#151c2c', hat: '#111827', stripe: '#c8d2e0' };
const OFFICERS = [3, 9];

/** The bits in between: lying where you landed, being walked to a door, and being arrested, which is all in arrest.ts. */
export class Scenes {
  private bed: { at: THREE.Vector3; yaw: number; up: number; done: (() => void) | null } | null = null;
  private walk: { path: Pt[]; by: Human; at: THREE.Vector3; speed: number; gap: number; t: number; done: () => void } | null = null;
  private cops: Human[] = [];
  private car: ReturnType<ScenesHost['police']> | null = null;
  private time = 0;
  readonly bust: ArrestScene;
  constructor(private host: ScenesHost) { this.bust = new ArrestScene(host); }

  get busy(): boolean { return !!this.bed || !!this.walk || this.bust.busy; }
  get lying(): boolean { return !!this.bed; }

  /** On your back at `at`, feet there and head the other way from `yaw`. */
  lie(at: THREE.Vector3, yaw: number): void { this.bed = { at: at.clone(), yaw, up: -1, done: null }; this.host.turn(yaw, true); }
  getUp(done: () => void): void { if (this.bed) { this.bed.up = 0; this.bed.done = done; } else done(); }

  /** Somebody walks you along a path. They go first. `at` is where they are in the city, and it moves. */
  lead(by: Human, at: THREE.Vector3, path: Pt[], o: { speed?: number }, done: () => void): void {
    this.walk = { path: path.slice(), by, at, speed: o.speed ?? 2.3, gap: 1.15, t: 0, done };
  }
  skip(): void { if (this.bust.busy) return this.bust.skip(); const w = this.walk; if (w && w.t > 0.8) { const e = w.path[w.path.length - 1]; this.host.pos.set(e.x, this.host.pos.y, e.z); this.end(); } }
  private end(): void { const w = this.walk; this.walk = null; w?.done(); }
  /** Whatever was going on, it is not now. */
  stop(): void { this.bed = null; this.walk = null; this.bust.stop(); this.host.watch(null); this.clear(); }
  private clear(): void { for (const c of this.cops) c.group.visible = false; if (this.car) this.car.group.visible = false; }

  /** The two officers and their car, made once. */
  private muster(): void {
    const h = this.host;
    if (!this.cops.length) for (const i of OFFICERS) { const c = buildHuman(i, false, COP); c.group.rotation.order = 'YXZ'; c.group.visible = false; this.cops.push(c); h.scene.add(c.group); }
    if (!this.car) { this.car = h.police(); this.car.group.visible = false; h.scene.add(this.car.group); }
  }
  private below = 0;
  private forced: THREE.Object3D[] = [];
  private settle(): void { this.below = 0; for (const o of this.forced) o.frustumCulled = true; this.forced = []; this.clear(); for (const g of this.bust.parts) g.visible = false; }
  /** Behind the title screen: make them, and draw them for a moment under the city, so a first arrest does not hold up the game. */
  prewarm(): void {
    this.muster();
    for (const g of [...this.cops.map((c) => c.group), this.car!.group, ...this.bust.parts]) {
      g.position.set(0, -14, -90); g.visible = true;
      g.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; this.forced.push(o); } }); // drawn whichever way the camera is facing
    }
    this.below = 4;
    for (const lod of [1, 0]) for (const i of OFFICERS) personReady(i, COP, lod);
  }

  /** Taken hold of, put down, cuffed, told your rights and walked to the car. Unless you have other ideas. */
  arrest(o: BustOpts, done: (e: Ending) => void, force?: Takedown): void {
    this.muster(); if (this.below) this.settle();
    this.bust.begin(o, [this.cops[0], this.cops[1]], this.car!, done, force);
  }

  /** Moves whoever is leading. Before the player is drawn. */
  update(dt: number): void {
    this.time += dt;
    if (this.below > 0 && --this.below === 0) this.settle();
    this.bust.update(dt);
    const w = this.walk;
    if (!w) return;
    w.t += dt;
    const p = this.host.pos, g = w.by.group, at = w.at;
    const to = w.path[0], front = at, dx = to.x - front.x, dz = to.z - front.z, d = Math.hypot(dx, dz), step = Math.min(d, w.speed * dt), yaw = Math.atan2(dx, dz), s = Math.sin(this.time * 7);
    if (d < 0.12) { w.path.shift(); if (!w.path.length) return this.end(); return; }
    front.x += (dx / d) * step; front.z += (dz / d) * step;
    const ex = at.x - p.x, ez = at.z - p.z, e = Math.hypot(ex, ez);
    if (e > w.gap) { const k = Math.min(e - w.gap, w.speed * 1.25 * dt); p.x += (ex / e) * k; p.z += (ez / e) * k; }
    this.host.turn(Math.atan2(ex, ez));
    g.rotation.y += Math.atan2(Math.sin(yaw - g.rotation.y), Math.cos(yaw - g.rotation.y)) * Math.min(1, dt * 9);
    this.host.gait(w.by, s * 0.4);
  }
  /** After the player is drawn: flat on your back, on your way up, or in the hands of the police. */
  pose(dt: number): void {
    if (this.bust.busy) return this.bust.pose(dt);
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
    if (w.t > 0) this.legs(me);
  }
  private legs(me: Human): void { const s = Math.sin(this.time * 7) * 0.4; me.leftLeg.rotation.x = -s; me.rightLeg.rotation.x = s; low(me.leftLeg, Math.max(0, s) * 1.7 + 0.05); low(me.rightLeg, Math.max(0, -s) * 1.7 + 0.05); }
}
