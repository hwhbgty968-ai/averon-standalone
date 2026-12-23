import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CITY_CELLS, type Cell } from '../systems/cityPlan';
import { WORLD_FX } from './cinematic';
import { ELBOW, HIP, KNEE, SHOULDER, buildHuman, crowdGeometry, crowdLook, type Human } from './humans';

const tint = (g: THREE.BufferGeometry, hex: string): THREE.BufferGeometry => {
  const c = new THREE.Color(hex);
  const n = g.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
};

/** Loft a car body from cross-sections so it has tumblehome and rounded shoulders instead of box sides. */
function loftBody(sections: [number, number, number, number][], y0: number): THREE.BufferGeometry {
  // section: z, beltY, halfWidth, noseTuck
  const ring = 9;
  const pos: number[] = [];
  const idx: number[] = [];
  for (const [z, top, hw] of sections) {
    const pts: [number, number][] = [[-hw * 0.9, y0], [-hw, y0 + 0.16], [-hw, top - 0.2], [-hw * 0.95, top - 0.05], [0, top + 0.02], [hw * 0.95, top - 0.05], [hw, top - 0.2], [hw, y0 + 0.16], [hw * 0.9, y0]];
    for (const [x, y] of pts) pos.push(x, y, z);
  }
  for (let s = 0; s < sections.length - 1; s++) for (let i = 0; i < ring; i++) {
    const a = s * ring + i, b = s * ring + ((i + 1) % ring), c = a + ring, d = b + ring;
    idx.push(a, c, b, b, c, d);
  }
  const last = (sections.length - 1) * ring;
  for (let i = 1; i < ring - 1; i++) { idx.push(0, i, i + 1); idx.push(last, last + i + 1, last + i); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals(); // shared vertices give smooth, curved-looking panels
  return g.toNonIndexed();
}

/** Whole car as one mesh. White areas take the instance paint colour; dark areas stay glass, rubber and trim. */
export function buildCarGeometry(kind: 'sedan' | 'suv'): { body: THREE.BufferGeometry; lights: THREE.BufferGeometry } {
  const suv = kind === 'suv';
  const belt = suv ? 1.12 : 0.92;
  const roof = suv ? 1.84 : 1.42;
  const parts: THREE.BufferGeometry[] = [];
  parts.push(tint(loftBody([[-2.3, belt - 0.22, 0.8], [-2.18, belt - 0.02, 0.92], [-1.3, belt, 0.96], [1.12, belt, 0.96], [1.7, belt - 0.12, 0.93], [2.2, belt - 0.24, 0.84], [2.32, belt - 0.4, 0.72]] as unknown as [number, number, number, number][], 0.24), '#ffffff'));
  const cab = (hw0: number, hw1: number, y0: number, y1: number, zs: number[], hex: string): void => {
    const [rb, rt, ft, fb] = zs;
    const v = [[-hw0, y0, rb], [hw0, y0, rb], [hw0, y0, fb], [-hw0, y0, fb], [-hw1, y1, rt], [hw1, y1, rt], [hw1, y1, ft], [-hw1, y1, ft]];
    const f = [[0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0], [4, 7, 6, 5]];
    const p: number[] = [];
    for (const q of f) for (const i of [0, 1, 2, 0, 2, 3]) p.push(...v[q[i]]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.computeVertexNormals();
    parts.push(tint(g, hex));
  };
  const zs = suv ? [-2.1, -1.8, 0.35, 1.05] : [-1.75, -0.95, 0.15, 1.05];
  cab(0.86, 0.68, belt - 0.04, roof - 0.05, zs, '#07090c');
  cab(0.7, 0.66, roof - 0.07, roof, [zs[1] - 0.06, zs[1], zs[2], zs[2] + 0.08], '#ffffff');
  const add = (g: THREE.BufferGeometry, hex: string): void => {
    const n = g.index ? g.toNonIndexed() : g;
    n.deleteAttribute('uv');
    parts.push(tint(n, hex));
  };
  for (const sx of [-0.8, 0.8]) for (const z of [-1.42, 1.42]) {
    const r = suv ? 0.4 : 0.34;
    const w = new THREE.CylinderGeometry(r, r, 0.26, 12); w.rotateZ(Math.PI / 2); w.translate(sx * 1.06, r, z); add(w, '#0a0a0b');
    const h = new THREE.CylinderGeometry(r * 0.62, r * 0.62, 0.28, 8); h.rotateZ(Math.PI / 2); h.translate(sx * 1.06, r, z); add(h, '#8d9298');
  }
  for (const sx of [-1, 1]) { const mir = new THREE.BoxGeometry(0.2, 0.13, 0.12); mir.translate(sx * 1.02, belt + 0.06, 0.78); add(mir, '#ffffff'); }
  const gr = new THREE.BoxGeometry(1.15, 0.2, 0.06); gr.translate(0, 0.42, 2.3); add(gr, '#0b0c0e');
  const li: THREE.BufferGeometry[] = [];
  for (const sx of [-0.56, 0.56]) {
    const f = new THREE.BoxGeometry(0.38, 0.1, 0.06); f.translate(sx, belt - 0.32, 2.27); li.push(tint(f, '#fff4dc'));
    const b = new THREE.BoxGeometry(0.42, 0.1, 0.05); b.translate(sx, belt - 0.26, -2.3); li.push(tint(b, '#ff1420'));
  }
  return { body: mergeGeometries(parts, false)!, lights: mergeGeometries(li, false)! };
}

/**
 * People step around you instead of walking through you. Returns how far to the right (metres) somebody at (x, z)
 * heading along (hx, hz) should now be walking to pass the person at (px, pz).
 */
export function sideStep(x: number, z: number, hx: number, hz: number, px: number, pz: number, now: number, dt: number): number {
  const dx = px - x, dz = pz - z;
  let want = 0;
  if (Math.abs(dx) < 4 && Math.abs(dz) < 4) {
    const along = dx * hx + dz * hz, right = dx * hz - dz * hx;
    if (along > -0.9 && along < 3.2 && Math.abs(right) < 0.95) want = right > 0 ? right - 0.95 : right + 0.95;
  }
  return now + Math.max(-2.4 * dt, Math.min(2.4 * dt, want - now));
}

/** City bus (long, glazed) or delivery van. */
export function buildBusGeometry(bus: boolean): THREE.BufferGeometry {
  const L = bus ? 11 : 6.2, W = bus ? 2.5 : 2.1, H = bus ? 3.05 : 2.6;
  const out: THREE.BufferGeometry[] = [];
  const b = (w: number, h: number, d: number, x: number, y: number, z: number, hex: string): void => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); g.deleteAttribute('uv'); out.push(tint(g, hex)); };
  const body = bus ? '#e9e4da' : '#f1f1ee', trim = bus ? '#c8323f' : '#2d6f8e';
  b(W, H - 0.5, L, 0, 0.45 + (H - 0.5) / 2, 0, body);
  b(W + 0.02, 0.5, L + 0.02, 0, 0.95, 0, trim);
  if (bus) { b(W + 0.03, 0.95, L - 1.1, 0, 2.1, -0.1, '#14191f'); for (let i = 0; i < 6; i++) b(W + 0.05, 0.98, 0.09, 0, 2.1, -4.4 + i * 1.72, body); }
  else b(W + 0.03, 0.7, 1.1, 0, 1.9, L / 2 - 1.1, '#14191f');
  b(W - 0.25, bus ? 1.3 : 0.8, 0.05, 0, bus ? 1.95 : 1.9, L / 2 + 0.01, '#14191f');
  b(1.5, 0.28, 0.05, 0, H - 0.22, L / 2 + 0.02, bus ? '#ffb648' : trim);
  for (const x of [-W / 2 + 0.35, W / 2 - 0.35]) { b(0.36, 0.18, 0.05, x, 0.75, L / 2 + 0.03, '#fff6dd'); b(0.3, 0.3, 0.05, x, 0.9, -L / 2 - 0.02, '#c01824'); }
  for (const z of [L * 0.3, -L * 0.3]) for (const x of [-W / 2 + 0.14, W / 2 - 0.14]) { const g = new THREE.CylinderGeometry(0.46, 0.46, 0.3, 12); g.rotateZ(Math.PI / 2); g.translate(x, 0.46, z); g.deleteAttribute('uv'); out.push(tint(g, '#0c0c0e')); }
  return mergeGeometries(out, false)!;
}

