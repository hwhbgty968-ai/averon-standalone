import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameStore } from '../src/systems/gameStore';
import type { CityWorld } from '../src/world/cityWorld';
import { JusticeFlow, type SceneNode } from '../src/ui/justiceFlow';
import { LAWYERS, type LawyerId } from '../src/systems/lawyer';
import { newFight, type Fight } from '../src/systems/defence';
import { placeFight, type Charge } from '../src/systems/justice';

// The whole of it, played by clicking buttons: a courtroom with nobody in it but the words.
type Pick = (n: SceneNode) => number;
interface Room { s: GameStore; c: JusticeFlow; seen: SceneNode[]; where: string[]; box: number; run: (p: Pick, max?: number) => void; scene: () => SceneNode | null }
function room(): Room {
  const s = new GameStore();
  s.resetSave();
  s.state.cash = 400_000;
  const seen: SceneNode[] = [], where: string[] = [];
  let at: SceneNode | null = null;
  const ui = { showScene: (n: SceneNode | null) => { at = n; if (n) seen.push(n); }, busy: () => !!at };
  const o = { box: 0 };
  const world = new Proxy({}, { get: (_t, k: string) => {
    if (k === 'enterStage') return (_kind: string, title: string, then: () => void) => { where.push(title); then(); };
    if (k === 'stagePass') return (title: string, then: () => void) => { where.push(title); then(); };
    if (k === 'endStage') return (free: boolean, _t2: unknown, title = 'FREE TO GO') => { where.push(free ? title : 'TAKEN DOWN'); };
    if (k === 'sendToJail') return () => { where.push('JAIL'); };
    if (k === 'callWitness') return (w: unknown) => { if (w) o.box++; };
    if (k === 'crime') return { commit: () => where.push('WANTED') };
    return () => undefined;
  } }) as unknown as CityWorld;
  const c = new JusticeFlow(ui, s, world);
  return { s, c, seen, where, get box() { return o.box; }, scene: () => at, run: (p, max = 400) => {
    for (let i = 0; i < max && at; i++) {
      if (!at.choices.length) { vi.advanceTimersByTime(500); continue; }
      const n = p(at);
      at.choices[Math.max(0, Math.min(n, at.choices.length - 1))].pick();
    }
  } };
}
const find = (n: SceneNode, ...re: RegExp[]): number => { for (const r of re) { const i = n.choices.findIndex((c) => r.test(c.label)); if (i >= 0) return i; } return 0; };
const murder = (r: Room, k = 1): void => { Object.assign(r.s.crime.case, { charges: { murder: 1 }, proof: { witness: 0.9 * k, ballistics: 0.55 * k, cctv: 0.6 * k }, at: { place: 'Eastside Docklands', hour: 23, wet: false, w: 10 }, seen: [14, 77] }); };
/** Say no to everything, pay the bail, and let whoever you rang get on with it. */
const fight = (by: LawyerId = 'reyes'): Pick => (n) => find(n, /Deny it/, new RegExp(LAWYERS[by].name + '\\. '), /see you in court/, /Pay it myself/, /Thank you, your honour/, /^Do what/, /say nothing/);
const skip = (by: LawyerId = 'reyes'): Pick => { const f = fight(by); return (n) => { const i = n.choices.findIndex((c) => /Skip to the end/.test(c.label)); return i >= 0 ? i : f(n); }; };
const words = (r: Room): string => r.seen.map((n) => `${n.speaker}|${n.text}|${n.html ?? ''}|${n.choices.map((c) => c.label).join('|')}`).join('\n');
/** Live through it, a second at a time, outside or in. Says how long it took and what the lawyer rang about. */
function live(r: Room): { sec: number; news: string[] } {
  const news: string[] = [];
  let sec = 0;
  while (sec < 3000 && (r.s.law.bail ? r.s.law.bail.due > 0 : (r.s.life.jailSec ?? 0) > 0)) {
    if (r.s.law.bail) r.s.law.bail.due--; else r.s.life.jailSec!--;
    news.push(...r.s.tickWait().map((q) => q.text));
    sec++;
  }
  if (r.s.law.bail) r.c.trialDay(); else r.c.fetched();
  return { sec, news };
}
/** All of it, however many dates it takes. */
function through(r: Room, p: Pick): { waits: number[]; news: string[] } {
  const waits: number[] = [], news: string[] = [];
  r.run(p);
  for (let i = 0; r.s.law.docket && i < 12; i++) { const w = live(r); waits.push(w.sec); news.push(...w.news); r.run(p); }
  return { waits, news };
}

