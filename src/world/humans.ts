import * as THREE from 'three';
import { mark } from './season';
import { unzlibSync } from 'three/examples/jsm/libs/fflate.module.js';
import { HUMAN_DATA, HUMAN_META as META } from './humanData';

/**
 * The people. Every body is blended from real sculpted anatomy (see humanData.ts), so faces, ears and hands are true to
 * life and no two people share a face. Clothes are cut from the body like fabric, hair is laid strand card by strand card,
 * and everything shares one skeleton with hips, knees, shoulders, elbows and a head. Metres; faces +Z.
 */
export interface Human {
  group: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  /** Turns and leans everything above and below it. */
  body?: THREE.Object3D;
  head?: THREE.Object3D;
}

export interface Uniform {
  jacket: string;
  pants: string;
  hat?: string;
  stripe?: string;
  /** A proper suit in these colours, not work clothes. */
  suit?: boolean;
  /** Their own coat, worn open, and brown shoes. */
  coat?: boolean;
  /** How old they are, from 0 to 1. Left out, it is up to their face. */
  age?: number;
}

type V3 = [number, number, number];
/** What a surface is made of, for the shader: skin, cloth, hair, leather/rubber, eye, lashes. */
type Stuff = 0 | 1 | 2 | 3 | 4 | 5;
/** Body part tint slots for the instanced crowd: skin, top, trousers, dark. */
type Slot = 0 | 1 | 2 | 3;

const B = { body: 0, la: 1, laLow: 2, ra: 3, raLow: 4, ll: 5, llLow: 6, rl: 7, rlLow: 8, head: 9, lk: 10, lt: 11, rk: 12, rt: 13, lw: 14, rw: 15, lh: 16, rh: 17 }; // k and t: finger knuckles and tips; w and h: wrist and thumb
// Joint heights of the crowd body, for the shader that walks it
export const HIP = 0.93;
export const KNEE = 0.42;
export const SHOULDER = 1.395;
export const ELBOW = 0.25;

