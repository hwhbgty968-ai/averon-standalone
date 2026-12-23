import { CORE, LINES, WORLD_BOUNDS } from './cityPlan';

// The state of the roads: potholes that open up, the council crews that mend them, and what a hole does to a car.

export interface Hole { id: number; x: number; z: number; r: number; /** 1 a dip, 2 a proper hole, 3 a wheel-breaker. */ depth: 1 | 2 | 3; /** Seconds since you told the council, or -1. */ told: number; paid?: boolean }
export interface Patch { x: number; z: number; r: number }
/** One closed lane. `dir` is which way its traffic runs, `other` where that traffic goes instead. */
export interface Site { hole: number; x: number; z: number; r: number; vertical: boolean; line: number; lane: number; other: number; dir: 1 | -1; t: number }
export interface RoadSave { holes: Hole[]; patches: Patch[]; sites: (Site | null)[]; wait: number[]; open: number; next: number; filled: number; reported: number; n: number }

export const MAX_HOLES = 34;
export const PER_FILL = 65;
export const CLAIM_AFTER = 90;
export const TYRE_FEE = 60;
export const WASH_FEE = 15;
/** By how much the president spends on transport: crews out, seconds between their jobs, seconds between new holes. */
export const CREWS = [1, 1, 2, 2, 3];
const GAP = [260, 180, 110, 75, 45];
const OPENS = [52, 60, 70, 80, 95];

export type Stage = 'setup' | 'dig' | 'fill' | 'roll' | 'pack';
const STAGES: [Stage, number][] = [['setup', 10], ['dig', 38], ['fill', 30], ['roll', 38], ['pack', 9]];
export const WORK_SEC = STAGES.reduce((a, [, s]) => a + s, 0);
/** What the crew are doing, and how far through it they are. */
export function stageAt(t: number): { stage: Stage; k: number } {
  for (const [stage, s] of STAGES) { if (t < s) return { stage, k: Math.max(0, t / s) }; t -= s; }
  return { stage: 'pack', k: 1 };
}

const XS = LINES.xs.filter((x) => x >= WORLD_BOUNDS.minX && x <= WORLD_BOUNDS.maxX);
const ZS = LINES.zs.filter((z) => z >= WORLD_BOUNDS.minZ && z < CORE.z0);
const inCoreX = (x: number): boolean => x > CORE.x0 && x < CORE.x1;

/** The lane a spot is in. Two lanes each way, driving on the right; the old avenue by the plaza is wider. */
export function laneAt(vertical: boolean, line: number, across: number): { lane: number; other: number; dir: 1 | -1 } {
  const s = across - line >= 0 ? 1 : -1, off = Math.abs(across - line);
  if (!vertical && line === 0) return { lane: s * 6.2, other: s * 2.8, dir: s };
  const inner = off < 3.5;
  return { lane: line + s * (inner ? 1.8 : 5.2), other: line + s * (inner ? 5.2 : 1.8), dir: (vertical ? -s : s) as 1 | -1 };
}

/** The street under a point, or null off the road or in a crossing. */
export function streetAt(x: number, z: number): { vertical: boolean; line: number } | null {
  if (Math.abs(z) < 13 && inCoreX(x)) return [-240, -44, 240].some((q) => Math.abs(q - x) < 26) ? null : { vertical: false, line: 0 };
  const vx = XS.find((q) => Math.abs(q - x) < 10), vz = ZS.find((q) => Math.abs(q - z) < 10);
  if ((vx === undefined) === (vz === undefined)) return null;
  if (vx !== undefined) return z > (inCoreX(vx) ? CORE.z0 - 20 : 40) || LINES.zs.some((q) => Math.abs(q - z) < 17) ? null : { vertical: true, line: vx };
  return LINES.xs.some((q) => Math.abs(q - x) < 17) ? null : { vertical: false, line: vz! };
}

const dist = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);

