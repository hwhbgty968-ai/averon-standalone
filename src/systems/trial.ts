// One criminal case, from the first hearing to the verdict: how long it takes, who gives evidence, and what questioning them does.
// Rules only. The words are in trialLines.ts. One day on the calendar is a month, so a year is twelve days.
import { factors, claim, proven, tooMuch, type Fight } from './defence';
import { PROOFS, arguable, evidence, isKilling, type CaseFile, type Interview, type Proof } from './justice';
import { being, type Being } from './people';
import type { Ally, LawyerId, Wait } from './lawyer';
import {
  ANGLES, ASKED, DELAYS, EVENTS, FIGHT_ASKED, GRILL, GRILL_FIGHT, GRILL_CONFESSED, GRILL_LIED, JURORS, KIND_OF, SLIPS, TRAPS,
  type Angle, type Closing2, type EventId, type Fact, type Kind, type Objection, type Theory, type Topic,
} from './trialLines';

type Rnd = () => number;
export interface Point { /** Index into ANGLES[kind], and its name: the name is what counts, because the list grows. */ a: number; id?: string; weak: boolean; i: number; asked?: boolean }
export interface Witness {
  p: Proof | 'detective'; kind: Kind; seed: number; pts: Point[];
  /** Something said that should not have been, waiting for somebody to object. */
  slip: [Objection, number] | null;
  trap: number;
  /** What they are worth to the prosecution, and how many times you have found the hole. */
  power: number; hits: number;
  done?: boolean; broke?: boolean;
  /** Not turning up: a statement is read out instead. */
  gone?: boolean;
}
export type Step = 'plea' | 'bail' | 'jury' | 'open' | 'call' | 'defence' | 'close';
export interface Prep { investigator: boolean; motion: boolean; leaned: boolean }
export interface Docket {
  /** Heard by one judge in a morning, not by twelve people over a year. */
  minor: boolean;
  /** What the police wrote down for a small arrest. */
  hold?: { reason: string; stars: number };
  step: Step; n: number;
  /** Months since the arrest, and how many of them were spent inside. */
  months: number; held: number;
  /** One of the cases that takes years. */
  saga: boolean;
  trail: { m: number; text: string }[];
  breaks: number[]; sit: number; tries: number;
  iv: Interview; lawyer: boolean; prep: Prep;
  list: Witness[]; guilt: number; trust: number; bars: number[];
  /** Every point in it knows its own name. */
  named?: boolean;
  /** How good your claim of self-defence is, once you have made it. */
  claim?: number;
  theory?: Theory; events: EventId[]; defence: string[];
  refused: number;
  /** Who is defending you, who they have found to speak for you, and what they have been up to. */
  by?: LawyerId; mine?: Ally[]; log?: { m: number; text: string }[];
  /** The time until the next date, being lived through. */
  wait?: Wait;
  /** Plead guilty, and it is this. */
  offer?: { sec: number; fine: number };
}

/** Something from the list that has not been used lately. When everything has, it starts again. */
export function pick<T>(mem: string[], tag: string, list: readonly T[], rnd: Rnd = Math.random): number {
  const key = (i: number): string => `${tag}:${i}`;
  let free = list.map((_, i) => i).filter((i) => !mem.includes(key(i)));
  if (!free.length) {
    for (let k = mem.length - 1; k >= 0; k--) if (mem[k].startsWith(`${tag}:`)) mem.splice(k, 1);
    free = list.map((_, i) => i);
  }
  const i = free[Math.floor(rnd() * free.length) % free.length];
  mem.push(key(i));
  if (mem.length > 260) mem.splice(0, mem.length - 260);
  return i;
}
export const say = <T>(mem: string[], tag: string, list: readonly T[], rnd: Rnd = Math.random): T => list[pick(mem, tag, list, rnd)];

const roll = (a: number, b: number, rnd: Rnd): number => a + Math.floor(rnd() * (b - a + 1));
const shuffle = <T>(l: T[], rnd: Rnd): T[] => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
const clamp = (v: number, a = 0, b = 100): number => Math.max(a, Math.min(b, v));

