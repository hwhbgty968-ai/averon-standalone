import { describe, expect, it } from 'vitest';
import { GameStore } from '../src/systems/gameStore';
import { answer, evidence, newCase, newInterview, placeCrime, verdictOf, type CaseFile } from '../src/systems/justice';
import { openHearing, promise, rule, ANSWERS } from '../src/systems/custody';
import { yearOf } from '../src/systems/seasons';
import {
  adjourn, angleOf, ask, closing, credit, eyes, fill, monthsOf, monthsWord, nameOf, object, openDocket, press, questions, reopen, retrial, setTheory, strike, testify, trap, turns, upset, votes,
  type Docket,
} from '../src/systems/trial';
import { ANGLES, ASKED, SLIPS } from '../src/systems/trialLines';
import { seeded } from './sneaker';

const murder = (k = 1): CaseFile => ({ ...newCase(), charges: { murder: 1 }, proof: { witness: 0.8 * k, ballistics: 0.55 * k, cctv: 0.6 * k }, at: { place: 'Eastside Docklands', hour: 23, wet: false, w: 10 }, seen: [14, 77] });
/** Play a whole trial: a careful player finds the holes, a careless one asks whatever comes first. */
function play(c: CaseFile, seed: number, how: 'careful' | 'person' | 'careless' | 'silent'): { d: Docket; v: string } {
  const rnd = seeded(seed), mem: string[] = [], iv = newInterview(c);
  iv.lawyer = how === 'careful' || how === 'person';
  const d = openDocket(c, iv, mem, {}, rnd);
  if (d.lawyer) d.guilt -= 5;
  d.step = 'call';
  setTheory(d, 'other');
  while (d.n < d.list.length) {
    upset(d, c, mem, rnd);
    const w = d.list[d.n];
    testify(d, w);
    if (!w.gone && how !== 'silent') {
      object(d, w, how === 'careful' || (how === 'person' && rnd() < 0.5) ? w.slip?.[0] ?? null : how === 'careless' && rnd() < 0.3 ? 'hearsay' : null);
      let left = turns(d);
      for (const p of how === 'careful' ? w.pts.filter((q) => q.weak) : how === 'person' ? w.pts.filter((q) => rnd() < (q.weak ? 0.7 : 0.35)) : w.pts) if (left-- > 0) ask(d, w, p);
      if (how === 'careless' && rnd() < 0.5) trap(d);
      if (w.hits >= 2) press(d, w, rnd);
    }
    w.done = true;
    d.n++;
  }
  closing(d, 'gaps');
  return { d, v: verdictOf(votes(d)) };
}
const rate = (c: () => CaseFile, how: 'careful' | 'person' | 'careless' | 'silent', v = 'guilty'): number => { let n = 0; for (let i = 0; i < 400; i++) if (play(c(), i * 7919 + 13, how).v === v) n++; return n / 400; };

