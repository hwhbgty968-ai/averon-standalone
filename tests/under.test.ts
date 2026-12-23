import { describe, expect, it } from 'vitest';
import { SOULS, answer, bondOf, ceiling, earn, nextBeat, type BondSave } from '../src/systems/bonds';
import { BUSINESSES, defOf } from '../src/systems/catalogs';
import type { Plan } from '../src/systems/company';
import { CITY_CELLS } from '../src/systems/cityPlan';
import { GameStore } from '../src/systems/gameStore';
import { OPS, TROUBLE, opRate, tickOps, type Op } from '../src/systems/ops';
import { GREYWATER, landHeight } from '../src/systems/outlands';
import { DAY, MAX_DAYS, TIMETABLE, canRiot, chance, courtTime, holdFor, minds, newPrison, shrugOff, zoneAt, period, punchMult, tickPrison, untilNext } from '../src/systems/prison';
import { EARN, INFLUENCE, KNOCK, TALES, TIERS, WAYS, tier } from '../src/systems/society';

const fresh = (): GameStore => { const s = new GameStore(); s.resetSave(); s.state.cash = 5000; return s; };
const blocks = CITY_CELLS;

describe('Conversations', () => {
  it('everybody can be won over far enough to give what they have, and can be lost', () => {
    for (const q of SOULS) {
      for (const e of q.earned) expect(ceiling(q), `${q.id} ${e.gives}`).toBeGreaterThanOrEqual(e.at);
      const good: BondSave = {}, bad: BondSave = {};
      let now = 100;
      for (let b = nextBeat(good, q.id, now); b; b = nextBeat(good, q.id, now)) { answer(good, q.id, b.say.reduce((a, x, i) => (x[2] > b!.say[a][2] ? i : a), 0), now); now += 500; }
      now = 100;
      for (let b = nextBeat(bad, q.id, now); b; b = nextBeat(bad, q.id, now)) { answer(bad, q.id, b.say.reduce((a, x, i) => (x[2] < b!.say[a][2] ? i : a), 0), now); now += 500; }
      expect(bondOf(bad, q.id).v, q.id).toBeLessThan(bondOf(good, q.id).v);
      if (q.earned.length) { expect(earn(good, q.id), q.id).not.toBeNull(); expect(earn(bad, q.id), q.id).toBeNull(); }
    }
  });
  it('there are enough people who whisper to earn an invitation without going to prison', () => {
    const outside = SOULS.filter((q) => !['hale', 'tomasz', 'bishop', 'fenn'].includes(q.id) && q.earned.some((e) => e.gives === 'whisper'));
    expect(outside.length).toBeGreaterThanOrEqual(EARN.whispers);
  });
});

describe('Businesses without limits', () => {
  it('two of the same kind can stand on different blocks with names of your own', () => {
    const s = fresh();
    s.state.cash = 400_000;
    const [a, b] = blocks, plan = (name: string, site: string): Plan => ({ name, site, form: 'sole', loan: 0, rate: 0, invest: 0, share: 0 });
    const one = s.startCompany('boutique_hotel', plan('The Heron', a.id)), two = s.startCompany('boutique_hotel', plan('The Otter', b.id));
    expect(one.success, one.message).toBe(true);
    expect(two.success, two.message).toBe(true);
    expect(one.id).not.toBe(two.id);
    expect(s.bizName(one.id!)).toBe('The Heron');
    expect(s.bizName(two.id!)).toBe('The Otter');
    expect(defOf(two.id!)!.name).toBe(defOf(one.id!)!.name);
    expect(s.startCompany('boutique_hotel', plan('Third', a.id)).success).toBe(false); // that block is taken
  });
  it('no type of business comes with a name already on the sign', () => { for (const b of BUSINESSES) expect(b.name, b.id).not.toMatch(/averon|the /i); });
});