export const monthsWord = (n: number): string => {
  const y = Math.floor(n / 12), m = n % 12, ms = `${m} month${m === 1 ? '' : 's'}`;
  return n <= 0 ? 'a few days' : y === 0 ? ms : `${y === 1 ? 'a year' : `${y} years`}${m ? ` and ${ms}` : ''}`;
};
const HOURS = ['midnight', 'one in the morning', 'two in the morning', 'three in the morning', 'four in the morning', 'five in the morning', 'six in the morning', 'seven in the morning', 'eight in the morning', 'nine in the morning', 'ten in the morning', 'eleven in the morning', 'midday', 'one in the afternoon', 'two in the afternoon', 'three in the afternoon', 'four in the afternoon', 'five in the afternoon', 'six in the evening', 'seven in the evening', 'eight in the evening', 'nine at night', 'ten at night', 'eleven at night'];
/** Put the time, the place and the weather of the real thing into a line. */
export function fill(text: string, c: CaseFile, months = 0): string {
  const at = c.at, wet = !!at?.wet;
  return text.replace(/\{hour\}/g, HOURS[Math.floor(at?.hour ?? 22) % 24]).replace(/\{place\}/g, at?.place ?? 'the city').replace(/\{months\}/g, monthsWord(months))
    .replace(/\{sky\}/g, wet ? 'pouring with rain' : 'dry').replace(/\{wrongsky\}/g, wet ? 'a lovely clear evening' : 'raining very hard');
}

// ---------- The interview ----------
export interface Question { topic: Topic; i: number }
/** Something easy, the strongest proof they have got, and something at the end that nobody expects. */
export function questions(c: CaseFile, mem: string[], rnd: Rnd = Math.random): Question[] {
  const ask = (t: Topic): Question => { const l = ASKED.map((q, i) => ({ q, i })).filter((o) => o.q[0] === t); return { topic: t, i: l[pick(mem, `iv.${t}`, l, rnd)].i }; };
  const proofs = (Object.keys(c.proof) as Proof[]).sort((a, b) => PROOFS[b].power * c.proof[b]! - PROOFS[a].power * c.proof[a]!).slice(0, 4);
  const out = [ask('any'), ...proofs.map(ask)];
  if (proofs.length < 3 && proofs[0]) out.push(ask(proofs[0]));
  out.push(ask('any'));
  return out;
}

/** What he asks once you have said that you were in the fight: only about things that happened. */
export function fightQuestions(f: Fight, mem: string[], rnd: Rnd = Math.random): number[] {
  const is: Record<Fact, boolean> = { any: true, gun: f.theirs === 'fists' && (f.yours === 'gun' || f.yours === 'thrown'), theirgun: f.theirs === 'gun', after: f.after > 0, clean: !f.after && f.end === 'up', back: f.back, stood: !f.back && f.first !== 'you', foes: f.foes > 1, hurt: f.took >= 9, nohurt: f.took < 3 && f.first !== 'you', words: !!f.cause && f.cause !== 'job', dead: f.end === 'dead', you: f.first === 'you' };
  const l = shuffle(FIGHT_ASKED.map((q, i) => ({ q, i })).filter((o) => is[o.q.when]), rnd).sort((a, b) => (a.q.when === 'any' ? 1 : 0) - (b.q.when === 'any' ? 1 : 0)).slice(0, 4);
  for (const o of l) mem.push(`fq:${o.i}`);
  return l.map((o) => o.i);
}
/** The straight answer is worth something even when it hurts. Anything else had better not be checked. */
export function replyFight(iv: Interview, f: Fight, i: number, straight: boolean, rnd: Rnd = Math.random): 'straight' | 'bad' | 'caught' | 'believed' {
  const bad = !!FIGHT_ASKED[i].bad;
  if (straight) { iv.trust = clamp(iv.trust + (bad ? 9 : 5)); iv.evidence = clamp(iv.evidence + (bad ? 3 : -4)); return bad ? 'bad' : 'straight'; }
  if (rnd() < (proven(f) ? 0.72 : 0.34)) { iv.caught++; iv.trust = clamp(iv.trust - 14); iv.evidence = clamp(iv.evidence + 5); return 'caught'; }
  iv.evidence = clamp(iv.evidence - (bad ? 6 : 0));
  return 'believed';
}