describe('a case', () => {
  it('is won by finding the holes and lost by saying nothing', () => {
    const table = [0.5, 1, 1.5, 2].map((k) => [Math.round(evidence(murder(k))), rate(() => murder(k), 'careful'), rate(() => murder(k), 'person'), rate(() => murder(k), 'careless'), rate(() => murder(k), 'silent')]);
    const [, normal, , heavy] = table;
    expect(normal[1]).toBeLessThan(0.2);
    expect(normal[2]).toBeLessThan(0.5);
    expect(normal[4]).toBeGreaterThan(0.75);
    expect(normal[3]).toBeGreaterThan(normal[2]);
    expect(heavy[1]).toBeGreaterThan(normal[1]);
    expect(heavy[4]).toBeGreaterThan(0.95);
  });
  it('calls real people: whoever was standing there, and never the same story twice', () => {
    const c = murder(1.5), d = openDocket(c, newInterview(c), [], {}, seeded(5)), seen = d.list.filter((w) => w.kind === 'eye');
    expect(eyes(c)).toBe(3);
    expect(seen.map((w) => w.seed)).toEqual(expect.arrayContaining([14, 77]));
    expect(d.list[d.list.length - 1].kind).toBe('detective');
    expect(new Set(d.list.map(nameOf)).size).toBe(d.list.length);
    const used = seen.flatMap((w) => w.pts.map((p) => angleOf(w, p).id));
    expect(new Set(used).size).toBe(used.length);
    for (const w of d.list) { expect(w.pts.some((p) => p.weak)).toBe(true); expect(w.pts.some((p) => !p.weak)).toBe(true); }
  });
  it('asks different things every time', () => {
    const c = murder(), mem: string[] = [], rnd = seeded(8), asked: number[] = [];
    for (let i = 0; i < 4; i++) asked.push(...questions(c, mem, rnd).map((q) => q.i));
    const first = asked.slice(0, 15);
    expect(asked.length).toBeGreaterThanOrEqual(20);
    expect(new Set(first).size).toBe(first.length);
    expect(ASKED.length).toBeGreaterThan(35);
    // Two trials in a row for the same thing: hardly anything the eyewitnesses say is the same
    const said = (): string[] => openDocket(c, newInterview(c), mem, {}, rnd).list.filter((w) => w.kind === 'eye').flatMap((w) => w.pts.map((p) => (p.weak ? angleOf(w, p).weak : angleOf(w, p).sound)[p.i][0]));
    const a = said(), b = said();
    expect(a.filter((s) => b.includes(s)).length).toBeLessThanOrEqual(3);
  });
  it('never leaves a gap in a line, and does not talk about street lamps at noon', () => {
    const c = murder(), day = { ...c, at: { ...c.at!, hour: 12 } };
    for (const kind of Object.values(ANGLES)) for (const a of kind) for (const l of [...a.weak, ...a.sound]) for (const t of l) expect(fill(t, c, 14)).not.toMatch(/[{}]|undefined/);
    for (let i = 0; i < 60; i++) for (const w of openDocket(day, newInterview(day), [], {}, seeded(i + 1)).list) for (const p of w.pts) expect(angleOf(w, p).when).not.toBe('night');
    expect([monthsWord(1), monthsWord(14), monthsWord(24), monthsWord(39)]).toEqual(['1 month', 'a year and 2 months', '2 years', '3 years and 3 months']);
  });
  it('takes months, and now and then years', () => {
    const spans: number[] = [];
    for (let i = 0; i < 300; i++) {
      const c = murder(), mem: string[] = [], rnd = seeded(i * 7919 + 13), d = openDocket(c, newInterview(c), mem, {}, rnd);
      d.step = 'jury';
      expect(monthsOf(adjourn(d, true, mem, rnd))).toBe(d.months);
      d.step = 'call';
      for (const b of d.breaks) { expect(b).toBeLessThan(d.list.length); d.sit++; adjourn(d, true, mem, rnd); }
      spans.push(d.months);
    }
    expect(Math.min(...spans)).toBeGreaterThanOrEqual(4);
    expect(spans.filter((n) => n >= 24).length).toBeGreaterThan(60);
    expect(spans.filter((n) => n < 24).length).toBeGreaterThan(100);
    const c: CaseFile = { ...newCase(), charges: { theft: 1 }, proof: { officer: 0.7 } }, d = openDocket(c, newInterview(c), [], { minor: true, hold: { reason: 'chase', stars: 1 } }, seeded(2));
    expect([d.breaks.length, d.bars.length, d.list.length]).toEqual([0, 1, 1]);
    d.step = 'call';
    expect(monthsOf(adjourn(d, false, [], seeded(4)))).toBeLessThanOrEqual(3);
  });
  it('minds what was objected to', () => {
    const c = murder(), d = openDocket(c, newInterview(c), [], {}, seeded(3)), w = d.list[0];
    w.slip = ['hearsay', 0];
    const at = d.guilt;
    expect(object(d, w, 'hearsay')).toBe('sustained');
    expect(d.guilt).toBeLessThan(at);
    expect(object(d, w, 'guess')).toBe('overruled');
    expect(object(d, w, null)).toBe('missed');
    expect(d.guilt).toBeGreaterThan(at);
    w.slip = null;
    expect(object(d, w, null)).toBe('nothing');
    expect(Object.values(SLIPS).every((l) => l.length >= 4)).toBe(true);
  });
  it('can start again with a new jury, take on new crimes, and lose evidence to a judge', () => {
    const c = murder(), mem: string[] = [], rnd = seeded(6), d = openDocket(c, newInterview(c), mem, {}, rnd);
    d.n = d.list.length;
    for (const w of d.list) w.done = true;
    retrial(d, c, mem, rnd);
    expect([d.n, d.step, d.tries, d.list.some((w) => w.done || w.hits)]).toEqual([0, 'jury', 2, false]);
    c.proof.officer = 1;
    const was = d.guilt;
    reopen(d, c, mem, rnd);
    expect(d.guilt).toBeGreaterThan(was);
    expect(d.list.some((w) => w.kind === 'officer')).toBe(true);
    expect(d.list[d.list.length - 1].kind).toBe('detective');
    strike(d, 'cctv');
    expect(d.list.some((w) => w.p === 'cctv')).toBe(false);
  });
  it('lets the interview wander', () => {
    const c = murder(), iv = newInterview(c);
    expect(answer(iv, c, 'any', 'truth')).toBe('admitted');
    expect(answer(newInterview(c), c, 'any', 'lie', () => 0.9)).toBe('believed');
  });
});

