import * as THREE from 'three';
import { COLD, WAVES } from '../systems/agency';
import { nearestRoad, roadRoute, type Pt } from '../systems/crime';
import type { CrimeHost, CrimeWorld, Fighter } from './crimeWorld';
import type { CarRig } from './carFx';

export interface HuntHost {
  crime: CrimeWorld;
  scene: THREE.Scene;
  /** A black car with nothing on its number plate. */
  car: () => THREE.Group;
  player: CrimeHost['player'];
  camera: CrimeHost['camera'];
  blocked: CrimeHost['blocked'];
  lineClear: CrimeHost['lineClear'];
  ground: CrimeHost['ground'];
}
interface Black {
  group: THREE.Group; x: number; z: number; yaw: number; speed: number; stuck: number;
  out: boolean; route: Pt[]; rethink: number; wander: Pt | null;
  /** Just sitting there, with the engine off and two people in it. */
  parked: number;
  seats: number;
}
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** People with no office, in cars with no number. They do not use sirens. */
export class Hunters {
  private cars: Black[] = [];
  private pool: THREE.Group[] = [];
  private mine = new Set<Fighter>();
  on = false;
  wave = 0;
  /** Seconds since any of them could see you. */
  cold = 0;
  seen = false;
  private last: Pt = { x: 0, z: 0 };
  private look = 0;
  private breath = 0;
  private due = 0;
  onWave: (n: number) => void = () => {};
  onOver: (how: 'lost' | 'beaten') => void = () => {};
  onTail: () => void = () => {};

  constructor(private host: HuntHost) {}

  get busy(): boolean { return this.on || this.cars.length > 0; }
  get coldness(): number { return Math.min(1, this.cold / COLD); }
  places(): Pt[] { return this.cars.map((c) => ({ x: c.x, z: c.z })); }

  start(): void {
    if (this.on) return;
    this.clear();
    this.on = true; this.wave = 0; this.cold = 0; this.breath = 7; this.onWave(1); // time to look round, and run
    const p = this.host.player(); this.last = { x: p.x, z: p.z };
  }
  stop(): void { this.on = false; this.clear(); }
  private clear(): void {
    for (const c of [...this.cars]) this.dropCar(c);
    for (const f of this.mine) this.host.crime.remove(f);
    this.mine.clear();
  }
  private add(x: number, z: number, yaw: number, seats: number): Black {
    const group = this.pool.pop() ?? this.host.car();
    if (!group.parent) this.host.scene.add(group);
    group.visible = true;
    const rig = group.userData.car as CarRig | undefined; if (rig) rig.driver.visible = true;
    const c: Black = { group, x, z, yaw, speed: 9, stuck: 0, out: false, route: [], rethink: 0, wander: null, parked: 0, seats };
    this.cars.push(c); this.pose(c, 0);
    return c;
  }
  private dropCar(c: Black): void { c.group.visible = false; this.cars.splice(this.cars.indexOf(c), 1); this.pool.push(c.group); }

  /** One person, a long way behind you, who stops when you stop. */
  tail(): Fighter | null {
    const p = this.host.player();
    if (p.indoors !== 'none' || p.driving || [...this.mine].some((f) => f.mood === 'shadow')) return null;
    for (let i = 0; i < 20; i++) {
      const a = p.yaw + Math.PI + (Math.random() - 0.5) * (1.2 + i * 0.15), far = 26 - i * 0.4, x = p.x + Math.sin(a) * far, z = p.z + Math.cos(a) * far;
      if (this.host.blocked(x, z, 0.5)) continue;
      const f = this.host.crime.spawn('agent', x, z, 'shadow', 70);
      this.mine.add(f);
      return f;
    }
    return null;
  }
  /** A car on the other side of the road that was not there a minute ago. */
  park(): void {
    const p = this.host.player();
    if (p.indoors !== 'none' || this.on || this.cars.length) return;
    const at = this.host.crime.hiddenSpot(p, 46);
    if (!at) return;
    const ns = Math.abs(at.x - nearestRoad({ x: at.x, z: at.z + 9 }).x) < 0.5, c = this.add(at.x + (ns ? 3.4 : 0), at.z + (ns ? 0 : 3.4), ns ? 0 : Math.PI / 2, 0);
    c.speed = 0; c.parked = 70;
    if (this.host.blocked(c.x, c.z, 1.1)) this.dropCar(c);
  }

