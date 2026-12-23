import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WORLD_FX } from './cinematic';
import { buildTruck, carMaterial } from './cars';
import { buildHuman, fist, type Human } from './humans';
import type { LightSource } from './lightPool';
import { stageAt, type RoadSave, type Site, type Stage } from '../systems/roads';

const CONES = 16, SITES = 3, AMBER = '#ffa21f', FAR_AWAY = 420;
const flat = (): THREE.PlaneGeometry => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2) as THREE.PlaneGeometry;

function tint(g: THREE.BufferGeometry, hex: string, x = 0, y = 0, z = 0): THREE.BufferGeometry {
  const n = (g.index ? g.toNonIndexed() : g).translate(x, y, z), c = new THREE.Color(hex), a = new Float32Array(n.getAttribute('position').count * 3);
  for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
  n.setAttribute('color', new THREE.BufferAttribute(a, 3));
  n.deleteAttribute('uv');
  return n;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, col: string, rx = 0, ry = 0): THREE.BufferGeometry => tint(new THREE.BoxGeometry(w, h, d).rotateX(rx).rotateY(ry), col, x, y, z);
const tube = (r0: number, r1: number, h: number, x: number, y: number, z: number, col: string, turn = 0, seg = 18): THREE.BufferGeometry => { const g = new THREE.CylinderGeometry(r0, r1, h, seg); if (turn) g.rotateZ(turn); return tint(g, col, x, y, z); };

/** A broken hole (or a tidy square patch) as seen from above: colour with a ragged edge, and which way every bit of it leans. */
function decal(patch: boolean): { map: THREE.DataTexture; normal: THREE.DataTexture } {
  const S = 256;
  let q = patch ? 977 : 4211;
  const r = (): number => (q = (q * 16807) % 2147483647) / 2147483647;
  const lattice = Array.from({ length: 64 * 64 }, r);
  const at = (x: number, y: number): number => lattice[((y & 63) << 6) | (x & 63)];
  const noise = (x: number, y: number): number => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v); return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t; };
  const h = new Float32Array(S * S), edge = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x / S) * 2 - 1, v = (y / S) * 2 - 1, i = y * S + x;
    const d = patch ? Math.max(Math.abs(u), Math.abs(v)) + (noise(u * 9 + 20, v * 9 + 20) - 0.5) * 0.05 : Math.hypot(u, v) + (noise(u * 2.6 + 9, v * 2.6 + 9) - 0.5) * 0.42 + (noise(u * 9 + 30, v * 9 + 4) - 0.5) * 0.16;
    edge[i] = d;
    const lip = patch ? 0.9 : 0.66, drop = Math.max(0, Math.min(1, (lip - d) / (patch ? 0.03 : 0.1)));
    h[i] = patch ? drop * 0.35 + noise(x * 0.42, y * 0.42) * 0.22 : -drop * 2.6 - (d < 0.45 ? (0.45 - d) * 2.2 : 0) + (drop > 0 ? noise(x * 0.16, y * 0.16) * 1.5 + noise(x * 0.5, y * 0.5) * 0.7 : noise(x * 0.5, y * 0.5) * 0.4);
  }
  const col = new Uint8Array(S * S * 4), nor = new Uint8Array(S * S * 4);
  const H = (x: number, y: number): number => h[Math.max(0, Math.min(S - 1, y)) * S + Math.max(0, Math.min(S - 1, x))];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, d = edge[i], grit = noise(x * 0.55, y * 0.55), chip = noise(x * 0.17 + 5, y * 0.17 + 5);
    let c: [number, number, number], a: number;
    if (patch) {
      const seam = d > 0.84 && d < 0.93;
      c = seam ? [17, 17, 18] : [36 + grit * 22, 36 + grit * 22, 38 + grit * 22];
      a = d < 0.93 ? 1 : 0;
    } else {
      const wall = Math.max(0, 1 - Math.abs(d - 0.6) / 0.09), crack = Math.abs(noise(x * 0.045 + 40, y * 0.045 + 40) - 0.5) < 0.022 ? 1 : 0;
      const stone = chip > 0.62 ? 1.45 : 1, dust = 0.72 + grit * 0.55;
      c = d < 0.66 ? [58 * dust * stone * (1 - wall * 0.72), 50 * dust * stone * (1 - wall * 0.72), 42 * dust * stone * (1 - wall * 0.72)] : [22, 22, 23];
      a = d < 0.68 ? 1 : crack * Math.max(0, 1 - (d - 0.68) / 0.3) * 0.85 + Math.max(0, 0.45 - (d - 0.68) * 3.2);
    }
    col.set([Math.min(255, c[0]), Math.min(255, c[1]), Math.min(255, c[2]), Math.max(0, Math.min(1, a)) * 255], i * 4);
    const nx = (H(x - 1, y) - H(x + 1, y)) * 0.9, ny = (H(x, y - 1) - H(x, y + 1)) * 0.9, l = Math.hypot(nx, ny, 1);
    nor.set([(nx / l) * 127 + 128, (ny / l) * 127 + 128, (1 / l) * 127 + 128, 255], i * 4);
  }
  const tex = (data: Uint8Array<ArrayBuffer>, srgb: boolean): THREE.DataTexture => {
    const t = new THREE.DataTexture(data, S, S);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
    return t;
  };
  return { map: tex(col, true), normal: tex(nor, false) };
}