const hash = (n: number): number => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
const ss = (a: number, c: number, v: number): number => { const t = clamp((v - a) / (c - a)); return t * t * (3 - 2 * t); };
const shade = (hex: string, k: number): string => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();
const rng = (seed: number): (() => number) => { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
/** Reads a height or width off a list of [at, value] points. */
const along = (k: readonly (readonly [number, number])[], v: number): number => {
  if (v <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (v <= k[i][0]) return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * (v - k[i - 1][0]) / (k[i][0] - k[i - 1][0]);
  return k[k.length - 1][1];
};

// ---------- The sculpted bodies ----------
type PartName = keyof typeof META.parts;
interface Atlas { n: number; pos: Float32Array[]; skin: Uint8Array; lash: Uint8Array; lid: Uint8Array; ao: Uint8Array; tris: (k: PartName, lod: number) => Uint16Array }
let atlas: Atlas | null = null;
function bodies(): Atlas {
  if (atlas) return atlas;
  const bin = unzlibSync(Uint8Array.from(atob(HUMAN_DATA), (c) => c.charCodeAt(0)));
  const n = META.n;
  const u16 = (o: number, c: number): Uint16Array => { const r = new Uint16Array(c); for (let i = 0; i < c; i++) r[i] = bin[o + i] | (bin[o + c + i] << 8); return r; };
  const pos = META.pos.map((o) => {
    const q = u16(o, n * 3), r = new Float32Array(n * 3);
    for (let k = 0; k < 3; k++) { let p = 0; for (let i = 0; i < n; i++) { const z = q[k * n + i]; p += (z >>> 1) ^ -(z & 1); r[i * 3 + k] = p / 1000; } }
    return r;
  });
  const kept = new Map<string, Uint16Array>();
  const tris = (k: PartName, lod: number): Uint16Array => {
    const list = META.parts[k] as readonly (readonly number[])[];
    const l = Math.min(lod, list.length - 1), id = k + l;
    let t = kept.get(id);
    if (!t) { const q = u16(list[l][0], list[l][1]); let p = 0; t = q.map((z) => (p += (z >>> 1) ^ -(z & 1))); kept.set(id, t); }
    return t;
  };
  const cut = (o: number, c: number): Uint8Array => bin.subarray(o, o + c);
  return (atlas = { n, pos, skin: cut(META.skin, n * 8), lash: cut(META.lash, n * 2), lid: cut(META.lid, n), ao: cut(META.ao, n), tris });
}

type Joint = keyof typeof META.lm;
/** One person's body: the neutral shape plus their own mix of sex, age, ancestry and build. */
interface Shape { p: Float32Array; k: number; joint: Record<Joint, V3> }
function shapeOf(mix: number[], mood = 0.5): Shape {
  const A = bodies(), n3 = A.n * 3;
  const p = A.pos[0].slice();
  mix.forEach((w, t) => { if (w) { const d = A.pos[t + 1]; for (let i = 0; i < n3; i++) p[i] += d[i] * w; } });
  // A resting face that looks at ease: corners of the mouth up a touch, cheeks with them
  for (const part of ['head'] as const) { const done = new Set<number>(); for (const v of A.tris(part, 0)) { if (done.has(v)) continue; done.add(v); const x = Math.abs(A.pos[0][v * 3]), y = A.pos[0][v * 3 + 1], z = A.pos[0][v * 3 + 2]; if (z < 0.9 || y < 6.2 || y > 7.2) continue; const g = Math.exp(-(((x - 0.27) / 0.09) ** 2) - ((y - 6.61) / 0.08) ** 2), c = Math.exp(-(((x - 0.42) / 0.14) ** 2) - ((y - 6.9) / 0.14) ** 2); p[v * 3 + 1] += (g * 0.034 + c * 0.012) * mood; p[v * 3] += Math.sign(A.pos[0][v * 3]) * g * 0.016 * mood; p[v * 3 + 2] += (c * 0.02 - g * 0.012) * mood; } }
  const joint = {} as Record<Joint, V3>;
  for (const j of Object.keys(META.lm) as Joint[]) { const l = META.lm[j] as readonly (readonly number[])[]; joint[j] = [0, 1, 2].map((a) => l[0][a] + mix.reduce((s, w, t) => s + w * l[t + 1][a], 0)) as V3; }
  const sole = joint.sole[1] - 0.12, k = HIP / (joint.hip[1] - sole); // a little rubber under the foot
  for (let i = 0; i < n3; i += 3) { p[i] *= k; p[i + 1] = (p[i + 1] - sole) * k; p[i + 2] *= k; }
  for (const j of Object.keys(joint) as Joint[]) { const q = joint[j]; joint[j] = [q[0] * k, (q[1] - sole) * k, q[2] * k]; }
  return { p, k, joint };
}

/**
 * A piece of surface. `p` is where it is on this person (metres); `q` is where the same spot sits on the neutral body
 * (decimetres), so a pattern drawn once in `q` (neckline, hem, lips, hairline) lands right on everybody.
 */
class Sheet {
  p: number[] = []; q: number[] = []; n: number[] = []; ao: number[] = []; w: number[] = []; id: number[] = []; t: number[] = [];
  get count(): number { return this.p.length / 3; }

  static of(s: Shape, parts: PartName[], lod: number): Sheet {
    const A = bodies(), o = new Sheet(), at = new Map<number, number>();
    for (const part of parts) for (const v of A.tris(part, lod)) {
      let i = at.get(v);
      if (i === undefined) {
        at.set(v, (i = o.count));
        for (let k = 0; k < 3; k++) { o.p.push(s.p[v * 3 + k]); o.q.push(A.pos[0][v * 3 + k]); }
        o.ao.push(A.ao[v] / 255); o.id.push(v);
        for (let k = 0; k < 8; k++) o.w.push(A.skin[k * A.n + v]);
      }
      o.t.push(i);
    }
    return o.normals();
  }

  normals(): this {
    const { p, t } = this, n = new Array<number>(p.length).fill(0);
    for (let i = 0; i < t.length; i += 3) {
      const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      for (const j of [a, b, c]) { n[j] += x; n[j + 1] += y; n[j + 2] += z; }
    }
    for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
    this.n = n;
    return this;
  }

  copy(): Sheet { const o = new Sheet(); for (const k of ['p', 'q', 'n', 'ao', 'w', 'id', 't'] as const) o[k] = this[k].slice(); o.links = this.links; return o; }
  private rows?: Map<number, number[]>; private rowsFor = 0;
  private links?: { pairs: Int32Array; open: Uint8Array };
  /** Which points are joined, and which sit on an open edge. */
  private static link(t: number[], N: number): { pairs: Int32Array; open: Uint8Array } {
    const seen = new Map<number, number>(), open = new Uint8Array(N);
    for (let i = 0; i < t.length; i += 3) for (let k = 0; k < 3; k++) { const a = t[i + k], b = t[i + ((k + 1) % 3)], e = a < b ? a * N + b : b * N + a; seen.set(e, (seen.get(e) ?? 0) + 1); }
    const pairs = new Int32Array(seen.size * 2); let n = 0;
    for (const [e, k] of seen) { const a = Math.floor(e / N), b = e % N; pairs[n++] = a; pairs[n++] = b; if (k === 1) open[a] = open[b] = 1; }
    return { pairs, open };
  }
  /** How much of a vertex belongs to an arm. */
  arm(i: number): number { let a = 0; for (let k = 0; k < 4; k++) { const b = this.w[i * 8 + k]; if (b >= 1 && b <= 4) a += this.w[i * 8 + 4 + k]; } return a / 255; }

  /** Relaxes the surface, so cloth hangs over the body instead of being painted on it. */
  relax(times: number, amount: number | ((i: number) => number) = 0.5): this {
    const N = this.count, sum = new Float64Array(N * 3), c = new Uint16Array(N), { pairs, open } = (this.links ??= Sheet.link(this.t, N));
    for (let r = 0; r < times; r++) {
      sum.fill(0); c.fill(0);
      for (let e = 0; e < pairs.length; e += 2) { const a = pairs[e], b = pairs[e + 1]; c[a]++; c[b]++; for (let k = 0; k < 3; k++) { sum[a * 3 + k] += this.p[b * 3 + k]; sum[b * 3 + k] += this.p[a * 3 + k]; } }
      for (let i = 0; i < N; i++) { if (open[i]) continue; const m = typeof amount === 'number' ? amount : amount(i); 
        // Only in and out, never sideways, so patterns stay put on the cloth
        const e = i * 3, d = ((sum[e] / c[i] - this.p[e]) * this.n[e] + (sum[e + 1] / c[i] - this.p[e + 1]) * this.n[e + 1] + (sum[e + 2] / c[i] - this.p[e + 2]) * this.n[e + 2]) * m;
        for (let k = 0; k < 3; k++) this.p[e + k] += this.n[e + k] * d; }
    }
    return this.normals();
  }

  /** Lifts the surface off along its normals, by metres. */
  lift(by: number | ((q: V3, arm: number, i: number) => number)): this {
    for (let i = 0; i < this.count; i++) { const d = typeof by === 'number' ? by : by(this.at(i), this.arm(i), i); for (let k = 0; k < 3; k++) this.p[i * 3 + k] += this.n[i * 3 + k] * d; }
    return this;
  }
  at(i: number): V3 { return [this.q[i * 3], this.q[i * 3 + 1], this.q[i * 3 + 2]]; }

  /** Cuts along f = 0 and keeps the positive side: scissors for patterns, so every hem is a clean edge. */
  cut(f: (q: V3, arm: number) => number): Sheet {
    const o = new Sheet(), v = new Float64Array(this.count), kept = new Int32Array(this.count), map = new Map<number, number>(), N = this.count;
    for (let i = 0; i < N; i++) { v[i] = f(this.at(i), this.arm(i)); if (Math.abs(v[i]) < 1e-5) v[i] = 1e-5; }
    const keep = (i: number): number => {
      let j = kept[i] - 1;
      if (j < 0) { kept[i] = (j = o.count) + 1; for (const k of ['p', 'q', 'n'] as const) o[k].push(this[k][i * 3], this[k][i * 3 + 1], this[k][i * 3 + 2]); o.ao.push(this.ao[i]); o.id.push(this.id[i]); for (let k = 0; k < 8; k++) o.w.push(this.w[i * 8 + k]); }
      return j;
    };
    const mid = (a: number, b: number): number => {
      if (a > b) [a, b] = [b, a];
      const key = a * N + b;
      let j = map.get(key);
      if (j === undefined) {
        map.set(key, (j = o.count));
        // Home in on the true curve; a straight guess leaves the edge scalloped
        let t = v[a] / (v[a] - v[b]), t0 = 0, t1 = 1, f0 = v[a], f1 = v[b];
        const qa = this.at(a), qb = this.at(b), ma = this.arm(a), mb = this.arm(b);
        for (let r = 0; r < 4; r++) {
          const y = f([qa[0] + (qb[0] - qa[0]) * t, qa[1] + (qb[1] - qa[1]) * t, qa[2] + (qb[2] - qa[2]) * t], ma + (mb - ma) * t);
          if (Math.abs(y) < 0.002) break;
          if (y > 0 === f0 > 0) { t0 = t; f0 = y; } else { t1 = t; f1 = y; }
          t = r % 2 ? (t0 + t1) / 2 : t0 + ((t1 - t0) * f0) / (f0 - f1);
        }
        for (const k of ['p', 'q', 'n'] as const) for (let c = 0; c < 3; c++) o[k].push(this[k][a * 3 + c] + (this[k][b * 3 + c] - this[k][a * 3 + c]) * t);
        o.ao.push(this.ao[a] + (this.ao[b] - this.ao[a]) * t); o.id.push(-1);
        const m = new Map<number, number>();
        for (const [s, k] of [[a, 1 - t], [b, t]]) for (let c = 0; c < 4; c++) { const w = this.w[s * 8 + 4 + c] * k; if (w) m.set(this.w[s * 8 + c], (m.get(this.w[s * 8 + c]) ?? 0) + w); }
        const e = [...m].sort((x, y) => y[1] - x[1]).slice(0, 4), tot = e.reduce((s, x) => s + x[1], 0) || 1;
        for (let c = 0; c < 4; c++) o.w.push(e[c]?.[0] ?? 0);
        for (let c = 0; c < 4; c++) o.w.push(Math.round(((e[c]?.[1] ?? 0) / tot) * 255));
      }
      return j;
    };
    for (let i = 0; i < this.t.length; i += 3) {
      const T = [this.t[i], this.t[i + 1], this.t[i + 2]];
      const out: number[] = [];
      for (let k = 0; k < 3; k++) { const a = T[k], b = T[(k + 1) % 3]; if (v[a] > 0) out.push(keep(a)); if (v[a] > 0 !== v[b] > 0) out.push(mid(a, b)); }
      for (let k = 2; k < out.length; k++) o.t.push(out[0], out[k - 1], out[k]);
    }
    return o;
  }

  /** The strip between two heights. */
  band(y0: number, y1: number): Sheet { return this.cut((q) => q[1] - y0).cut((q) => y1 - q[1]); }

  /** Straightens cut edges, the way a sewn hem would. */
  even(times = 6): this {
    const N = this.count, e = new Map<number, [number, number] | null>(), nb = new Map<number, number[]>();
    for (let i = 0; i < this.t.length; i += 3) for (let k = 0; k < 3; k++) { const a = this.t[i + k], b = this.t[i + ((k + 1) % 3)], key = a < b ? a * N + b : b * N + a; e.set(key, e.has(key) ? null : [a, b]); }
    for (const x of e.values()) if (x) for (const [a, b] of [x, [x[1], x[0]]]) { const l = nb.get(a); if (l) l.push(b); else nb.set(a, [b]); }
    for (let r = 0; r < times; r++) {
      const next = new Map<number, V3>();
      for (const [i, l] of nb) if (l.length === 2) next.set(i, [0, 1, 2].map((k) => this.p[i * 3 + k] * 0.4 + (this.p[l[0] * 3 + k] + this.p[l[1] * 3 + k]) * 0.3) as V3);
      for (const [i, v] of next) for (let k = 0; k < 3; k++) this.p[i * 3 + k] = v[k];
    }
    return this;
  }

  /** Folds every open edge inwards, which gives cloth a visible thickness. */
  hem(depth: number): this {
    const N = this.count, e = new Map<number, [number, number] | null>();
    for (let i = 0; i < this.t.length; i += 3) for (let k = 0; k < 3; k++) { const a = this.t[i + k], b = this.t[i + ((k + 1) % 3)], key = a < b ? a * N + b : b * N + a; e.set(key, e.has(key) ? null : [a, b]); }
    const inner = new Map<number, number>();
    const fold = (i: number): number => {
      let j = inner.get(i);
      if (j === undefined) {
        inner.set(i, (j = this.count));
        for (let k = 0; k < 3; k++) this.p.push(this.p[i * 3 + k] - this.n[i * 3 + k] * depth);
        for (const a of [this.q, this.n]) a.push(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]);
        this.ao.push(this.ao[i] * 0.6); this.id.push(-1);
        for (let k = 0; k < 8; k++) this.w.push(this.w[i * 8 + k]);
      }
      return j;
    };
    for (const x of e.values()) if (x) { const [a, b] = x, c = fold(a), d = fold(b); this.t.push(b, a, c, b, c, d); }
    return this;
  }

  /** The outermost point of the front (or back) of this surface at a spot of the pattern. */
  spot(x: number, y: number, side: 1 | -1 = 1): { p: V3; n: V3; w: number[] } | null {
    let best = -1e9, hit: { p: V3; n: V3; w: number[] } | null = null;
    const { q, t } = this, row = (v: number): number => Math.floor((v + 9) * 4);
    if (!this.rows || this.rowsFor !== t.length) {
      this.rows = new Map(); this.rowsFor = t.length;
      for (let i = 0; i < t.length; i += 3) { const a = q[t[i] * 3 + 1], b = q[t[i + 1] * 3 + 1], c = q[t[i + 2] * 3 + 1]; for (let k = row(Math.min(a, b, c)); k <= row(Math.max(a, b, c)); k++) { const l = this.rows.get(k); if (l) l.push(i); else this.rows.set(k, [i]); } }
    }
    for (const i of this.rows.get(row(y)) ?? []) {
      const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3;
      const d = (q[b + 1] - q[c + 1]) * (q[a] - q[c]) + (q[c] - q[b]) * (q[a + 1] - q[c + 1]);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((q[b + 1] - q[c + 1]) * (x - q[c]) + (q[c] - q[b]) * (y - q[c + 1])) / d, v = ((q[c + 1] - q[a + 1]) * (x - q[c]) + (q[a] - q[c]) * (y - q[c + 1])) / d, r = 1 - u - v;
      if (u < -1e-3 || v < -1e-3 || r < -1e-3) continue;
      const z = (q[a + 2] * u + q[b + 2] * v + q[c + 2] * r) * side;
      if (z <= best) continue;
      best = z;
      const m = (s: number[]): V3 => [0, 1, 2].map((k) => s[a + k] * u + s[b + k] * v + s[c + k] * r) as V3;
      const j = u > v && u > r ? t[i] : v > r ? t[i + 1] : t[i + 2];
      hit = { p: m(this.p), n: m(this.n), w: this.w.slice(j * 8, j * 8 + 8) };
    }
    return hit;
  }

  /** The highest point over a spot of the ground plan. */
  top(x: number, z: number): V3 | null {
    let best = -1, d = 0.09;
    for (let i = 0; i < this.count; i++) { const e = Math.hypot(this.q[i * 3] - x, this.q[i * 3 + 2] - z) - (this.q[i * 3 + 1] + 8.2) * 0.2; if (e < d) { d = e; best = i; } }
    return best < 0 ? null : [this.p[best * 3], this.p[best * 3 + 1], this.p[best * 3 + 2]];
  }
}

/** Gathers finished pieces into one geometry. */
class Tailor {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private q: number[] = []; private fx: number[] = [];
  private si: number[] = []; private sw: number[] = []; private slot: number[] = []; private bk: number[] = []; private idx: number[] = [];

  /** `fx` is two spare numbers for the shader: skin [beard shadow, lip colour], hair [coverage, -], cloth [knit, -]. */
  sheet(...a: Parameters<Tailor['pieces']>): void { const g = this.pieces(...a); while (!g.next().done); }
  /** The same, a slice at a time, for the big ones. */
  *pieces(s: Sheet, hex: string, stuff: Stuff, slot: Slot, o: { fx?: (q: V3, i: number) => [number, number]; tint?: (q: V3, i: number) => number; q?: (i: number) => V3; blink?: (i: number) => V3; phase?: number; ao?: number } = {}): Generator<void, void> {
    const base = this.pos.length / 3, c = new THREE.Color(hex), soft = o.ao ?? 1;
    for (let i = 0; i < s.count; i++) {
      if (i % 1200 === 1199) yield;
      const q = s.at(i), k = o.tint ? o.tint(q, i) : 1, a = 1 - (1 - s.ao[i]) * soft;
      this.pos.push(s.p[i * 3], s.p[i * 3 + 1], s.p[i * 3 + 2]); this.nor.push(s.n[i * 3], s.n[i * 3 + 1], s.n[i * 3 + 2]);
      // Shadowed skin keeps its red, as light travels through it
      if (stuff === 0) this.col.push(c.r * k * Math.pow(a, 0.75), c.g * k * Math.pow(a, 1.15), c.b * k * Math.pow(a, 1.25)); else this.col.push(c.r * k * a, c.g * k * a, c.b * k * a);
      const r = o.q ? o.q(i) : q, f = o.fx ? o.fx(q, i) : [0, 0], b = o.blink ? o.blink(i) : [0, 0, 0];
      this.q.push(r[0], r[1], r[2]); this.fx.push(f[0], f[1], stuff); this.slot.push(slot); this.bk.push(b[0], b[1], b[2], o.phase ?? 0);
      for (let j = 0; j < 4; j++) { this.si.push(s.w[i * 8 + j]); this.sw.push(s.w[i * 8 + 4 + j]); }
    }
    for (const t of s.t) this.idx.push(base + t);
  }

  /** A solid object that moves with one bone. */
  solid(g: THREE.BufferGeometry, hex: string, stuff: Stuff, slot: Slot, bone: number | number[], k = 1): void {
    const s = new Sheet(), p = g.getAttribute('position'), n = g.getAttribute('normal');
    const w = typeof bone === 'number' ? [bone, 0, 0, 0, 255, 0, 0, 0] : bone;
    for (let i = 0; i < p.count; i++) { s.p.push(p.getX(i), p.getY(i), p.getZ(i)); s.n.push(n.getX(i), n.getY(i), n.getZ(i)); s.q.push(p.getX(i) * 10, p.getY(i) * 10, p.getZ(i) * 10); s.ao.push(1); s.id.push(-1); s.w.push(...w); }
    s.t = g.index ? [...g.index.array] : [...Array(p.count).keys()];
    this.sheet(s, hex, stuff, slot, { tint: () => k });
    g.dispose();
  }

  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), f = (a: number[], n: number): THREE.BufferAttribute => new THREE.BufferAttribute(new Float32Array(a), n);
    g.setAttribute('position', f(this.pos, 3)); g.setAttribute('normal', f(this.nor, 3)); g.setAttribute('color', f(this.col, 3));
    g.setAttribute('aQ', f(this.q, 3)); g.setAttribute('aFx', f(this.fx, 3)); g.setAttribute('aSlot', f(this.slot, 1)); g.setAttribute('aBlink', f(this.bk, 4));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(this.si), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(this.sw), 4, true));
    g.setIndex(this.idx);
    return g;
  }
}

// ---------- Who somebody is ----------
const TOPS = ['#2b3543', '#8f2f36', '#2f5f52', '#a88a5a', '#33507f', '#d5d9dd', '#54386f', '#44484f', '#7d5238', '#b8674a', '#e7dcc4', '#1f2a22'];
const SUITS = ['#23262d', '#1f2a40', '#3d4046', '#4a3b30', '#2c3631', '#5b5f66'];
const UNDER = ['#e9e7e1', '#cfd6dc', '#26282d', '#d9c7a4', '#9fb4c8'];
const TROUSERS = ['#2a3a55', '#a8997c', '#1c1d21', '#64614f', '#3f4d66', '#4a4038', '#7f838a', '#2f3a2e', '#1f2c44'];
const SKINS = ['#e8b899', '#d3a07c', '#b57f5a', '#93603f', '#784b33', '#5d3a28', '#deb08c'];
/** Ancestry behind each skin tone: European, African, East Asian. */
const ROOTS: V3[] = [[1, 0, 0], [0.6, 0, 0.4], [0.55, 0.25, 0.2], [0.35, 0.55, 0.1], [0.1, 0.9, 0], [0, 1, 0], [0.1, 0, 0.9]];
const HAIRS = ['#17120f', '#35241a', '#6e4a2c', '#231a16', '#94703f', '#4b2a1b', '#2a1c14'];
const SHOES = ['#17181c', '#dfe0e2', '#503624', '#26364c', '#8d8f93'];
const EYES = ['#3b2212', '#5b7d95', '#5d6b3c', '#2a170d', '#6b4a26'];