  private eyes(): boolean {
    const p = this.host.player();
    if (p.indoors !== 'none') return false;
    for (const c of this.cars) if (!c.parked && Math.hypot(c.x - p.x, c.z - p.z) < 72 && this.host.lineClear(c.x, c.z, p.x, p.z, 1.4)) return true;
    for (const f of this.mine) if (f.mood === 'fight' && Math.hypot(f.x - p.x, f.z - p.z) < 44 && this.host.lineClear(f.x, f.z, p.x, p.z, 1.5)) return true;
    return false;
  }

  update(dt: number): void {
    const p = this.host.player();
    for (const f of [...this.mine]) {
      if (f.mood === 'gone') { this.mine.delete(f); continue; }
      const d = Math.hypot(f.x - p.x, f.z - p.z);
      if (f.mood === 'shadow') {
        if (d < 4.6) { f.mood = 'stroll'; f.t = 0; f.yaw = Math.atan2(f.x - p.x, f.z - p.z); this.mine.delete(f); this.onTail(); }
        else if (f.t > 75) { f.mood = 'stroll'; f.t = 0; this.mine.delete(f); }
      } else if (d > 130) { this.host.crime.remove(f); this.mine.delete(f); }
    }
    for (const c of [...this.cars]) {
      if (c.parked) { if ((c.parked -= dt) <= 0 || Math.hypot(c.x - p.x, c.z - p.z) > 170) this.dropCar(c); else this.pose(c, 0); }
      else this.drive(c, dt);
    }
    if (!this.on) return;
    if ((this.look -= dt) <= 0) { this.look = 0.2; this.seen = this.eyes(); if (this.seen) this.last = { x: p.x, z: p.z }; }
    this.cold = this.seen ? Math.max(0, this.cold - dt * 5) : this.cold + dt * (p.indoors === 'home' ? 2.2 : p.indoors === 'indoors' ? 1.6 : 1);
    if (this.cold >= COLD) { this.on = false; this.onOver('lost'); this.leave(); return; }
    const up = [...this.mine].filter((f) => f.mood === 'fight' || (f.mood === 'down' && !f.dead && f.t < 0.5)).length;
    if (this.breath > 0) {
      this.breath -= dt;
      if (p.indoors !== 'none') this.breath = Math.max(this.breath, 0.5); // they wait for you to come out
      if (this.breath > 0) return;
      this.breath = 0; this.wave++; this.due = Math.min(3, this.wave); if (this.wave > 1) this.onWave(this.wave);
    }
    if (this.due > 0 && p.indoors === 'none') {
      const at = this.host.crime.hiddenSpot(this.seen ? p : this.last, 96);
      if (at) { this.due--; this.add(at.x, at.z, Math.atan2(p.x - at.x, p.z - at.z), this.wave >= 3 ? 3 : 2); }
    } else if (!up && !this.due && this.cars.every((c) => c.out || c.parked)) {
      if (this.wave >= WAVES) { this.on = false; this.onOver('beaten'); this.leave(); } else this.breath = 16;
    }
  }
  /** They go, without any fuss at all. */
  private leave(): void {
    for (const f of this.mine) if (f.mood === 'fight') { f.mood = 'stroll'; f.t = 0; f.armed = false; if (f.gun) f.gun.visible = false; }
    for (const c of this.cars) c.parked = 14;
  }