/** Bench, bin and planter: one piece of street furniture. */
function buildFurniture(): THREE.BufferGeometry {
  const out: THREE.BufferGeometry[] = [];
  const b = (w: number, h: number, d: number, x: number, y: number, z: number, hex: string): void => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); g.deleteAttribute('uv'); out.push(tint(g, hex)); };
  for (let i = 0; i < 3; i++) b(1.7, 0.045, 0.12, 0, 0.46, -0.15 + i * 0.15, '#8a5f3b');
  for (let i = 0; i < 2; i++) b(1.7, 0.1, 0.04, 0, 0.68 + i * 0.15, -0.25, '#8a5f3b');
  for (const x of [-0.7, 0.7]) { b(0.06, 0.46, 0.42, x, 0.23, 0, '#2a2d32'); b(0.06, 0.5, 0.05, x, 0.68, -0.27, '#2a2d32'); }
  b(0.46, 0.85, 0.46, 1.5, 0.43, -0.05, '#2f4a3c'); b(0.5, 0.08, 0.5, 1.5, 0.89, -0.05, '#1f2f27'); b(0.3, 0.12, 0.02, 1.5, 0.74, 0.19, '#0d0f0e');
  b(1.1, 0.5, 0.5, -1.75, 0.25, -0.05, '#b9b1a2');
  for (let i = 0; i < 4; i++) { const g = new THREE.SphereGeometry(0.24, 7, 5); g.translate(-2.1 + i * 0.24, 0.62 + (i % 2) * 0.06, -0.05); g.deleteAttribute('uv'); out.push(tint(g, ['#4d7d3a', '#5f9145', '#b5486a', '#4d7d3a'][i])); }
  return mergeGeometries(out, false)!;
}

