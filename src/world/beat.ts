import * as THREE from 'three';
import { playSfx, startSiren, stopSiren } from '../systems/audio';
import { CITY_CELLS } from '../systems/cityPlan';
import { nearestRoad, roadRoute, roadSpotsAround, type Pt } from '../systems/crime';
import { being, type Being } from '../systems/people';
import { XS, ZS, isJunction, signal } from '../systems/services';
import { OTHER, limitAt, postsOn, speeding, type Offence, type Post } from '../systems/speed';
import type { CarRig } from './carFx';
import { unwind } from './fight';
import { gunArm, letGo } from './gunplay';
import { buildHuman, fist, type Human, type Uniform } from './humans';

const UNIFORM: Uniform = { jacket: '#1b2a4a', pants: '#151c2c', hat: '#111827', stripe: '#c8d2e0' };
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** Keep right: where the lane is, for somebody heading this way. */
const right = (yaw: number, d: number): Pt => ({ x: -Math.cos(yaw) * d, z: Math.sin(yaw) * d });

export interface BeatHost {
  scene: THREE.Scene;
  player: () => { x: number; y: number; z: number; yaw: number; driving: boolean; speed: number; indoors: boolean };
  police: () => { group: THREE.Group; lights: THREE.MeshBasicMaterial[] };
  /** An ordinary car, for somebody who has been pulled over by somebody else. */
  car: (seed: number) => THREE.Group;
  ground: (x: number, z: number) => number;
  gait: (h: Human, swing: number) => void;
  blocked: (x: number, z: number, r: number) => boolean;
  sight: (ax: number, az: number, bx: number, bz: number) => boolean;
  behind: (x: number, z: number) => boolean;
  /** Something to brake for, on this spot. */
  inWay: (x: number, z: number) => boolean;
  clock: () => number;
  clear: (x: number, z: number, r: number) => void;
  say: (who: string, text: string) => void;
  wanted: () => number;
  armed: () => boolean;
  /** Your car has been reported stolen, or is falling to bits. */
  hot: () => boolean;
  wreck: () => boolean;
}
type Doing = 'post' | 'round' | 'chase' | 'stop' | 'talk' | 'back' | 'off';
interface Unit {
  doing: Doing; x: number; z: number; yaw: number; speed: number; b: Being; post: Post | null;
  car: { group: THREE.Group; lights: THREE.MeshBasicMaterial[] } | null; man: Human | null; other: THREE.Group | null;
  mx: number; mz: number; myaw: number; walk: number; radar: number; aim: number; route: Pt[]; think: number; rest: number; stuck: number; runs?: boolean;
}
interface Walker { h: Human; b: Being; x0: number; x1: number; z0: number; z1: number; t: number; x: number; z: number; yaw: number; hold: number; warn: number }

/** The police when nobody has done anything yet: parked with a radar gun, driving round, and walking the pavement. */
export class Beat {
  readonly units: Unit[] = [];
  readonly walkers: Walker[] = [];
  /** Somebody is behind you with the lights on. */
  after: { u: Unit; o: Offence; t: number; still: number } | null = null;
  onClocked: (o: Offence, b: Being) => void = () => {};
  /** They are at your window. False if you are in the middle of something else: they will wait. */
  onWindow: (o: Offence, b: Being) => boolean = () => false;
  /** You did not stop. The search takes it from here. */
  onFled: () => void = () => {};
  /** This car is in it. */
  onJoin: (at: Pt & { yaw: number }) => void = () => {};
  onGun: (b: Being) => void = () => {};
  private cars: NonNullable<Unit['car']>[] = [];
  private men: Human[] = [];
  private day = -1;
  private time = 0;
  private quiet = 0;
  private siren = false;
  private wreckT = 0;

