import { describe, expect, it } from 'vitest';
import { SEASONS, SEASON_DAYS, dateWord, feastOn, gripAt, lookAt, seasonOf, sunTime, tradeAt, yearOf } from '../src/systems/seasons';

describe('seasons', () => {
  it('go round, and the last day of each is a holiday', () => {
    expect([0, 3, 6, 9, 12].map((d) => seasonOf(d).id)).toEqual(['spring', 'summer', 'autumn', 'winter', 'spring']);
    expect(yearOf(11)).toBe(1); expect(yearOf(12)).toBe(2);
    expect(dateWord(4)).toBe('Summer, day 2');
    expect(feastOn(0)).toBeNull(); expect(feastOn(5)!.name).toBe('Midsummer Night');
  });
  it('every season gives something and takes something', () => {
    for (const s of SEASONS) { const t = Object.values(s.trade); expect(Math.max(...t)).toBeGreaterThan(1); expect(s.up).toBeTruthy(); expect(s.down).toBeTruthy(); expect(s.clear + s.storm).toBeLessThan(1); }
    expect(tradeAt(9, 'Retail')).toBeGreaterThan(1.1);
    expect(tradeAt(6, 'Nightlife')).toBeLessThan(1);
    expect(tradeAt(3, 'Your own idea')).toBe(1);
  });
  it('looks change gradually, with no jumps, all the way round the year', () => {
    let p = lookAt(0, 0);
    for (let h = 1; h <= SEASONS.length * SEASON_DAYS * 24; h++) {
      const l = lookAt(Math.floor(h / 24), h % 24);
      for (const k of ['leaf', 'cold', 'dry', 'bloom'] as const) { expect(l[k]).toBeGreaterThanOrEqual(0); expect(l[k]).toBeLessThanOrEqual(1); expect(Math.abs(l[k] - p[k])).toBeLessThan(0.16); }
      p = l;
    }
    expect(lookAt(10, 12).cold).toBeGreaterThan(0.9); expect(lookAt(4, 12).cold).toBe(0); expect(lookAt(7, 12).leaf).toBeGreaterThan(0.9);
  });
  it('winter evenings are darker, summer ones are lighter, and time never runs backwards', () => {
    const w = lookAt(10, 12), s = lookAt(5, 12);
    expect(sunTime(18, w)).toBeGreaterThan(18); expect(sunTime(18, s)).toBeLessThan(18);
    for (const l of [w, s]) { expect(sunTime(12, l)).toBe(12); for (let h = 0.5; h < 24; h += 0.5) expect(sunTime(h, l)).toBeGreaterThan(sunTime(h - 0.5, l)); }
    expect(gripAt(w, 1, 0)).toBeLessThan(gripAt(s, 0, 1)); expect(gripAt(s, 0, 0)).toBe(1); expect(gripAt(w, 1, 1)).toBeGreaterThanOrEqual(0.6);
  });
});