describe('bail is really there', () => {
  const life = { arrests: 3, missed: 0, escapes: 0, home: false, firms: 1, trust: 50, lawyer: false };
  it('is offered for nearly everything, for a price that hurts', () => {
    const c = murder(), h = openHearing(c, life), r = rule(h, c, 1_000_000);
    expect(r.kind).toBe('bail');
    if (r.kind === 'bail') { expect(r.amount).toBeGreaterThan(20_000); expect(r.amount).toBeLessThan(200_000); }
    const four = { ...c, charges: { murder: 4 } };
    expect(rule(openHearing(four, life), four).kind).toBe('bail');
    const small: CaseFile = { ...newCase(), charges: { theft: 1 }, proof: { officer: 0.7 } };
    expect(rule(openHearing(small, { ...life, arrests: 0 }), small).kind).toBe('free');
  });
  it('can be won back after you have let them down', () => {
    const c = murder(), worse = { ...life, arrests: 8, missed: 3 };
    const h = openHearing(c, worse);
    expect(rule(h, c).kind).toBe('refused');
    for (const w of h.worries) expect(promise(h, w, ANSWERS[w])).toBe('good');
    expect(rule(h, c).kind).toBe('bail');
    expect(openHearing(c, { ...worse, asked: 2 }).risk).toBeLessThan(openHearing(c, worse).risk);
  });
  it('moves the calendar, carries the bail along, and takes the wait off the sentence', () => {
    const s = new GameStore();
    s.resetSave();
    s.state.cash = 90_000;
    const c = (s.crime.case = murder()), iv = newInterview(c), was = s.life.day ?? 0;
    s.law.docket = openDocket(c, iv, (s.law.said ??= []), {}, seeded(9));
    expect(s.grantBail({ kind: 'bail', amount: 9000 }, openHearing(c, life), iv, false)).toBe(true);
    s.passMonths(26);
    expect(s.life.day).toBe(was + 26);
    expect(yearOf(s.life.day!)).toBeGreaterThanOrEqual(yearOf(was) + 2);
    s.extendBail(300);
    expect(s.law.bail!.due).toBe(300);
    expect(s.tickCrime().summons).toBe(false);
    expect(s.prepareCase('investigator')).toBe('ok');
    expect(s.law.docket!.prep.investigator).toBe(true);
    expect(credit({ ...s.law.docket!, held: 30 })).toBe(1);
    const full = s.convict(110, 0, 'Convicted', 2);
    expect(full).toBe(true);
    expect([s.law.docket, s.law.bail]).toEqual([undefined, null]);
    const left = s.life.jailSec!;
    s.life.jailSec = 0;
    s.crime.case = murder();
    expect(s.convict(110, 0, 'Convicted', 0)).toBe(true);
    expect(s.life.jailSec! - left).toBe(2 * 120);
    s.life.jailSec = 0;
    s.crime.case = murder();
    expect(s.convict(30, 0, 'Convicted', 9)).toBe(false); // already served, waiting
    expect(s.life.jailSec).toBe(0);
  });
  it('remembers where the worst of it happened, and who was there', () => {
    const c = newCase();
    placeCrime(c, 'theft', { place: 'A', hour: 9, wet: false }, [1, 2]);
    placeCrime(c, 'murder', { place: 'B', hour: 22, wet: true }, [3, 4]);
    placeCrime(c, 'assault', { place: 'C', hour: 12, wet: false }, [4, 5]);
    expect([c.at!.place, c.seen]).toEqual(['B', [3, 4, 1, 2]]);
  });
});
