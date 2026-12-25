import { punchMult } from '../systems/prison';
import { COUNTY_Z } from '../systems/outlands';
import * as THREE from 'three';
import { WORLD_FX } from './cinematic';
import { playSfx, startSiren, stopSiren } from '../systems/audio';
import {
  CONTRACTS, CRIMES, RESPONSE, WantedLevel, Trail, MAX_HEAT, STEPS, kerb, nearestRoad, pickCell, roadRoute, roadSpotsAround,
  type ContractId, type CrimeKind, type Pt,
} from '../systems/crime';
import type { Grabbed } from './arrest';
import { ShotFx, aimPose, buildGun, gunArm, letGo } from './gunplay';
import { falloff } from '../systems/inventory';
import type { CarRig } from './carFx';
import { fair, harder, newFight, type Cause, type Fight, type First, type Force } from '../systems/defence';
import { being, rings, stepsIn, swings, type Being } from '../systems/people';
import { Blood, COMBO, FORCE, IMPACT, MOVE_SEC, fall, guard, reel, strike, unwind, type Move, choose, getUp, restAt, restPose, upFrom, limp, type Lying } from './fight';
import { spotHit, type Blow, type Bodies, type Doll, type Part } from './ragdoll';
import { buildHuman, fist, type Human, type Uniform } from './humans';

/** What the crime layer needs from the city. */
export interface CrimeHost {
  scene: THREE.Scene;
  /** Everybody whose weight is being worked out. */
  bodies: Bodies;
  /** The first passer-by for whom this is true. */
  crowdAt: (test: (x: number, z: number) => boolean) => { x: number; z: number } | null;
  /** Your car has just hit somebody. */
  struck: (x: number, z: number, speed: number) => void;
  /** That one took your feet from under you, travelling this way. */
  floor?: (move: Move, yaw: number) => void;
  /** Something has just landed on you, before anybody works out what it cost. */
  felt?: (b: Blow) => void;
  /** One went past your ear, from over there. */
  nearMiss?: (x: number, z: number) => void;
  /** Across the face, on this side. */
  slapped?: (side: number) => void;
  /** A walk round whatever is in the way. */
  route?: (ax: number, az: number, bx: number, bz: number) => Pt[];
  player: () => { x: number; y: number; z: number; yaw: number; driving: boolean; speed: number; inCar: string; ride: string; rideName: string; indoors: 'none' | 'indoors' | 'home' };
  camera: () => { x: number; z: number; dx: number; dz: number };
  lineClear: (ax: number, az: number, bx: number, bz: number, y: number) => boolean;
  blocked: (x: number, z: number, r: number) => boolean;
  /** Height of the pavement, road or quay here. */
  ground: (x: number, z: number) => number;
  gait: (h: Human, swing: number) => void;
  police: () => { group: THREE.Group; lights: THREE.MeshBasicMaterial[] };
  key: (code: string) => boolean;
  /** Pull a background pedestrian out of the crowd so they can react. */
  takePerson: (x: number, z: number, r: number) => { x: number; z: number; ry: number; idx?: number; wear?: Uniform; who?: number } | null;
  /** The nearest passer-by: which person they are, and how far. */
  whoNear: (x: number, z: number, r: number) => { who: number; d: number } | null;
  /** The same as takePerson, but only for people minding their own business. */
  takePasser: (x: number, z: number, r: number) => { x: number; z: number; ry: number; idx: number; who: number } | null;
  /** Which people are standing about within r metres. */
  faces?: (r: number) => number[];
  /** Somebody takes it out on your car. */
  kickCar: (x: number, z: number) => void;
  witnesses: (x: number, z: number, r: number) => number;
  panic: (x: number, z: number, r: number) => void;
  marker: (p: { x: number; z: number; label: string } | null) => void;
  spawnTarget: (x: number, z: number, yaw: number) => void;
  slowPlayer: (sec: number) => void;
  shoveCar: (dx: number, dz: number, hard?: boolean) => void;
  night: () => number;
  /** Closest background pedestrian along a shot: distance and where they stand. */
  crowdRay: (o: THREE.Vector3, d: THREE.Vector3, min: number, max: number) => { t: number; x: number; z: number } | null;
  /** How far a shot travels before a wall. */
  wallAt: (o: THREE.Vector3, d: THREE.Vector3, max: number) => number;
  quiet: () => boolean;
  /** A gun in your hand, out where people can see it. */
  armed: () => boolean;
  say: (who: string, text: string) => void;
  shake: (k: number) => void;
}
export interface CrimeReport { kind: CrimeKind; witnesses: number; cop: boolean; gun: boolean; car: boolean; fight?: Fight }

type Role = 'civ' | 'thug' | 'cop' | 'hostage' | 'crew' | 'ally' | 'agent';
type Mood = 'slap' | 'lead' | 'flee' | 'fight' | 'down' | 'follow' | 'idle' | 'gone' | 'held' | 'talk' | 'stroll' | 'cross' | 'home' | 'walk' | 'shadow' | 'tell' | 'duty';

export interface Fighter {
  h: Human;
  /** Where they are taking you, and what happens when you get there. */
  goal?: { path: Pt[]; done: () => void; there: boolean; nag: number } | null;
  role: Role;
  mood: Mood;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  t: number;
  swing: number;
  stagger: number;
  atk: number;
  phase: number;
  vx: number;
  vz: number;
  grab: number;
  tase: number;
  armed: boolean;
  dead: boolean;
  gun: THREE.Object3D | null;
  /** Has your wallet: how much was in it. Catching a thief is not a crime. */
  loot: number;
  home: number; // index of the police car they came from
  /** Metres a second, when they are on their way somewhere. */
  pace?: number;
  /** How long they have been getting nowhere. */
  jam?: number; thru?: number; wasX?: number; wasZ?: number;
  /** The punch they are throwing: seconds in, and whether it has arrived. */
  /** On the floor, but getting straight back up, in this mood. */
  soon?: 'fight' | 'flee';
  /** Going down, or down, with nobody at the controls. */
  doll?: Doll | null;
  /** The shape they were lying in, once they start to get up. */
  lying?: Lying | null;
  /** Seconds of not being able to put weight on a leg, and which one. */
  lame?: number;
  bad?: 1 | -1;
  /** Bleeding, and how big the pool has got. */
  bleed?: number;
  blow: { move: Move; t: number; done: boolean; flip: boolean } | null;
  /** What just hit them. */
  hurt: { move: Move; t: number; side: number } | null;
  full: number;
  up: number;
  cover: number;
  /** Somebody in particular, not one of the crowd: never reused for anyone else. */
  one?: boolean;
  /** Hired muscle has a temper and a breaking point too. */
  nerve?: number;
  temper?: number;
  said?: boolean;
  /** Short-tempered enough to swing back, if we know them. */
  wild?: boolean;
  name?: string;
  idx?: number;
  /** Who they are, once it matters. */
  b?: Being;
  /** What a court would make of the two of you, and where it began. */
  bout?: Fight;
  began?: { x: number; z: number; t: number; back: boolean };
  why?: Cause;
  /** Somebody has already rung the police about them; and now the police are here. */
  told?: boolean; sought?: boolean;
  /** Ringing the police: about whom, and how much longer it takes. */
  tell?: { about: Fighter; t: number } | null;
  /** Walking where they have been told to. */
  steer?: { x: number; z: number; speed: number } | null;
  /** Why they are coming over, and what happens when they are done with you. */
  row?: { why: 'crash' | 'grudge' | 'bump'; cost: number; shout: number; kicks: number; phone: number; x: number; z: number; done: () => void };
}

interface CopCar {
  group: THREE.Group;
  lights: THREE.MeshBasicMaterial[];
  x: number;
  z: number;
  yaw: number;
  speed: number;
  stuck: number;
  out: boolean;
  block: boolean;
  route: Pt[];
  rethink: number;
  wander: Pt | null;
}

/** The police have come for somebody who is not you. */
interface Hunt { list: Fighter[]; by: string; saw: number; car: CopCar | null; men: Fighter[]; got: Fighter | null; st: 'wait' | 'drive' | 'foot' | 'cuff' | 'walk' | 'leave'; t: number; n: number }

export interface Step {
  /** `wait` only ends when `next` is called; `watch` is keeping an eye on a place; `tail` is keeping an eye on a person. */
  kind: 'goto' | 'drive' | 'steal' | 'fight' | 'free' | 'lose' | 'wait' | 'watch' | 'tail';
  x: number;
  z: number;
  label: string;
  onDone?: () => void;
  /** Called once, when this step comes up. */
  onStart?: () => void;
  /** Seconds of watching, or of holding on. */
  sec?: number;
  /** Too close, and too far, for `watch` and `tail`. */
  near?: number;
  far?: number;
  who?: Fighter | null;
  hint?: string;
  /** No line on the map: they have to work it out. */
  quiet?: boolean;
}
export interface Mission {
  id: string; title: string; steps: Step[]; i: number; time: number; hold: number;
  /** Any police attention at all ends it, with this as the reason. */
  clean?: string;
  /** Said when the clock runs out. */
  late?: string;
  /** Seconds you have been too close, or too far. */
  risk?: number;
}
export interface MissionHud { title: string; label: string; dist: number; dx: number; dz: number; time: number; hold: number; hint: string }

const THUG_MAD = ['I have been looking forward to this ALL DAY.', 'You picked the wrong street, and the wrong me.', 'Hold my jacket. HOLD MY JACKET.'];
const THUG_DRY = ['Nothing personal. It is by the hour.', 'You could always just lie down now.', 'My mother thinks I work in tiles.'];
const THUG_SHY = ['We could talk about this? No? All right.', 'Please do not hit my nose. I have a thing on Saturday.', 'I only came to make up the numbers.'];
const BOLT = ['No. No, thank you. I resign.', 'They do not pay me enough for this!', 'Tell them I died. Tell them it was brave.', 'I have a bus!'];
const COP: Uniform = { jacket: '#1b2a4a', pants: '#151c2c', hat: '#111827', stripe: '#c8d2e0' };
const SUIT: Uniform = { jacket: '#17181c', pants: '#121317', suit: true };
const AGENT_SAYS = ['Stay where you are.', 'There is no one to call.', 'You are not under arrest. It is worse than that.', 'Hands. Slowly.', 'We only want a conversation.'];
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const HIP = new THREE.Vector3();

export class CrimeWorld {
  readonly wanted = new WantedLevel();
  readonly trail = new Trail();
  /** Distance to the nearest officer who can see you, whether or not they know it is you. */
  private copView = Infinity;
  mission: Mission | null = null;
  readonly fighters: Fighter[] = [];
  readonly cars: CopCar[] = [];
  last: Pt = { x: 0, z: 0 };
  seen = false;
  private pool: Fighter[] = [];
  private carPool: CopCar[] = [];
  private seeT = 0;
  /** Seconds left of witnesses and cameras feeding your position to dispatch after a call. */
  private tracked = 0;
  private reports: { t: number; kind: CrimeKind }[] = [];
  private combo = 0;
  private comboT = 0;
  private punchCd = 0;
  punchAnim = 0;
  /** Your own punch, on its way. */
  private mine: { move: Move; t: number; sec: number; f: Fighter | null; done: boolean; flip: boolean } | null = null;
  private myHurt: { move: Move; t: number; side: number } | null = null;
  readonly blood: Blood;
  private shoutCd = 0;
  private boxed = 0;
  private spawnT = 0;
  private blockT = 0;
  private bumpCd = 0;
  private sirenOn = false;
  private time = 0;
  private heli: THREE.Group | null = null;
  private spot!: THREE.Mesh;
  private rotor!: THREE.Mesh;
  private beam!: THREE.Mesh;
  private heliPos = new THREE.Vector3(0, -99, 0);

  // Wired up by main
  onToast: (title: string, msg: string, kind: 'info' | 'success' | 'warning' | 'error') => void = () => {};
  onHurt: (dmg: number, by: string) => void = () => {};
  onBusted: (stars: number) => void = () => {};
  onEscaped: () => void = () => {};
  onLoot: (cash: number, what: string) => void = () => {};
  onMission: (id: string, ok: boolean, why: string) => void = () => {};

  /** A light-fingered stranger brushed past you. Returns what they got. */
  onPickpocket: () => number = () => 0;
  /** Somebody in a dark suit has hold of you, or has gone down. */
  onTaken: () => void = () => {};
  onAgentDown: () => void = () => {};
  onCaughtThief: (n: number) => void = () => {};
  onThiefGone: (n: number) => void = () => {};
  private thief: Fighter | null = null;

  /** A night with the curtains shut: they stop looking for the car. */
  layLow(): void { if (!this.wanted.stars) this.trail.clear(); }

  /** A deal in public: now and then somebody is looking out of a window. */
  risk(chance: number): void {
    const p = this.host.player();
    if (Math.random() < chance * (this.host.witnesses(p.x, p.z, 24) > 0 ? 1 : 0.25)) { this.onToast('Seen', 'A curtain moved. Someone is on the phone.', 'warning'); this.reports.push({ t: 5, kind: 'deal' }); }
  }

  /** Somebody in the crowd takes an interest in your pockets. */
  sendThief(): boolean {
    const p = this.host.player();
    if (this.host.blocked(p.x, p.z, 0.4)) return false; // up on something they cannot reach
    if (this.thief || p.driving || p.indoors !== 'none' || this.wanted.stars > 0 || this.mission) return false;
    for (let i = 0; i < 24; i++) { // from behind if there is room, from anywhere if not
      const a = p.yaw + Math.PI + (Math.random() - 0.5) * (1.6 + i * 0.2), far = 15 - i * 0.25, x = p.x + Math.sin(a) * far, z = p.z + Math.cos(a) * far;
      if (this.host.blocked(x, z, 0.5) || !this.host.lineClear(x, z, p.x, p.z, 1.2)) continue;
      this.thief = this.spawn('civ', x, z, 'follow', 26);
      return true;
    }
    return false;
  }

  /** Two people step out of the dark. They wait to hear what you say. */
  sendMuggers(ends: [number, number]): void {
    const p = this.host.player();
    for (const dz of ends) this.spawn('thug', p.x + (Math.random() - 0.5), p.z + dz, 'follow', 34);
  }
  muggers(what: 'fight' | 'leave'): void {
    for (const f of this.fighters) if (f.role === 'thug' && f.mood === 'follow') { f.mood = what === 'fight' ? 'fight' : 'flee'; f.t = 0; }
  }

  onCrime: (r: CrimeReport) => void = () => {};
  /** Somebody who attacked you is in the back of a police car. */
  onNabbed: (who: { name: string; seed?: number; gang: boolean; hurt: number; saw: number; by: string }) => void = () => {};
  /** Knocked down by police while wanted: that is an arrest, not a hospital visit. */
  readonly fx: ShotFx;
  private shotCd = 0;
  private guardT = 0;

  constructor(readonly host: CrimeHost) {
    this.fx = new ShotFx(host.scene);
    this.blood = new Blood((x, z) => host.ground(x, z));
    host.scene.add(this.blood.root);
  }

  arm(f: Fighter): Fighter {
    f.armed = true;
    if (!f.gun) {
      f.gun = buildGun('sidewinder');
      gunArm(f.h).add(f.gun);
    }
    f.gun.visible = true;
    f.atk = 0.8 + Math.random() * 1.2;
    return f;
  }

  /** Two bodyguards for a few minutes. They deal with gangs, never with the police. */
  hireGuards(sec: number, agents = false): void {
    const p = this.host.player();
    for (const f of this.fighters.filter((q) => q.role === 'ally')) this.drop(f);
    for (const o of [-1.6, 1.6]) this.arm(this.spawn('ally', p.x + o, p.z - 1.5, 'follow', 110, 30 + Math.round(o), agents ? SUIT : undefined));
    this.guardT = sec;
  }
  get guardsLeft(): number { return this.fighters.some((f) => f.role === 'ally') ? this.guardT : 0; }

