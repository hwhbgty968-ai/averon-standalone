import { beforeEach, describe, expect, it } from 'vitest';
import { BREACH_MAX, COURT_IN, DOORS, PAROLE_PASS, boardDue, boardScore, newLaw, openHearing, promise, rule, tickLaw, type Standing } from '../src/systems/custody';
import { GameStore } from '../src/systems/gameStore';
import { HeistSim, LEVELS, newPlan, type Plan } from '../src/systems/heist';
import { newCase, newInterview, type CaseFile } from '../src/systems/justice';
import { DAY } from '../src/systems/prison';
import { seeded, sneak } from './sneaker';

const file = (o: Partial<CaseFile> = {}): CaseFile => ({ ...newCase(), charges: { robbery: 1 }, proof: { witness: 0.8, prints: 0.5 }, ...o });
const clean: Standing = { arrests: 0, missed: 0, escapes: 0, home: true, firms: 3, trust: 60, lawyer: true };
const calm = { inside: false, armed: false, masked: false, hour: 12, wanted: false, held: false };

describe('bail', () => {
  it('costs more, or is refused, for worse crimes and worse people', () => {
    const small = rule(openHearing(file(), clean), file()), killing = file({ charges: { murder: 1 } });
    const big = rule(openHearing(killing, { ...clean, home: false, firms: 0 }), killing);
    expect(small.kind).not.toBe('refused');
    expect(big.kind).toBe('bail');
    if (big.kind === 'bail' && small.kind === 'bail') expect(big.amount).toBeGreaterThan(small.amount);
    expect(rule(openHearing(file(), { ...clean, escapes: 2 }), file()).kind).toBe('refused');
  });
  it('listens to the right promise and minds the wrong one', () => {
    const h = openHearing(file(), clean), was = h.risk;
    expect(promise(h, 'danger', 'unarmed')).toBe('good');
    expect(h.unarmed).toBe(true);
    expect(h.risk).toBeLessThan(was);
    const at = h.risk;
    expect(promise(h, 'run', 'insist')).toBe('bad');
    expect(h.risk).toBeGreaterThan(at);
  });
  it('opens the doors, then marks you missing', () => {
    const l = newLaw();
    l.bail = { amount: 1000, bond: false, due: COURT_IN, curfew: false, unarmed: false, breach: 0, iv: newInterview(file()), investigator: false, motion: false, leaned: false };
    const got: string[] = [];
    for (let i = 0; i < COURT_IN; i++) { const e = tickLaw(l, calm); if (i === COURT_IN - DOORS - 1) expect(e).toContain('doors'); got.push(...e); }
    expect(got).toEqual(['doors', 'missed']);
  });
  it('warns before it revokes, and only counts what you promised', () => {
    const l = newLaw();
    l.bail = { amount: 0, bond: false, due: 400, curfew: true, unarmed: false, breach: 0, iv: newInterview(file()), investigator: false, motion: false, leaned: false };
    for (let i = 0; i < 60; i++) tickLaw(l, { ...calm, armed: true });
    expect(l.bail.breach).toBe(0);
    const got: string[] = [];
    for (let i = 0; i < BREACH_MAX; i++) got.push(...tickLaw(l, { ...calm, hour: 1 }));
    expect(got).toEqual(['warn', 'breached']);
  });
});

