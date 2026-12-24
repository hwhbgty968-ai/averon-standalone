import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { squeezed, swerve, type Site } from '../systems/roads';
import { CITY_CELLS, CORE, LINES, ROAD_W, WORLD_BOUNDS, type ArchId, type Cell } from '../systems/cityPlan';
import { addAsphalt } from './asphalt';
import { createSkyscraperFacadeTextures, createStreetTextures, type FacadeStyle } from './textures';
import { WORLD_FX, addSurfaceDetail, addTowerGlass, addWindowScatter, createWaterMaterial, createWaterNormalTexture } from './cinematic';
import { plateOf } from '../systems/speed';
import { CAR_SCALE, CarFleet, buildTruck, carMaterial, type RideKind } from './cars';
import { Streetscape } from './streetscape';
import { LeafCards, seeded } from './foliage';
import type { Solids } from './solids';
import { XS, ZS, isJunction, signal } from '../systems/services';

type List = THREE.BufferGeometry[];

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _t = new THREE.Vector3();
const colCache = new Map<string, THREE.Color>();
const C = (hex: string): THREE.Color => {
  let c = colCache.get(hex);
  if (!c) {
    c = new THREE.Color(hex);
    colCache.set(hex, c);
  }
  return c;
};
const BOX = new THREE.BoxGeometry(1, 1, 1);

function paint(g: THREE.BufferGeometry, col: THREE.Color): void {
  const pos = g.getAttribute('position');
  const arr = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const sh = 1;
    arr[i * 3] = col.r * sh;
    arr[i * 3 + 1] = col.g * sh;
    arr[i * 3 + 2] = col.b * sh;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
}

/** Collects merged-geometry pieces per material for one chunk of the city. */
class Chunk {
  solid: List = [];
  /** Trees: kept apart so far-away foliage can be skipped. */
  veg: List = [];
  leaves = new LeafCards();
  fac: List[] = [[], [], [], []];
  glow: List = [];
  water: List = [];
}

const FAC_COLORS = ['#93a4ae', '#eebfa8', '#e9e6dc', '#a5cfc4'];
const FAC_STYLES: FacadeStyle[] = ['glass', 'stucco', 'concrete', 'deco'];

/** Rough keep-out boxes: good enough for the camera and for bullets, too coarse to stop somebody walking. */
export const COARSE = new WeakSet<THREE.Box3>();

class P {
  constructor(public ch: Chunk, public cx: number, public cz: number, public colliders: THREE.Box3[], public solids: Solids) {}

  private place(g: THREE.BufferGeometry, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, ry = 0): THREE.BufferGeometry {
    _m.compose(_t.set(this.cx + x, y, this.cz + z), _q.setFromEuler(_e.set(0, ry, 0)), _s.set(sx, sy, sz));
    g.applyMatrix4(_m);
    return g;
  }

  box(w: number, h: number, d: number, x: number, z: number, col: string, y0 = 0.3, ry = 0): void {
    const g = this.place(BOX.clone(), x, y0 + h / 2, z, w, h, d, ry);
    paint(g, C(col));
    this.ch.solid.push(g);
    this.solids.box(this.cx + x, this.cz + z, w, d, y0, y0 + h, ry);
  }

  fac(k: number, w: number, h: number, d: number, x: number, z: number, y0 = 0.3): void {
    const g = this.place(BOX.clone(), x, y0 + h / 2, z, w, h, d);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let f = 0; f < 6; f++) {
      for (let v = 0; v < 4; v++) {
        const i = f * 4 + v;
        const u0 = uv.getX(i);
        const v0 = uv.getY(i);
        if (f === 2 || f === 3) uv.setXY(i, 0.02 + u0 * 0.02, 0.01 + v0 * 0.01);
        else uv.setXY(i, u0 * ((f < 2 ? d : w) / 15), v0 * (h / 28));
      }
    }
    this.ch.fac[k % 4].push(g);
    this.solids.box(this.cx + x, this.cz + z, w, d, y0, y0 + h);
    // roof cap so the top reads as a roof
    this.box(w + 0.4, 0.5, d + 0.4, x, z, '#4b5360', y0 + h);
  }

  cyl(rt: number, rb: number, h: number, x: number, z: number, col: string, y0 = 0.3, seg = 14): void {
    const g = this.place(new THREE.CylinderGeometry(rt, rb, h, seg), x, y0 + h / 2, z);
    paint(g, C(col));
    this.ch.solid.push(g);
    this.solids.cyl(this.cx + x, this.cz + z, Math.max(rt, h > 3 ? rb * 0.95 : rb), y0, y0 + h);
  }

  cone(r: number, h: number, x: number, z: number, col: string, y0 = 0.3, seg = 10, ry = 0): void {
    const g = this.place(new THREE.ConeGeometry(r, h, seg), x, y0 + h / 2, z, 1, 1, 1, ry);
    paint(g, C(col));
    this.ch.solid.push(g);
    for (let k = 0; k < 4; k++) { // a stack of shrinking slabs
      const t = h > 12 ? k * 1.6 : (k * h) / 4, f = r * (1 - t / h), hh = h > 12 ? 1.6 : h / 4;
      if (seg === 4) this.solids.box(this.cx + x, this.cz + z, f * 1.36, f * 1.36, y0 + t, y0 + t + hh); else this.solids.cyl(this.cx + x, this.cz + z, f * 0.96, y0 + t, y0 + t + hh);
    }
  }

  sph(r: number, x: number, y: number, z: number, col: string, sy = 1): void {
    const g = this.place(new THREE.SphereGeometry(r, 12, 8), x, y, z, 1, sy, 1);
    paint(g, C(col));
    this.ch.solid.push(g);
    this.solids.cyl(this.cx + x, this.cz + z, r * 0.8, y - r * sy * 0.8, y + r * sy * 0.8);
  }

  dome(r: number, x: number, z: number, col: string, y0 = 0.3): void {
    const g = this.place(new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), x, y0, z);
    paint(g, C(col));
    this.ch.solid.push(g);
    this.solids.cyl(this.cx + x, this.cz + z, r * 0.98, y0, y0 + r * 0.4);
  }

  torus(R: number, tube: number, x: number, y: number, z: number, col: string, ry = 0): void {
    const g = this.place(new THREE.TorusGeometry(R, tube, 6, 28), x, y, z, 1, 1, 1, ry);
    paint(g, C(col));
    this.ch.solid.push(g);
  }

  /** A straight bar between two points on the same upright plane: a spoke, or a leaning leg you can bump into. */
  bar(x0: number, y0: number, x1: number, y1: number, z: number, t: number, col: string, firm = false): void {
    const g = new THREE.BoxGeometry(Math.hypot(x1 - x0, y1 - y0), t, t).rotateZ(Math.atan2(y1 - y0, x1 - x0));
    this.place(g, (x0 + x1) / 2, (y0 + y1) / 2, z);
    paint(g, C(col));
    this.ch.solid.push(g);
    if (firm) for (let k = 0; k < 8; k++) this.solids.box(this.cx + x0 + ((x1 - x0) * (k + 0.5)) / 8, this.cz + z, t + Math.abs(x1 - x0) / 8, t, y0 + ((y1 - y0) * k) / 8, y0 + ((y1 - y0) * (k + 1)) / 8);
  }

  /** Triangular roof prism with its ridge along x (or z). */
  prism(w: number, h: number, d: number, x: number, z: number, col: string, y0: number, alongX = true): void {
    const base = new THREE.CylinderGeometry(1, 1, 1, 3);
    base.rotateZ(Math.PI / 2);
    base.rotateX(-Math.PI / 2);
    const sy = h / 1.5;
    const g = this.place(base, x, y0 + 0.5 * sy, z, alongX ? w : d, sy, (alongX ? d : w) / Math.sqrt(3), alongX ? 0 : Math.PI / 2);
    paint(g, C(col));
    this.ch.solid.push(g);
    for (let k = 0; k < 4; k++) { const f = 1 - (k + 0.4) / 4.4; this.solids.box(this.cx + x, this.cz + z, alongX ? w : d * f, alongX ? d * f : w, y0 + (k * h) / 4, y0 + ((k + 1) * h) / 4); }
  }

  glowBox(w: number, h: number, d: number, x: number, z: number, y0 = 0.3, ry = 0): void {
    this.ch.glow.push(this.place(BOX.clone(), x, y0 + h / 2, z, w, h, d, ry));
    this.solids.box(this.cx + x, this.cz + z, w, d, y0, y0 + h, ry);
  }

  glowSph(r: number, x: number, y: number, z: number): void {
    this.ch.glow.push(this.place(new THREE.SphereGeometry(r, 8, 6), x, y, z));
  }

  waterCyl(r: number, x: number, z: number, y0 = 0.32): void {
    this.ch.water.push(this.place(new THREE.CylinderGeometry(r, r, 0.2, 24), x, y0 + 0.1, z));
  }

  waterBox(w: number, d: number, x: number, z: number, y0 = 0.32): void {
    this.ch.water.push(this.place(BOX.clone(), x, y0 + 0.1, z, w, 0.2, d));
  }

  tree(x: number, z: number, s = 1, pine = false): void {
    this.cyl(0.22 * s, 0.3 * s, 2.2 * s, x, z, '#5a4330', 0.3, 6);
    if (pine) {
      // Ragged skirts of branches, each dark where the one above shades it: reads as a pine from any distance
      for (let k = 0; k < 5; k++) this.pineSkirt((1.62 - k * 0.27) * s, (1.75 - k * 0.12) * s, x, (1.35 + k * 0.84) * s, z, k);
      this.ch.leaves.pine(this.cx + x, 1.2 * s, this.cz + z, 1.95 * s, 4.9 * s, 7, 9, C('#3b7a4c'), seeded(this.cx + x * 3 + z));
    } else {
      const tone = ['#4a8a38', '#3c7a34', '#5a9640'][Math.abs(Math.round(x * 3 + z * 7)) % 3];
      this.leafBlob(1.55 * s, x, 3.7 * s + 0.3, z, tone);
      this.leafBlob(1.15 * s, x + 0.95 * s, 3.2 * s + 0.3, z + 0.4 * s, tone);
      this.leafBlob(1.1 * s, x - 0.8 * s, 3.3 * s + 0.3, z - 0.6 * s, tone);
      const mid = new THREE.Vector3(this.cx + x, 2.9 * s + 0.3, this.cz + z);
      const rnd = seeded(this.cx + x * 3 + z);
      for (const [r, ox, oy, oz, n] of [[1.7, 0, 3.7, 0, 24], [1.28, 0.95, 3.2, 0.4, 11], [1.22, -0.8, 3.3, -0.6, 11]]) this.ch.leaves.clump(new THREE.Vector3(this.cx + x + ox * s, oy * s + 0.3, this.cz + z + oz * s), r * s, n, 1.35 * s, C(tone), mid, rnd);
    }
  }

  /** One tier of a pine: a cone whose rim is cut into drooping branch tips. */
  private pineSkirt(r: number, h: number, x: number, y0: number, z: number, k: number): void {
    const g = new THREE.ConeGeometry(r, h, 16, 1, true);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const rim = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) > 0) continue;
      const tip = (i % 17) % 2 === 0;
      const f = (tip ? 1.06 : 0.6) * (0.92 + 0.16 * Math.sin((i % 17 % 16) * 2.4 + x + k * 1.7));
      rim[i] = tip ? 1 : 0.35;
      p.setXYZ(i, p.getX(i) * f, p.getY(i) + (tip ? -0.05 : 0.24) * h, p.getZ(i) * f);
    }
    g.computeVertexNormals();
    this.place(g, x, y0 + h / 2, z, 1, 1, 1, k * 0.7 + x);
    paint(g, C('#3a7449'));
    const cc = g.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const f = 0.3 + rim[i] * (0.62 + k * 0.07); cc.setXYZ(i, cc.getX(i) * f, cc.getY(i) * f, cc.getZ(i) * f); }
    this.ch.veg.push(g);
  }

  /** Lumpy canopy clump: a sphere pushed in and out so the outline is never a clean ball. */
  leafBlob(r: number, x: number, y: number, z: number, col: string): void {
    const g = new THREE.SphereGeometry(r, 8, 6);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const a = p.getX(i), b = p.getY(i), c = p.getZ(i);
      const k = 1 + 0.2 * Math.sin(a * 5.1 / r + x) * Math.sin(b * 4.3 / r + z) + 0.14 * Math.sin(c * 7.7 / r + x + b * 3);
      p.setXYZ(i, a * k, b * k * 0.86, c * k);
    }
    g.computeVertexNormals();
    this.place(g, x, y, z);
    paint(g, C(col));
    // light top, dark underside
    const cc = g.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const f = 0.55 + 0.6 * Math.min(1, Math.max(0, (p.getY(i) - y) / r + 0.6) / 1.4); cc.setXYZ(i, cc.getX(i) * f, cc.getY(i) * f, cc.getZ(i) * f); }
    this.ch.veg.push(g);
  }

  solidRect(x: number, z: number, w: number, d: number, h: number): void {
    const b = new THREE.Box3(new THREE.Vector3(this.cx + x - w / 2, 0, this.cz + z - d / 2), new THREE.Vector3(this.cx + x + w / 2, h, this.cz + z + d / 2));
    COARSE.add(b);
    this.colliders.push(b);
  }

  house(x: number, z: number, w: number, d: number, wall: string, roof: string): void {
    this.box(w, 3.4, d, x, z, wall);
    this.prism(w, 2.4, d + 0.8, x, z, roof, 3.7, true);
    this.glowBox(1.2, 1.1, 0.1, x - w * 0.22, z + d / 2 + 0.04, 1.1);
    this.glowBox(1.2, 1.1, 0.1, x + w * 0.22, z + d / 2 + 0.04, 1.1);
    this.box(1, 2, 0.12, x, z + d / 2 + 0.05, '#3a2a22');
  }
}