/** 0 tee, 1 hoodie, 2 suit, 3 open jacket, 4 dress, 5 uniform, 6 buttoned shirt. */
type Style = 0 | 1 | 2 | 3 | 4 | 5 | 6;
/** 0 short, 1 long, 2 bun, 3 ponytail, 4 curls, 5 swept, 6 cropped, 7 shaved, 8 bob. */
type Cut = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
interface Look { idx: number; fem: boolean; mix: number[]; top: string; legs: string; skin: string; hair: string; shoe: string; under: string; eye: string; style: Style; cut: Cut; beard: number; lips: number; hat?: string; glasses: boolean; pack: boolean; uniform?: Uniform; tie: string; slim: number }

function lookOf(idx: number, player: boolean, uniform?: Uniform): Look {
  const h = (k: number, o: number): number => hash(idx * k + o);
  const fem = !player && idx % 2 === 1;
  const tone = player ? 2 : Math.floor(h(7, 5) * SKINS.length);
  const old = uniform?.age ?? (player ? 0 : Math.max(0, h(13, 21) * 1.5 - 0.75));
  const roots = player ? [0.75, 0.15, 0.1] : ROOTS[tone];
  // Nobody is a pure average: push ancestry and sex around a little, so every face is its own
  const wob = [0, 1, 2].map((k) => roots[k] + (h(17, 31 + k) - 0.5) * 0.34);
  const sum = wob[0] + wob[1] + wob[2], g = player ? 1.06 : fem ? 0.04 - h(19, 3) * 0.12 : 0.92 + h(19, 3) * 0.2;
  const mix: number[] = [];
  for (const a of [1 - old, old]) for (const s of [g, 1 - g]) for (const e of wob) mix.push((a * s * e) / sum);
  const fit = player ? 0.45 : h(23, 7) * (fem ? 0.25 : 0.6), heavy = player ? 0 : Math.max(0, h(29, 9) * 1.1 - 0.5);
  mix.push(fem ? 0 : fit, fem ? 0 : heavy, fem ? fit : 0, fem ? heavy : 0);
  const style: Style = uniform?.suit ? 2 : uniform?.coat ? 3 : uniform ? 5 : player ? 3 : fem ? ([0, 3, 4, 1, 6, 4, 2] as const)[Math.floor(hash(idx + 41) * 7)] : ([0, 1, 2, 3, 6, 1, 3] as const)[Math.floor(hash(idx + 41) * 7)];
  const curly = tone === 4 || tone === 5;
  const cut: Cut = player ? 5 : fem ? (curly ? ([4, 2, 4, 3] as const)[Math.floor(hash(idx + 77) * 4)] : ([1, 8, 2, 3, 1] as const)[Math.floor(hash(idx + 77) * 5)]) : curly ? ([6, 7, 4, 6] as const)[Math.floor(hash(idx + 77) * 4)] : ([0, 5, 6, 0, 5] as const)[Math.floor(hash(idx + 77) * 5)];
  const hat = uniform?.hat ?? (!player && idx % 9 === 4 && style !== 2 && style !== 4 ? ['#7d2a2a', '#23405c', '#2b2d33'][idx % 3] : undefined);
  const hairC = new THREE.Color(player ? '#211813' : HAIRS[tone >= 3 ? [0, 3, 6][idx % 3] : tone === 6 ? [0, 3][idx % 2] : Math.floor(h(5, 2) * HAIRS.length)]).lerp(new THREE.Color(old > 0.85 ? '#cbc8c2' : '#9a9894'), clamp(old * 1.5 - 0.15));
  return {
    idx, fem, mix, style, hat, uniform: uniform?.suit || uniform?.coat ? undefined : uniform, slim: h(3, 11),
    cut: hat && (cut === 4 || cut === 0 || cut === 5 || cut === 2) ? 6 : cut,
    top: uniform?.jacket ?? (player ? '#26384f' : style === 2 ? SUITS[Math.floor(hash(idx + 3) * SUITS.length)] : TOPS[Math.floor(hash(idx + 3) * TOPS.length)]), legs: uniform?.pants ?? (player ? '#23272f' : style === 2 ? SUITS[Math.floor(hash(idx + 3) * SUITS.length)] : TROUSERS[Math.floor(h(3, 11) * TROUSERS.length)]),
    skin: player ? '#bd8a66' : SKINS[tone], hair: '#' + hairC.getHexString(), shoe: uniform?.coat ? '#5a3a22' : uniform ? '#14151a' : style === 2 ? ['#17181c', '#3a2418'][idx % 2] : player ? '#dfe0e2' : SHOES[Math.floor(h(11, 1) * SHOES.length)],
    under: player ? '#d9d6cf' : UNDER[idx % UNDER.length], eye: player ? '#4a2c17' : tone >= 2 ? EYES[[0, 3][idx % 2]] : EYES[idx % 5],
    beard: fem ? 0 : player ? 0.4 : [0.12, 0.3, 1, 0.2, 0.55][Math.floor(h(31, 4) * 5)], lips: fem ? 0.35 + h(37, 2) * 0.5 : 0,
    glasses: !player && !uniform && idx % 8 === 5, pack: idx % 6 === 1 && !player && !uniform && style !== 4 && style !== 2, tie: ['#7a2430', '#23395c', '#2f4f3c'][idx % 3],
  };
}

// ---------- Patterns, drawn on the neutral body (decimetres; hips 0.5, chest 4, chin 6.2, eyes 7.28, crown 8.5) ----------
/** Above zero where hair grows: a real hairline with temples, sideburns and nape. */
const HAIRLINE = [[0, 7.99], [0.35, 8.0], [0.6, 7.93], [0.82, 7.72], [1.05, 7.6], [1.22, 7.34], [1.34, 7.02], [1.5, 7.0], [1.62, 7.36], [2.0, 7.36], [2.2, 6.9], [2.5, 6.55], [3.15, 6.45]] as const;
const scalp = ([x, y, z]: V3): number => {
  const h = y - along(HAIRLINE, Math.atan2(Math.abs(x), z - 0.62));
  return Math.abs(x) > 0.77 && y < 7.42 ? Math.min(h, -0.05 - (Math.abs(x) - 0.77)) : h; // not on the ears
};
/** Above zero where a beard grows. */
const jaw = ([x, y, z]: V3): number => {
  const a = Math.abs(x), cheek = along([[0, 6.8], [0.24, 6.78], [0.34, 6.62], [0.5, 6.66], [0.68, 6.95], [0.8, 7.1]], a);
  const mouth = Math.hypot(x / 0.31, (y - 6.6) / 0.115) - 1;
  return Math.min(cheek - y, mouth * 0.12, y - (6.1 + a * 0.28), z - 0.5, 0.79 - a);
};
/** Crew neckline, measured outwards from the neck: low at the collarbones, high at the back. */
const neck = ([x, y, z]: V3): number => Math.hypot(x, (z - 0.2) * 0.95) + (6.2 - y) * 0.45 - 0.78 - 0.27 * ss(-0.3, 0.95, z);