  constructor(private host: BeatHost) {
    for (let i = 0; i < 2; i++) this.units.push(this.unit('round', 0, 9000, 0, null, 7100 + i));
    for (let i = 0; i < 2; i++) {
      const h = buildHuman(24 + i * 7, false, UNIFORM);
      h.group.visible = false; host.scene.add(h.group);
      this.walkers.push({ h, b: being(7200 + i), x0: 0, x1: 1, z0: 0, z1: 1, t: 0, x: 0, z: 9000, yaw: 0, hold: 0, warn: 0 });
    }
  }
  private unit(doing: Doing, x: number, z: number, yaw: number, post: Post | null, seed: number): Unit {
    return { doing, x, z, yaw, speed: 0, b: being(seed), post, car: null, man: null, other: null, mx: x, mz: z, myaw: yaw, walk: 0, radar: 0, aim: 0, route: [], think: 0, rest: 0, stuck: 0 };
  }

  /** The rota. */
  setDay(day: number): void {
    if (day === this.day) return;
    this.day = day;
    for (const u of this.units.filter((q) => q.post)) if (this.after?.u !== u) { this.pack(u); this.units.splice(this.units.indexOf(u), 1); }
    for (const [i, p] of postsOn(day).entries()) { this.host.clear(p.x, p.z, p.busy ? 11 : 5); this.units.push(this.unit('post', p.x, p.z, p.yaw, p, 7000 + ((day * 7 + i) % 40))); }
  }
  get posts(): Post[] { return this.units.filter((u) => u.post).map((u) => u.post!); }

  // ---------- Who can see you
  private seesYou(u: Unit, r: number): boolean {
    const p = this.host.player();
    return !!u.car && u.doing !== 'off' && Math.hypot(u.x - p.x, u.z - p.z) < r && this.host.sight(u.x, u.z, p.x, p.z);
  }
  /** Any officer close enough to have watched that happen. */
  near(x: number, z: number, r: number): boolean {
    return this.units.some((u) => u.car && u.doing !== 'off' && Math.hypot(u.x - x, u.z - z) < r && this.host.sight(u.x, u.z, x, z)) || this.walkers.some((w) => w.h.group.visible && Math.hypot(w.x - x, w.z - z) < Math.min(r, 34));
  }
  eyes(): Pt[] { return [...this.units.filter((u) => u.car && u.doing !== 'off'), ...this.walkers.filter((w) => w.h.group.visible)]; }
  /** You did something to be stopped for, near here. */
  saw(kind: 'light' | 'crash'): boolean {
    const u = this.idle().find((q) => this.seesYou(q, 75));
    if (!u) return false;
    this.pull(u, OTHER[kind]);
    return true;
  }
  private idle(): Unit[] { return this.after || this.quiet > 0 || this.host.wanted() ? [] : this.units.filter((u) => u.car && !u.post?.busy && ['post', 'round', 'back'].includes(u.doing)); }

  private pull(u: Unit, o: Offence): void {
    if (this.after) return;
    this.after = { u, o, t: 20, still: 0 };
    u.doing = 'chase'; u.think = 0; u.route = [];
    this.onClocked(o, u.b);
    playSfx('siren');
  }
  /** What to put on the screen while they are behind you. */
  hud(): { text: string; left: number } | null {
    const a = this.after;
    return a && a.u.doing === 'chase' ? { text: a.o.text, left: Math.max(0, a.t) } : null;
  }
  /** Where they are standing, while they talk to you. */
  window(): Pt | null { const u = this.after?.u; return u?.doing === 'talk' ? { x: u.mx, z: u.mz } : null; }