/** A likely place for the road to give way: more of them where there is more traffic. */
function place(rnd: () => number): { x: number; z: number } | null {
  if (rnd() < 0.24) return { x: (rnd() - 0.5) * 820, z: (rnd() < 0.5 ? -1 : 1) * (6.2 + (rnd() - 0.5) * 1.6) };
  const vertical = rnd() < 0.5, near = rnd() < 0.65, pick = (list: number[], c: number): number => { const l = near ? list.filter((v) => Math.abs(v - c) < 520) : list; return l[Math.floor(rnd() * l.length)]; };
  const side = (rnd() < 0.5 ? -1 : 1) * ((rnd() < 0.6 ? 5.2 : 1.8) + (rnd() - 0.5) * 1.2), along = (rnd() - 0.5) * (near ? 1100 : 2700);
  return vertical ? { x: pick(XS, 0) + side, z: -330 + along * 0.6 } : { x: along, z: pick(ZS, -400) + side };
}

export function openHole(s: RoadSave, rnd: () => number): Hole | null {
  if (s.holes.length >= MAX_HOLES) return null;
  for (let i = 0; i < 30; i++) {
    const p = place(rnd);
    if (!p || !streetAt(p.x, p.z) || s.holes.some((h) => dist(h, p) < 34) || s.sites.some((q) => q && dist(q, p) < 60)) continue;
    const q = rnd(), h: Hole = { id: s.n++, x: +p.x.toFixed(2), z: +p.z.toFixed(2), r: +(0.5 + rnd() * 0.45).toFixed(2), depth: q < 0.45 ? 1 : q < 0.82 ? 2 : 3, told: -1 };
    s.holes.push(h);
    return h;
  }
  return null;
}

export function newRoads(rnd: () => number = Math.random): RoadSave {
  const s: RoadSave = { holes: [], patches: [], sites: [null, null, null], wait: [4, 60, 120], open: 40, next: 0, filled: 0, reported: 0, n: 1 };
  s.holes.push({ id: s.n++, x: 92, z: -6.4, r: 0.85, depth: 3, told: 0 }, { id: s.n++, x: -112, z: 6.1, r: 0.6, depth: 2, told: -1 }); // two by the plaza, one already booked in
  while (s.holes.length < 18 && openHole(s, rnd));
  return s;
}

/** 100 is a billiard table. */
export const condition = (s: RoadSave): number => Math.max(0, Math.round(100 - s.holes.reduce((a, h) => a + 0.9 + h.depth * 0.7, 0)));

export function fill(s: RoadSave, id: number): boolean {
  const i = s.holes.findIndex((h) => h.id === id);
  if (i < 0) return false;
  const [h] = s.holes.splice(i, 1);
  s.patches.push({ x: h.x, z: h.z, r: h.r });
  if (s.patches.length > 30) s.patches.shift();
  s.filled++;
  return true;
}

const busy = (s: RoadSave, id: number): boolean => s.sites.some((q) => q?.hole === id);

/** One second of weather, wear and council work. `keep` is a hole somebody else (you) is already filling. */
export function tickRoads(s: RoadSave, o: { spend: number; rain: number; at: { x: number; z: number }; keep?: number[] }, rnd: () => number = Math.random): { opened: Hole | null; done: Site[] } {
  let opened: Hole | null = null;
  const done: Site[] = [];
  for (const h of s.holes) if (h.told >= 0) h.told++;
  s.open -= 1 + o.rain; // water gets in and breaks it up
  if (s.open <= 0) { s.open = OPENS[o.spend] * (0.7 + rnd() * 0.6); opened = openHole(s, rnd); }
  s.sites.forEach((q, i) => {
    if (q) {
      if (++q.t < WORK_SEC) return;
      fill(s, q.hole);
      const far = s.holes.filter((h) => !busy(s, h.id) && !o.keep?.includes(h.id) && dist(h, o.at) > 260).sort((a, b) => b.depth - a.depth)[0];
      if (far) fill(s, far.id); // the van crews elsewhere
      done.push(q);
      s.sites[i] = null;
      s.wait[i] = GAP[o.spend] * (0.8 + rnd() * 0.4);
      return;
    }
    if (i >= CREWS[o.spend] || --s.wait[i] > 0) return;
    // Told about first, oldest first; then the worst
    const h = s.holes.filter((k) => !busy(s, k.id) && !o.keep?.includes(k.id) && dist(k, o.at) > 45 && s.sites.every((p) => !p || dist(p, k) > 170)).sort((a, b) => b.told - a.told || b.depth - a.depth)[0];
    const st = h && streetAt(h.x, h.z);
    if (!h || !st) { s.wait[i] = 8; return; }
    s.sites[i] = { hole: h.id, x: h.x, z: h.z, r: h.r, ...st, ...laneAt(st.vertical, st.line, st.vertical ? h.x : h.z), t: 0 };
  });
  return { opened, done };
}