type Builder = (p: P, c: Cell, r: () => number) => void;

const pick = <T,>(r: () => number, a: T[]): T => a[Math.floor(r() * a.length) % a.length];
const PAL = ['#c9a27a', '#d8cfc0', '#b86a52', '#7a96b0', '#e4d9b8', '#a8b89a', '#cfa3a3', '#9aa7c2', '#e8c9a0', '#c4c9cf'];
const ROOFS = ['#5b3a2e', '#3d4452', '#6b2f2f', '#2f4a3a', '#4a3a5a'];

const B: Record<ArchId, Builder> = {
  tower: (p, c, r) => {
    const k = Math.floor(r() * 4);
    p.box(c.w - 8, 1.2, c.d - 8, 0, 0, '#9aa3ae', 0.3);
    p.fac(k, 36, 8, 36, 0, 0, 1.5);
    const h = 120 + r() * 120;
    p.fac(k + 1, 26, h, 26, 0, 0, 9);
    p.fac(k + 2, 16, h * 0.35, 16, 0, 0, 9 + h);
    p.cyl(0.3, 0.5, 30, 0, 0, '#cbd5e1', 9 + h + h * 0.35);
    p.glowSph(0.9, 0, 9 + h + h * 0.35 + 30, 0);
    for (const [x, z] of [[-26, -26], [26, -26], [-26, 26], [26, 26]]) p.tree(x, z, 1);
    p.solidRect(0, 0, 36, 36, 20);
  },
  twin: (p, c, r) => {
    const k = Math.floor(r() * 4);
    const h = 90 + r() * 70;
    p.fac(k, 18, h, 18, -16, 0);
    p.fac(k + 1, 18, h * 0.92, 18, 16, 0);
    p.box(14, 3, 6, 0, 0, '#aab4c0', 0.3 + h * 0.6);
    p.box(60, 1.2, 40, 0, 0, '#8e98a4', 0.3);
    for (let i = -2; i <= 2; i++) p.tree(i * 12, 30, 0.8);
    p.solidRect(0, 0, 54, 22, 20);
  },
  mall: (p, c, r) => {
    p.fac(3, 62, 14, 40, 0, -10);
    p.glowBox(30, 3, 0.4, 0, 10.15, 9);
    p.box(70, 0.15, 24, 0, 24, '#4a4f59', 0.3);
    for (let i = 0; i < 12; i++) p.box(2.2, 1.2, 4.2, -30 + i * 5.4, 24 + (i % 2 ? -5 : 5), pick(r, ['#c0392b', '#2c3e50', '#d4ac0d', '#7f8c8d', '#1e8449']), 0.45);
    p.solidRect(0, -10, 62, 40, 14);
  },
  hospital: (p) => {
    p.fac(3, 50, 22, 24, 0, 0);
    p.fac(3, 24, 22, 50, 0, 0);
    p.cyl(7, 7, 0.4, 0, 0, '#d1d5db', 22.6, 20);
    p.glowBox(1.6, 0.3, 7, 0, 0, 23, 0);
    p.glowBox(7, 0.3, 1.6, 0, 0, 23, 0);
    p.glowBox(12, 1.2, 0.4, 0, 25.15, 14);
    p.box(10, 1, 10, 22, 22, '#e5e7eb', 0.3);
    p.solidRect(0, 0, 50, 50, 22);
  },
  hotel: (p, c, r) => {
    const k = Math.floor(r() * 4);
    p.fac(k, 20, 70 + r() * 30, 52, -14, 0);
    p.box(30, 8, 30, 20, -10, '#d8cfc0');
    p.waterBox(22, 12, 18, 22);
    p.box(26, 0.3, 18, 18, 22, '#e5dcc0', 0.3);
    p.waterBox(20, 10, 18, 22, 0.55);
    for (const x of [6, 30]) p.tree(x, 32, 0.9);
    p.solidRect(-14, 0, 20, 52, 40);
  },
  museum: (p, c, r) => {
    p.box(60, 14, 34, 0, 0, '#ddd6c4');
    p.prism(60, 8, 36, 0, 0, '#c9c0a6', 14.3, true);
    for (let i = 0; i < 8; i++) p.cyl(1, 1.1, 14, -26 + i * 7.4, 20, '#f1ece0', 0.3, 12);
    p.box(66, 0.8, 8, 0, 20, '#cfc8b4', 14.3);
    for (let s = 0; s < 4; s++) p.box(46 - s * 2, 0.4, 5 - s * 0.6, 0, 26 + s * 0.8, '#bdb7a5', 0.3 + s * 0.38);
    p.cyl(9.8, 9.8, 8, 0, -8, '#ddd6c4', 14.5, 24);
    p.dome(10, 0, -8, '#7ea08f', 22.4);
    p.glowBox(16, 3, 0.3, 0, 17.12, 9);
    p.solidRect(0, 0, 60, 34, 16);
  },
  opera: (p, c, r) => {
    p.box(66, 3, 50, 0, 0, '#e4e0d6');
    for (let s = 0; s < 4; s++) p.box(60 - s * 3, 0.4, 6 - s, 0, 30 + s * 1.1, '#d6d1c4', 0.3 + s * 0.4);
    const col = pick(r, ['#f8fafc', '#f1ede4', '#e8f0f5']);
    for (let i = 0; i < 4; i++) {
      p.dome(15 - i * 2.4, -14 + i * 9, -4 + i * 1.5, col, 3.3);
      p.sph(1, -14 + i * 9, 3.3 + (15 - i * 2.4) * 0.9, -4 + i * 1.5, '#cbd5e1');
    }
    p.glowBox(34, 1.2, 0.3, 0, 24.4, 1.5);
    p.solidRect(0, 0, 60, 46, 14);
  },
  clock: (p, c, r) => {
    p.box(c.w - 6, 0.5, c.d - 6, 0, 0, '#bfb8a8', 0.3);
    p.fac(2, 12, 46, 12, 0, 0, 0.8);
    p.cone(8.5, 12, 0, 0, '#4a5a4a', 46.8, 4, Math.PI / 4);
    for (const [x, z, ry] of [[0, 6.1, 0], [0, -6.1, 0], [6.1, 0, 1.5708], [-6.1, 0, 1.5708]] as const) p.glowBox(7, 7, 0.3, x, z, 36, ry);
    p.waterCyl(11, 0, 28);
    p.cyl(2, 2, 1.8, 0, 28, '#dcd7c8', 0.3, 12);
    for (let i = 0; i < 8; i++) p.tree(-30 + (i % 4) * 20, i < 4 ? -30 : 34, 0.9);
    p.solidRect(0, 0, 12, 12, 50);
  },
  monument: (p) => {
    p.box(70, 0.5, 70, 0, 0, '#c9c4b4', 0.3);
    for (let s = 0; s < 5; s++) p.box(24 - s * 3, 0.5, 24 - s * 3, 0, 0, '#d6d1c2', 0.5 + s * 0.5);
    p.cone(3.4, 52, 0, 0, '#e8e4d6', 3, 4, Math.PI / 4);
    p.cyl(3, 3, 6, 0, 0, '#e8e4d6', 3, 4);
    p.waterBox(8, 46, 0, 0, 0.68);
    p.glowSph(0.8, 0, 55.6, 0);
    p.solidRect(0, 0, 10, 10, 20);
  },
  pyramid: (p, c, r) => {
    p.box(c.w - 6, 0.4, c.d - 6, 0, 0, '#c9c6bd', 0.3);
    p.cone(34, 60, 0, 0, pick(r, ['#5aa0b8', '#7ab0c8', '#6a98b0']), 0.7, 4, Math.PI / 4);
    p.cone(16, 28, 0, 0, '#cfe8f0', 0.7, 4, Math.PI / 4);
    p.glowSph(1.2, 0, 61, 0);
    p.solidRect(0, 0, 40, 40, 20);
  },
  library: (p) => {
    p.fac(3, 46, 18, 30, 0, -6);
    p.box(50, 1, 32, 0, -6, '#8b8f98', 18.3);
    for (let i = 0; i < 6; i++) p.cyl(0.9, 0.9, 12, -20 + i * 8, 14, '#e8e4d6', 0.3, 10);
    p.box(46, 1, 6, 0, 14, '#d6d1c2', 12.3);
    for (let s = 0; s < 5; s++) p.box(40, 0.4, 5 - s * 0.7, 0, 22 + s, '#cfc8b4', 0.3 + s * 0.3);
    for (const x of [-28, 28]) p.tree(x, 26, 1);
    p.solidRect(0, -6, 46, 30, 18);
  },
  market: (p, c, r) => {
    p.box(c.w - 4, 0.2, c.d - 4, 0, 0, '#a89e8c', 0.3);
    const cols = ['#c0392b', '#d68910', '#1e8449', '#2874a6', '#8e44ad', '#c2185b'];
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
      if (i === 2 && j === 2) continue;
      const x = -28 + i * 14;
      const z = -28 + j * 14;
      p.box(5, 0.9, 3, x, z, '#8a6a4a', 0.4);
      p.prism(6, 1.6, 4, x, z, cols[(i * 3 + j) % cols.length], 3.0, true);
      p.cyl(0.1, 0.1, 2.6, x - 2.6, z + 1.5, '#555', 0.3, 5);
      p.cyl(0.1, 0.1, 2.6, x + 2.6, z + 1.5, '#555', 0.3, 5);
    }
    p.cyl(5, 5.5, 1.2, 0, 0, '#cbd5e1', 0.3, 20);
    p.waterCyl(4.4, 0, 0, 1.2);
    p.cyl(0.4, 0.4, 4, 0, 0, '#cbd5e1', 1.3, 8);
  },
  cathedral: (p, c, r) => {
    p.box(22, 16, 56, 0, 4, '#cfc8b4');
    p.prism(22, 10, 58, 0, 4, '#5b6a78', 16.3, false);
    p.box(34, 14, 14, 0, -8, '#cfc8b4');
    p.prism(34, 7, 14, 0, -8, '#5b6a78', 14.3, true);
    for (const x of [-9, 9]) {
      p.box(8, 34, 8, x, 28.3, '#d6cfbb');
      p.cone(6, 18, x, 28.3, '#4d6a6a', 34.3, 4, Math.PI / 4);
      p.glowBox(2, 5, 0.3, x, 32.4, 24);
    }
    p.cyl(7.8, 7.8, 12, 0, -8, '#cfc8b4', 16.3, 24);
    p.dome(8, 0, -8, '#6a8a8a', 28.3);
    p.glowBox(3, 8, 0.4, 0, 32.1, 6);
    p.solidRect(0, 4, 24, 58, 20);
  },
  station: (p, c, r) => {
    p.box(70, 12, 22, 0, -22, '#c9bda0');
    p.glowBox(24, 3, 0.3, 0, -10.8, 8);
    for (let i = 0; i < 5; i++) p.box(70, 0.25, 1.4, 0, -4 + i * 6.5, '#3b3f46', 0.4);
    for (let i = 0; i < 5; i++) p.box(72, 0.5, 5, 0, -1 + i * 6.5, '#9aa0a8', 0.3);
    const tc = pick(r, ['#c0392b', '#1f618d', '#1e8449', '#d4ac0d']);
    for (let i = 0; i < 4; i++) p.box(26, 3.4, 3, -20 + (i % 2) * 36, 2.2 + i * 6.5 * 0.8 - 2.5 + (i * 6.5 * 0.2), tc, 0.6);
    p.box(60, 0.4, 30, 0, 12, '#79808a', 2.6);
    for (let i = 0; i < 4; i++) p.cyl(0.25, 0.25, 2.4, -25 + i * 17, 12, '#555', 0.3, 6);
    p.solidRect(0, -22, 70, 22, 12);
  },
  mast: (p, c, r) => {
    p.box(c.w - 8, 0.4, c.d - 8, 0, 0, '#9a9f98', 0.3);
    const h = 150 + r() * 80;
    for (const [x, z] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) p.cyl(0.35, 0.55, h * 0.55, x, z, '#d94a3a', 0.3, 5);
    for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) p.cyl(0.2, 0.35, h * 0.45, x, z, '#e8e8e8', 0.3 + h * 0.55, 5);
    for (const [t, w] of [[0.18, 6.9], [0.36, 6.9], [0.55, 7.2], [0.7, 3.9], [0.85, 3.9], [1, 3.9]]) p.box(w, 0.5, w, 0, 0, t < 0.6 ? '#d94a3a' : '#e8e8e8', 0.05 + h * t); // decks that tie the legs together
    p.cyl(0.2, 0.3, 30, 0, 0, '#e8e8e8', 0.3 + h, 5);
    p.glowSph(1, 0, h + 31, 0);
    p.box(14, 5, 10, 18, 14, '#8a9099');
    p.box(8, 3, 8, -18, 16, '#9aa0a8');
    p.solidRect(0, 0, 8, 8, 30);
  },
  factory: (p, c, r) => {
    for (let i = 0; i < 3; i++) {
      p.box(18, 8, 30, -22 + i * 22, 10, '#8f98a0');
      for (let s = 0; s < 3; s++) p.prism(6, 4, 30, -22 + i * 22 - 6 + s * 6, 10, '#6b737b', 8.3, false);
    }
    for (let i = 0; i < 3; i++) {
      p.cyl(2.2, 3, 44 + i * 6, -24 + i * 12, -24, i % 2 ? '#a64032' : '#d8d4c8', 0.3, 12);
      p.cyl(2.3, 2.3, 1.5, -24 + i * 12, -24, '#2c2c2c', 44 + i * 6, 12);
    }
    for (let i = 0; i < 4; i++) p.cyl(3.5, 3.5, 9, 28 - (i % 2) * 8, -18 + Math.floor(i / 2) * 10, '#b5bcc4', 0.3, 14);
    p.box(70, 0.8, 1.2, 0, -8, '#55595f', 6);
    p.solidRect(0, 10, 70, 30, 12);
    p.solidRect(-12, -24, 30, 12, 40);
  },
  warehouses: (p, c, r) => {
    const cols = ['#8fa3b8', '#b8a88f', '#8fb89a', '#b88f8f', '#a8a8b8'];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
      const x = -22 + i * 22;
      const z = -18 + j * 36;
      p.box(18, 8, 28, x, z, cols[(i + j * 2) % 5]);
      p.prism(18, 3, 28, x, z, '#5f6670', 8.3, false);
      for (let d = 0; d < 3; d++) p.glowBox(3, 3.4, 0.2, x - 5 + d * 5, z + (j ? -14.1 : 14.1), 0.5);
      p.box(8, 2.6, 2.6, x + 2, z + (j ? -16 : 16), pick(r, ['#e0e0e0', '#c0392b', '#2471a3']), 0.3); // parked along the alley: it is only 8 m wide
    }
    p.solidRect(0, 0, 62, 70, 10);
  },
  containers: (p, c, r) => {
    const cols = ['#c0392b', '#1f618d', '#d4ac0d', '#1e8449', '#7d3c98', '#e67e22', '#566573'];
    for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) {
      const hgt = 1 + Math.floor(r() * 3);
      for (let s = 0; s < hgt; s++) p.box(5.6, 2.6, 12, -28 + i * 11, -25.2 + j * 12.6, cols[Math.floor(r() * cols.length)], 0.3 + s * 2.6);
    }
    for (const x of [-34, 34]) {
      p.box(1.2, 28, 1.2, x, -34, '#e8a317', 0.3);
      p.box(1.2, 28, 1.2, x, 34, '#e8a317', 0.3);
    }
    p.box(72, 1.4, 1.6, 0, -34, '#e8a317', 28);
    p.box(72, 1.4, 1.6, 0, 34, '#e8a317', 28);
    p.solidRect(0, 0, 70, 66, 14);
  },
  power: (p, c, r) => {
    for (const x of [-18, 18]) {
      p.cyl(7, 10, 36, x, -14, '#cdd1d4', 0.3, 20);
      p.cyl(8, 7, 6, x, -14, '#cdd1d4', 36.3, 20);
      p.cyl(4.5, 4.5, 0.4, x, -14, '#e5e7eb', 42, 14);
    }
    p.box(40, 14, 20, 0, 18, '#8a929b');
    p.cyl(1.6, 2, 40, -14, 18, '#7a7f85', 14.3, 10);
    p.cyl(1.6, 2, 40, 14, 18, '#7a7f85', 14.3, 10);
    for (let i = 0; i < 4; i++) {
      p.box(0.5, 20, 0.5, -30 + i * 20, 34, '#555b63', 0.3);
      p.box(7, 0.4, 0.4, -30 + i * 20, 34, '#555b63', 18);
    }
    p.solidRect(0, -14, 50, 22, 36);
    p.solidRect(0, 18, 40, 20, 14);
  },
  harbor: (p, c, r) => {
    p.waterBox(c.w - 0.1, 30, 0, -c.d / 2 + 15.05, 0.16);
    p.box(c.w, 0.5, c.d - 30, 0, 15, '#8a8f94', 0.3);
    p.box(56, 9, 14, 0, -26, '#2e3a46', 0.3);
    p.box(14, 12, 10, 20, -26, '#e8e4d6', 9.3);
    p.cyl(1.5, 1.5, 8, 24, -26, '#c0392b', 21.3, 8);
    for (let i = 0; i < 7; i++) p.box(5.6, 2.6, 12, -26 + i * 6.2, -26, pick(r, ['#c0392b', '#1f618d', '#d4ac0d', '#1e8449']), 9.3);
    for (const x of [-20, 6]) {
      p.box(1, 26, 1, x, 4, '#e8a317', 0.3);
      p.box(1, 26, 1, x, 14, '#e8a317', 0.3);
      p.box(1.2, 1.4, 44, x, -6, '#e8a317', 26);
    }
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) p.box(5.6, 2.6, 12, -26 + i * 8, 24, pick(r, ['#c0392b', '#1f618d', '#d4ac0d']), 0.8 + j * 2.6);
    p.solidRect(0, 20, 70, 36, 8);
  },
  skatepark: (p, c, r) => {
    p.box(c.w - 6, 0.3, c.d - 6, 0, 0, '#9a9f9e', 0.3);
    for (let i = 0; i < 7; i++) {
      const x = -26 + (i % 4) * 17;
      const z = -22 + Math.floor(i / 4) * 30;
      p.prism(12, 3.2, 8, x, z, pick(r, ['#e74c3c', '#3498db', '#f1c40f', '#2ecc71', '#9b59b6']), 0.5, i % 2 === 0);
    }
    p.cyl(10, 10, 2.4, 0, 0, '#8a8f8e', 0.3, 24);
    p.cyl(8, 8, 2.5, 0, 0, '#6f7473', 0.35, 24);
    for (let i = 0; i < 6; i++) p.box(8, 0.8, 0.5, -26 + i * 10, 30, '#d5d8d6', 0.6);
    for (let i = 0; i < 6; i++) p.tree(-32 + i * 13, -34, 0.8);
  },
  campus: (p, c, r) => {
    const k = Math.floor(r() * 4);
    p.box(c.w - 4, 0.2, c.d - 4, 0, 0, '#7da06d', 0.3);
    for (const [x, z, w, d] of [[-24, -24, 24, 16], [24, -24, 24, 16], [-24, 24, 24, 16], [24, 24, 24, 16]] as const) {
      p.fac(k, w, 14, d, x, z);
      p.prism(w, 3, d + 1, x, z, '#6b4a3a', 14.3, true);
    }
    p.box(4, 0.15, 60, 0, 0, '#cfc7b2', 0.5);
    p.box(60, 0.15, 4, 0, 0, '#cfc7b2', 0.5);
    p.fac(2, 8, 32, 8, 0, 0, 0.3);
    p.cone(6, 9, 0, 0, '#4d6a6a', 32.3, 4, Math.PI / 4);
    p.glowBox(4, 4, 0.3, 0, 4.1, 24);
    for (let i = 0; i < 10; i++) p.tree(-30 + (i % 5) * 15, i < 5 ? 0 : 0.01, 0.9);
    p.solidRect(-24, -24, 24, 16, 14);
    p.solidRect(24, -24, 24, 16, 14);
    p.solidRect(-24, 24, 24, 16, 14);
    p.solidRect(24, 24, 24, 16, 14);
  },
  stadium: (p, c, r) => {
    const prof = [new THREE.Vector2(0.01, 3), new THREE.Vector2(22, 3), new THREE.Vector2(31, 16), new THREE.Vector2(34, 16), new THREE.Vector2(34, 0.3)];
    const g = new THREE.LatheGeometry(prof, 36);
    const pos = g.getAttribute('position');
    const arr = new Float32Array(pos.count * 3);
    const stand = C(pick(r, ['#c9ced6', '#d8c9b0', '#b8c4d0']));
    const grass = C('#3d8a3a');
    for (let i = 0; i < pos.count; i++) {
      const rad = Math.hypot(pos.getX(i), pos.getZ(i));
      const isPitch = pos.getY(i) < 3.05 && rad <= 22.1;
      const col = isPitch ? grass : stand;
      arr[i * 3] = col.r;
      arr[i * 3 + 1] = col.g;
      arr[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    g.applyMatrix4(_m.compose(_t.set(p.cx, 0, p.cz), _q.identity(), _s.set(1, 1, 1)));
    p.ch.solid.push(g);
    p.solids.cyl(p.cx, p.cz, 34, 0.3, 16);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      p.cyl(0.5, 0.7, 30, Math.cos(a) * 36, Math.sin(a) * 36, '#9aa0a8', 0.3, 6);
      p.glowBox(4, 2, 0.6, Math.cos(a) * 36, Math.sin(a) * 36, 30.3);
    }
    p.box(c.w - 6, 0.2, c.d - 6, 0, 0, '#808890', 0.16);
    p.solidRect(0, 0, 66, 66, 17);
  },
  observatory: (p, c, r) => {
    p.box(c.w - 8, 0.3, c.d - 8, 0, 0, '#4f7a4a', 0.3);
    p.cyl(13, 14, 16, 0, 0, '#e5e7eb', 0.3, 24);
    p.dome(13, 0, 0, '#f1f5f9', 16.3);
    p.glowBox(2.4, 12, 0.6, 0, 12.8, 20, 0);
    p.cyl(1, 1, 16, 4, 8, '#9aa3ad', 24, 8);
    p.box(30, 5, 8, 0, 24, '#d6d9dd');
    for (let i = 0; i < 12; i++) p.tree(-32 + (i % 6) * 13, i < 6 ? -32 : 36, 0.9, true);
    p.solidRect(0, 0, 28, 28, 18);
  },
  greenhouse: (p, c, r) => {
    p.box(c.w - 4, 0.3, c.d - 4, 0, 0, '#5a8a50', 0.3);
    p.cyl(21, 21, 0.6, 0, 0, '#d8d4c8', 0.3, 28);
    const glassCol = '#bfe0d8';
    p.dome(20, 0, 0, glassCol, 0.9);
    p.dome(10, 22, 18, glassCol, 0.9);
    p.dome(9, -24, 16, glassCol, 0.9);
    for (let i = 0; i < 9; i++) p.tree(Math.cos(i) * 9, Math.sin(i * 1.9) * 9, 1.3);
    p.glowSph(2, 0, 4, 0);
    for (let i = 0; i < 6; i++) p.box(5, 0.6, 5, -30 + i * 12, -32, pick(r, ['#e74c3c', '#f1c40f', '#e91e63', '#ff9800']), 0.3);
  },
  school: (p, c, r) => {
    const wall = pick(r, ['#b5694f', '#c9b48a', '#a8b3c2']);
    p.box(50, 9, 14, 0, -22, wall);
    p.box(14, 9, 30, -18, -6, wall);
    p.prism(50, 3, 15, 0, -22, '#5a4a3a', 9.3, true);
    p.glowBox(2, 1.6, 0.2, -10, -14.9, 3);
    p.glowBox(2, 1.6, 0.2, 10, -14.9, 3);
    p.torus(18, 0.5, 14, 0.35, 16, '#c0392b', Math.PI / 2);
    p.box(24, 0.3, 14, 14, 16, '#3a7a52', 0.32);
    p.cyl(0.15, 0.15, 12, -30, 6, '#ccc', 0.3, 6);
    p.box(2.4, 1.4, 0.1, -29, 6, '#2471a3', 9);
    for (let i = 0; i < 3; i++) {
      p.box(0.2, 3, 0.2, -30 + i * 4, 30, '#555', 0.3);
      p.box(0.2, 3, 0.2, -28 + i * 4, 30, '#555', 0.3);
      p.box(2.4, 0.2, 0.2, -29 + i * 4, 30, '#555', 3.3);
    }
    p.solidRect(0, -22, 50, 14, 10);
    p.solidRect(-18, -6, 14, 30, 10);
  },
  lake: (p, c, r) => {
    p.box(c.w, 0.2, c.d, 0, 0, '#5a8f52', 0.3);
    p.waterCyl(26 + r() * 4, 0, 0);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + r() * 0.2;
      const rad = 32 + r() * 5;
      p.tree(Math.cos(a) * rad, Math.sin(a) * rad * 0.9, 1 + r() * 0.4, i % 3 === 0);
    }
    p.box(10, 0.5, 52, 0, 0, '#8a6a4a', 1.0);
    for (const z of [-26.6, 26.6]) p.box(8, 0.5, 1.4, 0, z, '#7a5c3e', 0.5);
    p.cyl(3, 3, 0.4, 0, 0, '#8a6a4a', 1.0, 8);
    p.cone(4, 3, 0, 0, '#a64032', 4.2, 8);
    for (const x of [-1.6, 1.6]) for (const z of [-1.6, 1.6]) p.cyl(0.15, 0.15, 3, x, z, '#6b4a3a', 1.2, 6);
  },
  houses: (p, c, r) => {
    p.box(c.w, 0.2, c.d, 0, 0, '#5f9450', 0.3);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const x = -24 + i * 24 + (r() - 0.5) * 3;
      const z = -24 + j * 24 + (r() - 0.5) * 3;
      p.box(7, 0.1, 10, x, z + 11, '#a8a69c', 0.35);
      p.house(x, z, 12 + r() * 4, 9 + r() * 3, pick(r, PAL), pick(r, ROOFS));
      p.tree(x + 11, z - 6, 0.7 + r() * 0.4);
      if (r() > 0.5) p.box(2.6, 1.2, 5, x - 9, z + 9, pick(r, ['#c0392b', '#2c3e50', '#d4ac0d', '#7f8c8d']), 0.35);
      p.solidRect(x, z, 13, 10, 6);
    }
  },
  apartments: (p, c, r) => {
    const k = Math.floor(r() * 4);
    p.box(c.w, 0.2, c.d, 0, 0, '#6a9a58', 0.3);
    for (const [x, z, w, d] of [[-24, -22, 22, 30], [24, -22, 22, 30], [-24, 28, 22, 16], [24, 28, 22, 16]] as const) {
      p.fac(k + Math.floor(r() * 2), w, 18 + r() * 24, d, x, z);
      p.solidRect(x, z, w, d, 20);
    }
    p.waterCyl(6, 0, 4);
    for (let i = 0; i < 6; i++) p.tree(-10 + (i % 3) * 10, i < 3 ? 14 : 28, 0.9);
  },
  church: (p, c, r) => {
    p.box(c.w, 0.2, c.d, 0, 0, '#6a9a58', 0.3);
    p.box(14, 9, 26, 0, 4, '#e4dccb');
    p.prism(14, 6, 27, 0, 4, '#6b4a3a', 9.3, false);
    p.box(7, 16, 7, 0, -12, '#e4dccb');
    p.cone(5.4, 14, 0, -12, '#5b6a78', 16.3, 4, Math.PI / 4);
    p.glowBox(1.6, 3, 0.2, 0, 17.6, 12);
    for (let i = 0; i < 24; i++) p.box(1.2, 0.3, 2.2, -28 + (i % 8) * 8, 22 + Math.floor(i / 8) * 7, '#9aa09a', 0.3);
    for (let i = 0; i < 8; i++) p.tree(-30 + i * 8.5, -34, 0.8, true);
    p.solidRect(0, 0, 14, 28, 10);
  },
  golf: (p, c, r) => {
    p.box(c.w, 0.2, c.d, 0, 0, '#4f9a48', 0.3);
    for (let i = 0; i < 5; i++) {
      const x = -26 + (i % 3) * 26 + (r() - 0.5) * 8;
      const z = -24 + Math.floor(i / 3) * 34 + (r() - 0.5) * 8;
      p.cyl(7, 7, 0.1, x, z, '#6ac15a', 0.5, 20);
      p.cyl(2.2, 2.2, 0.12, x + 9, z + 2, '#e8d9a8', 0.5, 12);
      p.cyl(0.08, 0.08, 3, x, z, '#eee', 0.5, 5);
      p.box(1.2, 0.8, 0.05, x + 0.6, z, '#e74c3c', 2.6);
    }
    p.waterCyl(8, 20, -26);
    p.box(18, 4, 10, -26, 30, '#c9b48a');
    p.prism(18, 3, 11, -26, 30, '#5b3a2e', 4.3, true);
    for (let i = 0; i < 14; i++) p.tree(-34 + (i % 7) * 11, i < 7 ? 36 : -36, 0.9, i % 2 === 0);
  },
  forest: (p, c, r) => {
    p.box(c.w, 0.2, c.d, 0, 0, '#3f7a3a', 0.3);
    for (let i = 0; i < 90; i++) {
      const x = (r() - 0.5) * (c.w - 6);
      const z = (r() - 0.5) * (c.d - 6);
      if (Math.abs(x) < 3) continue;
      p.tree(x, z, 0.9 + r() * 0.7, r() > 0.45);
    }
    p.box(3.4, 0.15, c.d, 0, 0, '#9a8a6a', 0.45);
    p.box(10, 3, 8, 22, 18, '#8a6a4a');
    p.prism(10, 2.6, 9, 22, 18, '#5b3a2e', 3.3, true);
  },
  windmill: (p, c, r) => {
    const cols = ['#c9b25a', '#9ab85a', '#d8c47a', '#8aa84a'];
    for (let i = 0; i < 6; i++) p.box(c.w / 2 - 2, 0.2, c.d / 3 - 2, i % 2 ? c.w / 4 : -c.w / 4, -c.d / 3 + Math.floor(i / 2) * (c.d / 3), cols[(i + Math.floor(r() * 4)) % 4], 0.3);
    p.cyl(2.1, 5, 21.2, -22, -4, '#e8e0d0', 0.3, 12);
    p.sph(2.1, -22, 21.4, -4, '#6b4a3a');
    p.box(0.9, 0.9, 7.6, -22, -0.2, '#4a3428', 22.25); // the axle the sails turn on
    p.box(1.4, 26, 0.5, -22, 3.4, '#6b4a3a', 9.7, 0);
    p.box(26, 1.4, 0.5, -22, 3.4, '#6b4a3a', 22, 0);
    p.box(12, 8, 18, 18, 14, '#a64032');
    p.prism(12, 5, 19, 18, 14, '#5b3a2e', 8.3, false);
    p.house(18, -16, 12, 9, '#e8dcc0', '#6b2f2f');
    for (let i = 0; i < 6; i++) p.box(1, 0.8, 1, -30 + i * 3, 28, '#caa84a', 0.3);
    for (let i = 0; i < 8; i++) p.tree(-34 + i * 9, -34, 0.9);
    p.solidRect(-22, -4, 8, 8, 22);
    p.solidRect(18, 14, 12, 18, 12);
  },
  zoo: (p, c, r) => {
    p.box(c.w, 0.2, c.d, 0, 0, '#6aa05a', 0.3);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      const x = -26 + i * 17;
      const z = -22 + j * 22;
      p.box(14, 0.15, 14, x, z, '#b8a06a', 0.39);
      for (const s of [-7, 7]) {
        p.box(14, 1.4, 0.2, x, z + s, '#6b4a3a', 0.4);
        p.box(0.2, 1.4, 14, x + s, z, '#6b4a3a', 0.4);
      }
      if ((i + j) % 3 === 0) {
        p.box(3.2, 2, 1.6, x, z, '#b8a58a', 0.4);
        p.box(0.4, 1.8, 0.4, x + 1.4, z, '#b8a58a', 0.4);
        p.box(0.9, 3, 0.9, x + 1.8, z + 0.1, '#b8a58a', 2.1);
      } else if ((i + j) % 3 === 1) {
        p.box(3, 2.2, 1.6, x, z, '#8a8f98', 0.4);
        p.sph(0.9, x + 1.8, 1.8, z, '#8a8f98');
      } else p.waterCyl(4.5, x, z, 0.4);
      p.tree(x + 4, z - 4, 0.7);
    }
    p.box(12, 3, 6, 0, 34, '#c9b48a');
  },
  fairground: (p, c, r) => {
    p.box(c.w, 0.2, c.d, 0, 0, '#9a9585', 0.3);
    p.torus(20, 0.6, -8, 22.4, 0, '#e74c3c', 0);
    p.torus(12, 0.4, -8, 22.4, 0, '#f1c40f', 0);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      p.bar(-8, 22.4, -8 + Math.cos(a) * 20, 22.4 + Math.sin(a) * 20, 0, 0.25, '#cfd3d8');
      p.box(1.6, 1.8, 1.6, -8 + Math.cos(a) * 20, 0, pick(r, ['#e74c3c', '#3498db', '#f1c40f', '#2ecc71']), 22.4 + Math.sin(a) * 20 - 1.8);
    }
    for (const z of [-2, 2]) { p.bar(-15, 0.4, -8, 22.4, z, 0.6, '#9aa0a8', true); p.bar(-1, 0.4, -8, 22.4, z, 0.6, '#9aa0a8', true); }
    p.box(1, 1, 4.8, -8, 0, '#9aa0a8', 21.9);
    p.glowSph(1.4, -8, 22.4, 0);
    p.cyl(8, 8, 1, 24, 18, '#c0392b', 0.3, 16);
    p.cone(9, 6, 24, 18, '#f1c40f', 5.3, 16);
    for (let i = 0; i < 4; i++) p.cyl(0.3, 0.3, 4.9, 24 + Math.cos(i * 1.57) * 5, 18 + Math.sin(i * 1.57) * 5, '#fff', 0.5, 6);
    for (let i = 0; i < 6; i++) {
      p.box(5, 3, 3.5, -30 + i * 10, -32, pick(r, ['#e91e63', '#00acc1', '#ff9800', '#8bc34a']), 0.3);
      p.prism(6, 1.6, 4, -30 + i * 10, -32, '#fff', 3.3, true);
    }
    p.solidRect(-8, 0, 6, 6, 44);
  },
  castle: (p, c, r) => {
    p.box(c.w, 0.3, c.d, 0, 0, '#5f8a50', 0.3);
    p.waterBox(c.w - 10, c.d - 10, 0, 0, 0.46);
    p.box(c.w - 22, 1.2, c.d - 22, 0, 0, '#8f8a7e', 0.3);
    const st = '#a39d8e';
    p.box(46, 12, 3, 0, 22, st, 1.5);
    p.box(46, 12, 3, 0, -22, st, 1.5);
    p.box(3, 12, 46, 22, 0, st, 1.5);
    p.box(3, 12, 46, -22, 0, st, 1.5);
    for (const [x, z] of [[-22, -22], [22, -22], [-22, 22], [22, 22]]) {
      p.cyl(5, 5.5, 22, x, z, st, 1.5, 14);
      p.cone(6.4, 9, x, z, pick(r, ['#8a2f2f', '#2f4a8a', '#2f6a4a']), 23.5, 14);
    }
    p.box(14, 24, 14, 0, -4, '#b4ae9f', 1.5);
    p.cone(9.5, 12, 0, -4, '#8a2f2f', 25.5, 4, Math.PI / 4);
    p.glowBox(3, 5, 0.2, 0, 3.1, 14);
    p.box(7, 0.5, 13, 0, 34.4, '#8a6a4a', 1.03);
    p.box(6, 8, 0.3, 0, 23.6, '#3a2a1e', 1.5);
    p.solidRect(0, 0, 50, 50, 26);
  },
  resort: (p, c, r) => {
    p.box(c.w, 0.2, c.d, 0, 0, '#e8dcb0', 0.3);
    const k = Math.floor(r() * 4);
    p.fac(k, 56, 22, 14, 0, -28);
    p.fac(k + 1, 14, 21.6, 28.6, -20.9, -6.8);
    p.fac(k + 1, 14, 21.6, 28.6, 20.9, -6.8);
    p.waterBox(30, 22, 0, 6, 0.36);
    p.waterBox(8, 8, 0, 6, 0.55);
    for (let i = 0; i < 8; i++) p.box(1.4, 0.5, 2.6, -13 + (i % 4) * 8.6, 21 + Math.floor(i / 4) * 0, '#f1f5f9', 0.35);
    for (let i = 0; i < 8; i++) {
      const x = -34 + i * 9.6;
      p.cyl(0.18, 0.28, 7, x, 34, '#8b6b43', 0.3, 6);
      p.sph(2.2, x, 7.8, 34, '#2f7d3a', 0.45);
    }
    p.solidRect(0, -22, 56, 22, 22);
    p.solidRect(-21, -4, 14, 36, 22);
    p.solidRect(21, -4, 14, 36, 22);
  },
};