  /** How it went at the window. */
  settle(how: 'done' | 'fled' | 'arrest'): void {
    const a = this.after;
    if (!a) return;
    this.after = null;
    this.quiet = how === 'done' ? 25 : 8;
    if (how === 'fled') {
      const onFoot = a.u.doing !== 'chase';
      if (onFoot) { a.u.doing = 'back'; a.u.rest = 0; a.u.runs = true; } // back to the car first, holding their hat
      this.was = 1;
      this.onFled();
      if (!onFoot) { this.onJoin(a.u); this.off(a.u); }
      return;
    }
    if (how === 'arrest') { this.off(a.u); return; }
    a.u.doing = 'back'; a.u.rest = 0; a.u.think = 0; a.u.route = [];
  }
  private off(u: Unit): void { u.runs = false; this.pack(u); u.doing = 'off'; u.rest = 45; }
  /** The search has started: anybody who can see you joins it. */
  private joinIn(): void {
    if (this.after) { const u = this.after.u; this.after = null; if (u.car) { this.onJoin(u); this.off(u); } }
    for (const u of this.units) if (this.seesYou(u, 95) && !u.post?.busy && !u.runs) { this.onJoin(u); this.off(u); break; }
  }
  private was = 0;

  // ---------- Bodies come out when you are near enough to see them
  private unpack(u: Unit): void {
    if (u.car) return;
    u.car = this.cars.pop() ?? this.host.police();
    u.car.group.visible = true;
    u.man = this.men.pop() ?? null;
    if (!u.man) { u.man = buildHuman(20 + this.units.indexOf(u) * 5, false, UNIFORM); this.host.scene.add(u.man.group); const g = gun(); gunArm(u.man).add(g); u.man.group.userData.radar = g; }
    u.man.group.visible = false;
    const f = u.yaw + Math.PI, r = right(u.yaw, 1.5);
    u.mx = u.x - Math.sin(f) * 2.9 + r.x * 0.3; u.mz = u.z - Math.cos(f) * 2.9 + r.z * 0.3; u.myaw = u.yaw + Math.PI;
    if (u.post?.busy) {
      u.other = this.host.car(Math.round(u.x) + this.day);
      const g = u.other, c = { x: u.x + Math.sin(u.yaw) * 7.6, z: u.z + Math.cos(u.yaw) * 7.6 };
      g.position.set(c.x, 0.02, c.z); g.rotation.y = u.yaw; this.host.scene.add(g);
      const s = right(u.yaw, -1.75);
      u.mx = c.x + s.x; u.mz = c.z + s.z; u.myaw = Math.atan2(-s.x, -s.z);
    }
  }
  private pack(u: Unit): void {
    if (u.car) { u.car.group.visible = false; this.cars.push(u.car); u.car = null; }
    if (u.man) { u.man.group.visible = false; this.men.push(u.man); u.man = null; }
    if (u.other) { u.other.removeFromParent(); u.other = null; }
  }

  /** Every car of theirs that is out: where it is and which way round. */
  bodywork(): { x: number; z: number; yaw: number }[] {
    const l: { x: number; z: number; yaw: number }[] = [];
    for (const u of this.units) { if (!u.car) continue; l.push({ x: u.x, z: u.z, yaw: u.yaw }); if (u.other) l.push({ x: u.other.position.x, z: u.other.position.z, yaw: u.other.rotation.y }); }
    return l;
  }
  /** Bodywork, for driving into. */
  contact(x: number, z: number): Pt | null {
    for (const u of this.units) {
      if (!u.car) continue;
      if (Math.hypot(u.x - x, u.z - z) < 2.5) return u;
      if (u.other && Math.hypot(u.other.position.x - x, u.other.position.z - z) < 2.5) return { x: u.other.position.x, z: u.other.position.z };
    }
    return null;
  }
  standing(): Pt[] { return this.units.filter((u) => u.car && (u.doing === 'stop' || u.doing === 'talk')); }
  /** An officer near enough to speak to. */
  officer(x: number, z: number, r = 2.6): { b: Being; hold: () => void } | null {
    for (const w of this.walkers) if (w.h.group.visible && Math.hypot(w.x - x, w.z - z) < r) return { b: w.b, hold: () => { w.hold = 1.2; } };
    for (const u of this.units) if (u.man?.group.visible && u.doing === 'post' && !u.post?.busy && Math.hypot(u.mx - x, u.mz - z) < r) return { b: u.b, hold: () => {} };
    return null;
  }

