import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FleetPlates } from './plates';

export type CarKind = 'sedan' | 'suv' | 'sport';
export type Livery = 'plain' | 'police' | 'taxi';
/**
 * Cars are drawn a little over life size. At their true size they look like toys beside people, because the camera stands
 * close behind you and makes whatever is nearest look big.
 */
export const CAR_SCALE = 1.14;
/** Everything there is to know about a vehicle's looks, so the one you take is the one you drive away in. */
export type RideKind = CarKind | 'van' | 'bus';
export interface CarLook { kind: RideKind; color: string; livery: Livery }

/** What each part is made of. Only paint takes the car's colour. */
const PAINT = 0, RUBBER = 1, GLASS = 2, METAL = 3, TRIM = 4;

type Curve = [number, number][]; // z, value, back to front
interface Spec {
  top: Curve; half: Curve; sill: number; wheel: number; arch: number; axles: [number, number]; track: number; flare: number;
  /** Greenhouse: glass foot back/front, roof back/front, roof height, half width at the foot and at the roof. */
  cab: { b0: number; f0: number; b1: number; f1: number; roof: number; w0: number; w1: number; pillar: number };
  lamp: { front: number; back: number };
}

const SPEC: Record<CarKind, Spec> = {
  sedan: {
    top: [[-2.38, 0.74], [-2.3, 0.92], [-2.0, 0.985], [-1.5, 1.0], [0.4, 0.965], [1.05, 0.94], [1.6, 0.87], [2.05, 0.76], [2.3, 0.63], [2.38, 0.54]],
    half: [[-2.38, 0.7], [-2.24, 0.83], [-1.9, 0.91], [-1.2, 0.93], [0.6, 0.93], [1.5, 0.92], [1.95, 0.87], [2.25, 0.74], [2.38, 0.56]],
    sill: 0.21, wheel: 0.345, arch: 0.4, axles: [-1.42, 1.42], track: 0.8, flare: 0.012,
    cab: { b0: -1.86, f0: 1.06, b1: -0.98, f1: 0.2, roof: 1.45, w0: 0.83, w1: 0.6, pillar: 0.1 },
    lamp: { front: 1.86, back: -2.02 },
  },
  suv: {
    top: [[-2.36, 0.86], [-2.3, 1.06], [-2.1, 1.12], [0.3, 1.11], [1.05, 1.1], [1.7, 1.05], [2.1, 0.94], [2.3, 0.78], [2.36, 0.68]],
    half: [[-2.36, 0.78], [-2.24, 0.88], [-1.9, 0.95], [-1.0, 0.965], [0.8, 0.965], [1.6, 0.95], [2.05, 0.9], [2.28, 0.8], [2.36, 0.66]],
    sill: 0.28, wheel: 0.395, arch: 0.455, axles: [-1.4, 1.42], track: 0.83, flare: 0.02,
    cab: { b0: -2.2, f0: 1.12, b1: -1.95, f1: 0.42, roof: 1.76, w0: 0.87, w1: 0.68, pillar: 0.11 },
    lamp: { front: 1.95, back: -2.06 },
  },
  sport: {
    top: [[-2.28, 0.78], [-2.2, 0.9], [-1.9, 0.915], [-1.4, 0.9], [-0.4, 0.85], [0.6, 0.82], [1.2, 0.79], [1.7, 0.7], [2.1, 0.56], [2.34, 0.42]],
    half: [[-2.28, 0.8], [-2.12, 0.93], [-1.6, 0.99], [-0.8, 0.94], [0.4, 0.93], [1.3, 0.97], [1.8, 0.94], [2.14, 0.82], [2.34, 0.58]],
    sill: 0.15, wheel: 0.355, arch: 0.4, axles: [-1.4, 1.38], track: 0.84, flare: 0.05,
    cab: { b0: -1.86, f0: 0.98, b1: -0.72, f1: -0.02, roof: 1.21, w0: 0.8, w1: 0.55, pillar: 0.1 },
    lamp: { front: 1.62, back: -1.98 },
  },
};

/** Smooth curve through the control points, without overshooting at the ends. */
function at(c: Curve, z: number): number {
  if (z <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) if (z <= c[i][0]) {
    const [z0, a] = c[i - 1], [z1, b] = c[i], t = (z - z0) / (z1 - z0);
    const m = (k: number): number => (k <= 0 || k >= c.length - 1 ? (c[Math.min(k + 1, c.length - 1)][1] - c[Math.max(k - 1, 0)][1]) / (c[Math.min(k + 1, c.length - 1)][0] - c[Math.max(k - 1, 0)][0]) : (c[k + 1][1] - c[k - 1][1]) / (c[k + 1][0] - c[k - 1][0]));
    const h = z1 - z0, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * h * m(i - 1) + (3 * t2 - 2 * t3) * b + (t3 - t2) * h * m(i);
  }
  return c[c.length - 1][1];
}

/** Collects triangles, each with its own colour and material. */
class Shell {
  readonly pos: number[] = []; readonly nor: number[] = []; readonly col: number[] = []; readonly mat: number[] = []; readonly hub: number[] = [];
  private c = new THREE.Color();

  vert(p: THREE.Vector3 | number[], n: THREE.Vector3 | number[], hex: string, mat: number, hub: number[] = [0, 0, 0, 0]): void {
    const a = Array.isArray(p) ? p : [p.x, p.y, p.z], b = Array.isArray(n) ? n : [n.x, n.y, n.z];
    this.c.set(hex);
    this.pos.push(...a); this.nor.push(...b); this.col.push(this.c.r, this.c.g, this.c.b); this.mat.push(mat); this.hub.push(...hub);
  }

  add(g: THREE.BufferGeometry, hex: string, mat: number, hub?: number[]): void {
    const n = g.index ? g.toNonIndexed() : g, p = n.getAttribute('position'), q = n.getAttribute('normal');
    for (let i = 0; i < p.count; i++) this.vert([p.getX(i), p.getY(i), p.getZ(i)], [q.getX(i), q.getY(i), q.getZ(i)], hex, mat, hub);
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, hex: string, mat: number, rx = 0): void {
    this.add(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), hex, mat);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.mat, 1));
    g.setAttribute('aHub', new THREE.Float32BufferAttribute(this.hub, 4)); // wheel centre, and 1 = turns, 2 = turns and steers
    return g;
  }
}

/** How far outside its panels a vehicle still counts as around the camera: a little more than the nearest thing it can draw. */
const LENS = 0.45;

/** Writes a vehicle's size (half width, height, back, front) on its shape, so the shader can tell when the camera is inside it. */
function sized(g: THREE.BufferGeometry, body = g): THREE.BufferGeometry {
  if (!body.boundingBox) body.computeBoundingBox();
  const b = body.boundingBox!, n = g.getAttribute('position').count, a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) a.set([b.max.x, b.max.y, b.min.z, b.max.z], i * 4);
  g.setAttribute('aBox', new THREE.BufferAttribute(a, 4));
  return g;
}

/** Is this point inside the vehicle, or right up against it? */
export function around(p: THREE.Vector3, m: THREE.Matrix4, b: THREE.Box3): boolean {
  const e = m.elements, k = e[0] ** 2 + e[1] ** 2 + e[2] ** 2, x = p.x - e[12], y = p.y - e[13], z = p.z - e[14];
  const on = (i: number): number => (x * e[i] + y * e[i + 1] + z * e[i + 2]) / k;
  const lx = on(0), ly = on(4), lz = on(8);
  return Math.abs(lx) < b.max.x + LENS && ly > -LENS && ly < b.max.y + LENS && lz > b.min.z - LENS && lz < b.max.z + LENS;
}

