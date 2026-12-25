import { describe, expect, it } from 'vitest';
import { LIMITS, USUAL, Zoom, carView, footView, nextView, setCar, setFoot, shoulder, viewFrom } from '../src/systems/view';

describe('the camera', () => {
  it('starts where it always was', () => {
    const v = viewFrom(null);
    expect(v).toEqual(USUAL);
    expect(footView(v)).toBe('Normal');
    expect(carView(v)).toBe('Normal');
  });

  it('makes safe whatever was saved', () => {
    const v = viewFrom({ foot: 900, car: NaN, height: 'tall', seat: 'roof', side: 7, wide: -99, eyes: 'yes' });
    expect(v.foot).toBe(LIMITS.foot[1]);
    expect(v.car).toBe(1);
    expect(v.height).toBe(0);
    expect(v.wide).toBe(LIMITS.wide[0]);
    expect([v.seat, v.side, v.eyes]).toEqual(['behind', 1, false]);
    expect(viewFrom(JSON.parse(JSON.stringify({ ...USUAL, foot: 5, side: -1, flip: true })))).toEqual({ ...USUAL, foot: 5, side: -1, flip: true });
  });

  it('every press changes something, and it comes back round', () => {
    for (const [at, n] of [['foot', 4], ['car', 5], ['craft', 3]] as const) {
      const v = viewFrom(null), seen = Array.from({ length: n }, () => nextView(v, at));
      expect(new Set(seen).size).toBe(n);
      expect(seen.slice(-2)).toEqual(['Close', 'Normal']);
    }
  });

  it('keeps walking and driving apart', () => {
    const v = viewFrom(null);
    setFoot(v, 'First person');
    expect(carView(v)).toBe('Normal');
    setCar(v, 'Bonnet');
    expect(footView(v)).toBe('First person');
  });

  it('never loses you in the distance, however long the scroll', () => {
    const v = viewFrom(null), z = new Zoom();
    for (let i = 0; i < 200; i++) z.by(v, 'foot', 0.3);
    expect(v.foot).toBe(LIMITS.foot[1]);
  });

  it('goes to your own eyes only when pushed past the closest, and comes back out', () => {
    const v = viewFrom({ foot: 2.4 }), z = new Zoom();
    z.by(v, 'foot', -0.2);
    expect([v.eyes, v.foot]).toEqual([false, LIMITS.foot[0]]);
    z.by(v, 'foot', -0.2);
    expect(v.eyes).toBe(false);
    z.by(v, 'foot', -0.2);
    expect(v.eyes).toBe(true);
    z.by(v, 'foot', -1);
    expect(v.eyes).toBe(true);
    z.by(v, 'foot', 0.2);
    expect([v.eyes, v.foot]).toEqual([false, LIMITS.foot[0]]);
  });

  it('has no seat to go to in a boat or a plane', () => {
    const v = viewFrom(null), z = new Zoom();
    for (let i = 0; i < 50; i++) z.by(v, 'craft', -0.3);
    expect([v.seat, v.car]).toEqual(['behind', LIMITS.car[0]]);
  });

  it('looks over a shoulder only when close', () => {
    const v = viewFrom(null);
    expect(shoulder(v, 7.4)).toBe(0);
    expect(shoulder(v, 3)).toBeCloseTo(0.55);
    expect(shoulder({ ...v, side: -1 }, 3)).toBeCloseTo(-0.55);
    expect(shoulder({ ...v, side: 0 }, 3)).toBeCloseTo(0);
  });
});