  update(dt: number, on: boolean): void {
    this.time += dt;
    this.quiet = Math.max(0, this.quiet - dt);
    this.wreckT = Math.max(0, this.wreckT - dt);
    const p = this.host.player(), w = this.host.wanted();
    if (w > 0 && this.was === 0) this.joinIn();
    this.was = w;
    for (const u of this.units) this.step(u, dt, p, on);
    for (const q of this.walkers) this.stroll(q, dt, p, on);
    const loud = !!this.after && this.after.u.doing === 'chase' && !w;
    if (loud !== this.siren) { this.siren = loud; if (loud) startSiren(); else if (!w) stopSiren(); }
  }

  private step(u: Unit, dt: number, p: ReturnType<BeatHost['player']>, on: boolean): void {
    const d = Math.hypot(u.x - p.x, u.z - p.z), a = this.after?.u === u ? this.after : null;
    if (u.doing === 'off') {
      if ((u.rest -= dt) > 0 || (u.post && Math.hypot(u.post.x - p.x, u.post.z - p.z) < 130)) return;
      if (u.post) { Object.assign(u, { x: u.post.x, z: u.post.z, yaw: u.post.yaw, speed: 0, doing: 'post' }); } else { u.doing = 'round'; u.z = 9000; }
      return;
    }
    if (u.post && !a) { if (d < 230) this.unpack(u); else if (d > 270) { this.pack(u); if (u.doing === 'back') Object.assign(u, { x: u.post.x, z: u.post.z, yaw: u.post.yaw, doing: 'post', speed: 0 }); } }
    if (!u.post && !a && (d > 260 || !u.car)) {
      const far = roadSpotsAround(p, 150).filter((s) => !this.host.blocked(s.x, s.z, 1.4) && this.host.behind(s.x, s.z) && Math.hypot(s.x - p.x, s.z - p.z) > 85 && !this.units.some((q) => q !== u && q.car && Math.hypot(q.x - s.x, q.z - s.z) < 70));
      if (!far.length || !on) { this.pack(u); return; }
      const s = far[Math.floor(Math.random() * far.length)];
      Object.assign(u, { x: s.x, z: s.z, speed: 0, route: [], think: 0, doing: 'round', stuck: 0 });
      u.yaw = Math.atan2(p.x - s.x, p.z - s.z); this.unpack(u);
    }
    if (!u.car || !u.man) return;

    // Watching the road
    if (!a && on && p.driving && !p.indoors && this.idle().includes(u) && d < 62) {
      const kmh = Math.abs(p.speed) * 3.8, o = speeding(kmh, limitAt(p.x, p.z));
      const ok = d < 62 && this.host.sight(u.x, u.z, p.x, p.z);
      u.radar = o && ok ? u.radar + dt : 0;
      if (o && u.radar > 0.3) { playSfx('beep'); this.pull(u, o); }
      else if (ok && d < 32 && this.host.hot()) this.pull(u, OTHER.stolen);
      else if (ok && d < 24 && this.wreckT <= 0 && this.host.wreck() && kmh > 12) { this.wreckT = 240; this.pull(u, OTHER.wreck); }
    } else u.radar = 0;

    if (a) this.pursue(u, a, dt, p, d);
    else if (u.doing === 'round') this.drive(u, dt, this.nextTurn(u, p), 11.5);
    else if (u.doing === 'back') {
      if ((u.rest += dt) > 1.6 && u.runs) { this.onJoin(u); this.off(u); return; }
      if (u.rest > 1.6) {
        if (!u.post) u.doing = 'round';
        else { const g = u.post; this.drive(u, dt, g, 13); if (Math.hypot(u.x - g.x, u.z - g.z) < 4) { u.speed = 0; u.doing = 'post'; u.x = g.x; u.z = g.z; u.yaw = g.yaw; const r = right(u.yaw, 1.5); u.mx = u.x + Math.sin(u.yaw) * 2.9 + r.x * 0.3; u.mz = u.z + Math.cos(u.yaw) * 2.9 + r.z * 0.3; } }
      }
    }
    if (u.car && u.man) this.draw(u, dt, p, d, a); // outrun, and they have already gone
  }