// ---------- Opening a case ----------
const usable = (a: Angle, c: CaseFile): boolean => { const h = c.at?.hour ?? 22, night = h < 6.5 || h > 19.5; return !a.when || (a.when === 'fight' ? arguable(c) && c.fight!.first !== 'you' : a.when === 'mine' ? arguable(c) && c.fight!.first === 'you' && c.fight!.saw > 0 : a.when === 'gun' ? !!c.proof.ballistics : a.when === 'night' ? night : !night); };
/** A trial that was saved before points had names. Two were later put in at the front of what an eyewitness can say, so everything after them may have moved. */
export function name(d: Docket, c: CaseFile, mem: string[] = []): void {
  d.named = true;
  const old = d.list.flatMap((w) => (w.kind === 'eye' ? w.pts.filter((p) => !p.id) : [])), E = ANGLES.eye, by = E.findIndex((a) => a.id === 'light');
  const line = (l: Angle | undefined, p: Point): boolean => !!(l && (p.weak ? l.weak : l.sound)[p.i]);
  // It has to be a line that exists, and one that suits the night it happened; best of all, one that is down as having been said
  const fits = (n: number): number => old.reduce((t, p) => { const l = E[p.a + n]; return t + (line(l, p) && usable(l, c) && l.only !== (p.weak ? 'sound' : 'weak') ? 1 : 0) + (l && mem.includes(`eye.${l.id}.${p.weak ? 'w' : 's'}:${p.i}`) ? 2 : 0); }, 0);
  const n = old.length && fits(by) > fits(0) ? by : 0;
  for (const w of d.list) for (const p of w.pts) {
    if (p.id) continue;
    if (w.kind === 'eye') p.a += n;
    const l = ANGLES[w.kind][p.a] ?? ANGLES[w.kind][0];
    p.a = ANGLES[w.kind].indexOf(l); p.id = l.id;
    if (!line(l, p)) p.i = 0;
  }
}
/** Officers, experts and people off the street all have faces and names, and none of them is anybody you know. */
const stranger = (rnd: Rnd): number => 10000 + Math.floor(rnd() * 180000);

