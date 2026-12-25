// Everything either side of the trial: bail, the conditions that come with it, parole, and going out over the wall. Rules only.
import type { GunId } from './crime';
import type { GunCare, ItemId } from './inventory';
import { DAY } from './prison';
import type { Row } from './inside';
import { isKilling, weightOf, type CaseFile, type Interview } from './justice';
import type { Docket } from './trial';

export interface Seized { guns: Partial<Record<GunId, number>>; care: Partial<Record<GunId, GunCare>>; items: Partial<Record<ItemId, number>>; dirty: number }
export interface BailSave {
  amount: number;
  /** A bondsman put it up: his fee is gone, but you only owe the rest if you run. */
  bond: boolean;
  /** Seconds until you are due in court. */
  due: number;
  curfew: boolean;
  unarmed: boolean;
  /** Seconds you have spent breaking a condition. */
  breach: number;
  iv: Interview;
  investigator: boolean;
  motion: boolean;
  leaned: boolean;
}
import type { Accused } from './defence';
export interface LawSave {
  /** People arrested for attacking you, waiting for their own day in court. */
  theirs?: Accused[];
  bail: BailSave | null;
  missed: number;
  escapes: number;
  /** Out, and not supposed to be. */
  fugitive: boolean;
  /** Seconds left on licence after getting out early. */
  parole: number;
  /** What was still to serve when you left, added to the next sentence. */
  owed: number;
  /** In the middle of getting out. Closing the game puts you back in the cell. */
  breaking: boolean;
  /** Seconds until they count heads and find one missing. */
  count: number;
  full: number;
  heard: boolean;
  worked: boolean;
  seized: Seized | null;
  /** You left before they could. It is still waiting. */
  row?: Row;
  /** The case you are in the middle of. It can last for years. */
  docket?: Docket;
  /** What has been said in court lately, so that nobody says it again. */
  said?: string[];
  /** In Greywater, but only waiting: the sentence clock is counting down to a court date. */
  remand?: boolean;
}
export const newLaw = (): LawSave => ({ bail: null, missed: 0, escapes: 0, fugitive: false, parole: 0, owed: 0, breaking: false, count: 0, full: 0, heard: false, worked: false, seized: null });

// ---------- The bail hearing ----------
export type Worry = 'run' | 'danger' | 'record' | 'meddle';
export type Promise_ = 'ties' | 'curfew' | 'unarmed' | 'honest' | 'away' | 'insist';
/** What the prosecutor is afraid of, and the promise that answers it. The words are in trialLines.ts. */
export const ANSWERS: Record<Worry, Promise_> = { run: 'ties', danger: 'unarmed', record: 'honest', meddle: 'away' };

