import { describe, expect, it } from 'vitest';
import { CARS, drive, fitness, gearAt, knockOn, lockAt, THIRST, tyre, type CarInput, type CarSpec, type CarState } from '../src/systems/carPhysics';
import { carHurt, carryOn, landing, scale } from '../src/systems/moves';

const input = (o: Partial<CarInput> = {}, c: CarSpec = CARS.sedan): CarInput => ({ gas: 0, steer: 0, hand: false, grip: 1, power: 1, top: c.top, ...o });
/** Drives for `sec` and says where it went. */
function run(c: CarSpec, s: CarState, sec: number, f: (t: number) => Partial<CarInput>, dt = 1 / 60): { x: number; z: number; yaw: number; far: number; slip: number } {
  let x = 0, z = 0, yaw = 0, far = 0, slip = 0, gear = 1;
  for (let t = 0; t < sec; t += dt) {
    const i = input(f(t), c); gear = gearAt(s.along, i.top, gear); drive(c, s, i, dt, gear); yaw += s.spin * dt;
    const vx = Math.sin(yaw) * s.along + Math.cos(yaw) * s.side, vz = Math.cos(yaw) * s.along - Math.sin(yaw) * s.side;
    x += vx * dt; z += vz * dt; far += Math.hypot(vx, vz) * dt; slip = Math.max(slip, Math.abs(Math.atan2(s.side, Math.max(3, Math.abs(s.along)))));
    if (![x, z, yaw, s.along, s.side, s.spin].every(Number.isFinite)) throw new Error('blew up');
  }
  return { x, z, yaw, far, slip };
}
const still = (along = 0): CarState => ({ along, side: 0, spin: 0 });

describe('cars', () => {
  it('pulls away, tops out, and stops in a believable distance', () => {
    for (const [name, c] of Object.entries(CARS)) {
      const s = still(); run(c, s, 3, () => ({ gas: 1 }));
      const three = s.along; run(c, s, 40, () => ({ gas: 1 }));
      expect(three, name).toBeGreaterThan(c.top * 0.45); expect(s.along, name).toBeGreaterThan(c.top * 0.86); expect(s.along, name).toBeLessThan(c.top * 1.02);
      const v = s.along, b = run(c, s, 6, () => ({ gas: s.along > 0.2 ? -1 : 0 }));
      expect(Math.abs(s.along), name).toBeLessThan(0.5); expect(b.far, name).toBeGreaterThan((v * v) / (2 * 26)); expect(b.far, name).toBeLessThan((v * v) / (2 * 7.5));
    }
  });
  it('never leaves you crawling behind the traffic, whatever state the car is in', () => {
    const fine = { fuel: 100, hp: 100, flat: false, wet: false, rough: false, tune: 1, boost: 1 };
    const after = (c: CarSpec, q: Partial<typeof fine>, sec: number): number => { const f = fitness(c, { ...fine, ...q }), s = still(); run(c, s, sec, () => ({ gas: 1, top: f.top, power: f.power, drag: f.drag })); return s.along; };
    for (const k of ['sport', 'sedan', 'suv'] as const) { // most traffic does 12 to 18
      expect(after(CARS[k], {}, 4), k).toBeGreaterThan(25);
      for (const q of [{ fuel: 0 }, { flat: true }, { hp: 0 }, { wet: true }, { fuel: 0, flat: true, hp: 0, wet: true }]) expect(after(CARS[k], q, 8), `${k} ${JSON.stringify(q)}`).toBeGreaterThan(17.5);
      expect(after(CARS[k], { fuel: 0 }, 12), k).toBeLessThan(after(CARS[k], {}, 12) * 0.85); // still worth filling up
      expect(fitness(CARS[k], { ...fine, fuel: 0, boost: 1.45 }).top).toBe(fitness(CARS[k], { ...fine, fuel: 0 }).top);
      expect(fitness(CARS[k], { ...fine, boost: 1.45 }).top).toBeGreaterThan(CARS[k].top * 1.4);
    }
    expect(100 / THIRST / 30 / 60).toBeGreaterThan(25); // minutes on a tank at a good pace
  });
  it('goes the way the wheel is turned, wider the faster it goes, and does not spin by itself', () => {
    const wide = (v: number): number => { const s = still(v), r = run(CARS.sedan, s, 1.2, () => ({ gas: 0.35, steer: 1 })); expect(r.yaw).toBeGreaterThan(0); expect(r.x).toBeGreaterThan(0); return r.far / r.yaw; };
    const [a, b, d] = [wide(6), wide(14), wide(26)];
    expect(a).toBeLessThan(b); expect(b).toBeLessThan(d); expect(a).toBeLessThan(9); expect(d).toBeGreaterThan(20);
    for (const c of Object.values(CARS)) { const s = still(c.top * 0.8), r = run(c, s, 4, (t) => ({ gas: 1, steer: t < 1 ? 1 : t < 2 ? -1 : 0 })); expect(r.slip).toBeLessThan(0.6); expect(Math.abs(s.spin)).toBeLessThan(0.25); }
  });
  it('turns the same whichever way, and at any frame rate', () => {
    const l = run(CARS.sport, still(18), 1, () => ({ gas: 1, steer: 1 })), r = run(CARS.sport, still(18), 1, () => ({ gas: 1, steer: -1 }));
    expect(l.yaw).toBeCloseTo(-r.yaw, 6); expect(l.x).toBeCloseTo(-r.x, 6);
    const slow = run(CARS.sport, still(18), 1, () => ({ gas: 1, steer: 1 }), 1 / 30);
    expect(Math.abs(slow.yaw - l.yaw)).toBeLessThan(0.12);
  });
  it('lets the back go with the handbrake, and gathers it up again', () => {
    const s = still(17), slide = run(CARS.sedan, s, 0.9, () => ({ steer: 1, hand: true })), grip = run(CARS.sedan, still(17), 0.9, () => ({ steer: 1 }));
    expect(slide.slip).toBeGreaterThan(0.25); expect(slide.slip).toBeGreaterThan(grip.slip * 1.8); expect(slide.yaw).toBeGreaterThan(grip.yaw);
    run(CARS.sedan, s, 2.5, () => ({ gas: 0.6 }));
    expect(Math.abs(s.side)).toBeLessThan(0.8); expect(Math.abs(s.spin)).toBeLessThan(0.2);
  });
  it('has less of everything in the wet', () => {
    const dry = run(CARS.sedan, still(20), 1.5, () => ({ steer: 1 })), wet = run(CARS.sedan, still(20), 1.5, () => ({ steer: 1, grip: 0.6 }));
    expect(wet.yaw).toBeLessThan(dry.yaw * 0.85); expect(lockAt(CARS.sedan, 25, 1)).toBeLessThan(lockAt(CARS.sedan, 5, 1));
    expect(tyre(1, 0.78)).toBeCloseTo(1, 5); expect(tyre(5, 0.78)).toBeLessThan(0.85);
  });
  it('reverses, and stands still when left alone', () => {
    const s = still(); run(CARS.sedan, s, 2, () => ({ gas: -1 })); expect(s.along).toBeLessThan(-5); expect(s.along).toBeGreaterThan(-14.5);
    const p = still(); const r = run(CARS.sedan, p, 3, () => ({ steer: 1 })); expect(r.far).toBe(0); expect(p.along).toBe(0);
  });
  it('slides along a wall it brushes and stops against one it hits square', () => {
    const graze: CarState = { along: 20, side: 0, spin: 0 }, a = Math.PI / 12, n = [-Math.cos(a), Math.sin(a)]; // wall 15 degrees off the nose
    const g = knockOn(graze, 0, 1500, n[0], n[1] * -1, 0, 0, Infinity, 1.5);
    expect(g.into).toBeCloseTo(20 * Math.sin(a), 1); expect(graze.along).toBeGreaterThan(16);
    const square = still(20), q = knockOn(square, 0, 1500, 0, -1, 0, 0, Infinity, 0);
    expect(q.into).toBeCloseTo(20, 5); expect(square.along).toBeLessThan(0); expect(square.along).toBeGreaterThan(-5);
    const other = still(20), o = knockOn(other, 0, 1500, 0, -1, 0, 0, 1500, 0); // into something the same weight: shared
    expect(o.push).toBeGreaterThan(9); expect(other.along).toBeGreaterThan(6); expect(1500 * other.along + 1500 * o.push).toBeCloseTo(1500 * 20, 0);
    const bus = still(20); knockOn(bus, 0, 11000, 0, -1, 0, 0, 1500, 0); expect(bus.along).toBeGreaterThan(16);
  });
});

