import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Human } from './humans';
import { fist } from './humans';
import { PIECES } from './batcher';
import type { InteriorDef } from './interiors';
import { STUCK, callIt, canLift, carryPace, inkOf, throwHurt, throwSpeed, twoHands } from '../systems/lifting';
import { playSfx } from '../systems/audio';

const lower = (o: THREE.Object3D): THREE.Object3D | undefined => o.userData.lower as THREE.Object3D | undefined;
/** Something that might come up if you pulled at it: one piece of a room or a street. */
interface Entry { box: THREE.Box3; mat: string; vol: number; round: boolean; ball: boolean; metal: boolean; ink: [number, number, number]; name?: string; gone: boolean; take: () => THREE.Object3D }
interface Item { g: THREE.Group; name: string; kg: number; size: THREE.Vector3; shop?: string }
interface Free extends Item { v: THREE.Vector3; spin: THREE.Vector3; rest: boolean; air: number; hit: boolean; mine: boolean; bounces: number }

// ---------- Small things lying about ----------
type Part = [g: THREE.BufferGeometry, hex: string];
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cyl = (a: number, b: number, h: number, x = 0, y = 0, z = 0, seg = 12): THREE.BufferGeometry => new THREE.CylinderGeometry(a, b, h, seg).translate(x, y, z);
const ball = (r: number, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry => new THREE.SphereGeometry(r, 12, 9).scale(sx, sy, sz).translate(x, y, z);
interface Kind { name: string; kg: number; make: () => Part[]; metal?: boolean }
export const THINGS: Record<string, Kind> = {
  spoon: { name: 'spoon', kg: 0.04, metal: true, make: () => [[box(0.012, 0.005, 0.13, 0, 0.005, -0.02), '#c9cdd2'], [ball(0.022, 0, 0.007, 0.065, 1, 0.35, 1.45), '#c9cdd2']] },
  fork: { name: 'fork', kg: 0.04, metal: true, make: () => [[box(0.011, 0.005, 0.13, 0, 0.005, -0.02), '#c9cdd2'], [box(0.026, 0.004, 0.02, 0, 0.006, 0.052), '#c9cdd2'], ...[-0.01, 0, 0.01].map((x): Part => [box(0.004, 0.004, 0.04, x, 0.007, 0.078), '#c9cdd2'])] },
  mug: { name: 'mug', kg: 0.35, make: () => [[cyl(0.042, 0.038, 0.09, 0, 0.045), '#e9e4d8'], [cyl(0.036, 0.036, 0.004, 0, 0.088), '#3b2416'], [new THREE.TorusGeometry(0.024, 0.006, 5, 12).translate(0.052, 0.046, 0), '#e9e4d8']] },
  plate: { name: 'plate', kg: 0.4, make: () => [[cyl(0.125, 0.08, 0.016, 0, 0.01, 0, 20), '#eeeae0']] },
  tray: { name: 'metal tray', kg: 0.5, metal: true, make: () => [[box(0.42, 0.012, 0.3, 0, 0.008), '#aab0b5'], [box(0.42, 0.025, 0.01, 0, 0.02, 0.15), '#aab0b5'], [box(0.42, 0.025, 0.01, 0, 0.02, -0.15), '#aab0b5'], [box(0.1, 0.016, 0.1, 0.12, 0.022, 0.04), '#b98a4a'], [box(0.13, 0.014, 0.12, -0.1, 0.02, -0.04), '#a5b06a']] },
  can: { name: 'drinks can', kg: 0.03, metal: true, make: () => [[cyl(0.033, 0.033, 0.115, 0, 0.058), '#c2342c'], [cyl(0.028, 0.033, 0.008, 0, 0.119), '#c9cdd2']] },
  bottle: { name: 'glass bottle', kg: 0.5, make: () => [[cyl(0.036, 0.036, 0.17, 0, 0.085), '#2f5a35'], [cyl(0.014, 0.034, 0.05, 0, 0.195), '#2f5a35'], [cyl(0.014, 0.014, 0.06, 0, 0.25), '#2f5a35'], [cyl(0.037, 0.037, 0.07, 0, 0.09), '#e8dcc0']] },
  stone: { name: 'stone', kg: 1.1, make: () => [[new THREE.IcosahedronGeometry(0.07, 0).scale(1.2, 0.75, 1).translate(0, 0.045, 0), '#8b8880']] },
  brick: { name: 'brick', kg: 2.9, make: () => [[box(0.215, 0.065, 0.1, 0, 0.033), '#9a4a34']] },
  paper: { name: 'newspaper', kg: 0.2, make: () => [[box(0.24, 0.014, 0.32, 0, 0.008), '#e4e0d4'], [box(0.2, 0.002, 0.05, 0, 0.016, 0.1), '#2b2b2b'], [box(0.09, 0.002, 0.1, 0.05, 0.016, -0.03), '#8d8d8a']] },
  book: { name: 'paperback', kg: 0.3, make: () => [[box(0.13, 0.026, 0.2, 0, 0.014), '#ece6d6'], [box(0.134, 0.004, 0.204, 0, 0.028), '#7a2436'], [box(0.134, 0.004, 0.204, 0, 0.002), '#7a2436']] },
  cone: { name: 'traffic cone', kg: 3.2, make: () => [[box(0.36, 0.035, 0.36, 0, 0.018), '#1c1c1e'], [cyl(0.1, 0.14, 0.2, 0, 0.13), '#f0520f'], [cyl(0.072, 0.1, 0.13, 0, 0.29), '#f3f3ee'], [cyl(0.03, 0.072, 0.2, 0, 0.45), '#f0520f']] },
  football: { name: 'football', kg: 0.43, make: () => [[ball(0.11, 0, 0.11), '#f1f0ea'], ...[0, 1, 2, 3, 4].map((i): Part => [new THREE.CircleGeometry(0.035, 5).translate(0, 0, 0.1095).rotateX(-0.3).rotateY(i * 1.257).translate(0, 0.11, 0), '#17181a'])] },
  stick: { name: 'stick', kg: 0.6, make: () => [[cyl(0.014, 0.019, 0.8, 0, 0, 0, 6).rotateZ(Math.PI / 2 - 0.05).translate(0, 0.022, 0), '#5a4129'], [cyl(0.006, 0.009, 0.16, 0, 0, 0, 5).rotateZ(0.7).translate(0.16, 0.07, 0), '#5a4129']] },
  shoe: { name: 'single shoe', kg: 0.4, make: () => [[box(0.09, 0.025, 0.27, 0, 0.013), '#e8e5de'], [box(0.08, 0.06, 0.15, 0, 0.05, -0.05), '#2d4f86'], [ball(0.045, 0, 0.035, 0.07, 1, 0.8, 1.5), '#2d4f86']] },
  brolly: { name: 'broken umbrella', kg: 0.5, make: () => [[cyl(0.007, 0.007, 0.8, 0, 0, 0, 6).rotateX(Math.PI / 2).translate(0, 0.05, 0), '#26282c'], [new THREE.ConeGeometry(0.09, 0.55, 8).rotateX(Math.PI / 2).translate(0, 0.06, 0.1), '#1d2b4a']] },
  spanner: { name: 'spanner', kg: 0.9, metal: true, make: () => [[box(0.028, 0.012, 0.24, 0, 0.008), '#aeb4b9'], [cyl(0.03, 0.03, 0.013, 0, 0.008, 0.13, 6), '#aeb4b9'], [cyl(0.024, 0.024, 0.013, 0, 0.008, -0.13, 6), '#aeb4b9']] },
  dumbbell: { name: 'dumbbell', kg: 14, metal: true, make: () => [[cyl(0.016, 0.016, 0.32, 0, 0, 0, 8).rotateZ(Math.PI / 2).translate(0, 0.075, 0), '#b9bec3'], ...[-0.13, 0.13].map((x): Part => [cyl(0.075, 0.075, 0.07, 0, 0, 0, 12).rotateZ(Math.PI / 2).translate(x, 0.075, 0), '#1b1c1f'])] },
  pillow: { name: 'pillow', kg: 0.6, make: () => [[ball(0.2, 0, 0.055, 0, 1.25, 0.28, 0.85), '#d9d6cc']] },
  soap: { name: 'bar of soap', kg: 0.1, make: () => [[ball(0.045, 0, 0.018, 0, 1, 0.42, 0.65), '#efe3b8']] },
  crate: { name: 'milk crate', kg: 1.6, make: () => [[box(0.33, 0.02, 0.33, 0, 0.01), '#2f5d9a'], ...([[0, 0.16], [0, -0.16]] as const).map(([x, z]): Part => [box(0.33, 0.26, 0.015, x, 0.14, z), '#2f5d9a']), ...([[0.16, 0], [-0.16, 0]] as const).map(([x, z]): Part => [box(0.015, 0.26, 0.33, x, 0.14, z), '#2f5d9a'])] },
};
const MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }), METAL = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.75 });
const built = new Map<string, THREE.BufferGeometry>();
function shape(k: string): THREE.BufferGeometry {
  let g = built.get(k);
  if (g) return g;
  const c = new THREE.Color();
  g = mergeGeometries(THINGS[k].make().map(([q, hex]) => { const n = q.index ? q.toNonIndexed() : q, a = new Float32Array(n.getAttribute('position').count * 3); c.set(hex); for (let i = 0; i < a.length; i += 3) a.set([c.r, c.g, c.b], i); n.setAttribute('color', new THREE.BufferAttribute(a, 3)); n.deleteAttribute('uv'); return n; }))!;
  g.computeBoundingBox();
  built.set(k, g);
  return g;
}
export function thing(k: string): THREE.Mesh { const m = new THREE.Mesh(shape(k), THINGS[k].metal ? METAL : MAT); m.castShadow = m.receiveShadow = true; return m; }
const rnd = (a: number, b: number, k: number): number => { const s = Math.sin(a * 127.1 + b * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };
const STREET = ['can', 'bottle', 'paper', 'stone', 'can', 'brick', 'cone', 'stick', 'shoe', 'football', 'brolly', 'paper', 'crate', 'mug', 'spoon', 'book'];
/** Things kept in the prison, in the room's own space. */
const INSIDE: [string, number, number, number, number][] = [
  ...[-3, -6.6, -10.2].flatMap((z): [string, number, number, number, number][] => [-8.6, -4].flatMap((x): [string, number, number, number, number][] => [['tray', x - 0.9, 0.866, z + 0.2, 0.2], ['spoon', x - 0.55, 0.866, z + 0.25, 0.4], ['mug', x + 0.3, 0.866, z - 0.2, 1], ['plate', x + 0.9, 0.866, z + 0.15, 0], ['fork', x + 1.1, 0.866, z + 0.2, 0.3]])),
  ['spanner', -20.4, 1.02, -7.7, 0.5], ['spanner', -18.2, 1.02, -8.2, 1.9], ['book', -20, 0.836, 9.3, 0.4], ['mug', -12.3, 0.836, 9.7, 0], ['mug', -4.2, 0.836, 9.4, 2], ['paper', -11.6, 0.836, 9.3, 0.8],
  ['dumbbell', 4.6, 0.05, 3, 0.3], ['dumbbell', 5.2, 0.05, 3.1, 0.1], ['dumbbell', 9.4, 0.05, 3, 1.1], ['football', 6.6, 0.05, -11.6, 0], ['stone', 2.6, 0.05, -18.6, 0], ['stone', 12.8, 0.05, -8, 1], ['soap', -5.2, 1.16, -15.8, 0.4], ['pillow', -4.8, 1.16, -16.2, 0.2],
];
const TABLE: Record<string, string[]> = { pub: ['mug', 'bottle'], restaurant: ['plate', 'fork', 'spoon'], fastfood: ['can', 'tray'], home: ['mug', 'spoon', 'book', 'plate'], hotel: ['book', 'mug'], police: ['mug', 'paper'], clinic: ['mug', 'paper'], store: ['can'] };

export interface LooseHost {
  scene: THREE.Scene;
  player: () => { x: number; y: number; z: number; yaw: number };
  strength: () => number; health: () => number;
  room: () => InteriorDef | null;
  floor: (x: number, z: number, from: number) => number | null;
  blocked: (x: number, y: number, z: number, r: number) => boolean;
  /** Nothing in the way any more. */
  clear: (b: THREE.Box3) => void;
  /** It has come down on somebody. True if there was anybody there. */
  strike: (x: number, y: number, z: number, dmg: number, yaw: number) => boolean;
  say: (title: string, text: string) => void;
  shake: (v: number) => void;
}

/** Everything that can be picked up, carried, put down, thrown and kicked. Which is everything, within reason. */
export class Loose {
  held: Item | null = null;
  private free: Free[] = [];
  private rooms = new Map<InteriorDef, Entry[]>();
  private cells = new Map<string, { k: string; m: THREE.Mesh; key: string }[]>();
  private taken = new Set<string>();
  private street = new Map<string, Entry[]>();
  private act: { kind: 'lift' | 'strain' | 'drop' | 'throw'; t: number; done: boolean } | null = null;
  private look = 0;
  private near: { name: string; kg: number; pull: () => Item } | null = null;
  private wait = 0;
  constructor(private host: LooseHost, copies: THREE.InstancedMesh[] = []) {
    for (const p of PIECES) for (const e of entriesOf(p.src)) this.file({ ...e, take: () => {
      const w = e.take() as THREE.Mesh, ix = p.weld.geometry.index!; // out of the weld, by folding its triangles to nothing
      for (let i = 0; i < p.n; i++) ix.setX(p.from + i, ix.getX(p.from));
      ix.needsUpdate = true;
      return w;
    } });
    PIECES.length = 0;
    for (const m of copies) { m.updateMatrixWorld(true); for (const e of entriesOf(m)) this.file(e); }
  }

  private file(e: Entry): void {
    const c = e.box.getCenter(new THREE.Vector3()), k = `${Math.floor(c.x / 6)},${Math.floor(c.z / 6)}`, l = this.street.get(k);
    if (l) l.push(e); else this.street.set(k, [e]);
  }
  get most(): number { return canLift(this.host.strength(), this.host.health()); }
  get pace(): number { return this.held ? carryPace(this.held.kg, this.most) : 1; }
  get busy(): boolean { return !!this.act; }

  /** What a room is made of, piece by piece. */
  private contents(d: InteriorDef): Entry[] {
    const had = this.rooms.get(d);
    if (had) return had;
    const list: Entry[] = [], people = new Set<THREE.Object3D>([...d.npcs.map((n) => n.person.group), ...d.cast.map((q) => q.group)]);
    d.group.updateMatrixWorld(true);
    const visit = (o: THREE.Object3D): void => {
      if (people.has(o) || o instanceof THREE.LOD || o instanceof THREE.Light) return;
      if (o instanceof THREE.Mesh) for (const e of entriesOf(o)) list.push(e);
      for (const c of o.children) visit(c);
    };
    visit(d.group);
    // Something on the tables
    const put = d.kind === 'jail' || d.id === 'greywater' ? INSIDE : [];
    for (const [k, x, y, z, ry] of put) this.lay(k, d.origin.x + x, y, d.origin.z + z, ry, d);
    const l = TABLE[d.kind];
    if (l) {
      const tops = list.filter((e) => { const s = e.box.getSize(new THREE.Vector3()); return e.box.max.y > 0.55 && e.box.max.y < 1.12 && Math.min(s.x, s.z) > 0.42 && Math.max(s.x, s.z) < 2.4 && s.y < 0.2; }).slice(0, 14);
      tops.forEach((e, i) => { const c = e.box.getCenter(new THREE.Vector3()), a = rnd(i, 3, 1) * 6; this.lay(l[i % l.length], c.x + Math.cos(a) * 0.17, e.box.max.y, c.z + Math.sin(a) * 0.17, a, d); });
    }
    this.rooms.set(d, list);
    return list;
  }
  private lay(k: string, x: number, y: number, z: number, ry: number, d: InteriorDef): void {
    const m = thing(k), q = THINGS[k], g = new THREE.Group();
    g.add(m); g.position.set(x, y, z); g.rotation.y = ry; d.group.parent?.add(g);
    this.free.push({ g, name: q.name, kg: q.kg, size: m.geometry.boundingBox!.getSize(new THREE.Vector3()), v: new THREE.Vector3(), spin: new THREE.Vector3(), rest: true, air: 0, hit: false, mine: false, bounces: 0, shop: d.id });
    (g.userData as { room?: InteriorDef }).room = d;
  }

  /** Litter and lost property, made as you come near it. */
  private litter(): void {
    const p = this.host.player(), S = 15, ci = Math.floor(p.x / S), cj = Math.floor(p.z / S), want = new Set<string>();
    if (!this.host.room()) for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) want.add(`${ci + i},${cj + j}`);
    for (const [k, l] of this.cells) if (!want.has(k)) { for (const q of l) q.m.removeFromParent(); this.cells.delete(k); }
    let made = 0;
    for (const key of want) {
      if (this.cells.has(key) || made > 3) continue;
      made++;
      const [i, j] = key.split(',').map(Number), l: { k: string; m: THREE.Mesh; key: string }[] = [], n = rnd(i, j, 1) < 0.42 ? 1 : rnd(i, j, 1) > 0.9 ? 2 : 0;
      for (let q = 0; q < n; q++) {
        const id = `${key}:${q}`;
        if (this.taken.has(id)) continue;
        const x = (i + rnd(i, j, 5 + q)) * S, z = (j + rnd(i, j, 9 + q)) * S, y = this.host.floor(x, z, 0.4);
        if (y === null || y < 0.1 || y > 0.8 || this.host.blocked(x, y, z, 0.3)) continue; // pavements, not roads
        const k = STREET[Math.floor(rnd(i, j, 13 + q) * STREET.length)], m = thing(k);
        m.position.set(x, y + 0.002, z); m.rotation.y = rnd(i, j, 17 + q) * 6.28; this.host.scene.add(m);
        l.push({ k, m, key: id });
      }
      this.cells.set(key, l);
    }
  }

  /** The thing in front of you, if there is one. */
  /** What you were sent for wins over whatever is lying beside it. */
  wants = '';
  private find(): Loose['near'] {
    const p = this.host.player(), rx = p.x + Math.sin(p.yaw) * 0.55, rz = p.z + Math.cos(p.yaw) * 0.55, room = this.host.room();
    let best: Loose['near'] = null, score = 1.45;
    const rate = (x: number, y: number, z: number, big: number): number => { const h = y - p.y; return h < -0.4 || h > 2.15 ? 99 : Math.hypot(x - rx, z - rz) + Math.max(0, h - 1.2) * 0.4 + big * 0.12; };
    for (const f of this.free) {
      if (!f.rest || !f.g.visible || ((f.g.userData as { room?: InteriorDef }).room ?? room) !== room) continue;
      const s = rate(f.g.position.x, f.g.position.y, f.g.position.z, 0) - (this.wants && f.name.includes(this.wants) ? 0.8 : 0.25);
      if (s < score) { score = s; best = { name: f.name, kg: f.kg, pull: () => { this.free.splice(this.free.indexOf(f), 1); f.g.removeFromParent(); return { g: f.g, name: f.name, kg: f.kg, size: f.size, shop: f.mine ? undefined : f.shop }; } }; }
    }
    if (!room) for (const l of this.cells.values()) for (const q of l) {
      const s = rate(q.m.position.x, q.m.position.y, q.m.position.z, 0) - 0.25;
      if (s < score) { score = s; best = { name: THINGS[q.k].name, kg: THINGS[q.k].kg, pull: () => { this.taken.add(q.key); l.splice(l.indexOf(q), 1); const g = new THREE.Group(); g.position.copy(q.m.position); g.rotation.y = q.m.rotation.y; q.m.position.set(0, 0, 0); q.m.rotation.set(0, 0, 0); g.add(q.m); return { g, name: THINGS[q.k].name, kg: THINGS[q.k].kg, size: q.m.geometry.boundingBox!.getSize(new THREE.Vector3()) }; } }; }
    }
    const pool: Entry[] = [];
    if (room) { for (const e of this.contents(room)) if (!e.gone && e.box.min.x < rx + 2.4 && e.box.max.x > rx - 2.4 && e.box.min.z < rz + 2.4 && e.box.max.z > rz - 2.4) pool.push(e); } else {
      const i = Math.floor(rx / 6), j = Math.floor(rz / 6);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const e of this.street.get(`${i + a},${j + b}`) ?? []) if (!e.gone) pool.push(e);
    }
    const c = new THREE.Vector3();
    let seed: Entry | null = null;
    for (const e of pool) { e.box.clampPoint(c.set(rx, p.y + 0.9, rz), c); const z = e.box.getSize(new THREE.Vector3()), s = rate(c.x, c.y, c.z, Math.max(z.x, z.z)); if (s < Math.min(score, 0.62)) { score = s; seed = e; } }
    if (!seed) return best;
    const all = gather(seed, pool);
    const b = new THREE.Box3(); let kg = 0;
    for (const e of all) { b.union(e.box); kg += e.vol * (e.metal ? 1300 : 420); }
    const s = b.getSize(new THREE.Vector3());
    if (Math.max(s.x, s.y, s.z) > 2.3) return best;
    kg = Math.max(0.05, Math.round(kg * 10) / 10);
    const main = all.reduce((q, e) => (e.vol > q.vol ? e : q)), name = seed.name ?? callIt({ w: s.x, h: s.y, d: s.z, parts: all.length, round: main.round, ball: main.ball, metal: main.metal, hue: inkOf(...main.ink) });
    return { name, kg, pull: () => {
      const g = new THREE.Group(), at = b.getCenter(new THREE.Vector3()); at.y = b.min.y;
      g.position.copy(at);
      for (const e of all) { e.gone = true; const m = e.take(); m.updateMatrix(); m.matrix.premultiply(new THREE.Matrix4().makeTranslation(-at.x, -at.y, -at.z)); m.matrix.decompose(m.position, m.quaternion, m.scale); m.matrixAutoUpdate = true; g.add(m); }
      this.host.clear(b);
      return { g, name, kg, size: s, shop: room?.id };
    } };
  }

  /** What the button would do right now. */
  prompt(): string | null {
    if (this.act) return null;
    if (this.held) return `Put down the ${this.held.name}`;
    return this.near ? `Pick up the ${this.near.name}` : null;
  }
  /** The button. */
  press(me: Human): void {
    if (this.act) return;
    if (this.held) { this.act = { kind: 'drop', t: 0, done: false }; return; }
    const n = (this.near = this.find());
    if (!n) return;
    if (n.kg > this.most) { this.act = { kind: 'strain', t: 0, done: false }; playSfx('slide'); this.host.say(`The ${n.name}, about ${Math.round(n.kg)} kg`, `${STUCK[Math.floor(Math.random() * STUCK.length)]} The most you can lift is ${this.most} kg.`); return; }
    this.act = { kind: 'lift', t: 0, done: false };
    this.near = n; void me;
  }
  /** Lets fly with whatever you are holding. False if your hands are empty. */
  hurl(): boolean { if (!this.held || this.act) return !!this.held; this.act = { kind: 'throw', t: 0, done: false }; return true; }
  /** A boot into something on the floor. */
  boot(yaw: number): boolean {
    if (this.held) return false;
    const n = this.find();
    if (!n || n.kg > 30) return false;
    const it = n.pull(), v = Math.max(1.5, 10 - n.kg * 0.42);
    this.host.scene.add(it.g);
    this.loose(it, new THREE.Vector3(Math.sin(yaw) * v, 1.2 + 3 / (1 + n.kg), Math.cos(yaw) * v));
    playSfx(it.kg > 2 ? 'clatter' : 'kick');
    return true;
  }
  private loose(it: Item, v: THREE.Vector3): void {
    const r = 3.5 / (0.4 + Math.max(it.size.x, it.size.y, it.size.z));
    (it.g.userData as { room?: InteriorDef | null }).room = this.host.room() ?? undefined;
    this.free.push({ ...it, v, spin: v.lengthSq() > 2 ? new THREE.Vector3((Math.random() - 0.3) * r, (Math.random() - 0.5) * r, (Math.random() - 0.5) * r) : new THREE.Vector3(), rest: false, air: 0, hit: v.lengthSq() < 6, mine: true, bounces: 0 });
    const lying = this.free.filter((f) => f.mine);
    if (lying.length > 40) { const f = lying[0]; f.g.removeFromParent(); this.free.splice(this.free.indexOf(f), 1); }
  }
  private hold(it: Item, me: Human): void {
    this.held = it;
    it.g.removeFromParent(); it.g.rotation.set(0, 0, 0);
    const long = Math.max(it.size.x, it.size.y, it.size.z);
    if (twoHands(it.kg, long)) { me.group.add(it.g); it.g.position.set(0, Math.max(0.5, 1.02 - it.size.y * 0.38), 0.2 + Math.min(0.5, it.size.z / 2)); }
    else { const a = lower(me.leftArm) ?? me.leftArm; a.add(it.g); it.g.position.set(0, -0.3, 0.035); it.g.rotation.set(it.size.z > it.size.y * 2 ? 0.2 : Math.PI / 2, 0, 0); if (it.size.z <= it.size.y * 2) it.g.position.set(0, -0.31, 0.03 - it.size.y * 0.42); }
  }
  /** Lets go without being asked: guns, cars, police, floors. */
  letFall(me: Human): void { if (this.held) this.release(me, new THREE.Vector3(Math.sin(me.group.rotation.y) * 0.6, 0.4, Math.cos(me.group.rotation.y) * 0.6)); this.act = null; }
  /** Taken off you, and gone. */
  lose(): string | null { const n = this.held?.name ?? null; this.held?.g.removeFromParent(); this.held = null; this.act = null; return n; }
  private release(me: Human, v: THREE.Vector3): void {
    const it = this.held!; this.held = null;
    const at = it.g.getWorldPosition(new THREE.Vector3()), q = me.group.rotation.y;
    it.g.removeFromParent(); this.host.scene.add(it.g);
    it.g.position.copy(at); it.g.rotation.set(0, q, 0);
    this.loose(it, v);
  }

  /** Poses you with it. Call after the walk. */
  pose(me: Human, dt: number): void {
    const p = this.host.player(), a = this.act, arm = (q: THREE.Object3D, x: number, z: number, bend: number, k = 1): void => { q.rotation.x += (x - q.rotation.x) * k; q.rotation.z += (z - q.rotation.z) * k; const l = lower(q); if (l) l.rotation.x += (bend - l.rotation.x) * k; };
    const bow = (k: number): void => { if (me.body) me.body.rotation.x = k * 0.85; for (const l of [me.leftLeg, me.rightLeg]) { l.rotation.x = -0.62 * k; const n = lower(l); if (n) n.rotation.x = 1.15 * k; } me.group.position.y -= 0; if (me.body) me.body.position.y = -0.13 * k; };
    if (this.held) {
      const it = this.held, both = twoHands(it.kg, Math.max(it.size.x, it.size.y, it.size.z)), hard = Math.min(1, it.kg / this.most);
      if (both) { const w = Math.min(0.42, it.size.x * 0.4); arm(me.leftArm, -0.85, w * 0.35, -0.62); arm(me.rightArm, -0.85, -w * 0.35, -0.62); if (me.body) me.body.rotation.x = -0.05 - hard * 0.17; }
      else arm(me.leftArm, -0.32, 0.04, -0.62);
      fist(me.leftArm, 0.7); if (both) fist(me.rightArm, 0.6);
    }
    if (!a) return;
    a.t += dt;
    if (a.kind === 'lift') {
      const heavy = Math.min(1, (this.near?.kg ?? 1) / this.most), dur = 0.42 + heavy * 0.75, k = a.t / dur;
      bow(Math.sin(Math.PI * Math.min(1, k))); if (!a.done || heavy > 0.12) { arm(me.leftArm, -0.75, 0, -0.1, Math.sin(Math.PI * Math.min(1, k))); if (heavy > 0.08) arm(me.rightArm, -0.75, 0, -0.1, Math.sin(Math.PI * Math.min(1, k))); }
      if (!a.done && k >= 0.5) { a.done = true; if (this.near) { this.hold(this.near.pull(), me); this.near = null; playSfx('pick'); } }
      if (k >= 1) this.act = null;
    } else if (a.kind === 'strain') {
      const k = a.t / 1.15; bow(Math.min(1, Math.sin(Math.PI * Math.min(1, k)) * 1.3)); const w = Math.sin(a.t * 38) * 0.03; arm(me.leftArm, -0.85, w, -0.05); arm(me.rightArm, -0.85, -w, -0.05); if (me.body) me.body.rotation.z = w; if (me.head) me.head.rotation.x = -0.3;
      if (k >= 1) { this.act = null; if (me.body) me.body.rotation.z = 0; }
    } else if (a.kind === 'drop') {
      const k = a.t / 0.5; bow(Math.sin(Math.PI * Math.min(1, k)));
      if (!a.done && k >= 0.5) { a.done = true; const it = this.held!; const f = Math.max(0.45, it.size.z / 2 + 0.28), x = p.x + Math.sin(p.yaw) * f, z = p.z + Math.cos(p.yaw) * f, y = this.host.floor(x, z, p.y + 1.15) ?? p.y; this.release(me, new THREE.Vector3()); const q = this.free[this.free.length - 1]; q.g.position.set(x, Math.max(p.y - 0.4, y) + 0.01, z); q.rest = true; playSfx(it.kg > 6 ? 'thud' : 'put'); }
      if (k >= 1) this.act = null;
    } else {
      const both = !!this.held && twoHands(this.held.kg, Math.max(this.held.size.x, this.held.size.y, this.held.size.z)), k = a.t / 0.46, back = k < 0.42 ? k / 0.42 : Math.max(0, 1 - (k - 0.42) / 0.14), out = k > 0.42 ? Math.sin(Math.PI * Math.min(1, (k - 0.42) / 0.58)) : 0;
      if (both || (a.done && !this.held && this.wasBoth)) { arm(me.leftArm, -0.85 - back * 1.5 - out * 0.7, 0.1, -0.6 + out * 0.4); arm(me.rightArm, -0.85 - back * 1.5 - out * 0.7, -0.1, -0.6 + out * 0.4); if (me.body) me.body.rotation.x = -back * 0.35 + out * 0.4; }
      else { arm(me.leftArm, 0.5 * back - out * 1.7 - 0.3, 0.3 * back, -1.6 * back - out * 0.1); if (me.body) { me.body.rotation.y = 0.55 * back - 0.5 * out; me.body.rotation.x = out * 0.2; } }
      if (!a.done && k >= 0.5 && this.held) {
        a.done = true; this.wasBoth = both;
        const v = throwSpeed(this.held.kg, this.most), up = 0.24 + this.look * 0.6;
        playSfx('throw'); this.release(me, new THREE.Vector3(Math.sin(p.yaw) * v, v * up + 1.1, Math.cos(p.yaw) * v));
        const q = this.free[this.free.length - 1]; q.g.position.set(p.x + Math.sin(p.yaw) * 0.5, p.y + 1.5, p.z + Math.cos(p.yaw) * 0.5);
      }
      if (k >= 1) this.act = null;
    }
    if (!this.act && me.body) me.body.position.y = 0;
  }
  private wasBoth = false;

  step(dt: number, aimUp: number, seeking: boolean): void {
    this.look = aimUp;
    if ((this.wait -= dt) <= 0) { this.wait = 0.22; this.litter(); if (!this.act) this.near = seeking && !this.held ? this.find() : null; }
    const room = this.host.room();
    for (const f of [...this.free]) {
      if (f.rest) { const d = (f.g.userData as { room?: InteriorDef }).room; f.g.visible = (d ?? null) === room; continue; }
      f.air += dt;
      f.v.y -= 15 * dt;
      const o = f.g.position, sp = Math.hypot(f.v.x, f.v.z), nx = o.x + f.v.x * dt, nz = o.z + f.v.z * dt;
      if (sp > 0.4 && this.host.blocked(nx, o.y, nz, 0.12)) { f.v.x *= -0.32; f.v.z *= -0.32; f.bounces++; if (sp > 2) playSfx(f.kg > 5 ? 'thud' : 'clatter'); }
      else { o.x = nx; o.z = nz; }
      o.y += f.v.y * dt;
      f.g.rotation.x += f.spin.x * dt; f.g.rotation.y += f.spin.y * dt; f.g.rotation.z += f.spin.z * dt;
      if (!f.hit && sp > 3 && f.air > 0.03 && this.host.strike(o.x, o.y, o.z, throwHurt(f.kg, sp), Math.atan2(f.v.x, f.v.z))) { f.hit = true; f.v.x *= 0.15; f.v.z *= 0.15; f.v.y = 1; this.host.shake(0.04); }
      const y = this.host.floor(o.x, o.z, Math.max(o.y, 0) + 0.1) ?? -0.4;
      if (o.y <= y) {
        o.y = y; f.hit = true;
        if (Math.abs(f.v.y) > 1.6 && f.bounces < 5) { f.bounces++; f.v.y *= f.name.includes('ball') ? -0.62 : -0.26; f.v.x *= 0.6; f.v.z *= 0.6; f.spin.multiplyScalar(0.5); playSfx(f.kg > 5 ? 'thud' : f.kg > 0.08 ? 'clatter' : 'step'); }
        else { const roll = f.name.includes('ball') ? 0.35 : 0.0005; f.v.y = 0; f.v.x *= Math.pow(roll, dt); f.v.z *= Math.pow(roll, dt); const e = f.g.rotation, near = (v: number): number => Math.round(v / (Math.PI / 2)) * (Math.PI / 2), k = 1 - Math.exp(-dt * 14); e.x += (near(e.x) - e.x) * k; e.z += (near(e.z) - e.z) * k; f.spin.set(0, 0, 0); if (Math.hypot(f.v.x, f.v.z) < 0.12 && Math.abs(near(e.x) - e.x) < 0.02) { f.rest = true; e.x = near(e.x); e.z = near(e.z); this.seat(f, y); } }
      }
    }
  }
  /** Sits it on the ground whichever way up it landed. */
  private seat(f: Free, y: number): void { f.g.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(f.g); f.g.position.y += y - b.min.y; }
}