/** The same test in the shader: a vehicle with the camera inside it is not drawn, but keeps its shadow. */
const AROUND = `#include <project_vertex>
  {
    #ifdef USE_INSTANCING
      mat4 hereM = modelMatrix * instanceMatrix;
    #else
      mat4 hereM = modelMatrix;
    #endif
    vec3 eye = (cameraPosition - hereM[3].xyz) * mat3(hereM) / dot(hereM[0].xyz, hereM[0].xyz);
    if (abs(eye.x) < aBox.x + ${LENS} && eye.y > -${LENS} && eye.y < aBox.y + ${LENS} && eye.z > aBox.z - ${LENS} && eye.z < aBox.w + ${LENS}) gl_Position = vec4(2., 2., 2., 1.);
  }`;

/** A sheet of points, smoothly shaded, where each square can be painted, glazed or left out. */
function sheet(s: Shell, rows: THREE.Vector3[][], closed: boolean, face: (i: number, j: number) => [string, number] | null, lift = 0): void {
  const R = rows.length, C = rows[0].length;
  const nor = rows.map((row) => row.map(() => new THREE.Vector3()));
  const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  const cols = closed ? C : C - 1;
  for (let i = 0; i < R - 1; i++) for (let j = 0; j < cols; j++) {
    const k = (j + 1) % C;
    n.crossVectors(a.subVectors(rows[i][k], rows[i + 1][j]), b.subVectors(rows[i + 1][k], rows[i][j]));
    for (const v of [nor[i][j], nor[i][k], nor[i + 1][j], nor[i + 1][k]]) v.add(n);
  }
  // Whichever way the rows were laid, panels face outwards
  const mid = new THREE.Vector3(), all = rows.flat();
  for (const v of all) mid.addScaledVector(v, 1 / all.length);
  let out = 0;
  rows.forEach((row, i) => row.forEach((v, j) => { out += nor[i][j].dot(a.subVectors(v, mid)); }));
  const flip = out < 0 ? -1 : 1;
  for (const r of nor) for (const v of r) v.normalize().multiplyScalar(flip);
  for (let i = 0; i < R - 1; i++) for (let j = 0; j < cols; j++) {
    const f = face(i, j);
    if (!f) continue;
    const k = (j + 1) % C;
    for (const [y, x] of flip > 0 ? [[i, j], [i, k], [i + 1, j], [i, k], [i + 1, k], [i + 1, j]] : [[i, j], [i + 1, j], [i, k], [i, k], [i + 1, j], [i + 1, k]]) s.vert(rows[y][x].clone().addScaledVector(nor[y][x], lift), nor[y][x], f[0], f[1]);
  }
}

/** Where the number plates go: height, how far along, and which way they face. */
export function plateSpots(kind: RideKind): { y: number; z: number; d: 1 | -1 }[] {
  if (kind === 'van' || kind === 'bus') { const T = TRUCK[kind], y = T.sill + 0.12; return [{ y, z: -T.L / 2 - 0.09, d: -1 }, { y, z: T.L / 2 + 0.11, d: 1 }]; }
  const S = SPEC[kind], zb = S.half[0][0], zf = S.half[S.half.length - 1][0];
  return [{ y: at(S.top, zb) - 0.2, z: zb, d: -1 }, { y: S.sill + 0.15, z: zf + 0.02, d: 1 }];
}

export interface CarParts {
  /** Paint, trim, wheels and solid dark glass, in one piece. */
  body: THREE.BufferGeometry;
  lights: THREE.BufferGeometry;
  /** For cars seen close up: clear windows, and what is behind them. */
  glass: THREE.BufferGeometry;
  cabin: THREE.BufferGeometry;
  driver: THREE.BufferGeometry;
  brakes: THREE.BufferGeometry;
}

const cache = new Map<string, CarParts>();

/**
 * One car, shaped from smooth curves: real wheel arches, a curved greenhouse with pillars, lamps set into the bodywork,
 * door gaps, handles, mirrors, a grille and alloy wheels. `far` is the same car with about a tenth of the triangles.
 */
