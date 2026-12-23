// Everything beyond the city: the shape of the land, the roads, the towns, and what flies. No graphics in here.

import type { JobLegSpec } from './jobs';

/** North of this line the city stops and open country begins. */
export const LAND_Z = -1962;
export const FAR = { minX: -1640, maxX: 1640, minZ: -4240 };
/** The county line. City police have no business north of it. */
export const COUNTY_Z = -2900;

export interface RoadPt { x: number; z: number; y: number }
interface RoadSpec { id: string; name: string; w: number; pts: [number, number, number][] }

/** x, z and height of the road at each bend. */
const ROAD_SPECS: RoadSpec[] = [
  { id: 'north', name: 'Highway 9', w: 12, pts: [[-338, -1945, 0.03], [-338, -2060, 0.03], [-345, -2250, 0.03], [-372, -2440, 6], [-318, -2640, 13], [-340, -2820, 7], [-338, -2960, 0.03]] },
  { id: 'air', name: 'Airfield Road', w: 10, pts: [[-345, -2250, 0.03], [-240, -2236, 2], [-120, -2228, 1], [-10, -2224, 0.03], [420, -2224, 0.03], [760, -2224, 0.03]] },
  { id: 'grey', name: 'Greywater Lane', w: 9, pts: [[-345, -2250, 0.03], [-385, -2252, 0.03], [-430, -2252, 0.03], [-462, -2252, 0.03]] },
  { id: 'west', name: 'Mesa Road', w: 11, pts: [[-338, -2960, 0.03], [-420, -3080, 3], [-560, -3190, 9], [-600, -3330, 6], [-680, -3450, 1], [-770, -3480, 0.03], [-1000, -3480, 0.03], [-1330, -3480, 0.03]] },
  { id: 'east', name: 'Snowline Pass', w: 11, pts: [[-338, -2960, 0.03], [-200, -3060, 6], [-30, -3110, 16], [120, -3230, 27], [280, -3290, 22], [400, -3420, 10], [540, -3500, 0.6], [640, -3500, 0.03], [900, -3500, 0.03], [1190, -3500, 0.03]] },
];

/** Ground that has been levelled: towns, the airfield and the strips. */
export const FLATS = [
  { id: 'airfield', x0: -60, x1: 1260, z0: -2520, z1: -2196 },
  { id: 'greywater', x0: -640, x1: -424, z0: -2345, z1: -2168 },
  { id: 'halfway', x0: -420, x1: -250, z0: -3010, z1: -2925 },
  { id: 'mesa', x0: -1400, x1: -740, z0: -3700, z1: -3400 },
  { id: 'moor', x0: 560, x1: 1260, z0: -3720, z1: -3420 },
];

function smooth(pts: [number, number, number][]): RoadPt[] {
  const out: RoadPt[] = [];
  const at = (i: number): [number, number, number] => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], n = Math.max(2, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / 11));
    for (let k = 0; k < n; k++) {
      const t = k / n, f = (q: 0 | 1): number => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
      const e = t * t * (3 - 2 * t);
      out.push({ x: f(0), z: f(1), y: b[2] + (c[2] - b[2]) * e });
    }
  }
  const l = pts[pts.length - 1];
  out.push({ x: l[0], z: l[1], y: l[2] });
  // Flat all the way across a town, then up into the hills: never a ramp in the middle of a car park
  for (const p of out) for (const f of FLATS) {
    const t = Math.min(1, Math.hypot(Math.max(f.x0 - p.x, 0, p.x - f.x1), Math.max(f.z0 - p.z, 0, p.z - f.z1)) / 95);
    p.y = 0.03 + (p.y - 0.03) * t * t * (3 - 2 * t);
  }
  return out;
}

/** Greywater Prison: the middle of the compound, and where the gate lets you out. */
export const GREYWATER = { x: -545, z: -2252, w: 150, d: 130, gate: { x: -458, z: -2246 } };

export const ROADS = ROAD_SPECS.map((r) => ({ id: r.id, name: r.name, w: r.w, path: smooth(r.pts) }));

