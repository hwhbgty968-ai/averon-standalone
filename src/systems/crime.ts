// Crime rules with no graphics in them: wanted level, evasion, police road routing, underworld jobs and pay.
import { CITY_CELLS, CORE, LINES, WORLD_BOUNDS, type ArchId, type Cell } from './cityPlan';

export type CrimeKind = 'assault' | 'knockout' | 'mugging' | 'theft' | 'carjack' | 'robbery' | 'hit_officer' | 'hit_ped' | 'ram_police' | 'fled_stop' | 'tip';

export const CRIMES: Record<CrimeKind, { heat: number; label: string }> = {
  assault: { heat: 9, label: 'Assault' },
  knockout: { heat: 14, label: 'Aggravated assault' },
  mugging: { heat: 18, label: 'Mugging' },
  theft: { heat: 14, label: 'Vehicle theft' },
  carjack: { heat: 24, label: 'Carjacking' },
  robbery: { heat: 56, label: 'Armed-response robbery alarm' },
  hit_officer: { heat: 30, label: 'Assaulting an officer' },
  hit_ped: { heat: 18, label: 'Hit and run' },
  ram_police: { heat: 14, label: 'Ramming a police car' },
  fled_stop: { heat: 34, label: 'Fleeing a police stop' },
  tip: { heat: 32, label: 'Police got a tip-off' },
};
CRIMES.robbery.label = 'Store robbery';

const STEPS = [10, 30, 55, 80, 110];
export const MAX_HEAT = 140;

export interface EvadeCtx {
  seen: boolean;
  /** Distance from the last place the police saw you. */
  fromLast: number;
  hiding: 'none' | 'indoors' | 'home';
}

/** Wanted level. Stars come from heat, and only drop by breaking line of sight and staying lost long enough. */
export class WantedLevel {
  heat = 0;
  unseen = 0;
  evade = 0;
  stars = 0;

  add(kind: CrimeKind): number {
    this.heat = Math.min(MAX_HEAT, this.heat + CRIMES[kind].heat);
    const before = this.stars;
    this.stars = Math.max(this.stars, STEPS.filter((s) => this.heat >= s).length);
    this.evade = 0;
    return this.stars - before;
  }

  /** Seconds you must stay lost before the police give up. */
  get evadeNeeded(): number {
    return 8 + this.stars * 8;
  }

  get radius(): number {
    return 45 + this.stars * 22;
  }

  get searching(): boolean {
    return this.stars > 0 && this.unseen > 2.5;
  }

  /** Swapping cars or clothes while nobody is watching throws the police off. */
  disguise(): void {
    if (this.stars > 0 && this.searching) this.evade += 8;
  }

  tick(dt: number, ctx: EvadeCtx): 'none' | 'spotted' | 'escaped' {
    if (this.stars === 0) {
      this.heat = Math.max(0, this.heat - dt * 0.4);
      return 'none';
    }
    if (ctx.seen) {
      const was = this.searching;
      this.unseen = 0;
      this.evade = Math.max(0, this.evade - dt * 6);
      return was ? 'spotted' : 'none';
    }
    this.unseen += dt;
    if (!this.searching) return 'none';
    const rate = ctx.hiding === 'home' ? 2.5 : ctx.hiding === 'indoors' ? 1.3 : ctx.fromLast > this.radius ? 1.7 : 0.8;
    this.evade += dt * rate;
    if (this.evade < this.evadeNeeded) return 'none';
    this.clear();
    return 'escaped';
  }

  clear(): void {
    this.heat = 0;
    this.stars = 0;
    this.unseen = 0;
    this.evade = 0;
  }
}

/** What the police send at each star level. */
export const RESPONSE = [
  { cars: 0, officers: 0, roadblock: false, heli: false, taser: false, speed: 0 },
  { cars: 1, officers: 1, roadblock: false, heli: false, taser: false, speed: 25 },
  { cars: 2, officers: 2, roadblock: false, heli: false, taser: true, speed: 28 },
  { cars: 3, officers: 2, roadblock: true, heli: false, taser: true, speed: 31 },
  { cars: 4, officers: 2, roadblock: true, heli: true, taser: true, speed: 34 },
  { cars: 5, officers: 3, roadblock: true, heli: true, taser: true, speed: 37 },
];

// ---------- Road routing ----------
export interface Pt { x: number; z: number }
const CORE_X = [-240, -44, 240];
const CORE_Z = [0, 80];
const ALL_X = LINES.xs.filter((x) => x > WORLD_BOUNDS.minX && x < WORLD_BOUNDS.maxX);
const OUT_Z = LINES.zs.filter((z) => z > WORLD_BOUNDS.minZ);
const NORTH_Z = OUT_Z.filter((z) => z < CORE.z0);
const inCore = (p: Pt): boolean => p.x > CORE.x0 && p.x < CORE.x1 && p.z > CORE.z0;
const near = (list: number[], v: number): number => list.reduce((b, c) => (Math.abs(c - v) < Math.abs(b - v) ? c : b));
const zFor = (p: Pt): number[] => (inCore(p) ? CORE_Z : p.x > CORE.x0 && p.x < CORE.x1 ? NORTH_Z : OUT_Z);
const xFor = (p: Pt): number[] => (inCore(p) ? CORE_X : ALL_X);