/** The thing a piece belongs to: whatever is fixed to it or standing on it, but not what it is standing on. */
function gather(first: Entry, pool: Entry[]): Entry[] {
  const size = (b: THREE.Box3): THREE.Vector3 => b.getSize(new THREE.Vector3()), foot = (b: THREE.Box3): number => { const s = size(b); return s.x * s.z; };
  const touch = (a: THREE.Box3, b: THREE.Box3): boolean => a.min.x < b.max.x + 0.02 && a.max.x > b.min.x - 0.02 && a.min.y < b.max.y + 0.02 && a.max.y > b.min.y - 0.02 && a.min.z < b.max.z + 0.02 && a.max.z > b.min.z - 0.02;
  let seed = first;
  for (let i = 0; i < 4; i++) { // a leg belongs to what it holds up; a back belongs to its seat
    const up = pool.find((e) => e !== seed && touch(e.box, seed.box) && foot(e.box) > foot(seed.box) * 1.2 && ((e.box.min.y > seed.box.min.y + 0.1 && e.box.max.y >= seed.box.max.y - 0.05) || e.mat === seed.mat));
    if (!up) break;
    seed = up;
  }
  const out = [seed], base = seed.box, whole = base.clone();
  for (let i = 0; i < out.length && out.length < 60; i++) for (const e of pool) {
    if (out.includes(e) || !touch(e.box, out[i].box)) continue;
    const on = e.box.min.y >= out[i].box.max.y - 0.04, leg = e.box.max.y <= base.max.y + 0.05 && foot(e.box) < foot(base) * 0.9, kin = e.mat === seed.mat && foot(e.box) < foot(base) * 1.3;
    if (!on && !leg && !kin) continue;
    const u = size(whole.clone().union(e.box));
    if (Math.max(u.x, u.y, u.z) > 2.2) continue;
    whole.union(e.box); out.push(e);
  }
  return out;
}