/** Builds everything somebody wears and is, a piece at a time. lod 0 = face to face, 1 = across the street, 2 = far away. */
function* tailor(o: Look, lod: number, shape: Shape): Generator<void, THREE.BufferGeometry> {
  const T = new Tailor(), k = shape.k, { fem, style, idx, uniform } = o;
  const near = lod === 0, far = lod === 2;
  const J = shape.joint;
  const soft = [7, 3, 1][lod];
  const cloth = Sheet.of(shape, ['cloth'], lod);
  /** Cloth over the body: relaxed so it hangs, then lifted off by dm. */
  const drape = (by: (q: V3, arm: number) => number, times = soft): Sheet => {
    const s = cloth.copy().relax(times, (i) => { const y = cloth.q[i * 3 + 1]; return (0.5 - 0.4 * ss(5.0, 6.0, y) - 0.4 * ss(-6.6, -7.4, y)) * (1 - 0.68 * cloth.arm(i) * ss(5.2, 4.2, y)); });
    return s.lift((q, a) => by(q, a) * k).normals();
  };
  const trim = near ? 0.0045 : 0.006;
  const finish = (s: Sheet, d = trim): Sheet => (far ? s : s.even().hem(d));
  /** A patch of cloth laid on a surface: rows from y0 to y1 between two edges. */
  const panel = (on: Sheet, y0: number, y1: number, left: (y: number) => number, right: (y: number) => number, lift: number, hex: string, stuff: Stuff = 1, slot: Slot = 1, side: 1 | -1 = 1, across = 3, tint = 1): void => {
    const s = new Sheet(), rows = Math.max(2, Math.round(Math.abs(y1 - y0) / (near ? 0.16 : 0.34)));
    let full = 0;
    grid: for (let r = 0; r <= rows; r++, full++) for (let c = 0; c <= across; c++) {
      const y = y0 + ((y1 - y0) * r) / rows, x = left(y) + ((right(y) - left(y)) * c) / across, h = on.spot(x, y, side);
      if (!h) { const cut = r * (across + 1); for (const k of ['p', 'n', 'q'] as const) s[k].length = cut * 3; s.ao.length = s.id.length = cut; s.w.length = cut * 8; break grid; }
      for (let a = 0; a < 3; a++) s.p.push(h.p[a] + h.n[a] * lift);
      s.n.push(...h.n); s.q.push(x, y, h.p[2] * 10); s.ao.push(1); s.id.push(-1); s.w.push(...h.w);
    }
    const flip = (y1 > y0) === (right(y0) > left(y0)) === (side > 0), W = across + 1;
    if (full < 2) return;
    for (let r = 0; r < full - 1; r++) for (let c = 0; c < across; c++) { const a = r * W + c, b = a + 1, d = a + W, e = d + 1; if (flip) s.t.push(a, b, e, a, e, d); else s.t.push(a, e, b, a, d, e); }
    T.sheet(s.normals().hem(lift + 0.002), hex, stuff, slot, { tint: () => tint });
  };
  const button = (on: Sheet, x: number, y: number, r: number, hex: string, lift = 0.002): void => {
    const h = on.spot(x, y);
    if (!h) return;
    const g = new THREE.CylinderGeometry(r, r, 0.0025, 10);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...h.n).normalize()));
    g.translate(h.p[0] + h.n[0] * lift, h.p[1] + h.n[1] * lift, h.p[2] + h.n[2] * lift);
    T.solid(g, hex, 3, 1, h.w);
  };
  const isArm = (q: V3, arm: number): boolean => arm > 0.5 && q[1] < 4.3;
  const long = style !== 0 && style !== 4;
  const knit = (v: number) => (): [number, number] => [v, 0];
  const wear = (q: V3): number => 0.97 + 0.06 * Math.sin(q[1] * 2.3 + idx) * Math.sin(q[0] * 3.1 + q[2] * 2.2);

  yield;
  // ---------- Trousers or skirt ----------
  const loose = style === 2 ? 0.1 : fem ? 0.04 + o.slim * 0.1 : 0.08 + o.slim * 0.1;
  if (style !== 4) {
    const leg = drape((q) => 0.06 + loose * 0.4 + (0.32 + loose * 1.4) * ss(-3.6, -7.2, q[1]) * 0.42 + loose * 0.7 * ss(-0.8, -2.5, q[1])).cut(([, y], a) => (a > 0.3 ? -1 : 2.05 - y));
    yield;
    const hemY = style === 2 ? -7.55 : -7.35;
    const pants = leg.cut(([, y]) => y - hemY);
    yield;
    const denim = !uniform && style !== 2 && ['#2a3a55', '#3f4d66', '#1f2c44'].includes(o.legs);
    // Denim fades on the thighs and seat
    T.sheet(finish(pants.copy()), o.legs, 1, 2, { fx: knit(denim ? 1 : 0.3), tint: (q) => wear(q) * (denim ? 0.9 + 0.55 * ss(-3.4, -1.6, q[1]) * ss(0.4, -0.9, q[1]) * ss(0.2, 0.9, q[2]) : 1) });
    yield;
    if (!far) {
      T.sheet(pants.band(1.56, 2.0).lift(0.004).even().hem(0.005), style === 5 || style === 6 ? '#17161a' : shade(o.legs, 0.9), style === 5 || style === 6 ? 3 : 1, 3);
      yield;
      if (style === 5 || style === 6) { const h = pants.spot(0, 1.78); if (h) { const g = new THREE.BoxGeometry(0.036, 0.028, 0.004); g.translate(h.p[0], h.p[1], h.p[2] + 0.008); T.solid(g, '#a9a7a0', 3, 3, B.body); } }
      if (near) { // fly, side pockets and seat pockets
        panel(pants, 0.1, 1.5, () => -0.02, () => 0.16, 0.0012, o.legs, 1, 2, 1, 2, 0.93);
        yield;
        for (const s of [-1, 1]) { panel(pants, 0.55, 1.5, (y) => s * (1.2 + (1.5 - y) * 0.2), (y) => s * (1.25 + (1.5 - y) * 0.2), 0.002, shade(o.legs, 0.6), 1, 2, 1, 1); if (style !== 2) panel(pants, -0.1, 0.95, () => s * 0.38, () => s * 1.18, 0.0018, o.legs, 1, 2, -1, 4, 0.94); }
      }
    }
  } else {
    const len = [-2.9, -2.2, -4.6][idx % 3];
    const skirt = Sheet.of(shape, ['skirt'], lod).relax(soft).lift((q) => (0.2 + 0.08 * ss(1, -3, q[1]) * (1 + Math.sin(Math.atan2(q[2] - 0.2, q[0]) * 9)) ) * k).normals().cut(([, y]) => Math.min(y - len, 1.72 - y));
    yield;
    T.sheet(finish(skirt), o.top, 1, 1, { fx: knit(0.2), tint: (q) => wear(q) * (0.9 + 0.12 * Math.sin(Math.atan2(q[2] - 0.2, q[0]) * 9)) });
    yield;
    if (!far) T.sheet(cloth.copy().relax(soft).cut((_, a) => 0.4 - a).band(1.49, 1.75).lift(0.29 * k).even().hem(0.01), idx % 2 && idx % 3 ? '#2a1d16' : shade(o.top, 0.8), idx % 2 && idx % 3 ? 3 : 1, 1);
    if (!far) T.sheet(cloth.cut((q, a) => Math.min(0.3 - a, q[2] - 0.35)).band(-1.8, 1.2).lift(0.005), shade(o.top, 0.62), 1, 1); // a slip, for sitting down
    const legs = Sheet.of(shape, ['leg'], Math.min(1, lod)).lift(0.001);
    T.sheet(legs, o.skin, 0, 0, { fx: () => [0, 0] });
    yield;
  }

  yield;
  // ---------- Shoes, shaped over the foot with a rubber sole ----------
  {
    const ground = J.sole[1] - 0.12 * k, sport = o.shoe === '#dfe0e2' || o.shoe === '#8d8f93' || o.shoe === '#26364c' || (style === 3 && !fem && o.shoe !== '#5a3a22');
    const low = fem && style === 4;
    const foot = cloth.copy().relax(near ? 4 : 1, (i) => (cloth.q[i * 3 + 1] < -7 ? 0.5 : 0)).cut(([, y], a) => (a > 0.3 ? -1 : -7.0 - y)).lift(((sport ? 0.13 : 0.08)) * k).normals();
    yield;
    const line = low ? -7.86 : -8.02;
    const upper = foot.cut(([, y, z]) => (low ? -7.62 - ss(0, 0.9, z) * 0.2 : sport ? -7.32 : -7.3) - y).cut(([, y]) => y - line);
    yield;
    T.sheet(finish(upper, 0.004), o.shoe, 3, 3, { tint: (q) => (near ? 0.94 + 0.06 * Math.sin(q[2] * 9) : 1) });
    yield;
    const sole = foot.cut(([, y]) => line - y);
    yield;
    for (let i = 0; i < sole.count; i++) { // flat on the ground, standing a little proud of the upper
      const y = sole.p[i * 3 + 1] - ground, e = 1 - ss(0, 0.028, y);
      sole.p[i * 3 + 1] = ground + (y < 0.012 ? 0 : y);
      sole.p[i * 3] += sole.n[i * 3] * 0.004 * (1 - e * 0.3); sole.p[i * 3 + 2] += sole.n[i * 3 + 2] * 0.004 * (1 - e * 0.3);
    }
    T.sheet(sole.normals(), sport ? '#e6e5e0' : '#141416', 3, 3, { ao: 0.4 });
    yield;
    if (near && !low) for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { // laces
      const z = 0.75 + i * 0.16, a = foot.top(s * 1.33, z);
      if (!a) continue;
      const g = new THREE.CapsuleGeometry(0.0022, 0.03, 3, 6); g.rotateZ(Math.PI / 2); g.rotateY((i % 2 ? 0.16 : -0.16)); g.translate(a[0], a[1] + 0.002, a[2]);
      T.solid(g, sport ? '#f4f3ef' : '#0e0e10', 1, 3, s > 0 ? B.rlLow : B.llLow);
    }
  }

  yield;
  // ---------- Tops ----------
  const under = style === 2 || style === 3;
  const teeHem = style === 4 ? 1.4 : style === 5 || style === 6 ? 1.62 : 0.5;
  const fit = fem ? 0.75 : 1;
  /** Shirt or tee: also what shows beneath an open jacket. */
  const tee = drape(([, y, z], a) => 0.07 + (a > 0.5 ? 0.07 : (0.05 + 0.1 * ss(4.2, 1.4, y)) * fit + (z < 0 ? 0.05 : 0)) * (style === 6 || style === 5 ? 1.15 : 1));
  yield;
  const sleeve = style === 0 ? 3.45 - o.slim * 0.4 : style === 4 ? 4.0 : 0.92;
  const teeC = under ? (style === 2 ? '#e9e8e4' : o.under) : o.top;
  let shirt = tee.cut(neck);
  if (!under) shirt = shirt.cut((q, a) => (isArm(q, a) ? q[1] - sleeve : q[1] - teeHem + (style === 6 ? 0 : 0)));
  else shirt = shirt.cut((q, a) => (a > 0.35 ? -1 : q[1] - (style === 2 ? 1.66 : 0.75))).cut(([x, , z]) => Math.min(1.0 - Math.abs(x), z - 0.1)); // only the part an open jacket shows
  if (style !== 1) T.sheet(finish(shirt.copy()), teeC, 1, 1, { fx: knit(under || style === 5 || style === 6 ? 0.2 : 0.6), tint: wear });
  /** A folded collar around the neck; opens in front. */
  const collar = (on: Sheet, hex: string, gap: number, deep: number, up: number, out: number): void => {
    const band = on.cut((q) => neck(q) + up).cut((q) => deep - neck(q) + Math.max(0, q[2] - 0.5) * 0.25 - (style === 2 && on === tee ? 0.22 * ss(0.5, 0, q[2]) : 0)).cut(([x, y, z]) => (z > 0.3 ? Math.abs(x) - gap - Math.max(0, 5.62 - y) * 0.6 : 1));
    band.lift((q) => (out + 0.05 * clamp((neck(q) + up) / (deep + up))) * k);
    T.sheet(band.normals().even().hem(0.006), hex, 1, 1, { fx: knit(0.2) });
  };
  yield;
  if (!far) {
    if (style === 0) T.sheet(tee.cut(neck).cut((q) => 0.17 - neck(q)).lift(0.0025).even().hem(0.004), shade(o.top, 0.9), 1, 1, { fx: knit(0.9) });
    if (style === 3) T.sheet(tee.cut(neck).cut((q) => 0.17 - neck(q)).cut(([, , z]) => z - 0.1).lift(0.002).even().hem(0.004), shade(teeC, 0.92), 1, 1, { fx: knit(0.9) });
    if (style === 6 || style === 5) {
      panel(shirt, teeHem + 0.05, 5.4, () => -0.13, () => 0.13, 0.0025, o.top, 1, 1, 1, 2, 1.04);
      yield;
      if (near) for (let i = 0; i < 7; i++) button(shirt, 0, 2.0 + i * 0.52, 0.0052, style === 5 ? '#b9bcc2' : '#ece9e2', 0.0045);
      collar(tee, shade(o.top, 1.05), 0.05, 0.24, 0.12, 0.06);
      yield;
      for (const s of [-1, 1]) if (near || style === 5) { panel(shirt, 3.35, 4.1, () => s * 0.42, () => s * 1.02, 0.003, o.top, 1, 1, 1, 3, 0.97); if (style === 5) panel(shirt, 3.95, 4.18, () => s * 0.4, () => s * 1.04, 0.006, o.top, 1, 1, 1, 3, 0.9); }
      yield;
      if (uniform) { const h = shirt.spot(0.72, 4.45); if (h) { const g = new THREE.SphereGeometry(1, 10, 6); g.scale(0.019, 0.024, 0.005); g.translate(h.p[0], h.p[1], h.p[2] + 0.004); T.solid(g, '#c9ccd1', 3, 3, B.body); } }
      T.sheet(shirt.cut((q, a) => (isArm(q, a) ? 1.3 - q[1] : -1)).lift(0.002).even().hem(0.005), shade(o.top, 0.96), 1, 1, { fx: knit(0.2) });
      yield;
    }
  }
  yield;
  if (uniform?.stripe) for (const y of [2.2, 3.12]) T.sheet(shirt.band(y - 0.13, y + 0.13).lift(0.0042), uniform.stripe, 1, 1);

  if (style === 1 || style === 2 || style === 3) {
    const thick = style === 1 ? 0.15 : 0.17;
    const body = drape(([, y], a) => thick + (a > 0.5 ? 0.02 + 0.03 * ss(3.4, 1.2, y) : 0.1 * ss(4.3, 1.4, y) * fit));
    yield;
    const hem = style === 2 ? -0.35 : style === 1 ? 0.45 : 0.6, cuff = style === 2 ? 0.98 : 0.86;
    const open = style === 1 ? null : style === 2 ? (y: number): number => (y > 2.5 ? (y - 2.5) * 0.235 : Math.max(0, 1.5 - y) * 0.12) : (y: number): number => 0.36 + Math.max(0, y - 3.4) * 0.1;
    yield;
    let coat = body.cut((q) => neck(q) + (style === 1 ? 0.02 : 0.1)).cut((q, a) => (isArm(q, a) ? q[1] - cuff : q[1] - hem));
    if (open) coat = coat.cut(([x, y, z]) => (z > 0.15 ? Math.abs(x) - open(y) : 1));
    yield;
    T.sheet(finish(coat.copy(), 0.009), o.top, 1, 1, { fx: knit(style === 1 ? 0.8 : style === 2 ? 0.1 : 0.35), tint: wear });
    yield;
    if (!far) {
      if (style === 1) {
        for (const f of [(q: V3, a: number): number => (isArm(q, a) ? 1.2 - q[1] : -1), (q: V3, a: number): number => (isArm(q, a) ? -1 : 0.85 - q[1])]) T.sheet(coat.cut(f).lift(-0.004).even().hem(0.006), shade(o.top, 0.88), 1, 1, { fx: knit(1) });
        yield;
        panel(coat, 1.0, 2.35, (y) => -0.92 + Math.max(0, y - 1.6) * 0.4, (y) => 0.92 - Math.max(0, y - 1.6) * 0.4, 0.004, o.top, 1, 1, 1, 6, 0.95);
        yield;
        for (const s of [-1, 1]) { panel(coat, 4.15 - (s > 0 ? 0.12 : 0), 5.3, () => s * 0.2 - 0.022, () => s * 0.2 + 0.022, 0.005, '#dcdbd6', 1, 1, 1, 1); if (near) button(coat, s * 0.2, 5.28, 0.006, '#9b9a96', 0.003); }
        // The hood, folded down behind the neck
        const c: V3 = [0, J.neck[1] - 0.012, J.neck[2] + 0.018], R = near ? 26 : 14, S = near ? 10 : 7, g = new THREE.BufferGeometry(), v: number[] = [], t: number[] = [];
        for (let i = 0; i <= R; i++) for (let j = 0; j <= S; j++) {
          const a = -2.75 + (5.5 * i) / R, back = (1 + Math.cos(a)) / 2, b = (j / S) * Math.PI * 2, end = ss(0, 0.16, Math.min(i, R - i) / R), r = (0.002 + 0.016 * end + 0.03 * back) * (1 + 0.12 * Math.sin(a * 5 + b * 2)), rr = 0.082 + 0.018 * back + Math.cos(b) * r;
          v.push(c[0] + Math.sin(a) * rr * (fem ? 0.9 : 1), c[1] - 0.034 - 0.014 * (1 - end) + 0.05 * back + Math.sin(b) * r * 1.25 - Math.max(0, Math.cos(b)) * back * 0.05, c[2] - Math.cos(a) * rr * 0.98);
        }
        for (let i = 0; i < R; i++) for (let j = 0; j < S; j++) { const a = i * (S + 1) + j; t.push(a, a + S + 1, a + 1, a + 1, a + S + 1, a + S + 2); }
        g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(t); g.computeVertexNormals();
        T.solid(g, shade(o.top, 0.93), 1, 1, B.body);
      } else if (style === 2) {
        collar(tee, '#f0efec', 0.03, 0.2, 0.16, 0.05);
        yield;
        panel(shirt, 2.5, 5.42, (y) => -along([[1.6, 0], [1.85, 0.17], [4.9, 0.09], [5.25, 0.06], [5.3, 0.11], [5.42, 0.1]], y), (y) => along([[1.6, 0], [1.85, 0.17], [4.9, 0.09], [5.25, 0.06], [5.3, 0.11], [5.42, 0.1]], y), 0.007, o.tie, 1, 1, 1, 2);
        yield;
        for (const s of [-1, 1]) { // notched lapels
          panel(coat, 2.55, 4.72, (y) => s * (open!(y) + 0.012), (y) => s * (open!(y) + 0.02 + Math.pow((y - 2.55) / 2.17, 0.8) * 0.42), 0.006, o.top, 1, 1, 1, 3, 1.12);
          yield;
          panel(coat, 4.8, 5.5, (y) => s * (open!(y) + 0.012), (y) => s * (open!(y) + 0.36 - (y - 4.8) * 0.25), 0.007, o.top, 1, 1, 1, 3, 1.08);
          yield;
          panel(coat, 0.95, 1.22, () => s * 0.62, () => s * 1.3, 0.005, o.top, 1, 1, 1, 4, 0.9);
          yield;
        }
        T.sheet(body.cut((q) => neck(q) + 0.24).cut((q) => 0.42 - neck(q)).cut(([, , z]) => 0.55 - z).lift(0.007).even().hem(0.008), o.top, 1, 1, { tint: () => 1.06 });
        yield;
        panel(coat, 3.85, 4.02, () => 0.75, () => 1.15, 0.005, '#eceae4', 1, 1, 1, 2);
        yield;
        if (near) { button(coat, 0.05, 2.42, 0.0085, '#101114', 0.003); button(coat, 0.14, 1.5, 0.0085, '#101114', 0.003); }
        T.sheet(tee.cut((q, a) => (isArm(q, a) ? Math.min(q[1] - 0.8, 1.25 - q[1]) : -1)).lift(0.004).even().hem(0.004), '#f0efec', 1, 1);
        yield;
      } else {
        collar(body, shade(o.top, 1.08), 0.32, 0.3, 0.14, 0.04);
        yield;
        for (const s of [-1, 1]) { // zip, pocket welts
          panel(coat, hem + 0.05, 5.45, (y) => s * (open!(y) + 0.012), (y) => s * (open!(y) + 0.06), 0.003, '#8f9196', 3, 1, 1, 1, 0.8);
          yield;
          panel(coat, 1.35, 2.25, (y) => s * (0.98 + (2.25 - y) * 0.22), (y) => s * (1.07 + (2.25 - y) * 0.22), 0.004, shade(o.top, 0.8), 1, 1, 1, 1);
          yield;
        }
        for (const f of [(q: V3, a: number): number => (isArm(q, a) ? 1.18 - q[1] : -1), (q: V3, a: number): number => (isArm(q, a) ? -1 : 0.92 - q[1])]) T.sheet(coat.cut(f).lift(0.0015).even().hem(0.007), shade(o.top, 0.86), 1, 1, { fx: knit(1) });
      }
    }
  }
  yield;
  if (o.pack && !far) { // backpack with straps
    const on = style === 0 || style === 6 ? shirt : drape(() => 0.36);
    const h = on.spot(0, 3.7, -1);
    if (h) {
      const c = ['#a44a22', '#274a86', '#2c5a3c'][idx % 3], g = new THREE.CapsuleGeometry(0.11, 0.17, 6, 16); g.scale(1.15, 1, 0.62); g.translate(0, h.p[1] - 0.05, h.p[2] - 0.058); T.solid(g, c, 1, 1, B.body);
      const f = new THREE.CapsuleGeometry(0.075, 0.05, 5, 14); f.scale(1.2, 1, 0.5); f.translate(0, h.p[1] - 0.12, h.p[2] - 0.115); T.solid(f, c, 1, 1, B.body, 0.85);
      for (const s of [-1, 1]) panel(on, 2.4, 5.55, (y) => s * (0.98 - Math.max(0, y - 4.6) * 0.12) - 0.13, (y) => s * (0.98 - Math.max(0, y - 4.6) * 0.12) + 0.13, 0.006, '#23242a', 1, 1, 1, 2);
    }
  }

  yield;
  // ---------- Skin ----------
  const face = Sheet.of(shape, ['head'], lod), A = bodies();
  yield;
  const bare = style === 0 || style === 4;
  const eye = (side: number): V3 => [side * Math.abs(J.eye[0]), J.eye[1], J.eye[2]];
  /** Where a lid or lash vertex goes when the eye shuts, as an offset. */
  const shut = (s: Sheet) => (i: number): V3 => {
    const v = s.id[i], l = v < 0 ? 0 : A.lid[v];
    if (!l) return [0, 0, 0];
    const up = l < 128, a = up ? (l / 127) * 0.62 : ((l - 128) / 127) * -0.12, c = eye(Math.sign(s.q[i * 3]) || 1);
    const y = s.p[i * 3 + 1] - c[1], z = s.p[i * 3 + 2] - c[2];
    return [0, y * Math.cos(a) - z * Math.sin(a) - y, (y * Math.sin(a) + z * Math.cos(a)) * 1.03 - z];
  };
  const phase = hash(idx + 5) * 40;
  const headSkin = face.cut((q) => (bare || style === 3 ? 0.32 : 0.5) - neck(q));
  yield;
  yield* T.pieces(headSkin, o.skin, 0, 0, { fx: () => [o.beard, o.lips], phase, blink: near ? shut(headSkin) : undefined });
  yield;
  const arms = Sheet.of(shape, ['arm'], lod).cut((q) => (bare ? sleeve + 0.14 : 1.25) - q[1]);
  yield;
  if (arms.count) T.sheet(arms, o.skin, 0, 0);
  yield;
  const hands = Sheet.of(shape, ['hand'], Math.min(2, lod + 1));
  yield;
  for (let i = 0; i < hands.count; i++) { // fingers bend at two joints, the thumb at one, and all of it at the wrist
    const [x, y, z] = hands.at(i), r = x > 0, put = (...v: number[]): void => v.forEach((q, k) => { hands.w[i * 8 + k] = q; });
    if (y > 0.64) continue; // the seam with the forearm is above here, and has to stay shut
    if (y > 0.08 || (y > -0.14 && z > 1 && Math.abs(x) < 1.82)) {
      const w = Math.round(ss(0.64, 0.16, y) * 255), h = Math.round(ss(0.6, 0.95, z) * ss(0.6, 0.3, y) * w);
      put(r ? B.raLow : B.laLow, r ? B.rw : B.lw, r ? B.rh : B.lh, 0, 255 - w, w - h, h, 0);
      continue;
    }
    const m = ss(0.08, -0.14, y), t = ss(-0.3, -0.48, y) * m;
    put(r ? B.rw : B.lw, r ? B.rk : B.lk, r ? B.rt : B.lt, 0, 255 - Math.round((m - t) * 255) - Math.round(t * 255), Math.round((m - t) * 255), Math.round(t * 255), 0);
  }
  T.sheet(hands, o.skin, 0, 0, { ao: 0.8 });
  yield;
  if (!far) {
    const eyes = Sheet.of(shape, ['eye'], 0), look: V3[] = [];
    yield;
    for (const s of [-1, 1]) {
      const c: V3 = [0, 0, 0]; let m = 0;
      for (let i = 0; i < eyes.count; i++) if (Math.sign(eyes.q[i * 3]) === s) { m++; for (let a = 0; a < 3; a++) c[a] += eyes.p[i * 3 + a]; }
      for (let i = 0; i < eyes.count; i++) if (Math.sign(eyes.q[i * 3]) === s) { const d = [0, 1, 2].map((a) => eyes.p[i * 3 + a] - c[a] / m), l = Math.hypot(...d) || 1; look[i] = d.map((x) => x / l) as V3; for (let a = 0; a < 3; a++) eyes.n[i * 3 + a] = look[i][a]; }
    }
    eyes.ao.fill(1);
    T.sheet(eyes, o.eye, 4, 3, { q: (i) => look[i] });
    yield;
    if (near) {
      const lash = Sheet.of(shape, ['lash'], 0);
      T.sheet(lash, fem ? '#0c0908' : shade(o.hair, 0.5), 5, 3, { q: (i) => [A.lash[lash.id[i]] / 255, A.lash[A.n + lash.id[i]] / 255, lash.q[i * 3 + 1] > 7.28 ? 1 : 0], phase, blink: shut(lash), ao: 0 });
      yield;
    }
  }

  yield;
  // ---------- Hair ----------
  const R = rng(idx * 977 + 13), hs = new Sheet(), cover: number[] = [], shine: number[] = [];
  // The skull as an ellipsoid, for hair to lie on
  let hx = 0, top = 0, back = 1e9, fore = -1e9;
  for (let i = 0; i < face.count; i++) { const q = face.at(i); if (q[1] < 7.45) continue; hx = Math.max(hx, Math.abs(face.p[i * 3])); top = Math.max(top, face.p[i * 3 + 1]); back = Math.min(back, face.p[i * 3 + 2]); fore = Math.max(fore, face.p[i * 3 + 2]); }
  const skull = { x: 0, y: J.eye[1] + 0.012, z: (back + fore) / 2, rx: hx, ry: top - J.eye[1] - 0.012, rz: (fore - back) / 2 };
  const chest = { y: J.shoulder[1] - 0.075, z: J.shoulder[2] + 0.004, rx: J.shoulder[0] + 0.035, ry: 0.145, rz: 0.115 };
  const push = (p: V3, e: { y: number; z: number; rx: number; ry: number; rz: number }, m: number, down: boolean): V3 | null => {
    const x = p[0] / (e.rx + m), y = down ? Math.max(0, (p[1] - e.y) / (e.ry + m)) : (p[1] - e.y) / (e.ry + m), z = (p[2] - e.z) / (e.rz + m), l = Math.hypot(x, down && p[1] < e.y ? 0 : y, z);
    if (l >= 1 || l < 1e-4) return null;
    return [p[0] / l, p[1] < e.y && down ? p[1] : e.y + (p[1] - e.y) / l, e.z + (p[2] - e.z) / l];
  };
  /** One card of strands: grows from a root, bends to the flow and gravity, and slides over the head and shoulders. */
  const lock = (root: V3, out: V3, flow: (p: V3, t: number) => V3, len: number, wide: number, segs: number, lift: number, fall: number, curl = 0, dark = 1, limit = 0): void => {
    let p = root, d = out;
    const step = len / segs, base = hs.count, col = Math.floor(R() * 8), tint = (0.82 + R() * 0.36) * dark, tw = R() * 6.28;
    let side: V3 = [1, 0, 0];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, f = flow(p, t), fl = Math.hypot(...f) || 1;
      const b = i === 0 ? 0.55 : 0.75;
      d = [0, 1, 2].map((a) => d[a] * (1 - b) + (f[a] / fl) * b) as V3;
      d[1] -= fall * t;
      if (curl) { d[0] += Math.sin(tw + t * 9) * curl; d[2] += Math.cos(tw + t * 9) * curl; }
      let n: V3 = [p[0] / skull.rx, (p[1] - skull.y) / skull.ry, (p[2] - skull.z) / skull.rz];
      if (p[1] < skull.y) n = [n[0], n[1] * 0.12, n[2]];
      const nl = Math.hypot(...n) || 1; n = [n[0] / nl, n[1] / nl, n[2] / nl];
      const away = d[0] * n[0] + d[1] * n[1] + d[2] * n[2]; // hair lies along the head instead of shooting off it
      if (i && away > 0 && c !== 4) d = [0, 1, 2].map((a) => d[a] - n[a] * away) as V3;
      const dl = Math.hypot(...d) || 1; d = [d[0] / dl, d[1] / dl, d[2] / dl];
      const s: V3 = [d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]], sl = Math.hypot(...s);
      if (sl > 0.08) side = [s[0] / sl, s[1] / sl, s[2] / sl];
      const w = wide * (i === 0 ? 0.7 : 1 - 0.45 * t * t) * 0.5, onBody = Math.round(255 * ss(J.neck[1] + 0.02, J.neck[1] - 0.05, p[1]));
      for (const e of [-1, 1]) {
        for (let a = 0; a < 3; a++) hs.p.push(p[a] + side[a] * w * e);
        const nn = [0, 1, 2].map((a) => n[a] + side[a] * e * 0.45), q = Math.hypot(...nn);
        hs.n.push(nn[0] / q, nn[1] / q, nn[2] / q);
        hs.q.push((col + 0.5 + e * 0.5) / 8, t * 0.98, 0); hs.id.push(-1); hs.ao.push(1); hs.w.push(B.head, B.body, 0, 0, 255 - onBody, onBody, 0, 0);
        cover.push(1); shine.push(tint * (0.62 + 0.42 * ss(0, 0.45, t)));
      }
      if (i) { const k0 = base + i * 2; hs.t.push(k0 - 2, k0 - 1, k0, k0 - 1, k0 + 1, k0); }
      let q: V3 = [p[0] + d[0] * step, p[1] + d[1] * step, p[2] + d[2] * step];
      q = push(q, skull, lift * Math.min(1, 0.25 + t * 2.5), false) ?? q;
      if (len > 0.12 && q[1] < J.neck[1] + 0.06) { const r = 0.062 + lift, z0 = J.neck[2] + 0.012, l = Math.hypot(q[0], q[2] - z0); if (l < r && l > 1e-4 && q[1] > chest.y) q = [(q[0] / l) * r, q[1], z0 + ((q[2] - z0) / l) * r]; q = push(q, chest, 0.02 + lift, true) ?? q; }
      if (len > 0.12 && q[1] < skull.y - 0.045 && q[2] > J.neck[2] + 0.015) { const w = 0.066 + lift * 0.6; if (Math.abs(q[0]) < w) q[0] = w * (Math.sign(root[0]) || 1); } // never across the throat
      if (limit && q[1] < limit) q[1] = limit;
      p = q;
    }
  };
  /** Roots spread evenly over the scalp. */
  const roots = function* (count: number, fn: (p: V3, n: V3, q: V3) => void): Generator<void, void> {
    const s = face.cut((q) => scalp(q) - 0.02), area: number[] = []; let sum = 0;
    for (let i = 0; i < s.t.length; i += 3) { const [a, b, c] = [s.t[i] * 3, s.t[i + 1] * 3, s.t[i + 2] * 3], u = [0, 1, 2].map((k) => s.p[b + k] - s.p[a + k]), v = [0, 1, 2].map((k) => s.p[c + k] - s.p[a + k]); area.push((sum += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]))); }
    let j = 0;
    for (let i = 0; i < count; i++) {
      if (i % 40 === 0) yield;
      const g = ((i + R()) / count) * sum; while (area[j] < g && j < area.length - 1) j++;
      let u = R(), v = R(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const [a, b, c] = [s.t[j * 3] * 3, s.t[j * 3 + 1] * 3, s.t[j * 3 + 2] * 3], m = (l: number[]): V3 => [0, 1, 2].map((k) => l[a + k] * (1 - u - v) + l[b + k] * u + l[c + k] * v) as V3;
      const q = m(s.q);
      if (!o.hat || q[1] < 7.72 + 0.12 * clamp(0.6 - q[2])) fn(m(s.p), m(s.n), q); // nothing grows through a hat
    }
  };
  const cap = (lift: number, fuzz: number, dark: number, solid = false): void => {
    const s = face.cut((q) => scalp(q) + 0.1).lift((q) => 0.0008 + lift * ss(-0.05, 0.5, scalp(q)) * (o.hat ? 1 - 0.8 * ss(7.55, 7.8, q[1]) : 1));
    T.sheet(s, o.hair, 2, 3, { tint: () => dark, ao: 0.3, q: (i) => (fuzz ? s.at(i) : [Math.atan2(s.q[i * 3], s.q[i * 3 + 2] - 0.62) * 0.9, 0.2 + (8.5 - s.q[i * 3 + 1]) * 0.12, 0]), fx: (q) => [solid ? 1 : clamp((scalp(q) + 0.1) / 0.24), fuzz] });
  };
  yield;
  const c = o.cut, more = near ? 1 : far ? 0.16 : 0.42, wider = near ? 1 : far ? 2.6 : 1.6;
  if (c === 6 || c === 7) { // clipper cut: a painted base and a few layers of short bristle
    cap(0.0004, 0.12, 0.85);
    yield;
    if (!far) for (let i = 1, N = near ? 6 : 2; i <= N; i++) { cap((c === 7 ? 0.0022 : 0.0075) * (i / N), 0.2 + 0.55 * (i / N), 0.7 + 0.4 * (i / N)); yield; }
    else if (c === 6) cap(0.006, 0, 0.95, true);
  } else if (c === 4) { // curls
    cap(0.016, 0, 0.62, true);
    yield;
    yield* roots(Math.round(620 * more), (p, n, q) => { const l = 0.03 + 0.03 * ss(0, 0.6, scalp(q)); lock(p, n, (_, t) => [n[0] + Math.sin(t * 7 + p[0] * 90) * 0.9, n[1] + 0.15 + Math.cos(t * 6 + p[2] * 90) * 0.6, n[2] + Math.cos(t * 8 + p[1] * 90) * 0.9], l, 0.017 * wider, near ? 5 : 3, 0.004, 0, 0.5); });
  } else {
    cap(c === 1 || c === 8 || c === 2 || c === 3 ? 0.005 : 0.004, 0, 0.6, far);
    yield;
    const part = (idx % 3 === 0 ? -1 : 1) * 0.03;
    if (c === 0 || c === 5) yield* roots(Math.round((c === 5 ? 760 : 800) * more), (p, n, q) => {
      const crown = ss(7.75, 8.15, q[1]), side: number = idx % 2 ? 1 : -1;
      if (c === 5) { // swept back off the forehead
        const l = 0.015 + 0.055 * crown;
        const down = ss(0.75, 0.1, q[2]);
        lock(p, n, () => [side * 0.35 * crown + n[0] * 0.25, 0.1 * crown - (1 - crown) * 0.9 + (q[2] > 1.1 ? 0.35 : 0) - down * 1.1, -0.75 - 0.2 * crown + down * 0.7], l, 0.011 * wider, near ? 5 : 3, 0.003 + 0.008 * crown + R() * 0.004, 0.25);
      } else { // short, falling forward and to one side
        const l = 0.015 + 0.033 * crown;
        const down = ss(0.6, 0.1, q[2]);
        lock(p, n, () => [side * 0.45 * crown + n[0] * 0.2, -0.25 - 0.7 * (1 - crown) - down * 0.8, 0.65 * crown * (1 - down) - down * 0.25], l, 0.011 * wider, near ? 4 : 2, 0.003 + 0.008 * crown + R() * 0.005, 0.2);
      }
    });
    if (c === 1 || c === 8) { // long, or a bob, from a side parting
      const L = c === 8 ? 0.215 : 0.36 + (idx % 5) * 0.015;
      yield* roots(Math.round(430 * more), (p, n, q) => {
        const s = Math.sign(p[0] - part) || 1, high = ss(7.6, 8.3, q[1]), front = ss(0.9, 1.3, q[2]);
        lock(p, n, (r, t) => {
          const over = ss(skull.y - 0.02, skull.y + 0.06, r[1]);
          return [s * (0.95 * over + 0.05), -0.35 - (1 - over) * 1.1, -0.35 * over - front * 0.75 * (1 - t) - (r[2] > skull.z + 0.03 && r[1] < skull.y + 0.02 ? 0.35 : 0)];
        }, L * (0.72 + 0.28 * high + R() * 0.1), 0.024 * wider, near ? 11 : far ? 5 : 7, 0.006 + R() * 0.012, 0.35, c === 8 ? 0.02 : 0.07, 0.85 + 0.15 * high, c === 8 ? J.neck[1] + 0.005 : 0);
      });
    }
    if (c === 2 || c === 3) { // tied back
      const tie: V3 = [0, c === 2 ? skull.y + 0.055 : skull.y + 0.03, back - 0.006];
      yield* roots(Math.round(420 * more), (p, n) => { const dist = Math.hypot(p[0] - tie[0], p[1] - tie[1], p[2] - tie[2]); lock(p, n, (r) => [tie[0] - r[0], tie[1] - r[1] + 0.02, tie[2] - r[2]], dist * 1.12, 0.018 * wider, near ? 7 : 4, 0.004 + R() * 0.004, 0); });
      if (c === 2) {
        const g = new THREE.SphereGeometry(0.03, 14, 10); g.scale(1.1, 1, 0.85); g.translate(tie[0], tie[1] + 0.006, tie[2] - 0.022); T.solid(g, o.hair, 3, 3, B.head, 0.55);
        const n0 = Math.round(90 * more) + 8;
        for (let i = 0; i < n0; i++) { if (i % 30 === 0) yield; const a = (i / n0) * 6.28 * 5, e = Math.sin(i * 1.7) * 0.9, m: V3 = [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), -Math.abs(Math.sin(e)) - 0.15], cx: V3 = [tie[0], tie[1] + 0.006, tie[2] - 0.022]; lock([cx[0] + m[0] * 0.034, cx[1] + m[1] * 0.031, cx[2] + m[2] * 0.029], m, (r) => { const v = [r[0] - cx[0], r[1] - cx[1]]; return [-v[1] - v[0] * 0.5, v[0] - v[1] * 0.5, -0.15 * (r[2] - cx[2] + 0.025)]; }, 0.055, 0.014 * wider, 5, 0.001, 0); }
      } else for (let i = 0, N = Math.round(90 * more) + 10; i < N; i++) { if (i % 30 === 0) yield; const a = R() * 6.28, r = R() * 0.016; lock([tie[0] + Math.cos(a) * r, tie[1] + Math.sin(a) * r, tie[2] - 0.004], [Math.cos(a) * 0.5, 0.2, -1], (_, t) => [Math.cos(a) * 0.16, -0.6 - t, -0.75 + t * 0.9], 0.24 + R() * 0.07, 0.022 * wider, near ? 9 : 5, 0.01 + R() * 0.008, 0.5, 0.04); }
    }
  }
  yield;
  if (near) for (const s of [-1, 1]) for (let i = 0; i < 120; i++) { // eyebrows, hair by hair
    if (i % 30 === 0) yield;
    const t = (i + R()) / 120, x = 0.125 + t * 0.43, y = 7.44 + 0.068 * Math.sin(Math.min(1, t * 1.25) * 1.9) - 0.035 * t + (R() - 0.5) * 0.062 * (1 - t * 0.65), h = face.spot(s * x, y);
    if (!h) continue;
    const l = 0.0068 * (0.8 + R() * 0.5), up = 0.9 * (1 - t) - 0.25 * t, d: V3 = [s * (0.8 + t * 0.6), up * 0.75, -0.35 * t], dl = Math.hypot(...d), w = 0.00026, base = hs.count;
    for (let j = 0; j < 3; j++) { const e = j === 2 ? 1 : 0, g = j === 1 ? 1 : 0; for (let a = 0; a < 3; a++) hs.p.push(h.p[a] + h.n[a] * (0.0006 + e * 0.0008) + (d[a] / dl) * l * e + (a === 1 ? w * 2 * g : 0)); hs.n.push(...h.n); hs.q.push(0.5, 0.05, 1); hs.id.push(-1); hs.ao.push(1); hs.w.push(...h.w); cover.push(2); shine.push(fem ? 0.7 : 0.85); }
    hs.t.push(base, base + 1, base + 2);
  }
  yield;
  if (hs.count) yield* T.pieces(hs, o.hair, 2, 3, { fx: (_, i) => [cover[i], 0], tint: (_, i) => shine[i] });
  if (o.beard > 0.5 && !far) for (let i = 1, N = near ? 5 : 2; i <= N; i++) {
    const s = face.cut((q) => jaw(q) + 0.03).lift((q) => (0.0008 + 0.0075 * (i / N) * o.beard * ss(-0.02, 0.2, jaw(q))));
    T.sheet(s, o.hair, 2, 0, { tint: () => 0.62 + 0.4 * (i / N), fx: (q) => [clamp((jaw(q) + 0.03) / 0.13), 0.2 + 0.5 * (i / N)], ao: 0.4 });
    yield;
  }

  yield;
  // ---------- Hats and glasses ----------
  if (o.hat) {
    const rim = (q: V3): number => q[1] - 7.8 + 0.12 * clamp((0.6 - q[2]) / 1.0), s = face.cut(rim).relax(near ? 4 : 1).lift((q) => 0.011 + 0.012 * ss(8, 8.5, q[1])).normals();
    T.sheet(finish(s, 0.004), o.hat, 1, 3, { fx: () => [0.4, 0], ao: 0.3 });
    yield;
    const brow = face.spot(0, 7.82)?.p ?? [0, skull.y + skull.ry * 0.45, fore];
    const g = new THREE.CircleGeometry(1, 20, 0, Math.PI), p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setXYZ(i, x * (skull.rx + 0.004), brow[1] + 0.004 - 0.014 * y * y - 0.018 * x * x, brow[2] - 0.035 + Math.sqrt(Math.max(0, 1 - x * x)) * 0.03 + y * 0.075); }
    g.computeVertexNormals();
    T.solid(g, shade(o.hat, 0.7), uniform ? 3 : 1, 3, B.head);
  }
  if (o.glasses && !far) {
    const z = J.eye[2] + 0.0245 , y = J.eye[1] - 0.002, ex = Math.abs(J.eye[0]) + 0.001;
    for (const s of [-1, 1]) { const r = new THREE.TorusGeometry(0.0225, 0.0012, 6, 28); r.scale(1.08, 0.88, 1); r.translate(s * ex, y, z); T.solid(r, '#1d1f24', 3, 3, B.head); const l = Math.hypot(skull.rx + 0.004 - ex - 0.023, z - skull.z + 0.004), tm = new THREE.BoxGeometry(0.0016, 0.003, l); tm.rotateY(-s * Math.atan2(skull.rx + 0.004 - ex - 0.023, z - skull.z)); tm.translate(s * (skull.rx + 0.004 + ex + 0.023) / 2, y + 0.006, (z + skull.z) / 2); T.solid(tm, '#1d1f24', 3, 3, B.head); }
    const br = new THREE.CapsuleGeometry(0.0011, ex * 2 - 0.05, 3, 6); br.rotateZ(Math.PI / 2); br.translate(0, y + 0.004, z + 0.001); T.solid(br, '#1d1f24', 3, 3, B.head);
  }
  return T.done();
}

