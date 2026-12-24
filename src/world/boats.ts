import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Solids } from './solids';
import { addSurfaceDetail } from './cinematic';

export type BoatKind = 'skiff' | 'runabout' | 'trawler' | 'yacht' | 'sail' | 'ferry' | 'tug' | 'cargo';

const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const ONE = new THREE.Vector3(1, 1, 1);

const paintMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.05, clearcoat: 0.55, clearcoatRoughness: 0.18, side: THREE.DoubleSide });
const dullMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.08, side: THREE.DoubleSide });
const glassMat = new THREE.MeshStandardMaterial({ color: '#0c1820', roughness: 0.07, metalness: 0.55, envMapIntensity: 1.7, side: THREE.DoubleSide });
export const lampMat = new THREE.MeshBasicMaterial({ vertexColors: true });

const groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
addSurfaceDetail(groundMat);

type Part = 'paint' | 'dull' | 'glass' | 'lamp' | 'ground';

/** Collects painted pieces and welds them into a handful of meshes. */
export class Kit {
  private parts: Record<Part, THREE.BufferGeometry[]> = { paint: [], dull: [], glass: [], lamp: [], ground: [] };
  finish: 'paint' | 'dull' | 'ground' = 'paint';
  /** Give the kit the world's solids and where it stands, and its boxes and posts become things you can bump into. */
  constructor(private solids: Solids | null = null, private ox = 0, private oz = 0) {}

  add(g0: THREE.BufferGeometry, hex: string, part: Part = this.finish): void {
    const g = g0.index ? g0.toNonIndexed() : g0;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(n)) g.deleteAttribute(n);
    if (!g.getAttribute('color')) {
      _c.set(hex);
      const n = g.getAttribute('position').count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    }
    this.parts[part].push(g);
  }

  private at(g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
    return g.applyMatrix4(_m.compose(new THREE.Vector3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), ONE));
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, hex: string, o: { rx?: number; ry?: number; rz?: number; part?: Part; air?: boolean } = {}): void {
    this.add(this.at(new THREE.BoxGeometry(w, h, d), x, y, z, o.rx, o.ry, o.rz), hex, o.part);
    if (this.solids && !o.air && !o.rx && !o.rz) this.solids.box(this.ox + x, this.oz + z, w, d, y - h / 2, y + h / 2, o.ry ?? 0);
  }

  cyl(rt: number, rb: number, h: number, x: number, y: number, z: number, hex: string, o: { rx?: number; ry?: number; rz?: number; seg?: number; part?: Part; air?: boolean } = {}): void {
    this.add(this.at(new THREE.CylinderGeometry(rt, rb, h, o.seg ?? 12), x, y, z, o.rx, o.ry, o.rz), hex, o.part);
    if (this.solids && !o.air && !o.rx && !o.rz) this.solids.cyl(this.ox + x, this.oz + z, Math.max(rt, rb), y - h / 2, y + h / 2);
  }

  ball(r: number, x: number, y: number, z: number, hex: string, part?: Part, sy = 1): void {
    const g = new THREE.SphereGeometry(r, 10, 7);
    g.scale(1, sy, 1);
    this.add(this.at(g, x, y, z), hex, part);
  }

  ring(R: number, t: number, x: number, y: number, z: number, hex: string, rx = 0, ry = 0): void {
    this.add(this.at(new THREE.TorusGeometry(R, t, 6, 16), x, y, z, rx, ry), hex);
  }

  /** A straight tube between two points: rails, masts, ropes, crane bracing. */
  rod(a: [number, number, number], b: [number, number, number], r: number, hex: string, part?: Part, seg = 6): void {
    const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p), len = d.length();
    const g = new THREE.CylinderGeometry(r, r, len, seg, 1);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    g.translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2);
    this.add(g, hex, part);
  }

  /** A side-on outline (z, y points) given a width, leaning in towards the top: cabins, windscreens, funnels. */
  profile(pts: [number, number][], w: number, hex: string, part?: Part, lean = 0, x = 0, dz = 0): void {
    const ys = pts.map((p) => p[1]), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const hw = (y: number): number => (w / 2) * (1 - (lean * (y - y0)) / Math.max(0.01, y1 - y0));
    const v: number[] = [];
    const shape = pts.map(([z, y]) => new THREE.Vector2(z, y));
    const tris = THREE.ShapeUtils.triangulateShape(shape, []);
    for (const s of [1, -1]) for (const t of tris) for (const k of t) v.push(x + s * hw(pts[k][1]), pts[k][1], pts[k][0] + dz);
    for (let i = 0; i < pts.length; i++) {
      const [z0, ya] = pts[i], [z1, yb] = pts[(i + 1) % pts.length], za = z0 + dz, zb = z1 + dz, a = hw(ya), b = hw(yb);
      v.push(x - a, ya, za, x + a, ya, za, x + b, yb, zb, x - a, ya, za, x + b, yb, zb, x - b, yb, zb);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    this.add(g, hex, part);
  }

  /** Railing through a list of points. */
  rail(pts: [number, number, number][], h = 0.85, hex = '#d8dde3', bars = 2, r = 0.022): void {
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      this.rod(p, [p[0], p[1] + h, p[2]], r, hex);
      const q = pts[i + 1];
      if (q) for (let k = 1; k <= bars; k++) this.rod([p[0], p[1] + (h * k) / bars, p[2]], [q[0], q[1] + (h * k) / bars, q[2]], r * 0.9, hex);
    }
  }

  build(shadow = true): THREE.Group {
    const out = new THREE.Group();
    const mats: Record<Part, THREE.Material> = { paint: paintMat, dull: dullMat, glass: glassMat, lamp: lampMat, ground: groundMat };
    for (const k of Object.keys(this.parts) as Part[]) {
      if (!this.parts[k].length) continue;
      const m = new THREE.Mesh(mergeGeometries(this.parts[k], false)!, mats[k]);
      m.castShadow = shadow && k !== 'lamp' && k !== 'ground';
      m.receiveShadow = k !== 'lamp';
      out.add(m);
    }
    return out;
  }
}