function coneShape(): THREE.BufferGeometry {
  const p = (r: number, y: number): THREE.Vector2 => new THREE.Vector2(r, y), ring = (a: number, b: number, col: string): THREE.BufferGeometry => tint(new THREE.LatheGeometry([p(0.155 - a * 0.165, a), p(0.155 - b * 0.165, b)], 20), col);
  return mergeGeometries([box(0.4, 0.045, 0.4, 0, 0.022, 0, '#1c1c1e'), ring(0.04, 0.27, '#f0520f'), ring(0.27, 0.42, '#f3f3ee'), ring(0.42, 0.53, '#f0520f'), ring(0.53, 0.62, '#f3f3ee'), ring(0.62, 0.74, '#f0520f'), tint(new THREE.CircleGeometry(0.034, 14).rotateX(-Math.PI / 2), '#a83408', 0, 0.74, 0)])!;
}

function sign(lines: string[], diamond: boolean): THREE.Group {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const x = c.getContext('2d')!;
  x.translate(256, 256);
  if (diamond) x.rotate(Math.PI / 4);
  const s = diamond ? 350 : 500, hgt = diamond ? 350 : 250;
  x.fillStyle = '#111'; x.beginPath(); x.roundRect(-s / 2, -hgt / 2, s, hgt, 26); x.fill();
  x.fillStyle = '#f7801e'; x.beginPath(); x.roundRect(-s / 2 + 5, -hgt / 2 + 5, s - 10, hgt - 10, 22); x.fill();
  x.strokeStyle = '#111'; x.lineWidth = 8; x.beginPath(); x.roundRect(-s / 2 + 18, -hgt / 2 + 18, s - 36, hgt - 36, 14); x.stroke();
  if (diamond) x.rotate(-Math.PI / 4);
  x.fillStyle = '#111'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '900 84px "Arial Narrow", Arial, sans-serif';
  lines.forEach((l, i) => x.fillText(l, 0, (i - (lines.length - 1) / 2) * 84));
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const g = new THREE.Group(), size = diamond ? 1.5 : 1.3;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.5, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.12 }));
  face.position.y = diamond ? 1.25 : 1; face.rotation.y = Math.PI;
  const legs = new THREE.Mesh(mergeGeometries([box(0.05, 1.7, 0.05, 0, 0.85, 0.05, '#5d6166'), box(1.1, 0.05, 0.05, 0, 0.06, 0.05, '#5d6166'), box(0.05, 0.05, 1.0, 0, 0.06, 0.05, '#5d6166'), box(0.42, 0.13, 0.26, 0, 0.12, 0.05, '#b9793a')])!, paintMat);
  legs.castShadow = face.castShadow = true;
  g.add(face, legs);
  return g;
}

const paintMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.12 });

/** A ride-on tandem roller. Its drums are separate, so they turn. */
function roller(): { g: THREE.Group; drums: THREE.Mesh[] } {
  const Y = '#f2b21b', K = '#1d1f22', g = new THREE.Group();
  const body = new THREE.Mesh(mergeGeometries([
    box(1.1, 0.62, 1.15, 0, 0.98, 0.62, Y), box(1.04, 0.1, 1.05, 0, 1.33, 0.6, K), box(1.16, 0.34, 1.25, 0, 0.78, -0.5, Y), box(0.5, 0.12, 0.45, 0, 1.12, -0.62, K), box(0.5, 0.55, 0.1, 0, 1.36, -0.86, K, -0.15),
    ...[-1, 1].flatMap((s) => [box(0.09, 0.5, 0.5, s * 0.62, 0.62, 0.98, Y), box(0.09, 0.5, 0.5, s * 0.62, 0.62, -0.98, Y), box(0.05, 1.35, 0.05, s * 0.5, 1.95, -1.0, K), box(0.05, 1.35, 0.05, s * 0.5, 1.95, 0.16, K)]),
    box(1.25, 0.07, 1.45, 0, 2.64, -0.42, Y), box(0.7, 0.16, 0.05, 0, 1.0, 1.2, K), box(0.05, 0.42, 0.05, 0, 1.36, -0.02, K, -0.5), tint(new THREE.TorusGeometry(0.17, 0.02, 6, 18).rotateX(-1.1), K, 0, 1.56, -0.12),
    tube(0.03, 0.03, 0.5, 0.42, 1.55, 0.9, K), box(0.12, 0.09, 0.03, -0.38, 1.12, 1.2, '#fff2c8'), box(0.12, 0.09, 0.03, 0.38, 1.12, 1.2, '#fff2c8'),
  ])!, paintMat);
  body.castShadow = true;
  const steel = new THREE.MeshStandardMaterial({ color: '#8b8f94', roughness: 0.34, metalness: 0.85 });
  const drums = [0.98, -0.98].map((z) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 1.12, 28).rotateZ(Math.PI / 2), steel); m.position.set(0, 0.46, z); m.castShadow = true; g.add(m); return m; });
  g.add(body);
  return { g, drums };
}