  private pursue(u: Unit, a: NonNullable<Beat['after']>, dt: number, p: ReturnType<BeatHost['player']>, d: number): void {
    const v = Math.abs(p.speed);
    if (u.doing === 'chase') {
      a.still = v < 1.2 || !p.driving ? a.still + dt : 0;
      if (v > 4) a.t -= dt * (v * 3.8 > limitAt(p.x, p.z) + 25 ? 1.8 : 1);
      if (a.t <= 0 || d > 190) { this.host.say('Police radio', 'They are not stopping. I say again, not stopping.'); this.settle('fled'); return; }
      const s = Math.sin(p.yaw), c = Math.cos(p.yaw), slow = v < 5, goal = slow ? { x: p.x - s * 7.4, z: p.z - c * 7.4 } : { x: p.x - s * 10, z: p.z - c * 10 };
      if (a.still > 7 && d > 14) { u.x = goal.x; u.z = goal.z; u.yaw = p.yaw; u.speed = 0; } // boxed in by traffic: they get here somehow
      this.drive(u, dt, goal, Math.max(9, Math.min(46, v + 4 + d * 0.28)), true);
      if (a.still > 0.5 && Math.hypot(u.x - goal.x, u.z - goal.z) < 3.6) { u.doing = 'stop'; u.speed = 0; const r = right(u.yaw, -1.5); u.mx = u.x + r.x; u.mz = u.z + r.z; u.myaw = u.yaw; }
      return;
    }
    if (v > 3 && p.driving) { a.t = Math.min(a.t, 9); a.still = 0; u.doing = 'chase'; if (u.doing === 'chase') this.host.say(u.b.first, 'Oh, you have GOT to be joking.'); return; }
    // Out of the car and up to the window
    const s = right(p.yaw, p.driving ? -1.75 : 0), tx = p.x + s.x + (p.driving ? Math.sin(p.yaw) * 0.25 : Math.sin(u.yaw) * -1.2), tz = p.z + s.z + (p.driving ? Math.cos(p.yaw) * 0.25 : Math.cos(u.yaw) * -1.2);
    const dx = tx - u.mx, dz = tz - u.mz, q = Math.hypot(dx, dz);
    if (q > 0.3) { u.myaw += wrap(Math.atan2(dx, dz) - u.myaw) * Math.min(1, dt * 8); const step = Math.min(q, 1.9 * dt); u.mx += (dx / q) * step; u.mz += (dz / q) * step; u.walk += dt * 7; }
    else { u.walk = 0; u.myaw += wrap(Math.atan2(p.x - u.mx, p.z - u.mz) - u.myaw) * Math.min(1, dt * 8); if (u.doing === 'stop' && this.onWindow(a.o, u.b)) u.doing = 'talk'; }
  }