  /**
   * One bullet from the player. Aimed along the camera, but it has to have a clear line from the player too.
   * Returns where it ended up, for the tracer.
   */
  shoot(o: THREE.Vector3, d: THREE.Vector3, minT: number, range: number, dmg: number, muzzle: THREE.Vector3, tip?: THREE.Object3D | null, quiet = false): void {
    const wall = this.host.wallAt(o, d, range + minT);
    const flat = d.x * d.x + d.z * d.z || 1e-6;
    let best: Fighter | null = null;
    let bt = wall, by_ = 0, off = 0; // how high, and how far to the side
    for (const f of this.fighters) {
      if (f.mood === 'down' || f.role === 'ally' || f.role === 'crew' || f.role === 'hostage' || !f.h.group.visible) continue;
      const t = ((f.x - o.x) * d.x + (f.z - o.z) * d.z) / flat;
      if (t < minT || t > bt) continue;
      const y = o.y + d.y * t;
      const g = f.h.group.position.y;
      if (y < g + 0.05 || y > g + 1.95 || Math.hypot(o.x + d.x * t - f.x, o.z + d.z * t - f.z) > 0.42) continue;
      best = f;
      bt = t;
      by_ = y - g; off = (o.z + d.z * t - f.z) * d.x - (o.x + d.x * t - f.x) * d.z;
    }
    const by = this.host.crowdRay(o, d, minT, bt);
    if (by) {
      const got = this.host.takePerson(by.x, by.z, 0.6);
      if (got) { best = this.spawn('civ', got.x, got.z, 'idle', 34); best.yaw = got.ry; bt = by.t; by_ = o.y + d.y * bt - best.h.group.position.y; off = (o.z + d.z * bt - got.z) * d.x - (o.x + d.x * bt - got.x) * d.z; }
    }
    const end = o.clone().addScaledVector(d, bt);
    this.fx.shot(muzzle, end, !best && bt < range + minT - 0.5, quiet, tip);
    if (!best) return;
    const yaw = Math.atan2(d.x, d.z);
    const part = spotHit(by_, off, Math.cos(yaw - best.yaw) > 0), limb = part !== 'head' && part !== 'body', mortal = best.role !== 'cop';
    this.struck(best, 'gun', dmg);
    this.hit(best, dmg * falloff(bt - minT, range) * (part === 'head' ? 1.9 : limb ? 0.72 : 1), yaw, 2.4, null, 'shot', part, mortal, Math.min(2.4, dmg / 26)); // aim high
    if (best.hp > 0) return;
    if (best.role === 'cop') this.commit('shot_officer', true); // vest takes it: they are hurt, not dead
    else if (best.role === 'agent') return; // nobody will ever report it
    else {
      this.commit(best.role === 'civ' ? 'murder' : 'gang_kill', false, this.host.quiet() ? 20 : 60, best);
    }
  }

  /** Pulling a gun in public empties the pavement. */
  panicNear(r: number): void {
    const p = this.host.player();
    this.host.panic(p.x, p.z, r);
  }

  /** Firing at all is loud: people run, and someone usually calls it in. */
  gunfire(): void {
    const p = this.host.player();
    const r = this.host.quiet() ? 16 : 70;
    this.host.panic(p.x, p.z, r);
    for (const f of this.fighters) if (f.role === 'thug' && f.mood === 'idle' && Math.hypot(f.x - p.x, f.z - p.z) < r) { f.mood = 'fight'; f.t = 0; }
    if (this.shotCd > 0) return;
    this.shotCd = 4;
    if (this.fighters.some((f) => f.mood === 'fight' && f.bout?.theirs === 'gun' && f.bout.first === 'them' && fair(f.bout) && f.bout.saw > 0)) return; // they are ringing about the other lot
    this.commit('gunfire', false, r);
  }

  /** Someone else pulls a trigger at the player (gangs: live rounds, police: rubber rounds). */
  private shootAt(f: Fighter, d: number, dmg: number, by: string): void {
    const p = this.host.player();
    const from = new THREE.Vector3(f.x + Math.sin(f.yaw) * 0.6, 1.42, f.z + Math.cos(f.yaw) * 0.6);
    const hit = Math.random() < Math.max(0.12, 0.62 - d * 0.015 - Math.min(0.3, Math.abs(p.speed) * 0.012) - (this.moving ? 0.14 : 0));
    const miss = hit ? 0.1 : 1.1;
    const to = new THREE.Vector3(p.x + (Math.random() - 0.5) * miss * 2, 1.2 + (Math.random() - 0.3) * miss, p.z + (Math.random() - 0.5) * miss * 2);
    this.fx.shot(from, to, !hit);
    f.swing = 0.25;
    playSfx('shot');
    if (f.role !== 'cop') this.swung(f, hit ? (p.driving ? dmg * 0.4 : dmg) : 0, 'gun');
    if (hit) {
      const part: Part = Math.random() < 0.62 ? 'body' : (['leftArm', 'rightArm', 'leftLeg', 'rightLeg', 'head'] as const)[Math.floor(Math.random() * 5)];
      this.host.felt?.({ by: 'shot', part, yaw: f.yaw, force: 1, dead: false, facing: p.yaw });
      if (!p.driving) { this.myHurt = { move: part.endsWith('Leg') ? 'kick' : 'hook', t: 0, side: Math.random() < 0.5 ? 1 : -1 }; this.blood.spray(p.x, p.y + 1.15, p.z, f.yaw, 0.5); }
      this.onHurt(p.driving ? dmg * 0.4 : dmg, by);
    } else this.host.nearMiss?.(f.x, f.z);
  }
  private moving = false;
  private lastP: Pt = { x: 0, z: 0 };

  private stepAlly(f: Fighter, dt: number): { want: number; speed: number } | null {
    let foe: Fighter | null = null;
    let bd = 26;
    for (const q of this.fighters) if (q.mood === 'fight' && (q.role === 'thug' || q.role === 'civ' || q.role === 'agent')) { const d = Math.hypot(q.x - f.x, q.z - f.z); if (d < bd) { bd = d; foe = q; } }
    if (!foe) return null;
    const want = Math.atan2(foe.x - f.x, foe.z - f.z);
    f.atk -= dt;
    if (f.atk <= 0 && this.host.lineClear(f.x, f.z, foe.x, foe.z, 1.3)) {
      f.atk = 0.9 + Math.random() * 0.7;
      f.swing = 0.25;
      this.fx.shot(new THREE.Vector3(f.x + Math.sin(want) * 0.6, 1.42, f.z + Math.cos(want) * 0.6), new THREE.Vector3(foe.x, 1.25, foe.z), false);
      playSfx('shot');
      if (Math.random() < 0.6) this.hit(foe, 15, want, 1.5, null, 'shot', Math.random() < 0.7 ? 'body' : Math.random() < 0.5 ? 'leftArm' : 'rightLeg', foe.role === 'thug');
    }
    return { want, speed: bd > 14 ? 5.5 : 0 };
  }

  // ---------- Heat ----------
  /** A crime only matters if somebody saw it. Witnesses need a few seconds to call it in; officers do not. */
  commit(kind: CrimeKind, instant = false, radius = 32, foe?: Fighter): void {
    this.noteRide();
    const p = this.host.player();
    const copNear = this.fighters.some((f) => f.role === 'cop' && f.mood !== 'down' && Math.hypot(f.x - p.x, f.z - p.z) < 40) || this.onDuty.near(p.x, p.z, 45);
    const seers = this.host.witnesses(p.x, p.z, radius) + this.fighters.filter((f) => f.role === 'civ' && f.mood !== 'down' && Math.hypot(f.x - p.x, f.z - p.z) < radius).length;
    const b = foe && foe.role !== 'cop' ? foe.bout : undefined, just = !!b && fair(b), known = !!b && (b.saw > 0 || b.cop);
    if (just && known) this.accuse(foe!);
    if (just && known && kind !== 'murder' && kind !== 'gang_kill') return; // everybody here saw who started it
    this.onCrime({ kind, witnesses: seers, cop: copNear, gun: kind === 'murder' || kind === 'gang_kill' || kind === 'shot_officer', car: kind === 'theft' || kind === 'carjack', fight: b });
    if (just && known) { this.onToast('They saw it all', 'Somebody has died, so there will be questions. But people here saw who started it.', 'info'); return; }
    if (kind === 'carjack') this.trail.tell(this.trail.ride, 24); // the driver finds a phone
    else if (kind === 'theft' && seers > 0) this.trail.tell(this.trail.ride, 15);
    if ((kind === 'theft' || kind === 'carjack') && this.trail.clean) return; // the search does not know about this one yet
    if (instant || copNear || this.wanted.stars > 0) this.report(kind);
    else if (seers > 0) {
      if (!this.reports.length) this.onToast('Witness', just ? 'Someone saw you hit them, but not who started it. They are calling the police.' : 'Someone saw that and is calling the police. Get out of here.', 'warning');
      this.reports.push({ t: 4.5, kind });
    }
    if (p.indoors === 'none') this.host.panic(p.x, p.z, 34);
  }

  /** Did you just change cars, and did anyone who matters see it? */
  private noteRide(): void {
    const p = this.host.player();
    if (p.ride === this.trail.ride) return;
    const on = this.wanted.stars > 0, view = on ? this.eyes() : Infinity;
    const r = this.trail.swap(p.ride, p.rideName, on, view < Infinity || this.tracked > 0);
    if (r === 'clean') {
      this.seen = false;
      if (p.ride !== 'foot') this.onToast('Nobody saw that', `They are still looking for ${this.trail.knownName === 'on foot' ? 'someone on foot' : `the ${this.trail.knownName}`}. Drive like a normal person and keep your distance.`, 'success');
    } else if (r === 'watched') this.onToast('They saw the swap', `Every unit is now looking for ${p.rideName === 'on foot' ? 'you on foot' : `the ${p.rideName}`}.`, 'error');
    else if (r === 'hot') this.onToast('They know this one', p.rideName === 'on foot' ? 'Your description is out. Find a car nobody is looking for.' : `The ${p.rideName} is already on their list.`, 'warning');
  }

  private report(kind: CrimeKind): void {
    const p = this.host.player();
    const up = this.wanted.add(kind);
    this.last = { x: p.x, z: p.z };
    if (this.wanted.stars > 0) this.trail.describe();
    if (this.wanted.stars > 0) this.tracked = Math.max(this.tracked, up > 0 ? 9 + this.wanted.stars : 4);
    if (up > 0) {
      this.onToast(`${'★'.repeat(this.wanted.stars)} WANTED`, `${CRIMES[kind].label}. Break line of sight and get out of the search area.`, 'error');
      this.spawnT = 0;
    }
  }

  clearHeat(): void {
    this.slips = 0;
    this.wanted.clear();
    this.trail.clear();
    this.reports = [];
    this.tips = [];
    this.callOff(false);
    this.boxed = 0;
    this.tracked = 0;
    this.seen = false;
    for (const c of [...this.cars]) this.dropCar(c);
    for (const f of [...this.fighters]) if (f.role === 'cop') this.drop(f);
    if (this.heli) this.heli.visible = false;
    if (this.sirenOn) stopSiren();
    this.sirenOn = false;
  }

  /** Everything back to calm (arrest, hospital). */
  reset(why: string): void {
    if (this.mission) this.fail(why);
    this.guardT = 0;
    this.thief = null;
    this.clearHeat();
    for (const f of [...this.fighters]) this.drop(f);
  }

  // ---------- People ----------
  spawn(role: Role, x: number, z: number, mood: Mood, hp: number, idx = Math.floor(Math.random() * 60), wear?: Uniform): Fighter {
    if (role !== 'civ' && idx % 6 === 4) idx++; // that body carries a shopping bag
    let f = wear ? undefined : this.pool.find((q) => q.role === role && (role !== 'civ' || q.idx === idx));
    if (f) this.pool.splice(this.pool.indexOf(f), 1);
    else {
      const uni = wear ?? (role === 'cop' ? COP : role === 'agent' ? SUIT : role === 'thug' ? { jacket: ['#26262b', '#3b1f1f', '#20302a'][idx % 3], pants: '#1b1d22' } : undefined);
      const h = buildHuman(idx, false, uni);
      this.host.scene.add(h.group);
      f = { h, role, mood, x, z, yaw: 0, hp, t: 0, swing: 0, stagger: 0, atk: 0, phase: Math.random() * 6, vx: 0, vz: 0, grab: 0, tase: 0, home: -1, armed: false, dead: false, gun: null, loot: 0, blow: null, hurt: null, full: hp, up: 0, cover: 0 };
    }
    Object.assign(f, { mood, x, z, one: !!wear, hp, t: 0, swing: 0, stagger: 0, atk: 0.8 + Math.random(), vx: 0, vz: 0, grab: 0, tase: 0, home: -1, armed: false, dead: false, loot: 0, blow: null, hurt: null, full: hp, up: 0, cover: 0, wild: undefined, name: undefined, idx, b: undefined, row: undefined, doll: null, lying: null, lame: 0, bleed: 0, soon: undefined, bout: undefined, began: undefined, why: undefined, told: false, sought: false, tell: null, steer: null });
    this.host.bodies.release(f.h);
    if (role === 'thug') { const t = being(400000 + Math.floor(Math.random() * 5000)).t; f.nerve = t.nerve; f.temper = t.temper; f.said = false; }
    Blood.clean(f.h);
    if (f.gun) f.gun.visible = false;
    f.h.group.visible = true;
    f.h.group.rotation.set(0, f.yaw, 0);
    f.h.group.position.set(x, this.host.ground(x, z), z);
    this.fighters.push(f);
    return f;
  }

  /** An officer on foot within r metres. */
  /** Somebody close by means you harm. */
  get pressed(): boolean { const p = this.host.player(); return this.fighters.some((f) => f.mood === 'fight' && f.role !== 'ally' && f.role !== 'crew' && Math.hypot(f.x - p.x, f.z - p.z) < 16); }
  officers(x: number, z: number, r: number): boolean { return this.fighters.some((f) => f.role === 'cop' && f.mood !== 'down' && Math.hypot(f.x - x, f.z - z) < r); }

  private drop(f: Fighter): void {
    this.host.bodies.release(f.h);
    f.doll = f.lying = null;
    f.h.group.visible = false;
    f.mood = 'gone';
    const i = this.fighters.indexOf(f);
    if (i >= 0) this.fighters.splice(i, 1);
    if (f.one) { this.host.scene.remove(f.h.group); return; }
    this.pool.push(f);
    const spare = this.pool.filter((q) => q.role === 'civ');
    if (spare.length > 12) { this.pool.splice(this.pool.indexOf(spare[0]), 1); this.host.scene.remove(spare[0].h.group); }
  }

  /** Officers who were already out there: posts, patrols and the two on foot. */
  onDuty: { near: (x: number, z: number, r: number) => boolean; eyes: () => Pt[] } = { near: () => false, eyes: () => [] };
  /** One of them comes after you, in the car they were already in. */
  join(at: Pt & { yaw: number }): void { if (this.cars.length < 6) this.addCar(at, at.yaw); }