/** Reads a drawn thing, or each copy in a set of them, as something that could be lifted. */
export function entriesOf(o: THREE.Mesh): Entry[] {
  const mat = (Array.isArray(o.material) ? o.material[0] : o.material) as THREE.MeshStandardMaterial, g = o.geometry;
  if (!mat || !g.getAttribute('position') || !o.visible || (mat.transparent && (!mat.depthWrite || mat.opacity < 0.2))) return [];
  if (!g.boundingBox) g.computeBoundingBox();
  const local = g.boundingBox!, t = g.type, round = t === 'CylinderGeometry' || t === 'ConeGeometry' || t === 'LatheGeometry', orb = t === 'SphereGeometry' || t === 'IcosahedronGeometry' || t === 'DodecahedronGeometry', fill = t === 'BoxGeometry' ? 1 : round ? 0.785 : orb ? 0.5 : 0.35;
  const one = (m: THREE.Matrix4, tint: THREE.Color | null, take: () => THREE.Object3D): Entry | null => {
    const b = local.clone().applyMatrix4(m), s = b.getSize(new THREE.Vector3());
    if (Math.max(s.x, s.y, s.z) > 2.2 || b.min.y > 2.4 || Math.max(s.x, s.z) < 0.005 || (Math.min(s.x, s.y, s.z) < 0.003 && t !== 'BoxGeometry')) return null;
    const c = mat.color ?? new THREE.Color('#888888'), q = tint ? c.clone().multiply(tint) : c, d = local.getSize(new THREE.Vector3()), e = m.elements;
    const vol = d.x * Math.hypot(e[0], e[1], e[2]) * d.y * Math.hypot(e[4], e[5], e[6]) * d.z * Math.hypot(e[8], e[9], e[10]) * fill;
    return { box: b, mat: mat.uuid, vol: vol > 0.03 ? 0.03 + (vol - 0.03) * 0.35 : vol, round, ball: orb, metal: (mat.metalness ?? 0) > 0.5, ink: [q.r, q.g, q.b].map((v) => Math.pow(v, 0.4545)) as [number, number, number], name: o.userData.thing as string | undefined, gone: false, take };
  };
  if (o instanceof THREE.InstancedMesh) {
    const out: Entry[] = [], im = o;
    if (im.count > 1500) return [];
    for (let i = 0; i < im.count; i++) {
      const m = new THREE.Matrix4(), tint = im.instanceColor ? new THREE.Color() : null;
      im.getMatrixAt(i, m); if (tint) im.getColorAt(i, tint);
      if (Math.abs(m.elements[0]) + Math.abs(m.elements[2]) < 1e-6) continue;
      m.premultiply(im.matrixWorld);
      const e = one(m, tint, () => { const w = new THREE.Mesh(im.geometry, tint ? Object.assign(mat.clone(), { color: mat.color.clone().multiply(tint) }) : mat); w.castShadow = w.receiveShadow = true; m.decompose(w.position, w.quaternion, w.scale); im.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); im.instanceMatrix.needsUpdate = true; return w; });
      if (e) out.push(e);
    }
    return out;
  }
  const e = one(o.matrixWorld.clone(), null, () => { o.updateMatrixWorld(true); const w = new THREE.Mesh(o.geometry, o.material); w.castShadow = o.castShadow; w.receiveShadow = o.receiveShadow; o.matrixWorld.decompose(w.position, w.quaternion, w.scale); o.visible = false; return w; });
  return e ? [e] : [];
}