export type Told = 'ok' | 'already' | 'gone';
export function report(s: RoadSave, id: number): Told {
  const h = s.holes.find((q) => q.id === id);
  if (!h) return 'gone';
  if (h.told >= 0) return 'already';
  h.told = 0;
  s.reported++;
  return 'ok';
}

// ---------- Traffic ----------
/** Where traffic starts to move over, is fully over, comes back and is clear, in metres along the lane from the hole. */
export const ZONE = { out: -58, over: -36, back: 13, clear: 32 };
const smooth = (k: number): number => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); };
/** How far a car at `along` (metres past the hole, the way it is driving) has moved into the open lane: 0 to 1. */
export const swerve = (along: number): number => along < ZONE.over ? smooth((along - ZONE.out) / (ZONE.over - ZONE.out)) : along < ZONE.back ? 1 : 1 - smooth((along - ZONE.back) / (ZONE.clear - ZONE.back));
/** Is this lane squeezed by this site: 'shut', 'open' (the one everybody is moving into), or neither? */
export const squeezed = (q: Site, vertical: boolean, fixed: number): 'shut' | 'open' | null => (q.vertical !== vertical ? null : Math.abs(q.lane - fixed) < 0.3 ? 'shut' : Math.abs(q.other - fixed) < 0.3 ? 'open' : null);

// ---------- Wheels ----------
/** The hole a wheel at x, z has just gone into. */
export function under(s: RoadSave, x: number, z: number): Hole | null {
  for (const h of s.holes) if (Math.abs(h.x - x) < 1 && Math.abs(h.z - z) < 1 && Math.hypot(h.x - x, h.z - z) < h.r * 0.92) return h;
  return null;
}
/** What a hole does to a car at `speed` (m/s). Slow down and nothing happens. */
export function strike(depth: number, speed: number, rnd: () => number = Math.random): { jolt: number; kmh: number; burst: boolean } {
  const v = Math.max(0, speed), hard = depth * Math.max(0, v - 5);
  return { jolt: Math.min(1, 0.12 * depth + hard * 0.012), kmh: hard < 26 ? 0 : Math.min(30, hard * 0.36), burst: rnd() < Math.max(0, v - 13) * 0.011 * (depth - 1) };
}
/** The council pays for damage from a hole it already knew about. */
export function claim(h: Hole): number {
  if (h.paid || h.told < CLAIM_AFTER) return 0;
  h.paid = true;
  return 90 + h.depth * 40;
}

/** A shift with the road crew: the four nearest holes nobody is working on, in walking order. */
export function shift(s: RoadSave, at: { x: number; z: number }, count = 4): Hole[] {
  const left = s.holes.filter((h) => !busy(s, h.id)), out: Hole[] = [];
  let p = at;
  while (out.length < count && left.length) {
    left.sort((a, b) => dist(a, p) - dist(b, p));
    const h = left.shift()!;
    out.push(h); p = h;
  }
  return out;
}
export const shiftSec = (holes: Hole[], at: { x: number; z: number }): number => Math.round(100 + holes.reduce((a, h, i) => a + dist(h, i ? holes[i - 1] : at), 0) / 4.5);