describe('a day in court, and all the other days', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('window', { setTimeout: (f: () => void, t: number) => setTimeout(f, t) }); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('goes from the interview to bail to a verdict, with real time in between and the lawyer doing the talking', () => {
    let years = 0, guilty = 0, free = 0;
    for (let i = 0; i < 40; i++) {
      const r = room(), day = r.s.life.day ?? 0;
      murder(r);
      r.c.arrest();
      const w = through(r, fight()), all = words(r);
      expect(r.scene(), `stuck: ${r.scene()?.text}`).toBeNull();
      expect(r.c.active).toBe(false);
      expect(r.where).toContain('BAIL HEARING');
      expect(all).toMatch(/Bail is granted/);
      expect(all).not.toMatch(/undefined|NaN|\{[A-Za-z]+\}|\[object/);
      expect(w.waits.length).toBeGreaterThanOrEqual(2);
      expect(w.waits[0]).toBeGreaterThanOrEqual(480); // eight minutes of your life, at the very least
      for (const q of w.waits) expect(q).toBeGreaterThanOrEqual(300);
      expect(w.news.length).toBeGreaterThanOrEqual(3);
      expect(all).toMatch(/The defence calls/);
      expect(all).toMatch(/<b>Ms\. Reyes<\/b>/);
      expect(all).not.toMatch(/Objection:.*\|Objection:/); // you are never asked to do it yourself
      expect(r.box).toBeGreaterThanOrEqual(4);
      expect(r.s.law.docket).toBeUndefined();
      expect(r.s.law.bail).toBeNull();
      expect(r.s.crime.custody).toBe(false);
      const gone = (r.s.life.day ?? 0) - day;
      expect(gone).toBeGreaterThanOrEqual(4);
      if (gone >= 24) years++;
      if ((r.s.life.jailSec ?? 0) > 0) { guilty++; expect(r.where).toContain('JAIL'); } else free++;
    }
    expect(years).toBeGreaterThan(4);
    expect(guilty).toBeGreaterThan(0);
    expect(free).toBeGreaterThan(0);
  });
  it('lets the months go by a few at a time while you are out, not all at once', () => {
    const r = room();
    murder(r);
    r.c.arrest();
    r.run(fight());
    expect([r.s.crime.custody, r.c.active, r.scene()]).toEqual([false, false, null]);
    const w = r.s.law.docket!.wait!, from = r.s.life.day ?? 0, seen = new Set<number>();
    expect(r.s.law.bail!.due).toBe(w.total);
    for (let i = 0; i < w.total; i++) { r.s.law.bail!.due--; r.s.tickWait(); seen.add(r.s.life.day ?? 0); }
    expect((r.s.life.day ?? 0) - from).toBe(w.months);
    expect(seen.size).toBe(w.months + 1);
    expect(r.s.law.docket!.mine!.length).toBeGreaterThan(0);
    expect(r.s.law.docket!.log!.length).toBeGreaterThan(1);
  });
  it('waits in Greywater when there is no bail, and takes the time off the end', () => {
    let served = 0;
    for (let i = 0; i < 30; i++) {
      const r = room();
      murder(r, 2);
      r.s.law.missed = 6;
      r.s.life.arrests = 9;
      r.s.buyGun('sidewinder');
      r.c.arrest();
      r.run(fight());
      expect(words(r)).toMatch(/Bail is refused/);
      expect([r.s.law.remand, r.where.includes('JAIL'), r.s.crime.guns.sidewinder]).toEqual([true, true, undefined]);
      expect(r.s.life.jailSec).toBeGreaterThan(200);
      const w = through(r, fight());
      expect(w.waits.length).toBeGreaterThan(1);
      expect(r.where).toContain('BROUGHT UP FROM GREYWATER');
      expect(r.scene()).toBeNull();
      expect(words(r)).not.toMatch(/undefined|NaN/);
      expect(r.s.law.remand).toBeFalsy();
      if ((r.s.life.jailSec ?? 0) === 0) expect(r.s.life.prison).toBeUndefined();
      if (/You have already waited/.test(words(r))) served++;
    }
    expect(served).toBeGreaterThan(5);
  });
  it('sees you the next morning for something small, and offers bail', () => {
    let home = 0, jail = 0;
    for (let i = 0; i < 40; i++) {
      const r = room();
      r.c.appearance('chase', 1);
      expect(r.where[0]).toBe('THE NEXT MORNING');
      expect(r.scene()!.choices.some((c) => /lawyer/.test(c.label))).toBe(true);
      const w = through(r, (n) => find(n, /Not guilty/, /Mr\. Pell\. /, /Thank you, your honour/, /Pay it myself/, /say nothing/, /^Do what/));
      expect(w.waits).toHaveLength(1);
      expect(r.scene()).toBeNull();
      expect(words(r)).toMatch(/Bail is granted/);
      if ((r.s.life.jailSec ?? 0) > 0) jail++; else home++;
      expect(r.s.law.docket).toBeUndefined();
    }
    expect(home).toBeGreaterThan(0);
    expect(jail).toBeGreaterThan(0);
    const r = room();
    r.c.appearance('chase', 1);
    r.run((n) => find(n, /^Guilty/));
    expect(r.s.life.jailSec).toBe(2 * 120); // three days, less one for saying so
  });
  it('is worth paying for, and can be skipped a day at a time', () => {
    const won = (by: LawyerId): number => { let n = 0; for (let i = 0; i < 90; i++) { const r = room(); murder(r); r.c.arrest(); through(r, skip(by)); if (!(r.s.life.jailSec ?? 0)) n++; } return n / 90; };
    const [pell, reyes, crane] = (['pell', 'reyes', 'crane'] as const).map(won);
    expect(crane, `${pell} ${reyes} ${crane}`).toBeGreaterThan(pell + 0.15);
    expect(reyes).toBeGreaterThan(pell - 0.05);
    expect(crane).toBeLessThan(1);
    expect(pell).toBeGreaterThan(0.03);
  });
  it('carries on where it was if the game is closed, in court or in the middle of the wait', () => {
    const r = room();
    murder(r);
    r.c.arrest();
    r.run(fight());
    live(r);
    r.run(fight(), 9);
    expect(r.s.crime.custody).toBe(true);
    const at = r.s.law.docket!.n, step = r.s.law.docket!.step, saved = JSON.parse(JSON.stringify(r.s.state));
    const q = room();
    Object.assign(q.s.state, saved);
    q.c.resume();
    expect([q.s.law.docket!.n, q.s.law.docket!.step]).toEqual([at, step]);
    through(q, fight());
    expect(q.s.law.docket).toBeUndefined();
    expect(q.s.crime.custody).toBe(false);
  });
  it('lets you take the offer half way through the wait', () => {
    for (let i = 0; i < 30; i++) {
      const r = room();
      murder(r);
      r.c.arrest();
      r.run(fight());
      while (r.s.law.bail!.due > 0 && !r.s.law.docket!.offer) { r.s.law.bail!.due--; r.s.tickWait(); }
      if (!r.s.law.docket!.offer) continue;
      r.c.takeOffer();
      r.run(() => 0);
      expect(r.s.law.docket).toBeUndefined();
      expect(r.s.life.jailSec).toBeGreaterThan(0);
      return;
    }
    throw new Error('nobody was ever offered anything');
  });
  it('brings you back for the same trial if you are caught again, and bail can still happen', () => {
    const r = room();
    murder(r);
    r.c.arrest();
    r.run(fight());
    const d = r.s.law.docket!;
    r.s.crime.case.charges.carjack = 1;
    r.c.arrest();
    expect(r.where).toContain('BACK BEFORE THE JUDGE');
    expect(r.s.law.docket).toBe(d);
    expect(r.s.law.missed).toBe(1);
    through(r, fight());
    expect(r.s.law.docket).toBeUndefined();
  });
  it('picks up a date set before cases had more than one day in them', () => {
    const r = room();
    murder(r);
    r.s.law.bail = { amount: 2000, bond: false, due: 100, curfew: false, unarmed: false, breach: 0, iv: { evidence: 42, trust: 50, confessed: false, caught: 0, lawyer: false }, investigator: true, motion: false, leaned: false };
    r.c.trialDay();
    expect(r.s.law.docket!.prep.investigator).toBe(true);
    through(r, fight());
    expect(words(r)).toMatch(/Mr\. Pell/);
    expect(r.s.law.docket).toBeUndefined();
  });
  it('does not say the same things in the next case', () => {
    const r = room(), heard: string[][] = [];
    for (let k = 0; k < 3; k++) {
      r.s.life.jailSec = 0;
      murder(r);
      r.seen.length = 0;
      r.c.arrest();
      through(r, fight());
      heard.push([...r.seen.filter((n) => n.speaker === 'Detective Okafor' && /Question \d/.test(n.html ?? '')).map((n) => n.text), ...r.seen.flatMap((n) => [...(n.html ?? '').matchAll(/class="me"><b>[^<]*<\/b>([^<]*\?)</g)].map((m) => m[1]))]);
    }
    const [a, b] = heard.map((l) => new Set(l.filter((t) => !/sure, can you/.test(t))));
    const same = [...a].filter((t) => b.has(t));
    expect(a.size).toBeGreaterThan(9);
    expect(same.length / a.size).toBeLessThan(0.45);
  });

  it('carries on with a trial saved before witnesses had two more things to say', () => {
    let moved = 0;
    for (let i = 0; i < 40; i++) {
      const r = room(), p = skip();
      murder(r);
      r.c.arrest();
      r.run(p);
      if (!r.s.law.docket) continue;
      const now = r.s.law.docket.list.map((w) => w.pts.map((q) => q.id));
      const old = JSON.parse(JSON.stringify(r.s.state)) as typeof r.s.state, d = old.life!.law!.docket!;
      delete d.named;
      for (const w of d.list) for (const q of w.pts) { delete q.id; if (w.kind === 'eye') q.a -= 2; }
      const n = room();
      n.s.state = old;
      expect(n.s.law.docket!.list.map((w) => w.pts.map((q) => q.id))).toEqual(now);
      moved++;
      through(n, (q) => fight()(q));
      live(n);
      through(n, fight());
      expect(n.s.law.docket).toBeUndefined();
    }
    expect(moved).toBeGreaterThan(20);
  });

  // ---------- When they started it ----------
  const brawl = (r: Room, charge: Charge, o: Partial<Fight> = {}): void => {
    if (charge === 'murder') murder(r, 0.8); else Object.assign(r.s.crime.case, { charges: { [charge]: 1 }, proof: { witness: 0.7 }, at: { place: 'Eastside Docklands', hour: 23, wet: false, w: 4 }, seen: [14, 77] });
    placeFight(r.s.crime.case, charge, newFight({ who: 'Sam Reed', seed: 40, first: 'them', saw: 3, seen: [14, 77], took: 14, gave: 20, ...(charge === 'murder' ? { end: 'dead' as const } : {}), ...o }));
  };
  it('a lawyer gets it stopped at the police station when it is plain who started it', () => {
    const r = room();
    brawl(r, 'murder');
    r.c.arrest();
    r.run(fight('reyes'));
    expect(r.scene()).toBeNull();
    expect(r.where).not.toContain('BAIL HEARING');
    expect(r.where).toContain('FREE TO GO');
    expect(r.s.crime.case.charges.murder).toBeUndefined();
  });
  it('and in front of a judge, whether you say it or they do', () => {
    for (const how of [/self-defence/, /like a lawyer/]) {
      const r = room();
      brawl(r, 'assault');
      r.c.appearance('fight', 1);
      r.run((n) => find(n, how, /Mr\. Pell\. /));
      expect(r.scene()).toBeNull();
      expect(r.s.life.jailSec ?? 0).toBe(0);
      expect(r.where).toContain('FREE TO GO');
    }
  });
  it('is argued by the lawyer when it is not so plain, and never with a witness who says you were somewhere else', () => {
    let start = 0, won = 0, plainWon = 0;
    for (let i = 0; i < 60; i++) {
      const r = room();
      brawl(r, 'murder', { first: 'near', gang: true, yours: 'gun', saw: 2 });
      r.c.arrest();
      let mine: string[] = [], theory: string | undefined;
      const p = skip('crane');
      through(r, (n) => { const d = r.s.law.docket; if (d) { mine = (d.mine ?? []).map((a) => a.id); theory = d.theory ?? theory; } return p(n); });
      expect(r.scene(), r.scene()?.text).toBeNull();
      if (theory === 'defence') for (const k of ['alibi', 'sight', 'bus', 'camera', 'walls', 'memory']) expect(mine).not.toContain(k);
      if (!(r.s.life.jailSec ?? 0)) won++;
      let found = false;
      const q = room();
      brawl(q, 'murder', { first: 'near', gang: true, foes: 3, saw: 2, back: true, took: 30, after: 1 });
      q.c.arrest();
      through(q, (n) => { const d = q.s.law.docket; if (d?.theory) expect(d.theory).toBe('defence'); if ((d?.mine ?? []).some((a) => a.id === 'start')) found = true; return p(n); });
      if (!(q.s.life.jailSec ?? 0)) plainWon++;
      if (found) start++;
    }
    expect(start).toBeGreaterThan(30);
    expect(plainWon, `${won} ${plainWon}`).toBeGreaterThan(won);
    expect(plainWon).toBeGreaterThan(30);
  });
});