export function buildCar(kind: CarKind, livery: Livery = 'plain', far = false, open = false): CarParts {
  const key = `${kind}|${livery}|${far}|${open}`;
  const had = cache.get(key);
  if (had) return had;
  const S = SPEC[kind], s = new Shell(), lamps = new Shell(), brakes = new Shell(), glass = new Shell();
  const zb = S.half[0][0], zf = S.half[S.half.length - 1][0];
  const archY = (z: number): number => { for (const a of S.axles) { const d = Math.abs(z - a); if (d < S.arch) return S.wheel + Math.sqrt(S.arch * S.arch - d * d); } return 0; };
  const near = (z: number): number => Math.max(...S.axles.map((a) => Math.exp(-(((z - a) / 0.52) ** 2))));

  // --- Body: half of each cross-section, from the sill up to the middle of the bonnet
  const ring = (z: number): [number, number][] => {
    const top = at(S.top, z), bulge = near(z) * S.flare, hw = at(S.half, z) + bulge, end = Math.min(1, Math.min(z - zb, zf - z) / 0.5);
    const sill = S.sill + (1 - end) * 0.06, h = top - sill, arch = archY(z);
    const y = (f: number): number => Math.max(sill + h * f, arch ? Math.min(arch + f * 0.05, top - 0.02 + f * 0.01) : 0);
    return [
      [hw * 0.93, y(0)], [hw * 0.985, y(0.13)], [hw * 0.985, y(0.3)], [hw * 0.995, y(0.5)], [hw, y(0.66)], [hw * 0.985, y(0.78)],
      [hw * 0.955, y(0.89)], [hw * 0.89, Math.max(y(0.97), 0) + bulge * 0.9], [hw * 0.72, top + 0.012 + bulge * 0.5], [hw * 0.4, top + 0.026], [0, top + 0.032],
    ];
  };
  const zs = new Set<number>([zb, zf, S.lamp.front, S.lamp.back]);
  for (let i = 1, n = far ? 9 : 34; i < n; i++) zs.add(zb + ((zf - zb) * i) / n);
  for (const a of S.axles) for (const k of far ? [1, 0.75, 0] : [1.03, 0.995, 0.95, 0.85, 0.7, 0.5, 0.25, 0]) { zs.add(a + S.arch * k); zs.add(a - S.arch * k); }
  if (!far) for (const e of [0.03, 0.08, 0.16]) { zs.add(zb + e); zs.add(zf - e); }
  const Z = [...zs].sort((p, q) => p - q).filter((z, i, l) => i === 0 || z - l[i - 1] > 0.004);
  const rows = Z.map((z) => { const half = ring(z); return [...half.map(([x, y]) => new THREE.Vector3(-x, y, z)), ...half.slice(0, -1).reverse().map(([x, y]) => new THREE.Vector3(x, y, z))]; });
  const C = rows[0].length, cab = S.cab;
  const police = livery === 'police';
  const paintAt = (z: number, row: number): string => (police && z > -0.95 && z < 0.98 && row < 8 ? '#f2f4f6' : police ? '#0c0f14' : '#ffffff');
  const isLamp = (z: number, row: number): 'f' | 'b' | null => (z > S.lamp.front && z < zf - 0.02 && row >= (kind === 'sport' ? 6 : 4) && row <= 6 ? 'f' : z < S.lamp.back && row >= 4 && row <= (kind === 'suv' ? 6 : 5) ? 'b' : null);
  const rowOf = (j: number): number => Math.min(j, C - 2 - j);
  sheet(s, rows, false, (i, j) => {
    const z = (Z[i] + Z[i + 1]) / 2, r = rowOf(j);
    if (open && r >= 8 && z > cab.b0 + 0.12 && z < cab.f0 - 0.12) return null; // you can see down into the cabin
    if (r === 0) return ['#0b0c0e', TRIM];
    if (r === 1 && (z > zf - 0.55 || z < zb + 0.45 || kind === 'suv')) return ['#101114', TRIM];
    if (isLamp(z, r)) return ['#0d0f12', GLASS];
    return [paintAt(z, r), PAINT];
  });
  // Lamps glow from inside the bodywork: an LED strip along the top, a softer lens under it
  const lampStrip = (out: Shell, front: boolean, rowsOn: number[], hex: string, lift: number): void => sheet(out, rows, false, (i, j) => {
    const z = (Z[i] + Z[i + 1]) / 2, r = rowOf(j);
    return isLamp(z, r) === (front ? 'f' : 'b') && rowsOn.includes(r) ? [hex, 0] : null;
  }, lift);
  lampStrip(lamps, true, kind === 'sport' ? [6] : [5], '#fff3da', 0.004);
  lampStrip(lamps, false, [5], '#ff1420', 0.004);
  lampStrip(brakes, false, [4, 5, 6], '#ff2430', 0.008);

  // Nose and tail: closed off, with a grille, bumper openings, a plate and exhausts
  for (const [i, dir] of [[0, -1], [rows.length - 1, 1]] as const) {
    const row = rows[i], mid = new THREE.Vector3(0, (row[0].y + row[(C - 1) / 2].y) / 2, row[0].z);
    for (let j = 0; j < C; j++) {
      const p = row[j], q = row[(j + 1) % C], low = Math.min(p.y, q.y) < mid.y - 0.12;
      for (const v of dir > 0 ? [q, p, mid] : [p, q, mid]) s.vert(v, [0, 0.1, dir], low ? '#101114' : police ? '#0c0f14' : '#ffffff', low ? TRIM : PAINT);
    }
  }
  const noseY = at(S.top, zf), w = at(S.half, zf);
  const low = S.sill + 0.06;
  s.box(w * 1.5, Math.max(0.12, (noseY - low) * 0.62), 0.05, 0, low + (noseY - low) * 0.42, zf + 0.005, '#08090b', TRIM);
  if (!far) {
    for (let i = 0; i < 4; i++) s.box(w * 1.42, 0.012, 0.03, 0, low + (noseY - low) * (0.2 + i * 0.15), zf + 0.03, kind === 'sport' ? '#15171b' : '#a9afb6', kind === 'sport' ? TRIM : METAL);
    s.box(0.1, 0.1, 0.02, 0, noseY - 0.05, zf + 0.03, '#c9ced4', METAL);
  }
  const tail = at(S.top, zb);
  const plate = (z: number, y: number, d: number): void => { s.box(0.53, 0.125, 0.02, 0, y, z + d * 0.012, '#0b0c0e', TRIM); s.box(0.5, 0.1, 0.02, 0, y, z + d * 0.018, '#e9e7dc', TRIM); s.box(0.38, 0.045, 0.02, 0, y, z + d * 0.0205, '#26305a', TRIM); };
  plate(zb, tail - 0.2, -1);
  if (!far) plate(zf + 0.02, low + 0.09, 1);
  s.box(at(S.half, zb) * 1.35, 0.12, 0.06, 0, S.sill + 0.12, zb - 0.005, '#0a0b0d', TRIM);
  lamps.box(at(S.half, zb) * (kind === 'suv' ? 1.1 : 1.45), 0.022, 0.02, 0, tail - 0.07, zb - 0.012, '#ff1420', 0); // light bar across the tail
  brakes.box(at(S.half, zb) * 1.45, 0.035, 0.02, 0, tail - 0.07, zb - 0.02, '#ff2430', 0);
  if (!far) for (const x of kind === 'suv' ? [-0.5, 0.5] : kind === 'sport' ? [-0.2, -0.08, 0.08, 0.2] : [-0.52, 0.52]) {
    s.add(new THREE.CylinderGeometry(0.045, 0.045, 0.14, 12, 1, true).rotateX(Math.PI / 2).translate(x, S.sill + 0.09, zb - 0.02), '#c3c8ce', METAL);
    s.add(new THREE.CircleGeometry(0.043, 12).rotateY(Math.PI).translate(x, S.sill + 0.09, zb - 0.03), '#050505', RUBBER);
  }

  // --- Greenhouse: rounded rings from the belt line up over the roof
  const belt = (z: number): number => at(S.top, z);
  const seg = far ? 16 : 56, levels = far ? [0, 0.8, 0.97, 1] : [0, 0.08, 0.3, 0.55, 0.78, 0.88, 0.95, 0.985, 1];
  const cabRows: THREE.Vector3[][] = [];
  for (const t of levels) {
    const bend = Math.min(1, t / 0.88), over = Math.max(0, (t - 0.88) / 0.12), pull = 1 - (1 - Math.sqrt(1 - over * over)) * 0.42;
    const lean = bend * bend * 0.12 + bend * 0.88;
    const hw = (cab.w0 + (cab.w1 - cab.w0) * (bend * 0.72 + bend * bend * 0.28)) * pull;
    const mid = (cab.b1 + cab.f1) / 2;
    const b = mid + (cab.b0 + (cab.b1 - cab.b0) * lean - mid) * pull, f = mid + (cab.f0 + (cab.f1 - cab.f0) * lean - mid) * pull;
    const row: THREE.Vector3[] = [];
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), e = 0.34;
      const x = Math.sign(c) * Math.abs(c) ** e * hw, u = Math.sign(q) * Math.abs(q) ** e;
      const z = (b + f) / 2 + (u * (f - b)) / 2;
      const crown = 1 - 0.35 * (x / hw) ** 2;
      const y0 = belt(z) - 0.03;
      row.push(new THREE.Vector3(x, t < 0.88 ? y0 + (cab.roof - 0.05 - y0) * bend : cab.roof - 0.05 + 0.05 * Math.sin((over * Math.PI) / 2) * crown, z));
    }
    cabRows.push(row);
  }
  const roofPaint = police ? '#f2f4f6' : '#ffffff';
  const cabFace = (i: number, j: number): 'roof' | 'pillar' | 'trim' | 'glass' => {
    if (levels[i] >= 0.87) return 'roof';
    if (i === 0 && !far) return 'trim';
    const p = cabRows[i][j], q = cabRows[i][(j + 1) % seg], r = cabRows[i + 1][j];
    const x = Math.abs(p.x + q.x) / 2, z = (p.z + q.z) / 2, hw = Math.max(...cabRows[i].map((v) => Math.abs(v.x)));
    const zMax = Math.max(...cabRows[i].map((v) => v.z)), zMin = Math.min(...cabRows[i].map((v) => v.z));
    const side = x > hw * 0.93;
    if (far) return 'glass';
    if (side && (z > zMax - cab.pillar * 1.5 || z < zMin + cab.pillar * (kind === 'sport' ? 4.4 : 2.4))) return 'pillar';
    if (!side && x > hw * 0.86) return 'pillar';
    if (side && kind !== 'sport' && Math.abs(z + 0.28) < 0.085) return 'trim'; // between the doors
    if (side && kind === 'suv' && Math.abs(z + 1.32) < 0.075) return 'trim';
    return r ? 'glass' : 'trim';
  };
  sheet(s, cabRows, true, (i, j) => {
    const f = cabFace(i, j);
    return f === 'glass' ? (open ? null : ['#090c10', GLASS]) : f === 'trim' ? ['#0b0c0e', TRIM] : [roofPaint, PAINT];
  });
  {
    const top = cabRows[cabRows.length - 1], mid = new THREE.Vector3(0, cab.roof + 0.004, (cab.b1 + cab.f1) / 2);
    for (let j = 0; j < seg; j++) for (const v of [top[(j + 1) % seg], top[j], mid]) s.vert(v, [0, 1, 0], roofPaint, PAINT);
  }
  if (open) sheet(glass, cabRows, true, (i, j) => (cabFace(i, j) === 'glass' ? ['#ffffff', GLASS] : null));

  // --- Wheels, wheel wells and door gaps
  for (const [k, z] of S.axles.entries()) for (const x of [-1, 1]) {
    const hub = [x * S.track, S.wheel, z, k === 1 ? 2 : 1], R = S.wheel;
    if (far) {
      s.add(new THREE.CylinderGeometry(R, R, 0.24, 10).rotateZ(Math.PI / 2).translate(hub[0], R, z), '#0b0b0c', RUBBER, hub);
      s.add(new THREE.CircleGeometry(R * 0.68, 8).rotateY((x * Math.PI) / 2).translate(hub[0] + x * 0.125, R, z), '#9aa0a6', METAL, hub);
      continue;
    }
    const tyre = new THREE.LatheGeometry([[0.7, -0.1], [0.94, -0.125], [0.99, -0.1], [1, -0.05], [1, 0.05], [0.99, 0.1], [0.94, 0.125], [0.7, 0.1]].map(([r, y]) => new THREE.Vector2(r * R, y)), 26).rotateZ((-x * Math.PI) / 2).translate(hub[0], R, z);
    s.add(tyre, '#0d0d0e', RUBBER, hub);
    const rim = new THREE.LatheGeometry([[0.72, 0.112], [0.68, 0.1], [0.655, 0.02], [0.655, -0.08]].map(([r, y]) => new THREE.Vector2(r * R, y)), 26).rotateZ((-x * Math.PI) / 2).translate(hub[0], R, z);
    const alloy = kind === 'sport' ? '#33373d' : '#b4bac1';
    s.add(rim, alloy, METAL, hub);
    s.add(new THREE.CircleGeometry(R * 0.66, 20).rotateY((x * Math.PI) / 2).translate(hub[0] - x * 0.03, R, z), '#08090a', RUBBER, hub);
    s.add(new THREE.CylinderGeometry(R * 0.46, R * 0.46, 0.02, 20).rotateZ(Math.PI / 2).translate(hub[0] - x * 0.01, R, z), '#5c6167', METAL, hub);
    const arms = kind === 'suv' ? 6 : 5;
    for (let i = 0; i < arms; i++) for (const o of [-0.13, 0.13]) {
      const g = new THREE.BoxGeometry(0.03, R * 0.62, 0.032).translate(0, R * 0.36, 0).rotateZ(x * 0.06).rotateX((i / arms) * Math.PI * 2 + o);
      s.add(g.translate(hub[0] + x * 0.072, R, z), alloy, METAL, hub);
    }
    s.add(new THREE.CylinderGeometry(R * 0.16, R * 0.2, 0.05, 12).rotateZ((-x * Math.PI) / 2).translate(hub[0] + x * 0.08, R, z), alloy, METAL, hub);
    s.box(0.07, 0.13, 0.07, hub[0] - x * 0.005, R + 0.04, z - R * 0.42, kind === 'sport' ? '#c41e22' : '#3a3d42', TRIM);
    const well = new THREE.CylinderGeometry(S.arch, S.arch, 0.42, 16, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).translate(x * (at(S.half, z) - 0.225), R, z);
    s.add(well, '#050506', RUBBER);
    s.add(new THREE.CircleGeometry(S.arch, 16, 0, Math.PI).rotateY((x * Math.PI) / 2).translate(x * (at(S.half, z) - 0.43), R, z), '#050506', RUBBER);
    const lip = new THREE.TorusGeometry(S.arch + 0.004, 0.017, 5, 20, Math.PI).rotateY(Math.PI / 2).translate(x * (at(S.half, z) + S.flare - 0.006), R, z);
    s.add(lip, kind === 'suv' ? '#141518' : police ? '#0c0f14' : '#ffffff', kind === 'suv' ? TRIM : PAINT);
  }
  s.box(at(S.half, 0) * 1.5, 0.1, zf - zb - 0.5, 0, S.sill + 0.05, 0, '#060607', RUBBER); // underside

  if (!far) {
    // Door gaps, bonnet and boot lines: thin dark ribbons lying on the panels
    const ribbon = (pts: THREE.Vector3[], along: THREE.Vector3, wide: number, out: (p: THREE.Vector3) => THREE.Vector3): void => {
      for (let i = 0; i < pts.length - 1; i++) {
        const [a, b] = [pts[i], pts[i + 1]].map((p) => p.clone().addScaledVector(out(p), 0.004));
        const n = out(a), h = along.clone().multiplyScalar(wide / 2);
        for (const v of [a.clone().sub(h), a.clone().add(h), b.clone().add(h), a.clone().sub(h), b.clone().add(h), b.clone().sub(h)]) s.vert(v, n, '#060708', RUBBER);
      }
    };
    const lengthways = new THREE.Vector3(0, 0, 1);
    const doors = kind === 'sport' ? [0.86, -0.62] : kind === 'suv' ? [0.98, -0.28, -1.2] : [0.94, -0.28, -1.12];
    for (const x of [-1, 1]) {
      for (const z of doors) {
        const arch = archY(z) > 0;
        ribbon(ring(z).slice(arch ? 4 : 1, 8).map(([px, py]) => new THREE.Vector3(x * px, py, z)), lengthways, 0.013, () => new THREE.Vector3(x, 0.05, 0));
      }
      for (const z of doors.slice(1)) {
        const [hx, hy] = ring(z + 0.2)[5];
        s.box(0.025, 0.028, 0.2, x * (hx + 0.012), hy - 0.01, z + 0.2, police || kind === 'sport' ? '#15171a' : '#ffffff', police || kind === 'sport' ? TRIM : PAINT);
      }
      const mz = cab.f0 - 0.42, my = belt(mz) + 0.1;
      s.add(new THREE.SphereGeometry(0.12, 12, 8).scale(1.05, 0.68, 0.55).translate(x * (cab.w0 + 0.19), my, mz), police ? '#0c0f14' : '#ffffff', PAINT);
      s.box(0.16, 0.03, 0.05, x * (cab.w0 + 0.05), my - 0.05, mz, '#0c0d0f', TRIM);
      s.add(new THREE.CircleGeometry(0.1, 12).scale(1.05, 0.68, 1).rotateY(Math.PI).translate(x * (cab.w0 + 0.19), my, mz - 0.062), '#aeb9c4', GLASS);
    }
    const across = (z: number, wide: number): void => { const pts = [8, 9, 10].map((i) => ring(z)[i]); ribbon([...pts.map(([x, y]) => new THREE.Vector3(-x, y, z)), ...pts.slice(0, -1).reverse().map(([x, y]) => new THREE.Vector3(x, y, z))], lengthways, wide, () => new THREE.Vector3(0, 1, 0)); };
    across(zf - 0.36, 0.013);
    if (kind === 'sedan') across(zb + 0.12, 0.013);
    if (kind === 'suv') for (const x of [-1, 1]) s.box(0.035, 0.035, 1.9, x * 0.6, cab.roof + 0.03, -0.75, '#b9bec4', METAL);
    if (kind === 'sport') {
      s.box(1.72, 0.035, 0.3, 0, 1.13, zb + 0.16, '#0f1114', TRIM, -0.1);
      for (const x of [-0.62, 0.62]) s.box(0.035, 0.24, 0.16, x, 1.0, zb + 0.2, '#0f1114', TRIM);
      s.box(1.62, 0.03, 0.26, 0, S.sill + 0.015, zf - 0.08, '#0f1114', TRIM);
      for (const x of [-1, 1]) s.box(0.05, 0.05, 1.7, x * 0.93, S.sill + 0.03, -0.02, '#0f1114', TRIM);
      for (const x of [-0.3, 0.3]) s.box(0.24, 0.012, 0.34, x, belt(1.45) + 0.03, 1.45, '#0b0c0e', TRIM, 0.13);
    }
    if (police) for (const x of [-1, 1]) s.box(0.05, 0.36, 0.05, x * 0.3, S.sill + 0.28, zf + 0.09, '#101214', TRIM);
    if (police) s.box(0.9, 0.05, 0.06, 0, S.sill + 0.4, zf + 0.1, '#101214', TRIM);
  }
  if (livery === 'taxi') for (const x of [-1, 1]) for (let i = 0; i < 26; i++) for (const r of [0, 1]) if ((i + r) % 2 === 0) {
    const z = -0.98 + i * 0.075, [px, py] = ring(z)[4];
    s.box(0.008, 0.045, 0.075, x * (px + 0.004), py - 0.04 + r * 0.045, z, '#101010', TRIM);
  }

  // --- Cabin, for cars with clear glass
  const cabin = new Shell(), driver = new Shell();
  if (open) {
    const y = S.sill + 0.12, seatZ = kind === 'sport' ? -0.22 : 0.02, hide = kind === 'sport' ? '#7a2a22' : '#3b332c';
    cabin.box(cab.w0 * 1.8, 0.04, cab.f0 - cab.b0 - 0.3, 0, y, (cab.f0 + cab.b0) / 2, '#121315', TRIM);
    for (const x of [-1, 1]) cabin.box(0.05, belt(0) - y - 0.02, cab.f0 - cab.b0 - 0.4, x * cab.w0 * 0.96, (belt(0) + y) / 2 - 0.02, (cab.f0 + cab.b0) / 2, '#1d1e21', TRIM);
    cabin.box(cab.w0 * 1.86, 0.2, 0.42, 0, belt(cab.f0) - 0.12, cab.f0 - 0.42, '#15161a', TRIM, 0.12);
    cabin.box(0.3, 0.13, 0.02, 0, belt(cab.f0) - 0.03, cab.f0 - 0.64, '#0c2c44', GLASS);
    cabin.box(cab.w0 * 1.8, 0.03, 0.55, 0, belt(cab.b0) - 0.04, cab.b0 + 0.34, '#17181b', TRIM);
    const seats: [number, number][] = [[-0.38, seatZ], [0.38, seatZ]];
    if (kind !== 'sport') seats.push([-0.38, seatZ - 0.86], [0.38, seatZ - 0.86]);
    const low = Math.max(0, y + 1.01 - (cab.roof - 0.09)); // headrests stay under the roof
    for (const [x, z] of seats) {
      cabin.box(0.5, 0.16, 0.5, x, y + 0.2, z, hide, TRIM);
      cabin.box(0.48, 0.62, 0.13, x, y + 0.54 - low, z - 0.3, hide, TRIM, -0.2);
      cabin.box(0.24, 0.16, 0.09, x, y + 0.92 - low, z - 0.39, hide, TRIM, -0.15);
    }
    cabin.add(new THREE.TorusGeometry(0.17, 0.018, 6, 20).rotateX(-0.42).translate(0.38, belt(0.4) - 0.02, cab.f0 - 0.72), '#0b0b0c', TRIM);
    const head = Math.min(y + 0.95, cab.roof - 0.19), sit = y + 0.95 - head; // low roofs mean sitting low
    driver.add(new THREE.CapsuleGeometry(0.19, 0.3, 4, 10).scale(1.05, 1, 0.72).translate(0.38, y + 0.53 - sit, seatZ - 0.12), '#262b36', TRIM);
    driver.add(new THREE.SphereGeometry(0.105, 14, 10).scale(0.88, 1.16, 1).translate(0.38, head, seatZ - 0.1), '#a5745a', RUBBER);
    driver.add(new THREE.SphereGeometry(0.113, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.52).scale(0.92, 1.12, 1.03).translate(0.38, head + 0.015, seatZ - 0.115), '#17110d', RUBBER);
    for (const x of [-1, 1]) {
      const a = new THREE.Vector3(0.38 + x * 0.2, y + 0.68 - sit, seatZ - 0.1), b = new THREE.Vector3(0.38 + x * 0.14, belt(0.4) - 0.02, cab.f0 - 0.74), d = b.clone().sub(a);
      const g = new THREE.CapsuleGeometry(0.05, d.length() - 0.06, 3, 8).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      driver.add(g, '#262b36', TRIM);
    }
  }
  const body = sized(s.build());
  const parts = { body, lights: sized(lamps.build(), body), glass: glass.build(), cabin: cabin.build(), driver: driver.build(), brakes: brakes.build() };
  cache.set(key, parts);
  return parts;
}

