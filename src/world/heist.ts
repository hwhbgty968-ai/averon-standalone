import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { playSfx } from '../systems/audio';
import {
  CAM_CONE, CAM_SEES, GUARD_CONE, GUARD_SEES, HEISTS, HeistSim, LEVELS, SITES, heistDef, member, newPlan,
  type Agent, type Door, type HeistEvent, type HeistId, type Level, type Loot, type Me, type NoteId, type Plan,
} from '../systems/heist';
import { ShotFx, aimPose, buildGun, gunArm, letGo } from './gunplay';
import { falloff } from '../systems/inventory';
import { buildHuman, fist, type Human, type Uniform } from './humans';
import { unwind } from './fight';
import { spotHit, type Blow, type Bodies, type Doll } from './ragdoll';
import type { InteriorDef } from './interiors';
import type { LightSource } from './lightPool';
import { Solids } from './solids';

const H = 4.2;
const M = (color: string, rough = 0.7, metal = 0.05, glow?: string, k = 1): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive: glow ?? '#000000', emissiveIntensity: glow ? k : 0 });
const lit = (hex: string, k = 1): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k) });

function paint(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, rx = 0, rz = 0): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (rx) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, rz); }
  return t;
}
const words = (g: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, fill: string, max: number): void => {
  g.font = `700 ${px}px Georgia, 'Times New Roman', serif`;
  g.fillStyle = fill;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(s, x, y, max);
};
const seeded = (n: number) => () => ((n = (n * 16807) % 2147483647) / 2147483647);

/** Look of each place: walls, lower walls, trim, floor tiles, and what the guards wear. */
const STYLE: Record<HeistId, { wall: string; dado: string; trim: string; tiles: [string, string, string]; size: number; lamp: string; guard: Uniform; front: string; frontTrim: string }> = {
  jeweller: { wall: '#24473f', dado: '#1a332e', trim: '#c9a55a', tiles: ['#d9cfbd', '#cfc3ad', '#b9ab92'], size: 2, lamp: '#ffe3b5', guard: { jacket: '#23262e', pants: '#1b1d23' }, front: '#1d3a34', frontTrim: '#c9a55a' },
  bank: { wall: '#d8ccb4', dado: '#6b4a32', trim: '#a9874a', tiles: ['#e6e0d3', '#4a4540', '#d9d1c1'], size: 2, lamp: '#ffeccb', guard: { jacket: '#5a6b7d', pants: '#2c333d', hat: '#2c333d' }, front: '#cfc4ad', frontTrim: '#8f7038' },
  museum: { wall: '#6e2f33', dado: '#3d2325', trim: '#d8c38f', tiles: ['#8a5e3b', '#7d5333', '#94693f'], size: 2, lamp: '#ffdcae', guard: { jacket: '#3a2f55', pants: '#211d2e', hat: '#211d2e' }, front: '#b9a78e', frontTrim: '#7a3a34' },
  prison: { wall: '#b7bdb4', dado: '#5f7d78', trim: '#7f8a8c', tiles: ['#8f9490', '#858a87', '#6c716f'], size: 2, lamp: '#e6f0f2', guard: { jacket: '#1b2a4a', pants: '#151c2c', hat: '#111827' }, front: '#8f9490', frontTrim: '#5f7d78' },
};
const COP: Uniform = { jacket: '#1b2a4a', pants: '#151c2c', hat: '#111827', stripe: '#c8d2e0' };

/** Collects boxes and cylinders by material, then welds each material into one mesh. */
class Kit {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private add(m: THREE.Material, g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0): void {
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    const l = this.parts.get(m);
    if (l) l.push(g); else this.parts.set(m, [g]);
  }
  box(m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0): void { this.add(m, new THREE.BoxGeometry(w, h, d), x, y, z, ry); }
  cyl(m: THREE.Material, r0: number, r1: number, h: number, x: number, y: number, z: number, seg = 18): void { this.add(m, new THREE.CylinderGeometry(r0, r1, h, seg), x, y, z); }
  into(g: THREE.Object3D, shadow = false): void {
    for (const [m, l] of this.parts) { const q = new THREE.Mesh(mergeGeometries(l), m); q.castShadow = q.receiveShadow = shadow; g.add(q); }
  }
}

function painting(seed: number): THREE.CanvasTexture {
  const r = seeded(seed * 911 + 7);
  const sets = [['#f2d5a0', '#d9693c', '#7c2f3e', '#22314f'], ['#cfe3e0', '#5fa3a3', '#24506b', '#e8b04a'], ['#f4ead8', '#b8434b', '#2f2a3a', '#e2a33c'], ['#1f2d2b', '#547a4f', '#c8b560', '#e9dfc4']];
  return paint(256, 320, (g) => {
    const c = sets[seed % sets.length], sky = g.createLinearGradient(0, 0, 0, 320);
    sky.addColorStop(0, c[0]); sky.addColorStop(1, c[1]);
    g.fillStyle = sky; g.fillRect(0, 0, 256, 320);
    g.fillStyle = c[3]; g.beginPath(); g.arc(60 + r() * 130, 70 + r() * 50, 18 + r() * 22, 0, 7); g.fill();
    for (let k = 0; k < 3; k++) { // hills, or something like them
      g.fillStyle = c[1 + ((k + 1) % 3)]; g.globalAlpha = 0.85;
      g.beginPath(); g.moveTo(0, 320);
      const y = 170 + k * 45, a = 14 + r() * 26, f = 0.012 + r() * 0.02, p = r() * 6;
      for (let x = 0; x <= 256; x += 8) g.lineTo(x, y + Math.sin(x * f + p) * a + Math.sin(x * 0.07 + p) * 4);
      g.lineTo(256, 320); g.fill();
    }
    g.globalAlpha = 0.12;
    for (let i = 0; i < 500; i++) { g.fillStyle = r() > 0.5 ? '#fff' : '#000'; g.fillRect(r() * 256, r() * 320, 8 + r() * 16, 1.5); } // brush strokes
    g.globalAlpha = 1;
  });
}

const HIPS = new THREE.Vector3();
interface Actor { h: Human; gun: THREE.Object3D; phase: number; doll?: Doll | null; flat?: boolean }
interface Cone { mesh: THREE.Mesh; pos: Float32Array }
interface Set3D {
  def: InteriorDef; level: Level; lights: LightSource[]; base: number[];
  loot: { root: THREE.Group; prize: THREE.Object3D[]; glass: THREE.Object3D | null }[];
  doors: { leaf: THREE.Group; lamp: THREE.MeshBasicMaterial | null; drill: THREE.Group | null; box: THREE.Box3; at: number; slide: THREE.Vector3; swing: number }[];
  cams: { head: THREE.Group; led: THREE.MeshBasicMaterial; }[];
  lasers: THREE.Group[]; power: THREE.MeshBasicMaterial | null;
  guards: Actor[]; cones: Cone[]; folk: { h: Human; staff: boolean; yaw: number; phase: number }[];
  marks: Map<NoteId, THREE.Mesh>; panels: THREE.MeshBasicMaterial;
}
const RAYS = 16;

export interface HeistHost {
  scene: THREE.Scene;
  colliders: THREE.Box3[];
  sources: LightSource[];
  clearSpots: (x: number, z: number, r: number) => void;
  gait: (h: Human, swing: number) => void;
  player: () => { x: number; y: number; z: number; yaw: number };
  key: (code: string) => boolean;
  /** In control: not in a cutscene, a menu or a conversation. */
  free: () => boolean;
  wallAt: (o: THREE.Vector3, d: THREE.Vector3, max: number) => number;
  shake: (v: number) => void;
  /** Something hit you, going this way. */
  felt?: (yaw: number, force: number) => void;
  /** Falling, properly. */
  bodies?: Bodies;
}

export class HeistWorld {
  /** Street doors, ready to be welded into the scenery. */
  readonly statics: THREE.Object3D[] = [];
  sim: HeistSim | null = null;
  mode: 'case' | 'job' | null = null;
  crouch = false;
  punchT = 0;
  onEvent: (e: HeistEvent) => void = () => {};
  /** Something worth writing down while looking round. */
  onNote: (id: NoteId) => void = () => {};
  private sets = new Map<HeistId, Set3D>();
  private cur: Set3D | null = null;
  private cops: Actor[] = [];
  private ally: Actor | null = null;
  readonly fx: ShotFx;
  private last = { x: 0, z: 0 };
  private wasF = false;
  private alarmT = 0;
  private drillT = 0;
  private time = 0;
  private found: NoteId[] = [];
  private night = false;
  private me: Me = { x: 0, z: 0, yaw: 0, moving: false, sprint: false, sneak: false };

