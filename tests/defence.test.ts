import { describe, expect, it } from 'vitest';
import { GameStore } from '../src/systems/gameStore';
import { claim, factors, fair, newFight, plain, proven, tried, type Fight } from '../src/systems/defence';
import { arguable, coolCase, dropFight, newCase, newInterview, placeCrime, placeFight, recordCrime, soften, verdictOf, type CaseFile, type Charge } from '../src/systems/justice';
import { ask, bruises, closing, fightQuestions, grilling, object, openDocket, past, plead, replyFight, sawStart, setTheory, testify, trap, turns, upset, votes, angleOf } from '../src/systems/trial';
import { FIGHT_ASKED, GRILL_FIGHT } from '../src/systems/trialLines';
import { seeded } from './sneaker';

const at = { place: 'the seafront', hour: 21, wet: false };
const them = (o: Partial<Fight> = {}): Fight => newFight({ who: 'Sam Reed', seed: 40, first: 'them', saw: 3, seen: [14, 77], took: 14, gave: 20, ...o });
const caseOf = (charge: Charge, f?: Fight, gun = false): CaseFile => { const c = newCase(); recordCrime(c, charge, { witnesses: 3, cop: false, gun, quiet: false, car: false, phone: false }, () => 0.9); placeFight(c, charge, f); placeCrime(c, charge, at, [14, 77]); return c; };

describe('who started it', () => {
  it('matters more than anything else', () => {
    expect(claim(them())).toBeGreaterThan(60);
    expect(claim(them({ first: 'near' }))).toBeLessThan(claim(them()));
    expect(claim(them({ first: 'you' }))).toBeLessThan(0);
    expect(claim(them({ first: 'near', saw: 0, seen: [] }))).toBeLessThan(claim(them({ first: 'near' })));
  });
  it('is worth much less when nobody saw it, and lying is only safe then', () => {
    const alone = them({ saw: 0, seen: [] });
    expect(proven(alone)).toBe(false);
    expect(claim(alone)).toBeLessThan(claim(them()) - 25);
    expect(claim(them({ first: 'you', saw: 0, seen: [] }))).toBeGreaterThan(claim(them({ first: 'you' })));
  });
  it('weighs up what you did about it', () => {
    const k = claim(them());
    for (const worse of [{ yours: 'gun' }, { yours: 'car' }, { after: 2 }, { cause: 'job' }, { cause: 'words' }, { others: 1 }, { end: 'dead' }, { left: 'ran' }, { told: 'silent' }] as Partial<Fight>[]) expect(claim(them(worse)), JSON.stringify(worse)).toBeLessThan(k);
    const b = claim(them({ took: 0, saw: 1 }));
    for (const better of [{ back: true }, { foes: 3 }, { gang: true }, { theirs: 'gun' }, { cam: true }, { nabbed: true }, { left: 'stayed' }, { told: 'them' }, { took: 30 }] as Partial<Fight>[]) expect(claim(them({ took: 0, saw: 1, ...better })), JSON.stringify(better)).toBeGreaterThan(b);
    expect(claim(them(), { arrests: 6 })).toBeLessThan(k);
    // A gun is fair against a gun and not against a pair of hands
    expect(fair(them({ yours: 'gun', theirs: 'gun' }))).toBe(true);
    expect(fair(them({ yours: 'gun' }))).toBe(false);
    expect(fair(them({ after: 1 }))).toBe(false);
  });
  it('says every reason in plain words, once', () => {
    const l = factors(them({ foes: 3, gang: true, theirs: 'gun', yours: 'gun', back: true, took: 40, after: 1, end: 'dead', nabbed: true, left: 'ran', told: 'them', others: 2, cam: true }), { arrests: 5 });
    expect(l.length).toBeGreaterThan(13);
    expect(new Set(l.map((q) => q.text)).size).toBe(l.length);
    expect(l.every((q) => q.by !== 0 && q.text.length < 60)).toBe(true);
  });
});