export type TruckKind = 'bus' | 'van' | 'ambulance' | 'fire';

const TRUCK: Record<TruckKind, { L: number; W: number; H: number; wheel: number; axles: number[]; sill: number; hood: number; rake: number; body: string; band: string; bandY: number }> = {
  bus: { L: 11, W: 2.5, H: 3.05, wheel: 0.48, axles: [-3.1, 3.55], sill: 0.36, hood: 0, rake: 0.16, body: '#e9e4da', band: '#c8323f', bandY: 0.98 },
  van: { L: 6.2, W: 2.05, H: 2.6, wheel: 0.37, axles: [-1.85, 1.95], sill: 0.3, hood: 0.95, rake: 0.72, body: '#f1f1ee', band: '#2d6f8e', bandY: 0.95 },
  ambulance: { L: 6.0, W: 2.3, H: 2.86, wheel: 0.42, axles: [-1.75, 1.95], sill: 0.34, hood: 1.0, rake: 0.66, body: '#f6f7f8', band: '#d62828', bandY: 1.16 },
  fire: { L: 7.4, W: 2.55, H: 2.72, wheel: 0.54, axles: [-2.05, 2.35], sill: 0.45, hood: 0, rake: 0.14, body: '#b3121c', band: '#f3f3ef', bandY: 1.3 },
};
const trucks = new Map<TruckKind, THREE.BufferGeometry>();