export function buildPalm(): { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry } {
  const H = 9;
  const curve = (y: number): number => Math.pow(y / H, 2) * 0.9;
  const trunk = new THREE.CylinderGeometry(0.15, 0.27, H, 7, 8);
  trunk.translate(0, H / 2, 0);
  const tp = trunk.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < tp.count; i++) tp.setX(i, tp.getX(i) + curve(tp.getY(i)));
  trunk.computeVertexNormals();
  const fr: THREE.BufferGeometry[] = [];
  const N = 21;
  for (let k = 0; k < N; k++) {
    const seg = 5;
    const g = new THREE.PlaneGeometry(1.5, 3.9, 2, seg);
    g.translate(0, 1.95, 0);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const lift = k % 3 === 0 ? 0.95 : k % 3 === 1 ? 0.45 : -0.05;
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i) / 3.9;
      const x = p.getX(i);
      const out = 3.7 * t;
      p.setXYZ(i, x * (0.5 + Math.sin(Math.min(1, t * 1.1) * Math.PI) * 0.6), lift * out * 0.75 - t * t * (2.5 + lift * 1.1) - Math.abs(x) * 0.5, out * 0.92);
    }
    g.rotateY((k / N) * Math.PI * 2 + (k % 3) * 0.2);
    g.translate(curve(H), H, 0);
    fr.push(g);
  }
  const crown = mergeGeometries(fr, false)!;
  crown.computeVertexNormals();
  return { trunk, crown };
}

export function frondTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const x = c.getContext('2d')!;
  for (let i = 0; i < 44; i++) {
    const y = 250 - i * 5.6;
    for (const s of [-1, 1]) {
      const g = 95 + ((i * 37) % 50);
      x.strokeStyle = `rgb(${g * 0.55 | 0},${g},${g * 0.32 | 0})`;
      x.lineWidth = 4.2;
      x.beginPath(); x.moveTo(64, y); x.quadraticCurveTo(64 + s * 30, y - 10, 64 + s * 61, y - 26 + (i % 3) * 3); x.stroke();
    }
  }
  x.strokeStyle = '#8f9a4c'; x.lineWidth = 5; x.beginPath(); x.moveTo(64, 256); x.lineTo(64, 4); x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

interface Spot { x: number; z: number; ry: number; s: number; c: number; taken?: boolean }
type SpotKind = 'palm' | 'lamp' | 'sedan' | 'suv' | 'furn';
const PAINT = ['#0d0f12', '#f2f2ee', '#8b9096', '#b01721', '#134a8c', '#e07b1c', '#0f7a78', '#d9b98a', '#3d4148', '#f3c1cf', '#d6d9dc', '#5a1d2a'];

/** Everything that makes a street feel lived in, drawn only around the player so the cost stays flat. */
export class Streetscape {
  private buckets = new Map<string, Record<SpotKind, Spot[]>>();
  private meshes: Record<string, THREE.InstancedMesh> = {};
  private lastX = 1e9;
  private lastZ = 1e9;
  private readonly B = 100;
  private poolMat: THREE.MeshBasicMaterial;
  private lampMat: THREE.MeshBasicMaterial;
  /** Men and women of the distant crowd; whoever comes close is swapped for a full person. */
  private people!: THREE.InstancedMesh;
  private women!: THREE.InstancedMesh;
  private close = new Map<number, Human>();
  private spare = new Map<number, Human[]>();
  private pState: { cell: Cell; t: number; dir: number; sp: number; off: number; x: number; z: number; ry: number; panic: number; gone: number; side?: number }[] = [];
  private near: Cell[] = [];
  private dummy = new THREE.Object3D();