describe('on foot', () => {
  it('takes a moment to get going, and another to stop, without feeling stuck', () => {
    const v = { x: 0, z: 0 }; let t = 0; while (v.z < 5.7 && t < 2) { carryOn(v, 0, 5.8, 1 / 60); t += 1 / 60; } expect(t).toBeGreaterThan(0.08); expect(t).toBeLessThan(0.25);
    while (v.z < 9.5 && t < 3) { carryOn(v, 0, 9.6, 1 / 60); t += 1 / 60; } expect(t).toBeLessThan(0.8);
    let far = 0; while (v.z > 0.05) { carryOn(v, 0, 0, 1 / 60); far += v.z / 60; } expect(far).toBeGreaterThan(0.6); expect(far).toBeLessThan(2.2);
    const turn = { x: 0, z: 9.6 }, q = carryOn(turn, 9.6, 0, 1 / 60); expect(Math.abs(q.across)).toBeGreaterThan(5);
  });
  it('bends, rolls or falls, depending on the drop and the run-up', () => {
    expect(landing(3, 0)).toBe('nothing'); expect(landing(8, 0)).toBe('crouch'); expect(landing(11, 6)).toBe('roll'); expect(landing(11, 0)).toBe('crouch'); expect(landing(14.5, 8)).toBe('roll'); expect(landing(14.5, 0)).toBe('fall'); expect(landing(18, 9)).toBe('fall');
  });
  it('goes over low things, on to higher ones, and nowhere near a wall', () => {
    expect(scale(1, 0.3, true, true)).toBe('vault'); expect(scale(1, 3, true, true)).toBe('climb'); expect(scale(2, 0.3, true, true)).toBe('climb'); expect(scale(2, 0.3, false, true)).toBeNull(); expect(scale(3, 1, true, true)).toBeNull(); expect(scale(0.3, 1, true, true)).toBeNull();
  });
  it('makes cars something to look out for', () => { expect(carHurt(1)).toBe(0); expect(carHurt(5)).toBeLessThan(15); expect(carHurt(14)).toBeGreaterThan(40); expect(carHurt(40)).toBeLessThanOrEqual(95); });
});