  constructor(private host: HeistHost) {
    this.fx = new ShotFx(host.scene);
    window.addEventListener('keydown', (e) => { if (e.code === 'KeyZ' && !e.repeat && this.mode === 'job' && host.free()) { this.crouch = !this.crouch; playSfx('whoosh'); } });
    this.buildDoors();
  }

  /** On the job, where guns and fists work indoors. */
  get live(): boolean { return this.mode === 'job'; }
  get where(): Me { return this.me; }

  // ---------- On the street ----------
  private buildDoors(): void {
    for (const h of HEISTS) {
      const s = SITES[h.id], st = STYLE[h.id], g = new THREE.Group(), k = new Kit();
      this.host.clearSpots(s.front.x, s.front.z, 9);
      this.host.clearSpots(s.side.x, s.side.z, 5);
      const stone = M(st.front, 0.75), trim = M(st.frontTrim, 0.4, 0.35), dark = M('#1b1d22', 0.5, 0.3), glass = M('#2a3a40', 0.12, 0.2, st.lamp, 0.28);
      // A shallow stone front with a deep doorway
      k.box(stone, 9.4, 5.6, 1.1, 0, 2.8, -0.4);
      k.box(trim, 9.8, 0.28, 1.5, 0, 5.62, -0.25);
      k.box(trim, 9.8, 0.18, 1.35, 0, 0.09, -0.25);
      for (const x of [-4.2, -1.75, 1.75, 4.2]) { k.box(stone, 0.62, 4.5, 0.34, x, 2.4, 0.26); k.box(trim, 0.78, 0.2, 0.46, x, 4.66, 0.28); k.box(trim, 0.78, 0.26, 0.46, x, 0.3, 0.28); }
      for (const x of [-2.98, 2.98]) { k.box(dark, 1.72, 2.7, 0.1, x, 2.3, 0.14); k.box(glass, 1.54, 2.5, 0.06, x, 2.3, 0.18); k.box(dark, 0.05, 2.5, 0.08, x, 2.3, 0.2); }
      k.box(dark, 2.7, 3.3, 0.12, 0, 1.75, 0.14);
      for (const x of [-0.62, 0.62]) { k.box(glass, 1.12, 2.7, 0.06, x, 1.5, 0.22); k.box(trim, 0.05, 0.9, 0.08, x - Math.sign(x) * 0.42, 1.45, 0.3); }
      k.into(g, true);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 0.72), new THREE.MeshBasicMaterial({ map: paint(1024, 96, (c) => { c.fillStyle = st.front; c.fillRect(0, 0, 1024, 96); words(c, h.name.toUpperCase(), 512, 52, 66, h.id === 'jeweller' ? '#f0d9a4' : '#3a2718', 980); }) }));
      sign.position.set(0, 5.13, 0.17);
      g.add(sign);
      g.position.set(s.front.x, 0.17, s.front.z);
      // Side door, round where the bins are
      const b = new THREE.Group(), q = new Kit();
      q.box(stone, 2.9, 3.1, 1.6, 0, 1.55, -0.3);
      q.box(trim, 3.1, 0.16, 1.85, 0, 3.16, -0.25);
      q.box(M('#5a6068', 0.55, 0.35), 1.2, 2.2, 0.08, 0, 1.2, 0.53);
      q.box(dark, 0.12, 0.3, 0.1, 0.42, 1.2, 0.6);
      q.box(lit('#ffdf9a', 1.3), 0.5, 0.1, 0.14, 0, 2.62, 0.56);
      q.into(b, true);
      const staff = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.2), new THREE.MeshBasicMaterial({ map: paint(256, 64, (c) => { c.fillStyle = '#e9e3d2'; c.fillRect(0, 0, 256, 64); words(c, 'STAFF ONLY', 128, 34, 32, '#8a2a2a', 240); }) }));
      staff.position.set(0, 1.85, 0.58);
      b.add(staff);
      b.position.set(s.side.x, 0.17, s.side.z);
      this.host.scene.add(g, b);
      this.statics.push(g, b);
      const wall = (x: number, w: number, hh: number, z0: number, z1: number): void => { this.host.colliders.push(new THREE.Box3(new THREE.Vector3(x - w / 2, 0, z0), new THREE.Vector3(x + w / 2, hh, z1))); };
      wall(s.front.x, 9.4, 5.6, s.front.z - 1, s.front.z + 0.45);
      wall(s.side.x, 2.9, 3.1, s.side.z - 1.1, s.side.z + 0.5);
      this.host.sources.push(
        { pos: new THREE.Vector3(s.front.x, 3.7, s.front.z + 2), color: new THREE.Color(st.lamp), intensity: 24, distance: 15, decay: 1.4, night: true },
        { pos: new THREE.Vector3(s.side.x, 2.5, s.side.z + 1.3), color: new THREE.Color('#ffd28a'), intensity: 9, distance: 8, decay: 1.5, night: true });
    }
  }

  /** The street door you are standing at. */
  doorAt(x: number, z: number): { id: HeistId; side: boolean } | null {
    for (const s of Object.values(SITES)) {
      if (s.id === 'prison') continue;
      if (Math.hypot(x - s.front.x, z - s.front.z - 1.2) < 3) return { id: s.id, side: false };
      if (Math.hypot(x - s.side.x, z - s.side.z - 1.2) < 2.4) return { id: s.id, side: true };
    }
    return null;
  }

  // ---------- Inside ----------
  room(id: HeistId, origin: THREE.Vector3): { def: InteriorDef; lights: LightSource[] } {
    const have = this.sets.get(id);
    if (have) return { def: have.def, lights: have.lights };
    const s = this.build(id, origin);
    this.sets.set(id, s);
    this.host.scene.add(s.def.group);
    return { def: s.def, lights: s.lights };
  }

  private build(id: HeistId, origin: THREE.Vector3): Set3D {
    const lv = LEVELS[id], st = STYLE[id], def = heistDef(id), group = new THREE.Group(), k = new Kit(), W = lv.w, D = lv.d;
    group.position.copy(origin);
    group.visible = false;
    const colliders: THREE.Box3[] = [];
    const solid = (x: number, z: number, w: number, d: number, h: number): THREE.Box3 => new THREE.Box3(new THREE.Vector3(origin.x + x - w / 2, 0, origin.z + z - d / 2), new THREE.Vector3(origin.x + x + w / 2, h, origin.z + z + d / 2));

    // ----- Shell -----
    const [t0, t1, t2] = st.tiles, rnd = seeded(id.length * 77);
    const floorTex = paint(512, 512, (g) => {
      if (id === 'museum') for (let j = 0; j < 16; j++) for (let i = 0; i < 4; i++) { g.fillStyle = [t0, t1, t2][Math.floor(rnd() * 3)]; g.fillRect(i * 128 + (j % 2) * 64 - 64, j * 32, 127, 31); g.fillRect(i * 128 + (j % 2) * 64 + 448, j * 32, 127, 31); }
      else for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        g.fillStyle = (i + j) % 2 ? t1 : t0; g.fillRect(i * 128, j * 128, 128, 128);
        g.strokeStyle = t2; g.globalAlpha = 0.35; g.lineWidth = 1.4; // veins
        for (let v = 0; v < 3; v++) { g.beginPath(); let x = i * 128 + rnd() * 128, y = j * 128; g.moveTo(x, y); for (let q = 0; q < 5; q++) { x += (rnd() - 0.5) * 46; y += 25.6; g.lineTo(Math.max(i * 128, Math.min(i * 128 + 128, x)), y); } g.stroke(); }
        g.globalAlpha = 0.5; g.strokeStyle = '#00000055'; g.strokeRect(i * 128, j * 128, 128, 128); g.globalAlpha = 1;
      }
    }, W / (st.size * 2), D / (st.size * 2));
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: floorTex, roughness: id === 'museum' ? 0.5 : 0.32, metalness: 0.05 }));
    floor.rotation.x = -Math.PI / 2;
    group.add(floor);
    const wall = M(st.wall, 0.88), dado = M(st.dado, 0.6), trim = M(st.trim, 0.42, 0.25), white = M('#e9e4d8', 0.9), steel = M('#7d858d', 0.38, 0.35), dark = M('#1d1f24', 0.55, 0.2), wood = M('#5a3a24', 0.5);
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, D), white);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = H;
    group.add(ceiling);
    for (const r of lv.walls) {
      k.box(wall, r.w, H, r.d, r.x, H / 2, r.z);
      k.box(dado, r.w + 0.04, 1, r.d + 0.04, r.x, 0.5, r.z);
      k.box(trim, r.w + 0.08, 0.07, r.d + 0.08, r.x, 1.03, r.z);
      k.box(trim, r.w + 0.1, 0.16, r.d + 0.1, r.x, H - 0.08, r.z);
      k.box(dark, r.w + 0.06, 0.14, r.d + 0.06, r.x, 0.07, r.z);
      colliders.push(solid(r.x, r.z, r.w, r.d, H));
    }
    for (const r of lv.pillars) for (let i = 0; i < Math.round(r.w); i++) {
      const x = r.x - r.w / 2 + 0.5 + i;
      k.cyl(white, 0.34, 0.38, H - 0.6, x, H / 2, r.z, 22); k.box(trim, 0.92, 0.18, 0.92, x, H - 0.22, r.z); k.box(white, 0.94, 0.3, 0.94, x, 0.15, r.z);
      colliders.push(solid(x, r.z, 0.9, 0.9, H));
    }
    // Ceiling lights sit over open floor
    const panels = lit(st.lamp, 1.15), lights: LightSource[] = [];
    const spot = (x: number, z: number, power = 1): void => {
      k.cyl(dark, 0.02, 0.02, 0.5, x, H - 0.25, z, 6);
      k.cyl(trim, 0.2, 0.5, 0.18, x, H - 0.58, z, 20);
      const b = new THREE.Mesh(new THREE.CircleGeometry(0.44, 20), panels);
      b.rotation.x = Math.PI / 2; b.position.set(x, H - 0.68, z);
      group.add(b);
      lights.push({ pos: new THREE.Vector3(origin.x + x, H - 0.95, origin.z + z), color: new THREE.Color(st.lamp), intensity: 15 * power, distance: 16, decay: 1.35, night: false });
    };
    const LAMPS: Record<HeistId, [number, number][]> = {
      jeweller: [[-6, -4.5], [6, -4.5], [0, -2.5], [0, 0.6], [-6, 3.8], [3, 4], [8.6, 4]],
      bank: [[-10, -7.5], [0, -7.5], [10, -7.5], [-9, -2.6], [9, -2.6], [-9.5, 2.5], [0, 2.5], [10, 2.5], [0, 9]],
      museum: [[-11, -8.5], [0, -8.5], [11, -8.5], [-11.5, 0.5], [0, 0.5], [11.5, 0.5], [0, 6], [0, 10.6]],
      prison: [[-9.5, -6.5], [0, -6.5], [10, -6.5], [-10, 0.5], [0, 0.5], [10, 0.5], [-11.5, 6.5], [8.2, 5.2], [11.6, 7.4]],
    };
    for (const [x, z] of LAMPS[id]) spot(x, z);

    // ----- Furniture -----
    const screen = lit('#7fc6d6', 0.55), paper = M('#e8e2d0', 0.9);
    for (const r of lv.low) {
      colliders.push(solid(r.x, r.z, r.w, r.d, 1.1));
      if (r.what === 'bunk') {
        const cloth = M('#6d7f94', 0.95), pillow = M('#d9d8cf', 0.95);
        for (const y of [0.42, 1.55]) { k.box(steel, 2, 0.08, 0.95, r.x, y, r.z); k.box(cloth, 1.9, 0.13, 0.86, r.x, y + 0.1, r.z); k.box(pillow, 0.42, 0.1, 0.6, r.x - 0.68, y + 0.2, r.z); }
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(steel, 0.06, 1.95, 0.06, r.x + sx * 0.98, 0.97, r.z + sz * 0.46);
      } else if (id === 'prison' && r.z > -3) { // canteen tables, with benches down both sides
        if (r.z < 2) {
          k.box(steel, r.w, 0.07, 0.78, r.x, 0.8, r.z);
          for (const s of [-1, 1]) { k.box(steel, r.w, 0.06, 0.24, r.x, 0.45, r.z + s * 0.6); k.box(dark, 0.08, 0.8, 0.5, r.x + s * (r.w / 2 - 0.4), 0.4, r.z); k.box(dark, 0.06, 0.05, 1.2, r.x + s * (r.w / 2 - 0.4), 0.4, r.z); }
          k.box(M('#c8763a', 0.8), 0.42, 0.03, 0.3, r.x - 0.7, 0.85, r.z); k.cyl(white, 0.04, 0.035, 0.1, r.x + 0.5, 0.89, r.z + 0.1, 12);
          continue;
        } // washing machines, stacked two high
        const shell = M('#dfe3e4', 0.35, 0.15), door = M('#2c363c', 0.15, 0.3);
        k.box(shell, 0.92, 1.9, 0.92, r.x, 0.95, r.z);
        k.box(dark, 0.94, 0.03, 0.94, r.x, 0.95, r.z);
        for (const y of [0.45, 1.4]) for (const s of [-1, 1]) { k.box(door, 0.5, 0.5, 0.03, r.x, y, r.z + s * 0.47); k.box(trim, 0.6, 0.06, 0.04, r.x, y + 0.34, r.z + s * 0.47); }
      } else if (r.what === 'counter') {
        k.box(wood, r.w, 1, r.d * 0.72, r.x, 0.5, r.z);
        k.box(id === 'bank' ? M('#3b3733', 0.25) : trim, r.w + 0.1, 0.08, r.d * 0.9, r.x, 1.04, r.z);
        for (let i = 0; i < Math.floor(Math.max(r.w, r.d) / 2.6); i++) {
          const wide = r.w >= r.d, a = -Math.max(r.w, r.d) / 2 + 1.3 + i * 2.6, x = r.x + (wide ? a : 0), z = r.z + (wide ? 0 : a);
          k.box(dark, 0.5, 0.34, 0.04, x, 1.3, z + 0.12); k.box(screen, 0.44, 0.28, 0.02, x, 1.3, z + 0.15); k.box(paper, 0.24, 0.02, 0.32, x + 0.55, 1.09, z);
          if (id === 'bank') { k.box(trim, 0.05, 0.9, 0.05, x - 1.1, 1.5, z - 0.3); }
        }
      } else {
        k.box(wood, r.w, 0.07, r.d, r.x, 0.76, r.z);
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(dark, 0.07, 0.74, 0.07, r.x + sx * (r.w / 2 - 0.08), 0.37, r.z + sz * (r.d / 2 - 0.08));
        k.box(dark, 0.6, 0.38, 0.05, r.x - 0.3, 1.06, r.z); k.box(screen, 0.54, 0.32, 0.02, r.x - 0.3, 1.06, r.z + 0.035); k.box(dark, 0.1, 0.12, 0.1, r.x - 0.3, 0.84, r.z);
        k.box(paper, 0.3, 0.03, 0.4, r.x + 0.5, 0.81, r.z);
        k.box(dark, 0.5, 0.08, 0.5, r.x, 0.5, r.z + r.d / 2 + 0.42); k.box(dark, 0.5, 0.6, 0.07, r.x, 0.84, r.z + r.d / 2 + 0.66); k.cyl(dark, 0.04, 0.2, 0.46, r.x, 0.24, r.z + r.d / 2 + 0.42, 10);
      }
    }
    // Things on the walls
    const hang = (x: number, z: number, ry: number, w: number, h: number, tex: THREE.Texture, y = 2.15): void => {
      const f = new THREE.Group();
      const fr = new THREE.Mesh(new THREE.BoxGeometry(w + 0.18, h + 0.18, 0.07), trim), p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }));
      p.position.z = 0.04;
      f.add(fr, p);
      f.position.set(x, y, z); f.rotation.y = ry;
      group.add(f);
    };
    const e0 = lv.exits.front;
    const board = paint(1024, 192, (g) => { g.fillStyle = st.dado; g.fillRect(0, 0, 1024, 192); words(g, def.name, 512, 104, 104, st.trim, 960); });
    if (id === 'jeweller') {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 1.38), new THREE.MeshBasicMaterial({ map: board }));
      m.position.set(4, 3, 0.98); m.rotation.y = Math.PI; group.add(m);
      hang(-10, -2, Math.PI / 2, 1.5, 1.9, painting(3)); hang(10, -3.4, -Math.PI / 2, 1.5, 1.9, painting(5)); hang(-10, 4, Math.PI / 2, 1.2, 1.5, painting(2));
      k.box(M('#5e2a34', 0.95), 6.4, 0.02, 3.6, 0, 0.012, -4.3);
    } else if (id === 'prison') {
      const bar = M('#4b5358', 0.4, 0.5), gloom = M('#23282a', 0.95), stripe = M('#d9b23c', 0.8);
      for (const cx of [-5.6, -2.2, 1.2, 4.6]) { // the other cells, seen from the block
        k.box(gloom, 2.6, 2.5, 0.05, cx, 1.27, 2.98);
        for (let i = 0; i < 15; i++) k.cyl(bar, 0.022, 0.022, 2.5, cx - 1.24 + i * 0.177, 1.27, 2.9, 6);
        for (const y of [0.1, 1.3, 2.5]) k.box(bar, 2.62, 0.07, 0.07, cx, y, 2.9);
      }
      for (const z of [-2.35, 2.55]) k.box(stripe, 27.6, 0.012, 0.08, 0, 0.008, z);
      for (let i = 0; i < 9; i++) k.box(M(['#e9e6da', '#c9d2d8'][i % 2], 0.95), 0.62, 0.34, 0.5, 6 + (i % 3) * 0.7, 0.2 + Math.floor(i / 3) * 0.35, 9);
      k.box(steel, 0.5, 0.42, 0.5, -9, 0.21, 9); k.cyl(white, 0.2, 0.15, 0.1, -9, 0.46, 9, 16); k.box(steel, 0.5, 0.12, 0.4, -10.4, 0.85, 9.2);
      for (const [x, z, text, ry] of [[0, -3.45, 'CELL BLOCK A', 0], [9.4, 2.96, 'LAUNDRY', Math.PI], [10, -3.46, 'EVIDENCE', 0]] as const) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.42), new THREE.MeshStandardMaterial({ map: paint(512, 96, (g) => { g.fillStyle = '#2f4a55'; g.fillRect(0, 0, 512, 96); words(g, text, 256, 50, 56, '#eef3ee', 480); }), roughness: 0.7 }));
        m.position.set(x, 3.05, z); m.rotation.y = ry; group.add(m);
      }
    } else if (id === 'bank') {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 1.5), new THREE.MeshBasicMaterial({ map: board }));
      m.position.set(0, 3.1, -2.03); m.rotation.y = Math.PI; group.add(m);
      for (const x of [-14, 14]) hang(x, -8, x < 0 ? Math.PI / 2 : -Math.PI / 2, 1.8, 2.2, painting(x < 0 ? 1 : 4));
      hang(-14, 3.5, Math.PI / 2, 1.5, 1.8, painting(6));
      k.box(M('#5b2430', 0.95), 4, 0.02, 7, 0, 0.012, -7.2);
      for (const x of [-3.6, 3.6]) for (const z of [-7.6, -5.6]) { k.cyl(trim, 0.03, 0.03, 0.95, x, 0.48, z, 8); k.cyl(trim, 0.16, 0.18, 0.04, x, 0.02, z, 14); k.cyl(trim, 0.06, 0.06, 0.06, x, 0.97, z, 10); }
      for (const x of [-3.6, 3.6]) k.box(M('#7a2430', 0.9), 0.04, 0.05, 2, x, 0.86, -6.6);
    } else {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(9.4, 1.76), new THREE.MeshBasicMaterial({ map: board }));
      m.position.set(0, 3.05, -5.03); m.rotation.y = Math.PI; group.add(m);
      for (const [i, x] of [-13, -8.5, 8.5, 13].entries()) hang(x, -12, 0, 2.2, 1.7, painting(i + 1));
      for (const [i, z] of [-9.5, -6.5, 0, 3.2].entries()) { hang(-16, z, Math.PI / 2, 1.8, 2.2, painting(i + 5)); if (i < 3) hang(16, z, -Math.PI / 2, 1.8, 2.2, painting(i + 9)); }
      for (const x of [-10.4, 10.4]) { k.box(wood, 2.6, 0.1, 0.6, x, 0.46, -8.5); for (const s of [-1, 1]) k.box(dark, 0.1, 0.42, 0.5, x + s, 0.21, -8.5); colliders.push(solid(x, -8.5, 2.6, 0.6, 0.5)); }
      k.box(M('#4d2430', 0.95), 3, 0.02, 9, 0, 0.012, -8);
    }
    // Ways out
    const glow = lit('#ffdca4', 1.1), exitTex = new THREE.MeshBasicMaterial({ map: paint(256, 96, (g) => { g.fillStyle = '#0c5a3a'; g.fillRect(0, 0, 256, 96); g.font = '800 62px system-ui'; g.fillStyle = '#d9ffe9'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('EXIT', 128, 52); }) });
    k.box(dark, 2.5, 3, 0.1, e0.x, 1.5, e0.z - 0.76); for (const s of [-0.55, 0.55]) k.box(glow, 0.98, 2.7, 0.04, e0.x + s, 1.45, e0.z - 0.7);
    const e1 = lv.exits.side;
    k.box(dark, 0.1, 2.5, 2.1, e1.x + 0.76, 1.25, e1.z); for (const s of [-0.48, 0.48]) k.box(steel, 0.05, 2.3, 0.9, e1.x + 0.7, 1.2, e1.z + s);
    k.box(trim, 0.08, 0.06, 1.5, e1.x + 0.64, 1.05, e1.z);
    for (const [x, z, ry] of [[e0.x, e0.z - 0.72, 0], [e1.x + 0.66, e1.z, -Math.PI / 2]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.34), exitTex); m.position.set(x, ry ? 2.85 : 3.35, z); m.rotation.y = ry; group.add(m); }

    // ----- Doors -----
    const doors: Set3D['doors'] = [];
    for (const d of lv.doors) {
      const wide = d.w >= d.d, long = Math.max(d.w, d.d), leaf = new THREE.Group(), q = new Kit(), vault = d.kind === 'vault', h = vault ? 3 : 2.6;
      k.box(wall, d.w, H - h, d.d, d.x, h + (H - h) / 2, d.z);
      k.box(steel, wide ? long : 0.7, 0.14, wide ? 0.7 : long, d.x, h - 0.02, d.z);
      for (const s of [-1, 1]) k.box(steel, wide ? 0.12 : 0.74, h, wide ? 0.74 : 0.12, d.x + (wide ? s * (long / 2 - 0.04) : 0), h / 2, d.z + (wide ? 0 : s * (long / 2 - 0.04)));
      let lamp: THREE.MeshBasicMaterial | null = null, drill: THREE.Group | null = null;
      if (vault) { // hung on one side, faces whoever is trying to get in
        const off = long / 2;
        q.box(steel, long - 0.1, h - 0.1, 0.42, off, h / 2, 0);
        q.box(M('#5f666e', 0.45, 0.35), long - 0.5, h - 0.5, 0.06, off, h / 2, -0.23);
        q.into(leaf);
        const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.78, 0.14, 40), M('#a7aeb4', 0.28, 0.4)), wheel = new THREE.Group();
        plate.rotation.x = Math.PI / 2; plate.position.set(off, 1.5, -0.3);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.035, 10, 32), trim);
        wheel.add(ring);
        for (let i = 0; i < 5; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.84, 8), trim); b.rotation.z = (i / 5) * Math.PI; wheel.add(b); }
        wheel.position.set(off, 1.5, -0.44);
        leaf.add(plate, wheel);
        for (let i = 0; i < 10; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.1, 10), steel); b.rotation.x = Math.PI / 2; b.position.set(off + Math.cos((i / 10) * Math.PI * 2) * 0.62, 1.5 + Math.sin((i / 10) * Math.PI * 2) * 0.62, -0.38); leaf.add(b); }
        drill = new THREE.Group();
        const dq = new Kit(), orange = M('#d9762b', 0.5);
        dq.box(orange, 0.3, 0.34, 0.5, 0, 1.12, -0.95); dq.box(dark, 0.36, 0.06, 0.56, 0, 0.92, -0.95); dq.box(dark, 0.05, 0.92, 0.05, -0.16, 0.46, -1.1); dq.box(dark, 0.05, 0.92, 0.05, 0.16, 0.46, -1.1); dq.box(dark, 0.05, 0.92, 0.05, 0, 0.46, -0.75);
        dq.into(drill);
        const bit = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.035, 0.42, 10), steel); bit.rotation.x = Math.PI / 2; bit.position.set(0, 1.12, -0.52);
        const spark = new THREE.Mesh(new THREE.OctahedronGeometry(0.09), new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 4, 1.4) })); spark.position.set(0, 1.12, -0.32); spark.name = 'spark';
        drill.add(bit, spark);
        drill.position.set(d.x, 0, d.z); drill.rotation.y = wide ? 0 : Math.PI / 2;
        drill.visible = false;
        group.add(drill);
        leaf.rotation.y = wide ? 0 : Math.PI / 2;
        leaf.position.set(d.x - (wide ? off : 0), 0, d.z + (wide ? 0 : off));
      } else if (d.kind === 'cell') {
        const bar = M('#4b5358', 0.4, 0.5);
        for (let i = 0; i < 12; i++) q.cyl(bar, 0.024, 0.024, h - 0.1, -long / 2 + 0.12 + i * ((long - 0.24) / 11), h / 2, 0, 8);
        for (const y of [0.1, 1.05, h - 0.12]) q.box(bar, long - 0.12, 0.08, 0.08, 0, y, 0);
        q.box(steel, 0.24, 0.34, 0.14, long / 2 - 0.26, 1.15, 0);
        q.into(leaf);
        leaf.position.set(d.x, 0, d.z);
      } else {
        const col = M(id === 'bank' ? '#6b4a32' : '#4a4f57', 0.5, 0.15);
        q.box(col, wide ? long - 0.14 : 0.12, h - 0.08, wide ? 0.12 : long - 0.14, 0, h / 2, 0);
        for (const s of [-1, 1]) q.box(M('#8f979e', 0.35, 0.3), wide ? long - 0.5 : 0.03, 0.1, wide ? 0.03 : long - 0.5, wide ? 0 : s * 0.075, 1.05, wide ? s * 0.075 : 0);
        q.into(leaf);
        leaf.position.set(d.x, 0, d.z);
        lamp = lit('#ff3a30', 1.6);
        for (const s of [-1, 1]) { // the keypad, on both sides
          const x = d.x + (wide ? long / 2 + 0.32 : s * 0.56), z = d.z + (wide ? s * 0.56 : long / 2 + 0.32);
          k.box(dark, wide ? 0.22 : 0.06, 0.34, wide ? 0.06 : 0.22, x, 1.35, z); k.box(lamp, wide ? 0.14 : 0.07, 0.06, wide ? 0.07 : 0.14, x, 1.46, z);
        }
      }
      group.add(leaf);
      const slide = wide ? new THREE.Vector3(-(long - 0.12), 0, 0) : new THREE.Vector3(0, 0, -(long - 0.12));
      doors.push({ leaf, lamp, drill, box: solid(d.x, d.z, wide ? d.w : 0.7, wide ? 0.7 : d.d, H), at: 0, slide, swing: leaf.rotation.y });
    }

    // ----- What you came for -----
    const crystal = new THREE.MeshStandardMaterial({ color: '#cfe6ea', transparent: true, opacity: 0.2, roughness: 0.05, metalness: 0.1, depthWrite: false });
    const notes = M('#7fa37a', 0.85), band = M('#e9dcb4', 0.8), gold = M('#e0ad3c', 0.3, 0.45, '#8a5a10', 0.35), velvet = M('#3a1f2e', 0.95);
    const gems = ['#ff4b5f', '#3ad0a5', '#4f8bff', '#f2f6ff', '#b45cff'].map((c) => M(c, 0.12, 0.1, c, 0.35));
    const loot = lv.loot.map((l, n): Set3D['loot'][number] => {
      const root = new THREE.Group(), q = new Kit(), prize: THREE.Object3D[] = [];
      let glass: THREE.Object3D | null = null;
      const stand = (h: number, m = dado): void => { q.box(m, 0.9, h, 0.9, 0, h / 2, 0); q.box(trim, 0.96, 0.05, 0.96, 0, h, 0); };
      const pack = (f: (p: Kit) => void): THREE.Group => { const g = new THREE.Group(), p = new Kit(); f(p); p.into(g); prize.push(g); return g; };
      if (l.kind === 'case') {
        stand(0.95);
        glass = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.6, 0.88), crystal); glass.position.y = 1.28; glass.renderOrder = 3;
        q.box(velvet, 0.8, 0.03, 0.8, 0, 0.99, 0);
        if (id === 'jeweller') {
          const g = new THREE.Group();
          const bust = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.17, 0.3, 14), velvet); bust.position.y = 1.15;
          const neck = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.013, 8, 28), gold); neck.position.y = 1.2; neck.rotation.x = 1.15;
          const drop = new THREE.Mesh(new THREE.OctahedronGeometry(0.045), gems[n % 5]); drop.position.set(0, 1.13, -0.15);
          const g2 = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 8, 20), gold); g2.position.set(0.27, 1.04, 0.1); const s2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.03), gems[(n + 2) % 5]); s2.position.set(0.27, 1.11, 0.1);
          g.add(bust, neck, drop, g2, s2); g.rotation.y = 0; prize.push(g);
        } else { // pots, heads and other people's grandmothers' plates
          const pts = [[0.02, 0], [0.12, 0.02], [0.19, 0.14], [0.17, 0.27], [0.07, 0.36], [0.1, 0.42]].map(([a, b]) => new THREE.Vector2(a * (0.8 + (n % 3) * 0.2), b));
          const pot = new THREE.Mesh(new THREE.LatheGeometry(pts, 24), M(['#b5633c', '#3f6f7a', '#d8c08a', '#4a3a63'][n % 4], 0.45)); pot.position.y = 1.01; (pot.material as THREE.Material).side = THREE.DoubleSide;
          prize.push(pot);
        }
      } else if (l.kind === 'cash') {
        q.box(steel, 0.86, 0.06, 0.7, 0, 0.72, 0); q.box(steel, 0.86, 0.05, 0.7, 0, 0.3, 0); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) q.box(dark, 0.05, 0.72, 0.05, a * 0.4, 0.36, b * 0.32);
        pack((p) => { for (let i = 0; i < 24; i++) { const x = -0.28 + (i % 4) * 0.19, z = -0.18 + Math.floor((i % 12) / 4) * 0.18, y = 0.8 + Math.floor(i / 12) * 0.1; p.box(notes, 0.17, 0.09, 0.15, x, y, z); p.box(band, 0.05, 0.095, 0.155, x, y, z); } });
      } else if (l.kind === 'gold') {
        q.box(wood, 0.9, 0.16, 0.9, 0, 0.08, 0);
        pack((p) => { for (let y = 0; y < 4; y++) for (let i = 0; i < 4 - (y > 2 ? 1 : 0); i++) for (let j = 0; j < 2; j++) p.box(gold, 0.18, 0.09, 0.38, -0.3 + i * 0.2 + (y > 2 ? 0.1 : 0), 0.21 + y * 0.1, -0.2 + j * 0.4); });
      } else if (l.kind === 'art') {
        q.box(dado, 1, 0.12, 0.5, 0, 0.06, 0); q.box(M('#e6ddc8', 0.9), 0.96, 2.2, 0.16, 0, 1.2, 0);
        const g = new THREE.Group(), tex = painting(n + 2);
        for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.02, 0.05), trim), p = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.88), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65 })); f.position.set(0, 1.55, s * 0.1); p.position.set(0, 1.55, s * 0.13); if (s < 0) p.rotation.y = Math.PI; g.add(f, p); }
        prize.push(g);
      } else if (l.kind === 'locker') {
        for (const y of [0.1, 0.62, 1.14]) q.box(steel, 0.92, 0.04, 0.6, 0, y, 0);
        for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) q.box(dark, 0.05, 1.7, 0.05, a * 0.44, 0.85, b * 0.28);
        const card = M('#b08a5a', 0.9); q.box(card, 0.5, 0.34, 0.42, -0.15, 0.3, 0); q.box(card, 0.4, 0.3, 0.4, 0.2, 0.8, 0);
        pack((p) => { p.box(M('#d9c48f', 0.8), 0.56, 0.3, 0.38, 0, 1.31, 0); p.box(M('#c23b31', 0.8), 0.57, 0.05, 0.39, 0, 1.33, 0); });
      } else if (l.kind === 'jewels') {
        stand(0.8, dark); q.box(velvet, 0.7, 0.05, 0.7, 0, 0.84, 0);
        const g = new THREE.Group(), r = seeded(n * 31 + 5);
        for (let i = 0; i < 26; i++) { const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.035 + r() * 0.035), gems[i % 5]), a = r() * 6.28, d = r() * 0.24; m.position.set(Math.cos(a) * d, 0.89 + (0.24 - d) * 0.45, Math.sin(a) * d); m.rotation.set(r() * 3, r() * 3, 0); g.add(m); }
        prize.push(g);
      } else {
        q.cyl(white, 0.38, 0.46, 1, 0, 0.5, 0, 28); q.cyl(trim, 0.42, 0.42, 0.06, 0, 1.02, 0, 28);
        const star = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 0), new THREE.MeshStandardMaterial({ color: '#ffb03a', roughness: 0.08, metalness: 0.1, emissive: '#ff7a1c', emissiveIntensity: 1.5, flatShading: true })); star.position.y = 1.36; star.name = 'star';
        prize.push(star);
        lights.push({ pos: new THREE.Vector3(origin.x + l.x, 1.7, origin.z + l.z), color: new THREE.Color('#ff9a3c'), intensity: 9, distance: 7, decay: 1.6, night: false });
      }
      q.into(root);
      for (const p of prize) root.add(p);
      if (glass) root.add(glass);
      root.position.set(l.x, 0, l.z);
      group.add(root);
      colliders.push(solid(l.x, l.z, 0.9, l.kind === 'art' ? 0.6 : 0.9, l.kind === 'art' ? 2.3 : 1.15));
      return { root, prize, glass };
    });

    // ----- Things that watch -----
    const cams = lv.cams.map((c) => {
      const head = new THREE.Group(), led = lit('#ff2a22', 2.2), q = new Kit();
      q.box(white, 0.17, 0.15, 0.36, 0, 0, 0.06); q.box(dark, 0.13, 0.11, 0.05, 0, 0, 0.26);
      q.into(head);
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), led); l.position.set(0.05, 0.09, 0.22); head.add(l);
      head.position.set(c.x, 3.1, c.z); head.rotation.order = 'YXZ'; head.rotation.x = 0.42;
      k.cyl(dark, 0.025, 0.025, H - 3.15, c.x, 3.15 + (H - 3.15) / 2, c.z, 8);
      group.add(head);
      return { head, led };
    });
    const beam = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.25, 0.2), transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false });
    const lasers = lv.lasers.map((l) => {
      const g = new THREE.Group(), w = l.x1 - l.x0;
      for (const y of [0.35, 0.95, 1.55]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.018, 0.018), beam); m.position.set((l.x0 + l.x1) / 2, y, l.z); g.add(m); }
      for (const x of [l.x0 + 0.05, l.x1 - 0.05]) k.box(dark, 0.1, 1.8, 0.14, x, 0.9, l.z);
      group.add(g);
      return g;
    });
    let power: THREE.MeshBasicMaterial | null = null;
    if (lv.power) {
      power = lit('#ff3a30', 1.8);
      const x = lv.power.x - 0.4, z = lv.power.z;
      k.box(M('#8a9198', 0.5, 0.3), 0.2, 1.1, 0.8, x, 1.45, z); k.box(dark, 0.02, 0.9, 0.02, x + 0.11, 1.45, z); k.box(power, 0.03, 0.09, 0.09, x + 0.11, 1.82, z + 0.26); k.cyl(steel, 0.03, 0.03, H - 2, x, 2 + (H - 2) / 2, z, 8);
    }
    k.into(group);

    const marks = new Map<NoteId, THREE.Mesh>();
    for (const n of lv.notes) { const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.15), lit('#ffd27a', 1.5)); m.position.set(n.x, 1.9, n.z); m.visible = false; group.add(m); marks.set(n.id, m); }
    const cones: Cone[] = [];
    for (let i = 0; i < lv.rounds.length + lv.cams.length; i++) {
      const pos = new Float32Array((RAYS + 2) * 3), geo = new THREE.BufferGeometry(), idx: number[] = [];
      for (let q = 1; q <= RAYS; q++) idx.push(0, q, q + 1);
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      mesh.frustumCulled = false; mesh.position.y = 0.045; mesh.renderOrder = 2; mesh.visible = false;
      group.add(mesh);
      cones.push({ mesh, pos });
    }
    const guards = lv.rounds.map((_, i) => this.actor(group, 40 + i * 7 + id.length, st.guard));
    const folk = lv.folk.map((f, i) => {
      const h = buildHuman(60 + i * 5 + id.length, false, f.staff ? { jacket: st.dado, pants: '#23242a' } : undefined);
      h.group.position.set(f.x, 0.02, f.z); h.group.rotation.y = f.yaw; group.add(h.group);
      return { h, staff: f.staff, yaw: f.yaw, phase: i * 1.7 };
    });
    const solids = new Solids();
    solids.box(origin.x, origin.z, W + 4, D + 4, -0.2, 0);
    const d: InteriorDef = {
      id: `heist:${id}`, name: def.name, kind: 'heist', group, origin,
      bounds: { minX: origin.x - W / 2 + 1, maxX: origin.x + W / 2 - 1, minZ: origin.z - D / 2 + 1, maxZ: origin.z + D / 2 - 1 },
      spawn: new THREE.Vector3(origin.x + e0.x, 0.02, origin.z + e0.z), exitPos: new THREE.Vector3(origin.x + e0.x, 0.02, origin.z + e0.z),
      colliders, solids, npcs: [], spots: [], hemi: 0.8, music: null, cast: [],
    };
    return { def: d, level: lv, lights, base: lights.map((l) => l.intensity), loot, doors, cams, lasers, power, guards, cones, folk, marks, panels };
  }

  private actor(root: THREE.Object3D, idx: number, wear: Uniform): Actor {
    const h = buildHuman(idx, false, wear), gun = buildGun('sidewinder');
    h.group.rotation.order = 'YXZ';
    gunArm(h).add(gun);
    gun.visible = false;
    h.group.visible = false;
    root.add(h.group);
    return { h, gun, phase: idx * 1.31 };
  }

  /** Set the room for a visit (just looking) or for the job. `side`: which door you come through. */
  begin(id: HeistId, mode: 'case' | 'job', plan: Plan | null, open: boolean, night: boolean, found: NoteId[]): { x: number; z: number; yaw: number } {
    const s = (this.cur = this.sets.get(id)!), side = mode === 'job' && plan?.approach === 'quiet', e = s.level.exits[side ? 'side' : 'front'];
    this.mode = mode;
    this.sim = new HeistSim(plan ?? { ...newPlan(id), approach: 'quiet' }, Math.random, found);
    this.crouch = side;
    this.found = found;
    this.night = night && mode === 'job';
    this.wasF = this.host.key('KeyF');
    this.alarmT = this.drillT = this.punchT = 0;
    this.time = 0;
    const hall = side ? null : open;
    s.folk.forEach((f) => { f.h.group.visible = !!hall; f.h.group.rotation.set(0, f.yaw, 0); f.h.group.position.y = 0.02; });
    s.loot.forEach((l) => { for (const p of l.prize) p.visible = true; if (l.glass) l.glass.visible = true; });
    s.doors.forEach((d) => { d.at = 0; if (d.drill) d.drill.visible = false; });
    for (const [n, m] of s.marks) m.visible = mode === 'case' && !found.includes(n);
    s.lights.forEach((l, i) => { l.intensity = s.base[i] * (this.night ? 0.42 : 1); });
    s.panels.color.set(STYLE[id].lamp).multiplyScalar(this.night ? 0.3 : 1.15);
    s.def.hemi = this.night ? 0.8 : 0.72;
    for (const c of this.cops) c.h.group.visible = false;
    if (this.ally) this.ally.h.group.visible = false;
    const o = s.def.origin;
    // Start a little way in, so there is room behind you. The jeweller's side door opens onto a narrow passage: face along it.
    if (s.level.start && mode === 'job') {
      this.last = { x: o.x + s.level.start.x, z: o.z + s.level.start.z };
      this.syncDoors(1);
      return { ...this.last, yaw: 0 };
    }
    const step = side ? (id === 'jeweller' ? 0 : 1.6) : 2;
    this.last = { x: o.x + e.x + e.nx * step, z: o.z + e.z + e.nz * step };
    this.syncDoors(1);
    return { ...this.last, yaw: side && id === 'jeweller' ? Math.PI : Math.atan2(e.nx, e.nz) };
  }

  end(): void {
    if (this.cur) for (const d of this.cur.doors) this.wall(d.box, false);
    this.mode = null;
    this.sim = null;
    this.cur = null;
    this.crouch = false;
  }

  private wall(b: THREE.Box3, on: boolean): void {
    for (const l of [this.host.colliders, ...(this.cur ? [this.cur.def.colliders] : [])]) { // the city's list, and the room's own
      const i = l.indexOf(b);
      if (on && i < 0) l.push(b); else if (!on && i >= 0) l.splice(i, 1);
    }
  }

  // ---------- What the player can do ----------
  /** Q, or a click with empty hands. Returns the way to face, or null if there is nobody there. */
  punch(yaw: number): number | null {
    if (!this.sim || this.mode !== 'job' || this.punchT > 0) return null;
    this.punchT = 0.3;
    const a = this.sim.punch({ ...this.me, yaw }, Math.random() < 0.3);
    playSfx(a ? 'punch' : 'whoosh');
    if (!a) return yaw;
    this.host.shake(0.05);
    const to = Math.atan2(a.x - this.me.x, a.z - this.me.z);
    this.blows.set(a, { by: 'blow', part: 'head', yaw: to, force: 1.4, dead: false, facing: a.yaw });
    return to;
  }

  shoot(o: THREE.Vector3, d: THREE.Vector3, minT: number, range: number, dmg: number, muzzle: THREE.Vector3, tip?: THREE.Object3D | null, quiet = false): void {
    const s = this.sim, at = this.cur?.def.origin;
    if (!s || !at) return;
    const wall = this.host.wallAt(o, d, range + minT), flat = d.x * d.x + d.z * d.z || 1e-6;
    let best: Agent | null = null, bt = wall, by = 0;
    for (const a of s.agents) {
      if (a.state === 'down' || a.role === 'ally') continue;
      const x = at.x + a.x, z = at.z + a.z, t = ((x - o.x) * d.x + (z - o.z) * d.z) / flat;
      if (t < minT || t > bt) continue;
      const y = o.y + d.y * t;
      if (y < 0.1 || y > 2.05 || Math.hypot(o.x + d.x * t - x, o.z + d.z * t - z) > 0.42) continue;
      best = a; bt = t; by = y;
    }
    this.fx.shot(muzzle, o.clone().addScaledVector(d, bt), !best && bt < range + minT - 0.5, quiet, tip);
    if (best) {
      const yaw = Math.atan2(d.x, d.z), off = (o.x + d.x * bt - at.x - best.x) * Math.cos(yaw) - (o.z + d.z * bt - at.z - best.z) * Math.sin(yaw);
      const part = spotHit(by, -off, Math.cos(best.yaw - yaw) > 0);
      this.blows.set(best, { by: 'shot', part, yaw, force: Math.min(2, dmg / 26), dead: true, facing: best.yaw });
      s.hurt(best, dmg * falloff(bt - minT, range) * (part === 'head' ? 1.8 : 1));
    }
  }
  /** What last landed on each of them. */
  private blows = new WeakMap<Agent, Blow>();
  gunfire(quiet: boolean): void { this.sim?.gunshot(this.me, quiet); }

  /** Keeps you from walking through people. */
  contact(x: number, z: number): { x: number; z: number } | null {
    const s = this.sim, o = this.cur?.def.origin;
    if (!s || !o) return null;
    let ox = 0, oz = 0;
    const add = (px: number, pz: number): void => { const dx = x - o.x - px, dz = z - o.z - pz, d = Math.hypot(dx, dz); if (d < 0.6 && d > 1e-3) { ox += (dx / d) * (0.6 - d); oz += (dz / d) * (0.6 - d); } };
    for (const a of s.agents) if (a.state !== 'down') add(a.x, a.z);
    for (const f of this.cur!.folk) if (f.h.group.visible) add(f.h.group.position.x, f.h.group.position.z);
    return ox || oz ? { x: ox, z: oz } : null;
  }

  /** What E does here. */
  prompt(): { label: string; target: string } | null {
    const s = this.sim;
    if (!s || !this.cur) return null;
    if (this.mode === 'case') {
      const n = s.level.notes.find((q) => !this.found.includes(q.id) && Math.hypot(q.x - this.me.x, q.z - this.me.z) < 2);
      if (n) return { label: `Press E — ${n.label}`, target: `note:${n.id}` };
      const e = s.level.exits.front;
      return Math.hypot(e.x - this.me.x, e.z - this.me.z) < 1.9 ? { label: 'Press E — Leave', target: 'leave:front' } : null;
    }
    const e = s.exitAt(this.me);
    if (e && s.plan.id === 'prison') return { label: `Press E — ${e.id === 'front' ? 'Out through the front desk' : 'Out through the laundry'}`, target: `leave:${e.id}` };
    if (e) return { label: `Press E — ${e.id === 'front' ? 'Leave by the front' : 'Leave by the side door'}${s.haul ? ` with $${s.haul.toLocaleString()}` : ' with nothing'}`, target: `leave:${e.id}` };
    return null;
  }
  note(id: NoteId): void {
    this.found.push(id);
    const m = this.cur?.marks.get(id);
    if (m) m.visible = false;
    playSfx('bell');
    this.onNote(id);
  }

  // ---------- Every frame ----------
  update(dt: number): void {
    this.fx.update(dt);
    const s = this.sim, c = this.cur;
    if (!s || !c) return;
    this.time += dt;
    this.punchT = Math.max(0, this.punchT - dt);
    const p = this.host.player(), v = Math.hypot(p.x - this.last.x, p.z - this.last.z) / Math.max(dt, 1e-3), free = this.host.free();
    this.last = { x: p.x, z: p.z };
    this.me = { x: p.x - c.def.origin.x, z: p.z - c.def.origin.z, yaw: p.yaw, moving: v > 0.6, sprint: v > 7, sneak: this.crouch };
    if (free) {
      s.tick(dt, this.mode === 'case' ? { ...this.me, x: 9999, z: 9999, moving: false } : this.me);
      if (this.mode === 'job') { const f = this.host.key('KeyF'); s.use(dt, this.me, f, f && !this.wasF); this.wasF = f; }
    }
    const ev = s.events;
    s.events = [];
    for (const e of ev) { this.show(e); this.onEvent(e); if (!this.sim) return; }
    this.syncDoors(dt);
    this.syncThings(dt);
    this.syncPeople(dt);
  }

  private show(e: HeistEvent): void {
    const c = this.cur!, o = c.def.origin;
    if (e.type === 'shot') {
      const f = e.from, from = new THREE.Vector3(o.x + f.x + Math.sin(f.yaw) * 0.6, 1.42, o.z + f.z + Math.cos(f.yaw) * 0.6);
      this.fx.shot(from, new THREE.Vector3(o.x + e.tx, 1.1 + Math.random() * 0.5, o.z + e.tz), !e.hit);
      if (e.hit) this.host.felt?.(f.yaw, 1);
      playSfx('shot');
    } else if (e.type === 'loot') {
      const l = c.loot[e.loot.id];
      for (const p of l.prize) p.visible = false;
      if (l.glass && this.sim!.alarm) l.glass.visible = false;
      playSfx('coin');
    } else if (e.type === 'glass') playSfx('glass');
    else if (e.type === 'pin') { playSfx(e.ok ? 'pin' : 'error'); if (!e.ok) this.host.shake(0.03); }
    else if (e.type === 'door') playSfx(e.door.kind === 'vault' ? 'clang' : 'door');
    else if (e.type === 'power') playSfx('clang');
    else if (e.type === 'jam') playSfx('error');
    else if (e.type === 'beep') playSfx('beep');
    else if (e.type === 'down') playSfx('punch');
    else if (e.type === 'breach') { playSfx('crash'); this.host.shake(0.25); }
  }

  private syncDoors(dt: number): void {
    const s = this.sim!, c = this.cur!;
    s.doors.forEach((d: Door, i) => {
      const q = c.doors[i], open = !s.shut(d);
      q.at += ((open ? 1 : 0) - q.at) * Math.min(1, dt * (d.kind === 'vault' ? 1.6 : 7));
      if (d.kind === 'vault') q.leaf.rotation.y = q.swing + q.at * 1.75;
      else { q.leaf.position.set(d.x + q.slide.x * q.at, 0, d.z + q.slide.z * q.at); q.lamp?.color.set(open ? '#38f08a' : '#ff3a30').multiplyScalar(1.6); }
      this.wall(q.box, !open || (this.mode === 'case' && !d.open));
      if (q.drill) {
        q.drill.visible = d.drill !== 'none';
        const sp = q.drill.getObjectByName('spark')!;
        sp.visible = d.drill === 'on' && Math.random() < 0.7;
        sp.scale.setScalar(0.5 + Math.random());
        if (d.drill === 'on') { q.drill.position.x = d.x + (Math.random() - 0.5) * 0.012; if ((this.drillT -= dt) <= 0) { this.drillT = 0.46; playSfx('drill'); } }
      }
    });
  }

  private syncThings(dt: number): void {
    const s = this.sim!, c = this.cur!, t = this.time;
    s.cams.forEach((q, i) => {
      c.cams[i].head.rotation.y = q.now;
      c.cams[i].led.color.set(q.blind ? '#2a2a2a' : q.sus > 0.05 ? '#ffb02a' : '#ff2a22').multiplyScalar(q.blind ? 1 : 2.2);
    });
    c.lasers.forEach((g, i) => { g.visible = s.laserOn(i); });
    c.power?.color.set(s.power ? '#ff3a30' : '#38f08a').multiplyScalar(1.8);
    for (const m of c.marks.values()) if (m.visible) { m.rotation.y = t * 1.6; m.position.y = 1.9 + Math.sin(t * 2.4) * 0.07; }
    for (const l of c.loot) { const star = l.root.getObjectByName('star'); if (star) star.rotation.y = t * 0.5; }
    // What each guard and camera can see, drawn on the floor
    const show = this.mode === 'job' && !s.alarm;
    const fan = (n: number, x: number, z: number, yaw: number, range: number, cone: number, sus: number, on: boolean): void => {
      const q = c.cones[n];
      q.mesh.visible = on;
      if (!on) return;
      q.pos[0] = x; q.pos[2] = z;
      for (let i = 0; i <= RAYS; i++) { const a = yaw - cone + (i / RAYS) * cone * 2, d = s.sight(x, z, a, range); q.pos[3 + i * 3] = x + Math.sin(a) * d; q.pos[5 + i * 3] = z + Math.cos(a) * d; }
      q.mesh.geometry.getAttribute('position').needsUpdate = true;
      const m = q.mesh.material as THREE.MeshBasicMaterial;
      m.color.set('#ffd27a').lerp(new THREE.Color('#ff2f2f'), Math.min(1, sus * 1.4));
      m.opacity = 0.2 + sus * 0.2;
    };
    const guards = s.agents.filter((a) => a.role === 'guard');
    guards.forEach((a, i) => fan(i, a.x, a.z, a.yaw, GUARD_SEES, GUARD_CONE, a.sus, show && a.state !== 'down'));
    s.cams.forEach((q, i) => fan(guards.length + i, q.x, q.z, q.now, CAM_SEES, CAM_CONE, q.sus, show && !q.blind));
    if (s.alarm) {
      if ((this.alarmT -= dt) <= 0) { this.alarmT = 1.05; playSfx('alarm'); }
      const red = 0.5 + 0.5 * Math.sin(t * 6), day = this.night ? 0.5 : 0.8;
      c.lights.forEach((l, i) => { l.color.set(STYLE[s.plan.id].lamp).lerp(new THREE.Color('#ff2a1c'), red * 0.75); l.intensity = c.base[i] * day; });
    } else c.lights.forEach((l, i) => { l.color.set(i >= c.base.length - 1 && s.plan.id === 'museum' ? '#ff9a3c' : STYLE[s.plan.id].lamp); });
  }

  private syncPeople(dt: number): void {
    const s = this.sim!, c = this.cur!;
    let cop = 0;
    const copActor = (n: number): Actor => { let a = this.cops[n]; if (!a) { a = this.actor(c.def.group, 90 + n * 3, COP); this.cops.push(a); } if (a.h.group.parent !== c.def.group) c.def.group.add(a.h.group); return a; };
    let g = 0;
    for (const a of s.agents) {
      let q: Actor;
      if (a.role === 'guard') q = c.guards[g++];
      else if (a.role === 'cop') {
        const n = cop++;
        if (n >= 8 && a.state === 'down') continue;
        q = copActor(n);
      } else {
        this.ally ??= this.actor(c.def.group, member(s.plan, 'muscle')?.good ? 33 : 21, { jacket: '#2a2320', pants: '#1c1c20' });
        if (this.ally.h.group.parent !== c.def.group) c.def.group.add(this.ally.h.group);
        q = this.ally;
      }
      this.pose(q, a, dt);
    }
    for (let i = g; i < c.guards.length; i++) c.guards[i].h.group.visible = false;
    for (let i = cop; i < this.cops.length; i++) this.cops[i].h.group.visible = false;
    if (this.ally && !s.agents.some((a) => a.role === 'ally')) this.ally.h.group.visible = false;
    for (const f of c.folk) {
      if (!f.h.group.visible) continue;
      const t = this.time + f.phase;
      if (s.alarm) { // on their knees, hands up
        const low = (m: THREE.Object3D, r: number): void => { const l = m.userData.lower as THREE.Object3D | undefined; if (l) l.rotation.x = r; };
        f.h.group.position.y = -0.4;
        f.h.leftLeg.rotation.x = f.h.rightLeg.rotation.x = 0.1; low(f.h.leftLeg, 1.5); low(f.h.rightLeg, 1.5);
        f.h.leftArm.rotation.x = f.h.rightArm.rotation.x = -2.6 + Math.sin(t * 7) * 0.03; low(f.h.leftArm, -0.9); low(f.h.rightArm, -0.9);
      } else {
        this.host.gait(f.h, Math.sin(t * 0.8) * 0.05);
        f.h.group.rotation.y = f.yaw + Math.sin(t * 0.35) * 0.35;
      }
    }
  }

  private pose(q: Actor, a: Agent, dt: number): void {
    const { h, gun } = q, t = this.time + q.phase;
    h.group.visible = true;
    if (a.state === 'down' && this.host.bodies) {
      if (!q.flat) {
        q.flat = true; h.group.position.set(a.x, 0.02, a.z); h.group.rotation.set(0, a.yaw, 0);
        q.doll = this.host.bodies.drop(h, this.blows.get(a) ?? { by: 'blow', part: 'head', yaw: a.yaw + Math.PI, force: 1.4, dead: false, facing: a.yaw });
      }
      if (q.doll) {
        const o = this.cur!.def.origin; q.doll.hips(HIPS); a.x = HIPS.x - o.x; a.z = HIPS.z - o.z;
        h.group.position.set(a.x, 0.02, a.z); h.group.rotation.set(0, a.yaw, 0); q.doll.write(); gun.visible = a.role !== 'guard';
        return;
      }
    } else if (q.flat) { q.flat = false; q.doll = null; this.host.bodies?.release(h); unwind(h); h.group.rotation.set(0, a.yaw, 0); }
    h.group.position.set(a.x, a.state === 'down' ? 0.17 : 0.02, a.z);
    h.group.rotation.y = a.yaw;
    h.group.rotation.x += ((a.state === 'down' ? -Math.PI / 2 : a.stagger > 0 ? -0.14 : 0) - h.group.rotation.x) * Math.min(1, dt * 8);
    const run = a.speed > 3;
    this.host.gait(h, a.speed > 0.2 ? Math.sin(t * (run ? 11 : 6.6)) * (run ? 0.6 : 0.4) : Math.sin(t * 0.9) * 0.03);
    letGo(h);
    gun.visible = a.state === 'fight' || (a.state === 'down' && a.role !== 'guard');
    if (a.state === 'fight') aimPose(h, a.swing > 0 ? 1 : 0);
    else if (a.state === 'call') { // radio to the mouth
      const l = h.rightArm.userData.lower as THREE.Object3D | undefined;
      h.rightArm.rotation.x = -0.95; if (l) l.rotation.x = -2.1;
      fist(h.rightArm, 1);
    } else if (a.state === 'look') { h.leftArm.rotation.x = -0.3; h.rightArm.rotation.x = -0.35; }
  }

  crew(): THREE.Object3D[] { return this.cur ? [...[...this.cur.guards, ...this.cops, ...(this.ally ? [this.ally] : [])].map((a) => a.h.group), ...this.cur.cones.map((q) => q.mesh)] : []; }
  /** Used by the tests in the browser: what is in the bags. */
  bagged(): Loot[] { return this.sim?.loot.filter((l) => l.taken) ?? []; }
}