// ---------- Surfaces ----------
/** Tiling fine detail: pores, weave, folds, blotches. Drawn once by code. */
function detailTexture(): THREE.DataTexture {
  const S = 256, d = new Uint8Array(S * S * 4), r = rng(77);
  const grid = (n: number): ((x: number, y: number) => number) => { const g = Float32Array.from({ length: n * n }, r); return (x, y) => { const u = (x / S) * n, v = (y / S) * n, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b), at = (m: number, k: number): number => g[(((k % n) + n) % n) * n + (((m % n) + n) % n)]; return (at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q; }; };
  const a4 = grid(4), a8 = grid(8), a16 = grid(16), b32 = grid(32), b64 = grid(64), b128 = grid(128), w5 = grid(5), w9 = grid(9), w3 = grid(3);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4, wx = x + w5(x, y) * 34, wy = y + w9(x, y) * 26;
    d[i] = 255 * clamp(0.5 + (b64(x, y) - 0.5) * 0.7 + (b128(x, y) - 0.5) * 0.6);
    d[i + 1] = 255 * clamp(0.5 + 0.28 * Math.sin((x + y) * Math.PI / 4) + 0.16 * Math.sin((x - y) * Math.PI / 8) + (b128(x, y) - 0.5) * 0.3);
    d[i + 2] = 255 * clamp(0.5 + (w3(wx, wy) - 0.5) * 0.7 + (w5(wx + 40, wy) - 0.5) * 0.55 + (w9(wx, wy + 60) - 0.5) * 0.3);
    d[i + 3] = 255 * clamp(a4(x, y) * 0.35 + a8(x, y) * 0.3 + a16(x, y) * 0.2 + b32(x, y) * 0.15);
  }
  return finishTexture(new THREE.DataTexture(d, S, S));
}
/** Eight columns of hair strands: red = shade of each hair, alpha = where there is hair. */
function hairTexture(): THREE.DataTexture {
  const W = 512, H = 128, d = new Uint8Array(W * H * 4), r = rng(5);
  for (let c = 0; c < 8; c++) for (let n = 0; n < 46; n++) {
    const x0 = 3 + r() * 58, tip = 0.55 + r() * 0.45, bright = 0.45 + r() * 0.55, bend = (r() - 0.5) * 9, w = 1.1 + r() * 1.6, pull = (32 - x0) * 0.35;
    for (let y = Math.floor(r() * 0.2 * H); y < H * tip; y++) { const t = y / H, cx = x0 + bend * t * t + pull * t * t, k = w * (1 - Math.pow(t / tip, 5)); for (let x = Math.floor(cx - k); x <= cx + k; x++) { if (x < 1 || x > 62) continue; const i = (y * W + c * 64 + x) * 4, e = 1 - Math.abs(x - cx) / (k + 0.6); d[i] = d[i + 1] = d[i + 2] = 255 * bright * (0.7 + 0.3 * e); d[i + 3] = Math.max(d[i + 3], 255 * clamp(e * 2.2)); } }
  }
  return finishTexture(new THREE.DataTexture(d, W, H));
}
function finishTexture(t: THREE.DataTexture): THREE.DataTexture {
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

const clock = { value: 0 };
let shared: THREE.MeshStandardMaterial | null = null;
/** Skin, cloth, hair, leather and eyes: one material for everybody, so a person is one draw call. */
function material(): THREE.MeshStandardMaterial {
  if (shared) return shared;
  const m = mark(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }), 'NO_SEASON');
  const uDetail = { value: detailTexture() }, uHair = { value: hairTexture() };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uDetail, uHair, uClock: clock });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aQ, aFx; attribute vec4 aBlink; uniform float uClock; varying vec3 vQ, vFx, vNo;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vQ = aQ; vFx = aFx; vNo = normal;
        float bt = mod(uClock + aBlink.w, 4.3) / .16; transformed += aBlink.xyz * (bt < 1. ? sin(bt * 3.14159) : 0.);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vQ, vFx, vNo; uniform sampler2D uDetail, uHair;
      vec4 hhTex(vec3 q, float s) { vec2 w = vNo.xz * vNo.xz; return mix(texture2D(uDetail, q.xy * s), texture2D(uDetail, q.zy * s), smoothstep(.25, .75, w.x / (w.x + w.y + 1e-4))); }
      float hhRough, hhBump; float hhSq(float x) { return x * x; }
      vec3 hhTilt(vec3 n, float h) { vec3 p = -vViewPosition, sx = dFdx(p), sy = dFdy(p), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1); vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(det) * n - g); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float hhS = vFx.z, hhFar = vViewPosition.z, hhNear = 1. - smoothstep(5., 13., hhFar); hhBump = 0.; hhRough = .85;
        bool skinM = hhS < .5, hairM = hhS > 1.5 && hhS < 2.5, eyeM = hhS > 3.5 && hhS < 4.5;
        if (skinM) {
          vec4 d = hhTex(vQ, 1.1), b = hhTex(vQ, .23); float ax = abs(vQ.x), y = vQ.y;
          diffuseColor.rgb *= mix(vec3(.93,.89,.88), vec3(1.05,1.06,1.06), b.a) * (1. + (d.r - .5) * .1 * hhNear);
          hhBump = hhTex(vQ, 2.6).r * .00016 * hhNear; hhRough = .56 - .1 * (b.a - .5);
          if (y > 6.) {
            float front = smoothstep(.75, 1.1, vQ.z);
            float blush = exp(-hhSq((ax - .42) / .2) - hhSq((y - 6.93) / .16)) * .8 + exp(-hhSq(ax / .13) - hhSq((y - 6.93) / .1)) * .9;
            blush = blush * front + smoothstep(.77, .84, ax) * .7;
            diffuseColor.rgb *= mix(vec3(1.), vec3(1.03,.84,.81), blush);
            float shadeE = exp(-hhSq((ax - .32) / .17) - hhSq((y - 7.29) / .1)) * front; diffuseColor.rgb *= mix(vec3(1.), vec3(.86,.77,.77), shadeE);
            float br = 7.44 + .068 * sin(min(1., (ax - .125) / .43 * 1.25) * 1.9) - .035 * (ax - .125) / .43;
            float brow = smoothstep(.1, .17, ax) * (1. - smoothstep(.5, .59, ax)) * (1. - smoothstep(.012, .045, abs(y - br))) * front; diffuseColor.rgb *= 1. - brow * mix(.6, .34, hhNear);
            float lx = ax / .27, up = 6.685 - .012 * exp(-hhSq(ax / .035)) - .075 * lx * lx, lo = 6.49 + .115 * lx * lx * lx;
            float lip = (1. - smoothstep(.9, 1.02, lx)) * smoothstep(lo - .012, lo + .014, y) * (1. - smoothstep(up - .012, up + .01, y)) * front;
            vec3 lipC = mix(diffuseColor.rgb * vec3(.86,.58,.56), vec3(.36,.05,.06), vFx.y * .55); diffuseColor.rgb = mix(diffuseColor.rgb, lipC, lip);
            hhBump += lip * (d.g * .00012 - .0002 * texture2D(uDetail, vec2(vQ.x * 2.2, .3)).r) * hhNear; hhRough = mix(hhRough, .4, lip);
            float cheek = mix(6.66, 6.95, smoothstep(.36, .7, ax)); float st = (1. - smoothstep(cheek - .1, cheek + .06, y)) * smoothstep(6.02, 6.25, y - ax * .3 + .05) * (1. - lip) * smoothstep(.35, .7, vQ.z) * vFx.x;
            st *= .55 + .45 * smoothstep(.35, .6, d.r); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.42,.43,.46), min(st, .8));
            hhRough -= .08 * exp(-hhSq(ax / .2)) * front;
          }
        } else if (hairM) {
          if (vFx.y > 0.) { float f = hhTex(vQ, 2.6).r * .6 + hhTex(vQ, 1.3).r * .4; f = clamp((f - .5) * 2.6 + .5, 0., 1.); f = mix(.5, f, 1. - smoothstep(3., 9., hhFar)); if (f * vFx.x < vFx.y * .85) discard; diffuseColor.rgb *= .75 + f * .5; }
          else if (vFx.x < 1.5) { vec4 h = texture2D(uHair, vQ.xy); if (vFx.x < .999 && texture2D(uDetail, vQ.xy * vec2(7., 2.5)).r * .8 + .1 > vFx.x * 1.25) discard; if (vFx.x > .999 && vQ.z < .5 && h.a < .38) discard; diffuseColor.rgb *= .5 + h.r * .85; hhBump = h.r * .0004 * hhNear; }
          hhRough = vFx.y > 0. ? .72 : .48;
        } else if (eyeM) {
          vec3 e = normalize(vQ); float r = acos(clamp(e.z, -1., 1.)), a = atan(e.y, e.x); float fib = texture2D(uDetail, vec2(a * 1.6, r * .35)).r;
          vec3 white = mix(vec3(.66,.63,.6), vec3(.62,.42,.38), smoothstep(.5, 1.05, r) * .8), iris = diffuseColor.rgb * (.55 + fib * 1.3) * mix(1.45, .7, smoothstep(.17, .4, r));
          float ir = 1. - smoothstep(.41, .455, r); diffuseColor.rgb = mix(white, iris * mix(1., .3, smoothstep(.36, .43, r)), ir) * smoothstep(.14, .175, r);
          diffuseColor.rgb *= 1. - .6 * smoothstep(.08, .42, e.y); hhRough = .07;
        } else if (hhS > 4.5) {
          float s = abs(fract(vQ.x * 24. + vQ.y * .5) - .5); if (vQ.z < .5 || (vQ.y > .2 && s > .32 * (1. - vQ.y))) discard;
        } else {
          bool cloth = hhS < 1.5; vec4 d = hhTex(vQ, 2.1), w = hhTex(vQ, .16);
          diffuseColor.rgb *= cloth ? .86 + .2 * w.b + (d.g - .5) * .2 * vFx.x * hhNear : .92 + .14 * w.a;
          float joint = exp(-hhSq((vQ.y - 2.95) / .7)) * smoothstep(1.35, 1.6, abs(vQ.x)) + exp(-hhSq((vQ.y + 3.7) / .8)) + exp(-hhSq((vQ.y + 6.9) / .7)) * 1.3 + exp(-hhSq((vQ.y - 1.4) / .8)) * .8 + exp(-hhSq((vQ.y - .1) / .5)) * .6;
          if (cloth) hhBump = d.g * .00022 * vFx.x * hhNear + w.b * .009 * (.5 + joint) + hhTex(vQ * vec3(1., 2.6, 1.), .2).b * .008 * joint;
          hhRough = cloth ? .86 - .1 * (1. - vFx.x) : .42 + .2 * w.a;
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = hhRough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (hairM || eyeM) normal = normalize(vNormal); if (hhBump != 0.) normal = hhTilt(normal, hhBump);')
      // Light wraps around skin and comes out redder at the edge of shadow
      .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace('vec3 irradiance = dotNL * directLight.color;', 'vec3 irradiance = dotNL * directLight.color; vec3 through = vFx.z < .5 ? clamp((dot(geometryNormal, directLight.direction) + vec3(.26,.09,.05)) / vec3(1.26,1.09,1.05), 0., 1.) * directLight.color : irradiance;').replace('reflectedLight.directDiffuse += irradiance * BRDF_Lambert', 'reflectedLight.directDiffuse += through * BRDF_Lambert'))
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (skinM) { float rim = pow(1. - abs(dot(normalize(vViewPosition), normal)), 3.); totalEmissiveRadiance += diffuseColor.rgb * vec3(.08,.025,.018) * rim; }');
  };
  return (shared = m);
}