/** Buses, vans and emergency vehicles: a side view with real wheel arches, given width and rounded edges, then glazed and fitted out. */
export function buildTruck(kind: TruckKind): THREE.BufferGeometry {
  const had = trucks.get(kind);
  if (had) return had;
  const T = TRUCK[kind], s = new Shell(), zb = -T.L / 2, zf = T.L / 2, bevel = 0.07, half = T.W / 2, dash = kind === 'bus' ? 1.25 : 1.32, seg = 5;
  const side = new THREE.Shape(), arch = T.wheel + 0.09;
  // Rear bottom, along the sills and over the wheels, up the nose, back along the roof
  side.moveTo(zb + 0.05, T.sill);
  for (const a of T.axles) {
    const k = Math.asin((T.sill - T.wheel) / arch);
    side.lineTo(a - Math.cos(k) * arch, T.sill);
    side.absarc(a, T.wheel, arch, Math.PI - k, k, true);
  }
  const round = (px: number, py: number, qx: number, qy: number): void => { side.quadraticCurveTo(px, py, qx, qy); };
  const wind0: [number, number] = [zf - T.hood - (T.hood ? 0 : 0.03), dash], wind1: [number, number] = [zf - T.hood - T.rake, T.H - 0.26];
  side.lineTo(zf - 0.06, T.sill); round(zf, T.sill, zf, T.sill + 0.1);
  if (T.hood) { side.lineTo(zf, 0.86); round(zf - 0.02, 1.06, zf - 0.24, 1.12); side.lineTo(wind0[0], wind0[1] - 0.06); } else side.lineTo(zf, dash - 0.1);
  side.lineTo(...wind0); side.lineTo(...wind1);
  round(wind1[0] - 0.05, T.H, wind1[0] - 0.42, T.H);
  side.lineTo(zb + 0.2, T.H); round(zb, T.H, zb, T.H - 0.2);
  side.lineTo(zb, T.sill + 0.06); round(zb, T.sill, zb + 0.05, T.sill);
  const inset = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.rotateY(-Math.PI / 2).translate(half - bevel, 0, 0);
  s.add(inset(new THREE.ExtrudeGeometry(side, { depth: T.W - bevel * 2, bevelEnabled: true, bevelSize: bevel * 0.7, bevelOffset: -bevel * 0.7, bevelThickness: bevel, bevelSegments: 3, curveSegments: 14 })), T.body, PAINT);

  /** A rounded panel on the flank, given as the stretch of the vehicle it covers. */
  const flank = (x: number, z0: number, z1: number, y0: number, y1: number, r: number, hex: string, mat: number, out = 0.008): void => {
    const a = x > 0 ? -z1 : z0, b = x > 0 ? -z0 : z1, h = new THREE.Shape(), q = Math.min(r, (b - a) / 2, (y1 - y0) / 2);
    h.moveTo(a + q, y0); h.lineTo(b - q, y0); h.quadraticCurveTo(b, y0, b, y0 + q); h.lineTo(b, y1 - q); h.quadraticCurveTo(b, y1, b - q, y1);
    h.lineTo(a + q, y1); h.quadraticCurveTo(a, y1, a, y1 - q); h.lineTo(a, y0 + q); h.quadraticCurveTo(a, y0, a + q, y0);
    s.add(new THREE.ShapeGeometry(h, seg).rotateY((x * Math.PI) / 2).translate(x * (half + out), 0, 0), hex, mat);
  };
  const both = (f: (x: number) => void): void => { f(1); f(-1); };
  /** Glass laid on the slope between two points of the side view. */
  const screen = (a: [number, number], b: [number, number], w: number, hex: string, mat: number, out: number): void => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), tilt = Math.atan2(a[0] - b[0], b[1] - a[1]);
    s.add(new THREE.PlaneGeometry(w, len).rotateX(-tilt).translate(0, (a[1] + b[1]) / 2 + Math.sin(tilt) * out, (a[0] + b[0]) / 2 + Math.cos(tilt) * out), hex, mat);
  };
  const mixAt = (k: number): [number, number] => [wind0[0] + (wind1[0] - wind0[0]) * k, wind0[1] + (wind1[1] - wind0[1]) * k];
  const glass = '#0b1016';
  both((x) => flank(x, zb + 0.06, zf - (T.hood ? 0.35 : 0.05), T.bandY - 0.14, T.bandY + 0.14, 0.03, T.band, PAINT, 0.004));
  screen(mixAt(0.02), mixAt(1), T.W - 0.2, glass, GLASS, 0.012);
  const wipe = mixAt(0.1);
  for (const x of [-0.35, 0.4]) s.add(new THREE.BoxGeometry(0.66, 0.022, 0.02).rotateZ(0.12).translate(x, wipe[1], wipe[0] + 0.03), '#0a0a0b', TRIM);

  if (kind === 'bus') {
    for (let i = 0; i < 6; i++) both((x) => { const z = zb + 0.4 + i * 1.52; if (x > 0 || i !== 3) flank(x, z, z + 1.44, 1.3, 2.55, 0.09, glass, GLASS); });
    for (const z of [zf - 1.62, zb + 4.98]) { flank(-1, z, z + 1.4, T.sill + 0.08, 2.6, 0.05, '#15181c', TRIM, 0.009); for (const k of [0, 1]) flank(-1, z + 0.06 + k * 0.66, z + 0.68 + k * 0.66, T.sill + 0.2, 2.5, 0.05, glass, GLASS, 0.012); }
    flank(1, zf - 1.5, zf - 0.45, 1.3, 2.5, 0.09, glass, GLASS);
    s.box(1.7, 0.26, 0.03, 0, T.H - 0.13, zf - T.rake + 0.02, '#0a0a0a', TRIM); s.box(1.5, 0.17, 0.03, 0, T.H - 0.13, zf - T.rake + 0.03, '#ff9d2a', TRIM);
    s.box(1.5, 0.22, 2.4, 0, T.H + 0.1, -2.4, '#d4d1c8', TRIM); s.box(1.2, 0.16, 1.2, 0, T.H + 0.07, 2, '#d4d1c8', TRIM);
    s.box(T.W - 0.5, 0.95, 0.02, 0, 2.05, zb - 0.006, glass, GLASS); s.box(1.5, 0.5, 0.02, 0, 0.95, zb - 0.006, '#1a1c1f', TRIM);
  } else if (kind === 'fire') {
    flank(1, zf - 1.32, zf - 0.42, 1.52, 2.36, 0.07, glass, GLASS); flank(-1, zf - 1.32, zf - 0.42, 1.52, 2.36, 0.07, glass, GLASS);
    both((x) => { flank(x, zf - 2.45, zf - 1.55, 1.52, 2.36, 0.07, glass, GLASS); for (const z of [zf - 1.42, zf - 2.52]) flank(x, z, z + 0.02, 0.62, 2.45, 0, '#1a0507', RUBBER, 0.01); });
    both((x) => { for (let i = 0; i < 3; i++) { // roller-shutter lockers
      const z = zb + 0.22 + i * 1.34;
      if (i === 1) { flank(x, z, z + 1.24, 1.5, 2.45, 0.02, '#a8adb3', METAL); for (let k = 0; k < 9; k++) flank(x, z, z + 1.24, 1.55 + k * 0.1, 1.565 + k * 0.1, 0, '#5a5f66', TRIM, 0.012); }
      else { flank(x, z, z + 1.24, 0.72, 2.45, 0.02, '#a8adb3', METAL); for (let k = 0; k < 17; k++) flank(x, z, z + 1.24, 0.78 + k * 0.1, 0.795 + k * 0.1, 0, '#5a5f66', TRIM, 0.012); }
    } });
    for (const x of [-0.42, 0.42]) for (const y of [T.H + 0.16, T.H + 0.36]) s.box(0.06, 0.06, 5.6, x, y, -0.7, '#c8ccd2', METAL);
    for (let i = 0; i < 15; i++) s.box(0.84, 0.04, 0.04, 0, T.H + 0.16, zb + 0.35 + i * 0.38, '#c8ccd2', METAL);
    for (const z of [-3.1, 1.6]) s.box(1.1, 0.12, 0.12, 0, T.H + 0.07, z, '#3a3d42', METAL);
    s.box(T.W + 0.06, 0.32, 0.42, 0, T.sill + 0.17, zf + 0.12, '#d6d9dd', METAL); s.box(1.5, 0.42, 0.03, 0, 1.0, zf + 0.012, '#17181a', TRIM);
    for (let i = 0; i < 5; i++) s.box(1.42, 0.025, 0.04, 0, 0.84 + i * 0.08, zf + 0.03, '#b9bec4', METAL);
  } else {
    both((x) => flank(x, wind1[0] - 0.5, wind0[0] - 0.32, dash + 0.08, T.H - 0.42, 0.12, glass, GLASS));
    both((x) => { for (const z of [wind1[0] - 0.62, wind0[0] - 0.12]) flank(x, z, z + 0.014, T.sill + 0.12, T.H - 0.35, 0, '#15171a', RUBBER, 0.009); });
    for (const x of [-0.45, 0.45]) s.box(0.72, 0.6, 0.02, x, T.H - 0.75, zb - 0.006, glass, GLASS);
    s.box(0.015, T.H - 0.8, 0.02, 0, (T.H + T.sill) / 2, zb - 0.008, '#15171a', RUBBER);
    s.box(T.W * 0.62, 0.24, 0.03, 0, 0.74, zf + 0.008, '#101214', TRIM);
    for (let i = 0; i < 3; i++) s.box(T.W * 0.58, 0.02, 0.03, 0, 0.67 + i * 0.07, zf + 0.022, '#9aa0a6', METAL);
    if (kind === 'ambulance') both((x) => { // cross, and a chequered lower band
      flank(x, -1.55, -1.33, 1.72, 2.42, 0, '#d62828', TRIM); flank(x, -1.79, -1.09, 1.96, 2.18, 0, '#d62828', TRIM);
      for (let i = 0; i < 22; i++) for (const r of [0, 1]) if ((i + r) % 2 === 0) flank(x, zb + 0.1 + i * 0.235, zb + 0.335 + i * 0.235, 0.74 + r * 0.13, 0.87 + r * 0.13, 0, '#e3d21c', TRIM, 0.006);
    });
    if (kind === 'van') both((x) => flank(x, -2.6, 0.75, 1.35, 2.2, 0.1, '#e3e6e6', PAINT, 0.004));
  }
  // Lamps, mirrors, plates and wheels
  both((x) => {
    s.box(0.34, 0.17, 0.04, x * (half - 0.32), 0.92, zf + 0.012, '#fff6e2', TRIM); s.box(0.4, 0.23, 0.02, x * (half - 0.32), 0.92, zf + 0.008, '#0d0e10', TRIM);
    s.box(0.13, 0.42, 0.04, x * (half - 0.16), 1.0, zb - 0.012, '#b3101c', GLASS); s.box(0.13, 0.12, 0.04, x * (half - 0.16), 1.3, zb - 0.012, '#d9861a', GLASS);
    const mz = mixAt(0.3)[0] - 0.05, my = kind === 'bus' ? 2.25 : 1.62;
    s.box(0.2, 0.035, 0.035, x * (half + 0.09), my + 0.16, mz, '#0d0e10', TRIM); s.box(0.17, 0.36, 0.09, x * (half + 0.22), my, mz + 0.03, '#0d0e10', TRIM);
    s.box(0.14, 0.3, 0.01, x * (half + 0.22), my, mz - 0.02, '#aeb9c4', GLASS);
  });
  if (kind !== 'fire') s.box(T.W - 0.06, 0.2, 0.16, 0, T.sill + 0.12, zf + 0.04, '#1b1d20', TRIM);
  s.box(T.W - 0.06, 0.18, 0.14, 0, T.sill + 0.1, zb - 0.03, '#1b1d20', TRIM);
  for (const [z, d] of [[zf + 0.13, 1], [zb - 0.11, -1]]) { s.box(0.52, 0.12, 0.01, 0, T.sill + 0.12, z + (kind === 'fire' && d > 0 ? 0.21 : 0), '#e9e7dc', TRIM); }
  s.box(T.W - 0.7, 0.2, T.L - 0.5, 0, T.sill + 0.02, 0, '#070708', RUBBER);
  for (const [k, z] of T.axles.entries()) both((x) => {
    const R = T.wheel, hx = x * (half - 0.17), hub = [hx, R, z, k === T.axles.length - 1 ? 2 : 1], turn = (g: THREE.BufferGeometry, off: number): THREE.BufferGeometry => g.rotateZ((-x * Math.PI) / 2).translate(hx + x * off, R, z);
    s.add(turn(new THREE.LatheGeometry([[0.62, -0.12], [0.95, -0.15], [1, -0.11], [1, 0.11], [0.95, 0.15], [0.62, 0.12]].map(([r, y]) => new THREE.Vector2(r * R, y)), 24), 0), '#0d0d0e', RUBBER, hub);
    s.add(turn(new THREE.LatheGeometry([[0, 0.09], [0.2, 0.09], [0.24, 0.05], [0.42, 0.02], [0.56, 0.06], [0.63, 0.12]].reverse().map(([r, y]) => new THREE.Vector2(r * R, y)), 20), 0), '#a7adb4', METAL, hub);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; s.add(new THREE.BoxGeometry(0.03, 0.05, 0.05).translate(hx + x * 0.06, R + Math.cos(a) * R * 0.33, z + Math.sin(a) * R * 0.33), '#3a3d42', METAL, hub); }
    s.add(new THREE.CircleGeometry(arch, 18, 0, Math.PI).rotateY((x * Math.PI) / 2).translate(hx - x * 0.2, R, z), '#050506', RUBBER);
  });
  const g = sized(s.build());
  trucks.set(kind, g);
  return g;
}

