import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameStore } from '../src/systems/gameStore';
import type { CityWorld } from '../src/world/cityWorld';
import { JusticeFlow, type SceneNode } from '../src/ui/justiceFlow';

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
const fight: Pick = (n) => find(n, /Deny it/, /see you in court/, /speak for me/, /Everything I own/, /not carry/, /Pay it myself/, /Go to court now/, /That is our case/);
const words = (r: Room): string => r.seen.map((n) => `${n.speaker}|${n.text}|${n.html ?? ''}|${n.choices.map((c) => c.label).join('|')}`).join('\n');

describe('a day in court, and all the other days', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('window', { setTimeout: (f: () => void, t: number) => setTimeout(f, t) }); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('goes from the interview to bail to a verdict, over months, with people in the box', () => {
    let years = 0, guilty = 0, free = 0;
    for (let i = 0; i < 40; i++) {
      const r = room(), day = r.s.life.day ?? 0;
      murder(r);
      r.c.arrest();
      r.run(fight);
      expect(r.scene(), `stuck: ${r.scene()?.text}`).toBeNull();
      expect(r.c.active).toBe(false);
      expect(r.where).toContain('BAIL HEARING');
      expect(words(r)).toMatch(/Bail is granted/);
      expect(words(r)).not.toMatch(/undefined|NaN|\{[a-z]+\}|\[object/);
      expect(r.box).toBeGreaterThanOrEqual(3);
      expect(r.seen.length).toBeGreaterThan(45); // it used to be about fifteen
      expect(r.s.law.docket).toBeUndefined();
      expect(r.s.law.bail).toBeNull();
      expect(r.s.crime.custody).toBe(false);
      const gone = (r.s.life.day ?? 0) - day;
      expect(gone).toBeGreaterThanOrEqual(4);
      if (gone >= 24) years++;
      if ((r.s.life.jailSec ?? 0) > 0) { guilty++; expect(r.where).toContain('JAIL'); } else free++;
    }
    expect(years).toBeGreaterThan(5);
    expect(guilty).toBeGreaterThan(0);
    expect(free).toBeGreaterThan(0);
  });
  it('lets you go home between dates, and calls you back', () => {
    const r = room();
    murder(r);
    r.c.arrest();
    const live: Pick = (n) => { const i = n.choices.findIndex((c) => /Live your life/.test(c.label)); return i >= 0 ? i : fight(n); };
    r.run(live);
    let days = 0;
    while (r.s.law.docket && days++ < 9) {
      expect(r.s.law.bail).not.toBeNull();
      expect([r.s.crime.custody, r.c.active, r.s.law.bail!.due >= 300]).toEqual([false, false, true]);
      r.c.trialDay();
      r.run(live);
    }
    expect(days).toBeGreaterThanOrEqual(2);
    expect(r.s.law.docket).toBeUndefined();
  });
  it('waits inside when there is no bail, asks again, and takes the time off the end', () => {
    let asked = 0, served = 0;
    for (let i = 0; i < 30; i++) {
      const r = room();
      murder(r, 2);
      r.s.law.missed = 6;
      r.s.life.arrests = 9;
      r.c.arrest();
      let again = 0;
      r.run((n) => { const q = n.choices.findIndex((c) => /for bail again/.test(c.label)); if (q >= 0 && again++ < 1) { asked++; return q; } return find(n, /Say nothing/, /see you in court/, /this is a waste of my time/, /wait inside/, /ready for|Go to court now/, /No more questions/, /That is our case/); });
      expect(r.scene()).toBeNull();
      expect(words(r)).toMatch(/Bail is refused/);
      expect(words(r)).not.toMatch(/undefined|NaN/);
      if (/You have already waited/.test(words(r))) served++;
    }
    expect(asked).toBeGreaterThan(20);
    expect(served).toBeGreaterThan(5);
  });
  it('sees you the next morning for something small, and offers bail', () => {
    let home = 0, jail = 0;
    for (let i = 0; i < 30; i++) {
      const r = room();
      r.c.appearance('chase', 1);
      expect(r.where[0]).toBe('THE NEXT MORNING');
      expect(r.scene()!.choices.some((c) => /bail/.test(c.label))).toBe(true);
      r.run((n) => find(n, /Not guilty/, /Listen/, /not carry/, /Thank you, your honour/, /Pay it myself/, /Go to court now/));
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
  it('carries on where it was if the game is closed', () => {
    const r = room();
    murder(r);
    r.c.arrest();
    r.run((n) => fight(n), 45);
    expect(r.s.crime.custody).toBe(true);
    const at = r.s.law.docket!.n, step = r.s.law.docket!.step, saved = JSON.parse(JSON.stringify(r.s.state));
    const q = room();
    Object.assign(q.s.state, saved);
    q.c.resume();
    expect([q.s.law.docket!.n, q.s.law.docket!.step]).toEqual([at, step]);
    q.run(fight);
    expect(q.s.law.docket).toBeUndefined();
    expect(q.s.crime.custody).toBe(false);
  });
  it('brings you back for the same trial if you are caught again, and bail can still happen', () => {
    const r = room();
    murder(r);
    r.c.arrest();
    r.run((n) => { const i = n.choices.findIndex((c) => /Live your life/.test(c.label)); return i >= 0 ? i : fight(n); });
    const d = r.s.law.docket!;
    r.s.crime.case.charges.carjack = 1;
    r.c.arrest();
    expect(r.where).toContain('BACK BEFORE THE JUDGE');
    expect(r.s.law.docket).toBe(d);
    expect(r.s.law.missed).toBe(1);
    r.run(fight);
    expect(r.s.law.docket).toBeUndefined();
  });
  it('picks up a date set before cases had more than one day in them', () => {
    const r = room();
    murder(r);
    r.s.law.bail = { amount: 2000, bond: false, due: 100, curfew: false, unarmed: false, breach: 0, iv: { evidence: 42, trust: 50, confessed: false, caught: 0, lawyer: false }, investigator: true, motion: false, leaned: false };
    r.c.trialDay();
    expect(r.s.law.docket!.prep.investigator).toBe(true);
    r.run(fight);
    expect(words(r)).toMatch(/Your investigator found/);
    expect(r.s.law.docket).toBeUndefined();
  });
  it('does not ask the same questions in the next case', () => {
    const r = room(), asked: string[][] = [];
    for (let k = 0; k < 3; k++) {
      r.s.life.jailSec = 0;
      murder(r);
      r.seen.length = 0;
      r.c.arrest();
      r.run(fight);
      asked.push([...r.seen.filter((n) => n.speaker === 'Detective Okafor' && /Question \d/.test(n.html ?? '')).map((n) => n.text), ...r.seen.filter((n) => n.speaker.startsWith('Questioning')).flatMap((n) => n.choices.map((c) => c.label)).filter((t) => t.endsWith('?'))]);
    }
    const [a, b] = asked.map((l) => new Set(l.filter((t) => !/sure, can you/.test(t))));
    const same = [...a].filter((t) => b.has(t));
    expect(a.size).toBeGreaterThan(18);
    expect(same.length / a.size).toBeLessThan(0.4);
  });
});