  private drive(c: Black, dt: number): void {
    const h = this.host, p = h.player(), pd = Math.hypot(p.x - c.x, p.z - c.z);
    if (!c.out && pd < 14 && this.seen && p.indoors === 'none' && (!p.driving || Math.abs(p.speed) < 4)) {
      c.out = true;
      for (let i = 0; i < c.seats; i++) { const s = i % 2 ? 1 : -1, f = h.crime.arm(h.crime.spawn('agent', c.x + Math.cos(c.yaw) * 1.7 * s, c.z - Math.sin(c.yaw) * 1.7 * s - (i > 1 ? 1.6 : 0), 'fight', 62)); this.mine.add(f); }
    }
    if (c.out && p.driving && pd > 28) { // back in, and after you
      const near = [...this.mine].filter((f) => f.mood === 'fight' && Math.hypot(f.x - c.x, f.z - c.z) < 34);
      if (near.length) { c.out = false; c.seats = Math.min(3, near.length); for (const f of near) { h.crime.remove(f); this.mine.delete(f); } }
    }
    if (c.out) c.speed *= Math.pow(0.02, dt);
    else {
      if (!this.seen && (!c.wander || Math.hypot(c.wander.x - c.x, c.wander.z - c.z) < 12)) { const r = Math.min(90, 20 + this.cold * 2.2), a = Math.random() * Math.PI * 2; c.wander = nearestRoad({ x: this.last.x + Math.cos(a) * r, z: this.last.z + Math.sin(a) * r }); c.rethink = 0; }
      const goal = this.seen || !this.on ? p : c.wander ?? this.last, dist = Math.hypot(goal.x - c.x, goal.z - c.z), direct = dist < 55 && h.lineClear(c.x, c.z, goal.x, goal.z, 0.8);
      if ((c.rethink -= dt) <= 0) { c.rethink = 1; c.route = direct ? [{ x: goal.x, z: goal.z }] : roadRoute(c, goal); }
      while (c.route.length > 1 && Math.hypot(c.route[0].x - c.x, c.route[0].z - c.z) < 9) c.route.shift();
      const w = direct ? goal : c.route[0] ?? goal, turn = wrap(Math.atan2(w.x - c.x, w.z - c.z) - c.yaw), wd = Math.hypot(w.x - c.x, w.z - c.z);
      let top = this.seen ? 27 : 14;
      if (p.driving && this.seen) top += Math.min(15, Math.max(0, pd - 26) * 0.24);
      if (Math.abs(turn) > 0.5) top = Math.min(top, 11); else if (!direct && wd < 26 && c.route.length > 1) top = Math.min(top, 15);
      if (!p.driving && this.seen && pd < 24) top = Math.min(top, Math.max(0, (pd - 8) * 1.5));
      if (p.driving && pd < 9) top = Math.min(top, Math.abs(p.speed) + 5);
      c.speed += Math.max(-34 * dt, Math.min(20 * dt, top - c.speed));
      c.yaw += Math.max(-2.7 * dt, Math.min(2.7 * dt, turn)) * Math.min(1, c.speed / 5);
      const nx = c.x + Math.sin(c.yaw) * c.speed * dt, nz = c.z + Math.cos(c.yaw) * c.speed * dt, inside = h.blocked(c.x, c.z, 1.2);
      let bad = false;
      if (inside || !h.blocked(nx, c.z, 1.2)) c.x = nx; else bad = true;
      if (inside || !h.blocked(c.x, nz, 1.2)) c.z = nz; else bad = true;
      if (bad) c.speed *= Math.pow(0.1, dt);
      c.stuck = bad || (c.speed < 1.5 && pd > 22) ? c.stuck + dt : 0;
      if (p.indoors === 'none' && (c.stuck > 2.5 || pd > (this.seen ? 190 : 260))) { const s = h.crime.hiddenSpot(this.seen ? p : this.last, 100); if (s) Object.assign(c, { x: s.x, z: s.z, yaw: Math.atan2(p.x - s.x, p.z - s.z), stuck: 0, speed: 10, route: [], rethink: 0 }); }
      for (const o of this.cars) if (o !== c) { const ox = c.x - o.x, oz = c.z - o.z, od = Math.hypot(ox, oz); if (od < 3.6 && od > 0.01) { c.x += (ox / od) * (3.6 - od) * 0.4; c.z += (oz / od) * (3.6 - od) * 0.4; } }
    }
    this.pose(c, dt);
  }
  private pose(c: Black, dt: number): void {
    c.group.position.set(c.x, 0.05, c.z); c.group.rotation.y = c.yaw;
    const rig = c.group.userData.car as CarRig | undefined;
    if (rig) { rig.driver.visible = !c.out; rig.drive.uSpin.value += (c.speed * dt) / 0.35; rig.brakes.visible = c.speed < 0.5 && !c.parked; }
  }
}