/** Closest point on a street. */
export function nearestRoad(p: Pt): Pt {
  const x = near(xFor(p), p.x);
  const z = near(zFor(p), p.z);
  return Math.abs(x - p.x) < Math.abs(z - p.z) ? { x, z: p.z } : { x: p.x, z };
}

/** Street-following waypoints from a to b (Manhattan style, using the avenues that run through the old centre). */
export function roadRoute(a: Pt, b: Pt): Pt[] {
  const core = inCore(a) || inCore(b);
  const vx = near(core ? CORE_X : ALL_X, b.x);
  const ax = near(xFor(a), a.x);
  const pts: Pt[] = [];
  if (Math.abs(a.x - ax) < 9) {
    pts.push({ x: ax, z: a.z });
    if (ax !== vx) {
      const hz = near(zFor(a), b.z);
      pts.push({ x: ax, z: hz }, { x: vx, z: hz });
    }
  } else {
    const hz = near(zFor(a), a.z);
    pts.push({ x: a.x, z: hz }, { x: vx, z: hz });
  }
  pts.push({ x: vx, z: b.z }, { x: b.x, z: b.z });
  return pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) > 1);
}

/** Street spots roughly `dist` away, for police to arrive from. */
export function roadSpotsAround(p: Pt, dist: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const q = { x: p.x + Math.cos(a) * dist, z: p.z + Math.sin(a) * dist };
    if (q.x < WORLD_BOUNDS.minX + 10 || q.x > WORLD_BOUNDS.maxX - 10 || q.z < WORLD_BOUNDS.minZ + 10 || q.z > 90) continue;
    out.push(nearestRoad(q));
  }
  return out;
}

// ---------- Underworld jobs ----------
export type ContractId = 'parcel' | 'boost' | 'getaway' | 'rescue';

export interface ContractDef {
  id: ContractId;
  title: string;
  brief: string;
  risk: string;
  rep: number; // respect needed
  base: number;
  gain: number; // respect earned
  clean?: boolean; // paid in clean money
}

export const CONTRACTS: ContractDef[] = [
  { id: 'parcel', title: 'Midnight Parcel', brief: 'Collect a sealed smuggling crate and drop it across town before the buyer walks. Rival crew may be watching.', risk: 'Police tip-off likely', rep: 0, base: 420, gain: 6 },
  { id: 'boost', title: 'Boost to Order', brief: 'A collector wants one specific car. Steal it, shake anyone following, bring it to the chop shop in one piece.', risk: 'Alarm goes off', rep: 5, base: 650, gain: 8 },
  { id: 'rescue', title: 'The Taken', brief: 'A crew has snatched a shop owner\'s brother and wants ransom. Find where they hold him, beat the guards, get him home.', risk: '3 to 5 guards', rep: 12, base: 900, gain: 14, clean: true },
  { id: 'getaway', title: 'Getaway Driver', brief: 'Wait outside, pick up the crew, and lose every last police car before the safe house.', risk: '3 stars from the start', rep: 25, base: 1500, gain: 16 },
];

export const RANKS: [number, string][] = [[0, 'Nobody'], [10, 'Errand Runner'], [25, 'Known Face'], [50, 'Operator'], [90, 'Shot Caller'], [150, 'City Legend']];
export const rankFor = (rep: number): string => RANKS.filter(([r]) => rep >= r).pop()![1];
export const payFor = (c: ContractDef, rep: number): number => Math.round((c.base * (1 + Math.min(rep, 150) / 75)) / 10) * 10;
/** The fence keeps a cut; it shrinks as people trust you. */
export const fenceCut = (rep: number): number => Math.max(0.12, 0.3 - Math.min(rep, 150) * 0.0012);

export interface CrimeSave {
  rep: number;
  dirty: number;
  jobs: number;
  escapes: number;
  busts: number;
  bestStars: number;
}
export const newCrimeSave = (): CrimeSave => ({ rep: 0, dirty: 0, jobs: 0, escapes: 0, busts: 0, bestStars: 0 });

/** Kerbside spot in front of a block: reachable on foot and by car, never inside a building. */
export const kerb = (c: Cell): Pt => ({ x: c.cx, z: c.z1 + 5.4 });

/** Pick a block of the wanted kind between min and max metres away (falls back to the nearest fit). */
export function pickCell(kinds: ArchId[], from: Pt, min: number, max: number, rnd: () => number = Math.random): Cell {
  const all = CITY_CELLS.filter((c) => kinds.includes(c.arch));
  const d = (c: Cell): number => Math.hypot(c.cx - from.x, c.cz - from.z);
  const ok = all.filter((c) => d(c) >= min && d(c) <= max);
  if (ok.length) return ok[Math.floor(rnd() * ok.length) % ok.length];
  return [...all].sort((a, b) => Math.abs(d(a) - max) - Math.abs(d(b) - max))[0];
}