export interface CarDrive { uSpin: { value: number }; uSteer: { value: number }; uGrime?: { value: number } }

/**
 * Car paint, glass, rubber and alloy in one material, so a whole car is one draw. Wheels turn in the shader: by how far
 * the car has travelled in traffic, or by `drive` for the car you are in.
 */
export function carMaterial(color = '#ffffff', drive?: CarDrive, matt = false): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color, vertexColors: true, roughness: 0.27, metalness: 0.42, clearcoat: matt ? 0.35 : 1, clearcoatRoughness: matt ? 0.3 : 0.035, envMapIntensity: 1.55, side: THREE.DoubleSide });
  const solo = !!drive || matt; // cars made of several pieces are hidden whole, by the city
  m.customProgramCacheKey = () => (drive ? 'car-own' : matt ? 'car-matt' : 'car');
  m.onBeforeCompile = (sh) => {
    if (drive) { sh.uniforms.uSpin = drive.uSpin; sh.uniforms.uSteer = drive.uSteer; sh.uniforms.uGrime = drive.uGrime ??= { value: 0 }; }
    const spin = drive ? 'uSpin' : `dot(${'carM'}[3].xyz, normalize(${'carM'}[2].xyz)) / max(aHub.y, .1)`;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aMat; attribute vec4 aHub; varying float vMat; varying vec3 vCarP; ${drive ? 'uniform float uSpin, uSteer; attribute float aHurt; varying float vHurt;' : ''}
        vec3 wheelTurn(vec3 v, float a, float st){ float c = cos(a), s = sin(a); v = vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c); c = cos(st); s = sin(st); return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c); }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        #ifdef USE_INSTANCING
          mat4 carM = instanceMatrix;
        #else
          mat4 carM = modelMatrix;
        #endif
        float wA = 0., wS = 0.;
        if (aHub.w > .5) { wA = ${spin}; wS = ${drive ? 'step(1.5, aHub.w) * uSteer' : '0.'}; objectNormal = wheelTurn(objectNormal, wA, wS); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${drive ? 'vHurt = aHurt;' : ''} vMat = aMat; if (aHub.w > .5) transformed = wheelTurn(transformed - aHub.xyz, wA, wS) + aHub.xyz; vCarP = transformed;`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        if (aMat > .5) vColor.rgb = color.rgb;`);
    if (!solo) sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aBox;').replace('#include <project_vertex>', AROUND);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vMat; varying vec3 vCarP; ${drive ? 'varying float vHurt; uniform float uGrime;' : ''}\nfloat cH(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }\nfloat cN(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(cH(i), cH(i + vec3(1,0,0)), f.x), mix(cH(i + vec3(0,1,0)), cH(i + vec3(1,1,0)), f.x), f.y), mix(mix(cH(i + vec3(0,0,1)), cH(i + vec3(1,0,1)), f.x), mix(cH(i + vec3(0,1,1)), cH(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (vMat > .5) diffuseColor.rgb = vColor.rgb;
        float road = (1. - smoothstep(.1, .46, vCarP.y)) * (.55 + .45 * cH(floor(vCarP * 26.))); // dust thrown up by the wheels
        if (vMat < 1.5 || vMat > 3.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.075, .068, .058), road * .22);
        ${drive ? `float raw = 0.;
        if (vHurt > .02) { // paint gone to primer, primer gone to metal, all of it dragged the way it was hit
          float drag = cN(vec3(vCarP.x * 9., vCarP.y * 46., vCarP.z * 5.)) * .6 + cN(vCarP * 21.) * .4;
          raw = smoothstep(.5, .74, vHurt * .85 + drag * .42);
          if (vMat < .5) diffuseColor.rgb = mix(diffuseColor.rgb * (1. - vHurt * .3), mix(vec3(.2, .19, .185), vec3(.42, .43, .45), smoothstep(.62, .8, drag)), raw);
        }
        if (uGrime > .01) { // it settles low, behind the wheels and on anything flat
          float low = 1. - smoothstep(.15, 1.25, vCarP.y), spat = cN(vCarP * 7.) * .55 + cN(vCarP * 23.) * .45;
          float mud = smoothstep(.62 - uGrime * .55, 1.02 - uGrime * .35, low * .75 + spat * .55) * min(1., uGrime * 1.35);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.17, .135, .095) * (.75 + spat * .5), mud * (vMat > 1.5 && vMat < 2.5 ? .45 : .88));
          road = max(road, mud);
        }
        road = max(road, raw * .8);` : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = vMat < .5 ? roughnessFactor + road * .2 : vMat < 1.5 ? .92 : vMat < 2.5 ? .05 : vMat < 3.5 ? .24 : .52;`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = vMat < .5 ? metalnessFactor : vMat > 2.5 && vMat < 3.5 ? .95 : 0.;`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat *= vMat < .5 ? 1. - road * .8 : vMat > 1.5 && vMat < 2.5 ? 1. : 0.;
        #endif`);
  };
  return m;
}