export type StripId = 'averon' | 'mesa' | 'moor';
export interface Strip { id: StripId; name: string; x0: number; x1: number; z: number; w: number; park: { x: number; z: number; yaw: number } }
export const STRIPS: Strip[] = [
  { id: 'averon', name: 'Averon Field', x0: 40, x1: 1160, z: -2440, w: 34, park: { x: 330, z: -2345, yaw: Math.PI } },
  { id: 'mesa', name: 'Red Mesa Strip', x0: -1370, x1: -760, z: -3640, w: 24, park: { x: -960, z: -3594, yaw: Math.PI } },
  { id: 'moor', name: 'Highmoor Altiport', x0: 590, x1: 1230, z: -3650, w: 24, park: { x: 900, z: -3604, yaw: Math.PI } },
];
export const stripAt = (x: number, z: number, pad = 0): Strip | null => STRIPS.find((s) => x > s.x0 - pad && x < s.x1 + pad && Math.abs(z - s.z) < s.w / 2 + pad) ?? null;
export const fieldNear = (x: number, z: number): Strip => [...STRIPS].sort((a, b) => Math.hypot(a.park.x - x, a.park.z - z) - Math.hypot(b.park.x - x, b.park.z - z))[0];

// ---------------------------------------------------------------- The shape of the land

const hash = (x: number, z: number): number => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
const s01 = (t: number): number => { const v = Math.max(0, Math.min(1, t)); return v * v * (3 - 2 * v); };
const noise = (x: number, z: number): number => {
  const i = Math.floor(x), j = Math.floor(z), u = s01(x - i), v = s01(z - j);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
};
export const fbm = (x: number, z: number): number => noise(x, z) * 0.53 + noise(x * 2.1 + 7, z * 2.1 + 3) * 0.27 + noise(x * 4.3 + 1, z * 4.3 + 9) * 0.13 + noise(x * 8.9, z * 8.9) * 0.07;

/** How much a place belongs to the desert, to the snow, or (what is left) to the green country. */
export function climate(x: number, z: number): { desert: number; snow: number } {
  const n = (fbm(x / 260, z / 260) - 0.5) * 300;
  const north = s01((-2960 - z + n) / 300);
  return { desert: north * s01((-320 - x + n) / 240), snow: north * s01((x + 40 + n) / 280) };
}

/** Table mountains in the desert: x, z, radius, height. */
const MESAS: [number, number, number, number][] = [[-1480, -3260, 150, 92], [-1140, -3220, 88, 66], [-860, -3290, 52, 48], [-1230, -3960, 190, 118], [-760, -3900, 110, 74], [-520, -3640, 70, 58], [-1560, -3760, 100, 84], [-430, -4040, 130, 90]];

const NEAR = new Map<number, [RoadPt, RoadPt][]>();
const key = (x: number, z: number): number => (Math.floor(x / 60) + 500) * 1000 + Math.floor(-z / 60);
for (const r of ROADS) for (let n = 1; n < r.path.length; n++) for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
  const p = r.path[n - 1], k = key(p.x + i * 60, p.z + j * 60), l = NEAR.get(k), s: [RoadPt, RoadPt] = [p, r.path[n]];
  if (l) l.push(s); else NEAR.set(k, [s]);
}

/** Nearest levelled ground: how far, and how high it is. Beyond about 180 m it reads as "far away". */
export function levelled(x: number, z: number): { d: number; y: number; road: number } {
  let road = 1e9, y = 0;
  for (const [a, b] of NEAR.get(key(x, z)) ?? []) {
    const ex = b.x - a.x, ez = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez)));
    const d = (a.x + ex * t - x) ** 2 + (a.z + ez * t - z) ** 2;
    if (d < road) { road = d; y = a.y + (b.y - a.y) * t; }
  }
  road = Math.sqrt(road);
  let d = road;
  for (const f of FLATS) {
    const q = Math.hypot(Math.max(f.x0 - x, 0, x - f.x1), Math.max(f.z0 - z, 0, z - f.z1));
    if (q < d) { d = q; y = 0; }
  }
  return { d, y, road };
}