  /** Somewhere to be next, never very far from where things might happen. */
  private nextTurn(u: Unit, p: Pt): Pt {
    if (!u.post && u.rest <= 0 || !u.route.length) { u.rest = 1; const a = Math.random() * 6.28, r = 60 + Math.random() * 130, g = nearestRoad({ x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r }); u.route = roadRoute(u, g); u.think = 2; }
    return u.route[u.route.length - 1] ?? u;
  }
  private drive(u: Unit, dt: number, goal: Pt, top: number, urgent = false): void {
    u.think -= dt;
    const gd = Math.hypot(goal.x - u.x, goal.z - u.z), direct = (urgent || gd < 24) && gd < 60 && this.host.sight(u.x, u.z, goal.x, goal.z);
    if (u.doing !== 'round' && (u.think <= 0 || !u.route.length)) { u.think = urgent ? 0.9 : 2.5; u.route = direct ? [goal] : roadRoute(u, goal); }
    while (u.route.length > 1 && Math.hypot(u.route[0].x - u.x, u.route[0].z - u.z) < 10) u.route.shift();
    if (u.route.length === 1 && u.doing === 'round' && gd < 14) u.route = [];
    let w = direct ? goal : u.route[0] ?? goal;
    const leg = Math.atan2(w.x - u.x, w.z - u.z), wd = Math.hypot(w.x - u.x, w.z - u.z);
    if (!urgent && !direct && wd > 9) { const n = right(Math.round(leg / (Math.PI / 2)) * (Math.PI / 2), 5.2); w = { x: w.x + n.x, z: w.z + n.z }; const ax = Math.abs(Math.cos(leg)) > 0.7, f = 14; w = ax ? { x: w.x, z: u.z + Math.sign(Math.cos(leg)) * Math.min(wd, f) } : { x: u.x + Math.sign(Math.sin(leg)) * Math.min(wd, f), z: w.z }; }
    const turn = wrap(Math.atan2(w.x - u.x, w.z - u.z) - u.yaw), s = Math.sin(u.yaw), c = Math.cos(u.yaw);
    if (Math.abs(turn) > 0.45) top = Math.min(top, urgent ? 12 : 6);
    if (urgent && direct && gd < 26) top = Math.min(top, Math.max(1.5, gd * 1.1 + Math.abs(this.host.player().speed) * 0.9));
    if (gd < 2.6 && Math.abs(this.host.player().speed) < 2) top = 0;
    if (!urgent) {
      if (this.host.inWay(u.x + s * 6.5, u.z + c * 6.5) || this.host.inWay(u.x + s * 10, u.z + c * 10)) top = 0;
      const alongZ = Math.abs(c) > 0.7, ix = XS.findIndex((x) => Math.abs(x - u.x) < (alongZ ? 9 : 27)), iz = ZS.findIndex((z) => Math.abs(z - u.z) < (alongZ ? 27 : 9));
      if (ix >= 0 && iz >= 0 && isJunction(XS[ix], ZS[iz])) { const stop = ((alongZ ? (ZS[iz] - u.z) * Math.sign(c) : (XS[ix] - u.x) * Math.sign(s)) - 17); if (stop > -1.5 && stop < 9 && signal(ix, iz, alongZ, this.host.clock()) === 'red') top = Math.min(top, Math.max(0, stop)); }
    }
    u.speed += Math.max(-26 * dt, Math.min((urgent ? 18 : 6) * dt, top - u.speed));
    u.yaw += Math.max(-2.6 * dt, Math.min(2.6 * dt, turn)) * Math.min(1, u.speed / 4);
    const nx = u.x + Math.sin(u.yaw) * u.speed * dt, nz = u.z + Math.cos(u.yaw) * u.speed * dt, inside = this.host.blocked(u.x, u.z, 1.1);
    let bad = false;
    if (inside || !this.host.blocked(nx, u.z, 1.1)) u.x = nx; else bad = true;
    if (inside || !this.host.blocked(u.x, nz, 1.1)) u.z = nz; else bad = true;
    u.stuck = bad ? u.stuck + dt : Math.max(0, u.stuck - dt);
    if (u.stuck > 1.5) { u.stuck = 0; const r = nearestRoad(u); u.route = []; u.yaw += 1.2; if (this.host.behind(u.x, u.z)) { u.x = r.x; u.z = r.z; } }
  }