describe('in and out', () => {
  let s: GameStore;
  beforeEach(() => { s = new GameStore(); s.resetSave(); s.state.cash = 60_000; s.crime.case = file(); });
  const bail = (bond: boolean): void => { expect(s.grantBail({ kind: 'bail', amount: 4000 }, { risk: 40, worries: [], curfew: false, unarmed: true }, newInterview(s.crime.case), bond)).toBe(true); };

  it('gives your bail back when you turn up, win or lose, but never the bondsman\'s fee', () => {
    bail(false);
    expect(s.state.cash).toBe(56_000);
    s.release(true);
    expect(s.state.cash).toBe(60_000);
    s.crime.case = file();
    bail(true);
    const cash = s.state.cash;
    expect(cash).toBeGreaterThan(59_000);
    s.convict(60, 0, 'Convicted');
    expect(s.state.cash).toBe(cash);
    expect(s.law.bail).toBeNull();
  });
  it('keeps it, and remembers, when you do not', () => {
    bail(false);
    s.breakBail('No show.');
    expect(s.state.cash).toBe(56_000);
    expect(s.law.missed).toBe(1);
    expect(s.crime.case.charges.evading).toBe(1);
  });
  it('lets you get ready, and punishes a bad idea', () => {
    bail(false);
    const e = s.law.bail!.iv.evidence;
    expect(s.prepareCase('motion', () => 0)).toBe('ok');
    expect(s.crime.case.proof.prints).toBeUndefined();
    expect(s.law.bail!.iv.evidence).toBeLessThan(e);
    expect(s.prepareCase('witness', () => 0.99)).toBe('caught');
    expect(s.law.bail).toBeNull();
  });
  it('lets the convicted out early only for good reasons', () => {
    s.convict(120, 0, 'Convicted'); // six days
    const l = s.law;
    expect(s.life.jailSec).toBe(6 * DAY);
    expect(s.payBail()).toBe(false); // sentenced is sentenced
    expect(boardDue(l, 4 * DAY)).toBe(false);
    expect(boardDue(l, 3 * DAY)).toBe(true);
    s.under.work({ hits: 6, of: 6 }); // a shift in the workshop
    expect(l.worked).toBe(true);
    expect(s.life.jailSec).toBeLessThan(6 * DAY);
    const left = s.life.jailSec!;
    expect(boardScore(l, 1, ['sorry', 'plan'])).toBeGreaterThanOrEqual(PAROLE_PASS);
    expect(boardScore({ ...l, worked: false }, 6, ['system', 'plan'])).toBeLessThan(PAROLE_PASS);
    s.grantParole();
    expect(s.life.jailSec).toBe(0);
    s.crime.case = file();
    s.convict(40, 0, 'Convicted');
    expect(s.life.jailSec).toBe(2 * DAY + left); // and the rest of the last one
  });
  it('gets your things back if you stop for them, and makes you a fugitive until you buy a name', () => {
    s.crime.dirty = 3000;
    s.buyGun('sidewinder');
    s.giveItem('shim');
    s.convict(90, 0, 'Convicted');
    expect(s.crime.guns.sidewinder).toBeUndefined();
    s.startBreak(false);
    expect([s.life.jailSec, s.law.breaking]).toEqual([0, true]);
    s.escaped(true, 0, 80);
    expect(s.crime.guns.sidewinder).toBeGreaterThan(0);
    expect(s.law.fugitive).toBe(true);
    expect(s.crime.case.charges.escape).toBe(1);
    expect(s.newName()).toBe(true);
    expect([s.law.fugitive, Object.keys(s.crime.case.charges).length]).toEqual([false, 0]);
  });
  it('adds time for being caught on the way, even if you close the game', () => {
    s.convict(90, 0, 'Convicted');
    s.startBreak(false);
    s.recaught();
    expect(s.life.jailSec).toBe(7 * DAY); // five days, and two more
    expect(s.law.breaking).toBe(false);
  });
  it('is fine with saves from before any of this', () => {
    (s.life as { law?: unknown }).law = { bail: null };
    expect(s.law.escapes).toBe(0);
    s.law.missed++;
    expect(s.law.missed).toBe(1);
  });
});

describe('the cells', () => {
  const lv = LEVELS.prison;
  const plan = (o: Partial<Plan> = {}): Plan => ({ ...newPlan('prison'), approach: 'quiet', ...o });
  it('has a way from the bunk to both streets and the evidence shelf', () => {
    const s = new HeistSim(plan(), seeded(3));
    for (const p of [lv.exits.side, lv.exits.front, lv.loot.find((l) => l.kind === 'locker')!, ...lv.rounds.flat()]) {
      const r = s.route(lv.start!, p);
      expect(r, `${p.x},${p.z}`).toBeTruthy();
      expect(Math.hypot(r![r!.length - 1].x - p.x, r![r!.length - 1].z - p.z)).toBeLessThan(1.7);
    }
  });
  it('can be left quietly by somebody patient, with help and without', () => {
    for (const crew of [{ hacker: 'pip', driver: 'skid' }, {}]) {
      const r = Array.from({ length: 10 }, (_, i) => sneak(plan({ crew }), 11 + i * 97, i * 2.3)), out = r.filter((q) => q.out);
      expect(out.length, r.map((q) => q.why).join(' | ')).toBeGreaterThanOrEqual(4);
      expect(out.length, 'it should take some timing').toBeLessThan(10);
    }
  });
  it('is loud at once if you ask for loud, with the door already open', () => {
    const s = new HeistSim(plan({ approach: 'loud', crew: { muscle: 'bricks' } }), seeded(5));
    expect(s.alarm).toBe(true);
    expect(s.doors.find((d) => d.kind === 'cell')!.open).toBe(true);
  });
});