  /** What they think of you already, and telling them what you just did. */
  feel: (seed: number) => number = () => 0;
  onUpset: (b: Being, by: number) => void = () => {};
  onRing: (f: Fighter) => void = () => {};
  /** Give one of the crowd their name and nature. */
  private known(f: Fighter, who?: number): Fighter {
    if (who === undefined) return f;
    f.b = being(who); f.name = f.b.first; f.wild = swings(f.b, this.feel(who));
    return f;
  }
  /** Somebody in particular, standing here. */
  stranger(x: number, z: number, who: number): Fighter { return this.known(this.spawn('civ', x, z, 'talk', 40, who % 60), who); }
  /** Stop somebody for a word. */
  greet(): Fighter | null {
    const p = this.host.player(), f = this.closest(2.9, (q) => q.role === 'civ' && !!q.b && ['talk', 'cross', 'stroll', 'idle', 'home'].includes(q.mood));
    if (f) { if (f.mood !== 'cross') f.mood = 'talk'; f.t = 0; return f; }
    const t = this.host.takePasser(p.x, p.z, 3.4);
    if (!t) return null;
    const n = this.known(this.spawn('civ', t.x, t.z, 'talk', 34, t.idx), t.who);
    n.yaw = t.ry;
    return n;
  }
  /** Is there anybody to talk to, and do you know them? */
  passer(r = 2.6): { name: string; cross: boolean } | null {
    const p = this.host.player(), f = this.closest(r + 0.3, (q) => q.role === 'civ' && !!q.b && ['talk', 'cross', 'stroll', 'home'].includes(q.mood));
    if (f) return { name: f.mood === 'cross' ? (f.row?.why === 'crash' ? 'the other driver' : f.b!.first) : this.feel(f.b!.seed) ? f.b!.first : '', cross: f.mood === 'cross' };
    const w = this.host.whoNear(p.x, p.z, r);
    return w ? { name: this.feel(w.who) ? being(w.who).first : '', cross: false } : null;
  }
  /** They are taking you somewhere. They wait if you dawdle. */
  lead(f: Fighter, to: Pt, done: () => void): void { f.goal = { path: this.host.route?.(f.x, f.z, to.x, to.z) ?? [to], done, there: false, nag: 5 }; if (!f.goal.path.length) f.goal.path = [to]; f.mood = 'lead'; f.t = 0; }
  remove(f: Fighter): void { if (this.fighters.includes(f)) this.drop(f); }
  private stepLead(f: Fighter, dt: number, d: number): { want: number; speed: number } {
    const g = f.goal!, p = this.host.player(), you = Math.atan2(p.x - f.x, p.z - f.z), n = g.path[0];
    if (n && Math.hypot(n.x - f.x, n.z - f.z) < 0.55) { g.path.shift(); return { want: f.yaw, speed: 1.9 }; }
    if (n && d < 11) return { want: Math.atan2(n.x - f.x, n.z - f.z), speed: d > 6 ? 1.2 : 2.05 };
    if (d > 75) { f.mood = 'stroll'; f.goal = null; f.t = 0; return { want: f.yaw, speed: 0 }; }
    if ((g.nag -= dt) < 0) { g.nag = 9; this.host.say(f.name ?? 'Your friend', n ? KEEP_UP[Math.floor(Math.random() * KEEP_UP.length)] : 'This is me. In you come.'); }
    if (!n && !g.there && d < 4.2 && !p.driving) { g.there = true; g.done(); }
    return { want: you, speed: 0 };
  }
  /** How a conversation ended. */
  settle(f: Fighter, how: 'bye' | 'fight' | 'leave' | 'police' | 'square' | 'slap'): void {
    if (f.mood === 'down' || f.mood === 'gone') return;
    f.t = 0;
    if (how === 'slap') { f.why = 'words'; f.mood = 'slap'; f.blow = null; return; }
    if (how === 'fight') { f.why = f.row ? (f.row.why === 'grudge' ? undefined : f.row.why) : 'words'; f.mood = 'fight'; f.wild = true; f.atk = 0.5; this.host.say(f.name ?? 'Stranger', MAD[Math.floor(Math.random() * MAD.length)]); return; }
    if (how === 'police') { f.mood = 'cross'; f.row ??= { why: 'grudge', cost: 0, shout: 9, kicks: 0, phone: 0, x: f.x, z: f.z, done: () => {} }; f.row.phone = 5; return; }
    if (how === 'bye' && f.mood === 'cross') return; // walking off does not make them less cross
    f.mood = f.row?.why === 'crash' ? 'home' : how === 'leave' ? 'flee' : 'stroll';
    f.yaw += how === 'square' ? 0 : 0.8;
  }
  /** A driver you have hit gets out to talk about it. */
  driverOut(x: number, z: number, who: number, cost: number, done: () => void): Fighter {
    const f = this.known(this.spawn('civ', x, z, 'cross', 40, who % 60), who);
    f.stagger = 1.1;
    f.row = { why: 'crash', cost, shout: 1.6, kicks: 0, phone: 0, x, z, done };
    return f;
  }
  /** Somebody has had enough of you. */
  confront(r: number, why: 'grudge' | 'bump'): boolean {
    const p = this.host.player(), t = this.host.takePasser(p.x, p.z, r);
    if (!t) return false;
    const f = this.known(this.spawn('civ', t.x, t.z, 'cross', 44, t.idx), t.who);
    f.yaw = t.ry; f.row = { why, cost: 0, shout: 0.2, kicks: 0, phone: 0, x: t.x, z: t.z, done: () => {} };
    return true;
  }
  private oldT = 14;
  private bumpT = 0;
  /** Once in a while the person walking past is one who remembers you. */
  private stepOld(dt: number): void {
    this.bumpT = Math.max(0, this.bumpT - dt);
    if ((this.oldT -= dt) > 0) return;
    this.oldT = 5;
    const p = this.host.player();
    if (p.driving || p.indoors !== 'none' || this.wanted.stars || this.fighters.some((f) => f.mood === 'cross' || f.mood === 'fight')) return;
    const w = this.host.whoNear(p.x, p.z, 7);
    if (w && this.feel(w.who) <= -45 && being(w.who).t.nerve > 45) { this.confront(7.5, 'grudge'); this.oldT = 40; }
  }
  /** You walked into somebody. Most people say something; a few have been waiting all day for this. */
  /** Your car and one of theirs have met: this is the way theirs is pushed, how hard, and how much of it was your doing. */
  rammed(c: CopCar, nx: number, nz: number, push: number, into: number, mine: number): void {
    const S = Math.sin(c.yaw), C = Math.cos(c.yaw), by = Math.min(0.5, push * 0.05) * (c.block ? 0.15 : 1);
    if (!this.host.blocked(c.x + nx * by, c.z + nz * by, 1.2)) { c.x += nx * by; c.z += nz * by; }
    c.speed = Math.max(0, c.speed + (nx * S + nz * C) * push); c.yaw += (nx * C - nz * S) * Math.min(0.12, push * 0.012);
    if (this.bumpCd > 0 || into < 2) return;
    this.bumpCd = 1.4;
    if (mine > 7) this.commit('ram_police', true);
  }
  bump(x: number, z: number, hard: boolean): void {
    if (this.bumpT > 0 || !hard) return;
    const w = this.host.whoNear(x, z, 1.2);
    if (!w) return;
    this.bumpT = 5;
    const b = being(w.who);
    this.onUpset(b, -4);
    if (b.t.temper > 72 && b.t.nerve > 48 && this.confront(1.3, 'bump')) return;
    this.host.say(this.feel(w.who) ? b.first : 'Passer-by', (b.t.warmth > 55 ? OOPS : OI)[Math.floor(Math.random() * 4)]);
  }

  private closest(r: number, want: (f: Fighter) => boolean, coneYaw?: number): Fighter | null {
    const p = this.host.player();
    let best: Fighter | null = null;
    let bd = r;
    for (const f of this.fighters) {
      if (!want(f)) continue;
      const dx = f.x - p.x;
      const dz = f.z - p.z;
      const d = Math.hypot(dx, dz);
      if (coneYaw !== undefined && d > 0.8 && Math.abs(wrap(Math.atan2(dx, dz) - coneYaw)) > 1.5) continue;
      if (d < bd) { bd = d; best = f; }
    }
    return best;
  }

  /** Anyone in reach, turning a bystander into someone who can react. */
  private reach(r: number, yaw?: number): Fighter | null {
    const f = this.closest(r, (q) => q.mood !== 'down' && q.mood !== 'held' && q.role !== 'hostage' && q.role !== 'crew' && q.role !== 'ally', yaw);
    if (f) return f;
    const p = this.host.player();
    const t = this.host.takePerson(p.x, p.z, r);
    if (!t) return null;
    const n = this.known(this.spawn('civ', t.x, t.z, 'idle', t.wear ? 55 : 34, t.idx, t.wear), t.who);
    n.yaw = t.ry;
    return n;
  }

  get blocking(): boolean {
    const p = this.host.player();
    return !p.driving && this.host.key('KeyX') && this.punchAnim <= 0;
  }

  /** Throw a punch. Every third one in a row lands heavy. Returns the yaw to face, or null if on cooldown. */
  /** How strong you are, 0 to 100. */
  strength = 0;
  /** A swing at nothing in particular. */
  swing(move: Move): void { const sec = MOVE_SEC[move]; this.punchCd = this.punchAnim = sec; this.mine = { move, t: 0, sec, f: null, done: false, flip: false }; }
  get kicking(): boolean { return this.mine?.move === 'kick'; }
  punch(kick = false): number | null {
    const p = this.host.player();
    if (p.driving || p.indoors !== 'none' || this.punchCd > 0) return null;
    if (!kick) this.combo = this.comboT > 0 ? (this.combo + 1) % COMBO.length : 0;
    const move: Move = kick ? 'kick' : COMBO[this.combo], sec = MOVE_SEC[move];
    this.comboT = sec + 0.8;
    this.punchCd = sec * 0.86 + (move === 'hook' || move === 'upper' || kick ? 0.3 : 0); // big ones leave you open
    this.punchAnim = sec;
    const f = this.closest(2.4, (q) => q.mood !== 'down' && (q.role === 'thug' || q.role === 'cop' || q.mood === 'fight'), p.yaw) ?? this.closest(2.1, (q) => q.mood === 'fight') ?? this.reach(2.2, p.yaw);
    this.mine = { move, t: 0, sec, f, done: false, flip: false };
    playSfx('whoosh');
    return f ? Math.atan2(f.x - p.x, f.z - p.z) : p.yaw;
  }

  /** The moment your fist gets there. People move: it may find nothing. */
  private stepMine(dt: number): void {
    if (this.myHurt && (this.myHurt.t += dt) > 0.5) this.myHurt = null;
    const m = this.mine;
    if (!m) return;
    m.t += dt;
    if (m.t >= m.sec) { this.mine = null; return; }
    if (m.done || m.t < m.sec * IMPACT[m.move]) return;
    m.done = true;
    const f = m.f, p = this.host.player();
    if (!f || f.mood === 'down' || f.mood === 'gone' || Math.hypot(f.x - p.x, f.z - p.z) > FORCE[m.move].reach + 0.35) return;
    const yaw = Math.atan2(f.x - p.x, f.z - p.z), caught = f.loot > 0, q = FORCE[m.move];
    // People who know what they are doing cover up, and then it is their turn
    if (f.mood === 'fight' && f.role !== 'civ' && m.move !== 'hook' && m.move !== 'upper' && m.move !== 'kick' && Math.random() < 0.3) {
      f.cover = 0.55; f.hp -= q.dmg * 0.2; f.atk = Math.min(f.atk, 0.3); f.vx += Math.sin(yaw) * 0.8; f.vz += Math.cos(yaw) * 0.8;
      playSfx('step'); this.host.shake(0.008);
      return;
    }
    this.struck(f, 'fists', q.dmg);
    this.hit(f, q.dmg * punchMult(this.strength), yaw, q.push, m.move);
    this.host.shake(0.012 + q.dmg * 0.0022);
    if (f.role === 'cop') this.commit('hit_officer', true);
    else if (f.role === 'civ' && !caught) { this.commit(f.hp <= 0 ? 'knockout' : 'assault', false, 32, f); if (!f.bout || !fair(f.bout)) this.standUp(f); }
  }
  /** Your body while all this is going on. Returns false when there is nothing to show. */
  pose(h: Human, t: number): boolean {
    if (this.mine) strike(h, this.mine.move, this.mine.t / this.mine.sec, t, this.mine.flip);
    else if (this.blocking) guard(h, t, true);
    else if (this.comboT > 0 || (this.myHurt && this.attackers.size)) guard(h, t);
    else if (!this.myHurt) return false;
    if (this.myHurt) reel(h, this.myHurt.move, this.myHurt.t / 0.5, this.myHurt.side);
    return true;
  }

  /** Now and then somebody decides that this is not going to happen in front of them. */
  private standUp(victim: Fighter): void {
    if (this.shoutCd > 0 || this.fighters.filter((q) => q.mood === 'fight').length > 3) return;
    this.shoutCd = 7;
    const r = Math.random(), p = this.host.player(), who = this.host.whoNear(p.x, p.z, 11);
    if (r > 0.75 || (who && !stepsIn(being(who.who)))) { if (r < 0.8) this.host.say('Bystander', SHOCK[Math.floor(Math.random() * SHOCK.length)]); return; }
    const t = this.host.takePerson(p.x, p.z, 11);
    if (!t) return;
    const n = this.known(this.spawn('civ', t.x, t.z, 'fight', t.wear ? 60 : 44, t.idx, t.wear), t.who);
    n.yaw = t.ry; n.atk = 1.2; n.why = 'stop'; this.open(n, 'you');
    this.host.say('Bystander', BRAVE[Math.floor(Math.random() * BRAVE.length)]);
    void victim;
  }

  /** Not everybody in a gang wants to be in a gang. */
  private breaks(f: Fighter): boolean { return f.role === 'thug' && f.mood === 'fight' && !f.armed && !f.one && f.full <= 60 && (f.nerve ?? 60) < 42; }
  private bolt(f: Fighter): void {
    f.mood = 'flee'; f.t = 0; f.blow = null;
    this.host.say('Gang member', BOLT[Math.floor(Math.random() * BOLT.length)]);
  }
  /** Off their feet. Everything after this is their own weight. */
  private sink(f: Fighter, blow: Blow, was: Move | 'shot' | 'car', vx = 0, vz = 0): void {
    f.mood = 'down'; f.t = 0; f.up = 0; f.blow = f.hurt = null; f.lying = null; f.grab = 0;
    f.dead = blow.dead;
    if (f.bout && f.bout.end !== 'dead') f.bout.end = blow.dead ? 'dead' : f.hp <= 0 ? 'out' : f.bout.end;
    const pace = Math.hypot(f.vx, f.vz) > 0.1 ? 1 : 0;
    f.doll = this.host.bodies.drop(f.h, blow, vx + f.vx * 0.3 * pace, 0, vz + f.vz * 0.3 * pace);
    f.vx *= f.doll ? 0 : 0.35; f.vz *= f.doll ? 0 : 0.35;
    if (f.doll) return;
    choose(f.h, was, blow.yaw, f.yaw, f.x, f.z, (x, z) => !this.host.blocked(x, z, 0.3)); // too many at once: the ones worked out earlier will do
    window.setTimeout(() => { if (f.mood === 'down') playSfx('thud'); }, 540);
  }
  private hit(f: Fighter, dmg: number, yaw: number, push: number, move: Move | null = null, how: 'shot' | 'car' = 'shot', part: Part = 'body', mortal = false, force = 1): void {
    f.hp -= dmg;
    if (f.b) this.onUpset(f.b, move === 'jab' ? -14 : -26);
    const light = move === 'jab' || move === 'cross';
    f.stagger = light ? 0.16 : 0.45;
    f.grab = 0;
    f.atk = Math.max(f.atk, light ? 0.12 : 0.7);
    if (move !== 'jab') f.blow = null; // it is hard to finish a punch you have stopped thinking about
    f.vx += Math.sin(yaw) * push;
    f.vz += Math.cos(yaw) * push;
    const left = f.hp / f.full, side = move === 'hook' ? 1 : Math.random() < 0.5 ? 1 : -1, y = this.host.ground(f.x, f.z);
    if (this.breaks(f) && f.hp > 0 && left < 0.5) this.bolt(f);
    if (move) {
      playSfx(move === 'kick' ? 'kick' : move === 'slap' ? 'slap' : 'punch');
      this.host.shake(move === 'jab' ? 0.02 : move === 'cross' ? 0.04 : 0.07);
      f.hurt = { move, t: 0, side };
      if (move !== 'jab' && move !== 'shove' && move !== 'kick' && move !== 'slap') this.blood.spray(f.x, y + 1.52, f.z, yaw + side * 0.5, dmg / 40);
      if (left < 0.8 && move !== 'kick') this.blood.face(f.h, left <= 0.05 ? 3 : left < 0.45 ? 2 : 1);
    } else {
      const up = part === 'head' ? 1.62 : part.endsWith('Leg') ? 0.6 : part.endsWith('Foot') ? 0.25 : 1.18;
      if (how === 'shot') {
        this.blood.spray(f.x, y + up, f.z, yaw, part === 'head' ? 0.9 : 0.55);
        if (f.hp > 0) { // it does not stop them, but they know about it
          f.hurt = { move: part === 'head' ? 'cross' : up < 1 ? 'kick' : 'hook', t: 0, side: Math.random() < 0.5 ? 1 : -1 };
          if (up < 1) { f.lame = 60; f.bad = part.startsWith('left') ? 1 : -1; }
          else if (part.startsWith('left') && f.armed && Math.random() < 0.6) this.disarm(f);
        }
      }
    }
    if (f.loot > 0 && f.hp <= 14) { const n = f.loot; f.loot = 0; f.hp = 0; this.thief = null; this.onCaughtThief(n); }
    if (f.hp <= 0) {
      if (f.role === 'thug' && f.mood !== 'down') { const q = this.fighters.find((o) => o !== f && this.breaks(o) && (o.nerve ?? 60) < 34 && Math.hypot(o.x - f.x, o.z - f.z) < 12); if (q) this.bolt(q); }
      if (f.role === 'agent' && f.mood !== 'down') this.onAgentDown();
      if (f.mood !== 'down') {
        const p = this.host.player(), v = how === 'car' && !move ? Math.abs(p.speed) : 0;
        this.sink(f, { by: move ? 'blow' : how, part: move ? (move === 'kick' || move === 'shove' ? 'body' : 'head') : part, yaw, force: move ? (move === 'upper' || move === 'hook' ? 1.35 : 1) : force, dead: mortal, facing: f.yaw }, move ?? how);
        f.bleed = how === 'shot' && !move ? (part === 'head' ? 1.3 : part === 'body' ? 1 : 0.55) : v > 13 ? 0.7 : 0;
      }
    } else if (f.role === 'civ' && f.mood !== 'fight') {
      f.mood = f.wild ?? Math.random() < 0.3 ? 'fight' : 'flee';
      f.t = 0;
      if (this.shoutCd <= 0) { this.shoutCd = 5; this.host.say(f.name ?? 'Stranger', f.mood === 'fight' ? MAD[Math.floor(Math.random() * MAD.length)] : SCARED[Math.floor(Math.random() * SCARED.length)]); }
    }
  }

