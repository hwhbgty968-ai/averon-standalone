// Crime rules with no graphics in them: wanted level, evasion, police road routing, underworld jobs and pay.
import { newWord, type Word } from './street';
import { newCase, type CaseFile } from './justice';
import type { Member, Op } from './ops';
import type { Thread } from './saga';
import type { AgencySave } from './agency';
import type { DeepSave } from './deep';
import { CITY_CELLS, CORE, LINES, WORLD_BOUNDS, type ArchId, type Cell } from './cityPlan';

export type CrimeKind = 'brandish' | 'deal' | 'plane' | 'assault' | 'knockout' | 'mugging' | 'shoplift' | 'theft' | 'carjack' | 'robbery' | 'hit_officer' | 'hit_ped' | 'ram_police' | 'fled_stop' | 'tip' | 'gunfire' | 'murder' | 'gang_kill' | 'shot_officer' | 'warrant';

export const CRIMES: Record<CrimeKind, { heat: number; label: string }> = {
  assault: { heat: 9, label: 'Assault' },
  knockout: { heat: 14, label: 'Aggravated assault' },
  mugging: { heat: 18, label: 'Mugging' },
  shoplift: { heat: 10, label: 'Shoplifting' },
  theft: { heat: 14, label: 'Vehicle theft' },
  carjack: { heat: 24, label: 'Carjacking' },
  robbery: { heat: 56, label: 'Armed-response robbery alarm' },
  hit_officer: { heat: 30, label: 'Assaulting an officer' },
  hit_ped: { heat: 18, label: 'Hit and run' },
  ram_police: { heat: 14, label: 'Ramming a police car' },
  fled_stop: { heat: 34, label: 'Fleeing a police stop' },
  gunfire: { heat: 26, label: 'Shots fired' },
  murder: { heat: 62, label: 'Homicide' },
  gang_kill: { heat: 30, label: 'Gang shooting' },
  shot_officer: { heat: 60, label: 'Officer shot' },
  warrant: { heat: 57, label: 'Warrant issued for your arrest' },
  plane: { heat: 46, label: 'Aircraft theft' },
  deal: { heat: 12, label: 'Buying from a dealer' },
  tip: { heat: 32, label: 'Police got a tip-off' },
  brandish: { heat: 16, label: 'Waving a gun about' },
};
CRIMES.robbery.label = 'Store robbery';

export const STEPS = [10, 30, 55, 80, 110];
export const MAX_HEAT = 140;

export interface EvadeCtx {
  seen: boolean;
  /** Distance from the last place the police saw you. */
  fromLast: number;
  hiding: 'none' | 'indoors' | 'home';
  /** They are looking for a car you are no longer in. */
  clean?: boolean;
}

export interface TrailCtx {
  /** Distance to the nearest officer with a clear view of you, or Infinity. */
  cop: number;
  kmh: number;
  driving: boolean;
  armed: boolean;
}

/**
 * What the police actually know: which car (or that you were on foot). Change cars where nobody can see and they go on
 * looking for the old one, unless you make it obvious or the new car gets reported.
 */
export class Trail {
  /** What they are looking for, and what you are in. 'foot' is no car at all. */
  known: string | null = null;
  knownName = '';
  ride = 'foot';
  rideName = 'on foot';
  clean = false;
  /** 0..1: how sure an officer nearby is that it is you. */
  doubt = 0;
  private reports = new Map<string, number>();

  /** The police have a description of whatever you are in right now. */
  describe(): void {
    this.known = this.ride;
    this.knownName = this.rideName;
    this.clean = false;
    this.doubt = 0;
    this.reports.set(this.ride, 0);
  }

  /** Somebody will phone this car in after a while. */
  tell(ride: string, sec: number): void { this.reports.set(ride, Math.min(sec, this.reports.get(ride) ?? Infinity)); }
  hot(ride = this.ride): boolean { return (this.reports.get(ride) ?? Infinity) <= 0; }
  callIn(): number | null { const t = this.reports.get(this.ride); return t !== undefined && t > 0 ? t : null; }