  constructor(private scene: THREE.Scene) {
    let s = 20261;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (const c of CITY_CELLS) {
      const palmy = c.district !== 'harbor';
      const o = 1.35; // distance from the block edge out onto the pavement
      const sides: [number, number, number, number, number][] = [
        [c.x0, c.z1 + o, 1, 0, Math.PI], [c.x0, c.z0 - o, 1, 0, 0], [c.x1 + o, c.z0, 0, 1, -Math.PI / 2], [c.x0 - o, c.z0, 0, 1, Math.PI / 2],
      ];
      sides.forEach(([sx, sz, ax, az, face], side) => {
        const len = ax ? c.w : c.d;
        const n = Math.max(2, Math.floor(len / 13));
        for (let i = 0; i <= n; i++) {
          const t = 3 + ((len - 6) * i) / n;
          const x = sx + ax * t, z = sz + az * t;
          if (i % 3 === 1) this.put('lamp', { x, z, ry: face, s: 1, c: 0 });
          else if (palmy || r() < 0.3) this.put('palm', { x: x + (r() - 0.5) * 0.3, z, ry: r() * 6.28, s: 0.8 + r() * 0.5, c: 0 });
          if (i < n && i % 2 === 0 && c.district !== 'harbor' && r() < 0.55) this.put('furn', { x: x + ax * 6.2, z: z + az * 6.2, ry: face + Math.PI, s: 1, c: 0 });
          if (i < n && t > 5 && t < len - 10 && r() < (c.district === 'wild' ? 0.14 : 0.42)) {
            const k = 3.75; // parked just off the kerb
            const px = ax ? x + 6 : side === 2 ? c.x1 + k : c.x0 - k;
            const pz = az ? z + 6 : side === 0 ? c.z1 + k : c.z0 - k;
            this.put(r() < 0.3 ? 'suv' : 'sedan', { x: px, z: pz, ry: (ax ? Math.PI / 2 : 0) + (r() < 0.5 ? Math.PI : 0), s: 1, c: Math.floor(r() * PAINT.length) });
          }
        }
      });
    }

    const palm = buildPalm();
    const bark = new THREE.MeshStandardMaterial({ color: '#a89478', roughness: 0.95 });
    bark.onBeforeCompile = (sh) => { // ringed leaf scars up the trunk
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLP = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLP;').replace('#include <color_fragment>', `
        float rg = fract(vLP.y * 3.4 + sin(vLP.x * 14. + vLP.z * 11.) * .09);
        diffuseColor.rgb *= (.62 + .5 * smoothstep(0., .35, rg) - .22 * smoothstep(.8, 1., rg)) * (.9 + .2 * fract(sin(floor(vLP.y * 3.4) * 78.2) * 437.5));`);
    };
    const leaf = new THREE.MeshStandardMaterial({ map: frondTexture(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.62, color: '#dfeed2' });
    leaf.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = WORLD_FX.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
        float ph = instanceMatrix[3].x * .13 + instanceMatrix[3].z * .17; float rr = length(position.xz) * .25;
        transformed.y += sin(uTime * 1.7 + ph + position.x) * .16 * rr; transformed.x += sin(uTime * .9 + ph) * .14 * rr;`);
    };
    this.mk('trunk', palm.trunk, bark, 1100, true);
    this.mk('crown', palm.crown, leaf, 1100, true);