type Tool = 'shovel' | 'breaker' | 'rake' | 'paddle';
function tool(kind: Tool): THREE.Mesh {
  const W = '#a9793f', S = '#7c8288', K = '#23262a';
  const parts = kind === 'breaker'
    ? [box(0.17, 0.42, 0.17, 0, 0.78, 0, '#e0a11a'), tube(0.05, 0.05, 0.26, 0, 0.46, 0, K), tube(0.018, 0.03, 0.36, 0, 0.17, 0, S), tube(0.02, 0.02, 0.52, 0, 1.03, 0, K, Math.PI / 2)]
    : kind === 'paddle'
      ? [tube(0.018, 0.018, 1.9, 0, 0.95, 0, S), tint(new THREE.CylinderGeometry(0.3, 0.3, 0.02, 8).rotateX(Math.PI / 2).rotateZ(Math.PI / 8), '#c4201c', 0, 1.98, 0), box(0.36, 0.09, 0.026, 0, 1.98, 0, '#f4f4f0')]
      : [tube(0.016, 0.016, 1.45, 0, 0.8, 0, W), kind === 'rake' ? box(0.72, 0.09, 0.03, 0, 0.05, 0, S) : box(0.23, 0.3, 0.025, 0, 0.1, 0.02, S, 0.25)];
  const m = new THREE.Mesh(mergeGeometries(parts)!, paintMat);
  m.castShadow = true;
  return m;
}

interface Worker { h: Human; tool: THREE.Mesh; kind: Tool; home: THREE.Vector3; yaw: number; phase: number; jump: number; away: number }
interface Rig { root: THREE.Group; truck: THREE.Group; roller: { g: THREE.Group; drums: THREE.Mesh[] }; board: THREE.Mesh[]; crew: Worker[]; signs: THREE.Group[]; barrier: THREE.Mesh; heap: THREE.Mesh; steam: THREE.Points; light: LightSource; side: number; key: number; roll: number }
interface Cone { home: THREE.Vector3; pos: THREE.Vector3; vel: THREE.Vector3; turn: THREE.Quaternion; spin: THREE.Vector3; loose: boolean; on: boolean }

export interface RoadHooks { scene: THREE.Scene; sources: LightSource[]; save: () => RoadSave; gait: (h: Human, swing: number) => void; floor: (x: number, z: number) => number; onCone: (first: boolean) => void; onShout: () => void }

/** Everything you can see of the state of the roads: holes, patches, and the crews out mending them. */
export class Roadworks {
  private holes: THREE.InstancedMesh;
  private patches: THREE.InstancedMesh;
  private cones: THREE.InstancedMesh;
  private cone: Cone[] = [];
  private rigs: (Rig | null)[] = Array(SITES).fill(null);
  private drawn = '';
  private d = new THREE.Object3D();
  private time = 0;
  private cross = 0;
  readonly soft: THREE.Object3D[] = [];