/** Natural height of the land before the diggers came. */
function wild(x: number, z: number): number {
  const c = climate(x, z), green = Math.max(0, 1 - c.desert - c.snow);
  const meadow = 34 * fbm(x / 190, z / 190) - 8 + 120 * s01((fbm(x / 520 + 3, z / 520) - 0.52) / 0.3);
  let dune = 9 * fbm(x / 120, z / 70);
  for (const [mx, mz, r, h] of MESAS) {
    const d = Math.hypot(x - mx, z - mz) + (fbm(x / 34, z / 34) - 0.5) * 46;
    if (d < r + 60) dune = Math.max(dune, h * (0.72 * s01((r - d) / 15) + 0.28 * s01((r + 48 - d) / 60)) + 3 * fbm(x / 20, z / 20)); // cliff above, scree below
  }
  const ridge = 1 - Math.abs(fbm(x / 330 + 11, z / 330 + 5) * 2 - 1);
  const alp = 300 * ridge * ridge * (0.35 + 0.65 * fbm(x / 700, z / 700 + 4)) + 40 * fbm(x / 70, z / 70);
  const rim = 190 * Math.max(s01((Math.abs(x) - 1560) / 420), s01((-4120 - z) / 260)) * (0.4 + 0.9 * fbm(x / 160, z / 160)); // the edge of the map is a wall of hills
  return Math.max(0, meadow * green + dune * c.desert + alp * c.snow + rim);
}

/** Nothing may stand in the way of a landing: how high the land can rise near the ends of a runway. */
function glide(x: number, z: number): number {
  let lid = 1e4;
  for (const s of STRIPS) {
    const d = Math.max(0, s.x0 - x, x - s.x1), a = Math.max(0, Math.abs(z - s.z) - 55);
    lid = Math.min(lid, 1 + d * 0.055 + Math.max(0, d - 520) * 0.4 + a * 0.6 + (a * a) / 260);
  }
  return lid;
}

/** Finished height of the ground anywhere north of the city. */
export function landHeight(x: number, z: number): number {
  const l = levelled(x, z), snow = climate(x, z).snow;
  const away = s01((l.d - 10) / (110 + snow * 110)), edge = s01((LAND_Z - 22 - z) / 190);
  const w = wild(x, z), lid = Math.max(glide(x, z), l.y), k = 14, t = Math.max(0, k - Math.abs(w - lid)) / k; // soft where the two meet
  return l.y + (Math.max(0, Math.min(w, lid) - t * t * k * 0.25) - l.y) * away * edge;
}

// ---------------------------------------------------------------- People and places

export interface FarPerson { id: string; name: string; idx: number; x: number; z: number; yaw: number; jacket: string; pants: string; hat?: string }
export const FAR_PEOPLE: FarPerson[] = [
  { id: 'noor', name: 'Captain Noor Haddad', idx: 25, x: 372, z: -2322, yaw: Math.PI, jacket: '#26324a', pants: '#1d222c' },
  { id: 'piet', name: 'Piet', idx: 14, x: 420, z: -2287.6, yaw: 0, jacket: '#1f7a68', pants: '#20242c' },
  { id: 'odalys', name: 'Odalys Reyes', idx: 33, x: 268, z: -2318, yaw: Math.PI, jacket: '#b8562a', pants: '#39424f', hat: '#2b2f36' },
  { id: 'benny', name: 'Benny', idx: 9, x: -309, z: -2981, yaw: 0, jacket: '#9c2f2f', pants: '#2f3a4a', hat: '#e9e4d8' },
  { id: 'dot', name: 'Dot', idx: 29, x: -1012, z: -3493.4, yaw: 0, jacket: '#e7c9c4', pants: '#5a4a52' },
  { id: 'earl', name: 'Earl', idx: 20, x: -893, z: -3496.4, yaw: 0, jacket: '#7a6a4c', pants: '#3a3630', hat: '#5b4a36' },
  { id: 'cass', name: 'Cass', idx: 36, x: -1002, z: -3607, yaw: 2.4, jacket: '#17191e', pants: '#24262c', hat: '#17191e' },
  { id: 'ingrid', name: 'Ingrid', idx: 32, x: 884, z: -3515.6, yaw: 0, jacket: '#a8322c', pants: '#2c3440', hat: '#f1ede2' },
  { id: 'tove', name: 'Tove', idx: 21, x: 862, z: -3612, yaw: 0.6, jacket: '#e8702a', pants: '#2b3648', hat: '#e8702a' },
];

export const FAR_PLACES: { id: string; name: string; x: number; z: number }[] = [
  { id: 'far_airport', name: 'Averon Field airport', x: 420, z: -2232 },
  { id: 'far_halfway', name: 'Halfway fuel stop', x: -325, z: -2962 },
  { id: 'far_mesa', name: 'Red Mesa (desert town)', x: -1010, z: -3480 },
  { id: 'far_moor', name: 'Highmoor (mountain village)', x: 890, z: -3500 },
];