/** Tinted, see-through windows. */
let pane: THREE.MeshPhysicalMaterial | null = null;
export function carGlass(): THREE.MeshPhysicalMaterial {
  return (pane ??= new THREE.MeshPhysicalMaterial({ color: '#0b1216', roughness: 0.03, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.7, transparent: true, opacity: 0.46, depthWrite: false, side: THREE.DoubleSide }));
}

/** Traffic: any number of cars, detailed near the camera and simple far away, in a handful of draws. */
export class CarFleet {
  private readonly near: Record<'sedan' | 'suv', THREE.InstancedMesh>;
  private readonly far: Record<'sedan' | 'suv', THREE.InstancedMesh>;
  private readonly lamps: Record<'sedan' | 'suv', THREE.InstancedMesh>;
  readonly lampMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  private readonly plates: FleetPlates;

  constructor(parent: THREE.Object3D, max: number, private readonly nearMax = 26, private readonly reach = 62) {
    const paint = carMaterial();
    this.lampMat.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aBox;').replace('#include <project_vertex>', AROUND); };
    const mk = (g: THREE.BufferGeometry, m: THREE.Material, n: number, cast: boolean): THREE.InstancedMesh => {
      const im = new THREE.InstancedMesh(g, m, n);
      im.frustumCulled = false; im.castShadow = cast; im.receiveShadow = m === paint; im.count = 0; im.userData.solid = false;
      if (m === paint) im.setColorAt(0, new THREE.Color('#ffffff'));
      parent.add(im);
      return im;
    };
    const both = (f: (k: 'sedan' | 'suv') => THREE.InstancedMesh): Record<'sedan' | 'suv', THREE.InstancedMesh> => ({ sedan: f('sedan'), suv: f('suv') });
    this.plates = new FleetPlates(parent, nearMax);
    this.near = both((k) => mk(buildCar(k).body, paint, nearMax, true));
    this.far = both((k) => mk(buildCar(k, 'plain', true).body, paint, max, false));
    this.lamps = both((k) => mk(buildCar(k).lights, this.lampMat, max, false));
  }