// ---------- People ----------
/** Detail is made a few milliseconds per frame while the simpler version is still on screen, so nobody walking up causes a hitch. */
type Job = { work: Generator<void, THREE.BufferGeometry>; key: string };
const jobs: Job[] = [], later: Job[] = [], shapes = new Map<string, Shape>(), cache = new Map<string, THREE.BufferGeometry>();
let worked = -1;
function work(frame: number): void {
  if (frame === worked || !(jobs.length || later.length)) return;
  worked = frame;
  const until = performance.now() + (jobs.length ? 4 : 2.5);
  while (performance.now() < until) {
    const list = jobs.length ? jobs : later;
    if (!list.length) return;
    const r = list[0].work.next();
    if (r.done) { r.value.deleteAttribute('aSlot'); if (!cache.has(list[0].key)) cache.set(list[0].key, r.value); list.shift(); }
  }
}

/**
 * Is this passer-by ready to be shown in full? If not, they are put together in spare moments, so meeting somebody new
 * never holds up the game. Ask about everybody once behind the title screen and the whole crowd is ready early on.
 * `lod` 1 and 0 are the closer, finer versions, for somebody who is going to be standing right in front of you.
 */
export function personReady(idx: number, uniform?: Uniform, lod = 2): boolean {
  const id = idx % 60, key = `${id}|${uniform ? JSON.stringify(uniform) : ''}|${lod}`;
  if (cache.has(key)) return true;
  if (!later.some((j) => j.key === key)) later.push({ key, work: (function* (): Generator<void, THREE.BufferGeometry> {
    const look = lookOf(id, false, uniform), shape = shapes.get(whoOf(id, false, uniform)) ?? crowdShape(id, look, uniform);
    yield;
    return yield* tailor(look, lod, shape);
  })() });
  return false;
}
function crowdShape(id: number, look: Look, uniform?: Uniform): Shape { const s = shapeOf(look.mix, 0.3 + hash(id + 61) * 1.1); shapes.set(whoOf(id, false, uniform), s); return s; }