interface HullSpec {
  L: number; B: number;
  /** How deep it sits, how high the side stands amidships, and how much the bow lifts. */
  draft: number; free: number; sheer: number;
  /** Transom width as a share of the beam, and how blunt the bow is (higher is blunter). */
  stern: number; blunt: number;
  rake: number;
  paint: string; stripe: string; bottom: string; trim: string; deck: string;
  /** Height of the deck along the boat, 0 at the stern to 1 at the bow. */
  floor: (t: number) => number;
}

/** A lofted hull: stations along the length, each a curve from keel to gunwale. */
function hull(k: Kit, h: HullSpec): { side: (t: number) => number; top: (t: number) => number; z: (t: number) => number } {
  const N = 26;
  const s01 = (x: number): number => { const v = Math.max(0, Math.min(1, x)); return v * v * (3 - 2 * v); };
  const bow = (t: number): number => Math.max(0, (t - 0.5) / 0.5);
  const side = (t: number): number => (h.B / 2) * (t < 0.5 ? h.stern + (1 - h.stern) * s01(t / 0.5) : Math.max(0.012, 1 - Math.pow(bow(t), h.blunt)));
  const top = (t: number): number => h.free + h.sheer * Math.pow(t, 2.4) + h.free * 0.06 * (1 - t);
  const z = (t: number): number => -h.L / 2 + t * h.L;
  // Each point: share of the half-beam, and height as a share between keel (0), waterline and gunwale
  const ring = (t: number): [number, number, number][] => {
    const w = side(t), b = bow(t), yk = -h.draft * (1 - Math.pow(b, 3) * 0.9), yg = top(t), fine = 1 - 0.62 * Math.pow(b, 1.4);
    const pts: [number, number][] = [[0, yk], [0.55 * fine, yk + h.draft * 0.34], [0.88 * fine, -0.02], [0.93 * fine + 0.03, Math.min(yg * 0.2, 0.16)], [0.965 * (fine * 0.55 + 0.45), yg * 0.55], [1 * (0.12 * fine + 0.88), yg * 0.84], [1, yg]];
    return pts.map(([x, y]) => [x * w, y, z(t) - h.rake * b * b * Math.max(0, (yg - y) / (yg - yk))]);
  };
  const rings = Array.from({ length: N + 1 }, (_, i) => ring(i / N));
  const strip = (a: (i: number) => [number, number, number], b: (i: number) => [number, number, number], hex: string, part?: Part): void => {
    for (const s of [1, -1]) {
      const v: number[] = [], idx: number[] = [];
      for (let i = 0; i <= N; i++) { const p = a(i), q = b(i); v.push(s * p[0], p[1], p[2], s * q[0], q[1], q[2]); }
      for (let i = 0; i < N; i++) { const o = i * 2; s > 0 ? idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2) : idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      k.add(g, hex, part);
    }
  };
  const cols = [h.bottom, h.bottom, h.trim, h.paint, h.paint, h.stripe];
  for (let j = 0; j < 6; j++) strip((i) => rings[i][j], (i) => rings[i][j + 1], cols[j]);
  // Transom
  {
    const r = rings[0], v: number[] = [];
    for (let j = 0; j < 6; j++) for (const s of [1, -1]) v.push(0, r[0][1], r[0][2], s * r[j][0], r[j][1], r[j][2], s * r[j + 1][0], r[j + 1][1], r[j + 1][2]);
    v.push(0, r[0][1], r[0][2], r[6][0], r[6][1], r[6][2], -r[6][0], r[6][1], r[6][2]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    k.add(g, h.paint);
  }
  // Capping rail, inside of the bulwark, and the deck
  const cap = Math.min(0.14, h.B * 0.04);
  const inner = (i: number): [number, number, number] => { const r = rings[i][6]; return [Math.max(0, r[0] - cap), r[1], r[2] - (i === N ? cap : 0)]; };
  strip((i) => rings[i][6], (i) => [inner(i)[0], inner(i)[1] + 0.03, inner(i)[2]], h.trim);
  // The deck is only as wide as the hull is at that height, or its edge would poke out through the flare of the bow
  const wideAt = (i: number, y: number): number => {
    const r = rings[i];
    for (let j = 0; j < 6; j++) if (y <= r[j + 1][1]) { const f = (y - r[j][1]) / Math.max(1e-4, r[j + 1][1] - r[j][1]); return Math.max(0, r[j][0] + (r[j + 1][0] - r[j][0]) * Math.max(0, f) - 0.05); }
    return r[6][0];
  };
  const edge = (i: number): number => Math.min(inner(i)[0] * 0.985, wideAt(i, deckAt(i)));
  const deckZ = (i: number): number => { const r = rings[i], y = deckAt(i); for (let j = 0; j < 6; j++) if (y <= r[j + 1][1]) return Math.min(inner(i)[2], r[j + 1][2]) - (i > N - 3 ? 0.04 * h.L * 0.1 : 0); return inner(i)[2]; };
  const deckAt = (i: number): number => Math.min(inner(i)[1] - 0.04, h.floor(i / N));
  strip((i) => [inner(i)[0], inner(i)[1] + 0.03, inner(i)[2]], (i) => [edge(i), deckAt(i), deckZ(i)], h.paint);
  strip((i) => [edge(i), deckAt(i), deckZ(i)], (i) => [0, deckAt(i) + 0.025, deckZ(i)], h.deck, 'dull');
  { // close the cockpit at the stern
    const w = inner(0)[0];
    k.box(w * 2, inner(0)[1] - deckAt(0), 0.06, 0, (inner(0)[1] + deckAt(0)) / 2, z(0) + 0.05, h.paint, { air: true });
  }
  return { side, top, z };
}

function outboard(k: Kit, x: number, y: number, z: number, s = 1, hex = '#20252c'): void {
  k.box(0.34 * s, 0.5 * s, 0.5 * s, x, y + 0.42 * s, z - 0.18 * s, hex, { air: true });
  k.box(0.36 * s, 0.1 * s, 0.54 * s, x, y + 0.2 * s, z - 0.18 * s, '#c9ced6', { air: true });
  k.box(0.14 * s, 0.95 * s, 0.22 * s, x, y - 0.3 * s, z - 0.16 * s, hex, { air: true });
  k.box(0.3 * s, 0.05 * s, 0.4 * s, x, y - 0.5 * s, z - 0.2 * s, hex, { air: true });
}

function lifeRing(k: Kit, x: number, y: number, z: number, ry = 0): void {
  k.ring(0.3, 0.075, x, y, z, '#ef5a2a', 0, ry);
}

const nav = (k: Kit, w: number, y: number, z: number, masthead: [number, number, number]): void => {
  k.ball(0.08, w, y, z, '#19ff6a', 'lamp');
  k.ball(0.08, -w, y, z, '#ff2a2a', 'lamp');
  k.ball(0.09, ...masthead, '#fff4d8', 'lamp');
};

/** Where things are on a boat you can drive. Bows point along +z. */
export interface BoatShape {
  L: number; B: number;
  helm: [number, number, number];
  /** Do you sit at the wheel? */
  sits: boolean;
  cam: number;
  /** Height of the deck people stand on. */
  deck: number;
}

export const SHAPES: Record<BoatKind, BoatShape> = {
  skiff: { L: 4.8, B: 1.9, helm: [0, 0.2, -1.15], sits: true, cam: 9, deck: 0.2 },
  runabout: { L: 7.4, B: 2.5, helm: [0.52, 0.42, -0.35], sits: true, cam: 11.5, deck: 0.42 },
  trawler: { L: 14, B: 4.8, helm: [0, 1.32, 2.5], sits: false, cam: 19, deck: 1.0 },
  yacht: { L: 24, B: 6, helm: [0, 4.05, 1.5], sits: false, cam: 29, deck: 1.6 },
  sail: { L: 11, B: 3.4, helm: [0, 0.75, -3.8], sits: false, cam: 18, deck: 0.75 },
  ferry: { L: 27, B: 8, helm: [0, 6.3, 5.4], sits: false, cam: 32, deck: 1.5 },
  tug: { L: 13, B: 5.4, helm: [0, 2.9, 1.4], sits: false, cam: 19, deck: 1.1 },
  cargo: { L: 96, B: 15, helm: [0, 14, -34], sits: false, cam: 80, deck: 5 },
};

const MAKE: Record<BoatKind, (k: Kit, tint: string) => void> = {
  skiff: (k, tint) => {
    const h = hull(k, { L: 4.8, B: 1.9, draft: 0.32, free: 0.58, sheer: 0.34, stern: 0.78, blunt: 2.5, rake: 0.5, paint: '#efe8da', stripe: tint, bottom: '#7c2f24', trim: '#8a5a34', deck: '#a9773f', floor: () => 0.2 });
    k.finish = 'dull';
    for (const [z, w] of [[-1.35, 1.35], [0.05, 1.7], [1.2, 1.25]]) { k.box(w, 0.05, 0.32, 0, 0.48, z, '#b98a52'); k.box(0.06, 0.26, 0.26, 0, 0.34, z, '#8a6238'); }
    for (const s of [1, -1]) { k.rod([s * 0.45, 0.58, -1.2], [s * 0.62, 0.6, 1.5], 0.026, '#c79a63'); k.box(0.17, 0.02, 0.5, s * 0.64, 0.6, 1.68, '#c79a63', { ry: s * 0.06 }); }
    k.ring(0.16, 0.035, 0.1, 0.27, 1.75, '#d8c9a4', Math.PI / 2);
    k.box(0.42, 0.26, 0.3, -0.42, 0.34, -0.6, '#2f6f8f');
    k.finish = 'paint';
    outboard(k, 0, 0.44, h.z(0) + 0.02, 0.92);
    k.rod([0, 0.86, -2.35], [0.14, 0.92, -1.75], 0.025, '#20252c');
    k.ball(0.07, 0, 0.98, 2.26, '#fff4d8', 'lamp');
  },
  runabout: (k, tint) => {
    const h = hull(k, { L: 7.4, B: 2.5, draft: 0.45, free: 0.92, sheer: 0.3, stern: 0.88, blunt: 2.2, rake: 1.15, paint: '#f7f8fa', stripe: tint, bottom: '#1b2a44', trim: '#dfe4ea', deck: '#d9c3a0', floor: (t) => (t > 0.56 ? 0.98 + (t - 0.56) * 0.4 : 0.42) });
    // Raked wraparound screen
    k.profile([[1.05, 0.96], [0.42, 1.62], [0.36, 1.62], [0.98, 0.94]], 2.02, '#0c1820', 'glass', 0.16);
    k.rail([[-0.86, 1.58, 0.4], [0, 1.62, 0.42], [0.86, 1.58, 0.4]], 0.05, '#e6ebf0', 1);
    k.box(1.9, 0.5, 0.42, 0, 0.78, 0.62, '#e8ecf1');
    k.box(0.5, 0.18, 0.05, 0.52, 1.0, 0.4, '#11161d', { rx: -0.4 });
    k.ring(0.17, 0.022, 0.52, 0.98, 0.26, '#20252c', -0.5);
    k.finish = 'dull';
    for (const x of [0.52, -0.52]) { k.box(0.6, 0.3, 0.56, x, 0.62, -0.42, '#f3ede1'); k.box(0.6, 0.62, 0.13, x, 1.02, -0.74, '#f3ede1', { rx: 0.14 }); k.box(0.42, 0.44, 0.02, x, 1.04, -0.66, tint, { rx: 0.14 }); }
    k.box(2.0, 0.34, 0.62, 0, 0.62, -2.5, '#f3ede1'); k.box(2.0, 0.5, 0.14, 0, 0.98, -2.84, '#f3ede1', { rx: 0.1 }); k.box(1.6, 0.02, 0.4, 0, 0.8, -2.5, tint);
    k.finish = 'paint';
    k.box(1.7, 0.16, 0.7, 0, 1.0, -3.2, '#eef1f5');
    for (const s of [1, -1]) k.rail([[s * 0.98, 1.1, 1.5], [s * 0.72, 1.16, 2.5], [s * 0.26, 1.22, 3.3]], 0.26, '#e6ebf0', 1, 0.018);
    // Wakeboard arch
    for (const s of [1, -1]) k.rod([s * 1.08, 0.95, -1.5], [s * 0.94, 2.15, -1.9], 0.045, '#e6ebf0');
    k.rod([-0.94, 2.15, -1.9], [0.94, 2.15, -1.9], 0.045, '#e6ebf0');
    outboard(k, 0.36, 0.62, h.z(0) + 0.02, 1.15); outboard(k, -0.36, 0.62, h.z(0) + 0.02, 1.15);
    nav(k, 0.3, 1.2, 3.1, [0, 2.24, -1.9]);
  },
  trawler: (k, tint) => {
    const h = hull(k, { L: 14, B: 4.8, draft: 1.3, free: 1.7, sheer: 1.35, stern: 0.82, blunt: 3.1, rake: 1.3, paint: tint, stripe: '#f2efe6', bottom: '#7d2b22', trim: '#f2efe6', deck: '#7f6a50', floor: (t) => (t > 0.74 ? 1.95 : 1.0) });
    // Wheelhouse
    k.box(3.1, 2.3, 3.4, 0, 2.15, 2.5, '#f4f2ea');
    k.profile([[4.2, 3.3], [4.35, 2.5], [4.2, 2.45], [4.2, 2.45]], 2.9, '#0c1820', 'glass');
    k.box(2.8, 0.72, 0.06, 0, 2.78, 4.22, '#0c1820', { part: 'glass' });
    for (const s of [1, -1]) { k.box(0.06, 0.66, 1.0, s * 1.56, 2.8, 3.3, '#0c1820', { part: 'glass' }); k.box(0.06, 0.66, 0.8, s * 1.56, 2.8, 2.0, '#0c1820', { part: 'glass' }); }
    k.box(0.8, 1.75, 0.06, 0.6, 1.95, 0.78, '#8a5a34');
    k.box(3.6, 0.14, 4.0, 0, 3.38, 2.45, tint);
    k.box(3.2, 0.06, 0.3, 0, 1.28, 2.5, '#f2efe6');
    // Mast, radar, funnel
    k.cyl(0.08, 0.11, 4.2, 0, 5.4, 2.0, '#e8c13a');
    k.rod([-1.1, 6.6, 2.0], [1.1, 6.6, 2.0], 0.05, '#e8c13a');
    k.box(1.3, 0.12, 0.2, 0, 4.0, 3.1, '#f4f2ea'); k.cyl(0.1, 0.14, 0.5, 0, 3.7, 3.1, '#c9ced6');
    k.cyl(0.24, 0.28, 1.3, -1.05, 4.0, 1.4, '#2a2e35');
    for (const s of [1, -1]) k.rod([s * 0.02, 7.4, 2], [s * 1.9, 1.75, -1.2], 0.018, '#3a3f46');
    k.rod([0, 7.4, 2], [0, 3.1, 6.6], 0.018, '#3a3f46');
    // Net gantry and winch aft
    for (const s of [1, -1]) k.rod([s * 1.75, 1.0, -5.6], [s * 1.5, 4.3, -5.3], 0.1, '#e8c13a');
    k.rod([-1.5, 4.3, -5.3], [1.5, 4.3, -5.3], 0.1, '#e8c13a');
    k.rod([0, 6.2, 1.9], [0, 4.2, -4.4], 0.09, '#e8c13a');
    k.cyl(0.55, 0.55, 2.2, 0, 1.7, -4.1, '#2f7d6a', { rz: Math.PI / 2, seg: 14 }); for (const s of [1, -1]) k.cyl(0.8, 0.8, 0.08, s * 1.15, 1.75, -4.1, '#8b929c', { rz: Math.PI / 2, seg: 14 });
    k.finish = 'dull';
    for (const [x, z, c] of [[-1.2, -1.9, '#e07a2c'], [-0.4, -1.9, '#2f6f8f'], [-1.2, -2.7, '#2f6f8f'], [1.3, -2.2, '#d8c9a4']] as const) k.box(0.7, 0.42, 0.62, x, 1.22, z, c);
    k.box(0.7, 0.42, 0.62, -1.2, 1.64, -1.95, '#e6e0d0');
    for (const s of [1, -1]) for (const t of [0.2, 0.36, 0.52]) k.ring(0.3, 0.12, s * (h.side(t) + 0.06), 0.95, h.z(t), '#17191c', 0, Math.PI / 2);
    k.finish = 'paint';
    lifeRing(k, 1.62, 2.0, 1.2, Math.PI / 2);
    for (const s of [1, -1]) k.rail([[s * 1.7, 2.9, 4.6], [s * 1.05, 3.05, 5.8], [s * 0.3, 3.15, 6.7]], 0.6, '#e8ecf1', 2);
    nav(k, 1.75, 3.2, 3.6, [0, 7.55, 2]);
    k.ball(0.16, 0, 4.4, -5.3, '#ffe9b8', 'lamp');
  },
  yacht: (k, tint) => {
    const h = hull(k, { L: 24, B: 6, draft: 1.3, free: 2.0, sheer: 0.75, stern: 0.86, blunt: 2.15, rake: 3.2, paint: '#fbfcfd', stripe: '#fbfcfd', bottom: '#14243c', trim: tint, deck: '#b98f5c', floor: (t) => (t > 0.62 ? 2.35 : 1.6) });
    for (const s of [1, -1]) for (let i = 0; i < 5; i++) k.box(0.05, 0.4, 1.35, s * (h.side(0.3 + i * 0.08) - 0.02), 1.25, h.z(0.3 + i * 0.08), '#0c1820', { part: 'glass' });
    // Main saloon and flybridge: long raked shapes with dark glass bands
    k.profile([[-6.2, 1.6], [-6.2, 3.75], [-7.0, 3.95], [1.6, 3.95], [5.4, 2.35], [5.4, 1.9]], 4.7, '#fbfcfd', undefined, 0.1);
    k.profile([[-5.4, 2.5], [-5.6, 3.45], [1.9, 3.45], [3.9, 2.55]], 4.74, '#0c1820', 'glass', 0.04);
    k.profile([[1.7, 3.88], [5.15, 2.46], [5.1, 2.4], [1.6, 3.8]], 3.6, '#0c1820', 'glass', 0.1);
    k.profile([[-4.6, 3.95], [-4.4, 4.75], [2.6, 4.75], [3.6, 3.95]], 3.9, '#fbfcfd', undefined, 0.12);
    k.profile([[2.5, 4.72], [2.05, 5.4], [1.98, 5.4], [2.4, 4.72]], 3.2, '#0c1820', 'glass', 0.1);
    for (const s of [1, -1]) { k.rod([s * 1.6, 4.7, -3.6], [s * 1.45, 6.35, -3.0], 0.09, '#fbfcfd'); k.rod([s * 1.6, 4.7, 0.9], [s * 1.45, 6.35, 0.4], 0.07, '#fbfcfd'); }
    k.box(3.5, 0.14, 4.8, 0, 6.4, -1.4, '#fbfcfd'); k.box(3.0, 0.03, 4.2, 0, 6.32, -1.4, tint);
    k.ball(0.42, 0.7, 6.8, -2.2, '#eef2f6'); k.ball(0.3, -0.7, 6.72, -2.2, '#eef2f6'); k.rod([0, 6.4, -2.8], [0, 8.2, -3.1], 0.05, '#e6ebf0');
    k.finish = 'dull';
    k.box(3.0, 0.5, 1.0, 0, 5.0, -3.6, '#ece4d4'); k.box(1.2, 0.36, 0.7, 0, 4.95, -2.3, '#8a5a34');
    k.box(3.6, 0.5, 1.1, 0, 1.9, -9.6, '#ece4d4'); k.box(3.6, 0.6, 0.25, 0, 2.3, -10.2, '#ece4d4'); k.box(1.5, 0.08, 0.9, 0, 2.05, -8.2, '#8a5a34');
    for (const x of [-0.9, 0.9]) { k.box(1.2, 0.24, 2.3, x, 2.52, 6.4, '#ece4d4'); k.box(1.2, 0.2, 0.5, x, 2.7, 5.5, tint, { rx: -0.3 }); }
    k.box(4.8, 0.14, 1.6, 0, 0.42, -12.6, '#b98f5c');
    k.finish = 'paint';
    k.box(0.9, 0.5, 0.4, 0, 4.9, 1.95, '#e8ecf1'); k.ring(0.24, 0.03, 0, 5.15, 1.7, '#20252c', -0.5);
    for (const s of [1, -1]) k.rail([0.55, 0.66, 0.76, 0.86, 0.95].map((t) => [s * (h.side(t) - 0.14), h.top(t), h.z(t)] as [number, number, number]), 0.75, '#e6ebf0', 2);
    for (const s of [1, -1]) k.rail([[s * 2.4, 1.95, -11.4], [s * 2.5, 1.95, -9.2], [s * 2.55, 1.95, -7.2]], 0.7, '#e6ebf0', 2);
    nav(k, 1.7, 4.4, 3.2, [0, 8.3, -3.1]);
    for (const s of [1, -1]) for (let i = 0; i < 4; i++) k.ball(0.07, s * 2.1, 3.82, -5.4 + i * 2, '#ffe3a8', 'lamp');
  },
  sail: (k, tint) => {
    const h = hull(k, { L: 11, B: 3.4, draft: 0.8, free: 0.95, sheer: 0.35, stern: 0.66, blunt: 1.95, rake: 1.5, paint: '#f6f5f0', stripe: tint, bottom: '#23395a', trim: '#8a5a34', deck: '#c29a63', floor: (t) => (t > 0.34 ? 1.0 + (t - 0.34) * 0.35 : 0.75) });
    k.profile([[-1.8, 0.98], [-1.8, 1.62], [1.5, 1.52], [2.6, 1.08]], 1.9, '#f6f5f0', undefined, 0.2);
    for (const s of [1, -1]) for (let i = 0; i < 3; i++) k.box(0.05, 0.2, 0.55, s * 0.9, 1.32, -1.1 + i * 0.95, '#0c1820', { part: 'glass' });
    k.cyl(0.065, 0.085, 13.6, 0, 7.9, 0.75, '#dfe4ea');
    k.rod([0, 2.15, 0.7], [0, 2.05, -4.1], 0.07, '#dfe4ea');
    for (const s of [1, -1]) { k.rod([0, 13.6, 0.75], [s * 1.6, 1.0, 0.5], 0.014, '#aeb6c0'); k.rod([0, 9.6, 0.75], [s * 0.85, 9.5, 0.7], 0.03, '#dfe4ea'); }
    k.rod([0, 14.4, 0.75], [0, 1.35, 5.3], 0.014, '#aeb6c0'); k.rod([0, 14.6, 0.75], [0, 1.0, -5.3], 0.014, '#aeb6c0');
    // Sails with some belly in them
    const cloth = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, belly: number, hex: string): void => {
      const n = 10, v: number[] = [], idx: number[] = [];
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
        const u = i / n, w = (j / n) * (1 - u);
        const p = a.clone().multiplyScalar(u).addScaledVector(b, 1 - u - w).addScaledVector(c, w);
        p.x += belly * Math.sin(Math.PI * Math.min(1, j / n)) * Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.12));
        v.push(p.x, p.y, p.z);
      }
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const o = i * (n + 1) + j; idx.push(o, o + 1, o + n + 1, o + 1, o + n + 2, o + n + 1); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(idx); g.computeVertexNormals();
      k.add(g, hex, 'dull');
    };
    cloth(new THREE.Vector3(0, 14.2, 0.65), new THREE.Vector3(0, 2.3, 0.62), new THREE.Vector3(0.5, 2.25, -4.0), 0.75, '#f7f3e8');
    cloth(new THREE.Vector3(0, 12.6, 1.15), new THREE.Vector3(0, 1.6, 5.1), new THREE.Vector3(0.75, 1.9, 0.9), 0.85, tint);
    k.ring(0.42, 0.03, 0, 1.45, -3.35, '#20252c');
    k.box(0.12, 0.8, 0.12, 0, 1.1, -3.3, '#dfe4ea');
    for (const s of [1, -1]) k.rail([0.1, 0.3, 0.5, 0.7, 0.88, 0.98].map((t) => [s * Math.max(0.05, h.side(t) - 0.08), h.top(t), h.z(t)] as [number, number, number]), 0.6, '#dfe4ea', 2, 0.014);
    nav(k, 0.35, 1.5, 5.0, [0, 14.75, 0.75]);
  },
  ferry: (k, tint) => {
    const h = hull(k, { L: 27, B: 8, draft: 1.4, free: 1.9, sheer: 0.6, stern: 0.9, blunt: 3.4, rake: 1.4, paint: '#f5f6f4', stripe: tint, bottom: '#6f2a22', trim: tint, deck: '#4d6b62', floor: () => 1.5 });
    k.box(6.6, 2.5, 17, 0, 2.8, -1.4, '#f5f6f4'); k.box(7.0, 0.16, 18.4, 0, 4.12, -1.4, tint);
    for (const s of [1, -1]) for (let i = 0; i < 9; i++) k.box(0.06, 1.05, 1.35, s * 3.31, 3.1, -8.7 + i * 1.82, '#0c1820', { part: 'glass' });
    for (let i = 0; i < 4; i++) k.box(1.2, 1.05, 0.06, -2.25 + i * 1.5, 3.1, 7.12, '#0c1820', { part: 'glass' });
    k.box(5.0, 2.1, 4.0, 0, 5.2, 4.6, '#f5f6f4'); k.box(4.7, 0.85, 0.06, 0, 5.6, 6.62, '#0c1820', { part: 'glass' });
    for (const s of [1, -1]) k.box(0.06, 0.85, 3.2, s * 2.51, 5.6, 4.7, '#0c1820', { part: 'glass' });
    k.box(5.5, 0.16, 4.7, 0, 6.32, 4.6, tint);
    k.profile([[-6.6, 4.2], [-7.0, 7.0], [-5.0, 7.0], [-4.4, 4.2]], 1.9, tint, undefined, 0.15); k.box(1.7, 0.4, 2.0, 0, 7.1, -6.0, '#1d2228');
    k.cyl(0.07, 0.1, 3.4, 0, 8.0, 3.6, '#e6ebf0'); k.box(1.4, 0.12, 0.2, 0, 7.2, 3.7, '#e6ebf0');
    k.finish = 'dull';
    for (let i = 0; i < 4; i++) for (const s of [1, -1]) { k.box(2.0, 0.1, 0.5, s * 1.7, 4.62, 0.8 - i * 1.3, '#b98f5c'); k.box(2.0, 0.42, 0.08, s * 1.7, 4.86, 0.56 - i * 1.3, '#b98f5c'); for (const e of [-0.8, 0.8]) k.box(0.07, 0.42, 0.46, s * 1.7 + e, 4.38, 0.78 - i * 1.3, '#4a4f55', { air: true }); }
    k.finish = 'paint';
    for (const s of [1, -1]) {
      k.rail(Array.from({ length: 9 }, (_, i) => [s * 3.4, 4.2, -10.2 + i * 1.5] as [number, number, number]), 0.95, '#e6ebf0', 3);
      k.rail([0.78, 0.87, 0.95].map((t) => [s * (h.side(t) - 0.2), h.top(t), h.z(t)] as [number, number, number]), 0.8, '#e6ebf0', 2);
      lifeRing(k, s * 3.36, 2.2, 5.2, Math.PI / 2);
      k.box(0.9, 0.7, 3.0, s * 2.9, 4.54, -8.2, '#e8702a');
    }
    nav(k, 2.6, 6.0, 6.4, [0, 9.8, 3.6]);
    for (const s of [1, -1]) for (let i = 0; i < 6; i++) k.ball(0.09, s * 3.2, 3.95, -8.5 + i * 3, '#ffe3a8', 'lamp');
  },
  tug: (k, tint) => {
    const h = hull(k, { L: 13, B: 5.4, draft: 1.6, free: 1.55, sheer: 1.3, stern: 0.86, blunt: 3.6, rake: 0.7, paint: '#22262d', stripe: tint, bottom: '#7d2b22', trim: '#e9e4d8', deck: '#6d4a3a', floor: (t) => (t > 0.76 ? 1.8 : 1.1) });
    k.box(3.6, 1.7, 4.8, 0, 1.95, 1.0, '#e9e4d8'); k.box(4.1, 0.12, 5.4, 0, 2.84, 1.0, tint);
    k.profile([[-0.9, 2.9], [-0.9, 4.75], [2.9, 4.75], [3.15, 2.9]], 3.0, '#e9e4d8', undefined, 0.08);
    k.box(2.6, 0.8, 0.06, 0, 4.1, 3.04, '#0c1820', { part: 'glass' }); for (const s of [1, -1]) k.box(0.06, 0.8, 2.9, s * 1.44, 4.1, 1.1, '#0c1820', { part: 'glass' });
    k.box(3.3, 0.14, 4.4, 0, 4.82, 1.0, tint);
    k.cyl(0.62, 0.7, 2.3, 0, 4.0, -1.9, tint, { seg: 16 }); k.cyl(0.64, 0.64, 0.45, 0, 5.2, -1.9, '#1d2228', { seg: 16 });
    k.cyl(0.07, 0.1, 3.2, 0, 6.4, 0.6, '#e8c13a');
    k.cyl(0.5, 0.5, 1.1, 0, 1.7, -3.6, '#8b929c', { rz: Math.PI / 2 }); k.box(1.6, 1.0, 0.24, 0, 1.6, -4.4, '#e8c13a');
    k.finish = 'dull';
    for (const s of [1, -1]) for (let i = 0; i < 6; i++) k.ring(0.42, 0.17, s * (h.side(0.12 + i * 0.13) + 0.1), 0.75, h.z(0.12 + i * 0.13), '#131518', 0, Math.PI / 2);
    for (let i = -2; i <= 2; i++) k.ring(0.45, 0.2, i * 0.55, 1.75 - Math.abs(i) * 0.05, h.z(1) - 0.28 - Math.abs(i) * 0.38, '#131518', 0, i * 0.5);
    k.finish = 'paint';
    nav(k, 1.5, 4.4, 2.9, [0, 8.1, 0.6]);
  },
  cargo: (k, tint) => {
    const h = hull(k, { L: 96, B: 15, draft: 2.4, free: 5.4, sheer: 2.8, stern: 0.9, blunt: 4.2, rake: 4.5, paint: tint, stripe: tint, bottom: '#7d2b22', trim: '#e9e4d8', deck: '#5b3a33', floor: (t) => (t > 0.9 ? 7 : 5) });
    const cols = ['#c0392b', '#2471a3', '#d68910', '#27ae60', '#7d3c98', '#cfd8dc', '#e67e22', '#34495e'];
    k.finish = 'dull';
    let n = 7;
    const rnd = (): number => (n = (n * 16807) % 2147483647) / 2147483647;
    for (let b = 0; b < 8; b++) {
      const z = -23 + b * 7.6, w = Math.min(5, Math.floor((Math.min(h.side(0.5 + (z + 3.5) / 96), h.side(0.5 + (z - 3.5) / 96)) * 1.72) / 2.55)), tall = 3 + Math.floor(rnd() * 3);
      for (let i = 0; i < w; i++) {
        const t = Math.max(1, tall - Math.floor(rnd() * 2.2));
        for (let y = 0; y < t; y++) {
          const c = cols[Math.floor(rnd() * cols.length)], x = (i - (w - 1) / 2) * 2.55, yy = 6.45 + y * 2.62;
          k.box(2.44, 2.55, 6.6, x, yy, z, c);
          if (i === 0 || i === w - 1) for (let q = 0; q < 6; q++) k.box(0.05, 2.2, 0.14, x + (i === 0 ? -1.24 : 1.24), yy, z - 2.7 + q * 1.08, '#1f2329');
        }
      }
    }
    k.finish = 'paint';
    k.box(12.5, 11, 9, 0, 10.5, -34, '#eeeae0'); k.box(15, 2.6, 5, 0, 17.2, -32.6, '#eeeae0'); k.box(14.6, 1.3, 0.1, 0, 17.6, -30.05, '#0c1820', { part: 'glass' }); k.box(15.4, 0.3, 5.6, 0, 18.6, -32.6, tint);
    for (let f = 0; f < 4; f++) for (let i = 0; i < 6; i++) k.box(1.1, 0.8, 0.1, -5 + i * 2, 7.4 + f * 2.5, -29.45, '#0c1820', { part: 'glass' });
    k.profile([[-43, 5], [-43.4, 16.5], [-39.4, 16.5], [-39, 5]], 5, tint, undefined, 0.1); k.box(4.6, 1.2, 3.8, 0, 17, -41.3, '#1d2228');
    k.cyl(0.18, 0.26, 7, 0, 22, -33, '#e8c13a'); k.box(4, 0.3, 0.4, 0, 23, -33, '#e8c13a'); k.cyl(0.2, 0.34, 9, 0, 12, 41, '#e8c13a');
    nav(k, 7.4, 17, -31, [0, 25.6, -33]);
    k.ball(0.35, 0, 16.6, 41, '#fff4d8', 'lamp');
  },
};