  begin(): void {
    for (const s of [this.near, this.far, this.lamps]) s.sedan.count = s.suv.count = 0;
    this.plates.begin();
  }

  add(kind: 'sedan' | 'suv', m: THREE.Matrix4, color: THREE.Color, dist: number, plate = 0): void {
    const close = dist < this.reach && this.near[kind].count < this.nearMax, im = close ? this.near[kind] : this.far[kind], l = this.lamps[kind];
    if (im.count >= im.instanceMatrix.count) return;
    im.setMatrixAt(im.count, m); im.setColorAt(im.count, color); im.count++;
    if (close && dist < 45) this.plates.add(kind, m, plate);
    l.setMatrixAt(l.count++, m);
  }

  end(): void {
    this.plates.end();
    for (const s of [this.near, this.far, this.lamps]) for (const im of [s.sedan, s.suv]) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
  }
}

/** Puts "POLICE" and the like on the doors. */
export function doorSign(text: string, ink: string): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = ink; x.font = '900 italic 104px "Arial Black", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 256, 68, 490);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const side = (s: number): THREE.BufferGeometry => new THREE.PlaneGeometry(1.04, 0.26).rotateY((s * Math.PI) / 2).translate(s * 0.945, 0.7, 0.33);
  return new THREE.Mesh(mergeGeometries([side(1), side(-1)])!, new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
}