/** One city block by itself, standing on its own patch of ground: lets the tests look for parts left hanging in the air. */
export function buildBlock(cell: Cell): THREE.Group {
  const ch = new Chunk(), out = new THREE.Group(), none = { box: () => {}, cyl: () => {} } as unknown as Solids;
  const ground = new THREE.BoxGeometry(cell.w, 0.3, cell.d).translate(cell.cx, 0.15, cell.cz);
  paint(ground, C('#808080'));
  ch.solid.push(ground);
  let s = cell.seed;
  B[cell.arch](new P(ch, cell.cx, cell.cz, [], none), cell, () => (s = (s * 16807) % 2147483647) / 2147483647);
  const add = (l: List, name: string, color: string): void => l.forEach((g) => { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color })); m.name = name; out.add(m); });
  add(ch.solid, 'solid', '#808080'); add(ch.veg, 'tree', '#3b7a4c'); add(ch.glow, 'light', '#ffd9a0'); add(ch.water, 'water', '#1a8fa6');
  ch.fac.forEach((l, i) => add(l, 'windows', FAC_COLORS[i]));
  return out;
}

export interface Traffic {
  /** Moving car close to a point, if any. */
  near: (x: number, z: number, r: number, carsOnly?: boolean) => { x: number; z: number; ry: number; color: string; kind: RideKind } | null;
  take: (x: number, z: number, r: number) => { x: number; z: number; ry: number; color: string; kind: RideKind; plate?: string } | null;
  /** Every moving car close to a point: where it is, how fast it is going the way it faces, and how to make it stop dead. */
  around: (x: number, z: number, r: number, f: (c: { x: number; z: number; ry: number; v: number; len: number; kind: 0 | 1 | 2; tall: boolean; stop: () => void }) => void) => void;
  /** Something to brake for (the player, or the car they are in). */
  obstacle: { x: number; z: number };
  /** Cars standing in the road, for drivers to go round. */
  blocks: () => { x: number; z: number }[];
  /** Closed lanes, for drivers to move out of. */
  sites: () => (Site | null)[];
  /** The clock the signals run on. */
  clock: () => number;
  /** Somebody leaning on theirs. */
  horn: (x: number, z: number) => void;
}