/** Three levels of detail that share one skeleton. */
class Figure extends THREE.LOD {
  private meshes: (THREE.SkinnedMesh | null)[] = [null, null, null];
  private skeleton: THREE.Skeleton;
  private shown = -1;
  constructor(private key: string, private start: (lod: number) => Generator<void, THREE.BufferGeometry>, bones: THREE.Bone[]) {
    super();
    this.add(bones[0]);
    this.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(bones);
    this.dress(key, start);
  }
  /** Change of clothes, same person. */
  dress(key: string, start: (lod: number) => Generator<void, THREE.BufferGeometry>): void {
    for (const m of this.meshes) if (m) this.remove(m);
    this.meshes = [null, null, null];
    this.key = key; this.start = start; this.shown = -1;
    const k = `${key}|2`;
    if (!cache.has(k)) { const g = start(2); let r = g.next(); while (!r.done) r = g.next(); r.value.deleteAttribute('aSlot'); cache.set(k, r.value); }
    this.show(2);
  }
  private show(l: number): void {
    if (l === this.shown) return;
    const k = `${this.key}|${l}`, g = cache.get(k);
    if (!g) { if (!jobs.some((j) => j.key === k)) jobs.push({ key: k, work: this.start(l) }); if (l === 0 && this.shown === 2) this.show(1); return; }
    let m = this.meshes[l];
    if (!m) {
      m = this.meshes[l] = new THREE.SkinnedMesh(g, material());
      m.castShadow = true; m.receiveShadow = true;
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.5); // fixed: covers sitting, lying and punching
      m.onBeforeRender = () => { clock.value = (performance.now() / 1000) % 3600; };
      this.add(m);
      m.bind(this.skeleton, new THREE.Matrix4());
      m.updateMatrixWorld(true);
    }
    this.meshes.forEach((x, i) => { if (x) x.visible = i === l; });
    this.shown = l;
  }
  override update(camera: THREE.Camera): void {
    work(Math.floor(performance.now() / 8));
    const e = this.matrixWorld.elements, c = camera.matrixWorld.elements, zoom = (camera as THREE.PerspectiveCamera).fov ? Math.tan(((camera as THREE.PerspectiveCamera).fov * Math.PI) / 360) / 0.5 : 1;
    const d = Math.hypot(e[12] - c[12], e[13] + 1.2 - c[13], e[14] - c[14]) * zoom, s = this.shown;
    this.show(d < (s === 0 ? 5.6 : 5) ? 0 : d < (s === 2 ? 15 : 16.5) ? 1 : 2);
  }
}