/** Fuel pumps outside the city. */
export const FAR_PUMPS = [{ x: -325, z: -2972 }, { x: -1118, z: -3470 }, { x: 742, z: -3490 }];

export interface TripSpec { id: string; name: string; from: string; x: number; z: number; fare: number; mins: number; by: 'coach' | 'plane' }
export const TRIPS: TripSpec[] = [
  { id: 'city', name: 'Averon city centre', from: 'any', x: 0, z: 20, fare: 15, mins: 40, by: 'coach' },
  { id: 'airport', name: 'Averon Field', from: 'any', x: 420, z: -2283, fare: 15, mins: 35, by: 'coach' },
  { id: 'mesa', name: 'Red Mesa', from: 'any', x: -1010, z: -3484.5, fare: 45, mins: 55, by: 'plane' },
  { id: 'moor', name: 'Highmoor', from: 'any', x: 890, z: -3505.5, fare: 55, mins: 55, by: 'plane' },
];

// ---------------------------------------------------------------- Aircraft

export type PlaneId = 'finch' | 'heron' | 'vanta';
export interface PlaneSpec {
  id: PlaneId; name: string; blurb: string; price: number; rent: number;
  /** Top speed, the speed it stops flying at, and push, in metres and seconds. */
  top: number; stall: number; acc: number; turn: number; climb: number;
  /** Height of its middle above the ground on its wheels, and wing tip to wing tip. */
  stand: number; span: number; length: number;
}
export const PLANES: PlaneSpec[] = [
  { id: 'finch', name: 'Finch 172', blurb: 'High wing, one propeller. Forgives almost everything.', price: 28_000, rent: 140, top: 58, stall: 21, acc: 6.5, turn: 1.25, climb: 0.38, stand: 1.25, span: 11, length: 8.3 },
  { id: 'heron', name: 'Heron Twin', blurb: 'Two turboprops and room for nine. The one that pays its way.', price: 165_000, rent: 620, top: 92, stall: 30, acc: 8.5, turn: 1.05, climb: 0.42, stand: 1.6, span: 15.5, length: 12.4 },
  { id: 'vanta', name: 'Vanta 7', blurb: 'A private jet. Leather, silence and somebody else\'s sunset.', price: 950_000, rent: 2_900, top: 138, stall: 40, acc: 12.5, turn: 0.95, climb: 0.5, stand: 1.75, span: 14.6, length: 15.6 },
];
export const planeSpec = (id: PlaneId): PlaneSpec => PLANES.find((p) => p.id === id)!;
export const CEILING = 430;

export interface FlightState { x: number; y: number; z: number; yaw: number; pitch: number; roll: number; v: number; vy: number; thr: number; ground: boolean; stalled: boolean; airSec: number }
export interface FlightKeys { up: number; bank: number; power: number }
/** `floor` is null over water. `runway` ground is smooth; anywhere else is rough. */
export interface Under { floor: number | null; runway: boolean }
export type FlightEvent = null | { type: 'lift' } | { type: 'land'; sink: number; runway: boolean } | { type: 'bounce'; sink: number } | { type: 'crash'; why: string } | { type: 'ditch' };

export const parked = (x: number, z: number, yaw: number, y: number): FlightState => ({ x, y, z, yaw, pitch: 0, roll: 0, v: 0, vy: 0, thr: 0, ground: true, stalled: false, airSec: 0 });

const to = (a: number, b: number, k: number): number => a + (b - a) * Math.min(1, k);