function summon(c: CaseFile, p: Witness['p'], power: number, taken: Set<string>, mem: string[], rnd: Rnd, seed = stranger(rnd), n = 4): Witness {
  const kind: Kind = p === 'detective' ? 'detective' : KIND_OF[p], strong = p === 'detective' ? 0.9 : c.proof[p] ?? 0.6;
  const all = ANGLES[kind].map((a, i) => ({ a, i })).filter((o) => usable(o.a, c) && !taken.has(`${kind}${o.i}`));
  const pool = all.length >= 3 ? all : ANGLES[kind].map((a, i) => ({ a, i })).filter((o) => usable(o.a, c));
  const fresh = shuffle(pool.filter((o) => !mem.includes(`${kind}.a:${o.i}`)), rnd), rest = shuffle(pool.filter((o) => mem.includes(`${kind}.a:${o.i}`)), rnd);
  const all2 = [...fresh, ...rest], key = all2.filter((o) => o.a.only), got = [...key, ...all2.filter((o) => !o.a.only)].slice(0, Math.min(n, pool.length)); // who started it always comes up
  // The better the evidence, the fewer holes in it. There is always one, and never nothing but.
  const holes = clamp(Math.round(got.length * (0.8 - strong * 0.32)), 1, Math.max(1, got.length - 1));
  const only = (k: number): string => got[k].a.only ?? '', weak = new Set([...shuffle(got.map((_, k) => k).filter((k) => only(k) !== 'sound'), rnd)].sort((a, b) => (only(b) === 'weak' ? 1 : 0) - (only(a) === 'weak' ? 1 : 0)).slice(0, holes));
  const pts = got.map((o, k): Point => {
    taken.add(`${kind}${o.i}`); mem.push(`${kind}.a:${o.i}`);
    const w = weak.has(k), list: readonly unknown[] = w ? o.a.weak : o.a.sound;
    return { a: o.i, id: o.a.id, weak: w, i: pick(mem, `${kind}.${o.a.id}.${w ? 'w' : 's'}`, list, rnd) };
  });
  const what = (['hearsay', 'guess', 'leading', 'unfair'] as Objection[])[Math.floor(rnd() * 4) % 4];
  const lay = kind === 'eye';
  const slip: Witness['slip'] = rnd() < (lay ? 0.7 : 0.4) ? [lay ? what : 'leading', pick(mem, `slip.${lay ? what : 'leading'}`, SLIPS[lay ? what : 'leading'], rnd)] : null;
  const traps = lay ? 'eye' : kind === 'officer' || kind === 'detective' ? 'officer' : 'expert';
  return { p, kind, seed, pts, slip, trap: pick(mem, `trap.${traps}`, TRAPS[traps], rnd), power, hits: 0 };
}
export const trapOf = (w: Witness): [string, string] => TRAPS[w.kind === 'eye' ? 'eye' : w.kind === 'officer' || w.kind === 'detective' ? 'officer' : 'expert'][w.trap];
export const angleOf = (w: Witness, p: Point): Angle => (p.id && ANGLES[w.kind].find((a) => a.id === p.id)) || ANGLES[w.kind][p.a] || ANGLES[w.kind][0];

export const eyes = (c: CaseFile): number => { const s = c.proof.witness ?? 0; return s <= 0 ? 0 : 1 + (s > 0.6 ? 1 : 0) + (s > 1.15 ? 1 : 0); };
function witnesses(c: CaseFile, minor: boolean, ev: number, mem: string[], rnd: Rnd): Witness[] {
  const taken = new Set<string>(), proofs = (Object.keys(c.proof) as Proof[]).filter((p) => (c.proof[p] ?? 0) > 0.05).sort((a, b) => PROOFS[b].power * c.proof[b]! - PROOFS[a].power * c.proof[a]!);
  const total = proofs.reduce((n, p) => n + PROOFS[p].power * c.proof[p]!, 0) || 1, pool = ev * 0.6 + 10;
  const part = (p: Proof): number => (PROOFS[p].power * c.proof[p]! * pool) / total;
  const seen = [...(c.seen ?? [])], first: Witness[] = [], rest: Witness[] = [];
  const many = minor ? Math.min(1, eyes(c)) : eyes(c);
  for (let k = 0; k < many; k++) (k ? rest : first).push(summon(c, 'witness', part('witness') / many, taken, mem, rnd, seen.shift(), k ? 4 : 5));
  for (const p of proofs) if (p !== 'witness') rest.push(summon(c, p, part(p), taken, mem, rnd, undefined, 3));
  const cap = minor ? 2 : isKilling(c) ? 6 : 5;
  const list = [...first, ...rest].slice(0, minor ? cap : cap - 1);
  // The eyewitness everybody came to see goes first, and the rest in whatever order they could get a day off work
  const out = [...list.slice(0, 1), ...shuffle(list.slice(1), rnd)];
  if (!minor) out.push(summon(c, 'detective', 6, taken, mem, rnd, 62, 3));
  return out;
}

const bar = (rnd: Rnd): number => 34 + (rnd() + rnd() + rnd()) * 14;
const start = (iv: Interview): number => 28 + iv.evidence * 0.2 + (iv.confessed ? 11 : 0) + iv.caught * 3;

