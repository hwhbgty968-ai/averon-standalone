import { describe, expect, it } from 'vitest';
import { Trail, WantedLevel, type TrailCtx } from '../src/systems/crime';

const away: TrailCtx = { cop: Infinity, kmh: 40, driving: true, armed: false };
const chased = (): Trail => { const t = new Trail(); t.swap('car1', 'red sedan', false, false); t.describe(); return t; };

describe('swapping cars', () => {
  it('works only when nobody is watching', () => {
    expect(chased().swap('car2', 'blue SUV', true, true)).toBe('watched');
    const t = chased();
    expect(t.swap('car2', 'blue SUV', true, false)).toBe('clean');
    expect([t.clean, t.knownName]).toEqual([true, 'red sedan']);
    expect(t.swap('car1', 'red sedan', true, false)).toBe('hot');
    expect(t.clean).toBe(false);
  });
  it('is undone when the new car is reported', () => {
    const t = chased();
    t.swap('car2', 'blue SUV', true, false);
    t.tell('car2', 20);
    for (let i = 0; i < 19; i++) expect(t.tick(1, true, away)).toBeNull();
    expect(t.tick(1.1, true, away)).toBe('reported');
    expect(t.known).toBe('car2');
  });
  it('gives you away for being obvious, but not for driving past normally', () => {
    const run = (c: Partial<TrailCtx>): string | null => {
      const t = chased();
      t.swap('car2', 'blue SUV', true, false);
      for (let i = 0; i < 60; i++) { const r = t.tick(0.1, true, { ...away, ...c }); if (r) return r; }
      return null;
    };
    expect(run({ cop: 25 })).toBeNull();
    expect(run({ cop: 6 })).toBe('made');
    expect(run({ cop: 25, kmh: 130 })).toBe('made');
    expect(run({ kmh: 130 })).toBeNull();
    expect(run({ cop: 12, driving: false })).toBe('made');
    expect(run({ cop: 25, driving: false, armed: true })).toBe('made');
  });
  it('ends the search much sooner', () => {
    const time = (clean: boolean): number => {
      const w = new WantedLevel();
      w.add('robbery');
      let t = 0;
      while (w.stars > 0 && t < 300) { w.tick(0.1, { seen: false, fromLast: 20, hiding: 'none', clean }); t += 0.1; }
      return t;
    };
    expect(time(true)).toBeLessThan(time(false) * 0.45);
  });
});