  /** You are now in something else. `watched` means the police saw it happen. */
  swap(ride: string, name: string, wanted: boolean, watched: boolean): 'same' | 'watched' | 'hot' | 'clean' {
    if (ride === this.ride) return 'same';
    this.ride = ride;
    this.rideName = name;
    if (!wanted) return 'same';
    if (watched) { this.describe(); return 'watched'; }
    if (this.hot()) { this.describe(); return 'hot'; }
    this.clean = true;
    this.doubt = 0;
    return 'clean';
  }

  /** Returns why your cover is gone, if it is. */
  tick(dt: number, wanted: boolean, c: TrailCtx): 'reported' | 'made' | null {
    for (const [k, t] of this.reports) if (t > 0) this.reports.set(k, Math.max(0, t - dt));
    if (!wanted || !this.clean) return null;
    if (this.hot()) { this.describe(); return 'reported'; }
    const face = c.driving ? 9 : 16; // close enough to recognise you
    const rate = c.cop < face ? 0.8 : c.armed && !c.driving && c.cop < 34 ? 1.2 : c.driving && c.kmh > 85 && c.cop < 50 ? 0.6 : -0.3;
    this.doubt = Math.max(0, this.doubt + rate * dt);
    if (this.doubt < 1) return null;
    this.describe();
    return 'made';
  }

  clear(): void { this.known = null; this.knownName = ''; this.clean = false; this.doubt = 0; }
}

/** Wanted level. Stars come from heat, and only drop by breaking line of sight and staying lost long enough. */
export class WantedLevel {
  heat = 0;
  unseen = 0;
  evade = 0;
  stars = 0;
  /** How hard the police look: set by the president's policing budget. */
  vigor = 1;

  add(kind: CrimeKind): number {
    this.heat = Math.min(MAX_HEAT, this.heat + CRIMES[kind].heat);
    const before = this.stars;
    this.stars = Math.max(this.stars, STEPS.filter((s) => this.heat >= s).length);
    this.evade = 0;
    return this.stars - before;
  }

  /** Seconds you must stay lost before the police give up. */
  get evadeNeeded(): number {
    return (8 + this.stars * 8) * this.vigor;
  }

  get radius(): number {
    return 45 + this.stars * 22;
  }