  /** Mug the nearest bystander. They may pay up, run, or swing at you. */
  mug(): boolean {
    const p = this.host.player();
    if (p.driving || p.indoors !== 'none') return false;
    const f = this.reach(2.6);
    if (!f || f.role !== 'civ') return false;
    f.yaw = Math.atan2(p.x - f.x, p.z - f.z);
    f.t = 0;
    if (f.b) this.onUpset(f.b, -50);
    f.why = 'rob'; if (f.bout) { f.bout.first = 'you'; f.bout.cause = 'rob'; } else this.open(f, 'you');
    const r = f.b ? (f.wild ? 0.95 : f.b.t.nerve > 58 ? 0.7 : 0.2) : Math.random();
    if (r < 0.55) {
      this.onLoot(20 + Math.floor(Math.random() * 160), 'Wallet');
      f.mood = 'flee';
    } else if (r < 0.82) {
      f.mood = 'flee';
      this.onToast('They ran', 'No money, and now they are shouting for help.', 'warning');
    } else {
      f.mood = 'fight';
      this.onToast('Wrong target', 'This one fights back.', 'warning');
    }
    this.commit('mugging', false, 32, f);
    return true;
  }

  canMug(): boolean {
    const p = this.host.player();
    return !p.driving && p.indoors === 'none' && (!!this.closest(2.6, (f) => f.role === 'civ' && f.mood !== 'down') || this.host.witnesses(p.x, p.z, 2.4) > 0);
  }

  /** A driver pulled out of their car: most run, some want it back. */
  ejectDriver(x: number, z: number, away?: number): void {
    const f = this.spawn('civ', x, z, Math.random() < 0.25 ? 'fight' : 'flee', 34);
    f.stagger = 0.8; f.why = 'rob'; this.open(f, 'you');
    if (away !== undefined) { f.yaw = away + Math.PI; this.topple(f, 'shove', away, 1.9, Math.random() < 0.25 ? 'fight' : 'flee'); }
  }
  /** Something you threw has come down here. */
  clobber(x: number, z: number, dmg: number, yaw: number): boolean {
    let f = this.fighters.filter((q) => q.mood !== 'down' && Math.hypot(q.x - x, q.z - z) < 0.75)[0];
    if (!f) { const t = this.host.takePasser(x, z, 0.85); if (t) f = this.known(this.spawn('civ', t.x, t.z, 'stroll', 40, t.idx), t.who); }
    if (!f) return false;
    if (f.role === 'ally' || f.role === 'crew') return false;
    if (dmg < 3) { this.host.say(f.name ?? 'Stranger', 'Did you just throw that at me?'); if (f.mood === 'stroll') { f.mood = Math.random() < 0.3 ? 'fight' : 'flee'; f.t = 0; } return true; }
    this.struck(f, 'thrown', dmg);
    this.commit(f.role === 'cop' ? 'hit_officer' : 'assault', f.role === 'cop', 32, f);
    if (dmg > 15 && dmg < f.hp) { f.hp -= dmg; this.topple(f, 'cross', yaw, 1.4, f.role === 'cop' || Math.random() < 0.4 ? 'fight' : 'flee'); playSfx('punch'); } else this.hit(f, dmg, yaw, 1.5, 'cross');
    return true;
  }
  /** Put on the floor but not out of it: back up in a few seconds, and in this mood. */
  private topple(f: Fighter, move: Move, yaw: number, push: number, then: 'fight' | 'flee'): void {
    f.vx += Math.sin(yaw) * push; f.vz += Math.cos(yaw) * push;
    this.sink(f, { by: move === 'shove' ? 'thrown' : 'blow', part: 'body', yaw, force: 0.9, dead: false, facing: f.yaw }, move, Math.sin(yaw) * push * 0.7, Math.cos(yaw) * push * 0.7);
    f.soon = then;
  }
  /** The gun goes one way and the hand goes the other. */
  private disarm(f: Fighter, calm = false): void {
    if (calm && !f.armed) return;
    f.armed = false; if (f.gun) f.gun.visible = false;
    if (calm) return;
    playSfx('clatter');
    if (f.role === 'thug') this.host.say('Gang member', 'My hand! MY HAND!');
  }

