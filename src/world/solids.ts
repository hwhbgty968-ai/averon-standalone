import * as THREE from 'three';

/** One solid piece of the world: an upright box (possibly turned) or an upright cylinder. */
export interface Solid { x: number; z: number; hw: number; hd: number; y0: number; y1: number; c: number; s: number; round: boolean }

const CELL = 12;
/** Height of the open ground everywhere that nothing else covers. */
export const EARTH = -0.08;
/** South of this line the open ground is water. */
export const SHORE_Z = 176;
/** Tallest kerb or stair a person walks up without jumping. */
export const STEP = 0.6;

const _box = new THREE.Box3();
const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _r = new THREE.Vector3();

/**
 * What is solid, and how high every surface is. Filled from the same boxes and cylinders the scenery is drawn with, so
 * feet land exactly on what you see and anything you can see standing in the way stops you.
 */
export class Solids {
  private grid = new Map<number, Solid[]>();
  public count = 0;
  /** Shapes that could not be described (for checking). */
  public missed: string[] = [];

  private key(i: number, j: number): number { return (i + 4096) * 8192 + (j + 4096); }

  /** Height of the open country north of `landZ`. */
  land: ((x: number, z: number) => number) | null = null;
  landZ = -1e9;

  add(s: Solid): void {
    if ((s.y0 > 7 && s.z > this.landZ) || s.y1 < -0.5) return;
    const rx = s.round ? s.hw : Math.abs(s.c) * s.hw + Math.abs(s.s) * s.hd, rz = s.round ? s.hd : Math.abs(s.s) * s.hw + Math.abs(s.c) * s.hd;
    const i0 = Math.floor((s.x - rx) / CELL), i1 = Math.floor((s.x + rx) / CELL), j0 = Math.floor((s.z - rz) / CELL), j1 = Math.floor((s.z + rz) / CELL);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > 9000) return;
    this.count++;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = this.key(i, j);
      const l = this.grid.get(k);
      if (l) l.push(s); else this.grid.set(k, [s]);
    }
  }

  box(x: number, z: number, w: number, d: number, y0: number, y1: number, yaw = 0): void { this.shed(x, z, w, d, y0, y1, yaw); }
  /** The same, but it returns a way to take it down again. */
  shed(x: number, z: number, w: number, d: number, y0: number, y1: number, yaw = 0): () => void {
    const q = { x, z, hw: w / 2, hd: d / 2, y0, y1, c: Math.cos(yaw), s: Math.sin(yaw), round: false };
    this.add(q);
    return () => { q.y0 = q.y1 = -1e3; };
  }

  /** Something inside this space has been carried off: nothing small there is in the way any more. */
  lift(b: THREE.Box3): void {
    for (const l of new Set([[b.min.x, b.min.z], [b.max.x, b.min.z], [b.min.x, b.max.z], [b.max.x, b.max.z]].map(([x, z]) => this.near(x, z)))) for (const q of l) {
      const r = Math.max(0.01, Math.min(q.hw, q.hd));
      if (q.x - r > b.min.x - 0.06 && q.x + r < b.max.x + 0.06 && q.z - r > b.min.z - 0.06 && q.z + r < b.max.z + 0.06 && q.y1 < b.max.y + 0.1 && q.y1 - q.y0 > 0.02) q.y0 = q.y1 = -1e3;
    }
  }

  cyl(x: number, z: number, r: number, y0: number, y1: number, rz = r): void {
    this.add({ x, z, hw: r, hd: rz, y0, y1, c: 1, s: 0, round: true });
  }

  private fields: { x: number; z: number; r: number; h: (x: number, z: number) => number }[] = [];
  /** Rolling ground: a height for every point within r. Ground that rises faster than a step is a cliff. */
  field(x: number, z: number, r: number, h: (x: number, z: number) => number): void { this.fields.push({ x, z, r, h }); }

  /** Height of the rolling ground here, or null outside it. */
  hill(x: number, z: number): number | null {
    for (const f of this.fields) if (Math.abs(x - f.x) < f.r && Math.abs(z - f.z) < f.r && Math.hypot(x - f.x, z - f.z) < f.r) return f.h(x, z);
    return z < this.landZ && this.land ? this.land(x, z) : null;
  }

  private near(x: number, z: number): Solid[] {
    return this.grid.get(this.key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? [];
  }

  /** Every solid thing within r of a point, for anything that has to bounce off it. */
  around(x: number, z: number, r: number, out: Solid[]): void {
    const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const l = this.grid.get(this.key(i, j));
      if (l) for (const q of l) if (q.y1 > -900 && Solids.inside(q, x, z, r) && (i1 + j1 === i0 + j0 || !out.includes(q))) out.push(q);
    }
  }
  /** Open ground here, whatever has been built on it. Null is water. */
  base(x: number, z: number): number | null {
    if (z > SHORE_Z) { const h = this.hill(x, z); return h !== null && h > -0.75 ? h : null; }
    return z < this.landZ && this.land ? this.land(x, z) : EARTH;
  }

  private static inside(q: Solid, x: number, z: number, pad: number): boolean {
    const dx = x - q.x, dz = z - q.z;
    if (q.round) return (dx / (q.hw + pad)) ** 2 + (dz / (q.hd + pad)) ** 2 < 1;
    const ax = Math.abs(dx * q.c - dz * q.s), az = Math.abs(dx * q.s + dz * q.c);
    return ax < q.hw + pad && az < q.hd + pad;
  }

  /** Height of the surface under a point, looking no higher than `reach` above the feet. Null means open water. */
  floorAt(x: number, z: number, feet: number, reach = STEP): number | null {
    const country = z < this.landZ && this.land ? this.land(x, z) : null;
    let best: number | null = z > SHORE_Z ? null : country ?? EARTH;
    const top = Math.max(feet, country ?? feet) + reach + 1e-4;
    const wet = z > SHORE_Z; // the city's flat base runs on under the river: nobody stands on that
    for (const q of this.near(x, z)) if (q.y1 <= top && !(wet && q.y1 < 0.02 && q.y0 === q.y1) && (best === null || q.y1 > best) && Solids.inside(q, x, z, 0)) best = q.y1;
    if (z > SHORE_Z) { const h = this.hill(x, z); if (h !== null && h > -0.75 && h <= top && (best === null || h > best)) best = h; } // up to the knees still counts as standing
    return best;
  }

  /** Is anything in the way of a body of radius r standing with its feet at `feet`? */
  blocked(x: number, z: number, feet: number, r: number, height = 1.7, reach = STEP): boolean {
    const lo = feet + reach + 1e-3, hi = feet + height;
    if (z < this.landZ && this.land && this.land(x, z) > lo) return true;
    if (z > SHORE_Z) { const h = this.hill(x, z); if (h !== null && h > lo) return true; }
    const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const l = this.grid.get(this.key(i, j));
      if (l) for (const q of l) if (q.y1 > lo && q.y0 < hi && q.y1 - q.y0 > 0.02 && Solids.inside(q, x, z, r)) return true;
    }
    return false;
  }

  /** A walk from a to b round whatever is in the way. Corners only; empty if there is no way through. */
  walk(ax: number, az: number, bx: number, bz: number, feet = 0.32, r = 0.42): { x: number; z: number }[] {
    const S = 0.6, pad = 9, x0 = Math.min(ax, bx) - pad, z0 = Math.min(az, bz) - pad;
    const w = Math.ceil((Math.abs(ax - bx) + pad * 2) / S), h = Math.ceil((Math.abs(az - bz) + pad * 2) / S);
    const state = new Int8Array(w * h), from = new Int32Array(w * h).fill(-1); // 0 unknown, 1 free, 2 blocked
    const px = (k: number): number => x0 + (k % w) * S, pz = (k: number): number => z0 + Math.floor(k / w) * S;
    const free = (k: number): boolean => (state[k] ||= this.blocked(px(k), pz(k), feet, r) ? 2 : 1) === 1;
    const cell = (x: number, z: number): number => { // the nearest free spot
      const ci = Math.round((x - x0) / S), cj = Math.round((z - z0) / S);
      for (let q = 0; q < 12; q++) for (let j = -q; j <= q; j++) for (let i = -q; i <= q; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== q || ci + i < 0 || ci + i >= w || cj + j < 0 || cj + j >= h) continue;
        const k = (cj + j) * w + ci + i;
        if (free(k)) return k;
      }
      return -1;
    };
    const a = cell(ax, az), b = cell(bx, bz);
    if (a < 0 || b < 0) return [];
    const queue = [a];
    from[a] = a;
    for (let n = 0; n < queue.length && from[b] < 0; n++) {
      const k = queue[n], i = k % w, j = Math.floor(k / w);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const ni = i + di, nj = j + dj, m = nj * w + ni;
        if (ni < 0 || ni >= w || nj < 0 || nj >= h || from[m] >= 0 || !free(m) || (di && dj && (!free(j * w + ni) || !free(nj * w + i)))) continue;
        from[m] = k;
        queue.push(m);
      }
    }
    if (from[b] < 0) return [];
    const path = [b];
    while (path[path.length - 1] !== a) path.push(from[path[path.length - 1]]);
    path.reverse();
    const open = (p: number, q: number): boolean => {
      const dx = px(q) - px(p), dz = pz(q) - pz(p), n = Math.ceil(Math.hypot(dx, dz) / 0.3);
      for (let t = 1; t < n; t++) if (this.blocked(px(p) + (dx * t) / n, pz(p) + (dz * t) / n, feet, r - 0.08)) return false;
      return true;
    };
    const out = [{ x: px(a), z: pz(a) }];
    for (let i = 0; i < path.length - 1;) { // pull the string tight
      let step = 1;
      for (let reach = Math.min(400, path.length - 1 - i); reach > 1; reach = Math.floor(reach * 0.6)) if (open(path[i], path[i + reach])) { step = reach; break; }
      i += step;
      out.push({ x: px(path[i]), z: pz(path[i]) });
    }
    return out;
  }

  /** Reads the solid shape of everything under `root` that is not in `skip`. */
  collect(root: THREE.Object3D, skip: Set<THREE.Object3D>): void {
    const visit = (o: THREE.Object3D): void => {
      if (skip.has(o) || !o.visible) return;
      if (o instanceof THREE.LOD) { _v.setFromMatrixPosition(o.matrixWorld); this.cyl(_v.x, _v.z, 0.3, _v.y, _v.y + 1.75); return; } // a person
      if (o instanceof THREE.InstancedMesh) {
        const n = Math.min(o.count, 400);
        for (let i = 0; i < n; i++) { o.getMatrixAt(i, _m); this.mesh(o, _m.premultiply(o.matrixWorld).clone()); }
      } else if (o instanceof THREE.Mesh) this.mesh(o, o.matrixWorld);
      for (const c of o.children) visit(c);
    };
    root.updateMatrixWorld(true);
    visit(root);
  }

  private mesh(o: THREE.Mesh, m: THREE.Matrix4): void {
    const mat = (Array.isArray(o.material) ? o.material[0] : o.material) as THREE.Material;
    if (!mat || mat.alphaTest > 0 || (mat.transparent && (mat.opacity < 0.2 || !mat.depthWrite || mat.blending !== THREE.NormalBlending))) return;
    const g = o.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const local = g.boundingBox!;
    if (local.isEmpty()) return;
    const e = m.elements;
    const kind = g.type;
    _box.copy(local).applyMatrix4(m);
    if (_box.min.y > 7 || _box.max.y < -0.5 || o.userData.solid === false) return;
    const size = _box.getSize(_v);
    const x = (_box.min.x + _box.max.x) / 2, z = (_box.min.z + _box.max.z) / 2;
    if (Math.min(size.x, size.z) < 0.004) return; // an upright card
    // Is the shape still standing upright (only turned about the vertical)?
    const upright = Math.abs(e[1]) < 1e-3 && Math.abs(e[9]) < 1e-3 && Math.abs(e[4]) < 1e-3 && Math.abs(e[6]) < 1e-3;
    if (upright && kind !== 'PlaneGeometry' && (kind === 'BoxGeometry' || kind === 'CylinderGeometry')) {
      const sx = Math.hypot(e[0], e[2]), sz = Math.hypot(e[8], e[10]);
      const w = (local.max.x - local.min.x) * sx, d = (local.max.z - local.min.z) * sz;
      _r.set((local.min.x + local.max.x) / 2, 0, (local.min.z + local.max.z) / 2).applyMatrix4(m);
      if (kind === 'CylinderGeometry') return this.cyl(_r.x, _r.z, w / 2, _box.min.y, _box.max.y, d / 2);
      return this.add({ x: _r.x, z: _r.z, hw: w / 2, hd: d / 2, y0: _box.min.y, y1: _box.max.y, c: e[0] / (sx || 1), s: -e[2] / (sx || 1), round: false });
    }
    if (kind === 'PlaneGeometry' || kind === 'CircleGeometry') {
      if (size.y > 0.02) return;
      return kind === 'CircleGeometry' ? this.cyl(x, z, size.x / 2, _box.max.y, _box.max.y, size.z / 2) : this.box(x, z, size.x, size.z, _box.max.y, _box.max.y);
    }
    if (kind === 'SphereGeometry' || kind === 'ConeGeometry' || kind === 'IcosahedronGeometry' || kind === 'DodecahedronGeometry') {
      if (size.y < 0.25) return;
      return this.cyl(x, z, size.x * 0.42, _box.min.y, _box.min.y + size.y * 0.85, size.z * 0.42);
    }
    if (kind === 'TorusGeometry') return;
    if (kind === 'ExtrudeGeometry') { // the arena stands: oval tiers
      if (size.x > 30) return this.cyl(x, z, size.x / 2, _box.min.y, _box.max.y, size.z / 2);
      return this.box(x, z, size.x, size.z, _box.min.y, _box.max.y);
    }
    // Leaning, welded or unusual shapes: fine as a box while they are small
    const quarter = [0, 1, 2, 4, 5, 6, 8, 9, 10].filter((i) => Math.abs(e[i]) > 1e-3).length === 3;
    if (Math.max(size.x, size.z) < 2.6 || (quarter && kind !== 'BufferGeometry')) return this.box(x, z, size.x, size.z, _box.min.y, _box.max.y);
    if (_box.min.y < 2) this.missed.push(`${kind} ${size.x.toFixed(1)}x${size.y.toFixed(1)}x${size.z.toFixed(1)} @${x.toFixed(0)},${_box.min.y.toFixed(1)},${z.toFixed(0)}`);
  }
}