describe('Operations', () => {
  const op = (type: string): Op => ({ id: 'o', type, name: 'x', site: blocks[0].id, level: 1, safe: 0, heat: 0, shut: 0, earned: 0 }) as Op;
  it('need a crew, fill a safe, and stop when the safe is full', () => {
    const s = fresh();
    s.crime.rep = 200; s.crime.dirty = 100_000;
    expect(s.under.openOp(OPS[0].id, '', blocks[0].id, '')).toBeTruthy();
    expect(s.under.openOp(OPS[0].id, 'The Laundry', blocks[0].id, '')).toBeNull();
    expect(s.under.openOp(OPS[1].id, 'Second', blocks[0].id, '')).toMatch(/already/);
    const o = s.crime.ops[0], empty = opRate(o, []);
    s.under.recruit(s.under.hopefuls[0]);
    s.under.assign(s.crime.crew[0].id, o.id);
    expect(opRate(o, s.crime.crew)).toBeGreaterThan(empty);
    for (let i = 0; i < 3000; i++) { o.trouble = undefined; o.shut = 0; o.heat = 0; s.under.tick(); }
    expect(o.safe).toBeGreaterThan(0);
    expect(o.safe).toBeLessThanOrEqual(s.under.size(o));
    const before = s.crime.dirty, n = s.under.collect(o.id);
    expect(s.crime.dirty).toBe(before + n);
    expect(o.safe).toBe(0);
  });
  it('every kind of trouble has an answer that always works', () => {
    for (const k of Object.keys(TROUBLE) as (keyof typeof TROUBLE)[]) {
      const o = { ...op('racket'), trouble: { kind: k, left: 60, ask: 500, who: 'a' } } as Op;
      expect(TROUBLE[k].answers(o).some((a) => a.do({ ...o }, [], () => 0.999).good), k).toBe(true);
    }
    void tickOps;
  });
});

describe('Below', () => {
  it('has several ways in, one right answer, and influence for every tier', () => {
    expect(WAYS.length).toBeGreaterThanOrEqual(5);
    expect(KNOCK.answers.filter((a) => a.ok)).toHaveLength(1);
    for (const q of INFLUENCE) expect(q.tier).toBeLessThan(TIERS.length);
    for (const t of TALES) expect(t.tier).toBeLessThan(TIERS.length);
    expect(tier(0)).toBe(0); expect(tier(1000)).toBe(TIERS.length - 1);
  });
  it('trust is earned slowly, and favours are spent', () => {
    const s = fresh();
    s.under.welcome();
    s.crime.dirty = 50_000;
    const was = s.crime.standing;
    s.under.feedPot(1);
    expect(s.crime.standing).toBeGreaterThan(was);
    expect(s.under.potWait()).toBeGreaterThan(0);
    s.crime.favour = 100; s.crime.standing = 200;
    s.under.ask('blind');
    expect(s.under.blind).toBe(true);
    expect(s.crime.favour).toBeLessThan(100);
    expect(s.under.cannot('blind')).toBeTruthy();
    expect(s.under.custom).toBeCloseTo(1.08);
    s.under.ask('custom');
    expect(s.under.custom).toBeGreaterThan(1.3);
  });
});