  get searching(): boolean {
    return this.stars > 0 && this.unseen > 2.5;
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
    this.evade += dt * (ctx.clean ? Math.max(rate, 1) * 2.4 : rate);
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
export type ContractId = 'parcel' | 'boost' | 'getaway' | 'rescue' | 'takedown';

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
  { id: 'takedown', title: 'Rival Crew', brief: 'A rival boss is moving in on this side of the city. Go to their yard and take down the whole crew. They will be armed.', risk: 'Armed guards. Bring a gun and armour', rep: 30, base: 2200, gain: 20 },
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
  fenced: number;
  guns: Partial<Record<GunId, number>>; // spare rounds per owned gun
  armour: number;
  quiet: boolean; // older saves only: suppressors now belong to each gun
  hits: { id: string; at: number }[]; // contracts running (game-seconds left)
  gone: Record<string, number>; // rival id -> times removed
  case: CaseFile;
  custody?: boolean;
  /** Somebody from below trusts you. Until then the menus say nothing about any of this. */
  contact: boolean;
  word?: Word;
  /** Who has told you something they should not have. */
  whispers: string[];
  invited: boolean;
  /** The door has opened for you once, and always will. */
  inside: boolean;
  ways: string[];
  standing: number;
  favour: number;
  /** Seconds until you can ask again, and seconds left of what is running. */
  rest: Record<string, number>;
  on: Record<string, number>;
  judge: boolean;
  tales: string[];
  tip?: { ticker: string; left: number };
  cartel?: boolean;
  debt?: { sum: number; left: number };
  ops: Op[];
  crew: Member[];
  /** Which strangers are looking for work this week. */
  face: number;
  seq: number;
  /** The old man with the canvas bag, the people who do not exist, and the streets under the streets. */
  wick?: Thread;
  agency?: AgencySave;
  deep?: DeepSave;
}

// ---------- The Undercroft: how you get in, and what is sold there ----------
export type GunId = 'sidewinder' | 'longhorn' | 'hornet' | 'drover';
export interface GunDef { id: GunId; name: string; blurb: string; price: number; ammoPrice: number; mag: number; pack: number; dmg: number; rate: number; range: number; spread: number; pellets: number; auto: boolean; kick: number; reload: number; slot: 'side' | 'long'; kg: number }
export const GUNS: GunDef[] = [
  { id: 'sidewinder', name: 'Sidewinder', blurb: 'Compact pistol. Accurate, easy to hide.', price: 900, ammoPrice: 60, mag: 12, pack: 36, dmg: 17, rate: 0.24, range: 60, spread: 0.008, pellets: 1, auto: false, kick: 0.014, reload: 1.3, slot: 'side', kg: 0.9 },
  { id: 'longhorn', name: 'Longhorn', blurb: 'Pump shotgun. Ends an argument up close, useless down the street.', price: 2200, ammoPrice: 90, mag: 6, pack: 18, dmg: 9, rate: 0.85, range: 22, spread: 0.055, pellets: 7, auto: false, kick: 0.05, reload: 2.4, slot: 'long', kg: 3.4 },
  { id: 'hornet', name: 'Hornet', blurb: 'Fast little SMG. Hold to fire, and watch it climb.', price: 3600, ammoPrice: 110, mag: 30, pack: 90, dmg: 10, rate: 0.085, range: 45, spread: 0.022, pellets: 1, auto: true, kick: 0.009, reload: 1.8, slot: 'side', kg: 2.3 },
  { id: 'drover', name: 'Drover', blurb: 'Carbine. Hits hard a long way off, and everybody can see you carrying it.', price: 6800, ammoPrice: 160, mag: 30, pack: 90, dmg: 19, rate: 0.11, range: 110, spread: 0.011, pellets: 1, auto: true, kick: 0.015, reload: 2.2, slot: 'long', kg: 3.6 },
];
export const ARMOUR_PRICE = 500;
export const CLEAN_PRICE = 700;
export const GUARD_PRICE = 1200;

export interface RivalDef { id: string; name: string; blurb: string; price: number; chance: number; payout: number; gain: number }
export const RIVALS: RivalDef[] = [
  { id: 'dutch', name: 'Dutch Varga', blurb: 'Runs stolen cars out of the docks. Sloppy, few guards.', price: 1500, chance: 0.8, payout: 2600, gain: 8 },
  { id: 'sable', name: 'Sable Quinn', blurb: 'Protection rackets across downtown. Careful, moves every night.', price: 3500, chance: 0.6, payout: 6800, gain: 14 },
  { id: 'crowe', name: 'Emmett Crowe', blurb: 'Owns half the judges he meets. Hardest target in the city.', price: 8000, chance: 0.42, payout: 19000, gain: 26 },
];
export const HIT_SECONDS = 90;

/** The dockside block whose street hides the way in: the closest yard to the old centre. */
export const UNDERCROFT: Cell = CITY_CELLS.filter((c) => c.arch === 'warehouses' || c.arch === 'containers').sort((a, b) => Math.hypot(a.cx, a.cz) - Math.hypot(b.cx, b.cz))[0];
export const undercroftDoor = (): Pt => ({ x: UNDERCROFT.cx, z: UNDERCROFT.z1 + 1.3 });
export const newCrimeSave = (): CrimeSave => ({ rep: 0, dirty: 0, jobs: 0, escapes: 0, busts: 0, bestStars: 0, fenced: 0, guns: {}, armour: 0, quiet: false, hits: [], gone: {}, case: newCase(),
  contact: false, word: newWord(), whispers: [], invited: false, inside: false, ways: [], standing: 0, favour: 0, rest: {}, on: {}, judge: false, tales: [], ops: [], crew: [], face: 1, seq: 1 });
/** Saves from before: people who had already earned their way in stay in, and people in the trade keep their contacts. */
export function upgradeCrime(c: Partial<CrimeSave>): CrimeSave {
  const q = { ...newCrimeSave(), ...c };
  // Older saves switched this on for a bit of dirty money or a night in a cell. Only people really in the trade keep it.
  if (!c.word) { q.word = newWord(); q.contact = !!(q.jobs || q.fenced || q.inside || q.invited || q.ops.length || q.crew.length); }
  if (q.jobs >= 2 && q.bestStars >= 2 && q.fenced >= 1000) { q.inside = q.invited = true; q.ways = ['steel']; q.standing = q.favour = 6; }
  return q;
}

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