  private draw(u: Unit, dt: number, p: Pt, d: number, a: Beat['after']): void {
    const g = u.car!.group, m = u.man!, rig = g.userData.car as CarRig, y = u.z < -1990 ? this.host.ground(u.x, u.z) : 0.03;
    g.position.set(u.x, y, u.z); g.rotation.y = u.yaw;
    const lit = !!a || !!u.post?.busy, on = Math.floor(this.time * 7) % 2 === 0;
    u.car!.lights[0].color.setRGB(lit && on ? 6 : 0.22, 0.02, 0.03); u.car!.lights[1].color.setRGB(0.02, 0.05, lit && !on ? 7 : 0.3);
    const out = (u.doing === 'post' || u.doing === 'stop' || u.doing === 'talk' || (u.doing === 'back' && u.rest < 1.6)) && d < 95;
    rig.driver.visible = !out; rig.drive.uSpin.value += (u.speed * dt) / 0.35; rig.brakes.visible = u.speed < 0.4 && !!a;
    m.group.visible = out;
    if (!out) return;
    if (u.doing === 'back') { const r = right(u.yaw, -1.4), dx = u.x + r.x - u.mx, dz = u.z + r.z - u.mz, q = Math.hypot(dx, dz) || 1; u.myaw = Math.atan2(dx, dz); u.mx += (dx / q) * Math.min(q, 4.4 * dt); u.mz += (dz / q) * Math.min(q, 4.4 * dt); u.walk += dt * 9; }
    unwind(m); letGo(m);
    this.host.gait(m, u.walk ? Math.sin(u.walk) * 0.42 : 0);
    if (u.doing === 'post') u.walk = 0;
    const watch = u.doing === 'post' && !u.post!.busy;
    if (watch) {
      // Bored, mostly. Then something comes, and the gun goes up and follows it.
      const see = d < 75, want = see ? Math.atan2(p.x - u.mx, p.z - u.mz) : u.yaw + Math.PI;
      u.myaw += wrap(want - u.myaw) * Math.min(1, dt * 3);
      u.aim += ((see && d > 5 && Math.sin(this.time * 0.4 + u.x) > -0.6 ? 1 : 0) - u.aim) * Math.min(1, dt * 4);
      const low = m.leftArm.userData.lower as THREE.Object3D | undefined;
      m.leftArm.rotation.set(-1.4 * u.aim, 0, 0); if (low) low.rotation.x = -0.12 - (1 - u.aim) * 0.3; fist(m.leftArm, 0.8);
    } else if (u.doing === 'talk' || u.post?.busy) { // the notebook
      m.leftArm.rotation.set(-0.75, 0, 0.25); m.rightArm.rotation.set(-0.8 + Math.sin(this.time * 9) * 0.03, 0, -0.35);
      for (const q of [m.leftArm, m.rightArm]) { const low = q.userData.lower as THREE.Object3D | undefined; if (low) low.rotation.x = -1.15; }
    }
    (m.group.userData.radar as THREE.Object3D).visible = watch;
    m.group.position.set(u.mx, this.host.ground(u.mx, u.mz), u.mz); m.group.rotation.set(0, u.myaw, 0);
  }

