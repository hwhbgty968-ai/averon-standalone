import { describe, expect, it } from 'vitest';
import { AIR_RUNS, CEILING, FAR, FAR_PEOPLE, FLATS, GATES, LAND_Z, PLANES, QUESTIONS, ROADS, STRIPS, fly, landHeight, levelled, paper, parked, runLegs, stripAt, type FlightKeys, type FlightState, type PlaneSpec } from '../src/systems/outlands';

const DT = 1 / 30;
const strip = STRIPS[0];
const under = (f: FlightState) => ({ floor: f.z > 176 ? null : f.z > LAND_Z ? 0 : landHeight(f.x, f.z), runway: !!stripAt(f.x, f.z) });
const go = (f: FlightState, p: PlaneSpec, k: Partial<FlightKeys>, sec: number, stop?: (e: ReturnType<typeof fly>) => boolean) => {
  for (let i = 0; i < sec / DT; i++) { const e = fly(f, { up: 0, bank: 0, power: 0, ...k }, p, DT, under(f)); if (e && stop?.(e)) return e; }
  return null;
};
const start = (p: PlaneSpec): FlightState => parked(strip.x0 + 20, strip.z, Math.PI / 2, p.stand);

describe('the country beyond the city', () => {
  it('has roads you can drive: gentle, joined up and level with the land', () => {
    for (const r of ROADS) {
      for (let i = 1; i < r.path.length; i++) {
        const a = r.path[i - 1], b = r.path[i], run = Math.hypot(b.x - a.x, b.z - a.z);
        expect(run, r.id).toBeLessThan(24);
        expect(Math.abs(b.y - a.y) / run, `${r.id} ${a.x},${a.z}`).toBeLessThan(0.16);
        if (b.z < LAND_Z - 5) expect(Math.abs(landHeight(b.x, b.z) - b.y), `${r.id} ${b.x},${b.z}`).toBeLessThan(0.3);
        expect(b.x > FAR.minX && b.x < FAR.maxX && b.z > FAR.minZ).toBe(true);
      }
      const s = r.path[0];
      if (r.id !== 'north') expect(ROADS.some((q) => q !== r && q.path.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < 8)), r.id).toBe(true);
    }
  });
  it('levels the towns and runways', () => {
    for (const f of FLATS) for (let i = 0; i <= 6; i++) for (let j = 0; j <= 4; j++) expect(Math.abs(landHeight(f.x0 + ((f.x1 - f.x0) * i) / 6, f.z0 + ((f.z1 - f.z0) * j) / 4)), f.id).toBeLessThan(0.7);
    for (const p of FAR_PEOPLE) expect(Math.abs(landHeight(p.x, p.z)), p.id).toBeLessThan(0.2);
    expect(landHeight(-1230, -3960)).toBeGreaterThan(80); // a mesa
    let peak = 0;
    for (let x = 300; x < 1600; x += 40) for (let z = -4200; z < -3000; z += 40) peak = Math.max(peak, landHeight(x, z));
    expect(peak).toBeGreaterThan(130);
  });
  it('meets the city without a step', () => { for (let x = -1400; x <= 1400; x += 50) expect(landHeight(x, LAND_Z)).toBeLessThan(0.1); });
});

describe('flying', () => {
  it('takes off, holds level hands-off, and stays below the ceiling, in every aeroplane', () => {
    for (const p of PLANES) {
      const f = start(p);
      expect(go(f, p, { power: 1, up: 1 }, 25, (e) => e?.type === 'lift')?.type, p.id).toBe('lift');
      expect(f.x, p.id).toBeLessThan(strip.x1 - 500); // plenty of runway left
      go(f, p, { power: 1, up: 1 }, 5);
      const y = f.y;
      expect(y, p.id).toBeGreaterThan(20);
      go(f, p, {}, 1.5);
      const y1 = f.y;
      go(f, p, {}, 5);
      expect(Math.abs(f.y - y1), p.id).toBeLessThan(9);
      expect(f.v).toBeLessThanOrEqual(p.top + 0.5);
      go(f, p, { up: 1, power: 1, bank: 1 }, 60);
      expect(f.y).toBeLessThanOrEqual(CEILING + 1);
    }
  });
  it('will not fly too slowly, and stalls if you pull up with no power', () => {
    const p = PLANES[0], f = start(p);
    go(f, p, { up: 1 }, 5);
    expect(f.ground).toBe(true);
    Object.assign(f, { ground: false, y: 200, v: 40, thr: 0 });
    let stalled = false;
    for (let i = 0; i < 400; i++) { fly(f, { up: 1, bank: 0, power: -1 }, p, DT, { floor: 0, runway: false }); stalled ||= f.stalled; }
    expect(stalled).toBe(true);
    expect(f.y).toBeLessThan(200);
  });
  it('lands softly from a gentle approach and crashes from a dive', () => {
    for (const p of PLANES) {
      const f = { ...start(p), ground: false, y: 34, v: p.stall * 1.35, thr: 0.28 };
      const e = (() => { for (let i = 0; i < 3000; i++) { const h = f.y - p.stand, sink = h > 8 ? -4 : -1.4; const r = fly(f, { up: f.vy < sink ? 1 : -1, bank: 0, power: f.v < p.stall * 1.3 ? 1 : -0.4 }, p, DT, { floor: 0, runway: true }); if (r) return r; } return null; })();
      expect(e?.type, p.id).toBe('land');
      expect(go({ ...start(p), ground: false, y: 150, v: p.top * 0.8, thr: 1 }, p, { up: -1, power: 1 }, 20, (q) => !!q)?.type).toBe('crash');
    }
  });
  it('floats, briefly, if you come down in the sea', () => {
    expect(go({ ...start(PLANES[0]), ground: false, x: 0, z: 400, y: 30, v: 40 }, PLANES[0], { up: -1 }, 10, (q) => !!q)?.type).toBe('ditch');
  });
  it('stops within the runway', () => {
    for (const p of PLANES) { const f = { ...start(p), v: p.stall * 1.3 }, x = f.x; go(f, p, { power: -1 }, 20); expect(f.v).toBe(0); expect(f.x - x).toBeLessThan(420); }
  });
  it('sets a fair test', () => {
    for (const q of QUESTIONS) expect(q.a[q.right]).toBeTruthy();
    expect(new Set(paper()).size).toBe(4);
    for (const g of GATES) expect(g.y - landHeight(g.x, g.z), `${g.x},${g.z}`).toBeGreaterThan(30);
    for (const r of AIR_RUNS) expect(runLegs(r)).toHaveLength(2);
  });

  it('leaves a clear way down to both ends of every runway', () => {
    for (const s of STRIPS) for (const side of [-1, 1]) for (let d = 0; d <= 500; d += 10) for (const w of [-30, 0, 30]) {
      const x = (side < 0 ? s.x0 : s.x1) + side * d;
      if (Math.abs(x) > 1600) continue;
      expect(landHeight(x, s.z + w), `${s.id} ${side} ${d}`).toBeLessThan(2.5 + d * 0.06);
    }
  });

  it('puts the road surface where you actually stand, all the way along', () => {
    for (const r of ROADS) r.path.forEach((p, i) => {
      if (!i) return;
      const l = levelled(p.x, p.z);
      expect(Math.abs(l.y - p.y), `${r.id} ${i}`).toBeLessThan(0.1);
      expect(Math.abs(p.y - r.path[i - 1].y), `${r.id} ${i} is a step`).toBeLessThan(2.2);
    });
  });
});