export function openDocket(c: CaseFile, iv: Interview, mem: string[], o: { minor?: boolean; hold?: Docket['hold'] } = {}, rnd: Rnd = Math.random): Docket {
  const minor = !!o.minor, killing = isKilling(c), saga = !minor && rnd() < (killing ? 0.36 : 0.22);
  const list = witnesses(c, minor, iv.evidence, mem, rnd), k = list.length;
  // One day in court for the small ones, two for serious, three when somebody has died
  const breaks = minor ? [] : killing || saga ? [...new Set([Math.ceil(k / 3), Math.ceil((k * 2) / 3)])].filter((n) => n > 0 && n < k) : [Math.ceil(k / 2)].filter((n) => n < k);
  return {
    minor, hold: o.hold, step: minor ? 'plea' : 'bail', n: 0, months: 0, held: 0, saga, trail: [{ m: 0, text: 'Arrested and charged' }], breaks, sit: 0, tries: 1,
    iv: { ...iv }, lawyer: iv.lawyer, prep: { investigator: false, motion: false, leaned: false },
    list, guilt: start(iv), trust: iv.trust, bars: minor ? [47] : Array.from({ length: 12 }, () => bar(rnd)), events: [], defence: [], refused: 0,
  };
}
/** Caught again before it was over, for something else. The new evidence joins the old. */
export function reopen(d: Docket, c: CaseFile, mem: string[], rnd: Rnd = Math.random): void {
  d.guilt += 5; d.trust = clamp(d.trust - 8);
  const taken = new Set<string>();
  for (const p of Object.keys(c.proof) as Proof[]) if (!d.list.some((w) => w.p === p) && d.list.length < 7) d.list.splice(Math.max(d.n, d.list.length - 1), 0, summon(c, p, PROOFS[p].power * c.proof[p]! * 0.5, taken, mem, rnd, undefined, 3));
}

// ---------- Waiting ----------
export interface Leg { m: number; text: string }
/** Not today. Before a trial there are several of these; between days in court, one. */
export function adjourn(d: Docket, killing: boolean, mem: string[], rnd: Rnd = Math.random): Leg[] {
  const before = d.step === 'jury', out: Leg[] = [];
  const legs = d.minor ? 1 : before ? (killing ? roll(2, 3, rnd) : roll(1, 2, rnd)) + (d.saga ? roll(2, 3, rnd) : 0) : 1;
  for (let i = 0; i < legs; i++) {
    const m = d.minor ? roll(1, 3, rnd) : before ? (d.saga ? roll(5, 12, rnd) : roll(2, 6, rnd)) : d.saga ? roll(4, 10, rnd) : roll(1, 4, rnd);
    out.push({ m, text: say(mem, 'delay', DELAYS, rnd) });
    d.months += m;
    d.trail.push({ m: d.months, text: before && i === legs - 1 ? 'A date for the trial, at last' : before ? 'Put back again' : `Day ${d.sit} in court` });
  }
  if (d.trail.length > 12) d.trail.splice(1, d.trail.length - 12);
  return out;
}
export const monthsOf = (l: Leg[]): number => l.reduce((n, q) => n + q.m, 0);

