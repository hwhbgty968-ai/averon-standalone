import { describe, expect, it } from 'vitest';
import { STALL_MAX, Struggle, chargeFight, pickTakedown, slipRate, type Hold, type Turn } from '../src/systems/arrest';
import { CHARGES, chargeList, dropFight, newCase, newInterview, placeFight } from '../src/systems/justice';
import { newFight } from '../src/systems/defence';
import { openDocket } from '../src/systems/trial';

const HOLDS: Hold[] = ['grab', 'down', 'pin', 'cuff', 'held', 'walk', 'load', 'back'];
/** Somebody pulling this many times a second and kicking whenever they can. Seconds until they are out, or null. */
function fight(s: Struggle, hold: Hold, rate: number, kicks = true, max = 30, alternate = true): { out: number | null; turns: Turn[] } {
  const turns: Turn[] = []; let next = 0, side: 1 | -1 = 1, land = 0;
  for (let t = 0; t < max; t += 1 / 60) {
    if (t >= next) { next += 1 / rate; s.pull(side, hold); if (alternate) side = side === 1 ? -1 : 1; }
    if (kicks && s.kick()) land = t + 0.18;
    if (land && t >= land) { s.land(hold); land = 0; }
    const e = s.tick(1 / 60, hold);
    if (e) turns.push(e);
    if (e === 'free') return { out: t, turns };
  }
  return { out: null, turns };
}

describe('resisting arrest', () => {
  it('can work at every single part of it, even with five stars and no muscles', () => {
    for (const h of HOLDS) {
      const r = fight(new Struggle({ stars: 5, strength: 0, slips: 1 }), h, 7);
      expect(r.out, h).not.toBeNull();
      expect(r.out!, h).toBeGreaterThan(2); // but nobody just walks out
    }
  });
  it('does nothing if you do nothing', () => {
    const s = new Struggle({ stars: 1, strength: 100, slips: 0 });
    for (let i = 0; i < 1200; i++) expect(s.tick(1 / 60, 'held')).toBeNull();
    expect(s.fought).toBe(false);
    expect(s.grip).toBe(0);
  });
  it('is easier for strong people, one star, and people who alternate', () => {
    const t = (stars: number, strength: number, slips = 0, alt = true): number => fight(new Struggle({ stars, strength, slips }), 'held', 6, true, 60, alt).out ?? 99;
    expect(t(1, 100)).toBeLessThan(t(1, 0));
    expect(t(1, 40)).toBeLessThan(t(5, 40));
    expect(t(1, 40)).toBeLessThan(t(1, 40, 3));
    expect(t(1, 40)).toBeLessThan(t(1, 40, 0, false));
  });
  it('warns you, tasers you once, and then you can still get up and fight', () => {
    const s = new Struggle({ stars: 4, strength: 0, slips: 0 }), r = fight(s, 'pin', 3.5, true, 60);
    expect(r.turns.filter((q) => q === 'warn')).toHaveLength(1);
    expect(r.turns.filter((q) => q === 'tase')).toHaveLength(1);
    expect(r.turns.indexOf('warn')).toBeLessThan(r.turns.indexOf('tase'));
    expect(r.turns.at(-1)).toBe('free');
  });
  it('ignores you while you are twitching', () => {
    const s = new Struggle({ stars: 1, strength: 50, slips: 0 });
    s.stun = 1;
    s.pull(1, 'grab'); expect(s.pulls).toBe(0);
    expect(s.kick()).toBe(false);
  });
  it('holds the arrest up, but only for so long', () => {
    expect(STALL_MAX).toBeLessThan(5);
    const s = new Struggle({ stars: 1, strength: 50, slips: 0 });
    expect(s.stalling).toBe(false);
    s.grip = 0.6; expect(s.stalling).toBe(true);
  });
});

describe('how they put you down', () => {
  const way = { down: false, calm: false, drove: false, stars: 2, curb: true, car: true };
  const many = (o: Partial<Parameters<typeof pickTakedown>[0]>): Record<string, number> => { const n: Record<string, number> = { floor: 0, car: 0, curb: 0 }; for (let i = 0; i < 400; i++) n[pickTakedown({ ...way, ...o }, () => (i + 0.5) / 400)]++; return n; };
  it('uses the floor, the kerb and the car', () => { const n = many({}); for (const k of ['floor', 'car', 'curb']) expect(n[k], k).toBeGreaterThan(40); });
  it('finishes it on the floor if that is where you are', () => { expect(many({ down: true }).floor).toBe(400); });
  it('puts drivers against the car, and people who give up on the kerb', () => {
    const d = many({ drove: true }), c = many({ calm: true });
    expect(d.car).toBeGreaterThan(d.floor + d.curb);
    expect(c.curb).toBeGreaterThan(c.floor);
  });
  it('only uses what is there, and does not repeat itself', () => {
    expect(many({ curb: false, car: false }).floor).toBe(400);
    expect(many({ last: 'floor' }).floor).toBe(0);
    expect(many({ curb: false, car: false, last: 'floor' }).floor).toBe(400);
  });
});

describe('afterwards', () => {
  it('goes on the file, and all the way to court', () => {
    const c = newCase();
    chargeFight(c, { fought: false, kicks: 0 });
    expect(Object.keys(c.charges)).toHaveLength(0);
    chargeFight(c, { fought: true, kicks: 3 });
    expect(c.charges.resist).toBe(1); expect(c.charges.assault).toBe(1);
    expect(c.proof.officer).toBeGreaterThan(0);
    expect(chargeList(c)).toContain(CHARGES.resist.label);
    for (let i = 0; i < 9; i++) chargeFight(c, { fought: true, kicks: 1 });
    expect(c.charges.resist).toBe(4); expect(c.proof.officer).toBeLessThanOrEqual(1.6);
    expect(() => openDocket(c, newInterview(c), [], { minor: true })).not.toThrow();
  });
  it('is not self-defence, even if the fight before it was', () => {
    const c = newCase();
    c.charges.assault = 1; placeFight(c, 'assault', newFight({ who: 'a stranger', first: 'them', saw: 3 }));
    chargeFight(c, { fought: true, kicks: 2 });
    dropFight(c);
    expect(c.charges.assault).toBe(1); expect(c.charges.resist).toBe(1);
  });
  it('gets you out of the cuffs in the end, quicker with a shim, and never with somebody watching', () => {
    const sec = (o: { shim: boolean; near: boolean; moving: boolean }): number => 1 / slipRate(o);
    expect(slipRate({ shim: true, near: true, moving: false })).toBe(0);
    expect(sec({ shim: false, near: false, moving: false })).toBeLessThan(20);
    expect(sec({ shim: false, near: false, moving: true })).toBeLessThan(30);
    expect(sec({ shim: true, near: false, moving: true })).toBeLessThan(5);
  });
});
