import { describe, expect, it } from 'vitest';
import { crankSecs } from '../src/systems/audio';
describe('starting a car', () => {
  it('a wreck takes longer to catch than a good car', () => { expect(crankSecs(10, false, false, 0.5).secs).toBeGreaterThanOrEqual(crankSecs(100, false, false, 0.5).secs); });
  it('somebody else\'s car has to be hot-wired, and hurrying helps', () => {
    expect(crankSecs(100, true, false, 0.5).secs).toBeGreaterThan(crankSecs(100, false, false, 0.5).secs);
    expect(crankSecs(100, true, true, 0.5).secs).toBeLessThan(crankSecs(100, true, false, 0.5).secs);
  });
  it('never leaves you waiting for long', () => { for (const hp of [1, 30, 100]) for (const hot of [true, false]) for (const r of [0, 0.5, 0.99]) expect(crankSecs(hp, hot, false, r).secs).toBeLessThan(5); });
});