describe('Prison', () => {
  it('sentences are days, and days are long', () => {
    expect(holdFor(1, false, false)).toBeGreaterThanOrEqual(2 * DAY);
    for (const sec of [1, 45, 90, 600]) { expect(courtTime(sec)).toBeGreaterThanOrEqual(2 * DAY); expect(courtTime(sec)).toBeLessThanOrEqual(MAX_DAYS * DAY); }
    for (let t = 0; t < DAY; t++) { expect(period(t)).toBeTruthy(); expect(untilNext(t)).toBeGreaterThan(0); }
    expect(new Set(TIMETABLE.map((p) => p.id))).toEqual(new Set(['roll', 'work', 'meal', 'yard', 'free', 'lock']));
  });
  it('work shortens it, the gym makes you strong, and each counts once a period', () => {
    const s = fresh();
    s.arrest('test');
    const left = s.life.jailSec!, work = TIMETABLE.find((p) => p.id === 'work')!, yard = TIMETABLE.find((p) => p.id === 'yard')!;
    s.under.prison.clock = work.from + 1;
    s.under.work({ hits: 6, of: 6 });
    const after = s.life.jailSec!;
    expect(after).toBeLessThan(left);
    s.under.work({ hits: 6, of: 6 });
    expect(s.life.jailSec).toBe(after);
    s.under.prison.clock = yard.from + 1;
    s.under.train({ hits: 6, of: 6 });
    expect(s.under.strength).toBeGreaterThan(0);
    expect(punchMult(100)).toBeGreaterThan(1.3);
  });
  it('bad conduct ends in maximum security, and that ends too', () => {
    const p = newPrison();
    p.conduct = 5;
    let max = false, back = false;
    for (let i = 0; i < DAY * 6; i++) { const e = tickPrison(p, () => 0.99); if (e.includes('max')) { max = true; p.conduct = 60; } if (e.includes('back')) back = true; }
    expect(max).toBe(true); expect(back).toBe(true);
  });
  it('only people you know come for you', () => {
    const none = { crew: [], cartel: false, standing: 0, strength: 0, max: false };
    expect(chance('crew', none)).toBe(0); expect(chance('cartel', none)).toBe(0); expect(chance('below', none)).toBe(0);
    expect(chance('alone', none)).toBeGreaterThan(0); expect(chance('alone', none)).toBeLessThan(0.35);
    const m = { skill: 4, loyalty: 90, perk: 'wheels' };
    expect(chance('crew', { ...none, crew: [m, m, m] })).toBeGreaterThan(0.5);
    expect(chance('cartel', { ...none, cartel: true })).toBeGreaterThan(0.5);
    expect(chance('below', { ...none, standing: 200 })).toBeGreaterThan(0.8);
  });
  it('getting out leaves a debt with the cartel; getting caught costs two days in maximum', () => {
    const s = fresh();
    s.arrest('test');
    s.crime.cartel = true;
    s.under.plan('cartel');
    expect(s.under.breakout(() => 0).ok).toBe(true);
    expect(s.life.jailSec).toBe(0);
    expect(s.crime.debt!.sum).toBeGreaterThan(0);
    const t = fresh();
    t.arrest('test');
    const was = t.life.jailSec!;
    t.under.plan('alone');
    expect(t.under.breakout(() => 0.999).ok).toBe(false);
    expect(t.life.jailSec).toBe(was + 2 * DAY);
    expect(t.under.prison.max).toBe(true);
    expect(t.life.noBail).toBe(true);
  });
  it('stands on level ground outside the city', () => { for (const a of [-0.5, 0, 0.5]) for (const b of [-0.5, 0, 0.5]) expect(Math.abs(landHeight(GREYWATER.x + a * GREYWATER.w, GREYWATER.z + b * GREYWATER.d))).toBeLessThan(0.3); });
});

describe('Free will, inside', () => {
  it('every part of the prison is somewhere, and nothing is forbidden except the offices and being out at night', () => {
    expect(zoneAt(-26, 17)).toBe('cell'); expect(zoneAt(-12, 10)).toBe('wing'); expect(zoneAt(-20, -5)).toBe('workshop'); expect(zoneAt(-9, -17)).toBe('laundry');
    expect(zoneAt(-6, -6)).toBe('canteen'); expect(zoneAt(6, 0)).toBe('gym'); expect(zoneAt(6, -12)).toBe('yard'); expect(zoneAt(22, -2)).toBe('office'); expect(zoneAt(22, 14)).toBe('max');
    expect(minds('lock', 'cell')).toBe('no'); expect(minds('lock', 'wing')).toBe('drag'); expect(minds('work', 'yard')).toBe('nag'); expect(minds('free', 'yard')).toBe('no'); expect(minds('meal', 'office')).toBe('drag');
  });
  it('strong people pull free more often, nobody always does, and a riot needs a name', () => {
    const rate = (s: number): number => { let n = 0; for (let i = 0; i < 4000; i++) if (shrugOff(s)) n++; return n / 4000; };
    expect(rate(0)).toBeGreaterThan(0.15); expect(rate(100)).toBeGreaterThan(rate(0) + 0.2); expect(rate(100)).toBeLessThan(0.8);
    const p = newPrison(); expect(canRiot(p)).toBe(false); p.name = 40; expect(canRiot(p)).toBe(true); p.max = true; expect(canRiot(p)).toBe(false);
  });
});
