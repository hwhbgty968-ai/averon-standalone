import { describe, expect, it } from 'vitest';
import { Smooth, rungsFor } from '../src/world/smooth';

/** Plays a pretend computer: cost() is how many ms a frame needs; the screen shows a new one every `beat` ms. */
const play = (s: Smooth, cost: (step: number) => number, seconds: number, beat = 16.67): { changes: number; ms: number } => {
  let changes = 0, ms = beat;
  for (let t = 0; t < seconds; t += ms / 1000) {
    ms = Math.max(1, Math.ceil(cost(s.step) / beat - 0.02)) * beat;
    if (s.feed(ms / 1000)) changes++;
  }
  return { changes, ms };
};

describe('smooth', () => {
  it('stays sharp when the computer keeps up', () => {
    const s = new Smooth(8, 0);
    expect(play(s, () => 8, 60).changes).toBe(0);
    expect(s.step).toBe(0);
  });

  it('gets a struggling computer to 60 within a few seconds', () => {
    const s = new Smooth(8, 0);
    const r = play(s, (k) => 60 * 0.75 ** k, 8);
    expect(r.ms).toBeLessThan(17);
  });

  it('climbs back when there is room, without hunting up and down', () => {
    const s = new Smooth(8, 6);
    const cost = (k: number): number => 26 * 0.8 ** k; // step 2 is the first smooth one... just
    play(s, cost, 120);
    expect(cost(s.step)).toBeLessThan(17.1);
    expect(play(s, cost, 240).changes).toBeLessThanOrEqual(6);
  });

  it('does not throw sharpness away when the browser is held at 30', () => {
    const s = new Smooth(8, 1);
    play(s, () => 9, 40, 33.33);
    expect(s.step).toBeLessThanOrEqual(1);
  });

  it('keeps the sharp picture when a softer one would not help', () => {
    const s = new Smooth(8, 3);
    let sharp = 0, all = 0;
    for (let t = 0, i = 0; t < 120; i++) { const sec = [0.05, 0.09, 0.034, 0.12][i % 4]; t += sec; s.feed(sec); all += sec; if (s.step <= 3) sharp += sec; }
    expect(sharp / all).toBeGreaterThan(0.75);
  });

  it('ignores one long hiccup and a hidden tab', () => {
    const s = new Smooth(8, 2);
    for (let i = 0; i < 200; i++) s.feed(i === 90 ? 0.2 : i === 120 ? 3 : 0.0167);
    expect(s.step).toBe(2);
  });

  it('never draws sharper than the screen', () => {
    expect(rungsFor('High', 1)[0]).toBe(1);
    expect(rungsFor('High', 2)[0]).toBe(2);
    expect(rungsFor('High', 3)[0]).toBe(2);
    expect(rungsFor('Med', 1.25)[0]).toBe(1.25);
    expect(rungsFor('Low', 2)[0]).toBe(1);
  });
});