// ---------- The jury ----------
export const STRIKES = 3, SHOWN = 6;
export function seat(d: Docket, i: number, lean: number, rnd: Rnd = Math.random): void { d.bars[i] = bar(rnd) + lean * 9; }
export const candidates = (mem: string[], rnd: Rnd = Math.random): number[] => Array.from({ length: SHOWN }, () => pick(mem, 'juror', JURORS, rnd));
/** The prosecutor gets a say as well, and goes for whoever likes you best. */
export function theirStrike(d: Docket, kept: { i: number; lean: number }[], rnd: Rnd = Math.random): boolean {
  const best = kept.find((q) => q.lean > 0);
  if (!best || rnd() > 0.55) return false;
  d.bars[best.i] = bar(rnd);
  return true;
}
/** How each of them looks from where you are sitting: for you, against you, or not sure. */
export const faces = (d: Docket): ('g' | 'n' | 'u')[] => d.bars.map((b) => (d.guilt - b > 5 ? 'g' : d.guilt - b < -5 ? 'n' : 'u'));
export function setTheory(d: Docket, t: Theory): void {
  d.theory = t;
  if (t === 'other') d.guilt += d.iv.confessed ? 5 : -3;
  else if (t === 'doubt') d.guilt += d.iv.evidence < 55 ? -4 : 0;
  else if (t === 'defence') d.guilt += 10 - (d.claim ?? 0) * 0.44;
  else { d.guilt += 4; d.trust = clamp(d.trust + 10); }
}
/** You were there, you did it, and you had to. From here on everything hangs on who started it. */
export function plead(d: Docket, f: Fight, arrests = 0): number { d.claim = claim(f, { arrests }); setTheory(d, 'defence'); if (tooMuch(f)) d.guilt += 11; return d.claim; } // they can believe every word of it and still think it was too much
/** What helps and what hurts, biggest first. */
export const weigh = (f: Fight, arrests = 0): { text: string; by: number }[] => factors(f, { arrests }).sort((a, b) => Math.abs(b.by) - Math.abs(a.by));
/** Somebody who saw it begin. A good idea only if it began the way you say it did. */
export function sawStart(d: Docket, f: Fight): boolean { const ok = f.first !== 'you'; d.guilt += ok ? -(5 + Math.min(3, f.saw) * 1.5) : 9; d.trust = clamp(d.trust + (ok ? 6 : -10)); return ok; }
export const bruises = (d: Docket, f: Fight): void => { d.guilt -= f.took >= 28 ? 6 : 4; };
/** What sort of person goes around starting fights? Ask, and you had better know the answer. */
export function past(d: Docket, f: Fight): boolean { const ok = f.gang || f.hot || !!f.nabbed; d.guilt += ok ? -5 : 5; if (!ok) d.trust = clamp(d.trust - 8); return ok; }

// ---------- In the box ----------
export const who = (w: Witness): Being => being(w.seed);
export const nameOf = (w: Witness): string => {
  const b = who(w), last = b.name.split(' ').slice(1).join(' ');
  return w.kind === 'eye' ? b.name : w.kind === 'officer' ? `Officer ${last}` : w.kind === 'detective' ? 'Detective Okafor' : `Dr ${last}`;
};
/** They have said it, and the jury has heard it. */
export function testify(d: Docket, w: Witness): void { d.guilt += w.gone ? w.power * 0.4 : w.power; }
/** Say something, or let it go. The slip only counts if nobody stops it. */
export function object(d: Docket, w: Witness, o: Objection | null): 'sustained' | 'overruled' | 'missed' | 'nothing' {
  if (o && w.slip?.[0] === o) { d.guilt -= 1.5; d.trust = clamp(d.trust + 3); return 'sustained'; }
  if (w.slip) d.guilt += 3.5;
  if (o) { d.trust = clamp(d.trust - 4); return 'overruled'; }
  return w.slip ? 'missed' : 'nothing';
}
export const turns = (d: Docket): number => 3 + (d.lawyer ? 1 : 0);
export function ask(d: Docket, w: Witness, p: Point): 'hit' | 'miss' {
  p.asked = true;
  if (p.weak) { w.hits++; d.guilt -= Math.max(1.8, w.power * 0.27); d.trust = clamp(d.trust + 2); return 'hit'; }
  d.guilt += 2; d.trust = clamp(d.trust - 2);
  return 'miss';
}
export function trap(d: Docket): void { d.guilt += 3.5; d.trust = clamp(d.trust - 7); }
export const pressOdds = (w: Witness, b: Being = who(w)): number => clamp(-0.1 + w.hits * 0.33 + (55 - b.t.nerve) / 220 + (50 - b.t.honest) / 300, 0.03, 0.95);
export type Crack = 'nervous' | 'liar' | 'angry' | 'plain';
/** "Are you sure it was my client?" Everything or nothing. */
export function press(d: Docket, w: Witness, rnd: Rnd = Math.random): Crack | null {
  const b = who(w);
  if (rnd() >= pressOdds(w, b)) { d.guilt += Math.max(2.5, w.power * 0.2); d.trust = clamp(d.trust - 6); return null; }
  d.guilt -= Math.max(3, w.power * 0.42); w.broke = true;
  return b.t.honest < 40 ? 'liar' : b.t.temper > 62 ? 'angry' : b.t.nerve < 45 ? 'nervous' : 'plain';
}
/** The prosecutor stands up again and puts some of it back together. */
export function mend(d: Docket, w: Witness, rnd: Rnd = Math.random): boolean {
  if (!w.hits || w.broke || rnd() > 0.45) return false;
  d.guilt += w.power * 0.12;
  return true;
}
export const pointsWrong = (w: Witness, rnd: Rnd = Math.random): boolean => w.kind === 'eye' && w.pts.filter((p) => p.weak).length >= 3 && rnd() < 0.35;

