import { describe, expect, it } from 'vitest';
import { askBack, dealerPrice, foundBy, staffSeed } from '../src/systems/found';
import { being } from '../src/systems/people';

const all = Array.from({ length: 400 }, (_, i) => being(i));
describe('being found', () => {
  it('leaves you with more money when an honest person gets there first', () => {
    const kinds = new Set(all.map((b) => foundBy(b, 1000).kind));
    expect(kinds.size).toBe(4);
    for (const b of all) {
      const f = foundBy(b, 1000);
      expect(f.back).toBeGreaterThanOrEqual(0);
      expect(f.back).toBeLessThanOrEqual(1000);
      if (f.kind === 'thief') expect(f.back).toBe(0);
      if (b.t.honest > 62) expect(f.back).toBe(800);
    }
  });
  it('never gives back more than was taken, and somebody always keeps it', () => {
    const r = all.filter((b) => b.t.honest < 34).map((b) => askBack(b, 1000, 0));
    expect(r.every((q) => q.back <= 1000)).toBe(true);
    expect(r.some((q) => q.back > 0) && r.some((q) => q.back === 0)).toBe(true);
  });
  it('keeps staff the same person, and dealers inside sensible prices', () => {
    expect(staffSeed('chef')).toBe(staffSeed('chef'));
    expect(staffSeed('chef')).not.toBe(staffSeed('host'));
    for (const b of all) for (const f of [-100, 0, 100]) { const p = dealerPrice(b, 3, f); expect(p).toBeGreaterThanOrEqual(0.8); expect(p).toBeLessThanOrEqual(1.25); }
    expect(dealerPrice(all[0], 1, 60)).toBeLessThan(dealerPrice(all[0], 1, -60));
  });
});
