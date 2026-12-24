import * as THREE from 'three';
import { BUOYS, COVE, FERRY_BERTH, GULL, PORT_PEOPLE, PORT_SPOTS, QUAY, SEA, WRECK, type OwnBoat, type PortPerson } from '../systems/port';
import { playSfx } from '../systems/audio';
import { Kit, SHAPES, Wake, buildBoat, lampMat, type BoatKind } from './boats';
import { createSignTexture } from './textures';
import { buildHuman, fist, type Human } from './humans';
import type { Solids } from './solids';

interface Craft {
  kind: BoatKind;
  g: THREE.Group;
  body: THREE.Object3D;
  x: number; z: number; yaw: number;
  v: number;
  slip: number;
  bobAt: number;
  wake: Wake | null;
  /** A loop to follow, for traffic. */
  path?: [number, number][];
  leg: number;
  cruise: number;
  police?: boolean;
}

interface Person { spec: PortPerson; h: Human; yaw: number; y: number }

const TINT: Record<BoatKind, string> = { skiff: '#2b6f8c', runabout: '#d0342c', trawler: '#1f4f86', yacht: '#1d3f66', sail: '#c8402f', ferry: '#1f7a68', tug: '#c8402f', cargo: '#23415f' };
/** Top speed m/s, push, how fast it turns, and how much it leans. */
const FEEL: Record<OwnBoat, { top: number; acc: number; turn: number; lean: number; draft: number }> = {
  skiff: { top: 9.5, acc: 5, turn: 1.15, lean: 0.1, draft: 0.3 },
  runabout: { top: 24, acc: 11, turn: 1.0, lean: 0.24, draft: 0.45 },
  sail: { top: 8.4, acc: 2.2, turn: 0.6, lean: 0.2, draft: 0.7 },
  trawler: { top: 10.5, acc: 3, turn: 0.52, lean: 0.07, draft: 1.0 },
  yacht: { top: 18, acc: 4.6, turn: 0.46, lean: 0.09, draft: 1.0 },
};

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const s01 = (t: number): number => { const v = clamp(t, 0, 1); return v * v * (3 - 2 * v); };
const turnTo = (a: number, b: number, k: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
const bump = (x: number, z: number): number => Math.sin(x * 0.11 + 1.3) * Math.cos(z * 0.13) + 0.5 * Math.sin(x * 0.27 + z * 0.21) + 0.25 * Math.sin(x * 0.61 - z * 0.53);

const gullHeight = (x: number, z: number): number => {
  const t = 1 - Math.hypot(x - GULL.x, z - GULL.z) / GULL.r + bump(x, z) * 0.02;
  return -1.3 + 2.3 * s01(t / 0.26) + (7.6 + bump(x, z) * 0.25) * s01((t - 0.27) / 0.38);
};
const coveHeight = (x: number, z: number): number => {
  const t = 1 - Math.hypot(x - COVE.x, z - COVE.z) / COVE.r + bump(x + 40, z) * 0.035;
  const h = -1.4 + 2.4 * s01(t / 0.26) + (6.4 + bump(x, z) * 1.0) * s01((t - 0.3) / 0.42);
  return h - 6 * s01((25 - Math.hypot(x - 590, z - 655)) / 12); // the little bay
};
const REEF = { x: WRECK.x - 15, z: WRECK.z + 9, r: 19 };
const reefHeight = (x: number, z: number): number => -1.3 + 2.1 * s01((1 - Math.hypot(x - REEF.x, z - REEF.z) / REEF.r + bump(x * 2, z * 2) * 0.06) / 0.5);

export interface PortHost {
  scene: THREE.Scene;
  solids: Solids;
  key: (code: string) => boolean;
  addLamp: (x: number, y: number, z: number, color: string, power: number, range: number) => void;
}

export type Afloat = 'ashore' | 'helm' | 'ferry';

/** The harbour: quay, marina, islands, everything that floats, and the boat you are steering. */
export class Port {
  readonly root = new THREE.Group();
  mode: Afloat = 'ashore';
  mine: (Craft & { kind: OwnBoat }) | null = null;
  readonly people: Person[] = [];
  /** Where the player stands while on a boat. */
  readonly stand = new THREE.Vector3();
  readonly standQ = new THREE.Quaternion();
  onBump: ((speed: number) => void) | null = null;
  onCrate: (() => void) | null = null;
  onFerry: ((where: 'island' | 'city') => void) | null = null;
  private far: { o: THREE.Object3D; x: number; z: number; r: number }[] = [];
  private traffic: Craft[] = [];
  private moored: Craft[] = [];
  private ferry!: Craft;
  private launch!: Craft;
  private buoys: { g: THREE.Group; x: number; z: number; p: number }[] = [];
  private crates: { g: THREE.Object3D; x: number; z: number }[] = [];
  private beam!: THREE.Group;
  private beamMat!: THREE.MeshBasicMaterial;
  private time = 0;
  private sea = 1;
  private throttle = 0;
  private bumpT = 0;
  private route: [number, number][] = [];
  private toIsland = true;
  ferryAt: 'city' | 'island' = 'city';
  /** Somebody is waiting on the bench. */
  joHere = false;
  private line!: THREE.Line;
  private rod!: THREE.Group;
  private float!: THREE.Group;
  private cast: { x: number; z: number; dip: number; yaw: number } | null = null;

  constructor(private host: PortHost) {
    host.scene.add(this.root);
    this.quay();
    this.marina();
    this.gullIsland();
    this.cove();
    this.wreck();
    this.afloat();
    this.staff();
    this.tackle();
  }

  private place(o: THREE.Object3D, x: number, z: number, r: number): void {
    this.root.add(o);
    this.far.push({ o, x, z, r });
  }

  private sign(title: string, sub: string, bg: string, fg: string, edge: string, w: number, x: number, y: number, z: number, ry = 0, parent: THREE.Object3D = this.root): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.375), new THREE.MeshStandardMaterial({ map: createSignTexture(title, sub, bg, fg, edge), roughness: 0.6 }));
    m.position.set(x, y, z);
    m.rotation.y = ry;
    parent.add(m);
    if (parent === this.root) this.far.push({ o: m, x, z, r: w });
    return m;
  }

  // ------------------------------------------------------------------ The quay
  private quay(): void {
    const S = this.host.solids, cx = (QUAY.x0 + QUAY.x1) / 2, cz = (QUAY.z0 + QUAY.z1) / 2, W = QUAY.x1 - QUAY.x0, D = QUAY.z1 - QUAY.z0;
    const k = new Kit(S);
    k.finish = 'ground';
    k.box(W, 3, D, cx, QUAY.y - 1.5, cz, '#8f9295');
    k.finish = 'dull';
    // Coping stones, painted edge, bollards, tyres and ladders
    k.box(W, 0.16, 0.7, cx, 0.58, QUAY.z1 - 0.35, '#b7b2a6');
    for (const x of [QUAY.x0 + 0.35, QUAY.x1 - 0.35]) k.box(0.7, 0.16, D - 1, x, 0.58, cz - 0.4, '#b7b2a6');
    k.box(W - 6, 0.012, 0.22, cx, 0.507, QUAY.z1 - 2.2, '#e0b52c', { air: true });
    for (let x = QUAY.x0 + 8; x < QUAY.x1; x += 13.4) {
      k.cyl(0.24, 0.3, 0.62, x, 0.95, QUAY.z1 - 0.9, '#23272d');
      k.cyl(0.36, 0.36, 0.12, x, 1.28, QUAY.z1 - 0.9, '#23272d', { air: true });
      k.ring(0.5, 0.2, x + 5, -0.02, QUAY.z1 + 0.18, '#15171a');
      for (const s of [0.24, -0.24]) k.rod([x + 8 + s, 0.75, QUAY.z1 + 0.08], [x + 8 + s, -0.9, QUAY.z1 + 0.08], 0.03, '#8b929c');
      for (let i = 0; i < 4; i++) k.rod([x + 7.76, 0.45 - i * 0.32, QUAY.z1 + 0.08], [x + 8.24, 0.45 - i * 0.32, QUAY.z1 + 0.08], 0.025, '#8b929c');
    }
    // Crane rails and lane markings
    for (const z of [213.4, 230.6]) k.box(104, 0.03, 0.3, 160, 0.515, z, '#5c626b', { air: true });
    for (let x = QUAY.x0 + 5; x < 240; x += 6) k.box(3, 0.012, 0.18, x, 0.507, 206.8, '#e9e9e4', { air: true });

    // Harbour office: white boarding, blue trim, a lookout on top
    const ox = 112, oz = 190;
    k.finish = 'paint';
    k.box(16, 6.6, 12, ox, 3.8, oz, '#eef0ec');
    for (let i = 0; i < 11; i++) for (const s of [1, -1]) k.box(16.06, 0.05, 0.05, ox, 0.9 + i * 0.58, oz + s * 6.02, '#cfd4d3', { air: true });
    k.box(17, 0.35, 13, ox, 7.25, oz, '#24476e', { air: true });
    k.box(16.3, 0.5, 12.3, ox, 0.75, oz, '#24476e', { air: true });
    k.box(6.4, 3.2, 6, ox - 2, 9, oz, '#eef0ec', { air: true }); k.box(6.5, 1.3, 6.1, ox - 2, 9.5, oz, '#0c1820', { part: 'glass', air: true }); k.box(7.6, 0.3, 7.2, ox - 2, 10.75, oz, '#24476e', { air: true });
    for (const x of [-5.6, 2.2, 5.8]) for (const y of [2.5, 5.5]) { k.box(1.9, 1.5, 0.08, ox + x, y, oz + 6.03, '#0c1820', { part: 'glass', air: true }); k.box(2.2, 0.12, 0.2, ox + x, y - 0.82, oz + 6.08, '#24476e', { air: true }); k.box(2.2, 0.12, 0.16, ox + x, y + 0.82, oz + 6.08, '#ffffff', { air: true }); }
    for (const s of [1, -1]) for (const z of [-3.4, 0, 3.4]) k.box(0.08, 1.5, 1.8, ox + s * 8.03, 5.5, oz + z, '#0c1820', { part: 'glass', air: true });
    k.box(1.5, 2.5, 0.12, ox - 1.8, 1.75, oz + 6.05, '#24476e', { air: true }); k.box(1.0, 1.0, 0.04, ox - 1.8, 2.2, oz + 6.13, '#0c1820', { part: 'glass', air: true });
    k.box(3, 0.14, 1.8, ox - 1.8, 3.3, oz + 6.9, '#24476e', { air: true });
    k.rod([ox - 2, 10.8, oz], [ox - 2, 17.5, oz], 0.07, '#e6ebf0'); k.rod([ox - 3.8, 15.5, oz], [ox - 0.2, 15.5, oz], 0.05, '#e6ebf0');
    for (let i = 0; i < 4; i++) k.box(0.04, 0.6, 0.9, ox - 2, 16.6 - i * 0.75, oz + 0.55, ['#d0342c', '#f2c430', '#2a5bd0', '#ffffff'][i], { air: true });
    this.sign('HARBOUR OFFICE', 'PORT OF AVERON · EST. 1911', '#17324f', '#ffffff', '#d8b45a', 5.6, ox + 4, 4.05, oz + 6.16);

    // Fish market: an open shed with ice, crates and the morning's catch
    const mx = 141, mz = 188;
    for (const x of [-10.4, -3.5, 3.5, 10.4]) for (const z of [-6.4, 6.4]) k.cyl(0.13, 0.13, 4.3, mx + x, 2.6, mz + z, '#2f6f63');
    k.profile([[-8, 4.7], [0, 6.7], [8, 4.7], [8, 4.95], [0, 6.95], [-8, 4.95]].map(([a, b]) => [a + mz, b] as [number, number]), 23.5, '#b04a35', 'dull', 0, mx);
    k.finish = 'dull';
    for (const [x, z, w] of [[0, 0, 9], [-7.6, 0, 4.6], [7.6, 0, 4.6]]) {
      k.box(w, 0.86, 1.5, mx + x, 0.93, mz + z, '#e4e8ea'); k.box(w - 0.2, 0.12, 1.3, mx + x, 1.4, mz + z, '#f4fbff', { air: true, rx: 0.06 });
      for (let i = 0; i < w * 3.4; i++) {
        const fx = mx + x - w / 2 + 0.35 + (i % Math.floor(w * 1.7)) * 0.56, fz = mz + z + (i < w * 1.7 ? -0.3 : 0.32), L = 0.42 + ((i * 7) % 5) * 0.05;
        const g = new THREE.SphereGeometry(0.5, 8, 5); g.scale(0.16, 0.12, L); g.rotateY(0.2 - ((i * 13) % 7) * 0.05); g.translate(fx, 1.5, fz);
        k.add(g, ['#8fa3b4', '#c56a4c', '#6e8796', '#b7bfc4'][(i * 3) % 4], 'paint');
        const t = new THREE.ConeGeometry(0.09, 0.14, 4); t.rotateX(Math.PI / 2); t.translate(fx, 1.5, fz - L * 0.52); k.add(t, '#7d8f9d', 'paint');
      }
    }
    for (const [x, z, h] of [[-9, -4.6, 3], [-8, -4.7, 2], [9.2, -4.5, 3], [8, -4.6, 1], [3, -5, 2]]) for (let i = 0; i < h; i++) k.box(0.86, 0.34, 0.6, mx + x, 0.67 + i * 0.35, mz + z, i % 2 ? '#2f6f8f' : '#e07a2c');
    k.box(3.2, 2.3, 0.08, mx, 3.2, mz - 6.4, '#24476e', { air: true });
    for (const y of [2.3, 4.1]) k.box(7, 0.09, 0.09, mx, y, mz - 6.48, '#2f6f63', { air: true }); // rails between the posts carry the board
    this.sign("ROSA'S FISH MARKET", 'LANDED THIS MORNING', '#7a2a1c', '#fff4e0', '#ffd9a0', 7.4, mx, 5.55, mz + 7.9);
    this.sign('WE BUY YOUR CATCH', 'RODS · BAIT · ICE', '#17324f', '#ffffff', '#f2c430', 3.1, mx, 3.2, mz - 6.33);
    for (const x of [-6, 0, 6]) k.cyl(0.32, 0.1, 0.22, mx + x, 4.7, mz, '#ffe2ad', { part: 'lamp', air: true });
    this.host.addLamp(mx, 4.4, mz, '#ffd9a0', 24, 26);

    // Shed 4
    const wx = 200, wz = 190;
    k.box(44, 8, 22, wx, 4.5, wz, '#7c8b94');
    k.profile([[-11.6, 8.4], [0, 11.6], [11.6, 8.4], [11.6, 8.1], [-11.6, 8.1]].map(([a, b]) => [a + wz, b] as [number, number]), 45, '#5d6a72', 'dull', 0, wx);
    for (let i = 0; i < 48; i++) for (const s of [1, -1]) k.box(0.14, 7.8, 0.1, wx - 21.6 + i * 0.92, 4.5, wz + s * 11.05, '#6d7c85', { air: true });
    for (const x of [-12, 4]) { k.box(9, 6, 0.16, wx + x, 3.5, wz + 11.14, '#2f5d74', { air: true }); for (let i = 0; i < 6; i++) k.box(8.8, 0.08, 0.05, wx + x, 1 + i, wz + 11.25, '#264c5f', { air: true }); }
    k.box(1.2, 2.2, 0.16, wx + 17, 1.6, wz + 11.14, '#d8b23a', { air: true });
    for (const x of [-12, 4]) k.cyl(0.3, 0.12, 0.2, wx + x, 7.5, wz + 11.6, '#ffe2ad', { part: 'lamp', air: true });
    this.sign('SHED 4', 'PORT OF AVERON', '#20303a', '#ffffff', '#f2c430', 7, wx - 4, 6.9, wz + 11.3);
    this.host.addLamp(wx - 4, 6.5, wz + 13, '#ffe2ad', 26, 30);

    // Container yard, forklifts and pallets
    const cols = ['#b5402f', '#2a6a9b', '#cf8a1c', '#2f8f57', '#6b3f86', '#c6ced2', '#33475a'];
    let n = 5; const rnd = (): number => (n = (n * 16807) % 2147483647) / 2147483647;
    for (const [x, z, h] of [[214, 213.5, 2], [220.8, 213.5, 3], [227.6, 213.5, 1], [234.4, 213.5, 2], [214, 218.6, 1], [220.8, 218.6, 2], [234.4, 218.6, 3], [214, 226, 3], [220.8, 226, 2], [227.6, 226, 3], [234.4, 226, 1], [104, 225, 2], [110.8, 225, 1]]) {
      for (let i = 0; i < h; i++) {
        const c = cols[Math.floor(rnd() * cols.length)], y = 1.8 + i * 2.62;
        k.box(6.1, 2.58, 2.44, x, y, z, c);
        const dark = `#${new THREE.Color(c).multiplyScalar(0.72).getHexString()}`;
        for (const s of [1, -1]) for (let q = 0; q < 14; q++) k.box(0.13, 2.3, 0.05, x - 2.8 + q * 0.43, y, z + s * 1.235, dark, { air: true });
        for (const s of [0.6, -0.6]) k.rod([x - 3.08, y - 1.2, z + s], [x - 3.08, y + 1.2, z + s], 0.03, '#d6dbe0');
      }
    }
    for (const [x, z, ry] of [[186, 209.5, 0.4], [124, 214, -1.2]]) {
      const g = new Kit(); g.box(1.2, 0.7, 2, 0, 0.75, 0, '#e8b422'); g.box(1.1, 0.5, 0.6, 0, 1.2, -0.75, '#23272d'); for (const a of [0.5, -0.5]) { g.rod([a, 1.1, 0.75], [a, 2.3, 0.45], 0.04, '#23272d'); g.rod([a, 1.1, -0.9], [a, 2.3, -0.6], 0.04, '#23272d'); g.rod([a * 0.7, 0.2, 1.1], [a * 0.7, 2.9, 1.1], 0.05, '#4a5058'); g.box(0.12, 0.06, 1.1, a * 0.6, 0.18, 1.7, '#4a5058'); g.cyl(0.32, 0.32, 0.24, a * 1.2, 0.33, 0.7, '#15171a', { rz: Math.PI / 2 }); g.cyl(0.28, 0.28, 0.24, a * 1.2, 0.29, -0.7, '#15171a', { rz: Math.PI / 2 }); }
      g.box(1.15, 0.06, 1.3, 0, 2.32, -0.1, '#e8b422');
      const o = g.build(); o.position.set(x, 0.5, z); o.rotation.y = ry; this.place(o, x, z, 3);
      S.box(x, z, 1.4, 2.8, 0.5, 2.8, ry);
    }
    for (const [x, z] of [[165, 209], [167.4, 210.6], [152, 203], [131, 200.5], [230, 205]]) { k.box(1.2, 0.14, 1, x, 0.6, z, '#a5794a'); k.box(1.05, 0.8, 0.86, x, 1.08, z, '#b98f5c'); k.box(1.07, 0.07, 0.88, x, 1.1, z, '#8a6238', { air: true }); }
    for (const [x, z] of [[158, 201.6], [159, 202.3], [158.2, 202.7]]) k.cyl(0.3, 0.3, 0.9, x, 0.95, z, '#2f6f8f');

    // Ferry ticket hut and gangway
    k.finish = 'paint';
    k.box(3.4, 2.7, 3, 241, 1.85, 198.6, '#f5f6f4'); k.box(4.2, 0.2, 3.8, 241, 3.3, 198.6, '#1f7a68', { air: true }); k.box(2.2, 1.1, 0.08, 241, 2.1, 200.12, '#0c1820', { part: 'glass', air: true }); k.box(2.6, 0.1, 0.5, 241, 1.45, 200.3, '#1f7a68', { air: true });
    this.sign('GULL ISLAND FERRY', 'SAILS WHEN YOU ARE READY', '#14564a', '#ffffff', '#ffd9a0', 3.1, 241, 4.05, 198.75);
    k.box(4.2, 0.1, 1.5, 246.2, 1.0, 209, '#8b929c', { rz: 0.24, air: true });
    k.rail([[244.6, 0.8, 208.3], [247.8, 1.5, 208.3]], 0.9, '#d8dde3', 2); k.rail([[244.6, 0.8, 209.7], [247.8, 1.5, 209.7]], 0.9, '#d8dde3', 2);

    // Quay lamps
    for (const [x, z] of [[100, 208], [128, 208], [156, 208], [184, 206], [212, 206], [238, 208], [104, 233], [140, 233], [206, 233], [240, 233]]) {
      k.cyl(0.08, 0.12, 6.4, x, 3.7, z, '#2b3037'); k.box(1.4, 0.1, 0.22, x + 0.6, 6.9, z, '#2b3037', { air: true }); k.box(0.7, 0.05, 0.18, x + 0.95, 6.83, z, '#ffe9c4', { part: 'lamp', air: true });
      this.host.addLamp(x + 0.9, 6.3, z, '#ffdca8', 22, 26);
    }
    this.place(k.build(), cx, cz, 95);

    // Two ship-to-shore cranes
    for (const [x, hook] of [[148, 6], [192, 11]] as const) {
      const c = new Kit(S), y = '#e39a1e';
      for (const a of [6.5, -6.5]) {
        for (const z of [213.4, 230.6]) { c.box(1, 25, 1, x + a, 13.2, z, y); c.box(2.2, 0.9, 1.4, x + a, 0.98, z, '#3a4048'); for (const b of [0.6, -0.6]) c.cyl(0.35, 0.35, 0.4, x + a + b, 0.7, z, '#1c2025', { rx: Math.PI / 2, air: true }); }
        c.box(0.9, 0.9, 17.2, x + a, 24.4, 222, y, { air: true }); c.box(0.7, 0.7, 17.2, x + a, 9, 222, y, { air: true });
        c.rod([x + a, 9.2, 213.8], [x + a, 24, 230.2], 0.22, y); c.rod([x + a, 9.2, 230.2], [x + a, 24, 213.8], 0.22, y);
      }
      for (const z of [213.4, 230.6]) c.box(13, 0.9, 0.9, x, 24.4, z, y, { air: true });
      for (const a of [1.6, -1.6]) { c.box(0.5, 1.2, 60, x + a, 26, 233, y, { air: true }); for (let i = 0; i < 15; i++) c.rod([x + 1.6, 26.4, 205 + i * 4], [x - 1.6, 26.4, 207 + i * 4], 0.07, y); }
      c.rod([x - 6, 24.6, 222], [x, 37, 226], 0.3, y); c.rod([x + 6, 24.6, 222], [x, 37, 226], 0.3, y); c.rod([x, 37, 226], [x, 26.6, 260], 0.09, '#5c626b'); c.rod([x, 37, 226], [x, 26.6, 206], 0.09, '#5c626b');
      c.box(2.6, 2.3, 2.6, x, 24.3, 236, '#f2f3ef', { air: true }); c.box(2.7, 1.1, 1.5, x, 24.1, 237, '#0c1820', { part: 'glass', air: true });
      for (const a of [0.9, -0.9]) for (const b of [2, -2]) c.rod([x + a * 1.4, 25.6, 245 + b * 0.4], [x + a, hook + 9, 245 + b], 0.035, '#23272d');
      c.box(2.5, 0.35, 6, x, hook + 8.9, 245, '#e8c13a', { air: true }); c.box(2.44, 2.55, 6.1, x, hook + 7.4, 245, '#2a6a9b', { air: true });
      c.ball(0.3, x, 37.4, 226, '#ff3a2a', 'lamp');
      for (const a of [6.5, -6.5]) c.box(0.7, 0.3, 0.7, x + a, 23.6, 231.2, '#fff0d0', { part: 'lamp', air: true });
      this.place(c.build(), x, 226, 45);
    }
    // The container ship alongside
    const ship = buildBoat('cargo', TINT.cargo);
    ship.position.set(172, 0, QUAY.z1 + 8.6); ship.rotation.y = Math.PI / 2;
    this.sign('MERIDIAN STAR', 'AVERON', '#23415f', '#ffffff', '#23415f', 7, 133, 3.3, QUAY.z1 + 8.6 + 7.4, 0);
    this.place(ship, 172, 244, 60);
    S.box(172, QUAY.z1 + 8.6, 94, 14.4, -0.4, 6.5);
  }

  // ------------------------------------------------------------------ Marina
  private marina(): void {
    const S = this.host.solids, k = new Kit(S);
    k.finish = 'dull';
    const deck = (w: number, d: number, x: number, z: number): void => {
      k.box(w, 0.34, d, x, 0.29, z, '#a88a63');
      const along = w > d, n = Math.floor((along ? w : d) / 0.42);
      for (let i = 1; i < n; i++) along ? k.box(0.03, 0.008, d, x - w / 2 + i * 0.42, 0.463, z, '#6f5a40', { air: true }) : k.box(w, 0.008, 0.03, x, 0.463, z - d / 2 + i * 0.42, '#6f5a40', { air: true });
    };
    deck(3, 58, 70, 204.5);
    deck(48, 3, 70, 234.5);
    for (const z of [190, 204, 218]) for (const s of [1, -1]) deck(10.5, 1.3, 70 + s * 6.7, z);
    for (const [x, z] of [[68.2, 190], [71.8, 190], [68.2, 204], [71.8, 204], [68.2, 218], [71.8, 218], [46.4, 233.3], [93.6, 233.3], [58, 233.2], [82, 233.2], [81.8, 189.2], [58.2, 189.2], [81.8, 203.2], [58.2, 203.2], [81.8, 217.2], [58.2, 217.2]]) { k.cyl(0.17, 0.17, 3.4, x, 0.4, z, '#5a4632'); k.cyl(0.02, 0.2, 0.22, x, 2.2, z, '#f2f3ef', { air: true }); }
    for (const z of [183, 197, 211, 226]) { k.box(0.3, 0.95, 0.3, 71.2, 0.94, z, '#e9ecef'); k.box(0.32, 0.12, 0.32, 71.2, 1.36, z, '#ffe9c4', { part: 'lamp', air: true }); this.host.addLamp(71.2, 1.8, z, '#ffe2b8', 7, 14); }
    for (const x of [52, 64, 76, 88]) for (const s of [0.18, -0.18]) k.cyl(0.05, 0.06, 0.24, x + s, 0.56, 235.6, '#8b929c', { air: true });
    // Hire hut on the boardwalk
    k.finish = 'paint';
    k.box(4.4, 2.6, 2.6, 79.6, 1.8, 167.2, '#f3efe4'); k.box(4.5, 0.6, 2.7, 79.6, 0.8, 167.2, '#24476e', { air: true });
    for (let i = 0; i < 9; i++) k.box(0.56, 0.06, 1.6, 77.36 + i * 0.56, 3.0, 169.1, i % 2 ? '#ffffff' : '#2f6f8f', { rx: 0.35, air: true });
    k.box(5, 0.2, 3.2, 79.6, 3.2, 167.1, '#24476e', { air: true }); k.box(2.8, 1.0, 0.08, 79.6, 2.1, 168.52, '#0c1820', { part: 'glass', air: true }); k.box(3.2, 0.1, 0.5, 79.6, 1.5, 168.7, '#b98f5c', { air: true });
    this.sign('BOAT HIRE', 'SKIFFS · SPEEDBOATS · YACHTS', '#17324f', '#ffffff', '#f2c430', 3.6, 79.6, 4.05, 168.4);
    for (const [x, c] of [[77.8, '#e8702a'], [81.4, '#f2c430']] as const) k.ring(0.28, 0.07, x, 1.75, 168.55, c);
    this.place(k.build(), 70, 205, 45);
    // Boats asleep in their slips
    const slips: [BoatKind, number, number, string][] = [['skiff', 1, 183.8, '#a3402c'], ['sail', 1, 197, '#274e74'], ['runabout', 1, 211, '#1f6f8f'], ['sail', 1, 225.4, '#4d7a4c'], ['runabout', -1, 183.8, '#e0a020'], ['skiff', -1, 197, '#3f7a56'], ['sail', -1, 211, '#8a3a4c'], ['runabout', -1, 225.4, '#20262e']];
    for (const [kind, s, z, tint] of slips) this.moor(kind, 70 + s * (2.2 + SHAPES[kind].L / 2), z, s > 0 ? -Math.PI / 2 : Math.PI / 2, tint);
    this.moor('yacht', QUAY.x0 - 3.5, 203, 0, '#3a2f28');
    this.moor('trawler', 47.2, 194, Math.PI, '#8a3324');
    this.moor('tug', 112, QUAY.z1 + 3.4, Math.PI / 2, '#c8402f');
  }

  private craft(kind: BoatKind, x: number, z: number, yaw: number, tint = TINT[kind], wake = true): Craft {
    const g = buildBoat(kind, tint);
    g.position.set(x, 0.03, z);
    g.rotation.set(0, yaw, 0, 'YXZ');
    this.root.add(g);
    const w = wake ? new Wake() : null;
    if (w) this.root.add(w.mesh);
    return { kind, g, body: g.userData.body as THREE.Object3D, x, z, yaw, v: 0, slip: 0, bobAt: Math.abs(x * 0.37 + z * 0.71) % 6, wake: w, leg: 0, cruise: 0 };
  }

  private moor(kind: BoatKind, x: number, z: number, yaw: number, tint: string): void {
    this.moored.push(this.craft(kind, x, z, yaw, tint, false));
    const s = SHAPES[kind];
    this.host.solids.box(x, z, s.B * 0.9, s.L * 0.94, -0.4, Math.max(1, s.deck + 0.5), yaw);
  }

  // ------------------------------------------------------------------ Islands
  private island(c: { x: number; z: number; r: number }, h: (x: number, z: number) => number, rocky: number): void {
    const n = 88, size = c.r * 2.06, g = new THREE.PlaneGeometry(size, size, n, n);
    g.rotateX(-Math.PI / 2);
    g.translate(c.x, 0, c.z);
    const p = g.getAttribute('position') as THREE.BufferAttribute, col = new Float32Array(p.count * 3), q = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), y = Math.hypot(x - c.x, z - c.z) < c.r ? h(x, z) : -1.4;
      p.setY(i, y);
      const slope = Math.hypot(h(x + 0.6, z) - h(x - 0.6, z), h(x, z + 0.6) - h(x, z - 0.6)) / 1.2, v = 0.93 + bump(x * 3, z * 3) * 0.05;
      q.set(y < 0.25 ? '#b79f76' : y < 1.15 ? '#dcc79a' : '#5f8a43');
      if (y > 0.9 && slope > 0.42 - rocky) q.set('#85807a');
      else if (y > 1.15 && y < 1.7) q.lerp(new THREE.Color('#dcc79a'), (1.7 - y) / 0.55);
      col[i * 3] = q.r * v; col[i * 3 + 1] = q.g * v; col[i * 3 + 2] = q.b * v;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const k = new Kit();
    g.computeVertexNormals();
    k.add(g, '#fff', 'ground');
    this.place(k.build(), c.x, c.z, c.r);
    this.host.solids.field(c.x, c.z, c.r, h);
  }

  private rock(k: Kit, x: number, y: number, z: number, r: number, hex = '#77726b'): void {
    const g = new THREE.IcosahedronGeometry(r, 1), p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), f = 1 + 0.2 * bump((a + x) * 6, (b + c + z) * 6); p.setXYZ(i, a * f, b * f * 0.78, c * f); }
    g.computeVertexNormals();
    g.translate(x, y, z);
    k.add(g, hex, 'dull');
    this.host.solids.cyl(x, z, r * 0.84, y - r, y + r * 0.62);
  }

  private bush(k: Kit, x: number, y: number, z: number, r: number): void {
    for (let i = 0; i < 3; i++) { const g = new THREE.IcosahedronGeometry(r * (1 - i * 0.18), 1); g.scale(1, 0.72, 1); g.translate(x + Math.sin(i * 2.4 + x) * r * 0.6, y + r * 0.35, z + Math.cos(i * 2.4 + x) * r * 0.6); k.add(g, ['#3f6b32', '#4d7a3a', '#5d8a44'][i], 'dull'); }
  }

  private jetty(k: Kit, a: [number, number], b: [number, number], w: number): void {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz), cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2;
    k.finish = 'dull';
    k.box(w, 0.22, L, cx, 0.44, cz, '#a88a63', { ry: yaw });
    for (let i = 0; i < L / 0.45; i++) { const t = i * 0.45 - L / 2; k.box(w, 0.01, 0.035, cx + Math.sin(yaw) * t, 0.553, cz + Math.cos(yaw) * t, '#6f5a40', { ry: yaw, air: true }); }
    for (let i = 0; i <= Math.floor(L / 6); i++) for (const s of [1, -1]) { const t = i * 6 - L / 2 + 0.4; k.cyl(0.16, 0.16, 3.4, cx + Math.sin(yaw) * t + Math.cos(yaw) * s * (w / 2 + 0.1), 0.1, cz + Math.cos(yaw) * t - Math.sin(yaw) * s * (w / 2 + 0.1), '#5a4632'); }
  }

  private gullIsland(): void {
    this.island(GULL, gullHeight, 0);
    const S = this.host.solids, k = new Kit(S), y = gullHeight(GULL.x, GULL.z), x = GULL.x, z = GULL.z;
    this.jetty(k, [-359, 575.5], [-341.5, 547.5], 3.2);
    k.finish = 'paint';
    // Lighthouse
    const seg = 24, H = 24, ring = (y0: number, y1: number, hex: string): void => { const r = (h: number): number => 3.1 - 1.2 * (h / H); k.cyl(r(y1), r(y0), y1 - y0, x, y + (y0 + y1) / 2 - 0.4, z, hex, { seg, air: true }); };
    for (let i = 0; i < 6; i++) ring(i * 4, i * 4 + 4, i % 2 ? '#c23a2e' : '#f4f2ea');
    S.cyl(x, z, 3.1, y - 1, y + 20);
    k.cyl(3.9, 4.1, 1.0, x, y + 0.05, z, '#b9b3a6', { seg }); k.cyl(2.9, 2.5, 0.35, x, y + 23.8, z, '#2b3037', { seg, air: true });
    k.cyl(1.45, 1.45, 2.4, x, y + 25.2, z, '#1a2a33', { part: 'glass', seg: 12, air: true }); k.ball(0.55, x, y + 25.2, z, '#fff3c8', 'lamp'); k.cyl(0.15, 1.9, 1.3, x, y + 27, z, '#c23a2e', { seg: 12, air: true });
    k.rail(Array.from({ length: 13 }, (_, i) => [x + Math.cos((i / 12) * Math.PI * 2) * 2.75, y + 24, z + Math.sin((i / 12) * Math.PI * 2) * 2.75] as [number, number, number]), 1, '#23272d', 2, 0.03);
    k.box(1.2, 2.2, 0.3, x + 0.4, y + 1.6, z - 3.0, '#24476e', { air: true }); for (let i = 0; i < 4; i++) k.box(0.5, 0.9, 0.2, x + 0.4, y + 6 + i * 4.4, z - 2.85 + i * 0.24, '#0c1820', { part: 'glass', air: true });
    // Keeper's cottage
    const cx = -363, cz = 617, cy = gullHeight(cx, cz) - 0.3;
    k.box(9.5, 3.4, 6.4, cx, cy + 1.7, cz, '#f1ece0');
    { const roof = new Kit(); roof.finish = 'dull'; roof.profile([[-4, 3.2], [0, 6], [4, 3.2]], 10.3, '#4b5560'); const o = roof.build(); o.position.set(cx, cy, cz); this.place(o, cx, cz, 8); }
    k.box(1, 1.6, 1, cx + 3.2, cy + 5.9, cz + 0.8, '#8c5a44', { air: true }); k.box(1.1, 2.2, 0.12, cx - 0.6, cy + 1.5, cz - 3.24, '#c23a2e', { air: true });
    for (const a of [-3.2, 2.4]) { k.box(1.4, 1.2, 0.1, cx + a, cy + 2, cz - 3.23, '#ffd48a', { part: 'lamp', air: true }); k.box(0.08, 1.25, 0.14, cx + a, cy + 2, cz - 3.25, '#f1ece0', { air: true }); k.box(1.5, 0.08, 0.14, cx + a, cy + 2, cz - 3.25, '#f1ece0', { air: true }); }
    this.host.addLamp(cx, cy + 3, cz - 5, '#ffce8a', 16, 18);
    this.host.addLamp(-349, 3.6, 560, '#ffce8a', 14, 20);
    k.cyl(0.07, 0.1, 3.4, -348, 2.1, 554.4, '#2b3037'); k.ball(0.2, -348, 3.9, 554.4, '#ffe2ad', 'lamp');
    k.finish = 'dull';
    // Path of flat stones from jetty to door, a bench, a dinghy pulled up, rocks, scrub
    for (let i = 0; i < 22; i++) { const t = i / 21, px = -359.5 + t * -7.5 + Math.sin(t * 5) * 2.4, pz = 578 + t * 33; k.cyl(0.62, 0.66, 0.1, px, gullHeight(px, pz) + 0.03, pz, '#b5ada0', { seg: 7, air: true }); }
    { const bx = -388, bz = 603, by = gullHeight(bx, bz); k.box(2, 0.08, 0.5, bx, by + 0.48, bz, '#8a6238'); k.box(2, 0.5, 0.06, bx, by + 0.85, bz + 0.25, '#8a6238'); for (const s of [0.8, -0.8]) k.box(0.1, 0.5, 0.45, bx + s, by + 0.24, bz, '#4a3a28'); }
    for (let i = 0; i < 34; i++) { const a = i * 2.399, d = 38 + ((i * 37) % 20), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (Math.hypot(px + 352, pz - 562) < 16) continue; this.rock(k, px, gullHeight(px, pz) + 0.15, pz, 0.6 + ((i * 13) % 9) * 0.16); }
    for (let i = 0; i < 46; i++) { const a = i * 2.399 + 1, d = 14 + ((i * 29) % 27), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (Math.hypot(px - cx, pz - cz) < 8 || (Math.abs(px + 363) < 6 && pz < 612)) continue; this.bush(k, px, gullHeight(px, pz), pz, 0.5 + ((i * 11) % 7) * 0.09); }
    this.place(k.build(), x, z, 68);
    this.sign('GULL ISLAND', 'LIGHTHOUSE · EST. 1894', '#14564a', '#ffffff', '#ffd9a0', 2.4, -356.2, 2.1, 575, 2.6);
    // The light itself
    this.beam = new THREE.Group();
    this.beamMat = new THREE.MeshBasicMaterial({ color: '#fff1c4', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    for (const s of [0, Math.PI]) { const g = new THREE.CylinderGeometry(9, 0.5, 190, 14, 1, true); g.translate(0, 95, 0); g.rotateX(Math.PI / 2); const m = new THREE.Mesh(g, this.beamMat); m.rotation.y = s; this.beam.add(m); }
    this.beam.position.set(x, y + 25.2, z);
    this.root.add(this.beam);
  }

  private cove(): void {
    this.island(COVE, coveHeight, 0.12);
    const k = new Kit(this.host.solids), H = coveHeight;
    this.jetty(k, [604, 681], [591, 661], 2.4);
    k.finish = 'dull';
    const sx = 613, sz = 690, sy = H(sx, sz) - 0.2;
    k.box(6, 2.8, 4.4, sx, sy + 1.4, sz, '#5d4c3a'); for (let i = 0; i < 13; i++) k.box(0.06, 2.8, 0.06, sx - 2.9 + i * 0.48, sy + 1.4, sz - 2.23, '#3f3327', { air: true });
    k.box(7, 0.14, 5.6, sx, sy + 3.0, sz, '#4a4f55', { rx: 0.1, air: true }); k.box(1.1, 2, 0.1, sx - 1.2, sy + 1.2, sz - 2.24, '#2c241b', { air: true }); k.box(0.9, 0.7, 0.08, sx + 1.4, sy + 1.7, sz - 2.25, '#ffb75e', { part: 'lamp', air: true });
    this.host.addLamp(sx, sy + 2.4, sz - 4, '#ff9a4a', 16, 16);
    for (const [x, z, h] of [[606.5, 688, 2], [607.6, 688.6, 1], [617.5, 687, 3], [604.4, 690.4, 1]]) for (let i = 0; i < h; i++) k.box(0.95, 0.6, 0.75, x, H(x, z) + 0.3 + i * 0.61, z, i % 2 ? '#6d5a3c' : '#7d6a48');
    for (let i = 0; i < 44; i++) { const a = i * 2.399 + 0.7, d = 18 + ((i * 31) % 32), x = COVE.x + Math.cos(a) * d, z = COVE.z + Math.sin(a) * d; if (Math.hypot(x - 598, z - 668) < 24 || Math.hypot(x - sx, z - sz) < 6) continue; this.rock(k, x, H(x, z) + 0.3, z, 0.9 + ((i * 17) % 11) * 0.22, i % 3 ? '#6d6862' : '#7d776e'); }
    for (let i = 0; i < 26; i++) { const a = i * 2.399, d = 6 + ((i * 23) % 22), x = COVE.x + Math.cos(a) * d + 6, z = COVE.z + Math.sin(a) * d + 6; if (Math.hypot(x - sx, z - sz) > 6) this.bush(k, x, H(x, z), z, 0.5 + ((i * 7) % 5) * 0.12); }
    this.place(k.build(), COVE.x, COVE.z, 60);
  }

  private wreck(): void {
    this.island(REEF, reefHeight, 0.3);
    const g = buildBoat('ferry', '#8a5a2c');
    g.position.set(WRECK.x, -1.9, WRECK.z);
    g.rotation.set(-0.16, 0.7, 0.42, 'YXZ');
    g.traverse((o) => { if (o instanceof THREE.Mesh) { if (o.material === lampMat) { o.visible = false; return; } const m = (o.material as THREE.MeshStandardMaterial).clone(); if (m.vertexColors) m.color.set('#a5835f'); if ('roughness' in m) m.roughness = 0.95; if ('clearcoat' in m) (m as THREE.MeshPhysicalMaterial).clearcoat = 0; o.material = m; } });
    const plate = this.sign('MARIGOLD', 'PORT OF AVERON', '#8f7a5e', '#3b2413', '#5e3d20', 4.4, 0, 1.2, 0, 0, g);
    plate.position.set(4.05, 1.35, 3); plate.rotation.y = Math.PI / 2;
    this.place(g, WRECK.x, WRECK.z, 30);
    const k = new Kit(this.host.solids);
    for (let i = 0; i < 20; i++) { const a = i * 2.399, d = 9 + ((i * 7) % 13), x = REEF.x + Math.cos(a) * d, z = REEF.z + Math.sin(a) * d; if (Math.hypot(x - REEF.x + 6, z - REEF.z - 4) < 6) continue; this.rock(k, x, reefHeight(x, z) + 0.1, z, 0.5 + ((i * 5) % 7) * 0.2, '#5f5b57'); }
    this.place(k.build(), REEF.x, REEF.z, 30);
    const c = Math.cos(0.7), s = Math.sin(0.7);
    for (let i = -2; i <= 2; i++) this.host.solids.cyl(WRECK.x + s * i * 5, WRECK.z + c * i * 5, 3.6, -1, 4);
  }

  // ------------------------------------------------------------------ Afloat
  private afloat(): void {
    this.ferry = this.craft('ferry', FERRY_BERTH.x, FERRY_BERTH.z, FERRY_BERTH.yaw);
    const loop = (kind: BoatKind, tint: string, speed: number, path: [number, number][], start = 0): Craft => {
      const b = this.craft(kind, path[start][0], path[start][1], 0, tint);
      b.path = path; b.leg = (start + 1) % path.length; b.cruise = speed;
      b.yaw = Math.atan2(path[b.leg][0] - b.x, path[b.leg][1] - b.z);
      this.traffic.push(b);
      return b;
    };
    loop('sail', '#c8402f', 3.4, [[-300, 280], [-60, 320], [-20, 420], [-240, 460], [-420, 380]]);
    loop('sail', '#2b6f8c', 3.1, [[330, 300], [480, 340], [520, 500], [340, 520], [250, 400]], 2);
    loop('sail', '#e0a020', 3.6, [[-60, 560], [160, 520], [300, 640], [120, 740], [-120, 700]], 1);
    loop('trawler', '#2f6f56', 4.6, [[-160, 270], [160, 330], [420, 560], [200, 720], [-200, 620], [-420, 420]], 3);
    loop('yacht', '#14243c', 7.5, [[-520, 300], [0, 290], [520, 330], [860, 520], [300, 940], [-520, 860], [-760, 520]], 1);
    loop('runabout', '#e0a020', 13, [[-360, 250], [-80, 262], [30, 380], [-160, 520], [-460, 480], [-520, 330]]);
    loop('tug', '#c8402f', 4.2, [[330, 270], [290, 420], [60, 360], [40, 290], [200, 278]], 3);
    loop('cargo', '#7a2f2a', 6, [[-1250, 1040], [1250, 1060], [1250, 1240], [-1250, 1240]]);
    this.launch = loop('runabout', '#1c4fd0', 10, [[0, 320], [380, 360], [560, 560], [330, 700], [40, 560], [-260, 480], [-420, 330], [-180, 280]], 2);
    this.launch.police = true;
    { const k = new Kit(); k.box(1.5, 0.12, 0.26, 0, 2.28, -1.9, '#dfe6ee'); k.ball(0.14, 0.45, 2.42, -1.9, '#3a7bff', 'lamp'); k.ball(0.14, -0.45, 2.42, -1.9, '#ff3a3a', 'lamp'); this.launch.body.add(k.build()); }
    for (const [i, b] of BUOYS.entries()) {
      const k = new Kit(), c = b.red ? '#c8352a' : '#2f8f57';
      k.cyl(1.05, 0.8, 0.9, 0, 0.1, 0, c); k.cyl(1.12, 1.12, 0.16, 0, 0.5, 0, '#23272d');
      for (let a = 0; a < 4; a++) k.rod([Math.cos(a * 1.57) * 0.7, 0.5, Math.sin(a * 1.57) * 0.7], [Math.cos(a * 1.57) * 0.18, 2.9, Math.sin(a * 1.57) * 0.18], 0.05, c);
      k.cyl(0.32, 0.32, 0.5, 0, 3.0, 0, c); k.ball(0.2, 0, 3.4, 0, b.red ? '#ff4a3a' : '#5dff9a', 'lamp');
      const g = k.build(); this.root.add(g);
      this.buoys.push({ g, x: b.x, z: b.z, p: i * 1.3 });
      this.host.solids.cyl(b.x, b.z, 1.1, -0.6, 1.4);
    }
    for (let i = 0; i < 9; i++) {
      const k = new Kit(); k.finish = 'dull';
      k.box(1.3, 0.8, 1.1, 0, 0.12, 0, '#a5794a'); for (const s of [0.44, -0.44]) { k.box(1.34, 0.12, 0.06, 0, 0.12 + s * 0.6, 0.55, '#7a5630'); k.box(1.34, 0.12, 0.06, 0, 0.12 + s * 0.6, -0.55, '#7a5630'); } k.box(0.3, 0.32, 0.02, 0, 0.12, 0.57, '#f2c430');
      const g = k.build(); this.root.add(g);
      this.crates.push({ g, x: 0, z: 0 });
      this.scatter(i, i / 9);
    }
  }

  private scatter(i: number, t = Math.random()): void {
    const c = this.crates[i];
    for (let n = 0; n < 12; n++) {
      c.x = -520 + ((t * 7 + n * 0.37 + i * 0.21) % 1) * 1060; c.z = 330 + ((t * 3 + n * 0.61) % 1) * 600;
      if ([GULL, COVE, REEF].every((o) => Math.hypot(c.x - o.x, c.z - o.z) > o.r + 25) && Math.hypot(c.x - (this.mine?.x ?? 1e6), c.z - (this.mine?.z ?? 0)) > 120) break;
    }
  }

  private staff(): void {
    for (const spec of PORT_PEOPLE) {
      const h = buildHuman(spec.idx, false, { jacket: spec.jacket, pants: spec.pants, hat: spec.hat });
      const y = spec.pose === 'sit' ? gullHeight(spec.x, spec.z) : Math.max(0.5, this.host.solids.floorAt(spec.x, spec.z, 30, 0) ?? 0.5); // the boardwalk is not in there yet when they arrive, so never lower than its planks
      h.group.position.set(spec.x, y, spec.z);
      h.group.rotation.y = spec.yaw;
      this.root.add(h.group);
      if (spec.pose !== 'sit') this.host.solids.cyl(spec.x, spec.z, 0.3, y, y + 1.75);
      this.people.push({ spec, h, yaw: spec.yaw, y });
    }
  }

  private tackle(): void {
    const k = new Kit();
    k.rod([0, 0, 0], [0, 0.55, 2.5], 0.018, '#2b2f36'); k.rod([0, -0.1, -0.35], [0, 0.03, 0.15], 0.03, '#b98f5c'); k.cyl(0.06, 0.06, 0.08, 0, -0.06, 0.1, '#c9ced6', { rz: Math.PI / 2 });
    this.rod = k.build();
    const f = new Kit(); f.ball(0.12, 0, 0.02, 0, '#ff4a2a'); f.ball(0.1, 0, 0.1, 0, '#ffffff'); f.rod([0, 0.1, 0], [0, 0.42, 0], 0.015, '#ff4a2a');
    this.float = f.build();
    this.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 14 }, () => new THREE.Vector3())), new THREE.LineBasicMaterial({ color: '#e8eef4', transparent: true, opacity: 0.7 }));
    this.line.frustumCulled = false;
    const angler = this.people.find((p) => p.spec.id === 'angler');
    if (angler) { const r = this.rod.clone(); r.position.set(-0.1, 1.05, 0.3); angler.h.group.add(r); }
    for (const o of [this.rod, this.float, this.line]) { o.visible = false; this.root.add(o); }
  }

  // ------------------------------------------------------------------ Your boat
  /** Bring a boat round to the end of the pontoon. */
  bring(kind: OwnBoat | null): void {
    if (this.mode === 'helm') return;
    if (this.mine) { this.root.remove(this.mine.g); if (this.mine.wake) this.root.remove(this.mine.wake.mesh); this.mine = null; }
    if (!kind) return;
    this.mine = this.craft(kind, 70, 236.35 + SHAPES[kind].B / 2, -Math.PI / 2) as Craft & { kind: OwnBoat };
  }

  /** Can you reach your boat from here? */
  nearMine(x: number, z: number): boolean {
    const b = this.mine;
    if (!b || this.mode !== 'ashore') return false;
    const s = SHAPES[b.kind], dx = x - b.x, dz = z - b.z, along = dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw), across = dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw);
    return Math.abs(along) < s.L / 2 + 1.2 && Math.abs(across) < s.B / 2 + 2.3;
  }

  takeHelm(): boolean {
    if (!this.mine || this.mode !== 'ashore') return false;
    this.mode = 'helm';
    this.throttle = 0;
    playSfx('clang');
    return true;
  }

  /** Step off onto whatever dry ground is within reach, or over the side. */
  leave(): { x: number; y: number; z: number; wet: boolean } | null {
    if (this.mode === 'ferry') { this.finishCrossing(); return null; }
    const b = this.mine;
    if (!b) { this.mode = 'ashore'; return null; }
    const s = SHAPES[b.kind], S = this.host.solids, sn = Math.sin(b.yaw), cs = Math.cos(b.yaw);
    this.mode = 'ashore';
    b.v = b.slip = 0;
    const at = (across: number, along: number): { x: number; z: number } => ({ x: b.x + cs * across + sn * along, z: b.z - sn * across + cs * along });
    let best: { x: number; y: number; z: number; d: number } | null = null;
    for (const out of [0.7, 1.3, 2, 2.8, 3.6]) for (const side of [1, -1]) for (const a of [0, 0.2, -0.2, 0.4, -0.4]) {
      const p = at(side * (s.B / 2 + out), a * s.L), y = S.floorAt(p.x, p.z, 1.6, 0.4);
      if (y === null || y < 0.02 || S.blocked(p.x, p.z, y, 0.34)) continue;
      const d = out + Math.abs(a) * 2;
      if (!best || d < best.d) best = { x: p.x, y, z: p.z, d };
    }
    if (!best) for (const out of [1.2, 2.4, 3.6]) { const p = at(0, s.L / 2 + out), y = S.floorAt(p.x, p.z, 1.6, 0.4); if (y !== null && y > 0.02 && !S.blocked(p.x, p.z, y, 0.34)) { best = { x: p.x, y, z: p.z, d: 0 }; break; } }
    if (best) return { x: best.x, y: best.y, z: best.z, wet: false };
    const p = at(s.B / 2 + 0.9, -s.L * 0.1);
    return { x: p.x, y: -0.4, z: p.z, wet: true };
  }

  /** Off every boat at once, for when something else moves the player. */
  ashore(): void {
    if (this.mode === 'ferry') { this.mode = 'ashore'; this.dockFerry(this.ferryAt); }
    this.mode = 'ashore';
    if (this.mine) this.mine.v = this.mine.slip = 0;
  }

  private wet(kind: OwnBoat, x: number, z: number, yaw: number): boolean {
    const s = SHAPES[kind], S = this.host.solids, sn = Math.sin(yaw), cs = Math.cos(yaw), d = FEEL[kind].draft;
    if (x < SEA.minX || x > SEA.maxX || z > SEA.maxZ) return false;
    for (const [a, w] of [[-0.48, 0.8], [-0.2, 1], [0.1, 1], [0.32, 0.72], [0.48, 0.1]]) for (const side of [1, -1]) {
      const px = x + sn * a * s.L + (cs * side * w * s.B) / 2, pz = z + cs * a * s.L - (sn * side * w * s.B) / 2;
      if (pz < SEA.minZ - 2.4 || S.blocked(px, pz, 0.02, 0.05, 1.5, 0.02)) return false;
      const h = S.hill(px, pz);
      if (h !== null && h > -d) return false;
      if (w === 0.1) break;
    }
    return true;
  }

  private steer(dt: number, frozen: boolean): void {
    const b = this.mine!, f = FEEL[b.kind], K = this.host.key;
    const ahead = frozen ? 0 : (K('KeyW') || K('ArrowUp') ? 1 : 0) - (K('KeyS') || K('ArrowDown') ? 1 : 0);
    const helm = frozen ? 0 : (K('KeyA') || K('ArrowLeft') ? 1 : 0) - (K('KeyD') || K('ArrowRight') ? 1 : 0);
    const push = K('ShiftLeft') || K('ShiftRight') ? 1 : 0.72;
    this.throttle += (ahead - this.throttle) * Math.min(1, dt * 2.4);
    const top = f.top * push, want = this.throttle >= 0 ? this.throttle * top : this.throttle * f.top * 0.3;
    if (Math.abs(want) > Math.abs(b.v) || want * b.v < 0) b.v += clamp(want - b.v, -f.acc * dt, f.acc * dt);
    else b.v += (want - b.v) * (1 - Math.pow(ahead ? 0.5 : 0.62, dt)); // water slows you gently
    const grip = clamp(Math.abs(b.v) / 4, 0, 1) * (1 - 0.42 * clamp(Math.abs(b.v) / f.top, 0, 1)) + (Math.abs(this.throttle) > 0.2 ? 0.16 : 0);
    const dyaw = helm * f.turn * grip * dt * (b.v < -0.3 ? -1 : 1);
    b.slip -= b.v * Math.sin(dyaw) * 0.72;
    b.slip *= Math.pow(0.22, dt);
    const yaw = b.yaw + dyaw, dx = (Math.sin(yaw) * b.v + Math.cos(yaw) * b.slip) * dt, dz = (Math.cos(yaw) * b.v - Math.sin(yaw) * b.slip) * dt;
    const jam = !this.wet(b.kind, b.x, b.z, b.yaw);
    if (jam || this.wet(b.kind, b.x, b.z, yaw)) b.yaw = yaw;
    if (jam || this.wet(b.kind, b.x + dx, b.z + dz, b.yaw)) { b.x = clamp(b.x + dx, SEA.minX, SEA.maxX); b.z = clamp(b.z + dz, SEA.minZ, SEA.maxZ); }
    else {
      if (this.wet(b.kind, b.x + dx, b.z, b.yaw)) b.x += dx * 0.6;
      else if (this.wet(b.kind, b.x, b.z + dz, b.yaw)) b.z += dz * 0.6;
      if (Math.abs(b.v) > 3 && this.bumpT <= 0) { this.onBump?.(Math.abs(b.v)); this.bumpT = 1.2; playSfx('clang'); }
      b.v *= -0.25; b.slip = 0;
    }
    if (jam) { b.x += (70 - b.x) * 0.02 * dt; b.z += 1.2 * dt; } // wedged: the water works you loose
    for (const o of [...this.traffic, this.ferry]) { // fend off other boats
      const so = SHAPES[o.kind], sm = SHAPES[b.kind];
      for (const a of [-0.36, 0, 0.36]) for (const m of [-0.33, 0, 0.33]) {
        const ex = b.x + Math.sin(b.yaw) * m * sm.L - (o.x + Math.sin(o.yaw) * a * so.L), ez = b.z + Math.cos(b.yaw) * m * sm.L - (o.z + Math.cos(o.yaw) * a * so.L), d = Math.hypot(ex, ez), r = so.B * 0.55 + sm.B * 0.5;
        if (d < r && d > 0.01) { b.x += (ex / d) * (r - d) * 0.5; b.z += (ez / d) * (r - d) * 0.5; if (Math.abs(b.v) > 4 && this.bumpT <= 0) { this.onBump?.(Math.abs(b.v)); this.bumpT = 1.2; playSfx('clang'); } b.v *= 0.96; }
      }
    }
    this.bumpT -= dt;
    b.body.rotation.z += (helm * -f.lean * clamp(b.v / f.top, 0, 1) - b.body.rotation.z) * Math.min(1, dt * 3);
    b.body.rotation.x += (-clamp(b.v / f.top, 0, 1) * (b.kind === 'runabout' ? 0.09 : 0.03) * (1 - clamp(b.v / f.top - 0.6, 0, 0.4)) - b.body.rotation.x) * Math.min(1, dt * 2.5);
  }

  // ------------------------------------------------------------------ The ferry
  private static OUT: [number, number][] = [[250, 262], [150, 330], [-60, 400], [-240, 460], [-318, 520], [-337.5, 555.5]];

  sail(from: 'city' | 'island'): void {
    if (this.mode !== 'ashore') return;
    this.dockFerry(from);
    this.toIsland = from === 'city';
    this.route = this.toIsland ? Port.OUT.map((p) => p) : [[-324, 520], [-240, 440], [-60, 370], [170, 310], [242, 290], [251, 250], [250.2, 207]];
    this.ferry.leg = 0;
    this.mode = 'ferry';
    playSfx('foghorn');
  }

  private dockFerry(at: 'city' | 'island'): void {
    const f = this.ferry;
    this.ferryAt = at;
    if (at === 'city') { f.x = FERRY_BERTH.x; f.z = FERRY_BERTH.z; f.yaw = 0; } else { f.x = -340.6; f.z = 558.6; f.yaw = 2.61; }
    f.v = 0;
    f.wake?.clear();
  }

  private finishCrossing(): void {
    this.mode = 'ashore';
    this.dockFerry(this.toIsland ? 'island' : 'city');
    playSfx('foghorn');
    this.onFerry?.(this.toIsland ? 'island' : 'city');
  }

  /** Where you step off. */
  static readonly LAND = { island: { x: -349.6, z: 557.5 }, city: { x: 240.5, z: 208.5 } };

  // ------------------------------------------------------------------ Fishing gear
  setCast(on: { yaw: number } | null, x = 0, z = 0): void {
    this.cast = on ? { x: x + Math.sin(on.yaw) * 8.5, z: z + Math.cos(on.yaw) * 8.5, dip: 0, yaw: on.yaw } : null;
    this.rod.visible = this.float.visible = this.line.visible = !!on;
  }
  /** 0 calm, 1 pulled right under. */
  setDip(d: number): void { if (this.cast) this.cast.dip = d; }
  get fishing(): boolean { return !!this.cast; }

  private drawTackle(at: THREE.Vector3): void {
    if (!this.cast) return;
    const c = this.cast, y = this.time;
    this.rod.position.set(at.x + Math.sin(c.yaw) * 0.42, at.y + 1.15, at.z + Math.cos(c.yaw) * 0.42);
    this.rod.rotation.set(-0.5 - c.dip * 0.28, c.yaw, 0, 'YXZ');
    this.rod.updateMatrixWorld(true);
    const tip = this.rod.localToWorld(new THREE.Vector3(0, 0.55, 2.5));
    const fx = c.x + Math.sin(y * 0.9) * 0.12 * (1 + c.dip * 6), fz = c.z + Math.cos(y * 0.7) * 0.12 * (1 + c.dip * 6), fy = 0.04 + Math.sin(y * 2.1) * 0.03 - c.dip * 0.3;
    this.float.position.set(fx, fy, fz);
    const p = this.line.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const t = i / (p.count - 1); p.setXYZ(i, tip.x + (fx - tip.x) * t, tip.y + (fy + 0.3 - tip.y) * t - Math.sin(Math.PI * t) * 0.9 * (1 - c.dip), tip.z + (fz - tip.z) * t); }
    p.needsUpdate = true;
  }

  // ------------------------------------------------------------------ Every frame
  spot(x: number, z: number): (typeof PORT_SPOTS)[number] | null {
    if (this.mode !== 'ashore') return null;
    return PORT_SPOTS.find((s) => Math.hypot(x - s.x, z - s.z) < s.r) ?? null;
  }

  person(x: number, z: number, r = 3): Person | null {
    if (this.mode !== 'ashore') return null;
    let best: Person | null = null, bd = r;
    for (const p of this.people) { if (p.spec.id === 'jo' && !this.joHere) continue; const d = Math.hypot(p.spec.x - x, p.spec.z - z); if (d < bd) { bd = d; best = p; } }
    return best;
  }

  /** How far away the patrol launch is. */
  launchDist(x: number, z: number): number { return Math.hypot(this.launch.x - x, this.launch.z - z); }

  /** The boat you are on, whichever it is. */
  get vessel(): Craft | null { return this.mode === 'helm' ? this.mine : this.mode === 'ferry' ? this.ferry : null; }

  private ride(c: Craft, dt: number, near: boolean): void {
    const s = SHAPES[c.kind], soft = 1 / (1 + s.L * 0.07), t = this.time, a = this.sea * soft;
    c.g.position.set(c.x, 0.03 + (Math.sin(t * 1.25 + c.bobAt) * 0.07 + Math.sin(t * 0.71 + c.bobAt * 2) * 0.05) * a, c.z);
    c.g.rotation.set(Math.sin(t * 0.93 + c.bobAt) * 0.022 * a, c.yaw, Math.sin(t * 1.13 + c.bobAt * 1.7) * 0.034 * a, 'YXZ');
    if (c.wake) {
      c.wake.mesh.visible = near && (Math.abs(c.v) > 0.3 || c.wake.mesh.visible);
      if (c.wake.mesh.visible) c.wake.update(dt, c.x - Math.sin(c.yaw) * s.L * 0.4, c.z - Math.cos(c.yaw) * s.L * 0.4, c.yaw, c.v, s.B * 0.9);
    }
  }

  private follow(c: Craft, path: [number, number][], dt: number, loop: boolean, top: number, turn: number): boolean {
    const [tx, tz] = path[c.leg], d = Math.hypot(tx - c.x, tz - c.z);
    if (d < (loop ? 14 : c.leg === path.length - 1 ? 3 : 16)) { if (!loop && c.leg === path.length - 1) return true; c.leg = (c.leg + 1) % path.length; }
    c.v += clamp(top - c.v, -4 * dt, 3 * dt);
    c.yaw = turnTo(c.yaw, Math.atan2(tx - c.x, tz - c.z), Math.min(1, dt * turn));
    c.x += Math.sin(c.yaw) * c.v * dt;
    c.z += Math.cos(c.yaw) * c.v * dt;
    return false;
  }

  update(dt: number, cam: THREE.Vector3, px: number, pz: number, night: number, storm: number, frozen: boolean): void {
    this.time += dt;
    this.sea += (0.8 + storm * 1.6 - this.sea) * Math.min(1, dt * 0.3);
    Wake.time.value = this.time;
    Wake.light.value = 1 - night * 0.72;
    for (const f of this.far) f.o.visible = Math.hypot(f.x - cam.x, f.z - cam.z) - f.r < 900;
    for (const c of this.moored) { c.g.visible = Math.hypot(c.x - cam.x, c.z - cam.z) < 420; if (c.g.visible) this.ride(c, dt, false); }
    for (const c of this.traffic) {
      let v = c.cruise;
      const you = this.vessel ?? this.mine;
      if (you && you !== c) { const dx = you.x - c.x, dz = you.z - c.z, d = Math.hypot(dx, dz), L = (SHAPES[c.kind].L + SHAPES[you.kind].L) / 2; if (d < L + 26 && (dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw)) / d > 0.4) v = 0; }
      this.follow(c, c.path!, dt, true, v, c.kind === 'cargo' ? 0.12 : 0.5);
      const d = Math.hypot(c.x - cam.x, c.z - cam.z);
      c.g.visible = d < (c.kind === 'cargo' ? 1400 : 700);
      if (c.g.visible) this.ride(c, dt, d < 320);
      if (c.kind === 'sail') c.body.rotation.z = 0.09;
    }
    if (this.mode === 'ferry') {
      const last = this.ferry.leg >= this.route.length - 1, end = this.route[this.route.length - 1], left = Math.hypot(end[0] - this.ferry.x, end[1] - this.ferry.z);
      if (this.follow(this.ferry, this.route, dt, false, last ? clamp(left * 0.35, 2.5, 24) : 24, 0.75)) this.finishCrossing();
    } else this.ferry.v = 0;
    this.ride(this.ferry, dt, true);
    if (this.mine) {
      if (this.mode === 'helm') this.steer(dt, frozen || !!this.cast);
      else this.mine.v = 0;
      this.ride(this.mine, dt, true);
    }
    for (const b of this.buoys) { b.g.visible = Math.hypot(b.x - cam.x, b.z - cam.z) < 600; b.g.position.set(b.x, Math.sin(this.time * 1.2 + b.p) * 0.12, b.z); b.g.rotation.set(Math.sin(this.time * 0.9 + b.p) * 0.08, 0, Math.cos(this.time * 1.1 + b.p) * 0.08); }
    for (const [i, c] of this.crates.entries()) {
      c.g.visible = Math.hypot(c.x - cam.x, c.z - cam.z) < 420;
      c.g.position.set(c.x, Math.sin(this.time * 1.5 + i) * 0.1, c.z); c.g.rotation.set(Math.sin(this.time + i) * 0.12, i + this.time * 0.05, Math.cos(this.time * 1.2 + i) * 0.12);
      if (Math.hypot(c.x - px, c.z - pz) < (this.mode === 'helm' ? 5.5 : 2)) { this.scatter(i); playSfx('coin'); this.onCrate?.(); }
    }
    this.beam.rotation.y = this.time * 0.55;
    this.beamMat.opacity = night * 0.11;
    this.beam.visible = night > 0.05;
    for (const p of this.people) {
      const d = Math.hypot(p.spec.x - cam.x, p.spec.z - cam.z);
      p.h.group.visible = d < 120 && (p.spec.id !== 'jo' || this.joHere);
      if (!p.h.group.visible) continue;
      if (p.spec.pose === 'sit') {
        p.h.group.position.y = p.y - 0.43;
        for (const [leg, r] of [[p.h.leftLeg, -1.42], [p.h.rightLeg, -1.38]] as const) { leg.rotation.x = r; const l = leg.userData.lower as THREE.Object3D | undefined; if (l) l.rotation.x = 1.36; }
        for (const a of [p.h.leftArm, p.h.rightArm]) { a.rotation.x = -0.42 + Math.sin(this.time + p.spec.idx) * 0.02; const l = a.userData.lower as THREE.Object3D | undefined; if (l) l.rotation.x = -0.75; }
        continue;
      }
      const dx = px - p.spec.x, dz = pz - p.spec.z, close = Math.hypot(dx, dz) < 5 && this.mode === 'ashore' && p.spec.pose !== 'fish';
      p.yaw = turnTo(p.yaw, close ? Math.atan2(dx, dz) : p.spec.yaw, Math.min(1, dt * 4));
      p.h.group.rotation.y = p.yaw;
      const t = this.time * 1.1 + p.spec.idx, low = (m: THREE.Object3D, r: number): void => { const l = m.userData.lower as THREE.Object3D | undefined; if (l) l.rotation.x = r; };
      const b = Math.sin(t) * 0.025;
      if (p.spec.pose === 'work' && !close) { p.h.leftArm.rotation.x = -0.75 + Math.sin(t * 2.2) * 0.2; p.h.rightArm.rotation.x = -0.75 - Math.sin(t * 2.2) * 0.2; low(p.h.leftArm, -0.8); low(p.h.rightArm, -0.8); }
      else if (p.spec.pose === 'fish') { p.h.leftArm.rotation.x = -0.7 + b; p.h.rightArm.rotation.x = -0.8 + b; low(p.h.leftArm, -0.9); low(p.h.rightArm, -0.7); fist(p.h.leftArm, 0.8); fist(p.h.rightArm, 0.8); }
      else if (p.spec.pose === 'fold' && !close) { p.h.leftArm.rotation.x = -0.6 + b; p.h.rightArm.rotation.x = -0.66 + b; low(p.h.leftArm, -1.5); low(p.h.rightArm, -1.5); }
      else { const talk = close ? Math.max(0, Math.sin(this.time * 1.7 + p.spec.idx)) * 0.35 : 0; p.h.leftArm.rotation.x = b; p.h.rightArm.rotation.x = -b - talk; low(p.h.leftArm, -0.18); low(p.h.rightArm, -0.18 - talk * 1.6); }
    }
    const v = this.vessel;
    if (v) {
      const s = SHAPES[v.kind], at = this.mode === 'ferry' ? new THREE.Vector3(0, 4.2, 1.6) : new THREE.Vector3(...s.helm);
      if (s.sits && this.mode === 'helm') at.y += s.helm[1] > 0.3 ? -0.16 : -0.62;
      v.g.updateMatrixWorld(true);
      v.body.localToWorld(at);
      this.stand.copy(at);
      v.body.getWorldQuaternion(this.standQ);
    }
    this.drawTackle(this.mode === 'helm' ? this.stand : new THREE.Vector3(px, 0.5, pz));
  }

  /** Hands on the wheel, or sat at the tiller. */
  poseCrew(me: Human): void {
    const low = (m: THREE.Object3D, r: number): void => { const l = m.userData.lower as THREE.Object3D | undefined; if (l) l.rotation.x = r; };
    const v = this.vessel;
    if (!v) return;
    const sits = this.mode === 'helm' && SHAPES[v.kind].sits;
    if (sits) { me.leftLeg.rotation.x = me.rightLeg.rotation.x = -1.42; low(me.leftLeg, 1.38); low(me.rightLeg, 1.38); }
    else { me.leftLeg.rotation.x = 0.04; me.rightLeg.rotation.x = -0.04; low(me.leftLeg, 0); low(me.rightLeg, 0); }
    if (this.mode === 'helm') { const h = this.cast ? 0.1 : 0; me.leftArm.rotation.x = -0.78 + h; me.rightArm.rotation.x = -0.78 + h; low(me.leftArm, -0.72); low(me.rightArm, -0.72); fist(me.leftArm, 0.9); fist(me.rightArm, 0.9); }
    else { me.leftArm.rotation.x = me.rightArm.rotation.x = 0.02; low(me.leftArm, -0.15); low(me.rightArm, -0.15); }
  }

  get camDist(): number { const v = this.vessel; return v ? SHAPES[v.kind].cam : 6; }
  /** People and things the soft-shadow pass should leave alone. */
  crew(): THREE.Object3D[] { return [...this.people.map((p) => p.h.group), ...[...this.traffic, this.ferry, this.mine].flatMap((c) => (c?.wake ? [c.wake.mesh] : [])), this.beam, this.line]; }
}