/** One step of flight. Forgiving on purpose: let go of everything and it flies level. */
export function fly(f: FlightState, k: FlightKeys, p: PlaneSpec, dt: number, u: Under, wind = 0): FlightEvent {
  f.thr = Math.max(0, Math.min(1, f.thr + k.power * dt * 0.55));
  const drag = p.acc / (p.top * p.top);
  f.v += (f.thr * p.acc - drag * f.v * f.v - Math.sin(f.pitch) * 7.5 - (f.ground ? 0.35 + (u.runway ? 0 : f.v * 0.09) : 0) - (k.power < 0 && f.thr <= 0 ? (f.ground ? 9 : 2.6) : 0)) * dt;
  f.v = Math.max(0, f.v);
  const fast = Math.min(1, f.v / p.stall);
  if (f.ground) {
    f.roll = to(f.roll, 0, dt * 6);
    f.yaw += k.bank * dt * Math.min(1, f.v / 5) * Math.max(0.12, 1.15 - f.v * 0.028);
    const lift = f.v > p.stall * 1.06 && k.up > 0;
    f.pitch = to(f.pitch, lift ? 0.24 : k.up > 0 && fast > 0.75 ? 0.09 : 0, dt * 3);
    f.x += Math.sin(f.yaw) * f.v * dt;
    f.z += Math.cos(f.yaw) * f.v * dt;
    if (u.floor === null) return { type: 'ditch' };
    const want = u.floor + p.stand;
    if (want - f.y > 0.9 + f.v * dt * 0.5) return { type: 'crash', why: 'You taxied into a bank.' };
    f.y = to(f.y, want, dt * 14);
    if (lift && f.pitch > 0.12) { f.ground = false; f.vy = 1.8; f.airSec = 0; return { type: 'lift' }; }
    if (want < f.y - 1.2) { f.ground = false; f.vy = 0; f.airSec = 0; }
    return null;
  }
  f.airSec += dt;
  f.stalled = f.v < p.stall;
  const bank = k.bank * 0.98;
  f.roll = to(f.roll, bank + Math.sin(f.airSec * 1.7) * wind * 0.09, dt * (k.bank ? 2.1 : 2.6));
  f.pitch = to(f.pitch, f.stalled ? -0.34 : k.up > 0 ? p.climb : k.up < 0 ? -0.46 : 0.0, dt * (k.up ? 1.25 : 1.7));
  f.yaw += Math.sin(f.roll) * p.turn * Math.min(1, 34 / Math.max(20, f.v) + 0.35) * dt;
  const sink = f.stalled ? (1 - fast) * 26 + 3 : 0;
  f.vy = to(f.vy, Math.sin(f.pitch) * f.v - sink - Math.abs(Math.sin(f.roll)) * 1.1 + Math.sin(f.airSec * 2.3) * wind * 1.4, dt * 2.6);
  if (f.y > CEILING - 40 && f.vy > 0) f.vy *= Math.max(0, (CEILING - f.y) / 40);
  const h = Math.cos(f.pitch) * f.v;
  f.x += Math.sin(f.yaw) * h * dt;
  f.z += Math.cos(f.yaw) * h * dt;
  f.y += f.vy * dt;
  if (u.floor === null) return f.y < 1.1 ? { type: 'ditch' } : null;
  const low = u.floor + p.stand;
  if (f.y > low) return null;
  const hit = -f.vy, steep = low - f.y > 2.2;
  f.y = low;
  if (hit > 9 || steep) return { type: 'crash', why: steep ? 'You flew into the ground.' : 'You came down far too hard.' };
  if (Math.abs(f.roll) > 0.6) return { type: 'crash', why: 'A wing tip hit the ground.' };
  if (!u.runway && f.v > p.stall * 1.5) return { type: 'crash', why: 'Rough ground at that speed tore the wheels off.' };
  if (hit > 4.6) { f.vy = hit * 0.32; return { type: 'bounce', sink: hit }; }
  f.ground = true;
  f.vy = 0;
  f.stalled = false;
  return { type: 'land', sink: hit, runway: u.runway };
}

// ---------------------------------------------------------------- Learning to fly

export const COURSE_PRICE = 1_800;
export const FAKE_PRICE = 4_000;
export type Licence = 'none' | 'course' | 'theory' | 'real' | 'fake';