// ---------- Things that happen ----------
export function upset(d: Docket, c: CaseFile, mem: string[], rnd: Rnd = Math.random): EventId | null {
  if (d.minor || d.events.length >= 3 || rnd() > 0.42) return null;
  const next = d.list[d.n], can = (Object.keys(EVENTS) as EventId[]).filter((e) => !d.events.includes(e)
    && (e !== 'shout' && e !== 'tears' || isKilling(c)) && (e !== 'gone' || (!!next && next.kind === 'eye' && d.n > 0)) && (e !== 'late' || (!!c.proof.witness && d.list.length < 7 && d.n < d.list.length - 1)) && (e !== 'dark' || (c.at?.hour ?? 22) > 19));
  if (!can.length) return null;
  const fresh = can.filter((q) => !mem.includes(`event:${q}`)), pool = fresh.length ? fresh : can, e = pool[Math.floor(rnd() * pool.length) % pool.length];
  mem.push(`event:${e}`);
  d.events.push(e);
  if (e === 'asleep') d.bars[7] = bar(rnd) + 6;
  else if (e === 'ill') d.bars[2] = bar(rnd);
  else if (e === 'alarm') d.trust = clamp(d.trust + 7);
  else if (e === 'tears') d.trust = clamp(d.trust + 5);
  else if (e === 'hidden') d.guilt -= 8;
  else if (e === 'shout') d.guilt += 3;
  else if (e === 'paper') d.guilt += 3.5;
  else if (e === 'dark') d.guilt -= 4;
  else if (e === 'gone') next.gone = true;
  else if (e === 'late') d.list.splice(d.list.length - 1, 0, summon(c, 'witness', 7, new Set(), mem, rnd, undefined, 4));
  return e;
}