export function buildBoat(kind: BoatKind, tint: string): THREE.Group {
  const k = new Kit();
  MAKE[kind](k, tint);
  const g = new THREE.Group();
  const body = k.build();
  g.add(body);
  g.userData.body = body;
  return g;
}

/** White water: a ribbon laid down behind a moving boat that widens and fades. */
export class Wake {
  readonly mesh: THREE.Mesh;
  private pts: { x: number; z: number; w: number; age: number; nx: number; nz: number; s: number }[] = [];
  private pos: THREE.BufferAttribute;
  private fade: THREE.BufferAttribute;
  private uv: THREE.BufferAttribute;
  private run = 0;
  private static mat: THREE.ShaderMaterial | null = null;
  static time = { value: 0 };
  static light = { value: 1 };

  constructor(private n = 46, private life = 5) {
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 9), 3);
    this.fade = new THREE.BufferAttribute(new Float32Array(n * 3), 1);
    this.uv = new THREE.BufferAttribute(new Float32Array(n * 6), 2);
    g.setAttribute('position', this.pos); g.setAttribute('aFade', this.fade); g.setAttribute('uv', this.uv);
    const idx: number[] = [];
    for (let i = 0; i < n - 1; i++) { const o = i * 3; for (const k of [0, 1]) idx.push(o + k, o + k + 3, o + k + 1, o + k + 1, o + k + 3, o + k + 4); }
    g.setIndex(idx);
    Wake.mat ??= new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uTime: Wake.time, uLight: Wake.light },
      vertexShader: 'attribute float aFade; varying float vF; varying vec2 vUv; void main(){ vF=aFade; vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform float uTime, uLight; varying float vF; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){
          float side=abs(vUv.x); float f=n(vec2(vUv.x*3.5,vUv.y*.9))*.55+n(vec2(vUv.x*9.,vUv.y*2.6+uTime*.12))*.45;
          float edge=smoothstep(.55,.92,side)*(1.-smoothstep(.93,1.,side));
          float mid=(1.-smoothstep(.0,.42,side));
          float a=(edge*.8+mid*vF*.9)*smoothstep(.74-vF*.34,1.04-vF*.24,f+vF*.2);
          gl_FragColor=vec4(vec3(.93,.97,1.)*uLight,clamp(a*vF*1.25,0.,.9));
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, Wake.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  /** Call every frame with where the stern is. */
  update(dt: number, x: number, z: number, yaw: number, speed: number, width: number, y = 0.075): void {
    for (const p of this.pts) { p.age += dt; p.w += dt * 1.15 * p.s; }
    while (this.pts.length && this.pts[this.pts.length - 1].age > this.life) this.pts.pop();
    const head = this.pts[0];
    const s = Math.min(1, Math.abs(speed) / 9);
    const now = { x, z, w: width * 0.5, age: 0, nx: Math.cos(yaw), nz: -Math.sin(yaw), s };
    this.run += Math.abs(speed) * dt;
    // The first point rides with the stern; a new one is laid down each time it has moved far enough from the last
    const last = this.pts[1];
    if (!head || !last || Math.hypot(last.x - x, last.z - z) > 0.9 + Math.abs(speed) * 0.09) { this.pts.unshift(now); if (this.pts.length > this.n) this.pts.pop(); }
    else Object.assign(head, now);
    let along = this.run;
    for (let i = 0; i < this.n; i++) {
      const p = this.pts[Math.min(i, this.pts.length - 1)];
      const q = this.pts[Math.min(i + 1, this.pts.length - 1)];
      const f = i >= this.pts.length ? 0 : p.s * Math.pow(1 - p.age / this.life, 1.5) * (i === 0 ? 0.6 : 1);
      for (const [k, d] of [[0, -1], [1, 0], [2, 1]]) {
        this.pos.setXYZ(i * 3 + k, p.x + p.nx * p.w * d, y, p.z + p.nz * p.w * d);
        this.fade.setX(i * 3 + k, Math.max(0, f));
        this.uv.setXY(i * 3 + k, d, along);
      }
      along -= Math.hypot(p.x - q.x, p.z - q.z);
    }
    this.pos.needsUpdate = this.fade.needsUpdate = this.uv.needsUpdate = true;
  }

  clear(): void { this.pts.length = 0; }
}