  /** Your car and somebody in front of it. Slowly it is a shove; at speed it is their legs, your bonnet and your windscreen. */
  runOver(): void {
    const p = this.host.player(), v = Math.abs(p.speed);
    if (!p.driving || v < 2.2) return;
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw), back = p.speed < 0;
    const met = (x: number, z: number): boolean => { const dx = x - p.x, dz = z - p.z, a = (dx * s + dz * c) * (back ? -1 : 1), l = Math.abs(dx * c - dz * s); return l < 1.22 && a > -1 && a < 2.95 + v * 0.02; };
    let f = this.fighters.find((q) => q.mood !== 'down' && q.role !== 'hostage' && q.role !== 'crew' && q.role !== 'ally' && q.h.group.visible && met(q.x, q.z)) ?? null;
    if (!f) {
      const w = this.host.crowdAt(met), t = w && this.host.takePerson(w.x, w.z, 0.5);
      if (!t) return;
      f = this.known(this.spawn('civ', t.x, t.z, 'idle', t.wear ? 55 : 34, t.idx, t.wear), t.who); f.yaw = t.ry;
    }
    const yaw = back ? p.yaw + Math.PI : p.yaw, cop = f.role === 'cop';
    if (v < 5) { // nudged off their feet
      if (cop) return;
      this.struck(f, 'car', v * 2);
      f.hp -= v * 2; if (f.b) this.onUpset(f.b, -20);
      this.topple(f, 'shove', yaw, v * 0.5, f.wild ? 'fight' : 'flee');
      this.commit('hit_ped', false, 32, f);
      return;
    }
    this.struck(f, 'car', 40);
    this.hit(f, 200, yaw, 0, null, 'car', 'body', !cop && v > 12 && Math.random() < (v - 10) / 13);
    this.host.struck(f.x, f.z, v);
    this.commit(cop ? 'hit_officer' : 'hit_ped', cop, 32, f);
  }

  /** Only two people swing at you at once; the rest hang back and circle, so a group fight stays readable. */
  private attackers = new Set<Fighter>();
  private pickAttackers(): void {
    const p = this.host.player();
    const d = (f: Fighter): number => Math.hypot(f.x - p.x, f.z - p.z) - (this.attackers.has(f) ? 1 : 0);
    const l = this.fighters.filter((f) => f.mood === 'fight' && f.role !== 'cop').sort((a, b) => d(a) - d(b));
    this.attackers = new Set(l.slice(0, 2));
    for (let i = 0; i < this.fighters.length; i++) for (let j = i + 1; j < this.fighters.length; j++) {
      const a = this.fighters[i], b = this.fighters[j];
      if (a.mood === 'down' || b.mood === 'down' || !a.h.group.visible || !b.h.group.visible) continue;
      const dx = a.x - b.x, dz = a.z - b.z, q = Math.hypot(dx, dz);
      if (q > 0.95) continue;
      const ux = q > 0.01 ? dx / q : Math.sin(i), uz = q > 0.01 ? dz / q : Math.cos(i), k = (0.95 - q) * 0.3;
      a.x += ux * k; a.z += uz * k; b.x -= ux * k; b.z -= uz * k;
    }
  }

  // ---------- Who started it ----------
  /** When somebody last threw a punch, either way. */
  fightT = -99;
  /** A record is opened the moment the first blow is thrown, by whoever threw it. */
  private open(f: Fighter, first: First): Fight {
    const p = this.host.player(), near = this.host.faces?.(20) ?? [];
    const saw = Math.min(6, this.host.witnesses(p.x, p.z, 20) + this.fighters.filter((q) => q !== f && q.role === 'civ' && !q.bout && q.mood !== 'down' && Math.hypot(q.x - p.x, q.z - p.z) < 20).length);
    if (first !== 'you' && !f.why && f.role === 'thug' && this.mission) f.why = 'job';
    f.began = { x: p.x, z: p.z, t: this.time, back: false };
    this.fightT = this.time;
    return f.bout = newFight({
      who: f.b?.name ?? (f.role === 'thug' ? 'a gang member' : f.role === 'agent' ? 'somebody in a black suit' : 'a stranger'), seed: f.b?.seed, gang: f.role === 'thug', hot: (f.b?.t.temper ?? 0) > 66,
      first, cause: f.why, saw, seen: near.filter((n) => n !== f.b?.seed).slice(0, 3), cam: Math.random() < 0.3, cop: this.onDuty.near(p.x, p.z, 30) || this.officers(p.x, p.z, 30),
    });
  }
  /** They have swung at you, or shot at you. */
  private swung(f: Fighter, dmg: number, how: 'fists' | 'gun'): void {
    const p = this.host.player(), b = f.bout ?? this.open(f, 'them'), t = f.began!;
    if (how === 'gun') b.theirs = 'gun';
    b.took = Math.round((b.took + dmg) * 10) / 10;
    b.foes = Math.max(b.foes, this.fighters.filter((q) => q.mood === 'fight' && (q.role === 'thug' || q.role === 'civ') && Math.hypot(q.x - p.x, q.z - p.z) < (q.armed ? 34 : 14)).length);
    if (!b.gave && Math.hypot(p.x - t.x, p.z - t.z) > 6) b.back = true;
    this.fightT = this.time;
    if (b.first === 'them' && f.mood !== 'slap') this.accuse(f);
  }
  /** Your side of it: this one is about to be on the wrong end of you. */
  private struck(f: Fighter, how: Force, dmg: number): void {
    if (f.role === 'cop' || f.loot > 0) return;
    // In a gang it does not matter which of them swung first
    const lead = f.role === 'thug' && this.fighters.some((q) => q !== f && q.role === 'thug' && q.bout?.first === 'them' && Math.hypot(q.x - f.x, q.z - f.z) < 30);
    const b = f.bout ?? this.open(f, lead ? 'them' : f.mood === 'fight' ? 'near' : 'you');
    b.yours = harder(how, b.yours); b.gave = Math.round(b.gave + dmg);
    if (f.mood === 'flee' || f.mood === 'held' || f.mood === 'down') b.after++;
    this.fightT = this.time;
  }

  // ---------- Telling on somebody else ----------
  private tips: { t: number; f: Fighter; by: string }[] = [];
  private hunt: Hunt | null = null;
  /** The police are on their way for somebody, or already here for them. */
  get hunting(): string { return this.hunt?.st ?? (this.tips.length ? 'rung' : ''); }
  /** People saw them go for you. One of them has a phone, and it is not you they are ringing about. */
  private accuse(f: Fighter): void {
    const b = f.bout;
    if (f.role === 'agent') { f.told = true; return; } // everybody saw it, and everybody has decided that they did not
    if (f.told || !b || b.first === 'you' || b.cause === 'job' || this.mission || this.wanted.stars > 0 || !(b.saw > 0 || b.cop)) return;
    f.told = true;
    if (this.hunt && this.hunt.st !== 'leave') { if (this.hunt.list.length < 4) this.hunt.list.push(f); return; }
    if (this.tips.length || this.fighters.some((q) => q.mood === 'tell')) { this.tips.push({ t: 8, f, by: '' }); return; }
    if (b.cop) { this.tips.push({ t: 2, f, by: 'An officer' }); this.onToast('An officer saw that', 'They know who started it, and it was not you.', 'success'); return; }
    const p = this.host.player();
    for (const r of [9, 16, 24]) {
      const t = this.host.takePasser(p.x, p.z, r);
      if (!t) continue;
      const n = this.known(this.spawn('civ', t.x, t.z, 'tell', 34, t.idx), t.who);
      n.yaw = t.ry; n.tell = { about: f, t: 4.5 };
      this.host.say(n.name ?? 'Bystander', TELL[Math.floor(Math.random() * TELL.length)]);
      this.onToast('Somebody saw who started it', `${n.name ?? 'A passer-by'} is ringing the police. About them, not about you.`, 'success');
      return;
    }
    this.tips.push({ t: 7, f, by: 'Somebody at a window' });
    this.onToast('Somebody saw who started it', 'A window has opened, and there is a phone in it. They are ringing about them, not about you.', 'success');
  }
  private stepTips(dt: number): void {
    for (const q of [...this.tips]) {
      if ((q.t -= dt) > 0) continue;
      this.tips.splice(this.tips.indexOf(q), 1);
      if (!this.fighters.includes(q.f) || q.f.dead || this.wanted.stars > 0) continue;
      if (this.hunt) this.hunt.list.push(q.f);
      else this.hunt = { list: [q.f], by: q.by, saw: q.f.bout?.saw ?? 1, car: null, men: [], got: null, st: 'wait', t: 0, n: 0 };
    }
  }
  /** You are the one they want now, or it is over. The officers who came for somebody else are the nearest there are. */
  private callOff(turn: boolean): void {
    const h = this.hunt;
    if (!h) return;
    this.hunt = null;
    for (const f of h.list) { f.sought = false; f.steer = null; if (f.mood === 'held') { f.mood = 'flee'; f.t = 0; } }
    for (const f of h.men) if (this.fighters.includes(f)) { f.steer = null; if (turn) { f.mood = 'fight'; f.t = 0; } else this.drop(f); }
    if (h.car) { if (turn) { h.car.out = h.men.length > 0; this.cars.push(h.car); } else { h.car.group.visible = false; this.carPool.push(h.car); } }
  }
  private taken(f: Fighter): void {
    const h = this.hunt!, b = f.bout;
    if (b) b.nabbed = true;
    h.n++;
    h.list = h.list.filter((q) => q !== f);
    this.onNabbed({ name: f.b?.name ?? (f.role === 'thug' ? 'a gang member' : 'the person who attacked you'), seed: f.b?.seed, gang: f.role === 'thug', hurt: b?.took ?? 0, saw: b?.saw ?? h.saw, by: h.by });
  }
  /** One car, two officers, and somebody else's bad day. */
  private stepHunt(dt: number): void {
    this.stepTips(dt);
    const h = this.hunt;
    if (!h) return;
    if (this.wanted.stars > 0) return this.callOff(true);
    const p = this.host.player(), c = h.car;
    h.t += dt;
    h.list = h.list.filter((f) => this.fighters.includes(f) && !f.dead);
    const from = h.men[0] ?? c ?? p, far = (f: Pt): number => Math.hypot(f.x - from.x, f.z - from.z);
    const f = h.got ?? h.list.sort((a, b) => far(a) - far(b))[0] ?? null;
    if (f && Math.hypot(f.x - p.x, f.z - p.z) > 150) { this.taken(f); h.got = null; return this.callOff(false); } // you left them to it
    if (!f && h.st !== 'leave') { h.st = 'leave'; h.t = 0; }
    const lit = (on: boolean): void => { if (!c) return; const k = on && Math.floor(this.time * 7) % 2 === 0; c.lights[0].color.setRGB(k ? 6 : 0.2, k ? 0.2 : 0.02, 0.05); c.lights[1].color.setRGB(0.05, 0.1, k || !on ? 0.25 : 7); };
    lit(h.st !== 'leave');
    if (h.st === 'wait') {
      if (h.t < 3) return;
      const at = this.hiddenSpot(f!, 85) ?? this.hiddenSpot(f!, 55);
      if (!at) { h.t = 1; return; }
      h.car = this.addCar(at, Math.atan2(f!.x - at.x, f!.z - at.z));
      this.cars.splice(this.cars.indexOf(h.car), 1); // not one of yours
      h.st = 'drive'; h.t = 0;
      return;
    }
    if (!c) { h.st = 'wait'; h.t = 0; return; }
    if (h.st === 'drive') {
      this.driveTo(c, f!, 21, dt);
      const d = Math.hypot(f!.x - c.x, f!.z - c.z);
      if (h.t > 22 && d > 26) { const n = this.hiddenSpot(f!, 34); if (n) { c.x = n.x; c.z = n.z; c.speed = 8; c.route = []; } h.t = 12; }
      if (d > 15 && !(h.t > 9 && d < 26 && c.speed < 2)) return;
      h.st = 'foot'; h.t = 0; c.out = true;
      for (const s of [1, -1]) { const m = this.spawn('cop', c.x + Math.cos(c.yaw) * 1.7 * s, c.z - Math.sin(c.yaw) * 1.7 * s, 'duty', 42); m.yaw = c.yaw; h.men.push(m); }
      this.host.say('Officer', STAY[Math.floor(Math.random() * STAY.length)]);
      for (const q of this.fighters) if (h.list.includes(q) || (q.role === 'thug' && q.mood === 'fight')) { q.told = true; if (q.mood === 'fight') { q.mood = 'flee'; q.t = 0; q.blow = null; } q.sought = h.list.includes(q); }
      return;
    }
    this.park(c, dt);
    h.men = h.men.filter((m) => this.fighters.includes(m));
    const lead = h.men[0], mate = h.men[1];
    if (h.st === 'foot') {
      for (const [i, m] of h.men.entries()) { const w = this.way(m, f!, dt); m.steer = { x: w.x + (i ? 0.9 : 0), z: w.z, speed: far(f!) > 1.3 ? 6.6 : 0 }; }
      if (f!.mood === 'down') { if (!f!.soon && Math.hypot(lead.x - f!.x, lead.z - f!.z) < 2.6) { f!.soon = 'flee'; f!.hp = Math.max(f!.hp, 16); f!.t = Math.min(f!.t, 1); } }
      else if (h.men.some((m) => m.mood === 'duty' && Math.hypot(m.x - f!.x, m.z - f!.z) < 1.45)) {
        h.got = f!; f!.mood = 'held'; f!.blow = null; f!.steer = null; f!.lame = 0; h.st = 'cuff'; h.t = 0;
        this.disarm(f!, true); playSfx('clatter');
        this.host.say(f!.name ?? (f!.role === 'thug' ? 'Gang member' : 'Stranger'), CAUGHT[Math.floor(Math.random() * CAUGHT.length)]);
      } else if (h.t > 26) { this.onToast('They got away', 'The police lost them. Somebody has given them a description, all the same.', 'info'); h.list = h.list.filter((q) => q !== f); h.t = 0; }
      return;
    }
    if (h.st === 'cuff') {
      for (const [i, m] of h.men.entries()) m.steer = { x: f!.x - Math.sin(f!.yaw) * 0.75 + (i ? 1.1 : 0), z: f!.z - Math.cos(f!.yaw) * 0.75, speed: 1.4 };
      if (h.t > 2) { h.st = 'walk'; h.t = 0; }
      return;
    }
    if (h.st === 'walk') {
      const door = { x: c.x + Math.cos(c.yaw) * 1.5 - Math.sin(c.yaw) * 0.8, z: c.z - Math.sin(c.yaw) * 1.5 - Math.cos(c.yaw) * 0.8 }, w = this.way(f!, door, dt);
      f!.steer = { x: w.x, z: w.z, speed: 1.9 };
      if (lead) lead.steer = { x: f!.x - Math.sin(f!.yaw) * 0.8 + Math.cos(f!.yaw) * 0.35, z: f!.z - Math.cos(f!.yaw) * 0.8 - Math.sin(f!.yaw) * 0.35, speed: 2.3 };
      if (mate) mate.steer = { x: c.x - Math.cos(c.yaw) * 1.7, z: c.z + Math.sin(c.yaw) * 1.7, speed: 3 };
      if (Math.hypot(f!.x - door.x, f!.z - door.z) > 1.3 && h.t < 28) return;
      this.taken(f!); this.drop(f!); h.got = null; playSfx('thud');
      const more = h.n < 2 && h.list.some((q) => Math.hypot(q.x - c.x, q.z - c.z) < 45);
      h.st = more ? 'foot' : 'leave'; h.t = 0;
      return;
    }
    // Everybody back in the car
    for (const m of [...h.men]) { const q = this.way(m, c, dt); m.steer = { x: q.x, z: q.z, speed: 3.4 }; if (Math.hypot(m.x - c.x, m.z - c.z) < 2.3 || h.t > 12) { h.men.splice(h.men.indexOf(m), 1); this.drop(m); } }
    if (h.men.length) return;
    c.out = false;
    c.wander ??= nearestRoad({ x: c.x + Math.sin(c.yaw) * 260, z: c.z + Math.cos(c.yaw) * 260 });
    this.driveTo(c, c.wander, 13, dt);
    if (Math.hypot(c.x - p.x, c.z - p.z) > 140 || h.t > 50) this.callOff(false);
  }
  /** On foot, round whatever is in the way. */
  private paths = new Map<Fighter, { p: Pt[]; t: number }>();
  private way(m: Fighter, to: Pt, dt: number): Pt {
    if (this.host.lineClear(m.x, m.z, to.x, to.z, 0.7)) { this.paths.delete(m); return to; }
    let q = this.paths.get(m);
    if (!q || (q.t -= dt) <= 0) { if (this.paths.size > 12) this.paths.clear(); q = { p: this.host.route?.(m.x, m.z, to.x, to.z) ?? [], t: 1.2 }; this.paths.set(m, q); }
    while (q.p.length > 1 && Math.hypot(q.p[0].x - m.x, q.p[0].z - m.z) < 0.8) q.p.shift();
    return q.p[0] ?? to;
  }
  private park(c: CopCar, dt: number): void { c.speed *= Math.pow(0.02, dt); this.place(c, dt); }
  private place(c: CopCar, dt: number): void {
    c.group.position.set(c.x, 0.05, c.z); c.group.rotation.y = c.yaw;
    const rig = c.group.userData.car as CarRig | undefined;
    if (rig) { rig.driver.visible = !c.out; rig.drive.uSpin.value += (c.speed * dt) / 0.35; rig.brakes.visible = c.speed < 0.5; }
  }
  /** Along the streets to somewhere, stopping short of anybody in front. */
  private driveTo(c: CopCar, goal: Pt, top: number, dt: number): void {
    const p = this.host.player(), dist = Math.hypot(goal.x - c.x, goal.z - c.z), direct = dist < 45 && this.host.lineClear(c.x, c.z, goal.x, goal.z, 0.8);
    if ((c.rethink -= dt) <= 0) { c.rethink = 1.1; c.route = direct ? [goal] : roadRoute(c, goal); }
    while (c.route.length > 1 && Math.hypot(c.route[0].x - c.x, c.route[0].z - c.z) < 9) c.route.shift();
    const w = direct ? goal : c.route[0] ?? goal, turn = wrap(Math.atan2(w.x - c.x, w.z - c.z) - c.yaw), wd = Math.hypot(w.x - c.x, w.z - c.z);
    if (Math.abs(turn) > 0.5) top = Math.min(top, 9);
    if (!direct && wd < 26 && c.route.length > 1) top = Math.min(top, 13);
    top = Math.min(top, Math.max(0, (dist - 9) * 1.4));
    for (const q of [p, ...this.fighters.filter((o) => o.mood !== 'down')]) { const dx = q.x - c.x, dz = q.z - c.z, a = dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw), l = Math.abs(dx * Math.cos(c.yaw) - dz * Math.sin(c.yaw)); if (a > 0 && a < 14 && l < 1.9) top = Math.min(top, Math.max(0, (a - 4.5) * 1.6)); }
    c.speed += Math.max(-30 * dt, Math.min(12 * dt, top - c.speed));
    c.yaw += Math.max(-2.7 * dt, Math.min(2.7 * dt, turn)) * Math.min(1, c.speed / 5);
    const nx = c.x + Math.sin(c.yaw) * c.speed * dt, nz = c.z + Math.cos(c.yaw) * c.speed * dt, inside = this.host.blocked(c.x, c.z, 1.2);
    let bad = false;
    if (inside || !this.host.blocked(nx, c.z, 1.2)) c.x = nx; else bad = true;
    if (inside || !this.host.blocked(c.x, nz, 1.2)) c.z = nz; else bad = true;
    if (bad) c.speed *= Math.pow(0.1, dt);
    this.place(c, dt);
  }

  private stepFighter(f: Fighter, dt: number): void {
    const p = this.host.player();
    f.t += dt;
    f.stagger = Math.max(0, f.stagger - dt);
    const g = f.h.group;
    const dx = p.x - f.x;
    const dz = p.z - f.z;
    const d = Math.hypot(dx, dz) || 0.001;
    let speed = 0;
    let want = f.yaw;

    if (f.mood === 'down') {
      if (f.doll) f.doll.hips(HIP);
      if (f.bleed && f.t > 0.9 && (!f.doll || f.doll.down > 0.3)) { const size = f.bleed; f.bleed = 0; const at = f.doll ? f.doll.spot(f.doll.way.wound === undefined ? 1 : 0, HIP) : HIP.set(f.x, 0, f.z); this.blood.pool(at.x, at.z, this.host.ground(at.x, at.z), size); }
      if (f.dead) { const old = this.fighters.length > 16 && f === this.fighters.find((q) => q.dead && q.t > 12); if (f.t > 90 && d > 22 || f.t > 240 || old) return this.drop(f); } // the street does not fill up
      else if (f.t > (f.soon ? 2.1 : f.role === 'cop' ? 11 : 16) && (!f.doll || f.doll.settled || f.doll.t > 24)) {
        if (f.soon || f.role === 'civ' || f.role === 'cop' || f.role === 'agent') {
          if (f.doll) { // from wherever they have ended up, and whichever way round
            const q = f.doll; q.hips(HIP); f.x = HIP.x; f.z = HIP.z; f.yaw = q.heading();
            g.position.set(f.x, this.host.ground(f.x, f.z), f.z); g.rotation.set(0, f.yaw, 0); q.write();
            f.lying = restPose(f.h); f.doll = null; this.host.bodies.release(f.h); f.up = 1e-4;
          } else if (!f.up) { const q = restAt(f.h, f.x, f.z, f.yaw); f.x = q.x; f.z = q.z; } if ((f.up += dt / 1.9) >= 1) { f.up = 0; f.mood = f.soon ?? (f.role === 'cop' || f.role === 'agent' ? 'fight' : 'flee'); if (!f.soon) f.hp = 30; f.soon = undefined; f.t = 0; f.lying = null; } }
        else if (d > 40) return this.drop(f);
      }
    } else {
      g.rotation.x += (0 - g.rotation.x) * Math.min(1, dt * 6);
      if (this.truce && f.mood === 'fight') { want = Math.atan2(dx, dz); speed = 0; f.atk = Math.max(f.atk, 1); }
      else if (f.stagger > 0) speed = 0;
      else if (f.mood === 'duty' || (f.mood === 'held' && f.steer)) { const q = f.steer; if (q) { const l = Math.hypot(q.x - f.x, q.z - f.z); if (l > 0.25) { want = Math.atan2(q.x - f.x, q.z - f.z); speed = Math.min(q.speed, l * 5); } } }
      else if (f.mood === 'tell') { // one hand over the other ear
        want = Math.atan2(dx, dz) + 0.6;
        const q = f.tell;
        if (!q || this.wanted.stars > 0 || !this.fighters.includes(q.about)) { f.mood = 'stroll'; f.t = 0; f.tell = null; }
        else if ((q.t -= dt) <= 0) { this.tips.push({ t: 0.1, f: q.about, by: f.name ?? 'A passer-by' }); f.tell = null; f.mood = 'stroll'; f.t = 0; }
      }
      else if (f.mood === 'talk') { want = Math.atan2(dx, dz); if (d > 6) { f.mood = 'stroll'; f.t = 0; } }
      else if (f.mood === 'lead' && f.goal) { const q = this.stepLead(f, dt, d); want = q.want; speed = q.speed; }
      else if (f.mood === 'walk') { // somewhere to be, and not looking round much
        const n = f.goal?.path[0];
        if (!n) { if (f.goal && !f.goal.there) { f.goal.there = true; f.goal.done(); } speed = 0; }
        else if (Math.hypot(n.x - f.x, n.z - f.z) < 0.6) f.goal!.path.shift();
        else { // round a lamp post one way, then the other, and in the end straight past it
          want = Math.atan2(n.x - f.x, n.z - f.z); speed = f.pace ?? 1.7;
          const went = Math.hypot(f.x - (f.wasX ?? f.x), f.z - (f.wasZ ?? f.z)); f.wasX = f.x; f.wasZ = f.z;
          f.jam = Math.max(0, (f.jam ?? 0) + (went < speed * dt * 0.45 ? dt : -dt * 0.35));
          if (f.jam > 0.35) want += (Math.floor(f.jam / 1.1) % 2 ? -1 : 1) * (Math.floor(f.phase * 0.01) % 2 ? 1 : -1) * 1.25;
          if (f.jam > 5) { f.jam = 1; f.thru = 2.4; }
          if (f.thru && f.thru > 0) { f.thru -= dt; f.jam = Math.min(f.jam, 0.3); const k = Math.min(1, (speed * dt) / Math.max(0.01, Math.hypot(n.x - f.x, n.z - f.z))); f.x += (n.x - f.x) * k; f.z += (n.z - f.z) * k; want = Math.atan2(n.x - f.x, n.z - f.z); }
        }
      }
      else if (f.mood === 'shadow') { // always the same distance behind you, always looking at something else
        const gap = 15;
        want = Math.atan2(dx, dz);
        speed = p.driving || p.indoors !== 'none' ? 0 : d > gap + 3 ? Math.min(6.2, 1.4 + (d - gap) * 0.35) : 0;
        if (d < gap - 3 && d > 5) want += Math.PI * 0.55;
        if (d > 95) return this.drop(f);
      }
      else if (f.mood === 'slap') { // two steps, one hand
        want = Math.atan2(dx, dz); speed = d > 1.15 && !f.blow ? 3.4 : 0;
        if (p.driving || p.indoors !== 'none' || f.t > 6) { f.mood = 'stroll'; f.t = 0; }
        else if (!f.blow && d <= 1.3) { if (f.swing > 0) { f.mood = 'stroll'; f.swing = 0; f.t = 0; f.yaw += Math.PI * 0.9; } else { f.swing = 9; f.blow = { move: 'slap', t: 0, done: false, flip: Math.random() < 0.3 }; playSfx('whoosh'); } }
      }
      else if (f.mood === 'stroll') { want = f.yaw + Math.sin(f.t * 0.5 + f.phase * 0.01) * 0.2; speed = 1.5; if ((f.t > 5 && d > 26) || d > 60) return this.drop(f); }
      else if (f.mood === 'cross' || f.mood === 'home') { const q = this.stepRow(f, dt, d); if (!q) return; want = q.want; speed = q.speed; }
      else if (f.mood === 'flee') {
        want = Math.atan2(-dx, -dz) + Math.sin(f.phase + f.t * 0.7) * 0.5;
        speed = f.loot ? 5.7 : f.sought ? 4.7 : 6.2; // a thief runs a little slower than you sprint, and somebody in a fight has no breath left
        if (f.sought) { if (d > 170) return this.drop(f); } else if (f.t > (f.loot ? 26 : 14) || d > (f.loot ? 70 : 90)) { if (f === this.thief) { this.thief = null; if (f.loot) this.onThiefGone(f.loot); } return this.drop(f); }
      } else if (f.mood === 'follow' && f === this.thief) {
        want = Math.atan2(dx, dz);
        speed = d > 6 ? 3.1 : 2.2;
        if (p.driving || p.indoors !== 'none' || f.t > 30) { this.thief = null; return this.drop(f); }
        if (d < 1.1) { f.loot = this.onPickpocket(); f.mood = 'flee'; f.t = 0; if (!f.loot) this.thief = null; }
      } else if (f.mood === 'follow') {
        const duty = f.role === 'ally' ? this.stepAlly(f, dt) : null;
        want = duty?.want ?? Math.atan2(dx, dz);
        speed = duty ? duty.speed : d > 2.4 ? Math.min(8.5, 3 + d) : 0;
        g.visible = !p.driving || d > 4.5;
        if (p.driving) speed = 9.5;
        if (p.driving && d < 5) { f.x = p.x; f.z = p.z; speed = 0; }
      } else if (f.mood === 'fight') {
        want = Math.atan2(dx, dz);
        if (f.role === 'thug' && !f.said && d < 9) { f.said = true; if (Math.random() < 0.6) { const l = (f.nerve ?? 50) < 42 ? THUG_SHY : (f.temper ?? 50) > 60 ? THUG_MAD : THUG_DRY; this.host.say('Gang member', l[Math.floor(Math.random() * l.length)]); } }
        if (f.role === 'agent' && !f.said && d < 14) { f.said = true; if (Math.random() < 0.55) this.host.say('An agent', AGENT_SAYS[Math.floor(Math.random() * AGENT_SAYS.length)]); }
        const top = f.role === 'cop' ? 7.4 : f.role === 'agent' ? 6.7 : 5.2;
        if (f.role === 'thug' && d > (f.armed ? 90 : 34)) speed = 0;
        else if (f.role === 'civ' && d > 30) { f.mood = 'flee'; f.t = 0; }
        else if (f.role !== 'cop' && f.role !== 'agent' && !f.armed && !this.attackers.has(f)) { // waiting their turn: orbit at arm's length plus a step
          speed = d > 3.6 ? top : 1.3;
          if (d <= 3.6) want += d < 2.6 ? Math.PI : (Math.sin(f.phase * 0.01 + f.hp) > 0 ? 1.4 : -1.4);
        } else speed = d > 1.25 ? top : 0;
        if (f.role === 'agent') { // they would rather have you than hurt you, but they are not sentimental about it
          const shy = f.armed && d > 5 && d < 26 && !p.driving;
          f.atk -= dt;
          if (shy && f.atk <= 0 && this.host.lineClear(f.x, f.z, p.x, p.z, 1.3)) { f.atk = 1.9 + Math.random() * 1.5; this.shootAt(f, d, 6, 'an agent'); }
          if (p.indoors !== 'none') { f.grab = 0; speed = 0; }
          else if (d < (p.driving ? 3.1 : 1.7) && Math.abs(p.speed) < 3) f.grab += dt; else f.grab = Math.max(0, f.grab - dt * 1.4);
          if (f.grab > (p.driving ? 2.2 : 1.9)) { f.grab = 0; return this.onTaken(); }
        } else if (f.armed && f.role === 'thug' && d < 30) { // keep a distance and shoot
          speed = d > 15 ? top : d < 6 ? 3 : 0;
          if (d < 6) want += Math.PI;
          f.atk -= dt;
          if (f.atk <= 0 && this.host.lineClear(f.x, f.z, p.x, p.z, 1.3)) { f.atk = 1.5 + Math.random() * 1.3; this.shootAt(f, d, 7, 'a gang member'); }
        } else if (f.role === 'cop' && !this.trail.clean && this.wanted.stars >= 4 && d > 6 && d < 32) {
          f.atk -= dt;
          if (f.atk <= 0 && this.host.lineClear(f.x, f.z, p.x, p.z, 1.3)) { f.atk = 2 + Math.random() * 1.4; this.shootAt(f, d, 5, 'a rubber round'); }
        }
        if (f.role === 'cop' && this.trail.clean) { // working the last place they saw you
          const lx = this.last.x + Math.sin(f.phase * 0.05) * 9 - f.x, lz = this.last.z + Math.cos(f.phase * 0.05) * 9 - f.z;
          want = Math.atan2(lx, lz);
          speed = Math.hypot(lx, lz) > 2 ? 2.6 : 0;
          f.grab = 0;
        } else if (f.role === 'cop') this.copHands(f, d, dt);
        else if (!p.driving && f.role !== 'agent' && !f.armed && d < 1.6 && this.attackers.has(f)) {
          f.atk -= dt;
          if (f.atk <= 0) {
            f.atk = (1.15 + Math.random() * 0.9) * (1.3 - (f.temper ?? 50) / 170);
            const r = Math.random();
            f.blow = { move: r < 0.4 ? 'jab' : r < 0.7 ? 'cross' : r < 0.9 ? 'hook' : 'upper', t: 0, done: false, flip: Math.random() < 0.25 };
            playSfx('whoosh');
          }
        }
      } else if (f.role === 'thug' && d < 13 && !p.driving) {
        for (const q of this.fighters) if (q.role === 'thug' && q.mood === 'idle') { q.mood = 'fight'; q.t = 0; }
      }
    }

    if (f.hurt && (f.hurt.t += dt) > 0.5) f.hurt = null;
    if (f.blow) { // you can see it coming: get back, or get your hands up
      const b = f.blow, sec = MOVE_SEC[b.move] * 1.35;
      b.t += dt;
      speed *= 0.3;
      if (!b.done && b.t >= sec * IMPACT[b.move]) {
        b.done = true;
        if (f.role !== 'cop') this.swung(f, 0, 'fists');
        if (d < FORCE[b.move].reach && !p.driving) {
          const full = FORCE[b.move].dmg * (f.role === 'thug' ? 0.58 : 0.4);
          const palm = b.move === 'slap';
          playSfx(palm ? 'slap' : 'punch');
          this.myHurt = { move: this.blocking ? 'jab' : b.move, t: 0, side: palm ? (b.flip ? 1 : -1) : Math.random() < 0.5 ? 1 : -1 };
          if (palm) { if (!this.blocking) this.host.slapped?.(b.flip ? -1 : 1); this.onHurt(this.blocking ? 0 : 2, 'a slap'); }
          else {
          if (!this.blocking && b.move !== 'jab') this.blood.spray(p.x, p.y + 1.5, p.z, f.yaw, 0.2);
          this.host.felt?.({ by: 'blow', part: 'head', yaw: f.yaw, force: b.move === 'upper' || b.move === 'hook' ? 1.35 : 1.05, dead: false, facing: p.yaw });
          if (f.bout) f.bout.took = Math.round((f.bout.took + (this.blocking ? full * 0.2 : full)) * 10) / 10;
          this.onHurt(this.blocking ? full * 0.2 : full, f.role === 'thug' ? 'a gang member' : 'an angry local');
          if (!this.blocking && b.move !== 'jab' && Math.random() < (b.move === 'cross' ? 0.08 : 0.3)) this.host.floor?.(b.move, f.yaw);
          }
        }
      }
      if (b.t >= sec) f.blow = null;
    }

    if (f.mood === 'down' && f.doll) { // the figure goes where the body goes
      const q = f.doll; q.hips(HIP); f.x = HIP.x; f.z = HIP.z; f.vx = f.vz = 0;
      g.position.set(f.x, Math.min(HIP.y, this.host.ground(f.x, f.z)), f.z); g.rotation.set(0, f.yaw, 0); q.write();
      fist(f.h.leftArm, 0.3); fist(f.h.rightArm, 0.22);
      return;
    }
    if (f.lame) { f.lame = Math.max(0, f.lame - dt); speed *= 0.42; }
    f.yaw += wrap(want - f.yaw) * Math.min(1, dt * 9);
    const mx = Math.sin(f.yaw) * speed + f.vx;
    const mz = Math.cos(f.yaw) * speed + f.vz;
    f.vx *= Math.pow(0.02, dt);
    f.vz *= Math.pow(0.02, dt);
    const nx = f.x + mx * dt;
    const nz = f.z + mz * dt;
    const stuck = this.host.blocked(f.x, f.z, 0.35);
    let hitWall = false;
    if (stuck || !this.host.blocked(nx, f.z, 0.35)) f.x = nx; else hitWall = true;
    if (stuck || !this.host.blocked(f.x, nz, 0.35)) f.z = nz; else hitWall = true;
    if (hitWall && speed > 0) { // slide along walls instead of running on the spot
      const side = Math.sin(f.phase) > 0 ? 1 : -1;
      const sx = f.x + Math.sin(f.yaw + side * 1.35) * speed * dt;
      const sz = f.z + Math.cos(f.yaw + side * 1.35) * speed * dt;
      if (!this.host.blocked(sx, sz, 0.35)) { f.x = sx; f.z = sz; }
    }
    g.position.set(f.x, this.host.ground(f.x, f.z) , f.z);
    g.rotation.y = f.yaw;
    f.phase += speed * dt * 1.9;
    this.host.gait(f.h, speed > 0.2 ? Math.sin(f.phase) * Math.min(0.85, 0.3 + speed * 0.08) : 0);
    f.swing = Math.max(0, f.swing - dt);
    unwind(f.h);
    letGo(f.h);
    if (f.mood === 'down') { g.rotation.x = 0; if (f.up > 0) { if (f.lying) upFrom(f.h, f.up, f.lying); else getUp(f.h, f.up); } else fall(f.h, f.t, Math.floor(f.full + f.phase)); return; }
    if (f.lame && speed > 0.2) limp(f.h, f.phase, f.bad ?? 1);
    if (f.gun?.visible) fist(f.h.leftArm, 0.8);
    if (f.armed && (f.role === 'thug' || f.role === 'agent' ? f.mood === 'fight' && f.grab < 0.05 : f.swing > 0 || f.atk < 0.9)) aimPose(f.h, f.swing * 3);
    else if (f.blow) strike(f.h, f.blow.move, f.blow.t / (MOVE_SEC[f.blow.move] * 1.35), f.phase, f.blow.flip);
    else if (f.mood === 'fight' && f.role !== 'cop' && d < 3.4) { const legs = [f.h.leftLeg, f.h.rightLeg].map((l) => [l.rotation.x, (l.userData.lower as THREE.Object3D).rotation.x]); guard(f.h, this.time + f.full); if (speed > 0.4) [f.h.leftLeg, f.h.rightLeg].forEach((l, i) => { l.rotation.x = legs[i][0]; (l.userData.lower as THREE.Object3D).rotation.x = legs[i][1]; }); }
    if ((f.cover = Math.max(0, f.cover - dt)) > 0 && !f.blow) guard(f.h, this.time, true);
    if (f.row && f.mood === 'cross' && !f.blow) rant(f.h, f.t, f.row.phone > 0, d < 7);
    if (f.mood === 'tell') rant(f.h, f.t, true, false);
    if (f.hurt) reel(f.h, f.hurt.move, f.hurt.t / 0.5, f.hurt.side);
    if (f.mood === 'held') { f.h.leftArm.rotation.x = f.h.rightArm.rotation.x = 0.55; if (f.sought) { f.h.leftArm.rotation.z = 0.3; f.h.rightArm.rotation.z = -0.3; } }
    if ((f.role === 'cop' || f.role === 'agent') && f.grab > 0.05) for (const [a, s] of [[f.h.leftArm, 1], [f.h.rightArm, -1]] as const) { a.rotation.set(-1.3, 0, s * 0.12); const l = a.userData.lower as THREE.Object3D | undefined; if (l) l.rotation.x = -0.3; } // both hands on your sleeves
  }

  /** Somebody with something to say to you: they come over, they say it, and then it depends who they are. */
  private stepRow(f: Fighter, dt: number, d: number): { want: number; speed: number } | null {
    const p = this.host.player(), q = f.row!, b = f.b!;
    if (f.mood === 'home') {
      const hx = q.x - f.x, hz = q.z - f.z, far = Math.hypot(hx, hz);
      if (far < 0.7 || f.t > 25) { q.done(); this.drop(f); return null; }
      return { want: Math.atan2(hx, hz), speed: 2 };
    }
    const want = Math.atan2(p.x - f.x, p.z - f.z), near = p.driving ? 2.6 : 1.5;
    if (q.phone > 0) {
      if ((q.phone -= dt) <= 0) { this.reports.push({ t: 5, kind: q.why === 'crash' ? 'hit_ped' : 'assault' }); this.onRing(f); f.mood = 'home'; f.t = 0; if (q.why !== 'crash') f.mood = 'stroll'; }
      return { want: want + 0.7, speed: d < 4 ? 1.1 : 0 };
    }
    if ((q.shout -= dt) <= 0 && d < 14) {
      q.shout = 3 + Math.random() * 1.6;
      const l = q.why === 'crash' ? (b.t.temper > 55 ? ROAD_MAD : ROAD_SAD) : q.why === 'bump' ? BUMPED : GRUDGE;
      this.host.say(q.why === 'crash' ? 'The other driver' : f.name ?? 'Stranger', l[Math.floor(Math.random() * l.length)]);
    }
    if (d > 32) { // you left
      if (q.why === 'crash' && rings(b)) { q.phone = 3; this.host.say('The other driver', 'I have got your number plate! I have GOT it!'); } else { f.mood = q.why === 'crash' ? 'home' : 'stroll'; f.t = 0; }
      return { want, speed: 0 };
    }
    if (f.t > (f.wild ? 7 : 12) && d < near + 0.8) {
      if (f.wild && !p.driving) { this.settle(f, 'fight'); return { want, speed: 0 }; }
      if (f.wild && q.kicks < 3) { // you will not get out, so the car gets it
        f.t = 5.4; q.kicks++;
        f.blow = { move: 'shove', t: 0, done: true, flip: false };
        this.host.kickCar(f.x, f.z);
      } else if (q.why === 'crash' && rings(b)) { q.phone = 5; this.host.say('The other driver', 'Right. I am ringing them. I am ringing them NOW.'); }
      else { this.host.say(q.why === 'crash' ? 'The other driver' : f.name ?? 'Stranger', SHRUG[Math.floor(Math.random() * SHRUG.length)]); f.mood = q.why === 'crash' ? 'home' : 'stroll'; f.t = 0; }
    }
    return { want, speed: d > near ? (d > 7 ? 3.8 : 2.2) : 0 };
  }

  /** Officers grab, tase and cuff. They never use lethal force. */
  private copHands(f: Fighter, d: number, dt: number): void {
    const p = this.host.player();
    const r = RESPONSE[this.wanted.stars];
    f.tase = Math.max(0, f.tase - dt);
    if (p.indoors !== 'none') return;
    if (p.driving) {
      f.grab = d < 3.1 && Math.abs(p.speed) < 3 ? f.grab + dt : Math.max(0, f.grab - dt * 2);
      if (f.grab > 1.7) this.bust();
      return;
    }
    if (d < 1.7) f.grab += dt;
    else f.grab = Math.max(0, f.grab - dt * 1.5);
    if (f.grab > 1.25) return this.bust();
    if (r.taser && !this.calm && d > 2 && d < 7.5 && f.tase <= 0 && f.t > 2 && this.host.lineClear(f.x, f.z, p.x, p.z, 1.2)) {
      f.tase = 9;
      playSfx('taser');
      this.host.slowPlayer(1.5);
      this.onToast('Tasered', 'Your legs buckle. Keep moving!', 'warning');
    }
  }

  /** You are on the ground and not getting up: everybody stops and looks. */
  truce = false;
  /** Your hands are up and you are standing still. */
  calm = false;
  /** Giving yourself up to whoever is close enough to accept. */
  giveUp(): boolean { const p = this.host.player(); if (!this.wanted.stars || !this.officers(p.x, p.z, 18)) return false; this.bust(); return true; }
  /** Who has just got hold of you, for whoever shows it happening. */
  grabbed: Grabbed | null = null;
  /** Times you have got out from under them since this started. */
  private slips = 0;
  bust(): void {
    const s = Math.max(1, this.wanted.stars), p = this.host.player(), far = (q: Pt): number => Math.hypot(q.x - p.x, q.z - p.z), slips = this.slips;
    const cops = this.fighters.filter((f) => f.role === 'cop' && f.mood !== 'down' && far(f) < 9).sort((a, b) => far(a) - far(b)).slice(0, 2).map((f) => ({ x: f.x, z: f.z }));
    const car = this.cars.filter((c) => far(c) < 15 && Math.abs(c.speed) < 4).sort((a, b) => far(a) - far(b))[0];
    this.grabbed = { cops, car: car ? { x: car.x, z: car.z, yaw: car.yaw } : null, calm: this.calm, down: false, stars: s, slips };
    this.reset('You were arrested');
    this.onBusted(s);
    this.grabbed = null;
  }
  /** Out from under them and running. One is on the floor, one is off balance, and everybody else has just been told. */
  breakLoose(stars: number, cops: { x: number; z: number; yaw: number }[], car: { x: number; z: number; yaw: number } | null): void {
    const p = this.host.player(), n = Math.min(5, stars + 1);
    this.slips++;
    this.wanted.stars = Math.max(this.wanted.stars, n); this.wanted.heat = Math.max(this.wanted.heat, Math.min(MAX_HEAT, STEPS[n - 1] + 6)); this.wanted.evade = this.wanted.unseen = 0;
    this.last = { x: p.x, z: p.z }; this.tracked = 9; this.trail.describe();
    if (car) { const c = this.addCar(car, car.yaw); c.speed = 0; c.out = true; }
    cops.forEach((q, i) => {
      const f = this.spawn('cop', q.x, q.z, 'fight', 42);
      f.yaw = q.yaw;
      if (i) f.stagger = 2.4; else { const yaw = Math.atan2(q.x - p.x, q.z - p.z); this.sink(f, { by: 'blow', yaw, force: 1.2, dead: false, facing: q.yaw }, 'shove'); f.soon = 'fight'; }
    });
  }

  // ---------- Police cars ----------
  private addCar(at: Pt, yaw: number, block = false): CopCar {
    const c = this.carPool.pop() ?? { ...this.host.police(), x: 0, z: 0, yaw: 0, speed: 0, stuck: 0, out: false, block: false, route: [], rethink: 0, wander: null };
    Object.assign(c, { x: at.x, z: at.z, yaw, speed: block ? 0 : 12, stuck: 0, out: false, block, route: [], rethink: 0, wander: null });
    c.group.visible = true;
    this.cars.push(c);
    return c;
  }

  private dropCar(c: CopCar): void {
    c.group.visible = false;
    this.cars.splice(this.cars.indexOf(c), 1);
    this.carPool.push(c);
  }

  hiddenSpot(p: Pt, dist: number): Pt | null {
    const cam = this.host.camera();
    const me = this.host.player();
    if (me.driving && Math.abs(me.speed) > 14 && !this.wanted.searching && Math.random() < 0.6) { // cut you off from up ahead
      const side = (Math.random() - 0.5) * 0.9;
      const a = nearestRoad({ x: me.x + Math.sin(me.yaw + side) * 150, z: me.z + Math.cos(me.yaw + side) * 150 });
      if (!this.host.blocked(a.x, a.z, 1.4)) return a;
    }
    const spots = roadSpotsAround(p, dist).filter((s) => !this.host.blocked(s.x, s.z, 1.4) && Math.hypot(s.x - p.x, s.z - p.z) > dist * 0.55);
    const behind = spots.filter((s) => (s.x - cam.x) * cam.dx + (s.z - cam.z) * cam.dz < 0 || !this.host.lineClear(cam.x, cam.z, s.x, s.z, 1.5));
    const list = behind.length ? behind : spots;
    return list.length ? list[Math.floor(Math.random() * list.length)] : null;
  }

  private stepCar(c: CopCar, dt: number): void {
    const p = this.host.player();
    const goal = this.wanted.searching ? this.searchPoint(c) : { x: this.seen ? p.x : this.last.x, z: this.seen ? p.z : this.last.z };
    const dx = goal.x - c.x;
    const dz = goal.z - c.z;
    const dist = Math.hypot(dx, dz);
    const pd = Math.hypot(p.x - c.x, p.z - c.z);
    const res = RESPONSE[this.wanted.stars];

    // Get out and chase on foot
    if (!c.out && pd < (c.block ? 16 : 13) && p.indoors === 'none' && this.seen && (!p.driving || Math.abs(p.speed) < 4)) {
      c.out = true;
      for (let i = 0; i < res.officers; i++) {
        const s = i % 2 ? 1 : -1;
        const f = this.spawn('cop', c.x + Math.cos(c.yaw) * 1.7 * s, c.z - Math.sin(c.yaw) * 1.7 * s, 'fight', 42);
        f.home = this.cars.indexOf(c);
      }
    }
    if (c.out && p.driving && pd > 26) { // back in the car once you drive off
      c.out = false;
      for (const f of [...this.fighters]) if (f.role === 'cop' && f.mood !== 'down' && Math.hypot(f.x - c.x, f.z - c.z) < 30) this.drop(f);
    }

    if (c.block || c.out) c.speed *= Math.pow(0.02, dt);
    else {
      c.rethink -= dt;
      const direct = dist < 55 && this.host.lineClear(c.x, c.z, goal.x, goal.z, 0.8);
      if (c.rethink <= 0) {
        c.rethink = 1.1;
        c.route = direct ? [goal] : roadRoute(c, goal);
      }
      while (c.route.length > 1 && Math.hypot(c.route[0].x - c.x, c.route[0].z - c.z) < 9) c.route.shift();
      const w = direct ? goal : c.route[0] ?? goal;
      const turn = wrap(Math.atan2(w.x - c.x, w.z - c.z) - c.yaw);
      const wd = Math.hypot(w.x - c.x, w.z - c.z);
      let top = res.speed * (this.wanted.searching ? 0.55 : 1);
      if (p.driving && !this.wanted.searching) top += Math.min(14, Math.max(0, pd - 30) * 0.2); // units push harder to catch up
      if (Math.abs(turn) > 0.5) top = Math.min(top, 11);
      if (!direct && wd < 26 && c.route.length > 1) top = Math.min(top, 14); // brake for the corner
      if (!p.driving && pd < 22) top = Math.min(top, Math.max(0, (pd - 7) * 1.5));
      if (p.driving && pd < 9) top = Math.min(top, Math.abs(p.speed) + 5);
      c.speed += Math.max(-34 * dt, Math.min(19 * dt, top - c.speed));
      c.yaw += Math.max(-2.7 * dt, Math.min(2.7 * dt, turn)) * Math.min(1, c.speed / 5);
      const nx = c.x + Math.sin(c.yaw) * c.speed * dt;
      const nz = c.z + Math.cos(c.yaw) * c.speed * dt;
      let bad = false;
      const inside = this.host.blocked(c.x, c.z, 1.2);
      if (inside || !this.host.blocked(nx, c.z, 1.2)) c.x = nx; else bad = true;
      if (inside || !this.host.blocked(c.x, nz, 1.2)) c.z = nz; else bad = true;
      if (bad) c.speed *= Math.pow(0.1, dt);
      c.stuck = bad || (c.speed < 1.5 && pd > 20) ? c.stuck + dt : 0;
      // Lost or wedged units radio in; a fresh one arrives from out of view
      if (c.stuck > 2.5 || pd > (this.wanted.searching ? 330 : 185)) {
        const s = this.hiddenSpot(this.wanted.searching ? this.last : p, 110);
        if (s) Object.assign(c, { x: s.x, z: s.z, yaw: Math.atan2(p.x - s.x, p.z - s.z), stuck: 0, speed: 10, route: [], rethink: 0 });
      }
    }

    for (const o of this.cars) { // units keep apart
      if (o === c) continue;
      const ox = c.x - o.x, oz = c.z - o.z, od = Math.hypot(ox, oz);
      if (od < 3.4 && od > 0.01 && !c.block) { c.x += (ox / od) * (3.4 - od) * 0.4; c.z += (oz / od) * (3.4 - od) * 0.4; }
    }
    const on = Math.floor(this.time * 7) % 2 === 0;
    c.lights[0].color.setRGB(on ? 6 : 0.2, on ? 0.2 : 0.02, 0.05);
    c.lights[1].color.setRGB(0.05, 0.1, on ? 0.25 : 7);
    c.group.position.set(c.x, 0.05, c.z);
    c.group.rotation.y = c.yaw;
    {
      const rig = c.group.userData.car as CarRig | undefined;
      if (rig) { rig.driver.visible = !c.out; rig.drive.uSpin.value += (c.speed * dt) / 0.35; rig.brakes.visible = c.speed < 0.5; }
    }
  }

  /** While searching, units sweep random streets around the last sighting, wider as time passes. */
  private searchPoint(c: CopCar): Pt {
    if (!c.wander || Math.hypot(c.wander.x - c.x, c.wander.z - c.z) < 12) {
      const r = Math.min(this.wanted.radius, 25 + this.wanted.unseen * 5);
      const a = Math.random() * Math.PI * 2;
      c.wander = nearestRoad({ x: this.last.x + Math.cos(a) * r, z: this.last.z + Math.sin(a) * r });
      c.rethink = 0;
    }
    return c.wander;
  }

  /** How far away the closest officer with a clear view of you is. */
  private eyes(): number {
    const p = this.host.player();
    if (p.indoors !== 'none') return Infinity;
    let best = Infinity;
    const k = 1 - this.host.night() * 0.28;
    for (const c of this.cars) {
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d < best && d < 78 * k && this.host.lineClear(c.x, c.z, p.x, p.z, 1.4)) best = d;
    }
    for (const f of this.fighters) if (f.role === 'cop' && f.mood !== 'down') {
      const d = Math.hypot(f.x - p.x, f.z - p.z);
      if (d < best && d < 48 * k && this.host.lineClear(f.x, f.z, p.x, p.z, 1.5)) best = d;
    }
    for (const q of this.onDuty.eyes()) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < best && d < 60 * k && this.host.lineClear(q.x, q.z, p.x, p.z, 1.4)) best = d; }
    // The helicopter only loses you once you leave its light
    return best < Infinity ? best : this.heli?.visible && Math.hypot(this.heliPos.x - p.x, this.heliPos.z - p.z) < 34 ? 46 : Infinity;
  }

  private stepHeli(dt: number, on: boolean): void {
    if (on && !this.heli) this.buildHeli();
    if (!this.heli) return;
    if (!on) { this.heli.visible = false; return; }
    const p = this.host.player();
    if (!this.heli.visible) this.heliPos.set(p.x + 150, 46, p.z + 120);
    this.heli.visible = true;
    const g = this.wanted.searching
      ? { x: this.last.x + Math.cos(this.time * 0.35) * this.wanted.radius * 0.7, z: this.last.z + Math.sin(this.time * 0.35) * this.wanted.radius * 0.7 }
      : { x: p.x + Math.cos(this.time * 0.3) * 18, z: p.z + Math.sin(this.time * 0.3) * 18 };
    const dx = g.x - this.heliPos.x, dz = g.z - this.heliPos.z, d = Math.hypot(dx, dz) || 1;
    const v = Math.min(30, d * 0.9) * dt;
    this.heliPos.x += (dx / d) * v;
    this.heliPos.z += (dz / d) * v;
    this.heli.position.set(this.heliPos.x, 46 + Math.sin(this.time * 0.9) * 1.2, this.heliPos.z);
    this.heli.rotation.y += wrap(Math.atan2(dx, dz) - this.heli.rotation.y) * Math.min(1, dt * 1.5);
    this.rotor.rotation.y += dt * 38;
    // A searchlight hardly shows by day, and from inside it you see the lit ground, not a white film over everything
    const night = WORLD_FX.uNight.value, c = this.host.camera(), off = Math.hypot(c.x - this.heliPos.x, c.z - this.heliPos.z);
    (this.beam.material as THREE.MeshBasicMaterial).opacity = (0.012 + night * 0.088) * Math.max(0, Math.min(1, (off - 10) / 5));
    (this.spot.material as THREE.MeshBasicMaterial).opacity = 0.05 + night * 0.21;
  }

  private buildHeli(): void {
    const g = new THREE.Group();
    const m = new THREE.MeshStandardMaterial({ color: '#16233f', roughness: 0.35, metalness: 0.5 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(1.5, 16, 12), m);
    body.scale.set(0.85, 0.9, 1.6);
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.4, 5, 8), m);
    tail.rotation.x = Math.PI / 2;
    tail.position.set(0, 0.3, -4.2);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.5, 0.8), m);
    fin.position.set(0, 0.9, -6.4);
    this.rotor = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.05, 0.34), new THREE.MeshStandardMaterial({ color: '#111' }));
    this.rotor.position.y = 1.6;
    this.beam = new THREE.Mesh(new THREE.ConeGeometry(11, 46, 28, 1, true), new THREE.MeshBasicMaterial({ color: '#dfe9ff', transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    this.beam.position.y = -23;
    const spot = this.spot = new THREE.Mesh(new THREE.CircleGeometry(11, 32), new THREE.MeshBasicMaterial({ color: '#eaf1ff', transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    spot.rotation.x = -Math.PI / 2;
    spot.position.y = -45.5;
    g.add(body, tail, fin, this.rotor, this.beam, spot);
    this.heli = g;
    g.visible = false;
    this.host.scene.add(g);
  }

  private stepPolice(dt: number): void {
    for (const r of [...this.reports]) {
      r.t -= dt;
      if (r.t <= 0) { this.reports.splice(this.reports.indexOf(r), 1); this.report(r.kind); }
    }
    const p = this.host.player();
    const s = this.wanted.stars;
    this.noteRide();
    this.seeT -= dt;
    if (this.seeT <= 0) {
      this.seeT = 0.2;
      this.copView = s > 0 ? this.eyes() : Infinity;
      this.seen = s > 0 && !this.trail.clean && (this.copView < Infinity || (this.tracked > 0 && p.indoors === 'none'));
    }
    const blown = this.trail.tick(dt, s > 0, { cop: this.copView, kmh: Math.abs(p.speed) * 3.8, driving: p.driving, armed: this.host.armed() });
    if (blown === 'reported') { this.wanted.heat = Math.min(MAX_HEAT, this.wanted.heat + 6); this.onToast('Car reported', `The ${this.trail.rideName} has just been called in as stolen. Swap again or stay out of sight.`, 'warning'); }
    else if (blown === 'made') { this.seeT = 0; this.onToast('Recognised', p.driving ? 'An officer looked twice at the driver.' : 'An officer knows your face.', 'error'); }
    this.tracked = Math.max(0, this.tracked - dt);
    if (this.seen) this.last = { x: p.x, z: p.z };
    const ev = this.wanted.tick(dt, { seen: this.seen, fromLast: Math.hypot(p.x - this.last.x, p.z - this.last.z), hiding: p.indoors, clean: this.trail.clean || p.z < COUNTY_Z });
    if (ev === 'spotted') this.onToast('Spotted', 'They have eyes on you again.', 'error');
    if (ev === 'escaped') {
      this.clearHeat();
      this.onToast('You lost them', 'The search has been called off.', 'success');
      this.onEscaped();
    }
    const res = RESPONSE[this.wanted.stars];
    const patrol = this.cars.filter((c) => !c.block);
    this.spawnT -= dt;
    if (patrol.length < res.cars && this.spawnT <= 0) {
      this.spawnT = 2.2;
      const at = this.hiddenSpot(this.wanted.searching ? this.last : p, 90 + Math.random() * 50);
      if (at) this.addCar(at, Math.atan2(p.x - at.x, p.z - at.z));
    }
    // Roadblock: two cars across the street ahead of where you are driving
    this.blockT -= dt;
    if (res.roadblock && this.blockT <= 0 && p.driving && Math.abs(p.speed) > 12 && this.seen) {
      this.blockT = 26;
      for (const c of this.cars.filter((q) => q.block)) this.dropCar(c);
      const a = nearestRoad({ x: p.x + Math.sin(p.yaw) * 135, z: p.z + Math.cos(p.yaw) * 135 });
      const alongZ = Math.abs(Math.cos(p.yaw)) > 0.7;
      if (!this.host.blocked(a.x, a.z, 1.4)) for (const o of [-3.1, 3.1]) this.addCar(alongZ ? { x: a.x + o, z: a.z } : { x: a.x, z: a.z + o }, alongZ ? Math.PI / 2 : 0, true);
    }
    for (const c of [...this.cars]) {
      this.stepCar(c, dt);
      if (c.block && Math.hypot(c.x - p.x, c.z - p.z) > 220) this.dropCar(c);
    }
    this.stepHeli(dt, res.heli);
    const loud = (this.cars.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 130) || (!!this.hunt?.car && this.hunt.st === 'drive' && Math.hypot(this.hunt.car.x - p.x, this.hunt.car.z - p.z) < 130)) && p.indoors === 'none';
    if (loud !== this.sirenOn) { this.sirenOn = loud; if (loud) startSiren(); else stopSiren(); }
    // Boxed in: two or more units pinning a stopped car
    const pin = p.driving && !this.trail.clean && Math.abs(p.speed) < 3 ? this.cars.filter((c) => Math.hypot(c.x - p.x, c.z - p.z) < 6).length : 0;
    this.boxed = pin >= 2 ? this.boxed + dt : 0;
    if (this.boxed > 2.6) this.bust();
  }

  prewarm(): void {
    this.buildHeli();
    for (let i = 0; i < 2; i++) this.addCar({ x: 0, z: 9000 }, 0);
    for (const c of [...this.cars]) this.dropCar(c);
    for (const r of ['cop', 'cop', 'civ', 'thug'] as const) this.arm(this.spawn(r, 0, 9000, 'idle', 1));
    for (const f of [...this.fighters]) this.drop(f);
  }

  /** A rival's people come looking for you. */
  ambush(): void {
    const p = this.host.player();
    if (p.indoors !== 'none') return;
    const at = this.hiddenSpot(p, 55) ?? { x: p.x + 30, z: p.z + 20 };
    for (let i = 0; i < 3; i++) this.arm(this.spawn('thug', at.x + i * 1.6, at.z + (i % 2) * 1.4, 'fight', 42));
    this.onToast('Ambush', 'Three shooters. Get behind something solid.', 'error');
  }

  // ---------- Jobs ----------
  start(id: ContractId): string | null {
    if (this.mission) return 'Finish the job you are on first.';
    if (this.wanted.stars > 0) return 'Lose the police first.';
    const p = this.host.player();
    if (p.indoors !== 'none') return 'Step outside first.';
    const far = pickCell(['warehouses', 'containers', 'harbor', 'factory', 'power'], p, 180, 620);
    const a = kerb(far);
    const steps: Step[] = [];
    let time = 0;
    if (id === 'parcel') {
      const to = pickCell(['hotel', 'station', 'fairground', 'resort', 'market', 'mall'], a, 350, 900);
      const b = kerb(to);
      steps.push({ kind: 'goto', ...a, label: `Collect the crate at ${far.name}`, onDone: () => {
        this.onToast('Crate loaded', 'Now move. Somebody talked, so expect company.', 'warning');
        for (let i = 0; i < 2; i++) this.spawn('thug', a.x + (i ? 5 : -5), a.z - 3.6, 'fight', 40);
        this.reports.push({ t: 14, kind: 'tip' });
        this.mission!.time = 150 + Math.hypot(b.x - a.x, b.z - a.z) / 5;
      } });
      steps.push({ kind: 'goto', ...b, label: `Deliver to ${to.name}` });
    } else if (id === 'boost') {
      const src = pickCell(['hotel', 'resort', 'golf', 'tower', 'opera'], p, 180, 620);
      const s = nearestRoad({ x: src.cx, z: src.z1 + 10 });
      const at = { x: src.cx, z: src.z1 + 3.8 };
      this.host.spawnTarget(at.x, at.z, Math.PI / 2);
      steps.push({ kind: 'steal', ...at, label: `Steal the marked car at ${src.name}`, onDone: () => this.commit('theft', true) });
      steps.push({ kind: 'lose', x: s.x, z: s.z, label: 'Lose the police' });
      steps.push({ kind: 'drive', ...a, label: `Bring the car to the chop shop, ${far.name}` });
    } else if (id === 'getaway') {
      const src = pickCell(['museum', 'mall', 'tower', 'twin'], p, 150, 560);
      const s = kerb(src);
      steps.push({ kind: 'drive', ...s, label: `Park outside ${src.name}`, onDone: () => {
        for (let i = 0; i < 2; i++) this.spawn('crew', s.x + (i ? 3 : -3), s.z - 3.5, 'follow', 60, 20 + i);
        this.onToast('Go go go', 'Crew is in. Every unit in the city is on its way.', 'error');
        this.commit('robbery', true);
      } });
      steps.push({ kind: 'lose', ...s, label: 'Lose the police' });
      steps.push({ kind: 'drive', ...a, label: `Safe house at ${far.name}` });
    } else if (id === 'takedown') {
      const hold = { x: far.cx, z: far.z1 + 1.4 };
      const n = 5;
      steps.push({ kind: 'goto', x: a.x + 34, z: a.z, label: `Find the crew at ${far.name}`, onDone: () => {
        for (let i = 0; i < n; i++) this.arm(this.spawn('thug', hold.x + (i - 2) * 3.4, hold.z + (i % 2 ? 2.4 : 0.2), 'idle', i === 2 ? 95 : 42));
        this.onToast('Eyes on the crew', 'Five of them, all armed. The one in the middle runs it.', 'warning');
      } });
      steps.push({ kind: 'fight', ...hold, label: 'Take down the crew' });
      const out = kerb(pickCell(['market', 'mall', 'station', 'lake'], a, 260, 700));
      steps.push({ kind: 'goto', ...out, label: 'Get clear of the area' });
      steps.push({ kind: 'lose', ...out, label: 'Lose the police' });
    } else {
      const to = pickCell(['houses', 'apartments', 'church'], a, 250, 800);
      const n = 3 + Math.floor(Math.random() * 3);
      let host: Fighter | null = null;
      const hold = { x: far.cx, z: far.z1 + 1.4 };
      steps.push({ kind: 'goto', x: a.x + 24, z: a.z, label: `Scout ${far.name}`, onDone: () => {
        for (let i = 0; i < n; i++) this.spawn('thug', hold.x + (i - (n - 1) / 2) * 2.6, hold.z + (i % 2 ? 1.6 : 0.4), 'idle', 38);
        host = this.spawn('hostage', hold.x, hold.z - 0.3, 'held', 100, 31);
        this.onToast('There they are', `${n} guards. Click or Q to punch, hold X to block.`, 'warning');
      } });
      steps.push({ kind: 'fight', ...hold, label: 'Take down the guards' });
      steps.push({ kind: 'free', ...hold, label: 'Hold F to cut him loose', onDone: () => { if (host) host.mood = 'follow'; this.onToast('He is free', 'Keep him close and get him home.', 'success'); } });
      steps.push({ kind: 'goto', ...kerb(to), label: `Take him home, ${to.name}` });
    }
    const def = CONTRACTS.find((c) => c.id === id)!;
    this.mission = { id, title: def.title, steps, i: 0, time, hold: 0 };
    this.mark();
    return null;
  }

  /** A piece of work that somebody has asked you for in person. */
  run(id: string, title: string, steps: Step[], o: { time?: number; clean?: string; late?: string } = {}): boolean {
    if (this.mission) return false;
    this.mission = { id, title, steps, i: 0, time: o.time ?? 0, hold: 0, clean: o.clean, late: o.late, risk: 0 };
    this.mark();
    steps[0]?.onStart?.();
    return true;
  }
  /** Whatever this step was waiting for has happened. */
  next(): void { if (this.mission) this.advance(); }
  /** More time, or less. */
  allow(sec: number): void { if (this.mission) this.mission.time = sec; }
  /** They set off, at their own speed, and do not wait for you. */
  walk(f: Fighter, path: Pt[], done: () => void, pace = 1.7): void {
    const all: Pt[] = []; let a: Pt = f;
    for (const b of path) { const leg = Math.hypot(a.x - b.x, a.z - b.z) < 34 ? this.host.route?.(a.x, a.z, b.x, b.z) ?? [] : []; all.push(...(leg.length ? leg : [{ x: b.x, z: b.z }])); a = b; }
    f.goal = { path: all, done, there: false, nag: 9 }; f.jam = f.thru = 0; f.pace = pace; f.mood = 'walk'; f.t = 0;
  }

  private mark(): void {
    const s = this.mission?.steps[this.mission.i];
    this.host.marker(s && s.kind !== 'lose' && !s.quiet ? { x: s.x, z: s.z, label: s.label } : null);
  }

  fail(why: string): void {
    const m = this.mission;
    if (!m) return;
    this.mission = null;
    this.host.marker(null);
    for (const f of [...this.fighters]) if (f.role !== 'cop' && f.role !== 'civ' && f.role !== 'ally' && f.role !== 'agent') this.drop(f);
    this.onMission(m.id, false, why);
  }

  private advance(): void {
    const m = this.mission!;
    const s = m.steps[m.i];
    m.i++;
    m.hold = 0;
    m.risk = 0;
    s.onDone?.();
    if (this.mission !== m) return;
    if (m.i >= m.steps.length) {
      this.mission = null;
      this.host.marker(null);
      for (const f of [...this.fighters]) if (f.role === 'crew' || f.role === 'hostage') { f.mood = 'flee'; f.t = 8; f.h.group.visible = true; }
      this.onMission(m.id, true, '');
    } else { this.mark(); m.steps[m.i].onStart?.(); }
  }

  private stepMission(dt: number): void {
    const m = this.mission;
    if (!m) return;
    if (m.time > 0) {
      m.time -= dt;
      if (m.time <= 0) return this.fail(m.late ?? 'Too slow. The buyer walked.');
    }
    if (m.clean && this.wanted.stars > 0) return this.fail(m.clean);
    const s = m.steps[m.i];
    if (s.kind === 'tail') return this.stepTail(m, s, dt);
    const p = this.host.player();
    const d = Math.hypot(s.x - p.x, s.z - p.z);
    const out = p.indoors === 'none';
    if (s.kind === 'goto' && out && d < 6.5) {
      const ward = this.fighters.find((f) => f.role === 'hostage' && f.mood === 'follow');
      if (!ward || Math.hypot(ward.x - p.x, ward.z - p.z) < 14) this.advance();
    } else if (s.kind === 'drive' && out && p.driving && d < 7.5 && Math.abs(p.speed) < 6) {
      if (m.id !== 'boost' || p.inCar === 'target') this.advance();
    } else if (s.kind === 'steal' && p.inCar === 'target') this.advance();
    else if (s.kind === 'lose' && this.wanted.stars === 0 && !this.reports.length) this.advance();
    else if (s.kind === 'fight' && !this.fighters.some((f) => f.role === 'thug' && f.mood !== 'down')) this.advance();
    else if (s.kind === 'watch') { // near enough to see, far enough not to be seen
      const near = s.near ?? 9, far = s.far ?? 30;
      if (out && d < near) { m.risk = (m.risk ?? 0) + dt; if (m.risk > 4) return this.fail('You got too close, and somebody looked straight at you.'); }
      else m.risk = Math.max(0, (m.risk ?? 0) - dt * 0.5);
      if (out && d >= near && d <= far && Math.abs(p.speed) < 1.5) m.hold += dt / (s.sec ?? 40); else if (d > far * 1.6) m.hold = Math.max(0, m.hold - dt / 60);
      if (m.hold >= 1) this.advance();
    }
    else if (s.kind === 'free') {
      m.hold = d < 3 && !p.driving && this.host.key('KeyF') ? m.hold + dt / 2.2 : Math.max(0, m.hold - dt);
      if (m.hold >= 1) this.advance();
    }
  }

  /** Following somebody who may or may not know it. */
  private stepTail(m: Mission, s: Step, dt: number): void {
    const f = s.who, p = this.host.player();
    if (!f || f.mood === 'gone' || f.mood === 'down' || f.mood === 'flee') return this.fail('They know. There is no point following somebody who is running.');
    s.x = f.x; s.z = f.z;
    this.mark();
    const d = Math.hypot(f.x - p.x, f.z - p.z), near = s.near ?? 7, far = s.far ?? 55, facing = Math.cos(f.yaw - Math.atan2(p.x - f.x, p.z - f.z)) > 0.3;
    const bad = d < near || (p.driving && d < 18 && Math.abs(p.speed) < 6) || (facing && d < near * 2);
    m.risk = Math.max(0, (m.risk ?? 0) + (d > far ? dt * 0.16 : bad ? dt * 0.34 : -dt * 0.22));
    if (m.risk >= 1) this.fail(d > far ? 'You lost them.' : 'They turned round and looked at you for a long moment. That is the end of that.');
  }

  hud(): MissionHud | null {
    const m = this.mission;
    if (!m) return null;
    const s = m.steps[m.i];
    const p = this.host.player();
    const dx = s.x - p.x, dz = s.z - p.z;
    const left = this.fighters.filter((f) => f.role === 'thug' && f.mood !== 'down').length;
    const hint = s.kind === 'fight' ? `${left} guard${left === 1 ? '' : 's'} left` : s.kind === 'drive' ? (p.driving ? 'Pull up and slow down' : 'You need a car') : s.kind === 'lose' ? 'Stay out of sight' : s.kind === 'steal' ? 'Press E at the car' : s.kind === 'watch' ? (Math.hypot(dx, dz) < (s.near ?? 9) ? 'Too close. Back off' : Math.hypot(dx, dz) > (s.far ?? 30) ? 'Get to where you can see it' : 'Stay still and keep watching')
      : s.kind === 'tail' ? ((m.risk ?? 0) > 0.55 ? (Math.hypot(dx, dz) > (s.near ?? 7) * 2.2 ? 'You are losing them' : 'Drop back. They are wondering about you') : 'Follow, and do not be seen') : s.hint ?? '';
    return { title: m.title, label: s.label, dist: s.kind === 'lose' ? 0 : Math.hypot(dx, dz), dx, dz, time: m.time, hold: m.hold, hint };
  }

  /** Somebody has told you what to look for. */
  wary = false;
  public people(): THREE.Object3D[] { return this.fighters.map((f) => f.h.group); }

  blips(): { x: number; z: number; kind: 'cop' | 'thug' | 'agent' }[] {
    const out: { x: number; z: number; kind: 'cop' | 'thug' | 'agent' }[] = this.cars.map((c) => ({ x: c.x, z: c.z, kind: 'cop' }));
    if (this.hunt?.car) out.push({ x: this.hunt.car.x, z: this.hunt.car.z, kind: 'cop' });
    for (const f of this.fighters) if (f.mood !== 'down' && (f.role === 'cop' || f.role === 'thug' || (f.role === 'agent' && (f.mood === 'fight' || this.wary)))) out.push({ x: f.x, z: f.z, kind: f.role });
    return out;
  }

  update(dt: number): void {
    this.time += dt;
    this.shotCd = Math.max(0, this.shotCd - dt);
    this.fx.update(dt);
    {
      const p = this.host.player();
      this.moving = Math.hypot(p.x - this.lastP.x, p.z - this.lastP.z) > dt * 2;
      this.lastP = { x: p.x, z: p.z };
      if (this.guardT > 0) {
        this.guardT -= dt;
        if (this.guardT <= 0) { for (const f of this.fighters.filter((q) => q.role === 'ally')) this.drop(f); this.onToast('Bodyguards', 'Your crew has gone home.', 'info'); }
      }
    }
    this.punchCd = Math.max(0, this.punchCd - dt);
    this.punchAnim = Math.max(0, this.punchAnim - dt);
    this.comboT = Math.max(0, this.comboT - dt);
    this.bumpCd = Math.max(0, this.bumpCd - dt);
    this.shoutCd = Math.max(0, this.shoutCd - dt);
    this.stepMine(dt);
    this.blood.update(dt);
    this.runOver();
    this.pickAttackers();
    this.stepOld(dt);
    for (const f of [...this.fighters]) this.stepFighter(f, dt);
    this.stepHunt(dt);
    this.stepPolice(dt);
    this.stepMission(dt);
  }
}

/** Arms doing the talking: a finger, a fist, both hands at the sky. Or a phone, which is worse. */
function rant(h: Human, t: number, phone: boolean, near: boolean): void {
  const low = (a: THREE.Object3D, r: number): void => { const l = a.userData.lower as THREE.Object3D | undefined; if (l) l.rotation.x = r; };
  if (phone) { h.rightArm.rotation.x = -1.15; h.rightArm.rotation.z = 0.35; low(h.rightArm, -2.3); return; }
  if (!near) return;
  const k = (t * 0.45) % 1, s = Math.sin(t * 11);
  if (k < 0.45) { h.rightArm.rotation.x = -1.3 + s * 0.13; low(h.rightArm, -0.3 - s * 0.12); h.leftArm.rotation.x = 0.1; low(h.leftArm, -1.5); }
  else if (k < 0.75) { h.leftArm.rotation.x = h.rightArm.rotation.x = -0.85 + s * 0.1; h.leftArm.rotation.z = -0.5; h.rightArm.rotation.z = 0.5; low(h.leftArm, -1.0); low(h.rightArm, -1.0); }
  else { h.leftArm.rotation.z = -0.55; h.rightArm.rotation.z = 0.55; low(h.leftArm, -1.7); low(h.rightArm, -1.7); }
}
const ROAD_MAD = ['Are you BLIND? Look at it! LOOK at it!', 'Get out. Get out of the car and look at my door!', 'I have had this car for nine DAYS!', 'Who gave you a licence? I want names!', 'That was a straight road! It was a STRAIGHT ROAD!'];
const ROAD_SAD = ['Oh no. Oh no, no. My mum is going to kill me.', 'Did you not see me? I am quite big.', 'I only popped out for milk.', 'I think we need to swap details. Is that what people do?', 'I have never been hit before. I do not like it.'];
const BUMPED = ['Did you just SHOULDER me?', 'There is a whole pavement! A WHOLE one!', 'Say sorry. Go on. I will wait.'];
const GRUDGE = ['You. I have been hoping to run into you.', 'Do you remember me? Because I remember YOU.', 'You have got some nerve walking down this street.'];
const SHRUG = ['You know what? You are not worth it.', 'I hope your milk goes off. All of it.', 'Unbelievable. Un-be-LIEVABLE.'];
const OOPS = ['Oh! Sorry! That was me. Was that me?', 'Careful, love, there is only one of me.', 'Whoops. After you.', 'In a hurry? So was I, once.'];
const OI = ['Oi! Walk much?', 'Do you mind?', 'Watch it.', 'I am not a door.'];
const KEEP_UP = ['Keep up! It is not far.', 'This way. Mind the dog.', 'You walk like my uncle.', 'Come on, the kettle will not boil itself.'];
const MAD = ['Right. RIGHT. Hold my shopping.', 'You hit me? You hit ME?', 'Oh, you have picked the wrong morning.', 'I did four years of judo and I have been waiting.', 'My mother hits harder than that!', 'Come here. Come HERE.'];
const SCARED = ['Ow! What did I do?', 'Help! Somebody!', 'Take it, take it, whatever it is!', 'My nose! That is my actual nose!', 'You are insane!'];
const SHOCK = ['Leave them alone!', 'I am ringing the police!', 'Did you SEE that?', 'What is wrong with you?', 'Oh my days.'];
const TELL = ['Police, please. They just went for somebody. No reason at all!', 'Hello? Yes. I saw the whole thing. THEY started it.', 'Send somebody quickly. No, the other one is only defending themselves.', 'I have got it on my phone! I have got it all on my phone!', 'Yes, I can describe them. I could draw them.'];
const STAY = ['Police! You, stay exactly where you are!', 'Police! Hands where I can see them. Not you. YOU.', 'That is them, is it? Right. Come here, please.'];
const CAUGHT = ['It was not even me! Ask anybody! No, do not ask HER.', 'They looked at me funny!', 'I want my phone call. I want TWO phone calls.', 'All right, all right. Mind the sleeve.', 'I was going to say sorry. I was working up to it.'];
const BRAVE = ['Oi! Try that with somebody who is looking!', 'Enough! You want one? Have one with me!', 'Not on my street.', 'Pick on ME, then!'];

/** Hands up, for anything that only needs the stance (holding a rod, and so on). */
export function pose(h: Human, k: number, left: boolean): void {
  const low = (m: THREE.Object3D, r: number): void => { const l = m.userData.lower as THREE.Object3D | undefined; if (l) l.rotation.x = r; };
  const jab = k > 0 ? Math.sin(Math.min(1, k) * Math.PI) : 0;
  const a = left ? h.leftArm : h.rightArm;
  const b = left ? h.rightArm : h.leftArm;
  a.rotation.x = -0.75 - jab * 0.85;
  low(a, -1.9 + jab * 1.85);
  b.rotation.x = -0.85;
  low(b, -1.9);
  fist(a, 1); fist(b, 1);
}