// ---------- Your side of it ----------
export interface Grilling { ask: string; good: string; risky: string; bad: string }
export function grilling(d: Docket, mem: string[], rnd: Rnd = Math.random, f?: Fight): Grilling[] {
  const out: Grilling[] = [];
  if (d.iv.confessed) out.push(GRILL_CONFESSED);
  if (d.iv.caught) out.push(GRILL_LIED);
  if (f && d.theory === 'defence') {
    const is: Record<(typeof GRILL_FIGHT)[number]['when'], boolean> = { any: true, back: f.back, stood: !f.back, gun: f.yours === 'gun' && f.theirs !== 'gun', after: f.after > 0, clean: !f.after, foes: f.foes > 1, alone: !proven(f), hurt: f.took >= 9, nohurt: f.took < 3 };
    const l = GRILL_FIGHT.filter((q) => is[q.when]);
    for (const q of [...l.filter((x) => x.when === 'gun' || x.when === 'after' || x.when === 'alone'), ...shuffle(l.filter((x) => x.when !== 'gun' && x.when !== 'after' && x.when !== 'alone'), rnd)]) if (out.length < (d.minor ? 3 : 5)) out.push(q);
    return out; // the usual questions are for people who say that they were not there
  }
  while (out.length < (d.minor ? 3 : 5)) out.push(GRILL[pick(mem, 'grill', GRILL, rnd)]);
  return out;
}
export function grill(d: Docket, how: 'good' | 'risky' | 'bad', rnd: Rnd = Math.random): boolean {
  const ok = how === 'good' || (how === 'risky' && rnd() < d.trust / 150);
  if (how === 'good') { d.guilt -= 2.2; d.trust = clamp(d.trust + 4); } else if (ok) d.guilt -= 1.4; else { d.guilt += how === 'bad' ? 4.5 : 2.4; d.trust = clamp(d.trust - (how === 'bad' ? 9 : 3)); }
  return ok;
}
export function friend(d: Docket, pals: number, rnd: Rnd = Math.random): boolean {
  const ok = rnd() < 0.52 + Math.min(3, pals) * 0.12;
  d.guilt += ok ? -5 : 4; d.trust = clamp(d.trust + (ok ? 8 : -6));
  return ok;
}
export const expert = (d: Docket): void => { d.guilt -= 3 + 2 * d.list.filter((w) => w.kind === 'eye' && w.done).length; };
export const sighting = (d: Docket): void => { d.guilt -= 8; };
export function closing(d: Docket, k: Closing2): boolean {
  const hits = d.list.reduce((n, w) => n + w.hits, 0);
  if (k === 'gaps') { d.guilt -= Math.min(10, 1 + hits * 1.1); return hits >= 4; }
  if (k === 'fear') { const ok = d.theory === 'defence' && (d.claim ?? 0) >= 25; d.guilt += ok ? -9 : 4; return ok; }
  if (k === 'heart') { const ok = d.trust >= 55; d.guilt += ok ? -6 : 1.5; return ok; }
  if (k === 'innocent') { const ok = d.trust >= 58 && !d.iv.confessed; d.guilt += ok ? -8 : 5; return ok; }
  d.guilt += 3; d.trust = clamp(d.trust + 28);
  return true;
}
export const mean = (d: Docket): number => d.guilt - d.bars.reduce((n, b) => n + b, 0) / d.bars.length;
/** Which sort of note the jury sends out. They are not trying to give anything away. */
export const noteKind = (d: Docket, rnd: Rnd = Math.random): 'good' | 'bad' | 'odd' => (rnd() < 0.3 || Math.abs(mean(d)) < 2.5 ? 'odd' : mean(d) < 0 ? 'good' : 'bad');
export const votes = (d: Docket): boolean[] => d.bars.map((b) => d.guilt > b);

/** They could not agree. The same people come back and say it all again to twelve new ones, a little less well. */
export function retrial(d: Docket, c: CaseFile, mem: string[], rnd: Rnd = Math.random): void {
  d.tries++; d.step = 'jury'; d.n = 0; d.events = []; d.defence = []; delete d.theory; delete d.claim; delete d.offer;
  for (const a of d.mine ?? []) delete a.done;
  d.guilt = start(d.iv);
  const again = witnesses(c, false, d.iv.evidence, mem, rnd);
  d.list = d.list.map((w) => { const n = again.find((q) => q.kind === w.kind); return { ...w, pts: n?.pts ?? w.pts.map((p) => ({ ...p, asked: false })), slip: n?.slip ?? null, power: w.power * (w.broke ? 0.5 : 0.9), hits: 0, done: false, broke: false, gone: false }; });
  d.bars = Array.from({ length: 12 }, () => bar(rnd));
  d.trail.push({ m: d.months, text: 'The jury could not agree. A new trial' });
}
/** A judge or an investigator has taken something out of the case. */
export function strike(d: Docket, p: Proof): void { d.list = d.list.filter((w, i) => i < d.n || w.done || w.p !== p); d.breaks = d.breaks.filter((b) => b < d.list.length); }
/** What the case looks like on paper, before anybody has said a word. */
export const paper = (c: CaseFile): number => Math.round(evidence(c));

/** Time spent waiting in a cell comes off the end. In days inside, each of which stands for two years. */
export const credit = (d: Docket | undefined): number => Math.round((d?.held ?? 0) / 24);
