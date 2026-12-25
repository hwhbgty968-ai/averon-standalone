// Being arrested, and not being arrested. Rules only: how they put you down, and what it takes to get out from under them.
import type { CaseFile } from './justice';

/** Where they do it: face down on the floor, sat on the kerb, or bent over the car. */
export type Takedown = 'floor' | 'curb' | 'car';
/** How well they have hold of you right now. */
export type Hold = 'grab' | 'down' | 'pin' | 'cuff' | 'held' | 'walk' | 'load' | 'back';
const GRIP: Record<Hold, number> = { grab: 0.85, down: 1, pin: 1.2, cuff: 1.2, held: 1.15, walk: 1, load: 1.05, back: 1.3 };

export interface Way { down: boolean; calm: boolean; drove: boolean; stars: number; curb: boolean; car: boolean; last?: Takedown | null }
/** Knocked down or running from a lot of them, it is the floor. Out of a car, it is the car. Hands up, they are nearly polite. Never the same twice running if there is a choice. */
export function pickTakedown(w: Way, rnd: () => number = Math.random): Takedown {
  if (w.down) return 'floor';
  const odds: [Takedown, number][] = [
    ['floor', w.calm ? 0.4 : 1.2 + w.stars * 0.35],
    ['car', w.car ? (w.drove ? 5 : 1.8) : 0],
    ['curb', w.curb ? (w.calm ? 3 : 1.6) : 0],
  ];
  const left = odds.filter(([k, n]) => n > 0 && k !== w.last), from = left.length ? left : odds.filter(([, n]) => n > 0);
  let r = rnd() * from.reduce((n, q) => n + q[1], 0);
  for (const [k, n] of from) if ((r -= n) <= 0) return k;
  return from[from.length - 1][0];
}

export interface Odds { stars: number; /** 0 to 100, from the gym. */ strength: number; /** Times you have already got away in this chase. */ slips: number }
export type Turn = 'free' | 'warn' | 'tase' | null;
export const KICK_CD = 0.95;
/** How long struggling can hold up any one part of it. */
export const STALL_MAX = 3.2;

/**
 * Pulling against them. Left and right in turn is worth the most, a kick that lands loosens everybody's grip, and stopping
 * for breath costs you. There is no part of an arrest where this cannot work, only parts where it is harder.
 */
export class Struggle {
  /** 0 is held fast, 1 is loose. */
  grip = 0;
  kicks = 0;
  pulls = 0;
  /** Seconds left of being no use to anybody. */
  stun = 0;
  tased = 0;
  /** How hard you are moving right now, for the look of it. 0 to 1. */
  buck = 0;
  side: 1 | -1 = 1;
  private kickCd = 0;
  private slack = 0;
  private hot = 0;
  private warned = false;
  private last = 0;
  constructor(private o: Odds) {}

  private get worth(): number { return (0.85 + Math.min(100, Math.max(0, this.o.strength)) / 180) / (1 + Math.max(0, this.o.stars - 1) * 0.06 + this.o.slips * 0.14); }
  /** Has anybody got grounds to write "resisting" on a form. */
  get fought(): boolean { return this.kicks > 0 || this.pulls >= 4; }
  get canKick(): boolean { return this.kickCd <= 0 && this.stun <= 0; }
  /** They cannot get on with it while you are doing that. */
  get stalling(): boolean { return this.grip > 0.42 && this.stun <= 0; }

  pull(side: 1 | -1 | 0, hold: Hold): void {
    if (this.stun > 0) return;
    const same = side !== 0 && side === this.last;
    this.last = side; this.side = side || (this.side === 1 ? -1 : 1);
    this.pulls++;
    this.buck = Math.min(1, this.buck + 0.4);
    this.grip = Math.min(1, this.grip + (0.05 * this.worth * (same ? 0.5 : side === 0 ? 0.8 : 1)) / GRIP[hold]);
  }
  /** Starts a kick. It has not landed yet. */
  kick(): boolean {
    if (!this.canKick) return false;
    this.kickCd = KICK_CD; this.buck = 1;
    return true;
  }
  /** And now it has. */
  land(hold: Hold): void {
    this.kicks++; this.slack = 0.8;
    this.grip = Math.min(1, this.grip + (0.12 * this.worth) / GRIP[hold]);
  }

  tick(dt: number, hold: Hold): Turn {
    this.kickCd = Math.max(0, this.kickCd - dt); this.slack = Math.max(0, this.slack - dt); this.buck = Math.max(0, this.buck - dt * 1.6);
    if (this.stun > 0) { this.stun = Math.max(0, this.stun - dt); return null; }
    if (this.grip >= 1) return 'free';
    if (this.slack <= 0) this.grip = Math.max(0, this.grip - dt * 0.14 * GRIP[hold]);
    if (this.grip > 0.35) this.hot += dt; else this.hot = Math.max(0, this.hot - dt * 0.4);
    if (this.tased || hold === 'back') return null; // one each
    if (this.warned && this.hot > 3.4) { this.tased++; this.hot = 0; this.stun = 1.15; this.grip *= 0.45; this.buck = 0; return 'tase'; }
    if (!this.warned && this.hot > 1.7) { this.warned = true; return 'warn'; }
    return null;
  }
}

/** What fighting them adds to the file. They were there, so there is no arguing about who saw it. */
export function chargeFight(c: CaseFile, f: { fought: boolean; kicks: number }): void {
  if (!f.fought) return;
  c.charges.resist = Math.min(4, (c.charges.resist ?? 0) + 1);
  if (f.kicks) {
    c.charges.assault = Math.min(4, (c.charges.assault ?? 0) + 1);
    if (c.fight) c.fight.others++; // whoever started the other one, it was not this officer
  }
  c.proof.officer = Math.min(1.6, (c.proof.officer ?? 0) + 0.35);
}

/** Working your hands out of a pair of handcuffs, per second. Not while anybody is watching. */
export const slipRate = (o: { shim: boolean; near: boolean; moving: boolean }): number => (o.near ? 0 : (o.shim ? 0.5 : 0.075) * (o.moving ? 0.6 : 1));