  constructor(private o: RoadHooks) {
    const mk = (patch: boolean, n: number): THREE.InstancedMesh => {
      const t = decal(patch), mat = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normal, normalScale: new THREE.Vector2(patch ? 0.6 : 1.5, patch ? 0.6 : 1.5), transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
      const m = new THREE.InstancedMesh(flat(), mat, n);
      m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.renderOrder = patch ? 1 : 2;
      o.scene.add(m); this.soft.push(m);
      return m;
    };
    this.patches = mk(true, 40);
    this.holes = mk(false, 60);
    this.cones = new THREE.InstancedMesh(coneShape(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }), CONES * SITES);
    this.cones.castShadow = true; this.cones.frustumCulled = false; this.cones.count = 0;
    o.scene.add(this.cones);
    for (let i = 0; i < CONES * SITES; i++) this.cone.push({ home: new THREE.Vector3(), pos: new THREE.Vector3(), vel: new THREE.Vector3(), turn: new THREE.Quaternion(), spin: new THREE.Vector3(), loose: false, on: false });
  }

  private rig(i: number): Rig {
    const had = this.rigs[i];
    if (had) return had;
    const root = new THREE.Group(), truck = new THREE.Group(), van = new THREE.Mesh(buildTruck('van'), carMaterial('#f39a1c'));
    van.castShadow = true;
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.16, 12), new THREE.MeshBasicMaterial({ color: AMBER }));
    beacon.position.set(0, 2.78, 1.4);
    truck.add(van, beacon);
    const board: THREE.Mesh[] = [beacon], back = new THREE.Mesh(mergeGeometries([box(2.1, 1.05, 0.08, 0, 1.95, 0, '#15171a'), box(0.09, 1.5, 0.09, 0, 0.9, 0.08, '#5d6166'), box(1.3, 0.2, 1.5, 0, 0.5, 0.5, '#f0890f'), box(0.08, 0.08, 1.2, 0, 0.45, 1.6, '#5d6166'), ...[-1, 1].map((s) => tube(0.3, 0.3, 0.16, s * 0.72, 0.3, 0.5, '#17181a', Math.PI / 2))])!, paintMat);
    back.castShadow = true;
    const trailer = new THREE.Group(); trailer.add(back); trailer.position.z = -24; trailer.name = 'trailer';
    const bulb = new THREE.SphereGeometry(0.05, 8, 6);
    // An arrow: shaft, then head. Drawn pointing to +x and turned round to suit
    for (const [x, y] of [[-0.8, 0], [-0.55, 0], [-0.3, 0], [-0.05, 0], [0.2, 0], [0.45, 0], [0.8, 0], [0.62, 0.18], [0.44, 0.34], [0.62, -0.18], [0.44, -0.34]]) {
      const b = new THREE.Mesh(bulb, new THREE.MeshBasicMaterial({ color: AMBER }));
      b.position.set(x, 1.95 + y, -0.07); trailer.add(b); board.push(b);
    }
    root.add(trailer);
    const signs = [sign(['ROAD', 'WORK', 'AHEAD'], true), sign(['LANE', 'CLOSED'], false)];
    const barrier = new THREE.Mesh(mergeGeometries([...Array.from({ length: 9 }, (_, k) => box(0.3, 0.2, 0.04, -1.2 + k * 0.3, 0.95, 0, k % 2 ? '#f3f3ee' : '#e8500f')), ...[-1, 1].flatMap((s) => [box(0.05, 1.1, 0.05, s * 1.1, 0.55, 0.1, '#d9dbdc', 0.18), box(0.05, 1.1, 0.05, s * 1.1, 0.55, -0.1, '#d9dbdc', -0.18)])])!, paintMat);
    barrier.castShadow = true; barrier.position.z = -9;
    const heapG = new THREE.SphereGeometry(0.75, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed(), hp = heapG.getAttribute('position');
    for (let k = 0; k < hp.count; k++) { const a = Math.sin(hp.getX(k) * 23.1 + hp.getZ(k) * 41.7) * 0.05; hp.setXYZ(k, hp.getX(k) * (1 + a), hp.getY(k) * 0.55 * (1 + a), hp.getZ(k) * (1 - a)); }
    heapG.computeVertexNormals();
    const heap = new THREE.Mesh(heapG, new THREE.MeshStandardMaterial({ color: '#2a2a2c', roughness: 1 }));
    heap.castShadow = true;
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(36 * 3), 3));
    const steam = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#e8ecee', size: 1.25, transparent: true, opacity: 0.045, depthWrite: false, map: puff() }));
    steam.frustumCulled = false; this.soft.push(steam);
    const rl = roller();
    const crew: Worker[] = (['breaker', 'shovel', 'rake'] as Tool[]).map((kind, k) => {
      const h = buildHuman(11 + i * 7 + k * 3, false, { jacket: ['#e8671a', '#d7e021', '#e8671a'][k], pants: '#23304a', hat: ['#f4f4f0', '#f2c21b', '#f2c21b'][k], stripe: '#eef2f0' }), t = tool(kind);
      h.group.add(t); root.add(h.group);
      return { h, tool: t, kind, home: new THREE.Vector3(), yaw: 0, phase: k * 1.7 + i, jump: 0, away: 0 };
    });
    root.add(truck, rl.g, ...signs, barrier, heap, steam);
    this.o.scene.add(root);
    const light: LightSource = { pos: new THREE.Vector3(), color: new THREE.Color('#ffe2b0'), intensity: 0, distance: 22, decay: 1.4, night: true };
    this.o.sources.push(light);
    return (this.rigs[i] = { root, truck, roller: rl, board, crew, signs, barrier, heap, steam, light, side: 1, key: 0, roll: 0 });
  }

  /** Site space: +z is the way traffic runs, +x the driver's left. */
  private yaw(q: Site): number { return q.vertical ? (q.dir > 0 ? 0 : Math.PI) : q.dir > 0 ? Math.PI / 2 : -Math.PI / 2; }

  private lay(i: number, q: Site): void {
    const g = this.rig(i), yaw = this.yaw(q), y = this.o.floor(q.x, q.z);
    const cx = q.vertical ? q.lane : q.x, cz = q.vertical ? q.z : q.lane, C = Math.cos(yaw), S = Math.sin(yaw);
    g.key = q.hole;
    g.root.position.set(cx, y, cz);
    g.root.rotation.y = yaw;
    // Which side the open lane is on, as the driver sees it
    const ox = (q.vertical ? q.other : q.x) - cx, oz = (q.vertical ? q.z : q.other) - cz;
    g.side = Math.sign(ox * C - oz * S) || 1;
    const s = g.side, half = Math.abs(q.lane - q.other) / 2;
    g.truck.position.set(-s * 0.25, 0, 8.6);
    const trailer = g.root.getObjectByName('trailer')!;
    trailer.children.forEach((b, k) => { if (k) b.position.x = Math.abs(b.position.x) * Math.sign(b.position.x) * (b.userData.flip === s ? 1 : b.userData.flip === undefined ? s : -1); b.userData.flip = s; });
    g.signs[0].position.set(-s * 0.35, 0, -44); g.signs[1].position.set(-s * 0.3, 0, -30.5);
    for (const b of [...g.signs, g.barrier]) { b.userData.hit = 0; b.rotation.x = 0; b.position.y = 0; }
    g.heap.position.set(-s * 0.9, 0, -5);
    g.crew[0].home.set(-s * 0.35, 0, -0.95); g.crew[0].yaw = 0;
    g.crew[1].home.set(-s * 1.05, 0, -3.9); g.crew[1].yaw = 0.5 * s;
    g.crew[2].home.set(s * 0.3, 0, 1.7); g.crew[2].yaw = Math.PI;
    g.light.pos.set(cx + S * -3, y + 4.6, cz + C * -3);
    // Cones: slanting across the closed lane, along its edge, and round the end
    for (let k = 0; k < CONES; k++) {
      const lx = k < 6 ? s * (-half + (k / 5) * half * 2) : k < 15 ? s * half : s * (half - 1.1), lz = k < 6 ? -37 + k * 2.6 : k < 15 ? -20 + (k - 6) * 4 : 14;
      const c = this.cone[i * CONES + k];
      c.home.set(cx + lx * C + lz * S, y, cz - lx * S + lz * C);
      c.pos.copy(c.home); c.vel.set(0, 0, 0); c.spin.set(0, 0, 0); c.turn.setFromAxisAngle(new THREE.Vector3(0, 1, 0), k * 0.7); c.loose = false; c.on = true;
    }
  }

  /** Something solid here? Trucks, rollers, sign boards. Returns the way out. */
  contact(x: number, z: number, r: number): { x: number; z: number; depth: number } | null {
    for (const [i, g] of this.rigs.entries()) {
      if (!g || !g.root.visible || !this.o.save().sites[i]) continue;
      const dx = x - g.root.position.x, dz = z - g.root.position.z;
      if (dx * dx + dz * dz > 2500) continue;
      const C = Math.cos(g.root.rotation.y), S = Math.sin(g.root.rotation.y), lx = dx * C - dz * S, lz = dx * S + dz * C;
      const solid: [number, number, number, number][] = [[g.truck.position.x, g.truck.position.z, 1.05, 3.2], [0, -23.5, 1, 0.9], [g.roller.g.position.x, g.roller.g.position.z, 0.62, 1.45]];
      for (const [bx, bz, hx, hz] of solid) {
        const px = hx + r - Math.abs(lx - bx), pz = hz + r - Math.abs(lz - bz);
        if (px <= 0 || pz <= 0) continue;
        const nx = px < pz ? Math.sign(lx - bx) || 1 : 0, nz = px < pz ? 0 : Math.sign(lz - bz) || 1;
        return { x: nx * C + nz * S, z: -nx * S + nz * C, depth: Math.min(px, pz) };
      }
    }
    return null;
  }

  /** Is somebody breaking up the road near enough to hear? */
  loud(at: THREE.Vector3): boolean { return this.o.save().sites.some((q) => q && stageAt(q.t).stage === 'dig' && Math.hypot(q.x - at.x, q.z - at.z) < 34); }
  crew(): THREE.Object3D[] { return this.rigs.flatMap((g) => (g?.root.visible ? g.crew.map((w) => w.h.group) : [])); }

  private spade: THREE.Mesh | null = null;
  /** You, with a shovel. */
  dig(h: Human, on: boolean): void {
    if (this.spade) this.spade.visible = on;
    if (!on) return;
    if (!this.spade) h.group.add((this.spade = tool('shovel')));
    const a = Math.sin(this.time * 4.2), lift = Math.max(0, a);
    this.spade.position.set(0.1, 0.02 + lift * 0.34, 0.66 + lift * 0.1); this.spade.rotation.set(-0.3 + lift * 0.45, 0, 0.12);
    h.leftArm.rotation.set(-0.62 - lift * 0.55, 0, 0.12); h.rightArm.rotation.set(-0.95 - lift * 0.45, 0, -0.32);
    lower(h.leftArm, -0.5); lower(h.rightArm, -0.35);
    fist(h.leftArm, 1); fist(h.rightArm, 1);
    h.leftArm.userData.held = h.rightArm.userData.held = true;
  }

  /** The crew at work nearest to here, for a word with the foreman. */
  foreman(x: number, z: number): number {
    return this.rigs.findIndex((g) => { if (!g || !g.root.visible) return false; const p = g.crew[1].h.group.getWorldPosition(new THREE.Vector3()); return Math.hypot(p.x - x, p.z - z) < 2.6; });
  }
  blips(): { x: number; z: number }[] { return this.o.save().sites.flatMap((q) => (q ? [{ x: q.x, z: q.z }] : [])); }

  /** `car` is what you are driving; without one, cones and crew leave you alone. */
  update(dt: number, at: THREE.Vector3, car: { pos: THREE.Vector3; yaw: number; speed: number; half: number } | null): void {
    this.time += dt;
    this.cross = Math.max(0, this.cross - dt);
    const s = this.o.save(), wet = WORLD_FX.uDamp.value, night = WORLD_FX.uNight.value;
    const key = `${s.n}|${s.filled}|${s.holes.length}|${s.patches.length}`;
    if (key !== this.drawn) {
      this.drawn = key;
      const put = (m: THREE.InstancedMesh, k: number, x: number, z: number, w: number, d: number, turn: number): void => { this.d.position.set(x, this.o.floor(x, z) + 0.014, z); this.d.rotation.set(0, turn, 0); this.d.scale.set(w, 1, d); this.d.updateMatrix(); m.setMatrixAt(k, this.d.matrix); };
      s.holes.forEach((h, k) => put(this.holes, k, h.x, h.z, h.r * 3, h.r * (2.5 + (h.id % 3) * 0.4), h.id * 1.3));
      s.patches.forEach((h, k) => put(this.patches, k, h.x, h.z, h.r * 2.7, h.r * 3, 0));
      this.holes.count = s.holes.length; this.patches.count = s.patches.length;
      this.holes.instanceMatrix.needsUpdate = this.patches.instanceMatrix.needsUpdate = true;
      this.d.rotation.set(0, 0, 0); this.d.scale.setScalar(1);
    }
    (this.holes.material as THREE.MeshStandardMaterial).roughness = 0.95 - wet * 0.88; // full of rain

    for (let i = 0; i < SITES; i++) {
      const q = s.sites[i], had = this.rigs[i];
      const show = !!q && Math.hypot(q.x - at.x, q.z - at.z) < FAR_AWAY;
      if (!q || !show) {
        if (had?.root.visible) { had.root.visible = false; had.light.intensity = 0; had.key = 0; for (let k = 0; k < CONES; k++) this.cone[i * CONES + k].on = false; }
        continue;
      }
      const g = this.rig(i);
      if (g.key !== q.hole) this.lay(i, q);
      g.root.visible = true;
      g.light.intensity = 26;
      this.work(g, q, dt, car, night);
    }
    this.knock(dt, car);
  }

  private work(g: Rig, q: Site, dt: number, car: { pos: THREE.Vector3; yaw: number; speed: number; half: number } | null, night: number): void {
    const { stage, k } = stageAt(q.t), s = g.side, on = this.time % 1.1 < 0.62;
    g.board.forEach((b, i) => (b.material as THREE.MeshBasicMaterial).color.set(AMBER).multiplyScalar(i === 0 ? (Math.sin(this.time * 9) > 0 ? 2.6 : 0.15) : on ? 1.5 + night * 1.4 : 0.06));
    // Tarmac comes off the truck in a heap and goes into the hole
    const heap = stage === 'setup' ? 0 : stage === 'dig' ? k : stage === 'fill' ? 1 - k * 0.92 : 0.08;
    g.heap.visible = heap > 0.05; g.heap.scale.setScalar(0.3 + heap * 0.75);
    const r = g.roller, rolling = stage === 'roll';
    const goal = rolling ? Math.sin(this.time * 0.75) * 2.9 : 4.1, before = r.g.position.z;
    r.g.position.set(rolling ? 0 : -s * 0.3, 0, before + THREE.MathUtils.clamp(goal - before, -1.6 * dt, 1.6 * dt));
    if (!g.roll) { r.g.position.z = goal; g.roll = 1; }
    r.drums.forEach((d) => (d.rotation.x += (r.g.position.z - before) / 0.46));
    const p = g.steam.geometry.getAttribute('position') as THREE.BufferAttribute, hot = stage === 'fill' || rolling;
    g.steam.visible = hot;
    if (hot) { for (let i = 0; i < p.count; i++) { const a = (this.time * 0.32 + i / p.count) % 1; p.setXYZ(i, Math.sin(i * 7.1) * 0.8 + Math.sin(this.time + i) * 0.2, 0.1 + a * 1.9, Math.cos(i * 3.7) * 0.9 - a * 0.4); } p.needsUpdate = true; }
    g.crew.forEach((w, i) => this.labour(g, w, i, stage, dt, car));
    // Signs and the barrier go over if you drive into them, and stay down
    for (const b of [...g.signs, g.barrier]) {
      if (car && !b.userData.hit && Math.abs(car.speed) > 1.5) {
        const p = b.getWorldPosition(new THREE.Vector3()), dx = p.x - car.pos.x, dz = p.z - car.pos.z, S = Math.sin(car.yaw), C = Math.cos(car.yaw);
        if (Math.abs(dx * S + dz * C) < car.half + 1.3 && Math.abs(dx * C - dz * S) < (b === g.barrier ? 1.9 : 1.35)) { b.userData.hit = Math.cos(car.yaw - g.root.rotation.y) * Math.sign(car.speed) >= 0 ? 1 : -1; b.userData.v = 1 + Math.abs(car.speed) * 0.3; this.o.onCone(false); }
      }
      if (b.userData.hit) { b.userData.v += dt * 9; b.rotation.x = Math.min(1.5, Math.abs(b.rotation.x) + b.userData.v * dt) * b.userData.hit; b.position.y = 0.05; }
    }
  }

  private labour(g: Rig, w: Worker, i: number, stage: Stage, dt: number, car: { pos: THREE.Vector3; yaw: number; speed: number } | null): void {
    const h = w.h, t = this.time * (w.kind === 'breaker' ? 1 : 1.9) + w.phase, rides = i === 2 && stage === 'roll';
    // Somebody driving at them: get out of the way first, shout second
    if (car && Math.abs(car.speed) > 5) {
      const p = h.group.getWorldPosition(new THREE.Vector3()), dx = p.x - car.pos.x, dz = p.z - car.pos.z, f = (dx * Math.sin(car.yaw) + dz * Math.cos(car.yaw)) * Math.sign(car.speed), side = Math.abs(dx * Math.cos(car.yaw) - dz * Math.sin(car.yaw));
      if (f > -1 && f < Math.abs(car.speed) * 0.9 && side < 2.4 && w.jump <= 0) { w.jump = 3.4; this.o.onShout(); }
    }
    w.jump = Math.max(0, w.jump - dt);
    const off = w.jump > 0 ? 1 : 0;
    w.away += (off - w.away) * Math.min(1, dt * (off ? 7 : 1.4));
    const hop = off ? Math.sin(Math.min(1, w.away) * Math.PI) * 0.35 : 0;
    if (rides) { // up on the roller
      const r = g.roller.g.position;
      h.group.position.set(r.x, 0.34, r.z - 0.62); h.group.rotation.set(0, 0, 0);
      h.leftLeg.rotation.x = h.rightLeg.rotation.x = -1.45; lower(h.leftLeg, 1.35); lower(h.rightLeg, 1.35);
      h.leftArm.rotation.set(-0.95, 0, 0.12); h.rightArm.rotation.set(-0.95, 0, -0.12);
      w.tool.visible = false;
      return;
    }
    const clear = i === 0 && stage !== 'dig' ? 1.3 : i === 2 && stage !== 'fill' ? 0.4 : 0; // out from under the roller
    h.group.position.set(w.home.x - g.side * (w.away * 3.1 + clear), hop, w.home.z - w.away * 0.6);
    h.group.rotation.set(0, w.yaw, 0);
    lower(h.leftLeg, 0.12); lower(h.rightLeg, 0.12);
    h.leftLeg.rotation.x = -0.12; h.rightLeg.rotation.x = 0.1;
    fist(h.leftArm, 1); fist(h.rightArm, 1);
    w.tool.visible = w.away < 0.3 && (w.kind !== 'breaker' || stage === 'dig');
    const idle = stage === 'setup' || stage === 'pack' || (w.kind === 'breaker' && stage !== 'dig') || (w.kind === 'rake' && stage !== 'fill');
    if (w.away > 0.3) { h.leftArm.rotation.set(-2.5, 0, -0.35); h.rightArm.rotation.set(-2.2, 0, 0.35); return; } // both arms up at you
    if (w.kind === 'breaker' && stage !== 'dig') { h.leftArm.rotation.set(-0.35, 0, -0.22); h.rightArm.rotation.set(-0.35, 0, 0.22); lower(h.leftArm, -1.15); lower(h.rightArm, -1.15); return; } // hands on hips, watching
    if (w.kind === 'breaker') {
      const j = idle ? 0 : (Math.sin(this.time * 74) * 0.5 + 0.5) * 0.028;
      w.tool.position.set(0, j, 0.42); w.tool.rotation.set(0, 0, 0);
      h.leftArm.rotation.set(-0.62 - j, 0, -0.1); h.rightArm.rotation.set(-0.62 - j, 0, 0.1);
      lower(h.leftArm, -0.55); lower(h.rightArm, -0.55);
    } else {
      const a = idle ? 0 : Math.sin(t), lift = w.kind === 'shovel' ? Math.max(0, a) : 0, push = w.kind === 'rake' ? a * 0.28 : 0;
      w.tool.position.set(0.1, lift * 0.34, (w.kind === 'rake' ? 0.98 : 0.66) + push + lift * 0.1);
      w.tool.rotation.set(w.kind === 'rake' ? -0.52 : -0.3 + lift * 0.45, 0, 0.12);
      h.leftArm.rotation.set(-0.62 - lift * 0.55 - push, 0, 0.12); h.rightArm.rotation.set(-0.95 - lift * 0.45 - push, 0, -0.32);
      lower(h.leftArm, -0.5); lower(h.rightArm, -0.35);
      h.group.rotation.y = w.yaw + (w.kind === 'shovel' && !idle ? Math.cos(t) * 0.42 : 0);
    }
  }

  /** Cones go flying, roll and settle. Nobody puts them back until the next job. */
  private knock(dt: number, car: { pos: THREE.Vector3; yaw: number; speed: number; half: number } | null): void {
    let n = 0;
    const q = new THREE.Quaternion(), e = new THREE.Vector3();
    for (const c of this.cone) {
      if (!c.on) continue;
      if (car && Math.abs(car.speed) > 1) {
        const dx = c.pos.x - car.pos.x, dz = c.pos.z - car.pos.z, S = Math.sin(car.yaw), C = Math.cos(car.yaw), f = dx * S + dz * C, l = dx * C - dz * S;
        if (Math.abs(f) < car.half + 1.2 && Math.abs(l) < 1.18 && c.pos.y < 1.2) {
          const v = Math.abs(car.speed), dir = Math.sign(car.speed);
          c.vel.set(S * dir * v * 1.05 + C * l * 2.4, 1.4 + v * 0.14, C * dir * v * 1.05 - S * l * 2.4);
          c.spin.set((Math.random() - 0.5) * v * 1.3, (Math.random() - 0.5) * v, (Math.random() - 0.5) * v * 1.3);
          c.pos.addScaledVector(c.vel, 0.03);
          c.loose = true;
          this.o.onCone(this.cross <= 0);
          this.cross = 6;
        }
      }
      if (c.loose) {
        c.vel.y -= 11 * dt;
        c.pos.addScaledVector(c.vel, dt);
        const sp = c.spin.length();
        if (sp > 0.02) c.turn.premultiply(q.setFromAxisAngle(e.copy(c.spin).normalize(), sp * dt));
        const floor = this.o.floor(c.pos.x, c.pos.z) + 0.16;
        if (c.pos.y < floor) {
          c.pos.y = floor;
          c.vel.y = c.vel.y < -1.2 ? -c.vel.y * 0.34 : 0;
          const rub = Math.pow(0.12, dt); c.vel.x *= rub; c.vel.z *= rub; c.spin.multiplyScalar(Math.pow(0.06, dt));
          e.set(0, 1, 0).applyQuaternion(c.turn); // comes to rest on its side
          if (Math.hypot(c.vel.x, c.vel.z) < 1.2) { q.setFromUnitVectors(e, new THREE.Vector3(e.x, 0.12, e.z).normalize()); c.turn.premultiply(new THREE.Quaternion().slerp(q, Math.min(1, dt * 6))); if (Math.hypot(c.vel.x, c.vel.z) < 0.1) c.loose = false; }
        }
      }
      this.d.position.copy(c.pos); this.d.quaternion.copy(c.turn); this.d.scale.setScalar(1); this.d.updateMatrix();
      this.cones.setMatrixAt(n++, this.d.matrix);
    }
    this.d.quaternion.identity();
    this.cones.count = n;
    this.cones.instanceMatrix.needsUpdate = true;
  }
}

function lower(limb: THREE.Object3D, x: number): void { const l = limb.userData.lower as THREE.Object3D | undefined; if (l) l.rotation.x = x; }

let puffMap: THREE.CanvasTexture | null = null;
function puff(): THREE.CanvasTexture {
  if (puffMap) return puffMap;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return (puffMap = new THREE.CanvasTexture(c));
}