export interface Standing { arrests: number; missed: number; escapes: number; home: boolean; firms: number; trust: number; lawyer: boolean; /** Times you have asked before. */ asked?: number }
export interface Hearing { risk: number; worries: Worry[]; curfew: boolean; unarmed: boolean }
/** How much of a gamble you are. Under 16 you walk, 78 and over you stay in. Most people get bail: it is the price that hurts. */
export function openHearing(c: CaseFile, s: Standing): Hearing {
  const w = weightOf(c), risk = 10 + Math.min(40, w * 2.4) + (isKilling(c) ? 10 : 0) + Math.min(14, s.arrests * 2) + s.missed * 14 + s.escapes * 45 - (s.home ? 10 : 0) - Math.min(12, s.firms * 3) - (s.trust - 50) * 0.2 - (s.lawyer ? 8 : 0) - (s.asked ?? 0) * 14;
  const rank: [Worry, number][] = [['run', 10 + s.missed * 26 + s.escapes * 40 - (s.home ? 6 : 0)], ['danger', w * 3], ['record', s.arrests * 5 + s.missed * 10], ['meddle', c.proof.witness ? 9 + c.proof.witness * 12 : 0]];
  return { risk, worries: rank.filter((r) => r[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, w < 5 ? 1 : 3).map((r) => r[0]), curfew: false, unarmed: false };
}
export function promise(h: Hearing, worry: Worry, p: Promise_): 'good' | 'fine' | 'bad' {
  if (p === 'curfew') h.curfew = true;
  if (p === 'unarmed') h.unarmed = true;
  if (p === 'insist') { h.risk += 8; return 'bad'; }
  if (ANSWERS[worry] === p) { h.risk -= 13; return 'good'; }
  h.risk -= p === 'curfew' || p === 'unarmed' ? 9 : 3; // a condition is always worth something
  return 'fine';
}
export type Ruling = { kind: 'free' } | { kind: 'bail'; amount: number } | { kind: 'refused' };
/** `means` is what you have in the world. A price that does not hurt would not bring anybody back. */
export function rule(h: Hearing, c: CaseFile, means = 0): Ruling {
  if (h.risk >= 78) return { kind: 'refused' };
  if (h.risk < 16) return { kind: 'free' };
  const w = Math.min(20, weightOf(c));
  return { kind: 'bail', amount: Math.round((500 + w * 420 + h.risk * 26 + Math.min(400000, Math.max(0, means) * (0.015 + w * 0.006))) / 100) * 100 };
}
/** The bondsman keeps this whatever happens. */
export const bondFee = (amount: number): number => Math.round(amount * 0.12);
export const COURT_IN = 420;
/** Between one day in court and the next. */
export const NEXT_IN = 300;
/** The doors open this long before you are due. */
export const DOORS = 180;
export const BREACH_MAX = 40;

export type LawEvent = 'doors' | 'missed' | 'warn' | 'breached' | 'count' | 'spotted' | 'licence' | 'board';
/** One second of real time outside a cell. */
export function tickLaw(l: LawSave, now: { inside: boolean; armed: boolean; masked: boolean; hour: number; wanted: boolean; held: boolean }, rnd: () => number = Math.random): LawEvent[] {
  const out: LawEvent[] = [], b = l.bail;
  if (now.held) return out;
  if (b) {
    const was = b.due;
    b.due = Math.max(0, b.due - 1);
    if (was > DOORS && b.due <= DOORS) out.push('doors');
    if (b.due <= 0) out.push('missed');
    else if ((b.curfew && !now.inside && (now.hour >= 23 || now.hour < 5)) || (b.unarmed && now.armed && !now.inside)) {
      b.breach++;
      if (b.breach === 4) out.push('warn');
      if (b.breach >= BREACH_MAX) out.push('breached');
    }
  }
  if (l.parole > 0 && --l.parole <= 0) out.push('licence');
  if (l.count > 0 && --l.count <= 0) out.push('count');
  if ((l.fugitive || (l.docket && !b)) && l.count <= 0 && !now.inside && !now.wanted && rnd() < (now.masked ? 0.0012 : 0.006)) out.push('spotted');
  return out;
}

// ---------- Parole ----------
export const BOARD_MIN = DAY * 3;
/** The board sits once, half way through anything of three days or more. */
export const boardDue = (l: LawSave, left: number): boolean => !l.heard && l.full >= BOARD_MIN && left <= l.full / 2 && left > 5;
export type BoardAnswer = 'sorry' | 'plan' | 'system';
export const boardScore = (l: LawSave, busts: number, a: BoardAnswer[]): number => 46 + (l.worked ? 18 : 0) - Math.min(20, busts * 3) - l.escapes * 25 - l.missed * 10 + a.reduce((n, q) => n + (q === 'sorry' ? 8 : q === 'plan' ? 11 : -14), 0);
export const PAROLE_PASS = 55;
export const PAROLE_SEC = 300;

// ---------- Over the wall ----------
export type BreakId = 'shim' | 'van' | 'wall';
export interface BreakDef { id: BreakId; name: string; who: string; price: number; rep: number; text: string }
export const BREAKS: BreakDef[] = [
  { id: 'shim', name: 'Slip the lock', who: 'You', price: 0, rep: 0, text: 'A handcuff shim does cell doors too. Nobody helps, nobody knows, and no car is waiting.' },
  { id: 'van', name: 'The laundry van', who: 'Vesper', price: 2500, rep: 5, text: 'Pip blinds the cameras for a minute. The laundry is at the end of the block, and the van leaves with you in it.' },
  { id: 'wall', name: 'Make some noise', who: 'Kane\'s crew', price: 6000, rep: 15, text: 'They bring the front door in and fight beside you. There will be a gun under your pillow. Every siren in the city will come.' },
];
export const NEW_NAME = 8000;
/** Extra time for being caught on the way out. */
export const CAUGHT_EXTRA = DAY * 2;
/** Quietly out: how long before anybody counts. */
export const COUNT_IN = 80;
