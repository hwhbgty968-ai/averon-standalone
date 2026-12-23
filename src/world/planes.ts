import * as THREE from 'three';
import { GATES, GATE_R, STRIPS, fly, parked, planeSpec, stripAt, type FlightEvent, type FlightState, type PlaneId, type StripId } from '../systems/outlands';
import { Kit } from './boats';

type Ring = [z: number, y: number, rx: number, ry: number];

/** A smooth tube through a list of ovals, tail to nose. `band` picks a colour by height up the side. */
function loft(k: Kit, rings: Ring[], col: string, part?: 'glass', from = 0, to = 1, band?: { hex: string; lo: number; hi: number }): void {
  const N = 22, a0 = Math.PI * 2 * from, a1 = Math.PI * 2 * to;
  const v: number[] = [], c: number[] = [], main = new THREE.Color(col), alt = new THREE.Color(band?.hex ?? col), idx: number[] = [];
  for (const [z, y, rx, ry] of rings) for (let i = 0; i <= N; i++) {
    const a = a0 + ((a1 - a0) * i) / N, s = Math.cos(a), t = Math.sin(a);
    v.push(s * rx, y + t * ry, z);
    const q = band && t > band.lo && t < band.hi ? alt : main;
    c.push(q.r, q.g, q.b);
  }
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < N; i++) { const p = r * (N + 1) + i; idx.push(p, p + 1, p + N + 1, p + 1, p + N + 2, p + N + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  if (!part) g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  k.add(g, col, part);
}

/** One wing or tail surface with a real aerofoil section. `up` turns it into a fin. */
function wing(k: Kit, o: { x: number; y: number; z: number; span: number; root: number; tip: number; sweep: number; rise: number; thick: number; hex: string; tipHex?: string; up?: boolean; side: 1 | -1 }): void {
  const PR: [number, number][] = [[0.5, 0], [0.47, 0.42], [0.36, 0.85], [0.18, 1], [-0.1, 0.72], [-0.5, 0.04], [-0.1, -0.3], [0.2, -0.42], [0.42, -0.36]];
  const steps = [0, 0.86, 1], v: number[] = [], idx: number[] = [], c: number[] = [], A = new THREE.Color(o.hex), T = new THREE.Color(o.tipHex ?? o.hex);
  steps.forEach((s, si) => {
    const ch = o.root + (o.tip - o.root) * s, th = o.thick * (1 - s * 0.55) * (si === 2 ? 0.35 : 1);
    for (const [pz, py] of PR) {
      const a = o.span * s, z = o.z + pz * ch - o.sweep * s;
      if (o.up) v.push(o.x + py * th * 0.5, o.y + a, z); else v.push(o.x + o.side * a, o.y + o.rise * s + py * th, z);
      const q = si ? T : A;
      c.push(q.r, q.g, q.b);
    }
  });
  const n = PR.length;
  for (let r = 0; r < steps.length - 1; r++) for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(r * n + i, r * n + j, (r + 1) * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i); }
  for (let i = 1; i < n - 1; i++) idx.push((steps.length - 1) * n, (steps.length - 1) * n + i, (steps.length - 1) * n + i + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setIndex(idx);
  k.add(g.toNonIndexed(), o.hex);
}
const pair = (k: Kit, o: Omit<Parameters<typeof wing>[1], 'side'>): void => { for (const side of [1, -1] as const) wing(k, { ...o, x: o.x * side, side }); };

function wheel(k: Kit, x: number, y: number, z: number, r: number, topY: number, topX = x): void {
  k.cyl(r, r, r * 0.55, x, y + r, z, '#16181c', { rz: Math.PI / 2, seg: 16 });
  k.cyl(r * 0.5, r * 0.5, r * 0.6, x, y + r, z, '#c9ced6', { rz: Math.PI / 2, seg: 12 });
  k.rod([x, y + r, z], [topX, topY, z], 0.055, '#d8dde3');
}

function prop(R: number, blades: number, hex = '#1b1d22'): THREE.Group {
  const k = new Kit();
  for (let i = 0; i < blades; i++) { const a = (i / blades) * Math.PI * 2; k.box(0.16, R, 0.03, Math.sin(a) * -R * 0.5, Math.cos(a) * R * 0.5, 0, hex, { rz: a }); }
  k.cyl(0.02, 0.19, 0.42, 0, 0, 0.16, '#d8dde3', { rx: Math.PI / 2, seg: 14 });
  const g = k.build(false);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(R, 32), new THREE.MeshBasicMaterial({ color: '#8d939c', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  disc.name = 'disc';
  g.add(disc);
  return g;
}

export interface PlaneModel { g: THREE.Group; props: THREE.Group[]; lamps: THREE.Mesh }

/** Origin is the middle of the aeroplane, `stand` metres above its wheels. Nose towards +z. */
export function buildPlane(id: PlaneId | 'airliner', body = '', trim = ''): PlaneModel {
  const k = new Kit(), g = new THREE.Group(), props: THREE.Group[] = [];
  const lights: [number, number, number, string][] = [];
  if (id === 'finch') {
    const c = body || '#f3f4f1', t = trim || '#c0342b', y = 0.12;
    loft(k, [[-4.2, y + 0.42, 0.05, 0.1], [-3.4, y + 0.36, 0.16, 0.22], [-2, y + 0.24, 0.34, 0.42], [-0.9, y + 0.12, 0.54, 0.62], [0.2, y + 0.08, 0.6, 0.7], [1.2, y - 0.02, 0.6, 0.62], [1.9, y - 0.08, 0.56, 0.52], [2.9, y - 0.1, 0.48, 0.44], [3.35, y - 0.1, 0.3, 0.3], [3.45, y - 0.1, 0.02, 0.02]], c, undefined, 0, 1, { hex: t, lo: -0.2, hi: 0.14 });
    loft(k, [[-1.5, y + 0.24, 0.43, 0.53], [-0.9, y + 0.2, 0.56, 0.68], [0.2, y + 0.16, 0.62, 0.76], [1.0, y + 0.1, 0.62, 0.74], [1.75, y - 0.04, 0.55, 0.52]], '#101820', 'glass', 0.04, 0.46);
    for (const z of [-0.95, 0.15, 0.98]) for (const s of [1, -1]) k.rod([s * 0.6, y + 0.18, z], [s * 0.36, y + 0.88, z - 0.08], 0.035, c);
    k.box(1.1, 0.1, 1.5, 0, y + 0.88, 0.2, c);
    pair(k, { x: 0.1, y: y + 0.95, z: 0.3, span: 5.4, root: 1.55, tip: 1.15, sweep: 0.1, rise: 0.16, thick: 0.13, hex: c, tipHex: t });
    pair(k, { x: 0.05, y: y + 0.42, z: -3.75, span: 1.75, root: 0.95, tip: 0.62, sweep: 0.2, rise: 0, thick: 0.05, hex: c, tipHex: t });
    wing(k, { x: 0, y: y + 0.45, z: -3.7, span: 1.35, root: 1.2, tip: 0.6, sweep: 0.55, rise: 0, thick: 0.1, hex: t, up: true, side: 1 });
    for (const s of [1, -1]) { k.rod([s * 0.5, y - 0.35, 0.35], [s * 2.7, y + 1.0, 0.32], 0.045, c); wheel(k, s * 1.12, -1.25, -0.25, 0.24, y - 0.4, s * 0.45); k.box(0.24, 0.22, 0.8, s * 1.12, -0.86, -0.22, c); }
    wheel(k, 0, -1.25, 2.35, 0.2, y - 0.4);
    k.cyl(0.05, 0.05, 0.3, 0.2, y - 0.5, 2.5, '#3a3d44', { rx: 0.5 });
    const p = prop(0.98, 2); p.position.set(0, y - 0.1, 3.42); props.push(p);
    lights.push([5.5, y + 1.12, 0.3, '#ff3a30'], [-5.5, y + 1.12, 0.3, '#3cff7a'], [0, y + 1.9, -4.35, '#ff3a30']);
  } else if (id === 'heron') {
    const c = body || '#f4f5f3', t = trim || '#1f5d8a';
    loft(k, [[-6.1, 0.62, 0.05, 0.08], [-5, 0.52, 0.3, 0.36], [-3.4, 0.28, 0.68, 0.72], [-2, 0.12, 0.86, 0.9], [2.6, 0.1, 0.88, 0.92], [4, 0.02, 0.8, 0.8], [5.2, -0.14, 0.56, 0.52], [6, -0.26, 0.26, 0.24], [6.2, -0.28, 0.02, 0.02]], c, undefined, 0, 1, { hex: t, lo: -0.42, hi: -0.08 });
    loft(k, [[3.35, 0.16, 0.86, 0.9], [4.1, 0.1, 0.8, 0.8], [4.75, 0.02, 0.66, 0.62]], '#101820', 'glass', 0.05, 0.45);
    k.rod([0, 1.02, 3.4], [0, 0.6, 4.8], 0.03, c);
    for (const s of [1, -1]) for (let i = 0; i < 5; i++) k.cyl(0.2, 0.2, 0.05, s * 0.85, 0.34, -1.9 + i * 1.0, '#101820', { rz: Math.PI / 2, part: 'glass' });
    pair(k, { x: 0.5, y: -0.42, z: 0.4, span: 7.2, root: 2.2, tip: 1.05, sweep: 0.35, rise: 0.7, thick: 0.2, hex: c, tipHex: t });
    pair(k, { x: 0.02, y: 2.55, z: -5.65, span: 2.6, root: 1.15, tip: 0.7, sweep: 0.35, rise: 0, thick: 0.07, hex: c });
    wing(k, { x: 0, y: 0.6, z: -5.1, span: 2.0, root: 2.1, tip: 1.2, sweep: 0.75, rise: 0, thick: 0.16, hex: t, up: true, side: 1 });
    for (const s of [1, -1]) {
      const n = new Kit(); // engine, built at the origin and moved out along the wing
      loft(n, [[-1.9, 0, 0.12, 0.12], [-0.9, 0, 0.36, 0.38], [0.9, 0, 0.4, 0.42], [1.5, 0, 0.3, 0.32], [1.55, 0, 0.02, 0.02]], c, undefined, 0, 1, { hex: t, lo: -1, hi: -0.5 });
      n.cyl(0.09, 0.11, 0.5, 0.4, -0.05, 0.7, '#4a4f57', { rz: 1.2 });
      const e = n.build(); e.position.set(s * 2.35, -0.1, 0.9); g.add(e);
      const p = prop(1.12, 4); p.position.set(s * 2.35, -0.1, 2.46); props.push(p);
      wheel(k, s * 2.35, -1.6, 0.1, 0.34, -0.3);
      lights.push([s * 7.7, 0.3, 0.1, s > 0 ? '#ff3a30' : '#3cff7a']);
    }
    wheel(k, 0, -1.6, 4.3, 0.26, -0.5);
    lights.push([0, 2.75, -6.2, '#ffffff']);
  } else {
    const big = id === 'airliner', c = body || (big ? '#f6f7f8' : '#eef0f2'), t = trim || (big ? '#c0342b' : '#22262e');
    loft(k, [[-7.8, 0.78, 0.04, 0.06], [-6.6, 0.62, 0.36, 0.42], [-5, 0.36, 0.74, 0.8], [-3, 0.14, 0.94, 0.98], [3.4, 0.1, 0.96, 1.0], [5, 0.04, 0.86, 0.88], [6.4, -0.12, 0.6, 0.58], [7.4, -0.28, 0.28, 0.26], [7.75, -0.34, 0.02, 0.02]], c, undefined, 0, 1, { hex: t, lo: big ? -1 : -0.3, hi: big ? -0.55 : -0.18 });
    loft(k, [[4.5, 0.18, 0.93, 0.94], [5.3, 0.08, 0.85, 0.85], [6.1, -0.03, 0.68, 0.66]], '#101820', 'glass', 0.09, 0.41);
    const n = big ? 17 : 7;
    for (const s of [1, -1]) for (let i = 0; i < n; i++) k.box(0.05, big ? 0.17 : 0.3, big ? 0.12 : 0.42, s * 0.93, 0.36, 3.6 - (i * (big ? 6.6 : 5.6)) / (n - 1), '#101820', { part: 'glass' });
    pair(k, { x: 0.5, y: -0.5, z: 0.2, span: 6.8, root: 3.2, tip: 0.95, sweep: 2.6, rise: 0.62, thick: 0.2, hex: c });
    for (const s of [1, -1]) k.box(0.06, 0.95, 0.75, s * 7.32, 0.52, -2.75, t, { rz: -s * 0.14, rx: -0.3 }); // winglets
    if (big) pair(k, { x: 0.1, y: 0.7, z: -6.8, span: 2.7, root: 1.5, tip: 0.65, sweep: 1.1, rise: 0.25, thick: 0.08, hex: c });
    else pair(k, { x: 0.02, y: 3.05, z: -7.4, span: 2.5, root: 1.3, tip: 0.65, sweep: 0.8, rise: 0, thick: 0.08, hex: c });
    wing(k, { x: 0, y: 0.75, z: -6.2, span: 2.35, root: 2.6, tip: 1.3, sweep: 1.5, rise: 0, thick: 0.18, hex: t, up: true, side: 1 });
    for (const s of [1, -1]) {
      const e = new Kit();
      loft(e, [[-1.15, 0, 0.3, 0.3], [-0.6, 0, 0.42, 0.42], [0.5, 0, 0.52, 0.52], [1.0, 0, 0.47, 0.47], [0.92, 0, 0.4, 0.4], [0.5, 0, 0.36, 0.36]], c);
      e.cyl(0.4, 0.4, 0.05, 0, 0, 0.62, '#23262c', { rx: Math.PI / 2, seg: 20 });
      e.cyl(0.02, 0.12, 0.3, 0, 0, 0.75, '#d8dde3', { rx: Math.PI / 2 });
      e.cyl(0.26, 0.29, 0.1, 0, 0, -1.12, '#2a2d33', { rx: Math.PI / 2, seg: 18 });
      const m = e.build(); m.position.set(s * (big ? 2.9 : 1.5), big ? -0.78 : 0.62, big ? 0.9 : -3.9); g.add(m);
      if (big) k.box(0.1, 0.35, 1.2, s * 2.9, -0.36, 0.5, c); else k.box(0.7, 0.12, 1.1, s * 1.05, 0.6, -3.9, c);
      wheel(k, s * 1.25, -1.75, -0.5, 0.34, -0.5);
      lights.push([s * 7.35, 0.2, -2.4, s > 0 ? '#ff3a30' : '#3cff7a']);
    }
    wheel(k, 0, -1.75, 5.4, 0.25, -0.5);
    lights.push([0, 3.2, -8, '#ffffff']);
  }
  g.add(k.build());
  for (const p of props) g.add(p);
  const lk = new Kit();
  for (const [x, y, z, hex] of lights) lk.ball(0.08, x, y, z, hex, 'lamp');
  const lg = lk.build(false), lamps = lg.children[0] as THREE.Mesh;
  g.add(lg);
  g.rotation.order = 'YXZ';
  return { g, props, lamps };
}

export interface FlightHost {
  scene: THREE.Scene;
  key: (code: string) => boolean;
  /** Height of the ground, or null over water, looking down from `y`. */
  floor: (x: number, z: number, y: number) => number | null;
  solid: (x: number, y: number, z: number, r: number) => boolean;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}
interface Mine extends PlaneModel { id: PlaneId; f: FlightState; own: boolean }

/** Your aeroplane: parked, or with you in it. */
export class Flight {
  mine: Mine | null = null;
  flying = false;
  onEvent: ((e: NonNullable<FlightEvent>) => void) | null = null;
  onGate: ((n: number) => void) | null = null;
  /** Which test gate is next, or -1 when you are not on the test. */
  gate = -1;
  /** Seconds since you were last turned back at the edge of the map. */
  private turned = 0;
  private hoops: THREE.Mesh[] = [];
  private spin = 0;
  private time = 0;

  constructor(private host: FlightHost) {
    for (const g of GATES) {
      const m = new THREE.Mesh(new THREE.TorusGeometry(GATE_R * 0.72, 1.1, 8, 40), new THREE.MeshBasicMaterial({ color: '#ffb020', transparent: true, opacity: 0.9, fog: false }));
      m.position.set(g.x, g.y, g.z);
      m.visible = false;
      host.scene.add(m);
      this.hoops.push(m);
    }
  }

  get spec() { return planeSpec(this.mine?.id ?? 'finch'); }
  get up(): boolean { return this.flying && !!this.mine && !this.mine.f.ground; }

  bring(id: PlaneId | null, at: StripId | { x: number; z: number; yaw: number } = 'averon', own = true): void {
    if (this.flying) return;
    if (this.mine) { this.host.scene.remove(this.mine.g); this.mine = null; }
    if (!id) return;
    const p = typeof at === 'string' ? STRIPS.find((s) => s.id === at)!.park : at, y = (this.host.floor(p.x, p.z, 2) ?? 0) + planeSpec(id).stand;
    const m = buildPlane(id, own ? '' : '#e9d9a8', own ? '' : '#3b5a3a');
    this.mine = { ...m, id, f: parked(p.x, p.z, p.yaw, y), own };
    this.host.scene.add(m.g);
    this.pose(0);
  }

  near(x: number, z: number, y: number): boolean {
    const f = this.mine?.f;
    return !!f && Math.hypot(f.x - x, f.z - z) < this.spec.length * 0.55 + 1.2 && Math.abs(f.y - y) < 4;
  }

  board(): boolean { if (!this.mine) return false; this.flying = true; return true; }
  /** Climb out beside the door, once it has stopped. */
  leave(): { x: number; z: number } | null {
    const f = this.mine?.f;
    if (!f || !f.ground || f.v > 2) return null;
    this.flying = false;
    f.thr = f.v = 0;
    const s = this.spec.span * 0.16 + 1.1;
    return { x: f.x + Math.cos(f.yaw) * s + Math.sin(f.yaw) * 2.4, z: f.z - Math.sin(f.yaw) * s + Math.cos(f.yaw) * 2.4 };
  }
  abandon(): void {
    if (this.up) { this.host.scene.remove(this.mine!.g); this.mine = null; } // nobody left to fly it
    this.flying = false;
    this.gate = -1;
  }

  update(dt: number, cam: THREE.Vector3, wind: number, locked: boolean): void {
    this.time += dt;
    const m = this.mine;
    if (m && this.flying) {
      const K = (...c: string[]): number => (!locked && c.some((q) => this.host.key(q)) ? 1 : 0), f = m.f;
      const keys = { up: K('Space', 'ArrowDown') - K('ShiftLeft', 'ShiftRight', 'ArrowUp'), bank: K('KeyA', 'ArrowLeft') - K('KeyD', 'ArrowRight'), power: K('KeyW') - K('KeyS') };
      const B = this.host.bounds;
      this.turned = Math.max(0, this.turned - dt);
      if ((f.x < B.minX || f.x > B.maxX || f.z < B.minZ || f.z > B.maxZ) && !f.ground) { // the edge of the chart: a firm hand turns you round
        const home = Math.atan2(-f.x * 0.6, -1500 - f.z), d = Math.atan2(Math.sin(home - f.yaw), Math.cos(home - f.yaw));
        keys.bank = Math.abs(d) > 0.15 ? Math.sign(d) : 0;
        f.x = Math.max(B.minX - 160, Math.min(B.maxX + 160, f.x)); f.z = Math.max(B.minZ - 160, Math.min(B.maxZ + 160, f.z));
      }
      const e = fly(f, keys, this.spec, dt, { floor: this.host.floor(f.x, f.z, f.y - this.spec.stand + 0.6), runway: !!stripAt(f.x, f.z, 8) || (f.ground && this.smooth(f.x, f.z)) }, wind);
      if (e) this.onEvent?.(e);
      if (!this.mine) return; // that was a crash: there is nothing left to fly
      if (this.flying && f.v > 1) {
        const sx = Math.sin(f.yaw), cz = Math.cos(f.yaw), L = this.spec.length * 0.42, W = this.spec.span * 0.42, y = f.y - this.spec.stand + 0.35;
        for (const [px, pz, r, dy] of [[sx * L, cz * L, 1.1, 0], [cz * W, -sx * W, 1.1, Math.sin(f.roll) * -W], [-cz * W, sx * W, 1.1, Math.sin(f.roll) * W]]) {
          if (!this.host.solid(f.x + px, y + Math.max(0, dy + 0.4), f.z + pz, r)) continue;
          if (f.v > 9 || !f.ground) { this.onEvent?.({ type: 'crash', why: 'You hit something solid.' }); if (!this.mine) return; }
          f.x -= sx * f.v * dt * 2; f.z -= cz * f.v * dt * 2; f.v = 0; f.thr = 0;
          break;
        }
      }
      if (this.gate >= 0 && this.gate < GATES.length) {
        const g = GATES[this.gate];
        if (Math.hypot(f.x - g.x, f.y - g.y, f.z - g.z) < GATE_R) { this.gate++; this.onGate?.(this.gate); }
      }
    }
    this.hoops.forEach((h, i) => {
      h.visible = this.gate >= 0 && i >= this.gate && i < this.gate + 3;
      if (!h.visible) return;
      const n = GATES[i - 1] ?? { x: 1000, z: -2440 };
      h.rotation.y = Math.atan2(GATES[i].x - n.x, GATES[i].z - n.z);
      (h.material as THREE.MeshBasicMaterial).opacity = i === this.gate ? 0.75 + Math.sin(this.time * 6) * 0.2 : 0.28;
    });
    if (m) { m.g.visible = Math.hypot(m.f.x - cam.x, m.f.z - cam.z) < 1100; this.pose(dt); }
  }

  /** Aprons and taxiways count as smooth. */
  private smooth(x: number, z: number): boolean { return STRIPS.some((s) => x > s.x0 - 40 && x < s.x1 + 40 && z > s.z - 40 && z < s.park.z + 40); }

  private pose(dt: number): void {
    const m = this.mine!, f = m.f;
    m.g.position.set(f.x, f.y, f.z);
    m.g.rotation.set(-f.pitch, f.yaw, -f.roll);
    if (f.stalled && this.flying) m.g.rotation.z += Math.sin(this.time * 31) * 0.02;
    const on = this.flying ? 0.35 + f.thr * 0.65 : 0;
    this.spin += dt * on * 46;
    for (const p of m.props) {
      p.rotation.z = this.spin;
      const d = p.getObjectByName('disc') as THREE.Mesh;
      (d.material as THREE.MeshBasicMaterial).opacity = on * 0.3;
    }
    m.lamps.visible = !this.flying || Math.sin(this.time * 6) > -0.4;
  }
}