/** Builds the whole outer city and returns the colliders and block rects for it. */
export function buildMegaCity(
  scene: THREE.Scene,
  windowMats: THREE.MeshStandardMaterial[],
  colliders: THREE.Box3[],
  solids: Solids
): { rects: { x: number; z: number; w: number; d: number; district: string }[]; update: (dt: number, px: number, pz: number) => void; street: Streetscape; traffic: Traffic } {
  const solidMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.02, side: THREE.DoubleSide });
  addSurfaceDetail(solidMat);
  const glowMat = new THREE.MeshStandardMaterial({ color: '#ffd9a0', emissive: '#ffb865', emissiveIntensity: 0.9, roughness: 0.3 });
  const waterMat = createWaterMaterial('#1a8fa6', createWaterNormalTexture(128), 5);
  const facMats = FAC_COLORS.map((hex, i) => {
    const { map, emissiveMap, ormMap } = createSkyscraperFacadeTextures(500 + i * 17, hex, 4, 8, FAC_STYLES[i], true);
    const m = new THREE.MeshStandardMaterial({ map, emissiveMap, roughnessMap: ormMap, metalnessMap: ormMap, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.6, roughness: 1, metalness: 1, envMapIntensity: 1.35 });
    addWindowScatter(m, 4, 8);
    addTowerGlass(m, 4, 8);
    windowMats.push(m);
    return m;
  });
  windowMats.push(glowMat);

  const chunks = new Map<string, Chunk>();
  const rects: { x: number; z: number; w: number; d: number; district: string }[] = [];
  const GROUND: Record<string, string> = { downtown: '#a8a69c', harbor: '#80848a', campus: '#7da06d', suburb: '#6f9a5c', wild: '#5a8a50' };

  for (const cell of CITY_CELLS) {
    const key = `${Math.floor((cell.cx + 1500) / 420)},${Math.floor((cell.cz + 2100) / 420)}`;
    let ch = chunks.get(key);
    if (!ch) {
      ch = new Chunk();
      chunks.set(key, ch);
    }
    const p = new P(ch, cell.cx, cell.cz, colliders, solids);
    const g = new THREE.BoxGeometry(cell.w, 0.3, cell.d);
    g.translate(cell.cx, 0.15, cell.cz);
    paint(g, C(GROUND[cell.district]));
    ch.solid.push(g);
    solids.box(cell.cx, cell.cz, cell.w, cell.d, 0, 0.3);
    {
      const wk = 2.75;
      for (const [w, d, ox, oz] of [[cell.w + wk * 2, wk, 0, cell.d / 2 + wk / 2], [cell.w + wk * 2, wk, 0, -cell.d / 2 - wk / 2], [wk, cell.d, cell.w / 2 + wk / 2, 0], [wk, cell.d, -cell.w / 2 - wk / 2, 0]]) p.box(w, 0.17, d, ox, oz, '#c3bcae', 0);
      for (const [w, d, ox, oz] of [[cell.w + wk * 2 + 0.3, 0.3, 0, cell.d / 2 + wk], [cell.w + wk * 2 + 0.3, 0.3, 0, -cell.d / 2 - wk], [0.3, cell.d + wk * 2, cell.w / 2 + wk, 0], [0.3, cell.d + wk * 2, -cell.w / 2 - wk, 0]]) p.box(w, 0.2, d, ox, oz, '#e2ddd2', 0);
    }
    let s = cell.seed;
    const rnd = () => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };
    B[cell.arch](p, cell, rnd);
    rects.push({ x: cell.cx, z: cell.cz, w: cell.w, d: cell.d, district: cell.district });
  }

  // Roads and lane dashes and street lamps, outside the old core
  const st = createStreetTextures();
  const roadMat = new THREE.MeshStandardMaterial({ map: st.map, roughnessMap: st.roughnessMap, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const plainMat = new THREE.MeshStandardMaterial({ map: st.plain, roughnessMap: st.roughnessMap, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const paintMat = new THREE.MeshStandardMaterial({ color: '#dcdcd6', roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -8 });
  addAsphalt(roadMat);
  addAsphalt(plainMat);
  addAsphalt(paintMat, { manholes: false });
  const roads: THREE.BufferGeometry[] = [];
  const junctions: THREE.BufferGeometry[] = [];
  const stripes: THREE.BufferGeometry[] = [];
  const lamps = new Chunk();
  const flat = (w: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry => {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    g.translate(x, y, z);
    return g;
  };
  const addStrip = (x0: number, x1: number, z0: number, z1: number, horizontal: boolean) => {
    const w = x1 - x0;
    const d = z1 - z0;
    if (w <= 0 || d <= 0) return;
    const g = flat(w, d, (x0 + x1) / 2, horizontal ? 0.055 : 0.05, (z0 + z1) / 2);
    for (let a = horizontal ? x0 : z0, end = horizontal ? x1 : z1; a < end; a += 300) { // in lengths, so no single piece is huge
      const b = Math.min(end, a + 300);
      horizontal ? solids.box((a + b) / 2, (z0 + z1) / 2, b - a, d, 0.055, 0.055) : solids.box((x0 + x1) / 2, (a + b) / 2, w, b - a, 0.05, 0.05);
    }
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    const len = (horizontal ? w : d) / 24;
    for (let i = 0; i < 4; i++) horizontal ? uv.setXY(i, uv.getY(i), uv.getX(i) * len) : uv.setXY(i, uv.getX(i), uv.getY(i) * len);
    roads.push(g);
  };
  const { xs, zs } = LINES;
  const north = CORE.z0 - 4; // vertical roads start north of the core
  const minX = WORLD_BOUNDS.minX;
  const maxX = WORLD_BOUNDS.maxX;
  const minZ = WORLD_BOUNDS.minZ;
  for (const x of xs) {
    if (x < minX || x > maxX) continue;
    const insideCore = x > CORE.x0 && x < CORE.x1;
    addStrip(x - ROAD_W / 2, x + ROAD_W / 2, minZ, insideCore ? north : 75, false);
  }
  for (const z of zs) {
    if (z < minZ) continue;
    const northOfCore = z < CORE.z0;
    if (northOfCore) addStrip(minX, maxX, z - ROAD_W / 2, z + ROAD_W / 2, true);
    else {
      addStrip(minX, -(-CORE.x0) - 1, z - ROAD_W / 2, z + ROAD_W / 2, true);
      addStrip(CORE.x1 + 1, maxX, z - ROAD_W / 2, z + ROAD_W / 2, true);
    }
  }
  // lamp posts at junctions
  for (const x of xs) for (const z of zs) {
    if (x < minX || x > maxX || z < minZ) continue;
    if (x > CORE.x0 - 12 && x < CORE.x1 + 12 && z > CORE.z0 - 12) continue;
    junctions.push(flat(ROAD_W, ROAD_W, x, 0.065, z));
    for (let k = -3; k <= 3; k++) for (const s of [-1, 1]) {
      stripes.push(flat(0.7, 3, x + k * 1.9, 0.07, z + s * 12.4), flat(3, 0.7, x + s * 12.4, 0.07, z + k * 1.9));
    }
  }
  const roadsMesh = new THREE.Mesh(mergeGeometries(roads, false)!, roadMat);
  roadsMesh.receiveShadow = true;
  scene.add(roadsMesh);
  for (const [l, m] of [[junctions, plainMat], [stripes, paintMat]] as const) {
    const jm = new THREE.Mesh(mergeGeometries(l, false)!, m);
    jm.receiveShadow = true;
    scene.add(jm);
  }
  {
    const sg = lamps.solid.length ? mergeGeometries(lamps.solid, false) : null;
    if (sg) scene.add(new THREE.Mesh(sg, solidMat));
    const gg = lamps.glow.length ? mergeGeometries(lamps.glow, false) : null;
    if (gg) scene.add(new THREE.Mesh(gg, glowMat));
  }

  const veg: { m: THREE.Mesh; x: number; z: number }[] = [];
  const leafy: { m: THREE.Mesh; x: number; z: number; r: number }[] = [];
  for (const ch of chunks.values()) {
    const add = (list: List, mat: THREE.Material, shadow = false): THREE.Mesh | null => {
      if (!list.length) return null;
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      if (!merged) return null;
      const m = new THREE.Mesh(merged, mat);
      m.castShadow = shadow;
      m.receiveShadow = true;
      scene.add(m);
      return m;
    };
    add(ch.solid, solidMat, true);
    const v = add(ch.veg, solidMat, true);
    if (v) {
      v.geometry.computeBoundingSphere();
      veg.push({ m: v, x: v.geometry.boundingSphere!.center.x, z: v.geometry.boundingSphere!.center.z });
    }
    if (ch.leaves.count) {
      const l = ch.leaves.mesh();
      l.geometry.computeBoundingSphere();
      const b = l.geometry.boundingSphere!;
      scene.add(l);
      leafy.push({ m: l, x: b.center.x, z: b.center.z, r: b.radius });
    }
    ch.fac.forEach((l, i) => add(l, facMats[i], true));
    add(ch.glow, glowMat);
    add(ch.water, waterMat);
  }

  // Ambient traffic on the outer roads (instanced, cosmetic)
  const COUNT = 260;
  const fleet = new CarFleet(scene, COUNT);
  const palette = ['#8f1d1a', '#1d2b3a', '#eceff1', '#8d9196', '#123f63', '#33373d', '#0f1114', '#c9b28a', '#17483a'];
  const paints = palette.map((h) => new THREE.Color(h));
  const suv = (i: number): boolean => i % 5 === 1 || i % 5 === 3;
  type Lane = { held?: number; beep?: number; vertical: boolean; fixed: number; t: number; speed: number; len0: number; len1: number; v: number; x: number; z: number; ry: number; kind: 0 | 1 | 2; g: number; dir: number; line: number; /** How far it has moved over for road works, in metres. */ over: number; slow: boolean; ix: number; iz: number };
  const lanes: Lane[] = [];
  let seed = 77;
  const rr = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < COUNT; i++) {
    const vertical = rr() > 0.5;
    const roadsList = vertical ? xs.filter((x) => x >= minX && x <= maxX) : zs.filter((z) => z < CORE.z0 && z >= minZ);
    const line = roadsList[Math.floor(rr() * roadsList.length)];
    const dir = rr() > 0.5 ? 1 : -1;
    const laneOffset = (vertical ? -dir : dir) * (rr() > 0.6 ? 5.2 : 1.8);
    const len0 = vertical ? minZ + 20 : minX + 20;
    const len1 = vertical ? (line > CORE.x0 && line < CORE.x1 ? north - 10 : 60) : maxX - 20;
    lanes.push({ vertical, fixed: line + laneOffset, t: len0 + rr() * (len1 - len0), speed: dir * (14 + rr() * 12), len0, len1, v: 1, x: 1e6, z: 1e6, ry: 0, kind: i % 13 === 5 ? 1 : i % 9 === 4 ? 2 : 0, g: 0, dir, line, over: 0, slow: false, ix: vertical ? XS.indexOf(line) : -1, iz: vertical ? -1 : ZS.indexOf(line) });
  }
  // Who is behind whom: each lane keeps its own running order
  const byLane = new Map<string, Lane[]>();
  for (const l of lanes) {
    if (l.kind) l.speed *= 0.72; // buses and vans take it easy
    const k = `${l.vertical}|${l.fixed}`;
    if (!byLane.has(k)) byLane.set(k, []);
    byLane.get(k)!.push(l);
  }
  const big = [0, 1].map((k) => {
    const m = new THREE.InstancedMesh(buildTruck(k === 0 ? 'bus' : 'van'), carMaterial(), COUNT);
    m.frustumCulled = false;
    m.count = 0;
    scene.add(m);
    return m;
  });
  const LEN = [4.8 * CAR_SCALE, 11.2, 6.6];
  const dummy = new THREE.Object3D();
  const street = new Streetscape(scene);
  let time = 0;
  const nearest = (x: number, z: number, r: number, skipBig = false): number => {
    let best = -1;
    let bd = r * r;
    lanes.forEach((l, i) => { if (skipBig && l.kind) return; const q = (l.x - x) ** 2 + (l.z - z) ** 2; if (q < bd) { bd = q; best = i; } });
    return best;
  };
  const describe = (i: number) => ({ plate: plateOf(i % 128), x: lanes[i].x, z: lanes[i].z, ry: lanes[i].ry, color: lanes[i].kind ? '#ffffff' : palette[i % palette.length], kind: (lanes[i].kind === 1 ? 'bus' : lanes[i].kind === 2 ? 'van' : suv(i) ? 'suv' : 'sedan') as RideKind });
  const traffic: Traffic = {
    near: (x, z, r, cars) => { const i = nearest(x, z, r, cars); return i < 0 ? null : describe(i); },
    take: (x, z, r) => {
      const i = nearest(x, z, r);
      if (i < 0) return null;
      const d = describe(i);
      lanes[i].t = lanes[i].t - lanes[i].len0 > (lanes[i].len1 - lanes[i].len0) / 2 ? lanes[i].len0 : lanes[i].len1; // rejoins far away
      lanes[i].x = lanes[i].z = 1e6;
      return d;
    },
    around: (x, z, r, f) => { for (let i = 0; i < COUNT; i++) { const l = lanes[i]; if (Math.abs(l.x - x) < r && Math.abs(l.z - z) < r) f({ x: l.x, z: l.z, ry: l.ry, v: Math.abs(l.speed) * l.v, len: LEN[l.kind], kind: l.kind, tall: suv(i), stop: () => { l.held = 7; } }); } },
    obstacle: { x: 1e6, z: 1e6 },
    blocks: () => [],
    sites: () => [],
    clock: () => time,
    horn: () => {},
  };
  const update = (dt: number, px: number, pz: number): void => {
    for (const v of veg) v.m.visible = Math.hypot(v.x - px, v.z - pz) < 850;
    for (const v of leafy) v.m.visible = Math.hypot(v.x - px, v.z - pz) < v.r + 130; // single leaves only read up close; the solid crowns carry the distance
    street.update(dt, px, pz, WORLD_FX.uNight.value);
    fleet.lampMat.color.setScalar(0.55 + WORLD_FX.uNight.value * 5);
    roadMat.roughness = plainMat.roughness = 1 - WORLD_FX.uWet.value * 0.72;
    time += dt;
    for (const ls of byLane.values()) { // distance to the car in front
      const d = ls[0].dir;
      ls.sort((a, b) => (b.t - a.t) * d);
      for (let k = 0; k < ls.length; k++) ls[k].g = k === 0 ? 99 : (ls[k - 1].t - ls[k].t) * d - (LEN[ls[k].kind] + LEN[ls[k - 1].kind]) / 2 - 2.2;
    }
    for (const l of lanes) { l.over = 0; l.slow = false; }
    for (const q of traffic.sites()) { // two lanes into one: whoever is ahead goes first
      if (!q) continue;
      const pack: { l: Lane; a: number }[] = [];
      for (const l of lanes) {
        const how = squeezed(q, l.vertical, l.fixed), a = (l.t - (q.vertical ? q.z : q.x)) * l.dir;
        if (!how || a < -78 || a > 34) continue;
        pack.push({ l, a });
        l.slow = true;
        if (how === 'shut') l.over = (q.other - q.lane) * swerve(a);
      }
      pack.sort((m, n) => n.a - m.a);
      for (let k = 1; k < pack.length; k++) pack[k].l.g = Math.min(pack[k].l.g, pack[k - 1].a - pack[k].a - (LEN[pack[k].l.kind] + LEN[pack[k - 1].l.kind]) / 2 - 2.2);
    }
    for (const b of traffic.blocks()) for (const l of lanes) {
      if (l.over) continue;
      const lat = (l.vertical ? b.x : b.z) - l.fixed, a = ((l.vertical ? b.z : b.x) - l.t) * l.dir, half = LEN[l.kind] / 2;
      if (Math.abs(lat) > 2.5 || a < -9 - half || a > 24 + half) continue;
      const k = a > 7 + half ? 1 - (a - 7 - half) / 17 : a < -4 - half ? 1 + (a + 4 + half) / 5 : 1;
      l.over = -(lat < 0 ? -1 : 1) * (3.1 - Math.abs(lat)) * k * k * (3 - 2 * k);
      l.slow = true;
    }
    fleet.begin();
    let nb = 0;
    let nv = 0;
    for (let i = 0; i < COUNT; i++) {
      const l = lanes[i];
      {
        // Drivers brake for the car in front, for a red light, and for whatever is in their lane
        const s = l.dir;
        const o = traffic.obstacle;
        let gap = l.g, you = 99;
        const ahead = ((l.vertical ? o.z : o.x) - l.t) * s;
        if (Math.abs((l.vertical ? o.x : o.z) - l.fixed - l.over) < 2.3 && ahead > LEN[l.kind] / 2 - 0.5 && ahead < 36) you = ahead - LEN[l.kind] / 2 - 3.4;
        const cross = l.vertical ? ZS : XS;
        const mine = l.vertical ? l.ix : l.iz;
        for (let q = 0; q < cross.length; q++) {
          const stop = (cross[q] - l.t) * s - 13.6 - LEN[l.kind] / 2 - 0.3; // to the line before the crossing
          if (stop < -2.2 || stop > 26) continue;
          if (l.vertical ? !isJunction(l.line, cross[q]) : !isJunction(cross[q], l.line)) continue;
          const c = l.vertical ? signal(mine, q, true, time) : signal(q, mine, false, time);
          if (c === 'red' || (c === 'amber' && stop > 8)) gap = Math.min(gap, stop);
        }
        if (l.held) { l.held = Math.max(0, l.held - dt); you = 0; } // they have just hit somebody: both feet on the brake
        const brakes = 12 / Math.abs(l.speed), stop = you < 30 ? Math.sqrt(Math.max(0, 2 * 7 * you)) / Math.abs(l.speed) : 1; // step out in front of a car and it needs room to stop, like any other
        const want = Math.min((gap > 20 ? 1 : Math.max(0, gap / 20)) * (l.slow ? 0.62 : 1), stop);
        l.v += Math.max((stop < gap / 20 ? -brakes : -2.4) * dt, Math.min(0.42 * dt, want - l.v));
        l.beep = Math.max(0, (l.beep ?? 0) - dt);
        if (stop < 0.7 && stop < l.v - 0.25 && !l.beep) { l.beep = 5; traffic.horn(l.x, l.z); }
        if (gap < 0.4) l.v = 0;
      }
      l.t += l.speed * l.v * dt;
      if (l.t > l.len1) l.t = l.len0;
      if (l.t < l.len0) l.t = l.len1;
      const x = l.vertical ? l.fixed + l.over : l.t;
      const z = l.vertical ? l.t : l.fixed + l.over;
      if (Math.abs(x - px) > 600 || Math.abs(z - pz) > 600) {
        dummy.position.set(0, -50, 0);
        l.x = l.z = 1e6;
      } else {
        dummy.position.set(x, 0, z);
        dummy.rotation.y = l.vertical ? (l.speed > 0 ? 0 : Math.PI) : l.speed > 0 ? Math.PI / 2 : -Math.PI / 2;
        l.ry = dummy.rotation.y;
        l.x = x;
        l.z = z;
      }
      dummy.scale.setScalar(l.kind ? 1 : CAR_SCALE);
      dummy.updateMatrix();
      if (l.kind) {
        if (dummy.position.y > -1) { if (l.kind === 1) big[0].setMatrixAt(nb++, dummy.matrix); else big[1].setMatrixAt(nv++, dummy.matrix); }
      } else if (dummy.position.y > -1) fleet.add(suv(i) ? 'suv' : 'sedan', dummy.matrix, paints[i % paints.length], Math.hypot(x - px, z - pz), i);
    }
    big[0].count = nb;
    big[1].count = nv;
    big[0].instanceMatrix.needsUpdate = big[1].instanceMatrix.needsUpdate = true;
    fleet.end();
  };
  return { rects, update, street, traffic };
}