describe('the case file', () => {
  it('drops the fight when it is plainly self-defence, and only the fight', () => {
    const f = them(), c = caseOf('assault', f);
    expect(plain(f)).toBe(true);
    expect(arguable(c)).toBe(true);
    c.charges.theft = 1;
    dropFight(c);
    expect(c.charges).toEqual({ theft: 1 });
    expect(c.fight).toBeUndefined();
    const alone = caseOf('assault', them({ saw: 0, seen: [] }));
    expect(plain(alone.fight!)).toBe(false);
  });
  it('cannot answer something worse than the fight', () => {
    const c = caseOf('assault', them());
    recordCrime(c, 'robbery', { witnesses: 1, cop: false, gun: false, quiet: false, car: false, phone: false });
    placeFight(c, 'robbery');
    expect(arguable(c)).toBe(false);
  });
  it('remembers that there were other people', () => {
    const c = caseOf('assault', them({ id: 1 }));
    placeFight(c, 'assault', them({ id: 2 }));
    expect(c.fight).toMatchObject({ id: 2, others: 1 });
    placeFight(c, 'assault', c.fight);
    expect(c.fight!.others).toBe(1);
  });
  it('can turn murder into the lesser thing', () => {
    const c = caseOf('murder', them({ yours: 'gun', end: 'dead' }), true);
    expect(soften(c)).toBe(true);
    expect(c.charges).toEqual({ gang_kill: 1 });
    expect(soften(c)).toBe(false);
  });
  it('forgets it when the trail goes cold, and survives being saved', () => {
    const c = caseOf('assault', them());
    expect(JSON.parse(JSON.stringify(c)).fight.first).toBe('them');
    c.proof = {}; coolCase(c, 1);
    expect(c.fight).toBeUndefined();
  });
});

function play(c: CaseFile, seed: number, how: 'defence' | 'other', full = true): string {
  const rnd = seeded(seed), mem: string[] = [], iv = newInterview(c);
  iv.lawyer = true;
  const d = openDocket(c, iv, mem, {}, rnd), f = c.fight!;
  d.guilt -= 5; d.step = 'call';
  if (how === 'defence') plead(d, f); else setTheory(d, 'other');
  while (d.n < d.list.length) {
    upset(d, c, mem, rnd);
    const w = d.list[d.n]; testify(d, w);
    if (!w.gone) { object(d, w, rnd() < 0.5 ? w.slip?.[0] ?? null : null); let left = turns(d); for (const p of w.pts.filter((q) => rnd() < (q.weak ? 0.7 : 0.35))) if (left-- > 0) ask(d, w, p); if (rnd() < 0.15) trap(d); }
    w.done = true; d.n++;
  }
  if (how === 'defence' && full) { if (f.saw) sawStart(d, f); if (f.took >= 9) bruises(d, f); if (f.gang) past(d, f); }
  closing(d, how === 'defence' ? 'fear' : 'gaps');
  return verdictOf(votes(d));
}
const free = (c: () => CaseFile, how: 'defence' | 'other'): number => { let n = 0; for (let i = 0; i < 300; i++) if (play(c(), i * 7919 + 13, how) === 'acquitted') n++; return n / 300; };