export interface Question { q: string; a: string[]; right: number; why: string }
export const QUESTIONS: Question[] = [
  { q: 'Your nose is high, the speed is falling and the controls feel soft. What do you do?', a: ['Pull up harder', 'Lower the nose and add power', 'Lower the wheels'], right: 1, why: 'A stall is too little air over the wing. Nose down, power on, and it flies again.' },
  { q: 'What does the altimeter tell you?', a: ['How high you are', 'How fast you are going', 'How far you have flown'], right: 0, why: 'Height. The other two do not stop you hitting a hill.' },
  { q: 'You are landing and still going very fast over the runway. Best choice?', a: ['Force it down', 'Add power, climb and try again', 'Switch off the engine'], right: 1, why: 'A go-around costs two minutes. The other choices cost an aeroplane.' },
  { q: 'Which way do you land if you can choose?', a: ['With the wind behind you', 'It makes no difference', 'Into the wind'], right: 2, why: 'Into the wind you touch down slower and stop sooner.' },
  { q: 'You turn steeply and the aeroplane starts to lose height. Why?', a: ['The wing is pushing you sideways as well as up', 'The engine is cold', 'The rudder is upside down'], right: 0, why: 'Bank the wing and part of its lift goes into the turn, so there is less left to hold you up.' },
  { q: 'Somebody offers you good money to fly a sealed box. What is the right answer?', a: ['How much?', 'What is in it?', 'Nothing. You did not see a box.'], right: 1, why: 'The pilot answers for the load. Remember that when somebody at Red Mesa smiles at you.' },
];
export const PASS_MARK = 3;
/** Four questions, drawn at random. */
export function paper(rnd: () => number = Math.random): Question[] {
  const l = [...QUESTIONS];
  for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
  return l.slice(0, 4);
}

/** The test flight: gates to fly through, in order, then land. */
export const GATES: { x: number; y: number; z: number }[] = [
  { x: 1240, y: 70, z: -2440 }, { x: 1330, y: 105, z: -2620 }, { x: 1080, y: 125, z: -2760 }, { x: 640, y: 125, z: -2740 }, { x: 180, y: 110, z: -2740 }, { x: -170, y: 85, z: -2600 }, { x: -70, y: 48, z: -2440 },
];
export const GATE_R = 34;

// ---------------------------------------------------------------- Flying for money

export interface AirRun { id: string; name: string; who: string; blurb: string; pay: number; time: number; dirty?: boolean; from: StripId; to: StripId; back?: boolean }
export const AIR_RUNS: AirRun[] = [
  { id: 'air_post', name: 'The post', who: 'Piet', blurb: 'Three sacks of letters and a cactus. Averon Field to Red Mesa.', pay: 420, time: 300, from: 'averon', to: 'mesa' },
  { id: 'air_medic', name: 'Blood for Highmoor', who: 'Tove', blurb: 'The pass is slow and the clinic is out of O negative. Averon Field to Highmoor, quickly.', pay: 680, time: 170, from: 'averon', to: 'moor' },
  { id: 'air_guests', name: 'Two guests and a dog', who: 'Ingrid', blurb: 'Red Mesa to the snow, for people who own both sorts of shoes. The dog gets the window.', pay: 760, time: 260, from: 'mesa', to: 'moor' },
  { id: 'air_crate', name: 'A sealed crate', who: 'Cass', blurb: 'Red Mesa to Averon Field, under the radar the whole way. Stay below 90 metres near the city or somebody will write it down.', pay: 2_600, time: 260, dirty: true, from: 'mesa', to: 'averon' },
];
export const RADAR_Y = 90;
/** Near enough to the city for the tower to see you. */
export const onRadar = (z: number, y: number): boolean => z > -2820 && y > RADAR_Y;

export function runLegs(r: AirRun): JobLegSpec[] {
  const a = STRIPS.find((s) => s.id === r.from)!, b = STRIPS.find((s) => s.id === r.to)!;
  return [
    { label: `Load up at ${a.name}`, x: a.park.x - 22, z: a.park.z, hold: 2 },
    { label: `Fly to ${b.name} and stop on the apron`, x: b.park.x, z: b.park.z, hold: 0, r: 60 },
  ];
}

export interface FlySave {
  licence: Licence;
  planes: Partial<Record<PlaneId, boolean>>;
  /** Which aeroplane is waiting for you, and at which field. */
  active: PlaneId | null;
  hired: boolean;
  hireSec: number;
  at: StripId;
  health: number;
  mins: number;
  landings: number;
  best: number;
  runs: number;
  fails: number;
}
export const newFly = (): FlySave => ({ licence: 'none', planes: {}, active: null, hired: false, hireSec: 0, at: 'averon', health: 100, mins: 0, landings: 0, best: 99, runs: 0, fails: 0 });
export const PLANE_HIRE_SEC = 900;

/** What the tower calls that landing. */
export const grade = (sink: number, runway: boolean): string => !runway ? 'A field. Any landing you walk away from.' : sink < 1.2 ? 'Like butter.' : sink < 2.4 ? 'Very nice.' : sink < 3.6 ? 'Firm, but fair.' : 'Everybody felt that one.';