/** One face, at one age. */
const whoOf = (id: number, isPlayer: boolean, uniform?: Uniform): string => (isPlayer ? 'p' : `${id}${uniform?.age === undefined ? '' : `:${uniform.age}`}`);

/** Puts somebody already standing there into other clothes. */
export function redress(group: THREE.Object3D, idx: number, isPlayer: boolean, uniform?: Uniform): void {
  const id = isPlayer ? 0 : idx % 60, who = whoOf(id, isPlayer, uniform), look = lookOf(id, isPlayer, uniform), S = shapes.get(who);
  if (S) group.traverse((o) => { if (o instanceof Figure) o.dress(`${who}|${uniform ? JSON.stringify(uniform) : ''}`, (lod) => tailor(look, lod, S)); });
}

/** The whole hand: how closed, which way the wrist is turned, and how far round the thumb is. */
export function hand(arm: THREE.Object3D, k: number, turn: THREE.Quaternion | null, thumb: number): void { ((arm.userData.lower as THREE.Object3D | undefined)?.userData.hand as ((k: number, t: THREE.Quaternion | null, h: number) => void) | undefined)?.(k, turn, thumb); }

/** Closes a hand: 0 relaxed, 1 a tight fist. */
export function fist(arm: THREE.Object3D, k: number): void { ((arm.userData.lower as THREE.Object3D | undefined)?.userData.fist as ((k: number) => void) | undefined)?.(k); }

export function buildHuman(idx: number, isPlayer: boolean, uniform?: Uniform): Human {
  const id = isPlayer ? 0 : idx % 60, who = whoOf(id, isPlayer, uniform), key = `${who}|${uniform ? JSON.stringify(uniform) : ''}`;
  const look = lookOf(id, isPlayer, uniform);
  let shape = shapes.get(who);
  if (!shape) shapes.set(who, (shape = shapeOf(look.mix, isPlayer ? 0.55 : 0.3 + hash(id + 61) * 1.1)));
  const S = shape, J = S.joint;
  const group = new THREE.Group();
  const root = new THREE.Group();
  root.scale.setScalar(isPlayer ? 1.01 : (idx % 2 ? 0.945 : 1) + (hash(idx + 9) - 0.5) * 0.09);
  group.add(root);

  const bone = (p: V3, parent?: THREE.Object3D): THREE.Bone => { const b = new THREE.Bone(); b.position.set(...p); parent?.add(b); return b; };
  const body = bone([0, 0, 0]);
  const limb = (s: number, a: V3, b: V3): [THREE.Bone, THREE.Bone] => { const u = bone([s * a[0], a[1], a[2]], body), l = bone([s * (b[0] - a[0]), b[1] - a[1], b[2] - a[2]], u); u.userData.lower = l; return [u, l]; };
  const [la, la2] = limb(-1, J.shoulder, J.elbow);
  const [ra, ra2] = limb(1, J.shoulder, J.elbow);
  const [ll, ll2] = limb(-1, J.hip, J.knee);
  const [rl, rl2] = limb(1, J.hip, J.knee);
  const head = bone(J.head, body);
  // Where the tip of the nose is, measured off this particular face the first time somebody needs to know
  Object.defineProperty(head.userData, 'face', { configurable: true, get: () => {
    let best: V3 = [0, J.head[1] + 0.09, 0];
    for (let i = 0; i < S.p.length; i += 3) if (Math.abs(S.p[i]) < 0.012 && S.p[i + 1] > J.head[1] + 0.03 && S.p[i + 2] > best[2]) best = [S.p[i], S.p[i + 1], S.p[i + 2]];
    const face = { nose: [0, best[1] - J.head[1], best[2] - J.head[2]] };
    Object.defineProperty(head.userData, 'face', { value: face, writable: true, configurable: true });
    return face;
  } });
  const fingers = (s: number, low: THREE.Bone): THREE.Bone[] => {
    const u = bone([J.wrist[0] * s - 0.003 * s - J.elbow[0] * s, J.wrist[1] - 0.076 * (S.k / 0.1) - J.elbow[1], J.wrist[2] - J.elbow[2] + 0.02], low), t = bone([-0.004 * s, -0.038 * (S.k / 0.1), 0], u);
    // The wrist and thumb come after the knuckles, which plenty of people look for first. Nothing hangs off the wrist: it is all carried round with it.
    const k1 = S.k / 0.1, w = bone([J.wrist[0] * s - J.elbow[0] * s, J.wrist[1] - J.elbow[1], J.wrist[2] - J.elbow[2]], low), h = bone([w.position.x - 0.004 * s, w.position.y - 0.024 * k1, w.position.z + 0.034 * k1], low);
    const u0 = u.position.clone(), h0 = h.position.clone(), curl = new THREE.Quaternion(), e = new THREE.Euler();
    low.userData.wrist = w.position.clone(); low.userData.palm = w; low.userData.knuckle = u0; low.userData.side = s;
    low.userData.hand = (k: number, turn: THREE.Quaternion | null = null, thumb = 0): void => {
      low.userData.closed = k; low.userData.thumb = thumb;
      if (turn) w.quaternion.copy(turn); else w.quaternion.identity();
      u.position.copy(u0).sub(w.position).applyQuaternion(w.quaternion).add(w.position);
      h.position.copy(h0).sub(w.position).applyQuaternion(w.quaternion).add(w.position);
      u.quaternion.copy(w.quaternion).multiply(curl.setFromEuler(e.set(0, 0, -1.25 * k * s)));
      h.quaternion.copy(w.quaternion).multiply(curl.setFromEuler(e.set(0.35 * thumb, 0, -0.95 * thumb * s)));
      t.rotation.z = -1.5 * k * s;
    };
    low.userData.fist = low.userData.hand;
    return [u, t, w, h];
  };
  const hl = fingers(-1, la2), hr = fingers(1, ra2);
  root.add(new Figure(key, (lod) => tailor(look, lod, S), [body, la, la2, ra, ra2, ll, ll2, rl, rl2, head, ...hl.slice(0, 2), ...hr.slice(0, 2), hl[2], hr[2], hl[3], hr[3]]));
  return { group, leftArm: la, rightArm: ra, leftLeg: ll, rightLeg: rl, body, head };
}

/** Colours of somebody, so the distant crowd matches who they turn out to be up close. */
export function crowdLook(idx: number): { top: string; legs: string; skin: string; hair: string } {
  const o = lookOf(idx % 60, false);
  return { top: o.top, legs: o.style === 4 ? o.skin : o.legs, skin: o.skin, hair: o.hair };
}

/** Low-detail version for the instanced crowd: tint slots, baked shading and limb tags instead of a skeleton. */
export function crowdGeometry(fem = false): THREE.BufferGeometry {
  const look = lookOf(fem ? 13 : 28, false), w = '#ffffff';
  const work = tailor({ ...look, style: 6, cut: fem ? 1 : 0, hat: undefined, pack: false, glasses: false, beard: 0, top: w, legs: w, skin: w, hair: w, shoe: w, under: w }, 2, shapeOf(look.mix));
  let r = work.next(); while (!r.done) r = work.next();
  const g = r.value, si = g.getAttribute('skinIndex'), n = si.count, limb = new Float32Array(n);
  for (let i = 0; i < n; i++) { const k = si.getX(i); limb[i] = k === B.la || k === B.laLow || k === B.lk || k === B.lt || k === B.lw || k === B.lh ? 2 : k === B.ra || k === B.raLow || k === B.rk || k === B.rt || k === B.rw || k === B.rh ? -2 : k === B.ll || k === B.llLow ? -1 : k === B.rl || k === B.rlLow ? 1 : 0; }
  g.setAttribute('aLimb', new THREE.BufferAttribute(limb, 1));
  g.setAttribute('aPart', g.getAttribute('aSlot'));
  g.setAttribute('aTint', g.getAttribute('color'));
  for (const a of ['aSlot', 'aQ', 'aFx', 'aBlink', 'skinIndex', 'skinWeight', 'color']) g.deleteAttribute(a);
  return g;
}