describe('in front of a jury', () => {
  const real = (): CaseFile => caseOf('gang_kill', them({ gang: true, theirs: 'gun', yours: 'gun', foes: 3, end: 'dead' }), true);
  const lied = (): CaseFile => caseOf('murder', them({ first: 'you', yours: 'gun', end: 'dead', took: 0 }), true);
  const over = (): CaseFile => caseOf('murder', them({ yours: 'gun', end: 'dead' }), true);
  it('sets you free when it is true, and sinks you when it is not', () => {
    const t = { real: free(real, 'defence'), realOther: free(real, 'other'), lied: free(lied, 'defence'), liedOther: free(lied, 'other'), over: free(over, 'defence') };
    console.log(t);
    expect(t.real).toBeGreaterThan(0.8);
    expect(t.real).toBeGreaterThan(t.realOther);
    expect(t.lied).toBeLessThan(0.08);
    expect(t.over).toBeGreaterThan(t.lied);
    expect(t.over).toBeLessThan(t.real);
  });
  it('asks the witnesses who started it, whatever else they say', () => {
    for (let s = 1; s < 40; s++) {
      const id = (c: CaseFile): string[] => { const d = openDocket(c, newInterview(c), [], {}, seeded(s * 97)), w = d.list.find((q) => q.kind === 'eye')!; expect(w.pts.some((p) => p.weak)).toBe(true); expect(w.pts.some((p) => !p.weak)).toBe(true); return w.pts.map((p) => `${angleOf(w, p).id}${p.weak ? '-' : '+'}`); };
      expect(id(over())).toContain('began-');
      expect(id(lied())).toContain('mine+');
      expect(id(caseOf('assault')).some((q) => /began|mine/.test(q))).toBe(false);
    }
  });
  it('asks you questions that fit what happened', () => {
    const c = over(), d = openDocket(c, newInterview(c), [], {}, seeded(3));
    plead(d, c.fight!);
    const l = grilling(d, [], seeded(4), c.fight!);
    expect(l).toHaveLength(5);
    expect(l.some((q) => q === GRILL_FIGHT.find((x) => x.when === 'gun'))).toBe(true);
    expect(l.some((q) => q === GRILL_FIGHT.find((x) => x.when === 'foes'))).toBe(false);
  });
});

describe('somebody else in the dock', () => {
  it('goes to court for attacking you, and pays for it more often with witnesses', () => {
    const rnd = seeded(9), won = (saw: number): number => { let n = 0; for (let i = 0; i < 400; i++) if (tried({ name: 'x', gang: false, hurt: 12, saw, due: 0 }, rnd).guilty) n++; return n / 400; };
    expect(won(3)).toBeGreaterThan(won(0));
    expect(tried({ name: 'x', gang: false, hurt: 12, saw: 9, due: 0 }, () => 0).pay).toBeGreaterThan(100);
  });
  it('comes up while you are free, once, and says so', () => {
    const st = new GameStore(), cash = st.state.cash;
    st.crime.case = caseOf('assault', them({ seed: 40 }));
    st.nabbed({ name: 'Sam Reed', seed: 40, gang: false, hurt: 14, saw: 4, by: 'Ola' });
    expect(st.crime.case.fight!.nabbed).toBe(true);
    expect(st.law.theirs).toHaveLength(1);
    for (let i = 0; i < 200; i++) st.tickCrime();
    expect(st.law.theirs).toHaveLength(0);
    expect(st.state.cash).toBeGreaterThanOrEqual(cash);
  });
});

describe('telling the detective about the fight', () => {
  it('only asks about things that happened', () => {
    const ask = (o: Partial<Fight>): string[] => fightQuestions(them(o), [], seeded(5)).map((i) => FIGHT_ASKED[i].when);
    expect(ask({ yours: 'gun', end: 'dead' })).toEqual(expect.arrayContaining(['dead']));
    for (let s = 1; s < 30; s++) for (const o of [{ first: 'you' }, { took: 0 }, { after: 2, end: 'out' }, { foes: 3, back: true }] as Partial<Fight>[]) {
      const f = them(o), l = fightQuestions(f, [], seeded(s * 31)).map((i) => FIGHT_ASKED[i].when);
      expect(l.length).toBeGreaterThanOrEqual(3);
      if (!f.after) expect(l).not.toContain('after');
      if (f.foes < 2) expect(l).not.toContain('foes');
      if (f.first === 'you') expect(l).not.toContain('nohurt'); else expect(l).not.toContain('you');
    }
  });
  it('is better told straight, and never counts as owning up', () => {
    const f = them({ yours: 'gun' }), c = caseOf('murder', f, true), a = newInterview(c), b = newInterview(c);
    for (const i of fightQuestions(f, [], seeded(3))) { replyFight(a, f, i, true); replyFight(b, f, i, false, () => 0.5); }
    expect(a.confessed).toBe(false);
    expect(a.trust).toBeGreaterThan(b.trust + 30);
    expect(b.caught).toBeGreaterThan(2);
  });
});