    const pole = mergeGeometries([
      new THREE.CylinderGeometry(0.07, 0.12, 7.4, 7).translate(0, 3.7, 0),
      new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6).rotateX(Math.PI / 2).translate(0, 7.35, 1.2),
      new THREE.BoxGeometry(0.34, 0.12, 0.95).translate(0, 7.36, 2.5),
    ], false)!;
    this.mk('pole', pole, new THREE.MeshStandardMaterial({ color: '#2b3036', roughness: 0.45, metalness: 0.7 }), 620, false);
    this.lampMat = new THREE.MeshBasicMaterial({ color: '#ffd9a0' });
    this.mk('head', new THREE.BoxGeometry(0.28, 0.05, 0.8).translate(0, 7.28, 2.5), this.lampMat, 620, false);
    // Warm pool of light on the ground under each lamp: far cheaper than hundreds of real lights
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const x = cv.getContext('2d')!;
    const g = x.createRadialGradient(64, 64, 2, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,196,120,0.95)'); g.addColorStop(0.35, 'rgba(255,170,90,0.42)'); g.addColorStop(1, 'rgba(255,150,70,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    const pt = new THREE.CanvasTexture(cv);
    pt.colorSpace = THREE.SRGBColorSpace;
    this.poolMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.45, 0.95), map: pt, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, fog: false });
    this.mk('pool', new THREE.PlaneGeometry(17, 17).rotateX(-Math.PI / 2).translate(0, 0.37, 3), this.poolMat, 620, false).receiveShadow = false;

    const carMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.6, side: THREE.DoubleSide });
    for (const k of ['sedan', 'suv'] as const) this.mk(k, buildCarGeometry(k).body, carMat, 420, true);
    this.mk('furn', buildFurniture(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), 260, true);
    this.buildPeople(r);
  }

  /** Plant a street palm. They are drawn with all the others, and are solid like them. */
  public addPalm(x: number, z: number, s: number): void {
    this.put('palm', { x, z, ry: (x * 7.3 + z * 3.1) % 6.28, s, c: 0 });
    this.lastX = 1e9;
  }

  /** Pools of light under lamps that are not part of the street grid. */
  public addPools(at: [number, number][]): void {
    const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(19, 19).rotateX(-Math.PI / 2), this.poolMat, at.length);
    at.forEach(([x, z], i) => im.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0.36, z)));
    im.frustumCulled = false; im.userData.solid = false; im.renderOrder = 1;
    this.scene.add(im);
    this.extraPools = im;
  }
  private extraPools: THREE.InstancedMesh | null = null;

  private put(k: SpotKind, s: Spot): void {
    const key = `${Math.floor(s.x / this.B)},${Math.floor(s.z / this.B)}`;
    let b = this.buckets.get(key);
    if (!b) this.buckets.set(key, (b = { palm: [], lamp: [], sedan: [], suv: [], furn: [] }));
    b[k].push(s);
  }

  private nearCount: Record<string, number> = {};

  /** Ambient-occlusion pass: skip soft/animated things and only draw what is close enough to matter. */
  public setDepthPass(on: boolean): void {
    for (const k of Object.keys(this.meshes)) {
      const m = this.meshes[k];
      if (k === 'crown' || k === 'pool' || k === 'head') m.visible = !on && (k !== 'pool' || this.poolMat.opacity > 0.01);
      else if (on) { m.userData.full = m.count; m.count = Math.min(m.count, this.nearCount[k] ?? 0); }
      else m.count = m.userData.full;
    }
    this.people.visible = this.women.visible = !on;
    if (this.extraPools) this.extraPools.visible = !on && this.poolMat.opacity > 0.01;
  }

  private mk(name: string, g: THREE.BufferGeometry, m: THREE.Material, n: number, cast: boolean): THREE.InstancedMesh {
    const im = new THREE.InstancedMesh(g, m, n);
    im.count = 0; im.frustumCulled = false; im.castShadow = cast; im.receiveShadow = true;
    // The shadow map only covers ~125 m, so only the nearest instances are drawn into it
    im.onBeforeShadow = () => { im.userData.sh = im.count; im.count = Math.min(im.count, this.nearCount[name] ?? 0); };
    im.onAfterShadow = () => { im.count = im.userData.sh; };
    this.scene.add(im);
    return (this.meshes[name] = im);
  }

  private buildPeople(r: () => number): void {
    const N = 110;
    const m = new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aPart, aLimb, iPhase; attribute vec3 iTop, iLeg, iSkin, iHair, aTint; varying vec3 vCol;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vCol = (aPart < .5 ? iSkin : aPart < 1.5 ? iTop : aPart < 2.5 ? iLeg : position.y > 1. ? iHair : vec3(.035,.028,.025)) * aTint;
          if (abs(aLimb) > .5) {
            float arm = step(1.5, abs(aLimb)); float piv = mix(${HIP}, ${SHOULDER}, arm); float sw = sin(iPhase) * sign(aLimb) * mix(.5, .42, arm);
            float below = piv - position.y; float knee = mix(${KNEE}, ${ELBOW}, arm);
            float bend = max(0., below - knee) * mix(max(0., -cos(iPhase) * sign(aLimb)) * .9, -.5, arm);
            transformed.y = piv - below * cos(sw); transformed.z += below * sin(sw) - bend;
          }
          transformed.y += abs(cos(iPhase)) * .025;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCol;').replace('#include <color_fragment>', 'diffuseColor.rgb *= vCol;');
    };
    const crowd = (fem: number): THREE.InstancedMesh => {
      const g = crowdGeometry(fem === 1), H = N / 2, put = (name: string, of: (l: ReturnType<typeof crowdLook>) => string): void => {
        const a = new Float32Array(H * 3), c = new THREE.Color();
        for (let i = 0; i < H; i++) { c.set(of(crowdLook(i * 2 + fem))); a.set([c.r, c.g, c.b], i * 3); }
        g.setAttribute(name, new THREE.InstancedBufferAttribute(a, 3));
      };
      put('iTop', (l) => l.top); put('iLeg', (l) => l.legs); put('iSkin', (l) => l.skin); put('iHair', (l) => l.hair);
      const half = new THREE.InstancedBufferAttribute(new Float32Array(H), 1); g.setAttribute('iPhase', half);
      const im = new THREE.InstancedMesh(g, m, H);
      im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true; im.count = 0;
      this.scene.add(im);
      return im;
    };
    this.people = crowd(0); this.women = crowd(1);
    for (let i = 0; i < N; i++) this.pState.push({ cell: CITY_CELLS[0], t: r() * 400, dir: r() < 0.5 ? 1 : -1, sp: 1.15 + r() * 0.7, off: 1.9 + r() * 0.8, x: 1e6, z: 1e6, ry: 0, panic: 0, gone: 0 });
  }

  private rebuild(px: number, pz: number): void {
    const R = 430;
    const counts: Record<string, number> = { trunk: 0, crown: 0, pole: 0, head: 0, pool: 0, sedan: 0, suv: 0, furn: 0 };
    const d = this.dummy;
    const col = new THREE.Color();
    const list: Record<SpotKind, [number, Spot][]> = { palm: [], lamp: [], sedan: [], suv: [], furn: [] };
    const b0 = Math.floor((px - R) / this.B), b1 = Math.floor((px + R) / this.B), c0 = Math.floor((pz - R) / this.B), c1 = Math.floor((pz + R) / this.B);
    for (let i = b0; i <= b1; i++) for (let j = c0; j <= c1; j++) {
      const b = this.buckets.get(`${i},${j}`);
      if (!b) continue;
      for (const k of ['palm', 'lamp', 'sedan', 'suv', 'furn'] as const) for (const s of b[k]) {
        const q = (s.x - px) ** 2 + (s.z - pz) ** 2;
        if (!s.taken && q < (k === 'sedan' || k === 'suv' ? 240 * 240 : k === 'furn' ? 130 * 130 : R * R)) list[k].push([q, s]);
      }
    }
    const place = (mesh: string, s: Spot, y: number): number => {
      const m = this.meshes[mesh];
      const n = counts[mesh];
      if (n >= m.instanceMatrix.count) return -1;
      d.position.set(s.x, y, s.z); d.rotation.set(0, s.ry, 0); d.scale.setScalar(s.s); d.updateMatrix();
      m.setMatrixAt(n, d.matrix);
      counts[mesh] = n + 1;
      return n;
    };
    for (const k of ['palm', 'lamp', 'sedan', 'suv', 'furn'] as const) {
      list[k].sort((a, b) => a[0] - b[0]);
      const nr = list[k].filter((e) => e[0] < 150 * 150).length;
      for (const m of k === 'palm' ? ['trunk', 'crown'] : k === 'lamp' ? ['pole'] : [k]) this.nearCount[m] = nr;
      for (const [, s] of list[k]) {
        if (k === 'palm') { place('trunk', s, 0.15); place('crown', s, 0.15); }
        else if (k === 'lamp') { place('pole', s, 0.15); place('head', s, 0.15); place('pool', s, 0); }
        else if (k === 'furn') place('furn', s, 0.17);
        else { const n = place(k, s, 0.07); if (n >= 0) this.meshes[k].setColorAt(n, col.set(PAINT[s.c])); }
      }
    }
    for (const k of Object.keys(counts)) {
      const m = this.meshes[k];
      m.count = counts[k]; m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    this.near = CITY_CELLS.filter((c) => c.district !== 'wild' || (c.cx + c.cz) % 2 < 1).filter((c) => Math.hypot(c.cx - px, c.cz - pz) < 210);
  }

  // ---------- Things the player can interact with ----------
  public countPeople(x: number, z: number, r: number): number {
    if (!this.walking) return 0;
    let n = 0;
    for (const p of this.pState) if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) n++;
    return n;
  }

  public eachPerson(f: (x: number, z: number) => void): void {
    if (this.walking) for (const p of this.pState) if (p.gone <= 0) f(p.x, p.z);
  }

  /** Keep a patch of pavement free of lamps, palms and parked cars. */
  public clearSpots(x: number, z: number, r: number): void {
    this.spotsNear(x, z, ['palm', 'lamp', 'sedan', 'suv', 'furn'], r, (_k, s) => { s.taken = true; });
    this.lastX = 1e9;
  }

  /** Remove the closest bystander from the crowd and say where they stood. */
  public takePerson(x: number, z: number, r: number): { x: number; z: number; ry: number } | null {
    let best: (typeof this.pState)[number] | null = null;
    let bd = r * r;
    for (const p of this.pState) { const q = (p.x - x) ** 2 + (p.z - z) ** 2; if (q < bd) { bd = q; best = p; } }
    if (!best) return null;
    const out = { x: best.x, z: best.z, ry: best.ry };
    best.gone = 45;
    best.x = best.z = 1e6;
    return out;
  }

  public panic(x: number, z: number, r: number): void {
    for (const p of this.pState) {
      if ((p.x - x) ** 2 + (p.z - z) ** 2 > r * r) continue;
      if (p.panic <= 0 && Math.sin(p.ry) * (x - p.x) + Math.cos(p.ry) * (z - p.z) > 0) p.dir *= -1; // turn and run
      p.panic = 7 + Math.random() * 5;
    }
  }

  private spotsNear(x: number, z: number, kinds: SpotKind[], r: number, f: (k: SpotKind, s: Spot, d: number) => void): void {
    const bx = Math.floor(x / this.B), bz = Math.floor(z / this.B);
    for (let i = bx - 1; i <= bx + 1; i++) for (let j = bz - 1; j <= bz + 1; j++) {
      const b = this.buckets.get(`${i},${j}`);
      if (b) for (const k of kinds) for (const s of b[k]) {
        if (s.taken) continue;
        const d = Math.hypot(s.x - x, s.z - z);
        if (d < r) f(k, s, d);
      }
    }
  }

  public parkedNear(x: number, z: number, r: number): Spot | null {
    let best: Spot | null = null;
    let bd = r;
    this.spotsNear(x, z, ['sedan', 'suv'], r, (_k, s, d) => { if (d < bd) { bd = d; best = s; } });
    return best;
  }

  public takeParked(x: number, z: number, r: number): { x: number; z: number; ry: number; color: string; suv: boolean } | null {
    const s = this.parkedNear(x, z, r);
    if (!s) return null;
    let suv = false;
    this.spotsNear(x, z, ['suv'], r + 1, (_k, q) => { if (q === s) suv = true; });
    s.taken = true;
    this.lastX = 1e9; // redraw without it
    return { x: s.x, z: s.z, ry: s.ry, color: PAINT[s.c], suv };
  }

  /** Solid things a moving car can hit: parked cars, palms and lamp posts. Pushes back as {x, z, soft}. */
  /** Benches, bins and planters set out along the pavements. */
  private furnContact(x: number, z: number, body: number, f: (dx: number, dz: number, d: number) => void): void {
    this.spotsNear(x, z, ['furn'], 5, (_k, s) => {
      const c = Math.cos(s.ry), q = Math.sin(s.ry), dx = x - s.x, dz = z - s.z, lx = dx * c - dz * q, lz = dx * q + dz * c;
      for (const [bx, bz, hw, hd] of [[0, -0.05, 0.86, 0.24], [1.5, -0.05, 0.25, 0.25], [-1.75, -0.05, 0.56, 0.26]]) {
        const ex = lx - Math.max(bx - hw, Math.min(bx + hw, lx)), ez = lz - Math.max(bz - hd, Math.min(bz + hd, lz));
        let d = Math.hypot(ex, ez), nx = ex / (d || 1), nz = ez / (d || 1);
        if (d < 1e-4) { nx = 0; nz = lz < bz ? -1 : 1; d = Math.abs(lz - bz) - hd; }
        if (d < body) f(nx * c + nz * q, -nx * q + nz * c, body - d);
      }
    });
  }

  public carContact(x: number, z: number, body = 0.95): { x: number; z: number; depth: number } | null {
    let out: { x: number; z: number; depth: number } | null = null;
    this.spotsNear(x, z, ['sedan', 'suv', 'palm', 'lamp'], 4, (k, s) => {
      const car = k === 'sedan' || k === 'suv';
      // A parked car is two circles along its length; a trunk or post is one small one
      for (const o of car ? [-1.15, 1.15] : [0]) {
        const cx = s.x + Math.sin(s.ry) * o * (car ? 1 : 0), cz = s.z + Math.cos(s.ry) * o * (car ? 1 : 0);
        const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz) || 0.01, need = (car ? 1.1 : 0.3) + body;
        if (d < need && (!out || need - d > out.depth)) out = { x: dx / d, z: dz / d, depth: need - d };
      }
    });
    this.furnContact(x, z, body, (nx, nz, depth) => { if (!out || depth > out.depth) out = { x: nx, z: nz, depth }; });
    return out;
  }

  public update(dt: number, px: number, pz: number, night: number): void {
    if (Math.abs(px - this.lastX) + Math.abs(pz - this.lastZ) > 24) {
      this.lastX = px; this.lastZ = pz;
      this.rebuild(px, pz);
    }
    const on = Math.min(1, Math.max(0, night * 1.6));
    this.poolMat.opacity = on * 0.62;
    this.meshes.pool.visible = on > 0.01;
    this.lampMat.color.setRGB(0.35 + on * 5, 0.33 + on * 3.4, 0.3 + on * 1.7);
    const d = this.dummy;
    const nn = this.near.length;
    // Streets are busiest at rush hour and nearly empty before dawn
    const h = WORLD_FX.uHour.value;
    const busy = h < 5 ? 0.16 : h < 7 ? 0.4 : h < 9.5 ? 1 : h < 16 ? 0.78 : h < 20 ? 1 : h < 23 ? 0.6 : 0.3;
    this.walking = nn ? Math.round(this.pState.length * busy) : 0;
    this.people.count = Math.ceil(this.walking / 2); this.women.count = Math.floor(this.walking / 2);
    if (!nn) return;
    for (let i = 0; i < this.pState.length; i++) {
      const p = this.pState[i], crowd = i % 2 ? this.women : this.people, slot = i >> 1;
      if (i >= this.walking) { p.x = p.z = 1e6; this.leave(i); continue; }
      if (Math.abs(p.cell.cx - px) > 270 || Math.abs(p.cell.cz - pz) > 270) p.cell = this.near[(i * 7) % nn];
      if (p.panic > 0) p.panic -= dt;
      if (p.gone > 0) {
        p.gone -= dt;
        p.x = p.z = 1e6;
        this.leave(i);
        d.position.set(0, -60, 0); d.updateMatrix();
        crowd.setMatrixAt(slot, d.matrix);
        continue;
      }
      p.t += p.dir * p.sp * (p.panic > 0 ? 4 : 1) * dt;
      const c = p.cell, w = c.w + p.off * 2, h = c.d + p.off * 2, per = 2 * (w + h);
      const t = ((p.t % per) + per) % per;
      let x: number, z: number, ry: number;
      if (t < w) { x = c.cx - w / 2 + t; z = c.cz - h / 2; ry = Math.PI / 2; }
      else if (t < w + h) { x = c.cx + w / 2; z = c.cz - h / 2 + t - w; ry = 0; }
      else if (t < 2 * w + h) { x = c.cx + w / 2 - (t - w - h); z = c.cz + h / 2; ry = -Math.PI / 2; }
      else { x = c.cx - w / 2; z = c.cz + h / 2 - (t - 2 * w - h); ry = Math.PI; }
      const hx = Math.sin(ry) * p.dir, hz = Math.cos(ry) * p.dir;
      p.side = sideStep(x, z, hx, hz, px, pz, p.side ?? 0, dt);
      x += hz * p.side; z -= hx * p.side;
      d.position.set(x, 0.17, z); d.rotation.set(0, p.dir > 0 ? ry : ry + Math.PI, 0); d.scale.setScalar(0.96 + (i % 7) * 0.02); d.updateMatrix();
      p.x = x; p.z = z; p.ry = d.rotation.y;
      const ph = p.t * (p.panic > 0 ? 2.4 : 3.9) * p.dir + i, away = Math.hypot(x - px, z - pz);
      let who = this.close.get(i);
      if (who ? away > 27 : away < 24 && this.close.size < 14) { if (who) { this.leave(i); who = undefined; } else who = this.meet(i); }
      if (who) {
        who.group.position.set(x, 0.17 + Math.abs(Math.cos(ph)) * 0.02, z); who.group.rotation.y = p.ry;
        const run = p.panic > 0 ? 1.5 : 1, sw = Math.sin(ph) * run, bend = Math.cos(ph) * run;
        const low = (o: THREE.Object3D, a: number): void => { (o.userData.lower as THREE.Object3D).rotation.x = a; };
        who.rightLeg.rotation.x = -sw * 0.44; who.leftLeg.rotation.x = sw * 0.44; who.leftArm.rotation.x = -sw * 0.36; who.rightArm.rotation.x = sw * 0.36;
        low(who.rightLeg, 0.08 + Math.max(0, -bend) * 0.8); low(who.leftLeg, 0.08 + Math.max(0, bend) * 0.8); low(who.leftArm, -0.28 * run - Math.max(0, sw) * 0.25); low(who.rightArm, -0.28 * run - Math.max(0, -sw) * 0.25);
        d.position.y = -60; d.updateMatrix();
      }
      crowd.setMatrixAt(slot, d.matrix);
      (crowd.geometry.getAttribute('iPhase') as THREE.InstancedBufferAttribute).setX(slot, ph);
    }
    for (const im of [this.people, this.women]) { im.instanceMatrix.needsUpdate = true; im.geometry.getAttribute('iPhase').needsUpdate = true; }
  }

  private walking = 0;
  /** The fully modelled people around the player right now. */
  public closeUp(): THREE.Object3D[] { return [...this.close.values()].map((h) => h.group); }
  /** Somebody from the crowd comes close: bring out the full person. */
  private meet(i: number): Human {
    const id = i % 60, h = this.spare.get(id)?.pop() ?? buildHuman(id, false);
    h.group.visible = true;
    if (!h.group.parent) this.scene.add(h.group);
    this.close.set(i, h);
    return h;
  }
  private leave(i: number): void {
    const h = this.close.get(i);
    if (!h) return;
    h.group.visible = false;
    this.close.delete(i);
    const l = this.spare.get(i % 60); if (l) l.push(h); else this.spare.set(i % 60, [h]);
  }
}