  // ---------- On foot
  private stroll(w: Walker, dt: number, p: ReturnType<BeatHost['player']>, on: boolean): void {
    const d = Math.hypot(w.x - p.x, w.z - p.z), g = w.h.group;
    if (!on || p.z < -1990) { g.visible = false; return; }
    if (d > 120) {
      const i = this.walkers.indexOf(w), core = Math.abs(p.x) < 380 && p.z > -60;
      const r = core ? (i ? { x0: Math.max(-380, p.x - 60), x1: Math.min(380, p.x + 60), z0: -21, z1: -18 } : { x0: Math.max(-380, p.x - 70), x1: Math.min(380, p.x + 50), z0: 19, z1: 24 })
        : (() => { const c = CITY_CELLS.filter((q) => { const e = Math.hypot(q.cx - p.x, q.cz - p.z); return e > 30 && e < 125; })[i * 2]; return c ? { x0: c.x0 - 2.6, x1: c.x1 + 2.6, z0: c.z0 - 2.6, z1: c.z1 + 2.6 } : null; })();
      if (!r) { g.visible = false; return; }
      Object.assign(w, r); w.t = Math.random() * 400; this.round(w);
      if (Math.hypot(w.x - p.x, w.z - p.z) < 35 && !this.host.behind(w.x, w.z)) { w.z = 9000; g.visible = false; return; }
    }
    g.visible = d < 110;
    if (!g.visible) return;
    // A gun in plain sight is the end of the pleasantries
    if (this.host.armed() && d < 17 && !p.indoors && this.host.sight(w.x, w.z, p.x, p.z)) {
      if (w.warn === 0) this.host.say(`Officer ${w.b.name.split(' ')[1]}`, 'PUT IT AWAY! Put it away NOW!');
      if ((w.warn += dt) > 2.6) { w.warn = -30; this.onGun(w.b); }
    } else if (w.warn > 0) { if (w.warn > 0.8) this.host.say(`Officer ${w.b.name.split(' ')[1]}`, 'Thank you. My heart. My actual heart.'); w.warn = 0; } else if (w.warn < 0) w.warn = Math.min(0, w.warn + dt);
    w.hold = Math.max(0, w.hold - dt);
    const stop = w.hold > 0 || w.warn > 0;
    if (!stop) { w.t += dt * 1.25; this.round(w); } else w.yaw += wrap(Math.atan2(p.x - w.x, p.z - w.z) - w.yaw) * Math.min(1, dt * 8);
    g.position.set(w.x, this.host.ground(w.x, w.z), w.z); g.rotation.set(0, w.yaw, 0);
    unwind(w.h); this.host.gait(w.h, stop ? 0 : Math.sin(w.t * 4.2) * 0.34);
    if (w.warn > 0) { w.h.leftArm.rotation.x = -1.4; w.h.rightArm.rotation.x = -0.5; }
    else if (!stop) for (const q of [w.h.leftArm, w.h.rightArm]) { q.rotation.x = 0.42; const low = q.userData.lower as THREE.Object3D | undefined; if (low) low.rotation.x = -0.75; } // hands behind the back, like they do
  }
  private round(w: Walker): void {
    const a = w.x1 - w.x0, b = w.z1 - w.z0, per = 2 * (a + b), t = ((w.t % per) + per) % per;
    const [x, z, y] = t < a ? [w.x0 + t, w.z0, Math.PI / 2] : t < a + b ? [w.x1, w.z0 + t - a, 0] : t < 2 * a + b ? [w.x1 - (t - a - b), w.z1, -Math.PI / 2] : [w.x0, w.z1 - (t - 2 * a - b), Math.PI];
    w.x = x; w.z = z; w.yaw = y;
  }
}

/** The hair-dryer. */
function gun(): THREE.Group {
  const g = new THREE.Group(), dark = new THREE.MeshStandardMaterial({ color: '#1a1c20', roughness: 0.5 }), lens = new THREE.MeshStandardMaterial({ color: '#39424e', roughness: 0.15, metalness: 0.6 });
  const add = (q: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number): void => { const o = new THREE.Mesh(q, m); o.position.set(x, y, z); g.add(o); };
  add(new THREE.CylinderGeometry(0.052, 0.06, 0.15, 12).rotateX(Math.PI / 2), dark, 0, 0.075, 0.09);
  add(new THREE.CylinderGeometry(0.046, 0.046, 0.012, 12).rotateX(Math.PI / 2), lens, 0, 0.075, 0.168);
  add(new THREE.BoxGeometry(0.06, 0.07, 0.09), dark, 0, 0.075, -0.01);
  add(new THREE.BoxGeometry(0.03, 0.11, 0.04), dark, 0, 0, 0);
  // Held along the forearm, which points down the arm
  g.rotation.x = Math.PI / 2; g.position.set(0, -0.3, 0.02);
  return g;
}
