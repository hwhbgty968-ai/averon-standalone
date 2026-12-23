import { beforeEach, describe, expect, it } from 'vitest';
import { CLAIM_AFTER, MAX_HOLES, WORK_SEC, ZONE, claim, condition, fill, laneAt, newRoads, report, shift, squeezed, stageAt, streetAt, strike, swerve, tickRoads, under } from '../src/systems/roads';
import { GameStore } from '../src/systems/gameStore';
import { seeded } from './sneaker';

const run = (spend: number, rain = 0, sec = 5400): number => {
  const r = seeded(7), s = newRoads(r);
  let sum = 0;
  for (let i = 0; i < sec; i++) { tickRoads(s, { spend, rain, at: { x: 0, z: 0 } }, r); if (i > sec / 2) sum += s.holes.length; }
  return sum / (sec / 2);
};

describe('the state of the roads', () => {
  it('only opens holes on a street, clear of crossings', () => {
    for (let n = 1; n < 30; n++) for (const h of newRoads(seeded(n * 41)).holes) expect(streetAt(h.x, h.z), `${h.x},${h.z}`).toBeTruthy();
    expect(streetAt(-44, 0)).toBeNull();
    expect(streetAt(0, 40)).toBeNull();
  });
  it('is better kept the more is spent, and worse in the wet', () => {
    const [none, some, lots] = [run(0), run(2), run(4)];
    expect(none).toBeGreaterThan(some + 4);
    expect(some).toBeGreaterThan(lots + 1);
    expect(none).toBeLessThanOrEqual(MAX_HOLES);
    expect(run(2, 1)).toBeGreaterThan(some);
  });
  it('sends the crew to the hole you told them about, and it stays mended', () => {
    const r = seeded(3), s = newRoads(r);
    s.sites = [null, null, null]; s.wait = [1, 999, 999]; s.open = 1e9;
    for (const h of s.holes) h.told = -1;
    const mine = s.holes.find((h) => h.depth === 1 && Math.hypot(h.x, h.z) > 60)!, was = condition(s);
    expect(report(s, mine.id)).toBe('ok');
    expect(report(s, mine.id)).toBe('already');
    tickRoads(s, { spend: 1, rain: 0, at: { x: 0, z: 0 } }, r);
    expect(s.sites[0]?.hole).toBe(mine.id);
    for (let i = 0; i < WORK_SEC; i++) tickRoads(s, { spend: 1, rain: 0, at: { x: 0, z: 0 } }, r);
    expect(s.holes.some((h) => h.id === mine.id)).toBe(false);
    expect(s.patches.some((p) => p.x === mine.x)).toBe(true);
    expect(condition(s)).toBeGreaterThan(was);
    expect(report(s, mine.id)).toBe('gone');
  });
  it('works through setting up, digging, filling, rolling and packing up', () => {
    const seen = Array.from({ length: WORK_SEC }, (_, t) => stageAt(t).stage);
    expect([...new Set(seen)]).toEqual(['setup', 'dig', 'fill', 'roll', 'pack']);
  });
});

describe('driving round it', () => {
  it('moves traffic into the lane beside it, never into oncoming cars', () => {
    for (const [vertical, line, across] of [[true, 338, 343], [true, 338, 336], [false, -319, -324], [false, 0, 6.2], [false, 0, -6.2]] as const) {
      const l = laneAt(vertical, line, across);
      expect(Math.sign(l.lane - line)).toBe(Math.sign(l.other - line));
      expect(l.lane).not.toBe(l.other);
    }
    expect([swerve(ZONE.out - 1), swerve(-20), swerve(0), swerve(ZONE.clear + 1)]).toEqual([0, 1, 1, 0]);
    const q = { hole: 1, x: 343, z: -500, r: 1, vertical: true, line: 338, ...laneAt(true, 338, 343), t: 0 };
    expect([squeezed(q, true, 343.2), squeezed(q, true, 339.8), squeezed(q, true, 332.8), squeezed(q, false, 343.2)]).toEqual(['shut', 'open', null, null]);
  });
  it('forgives a careful driver and punishes a fast one', () => {
    expect(strike(3, 6, () => 0)).toMatchObject({ kmh: 0, burst: false });
    const bad = strike(3, 32, () => 0.1);
    expect(bad.burst).toBe(true);
    expect(bad.kmh).toBeGreaterThan(20);
    expect(strike(1, 32, () => 0).burst).toBe(false);
    const s = newRoads(seeded(5)), h = s.holes[0];
    expect(under(s, h.x + 0.1, h.z)).toBe(h);
    expect(under(s, h.x + 2, h.z)).toBeNull();
  });
  it('pays you only for a hole they knew about, and only once', () => {
    const h = { id: 1, x: 0, z: 0, r: 1, depth: 2 as const, told: -1 };
    expect(claim(h)).toBe(0);
    const k = { ...h, told: CLAIM_AFTER };
    expect(claim(k)).toBeGreaterThan(100);
    expect(claim(k)).toBe(0);
  });
});

describe('working on the roads', () => {
  let s: GameStore;
  beforeEach(() => { s = new GameStore(); s.resetSave(); });
  it('pays by the hole, and the holes you fill are really gone', () => {
    const r = s.roads, before = r.holes.length;
    expect(s.startRoadShift({ x: 0, z: 0 })).toBe(true);
    const n = s.job!.legs.length, cash = s.state.cash;
    expect(shift(r, { x: 0, z: 0 }).length).toBe(n);
    for (let i = 0; i < n; i++) s.jobLegDone();
    expect(s.job).toBeNull();
    expect(r.holes.length).toBe(before - n);
    expect(s.state.cash).toBeGreaterThan(cash + 100);
  });
  it('keeps the roads between visits', () => {
    fill(s.roads, s.roads.holes[0].id);
    expect(s.roads.filled).toBe(1);
    expect(s.life.roads).toBe(s.roads);
  });
});
