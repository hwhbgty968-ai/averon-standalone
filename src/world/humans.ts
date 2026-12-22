import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Procedural people. Every person is one skinned mesh: lofted body, clothes and hair share a skeleton with hips, knees,
 * shoulders and elbows, so joints bend smoothly and a whole person costs a single draw call. Metres; faces +Z.
 */
export interface Human {
  group: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
}

export interface Uniform {
  jacket: string;
  pants: string;
  hat?: string;
  stripe?: string;
}

type Ring = [number, number, number, number?, number?]; // y, rx, rz, zCentre, xCentre
/** What a surface is made of, for the shader: skin, cloth, hair, leather/rubber, eye. */
type Stuff = 0 | 1 | 2 | 3 | 4;
/** Body part tint slots for the instanced crowd: skin, top, trousers, dark. */
type Slot = 0 | 1 | 2 | 3;

const B = { body: 0, la: 1, laLow: 2, ra: 3, raLow: 4, ll: 5, llLow: 6, rl: 7, rlLow: 8 };
export const HIP = 0.93;
export const KNEE = 0.47;
export const SHOULDER = 1.435;
export const ELBOW = 0.285;
const SH_X = 0.188;
const HIP_X = 0.088;

const hash = (n: number): number => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const shade = (hex: string, k: number): string => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();

/** Gathers painted pieces and tags each vertex with its bone and material. */
class Tailor {
  parts: THREE.BufferGeometry[] = [];
  constructor(private seg: number) {}

  add(g: THREE.BufferGeometry, hex: string, stuff: Stuff, slot: Slot, bone: number, vary?: (x: number, y: number, z: number) => number): void {
    if (g.getAttribute('uv')) g.deleteAttribute('uv');
    if (!g.index) g.setIndex([...Array(g.getAttribute('position').count).keys()]);
    const p = g.getAttribute('position');
    const n = p.count;
    const c = new THREE.Color(hex);
    const col = new Float32Array(n * 3);
    const mat = new Float32Array(n).fill(stuff);
    const sl = new Float32Array(n).fill(slot);
    const bn = new Float32Array(n).fill(bone);
    for (let i = 0; i < n; i++) {
      const k = vary ? vary(p.getX(i), p.getY(i), p.getZ(i)) : 1;
      col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aStuff', new THREE.BufferAttribute(mat, 1));
    g.setAttribute('aSlot', new THREE.BufferAttribute(sl, 1));
    g.setAttribute('aBone', new THREE.BufferAttribute(bn, 1));
    this.parts.push(g);
  }

  loft(rings: Ring[], x = 0, y = 0, z = 0, power = 1): THREE.BufferGeometry {
    const S = this.seg;
    const pos: number[] = [];
    const idx: number[] = [];
    const cap = (r: Ring): void => { pos.push(x + (r[4] ?? 0), y + r[0], z + (r[3] ?? 0)); };
    cap(rings[0]);
    for (const [ry, rx, rz, zc = 0, xc = 0] of rings) for (let j = 0; j < S; j++) {
      const a = (j / S) * Math.PI * 2;
      const cx = Math.cos(a), sz = Math.sin(a);
      // power < 1 squares the ellipse off a little, like a chest or a shoe
      pos.push(x + xc + Math.sign(cx) * Math.pow(Math.abs(cx), power) * rx, y + ry, z + zc + Math.sign(sz) * Math.pow(Math.abs(sz), power) * rz);
    }
    const end = pos.length / 3;
    cap(rings[rings.length - 1]);
    const down = rings[0][0] > rings[rings.length - 1][0];
    const tri = (a: number, b: number, c: number): void => { if (down) idx.push(a, c, b); else idx.push(a, b, c); };
    for (let j = 0; j < S; j++) tri(0, 1 + j, 1 + ((j + 1) % S));
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < S; j++) {
      const a = 1 + i * S + j, b = 1 + i * S + ((j + 1) % S);
      tri(a, a + S, b);
      tri(b, a + S, b + S);
    }
    const l = 1 + (rings.length - 1) * S;
    for (let j = 0; j < S; j++) tri(end, l + ((j + 1) % S), l + j);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  ball(rx: number, ry: number, rz: number, x: number, y: number, z: number, rotX = 0, rotZ = 0, fine = 1): THREE.BufferGeometry {
    const s = Math.max(5, Math.round(this.seg * 0.55 * fine));
    const g = new THREE.SphereGeometry(1, s, Math.max(4, Math.round(s * 0.7)));
    g.scale(rx, ry, rz);
    if (rotX) g.rotateX(rotX);
    if (rotZ) g.rotateZ(rotZ);
    g.translate(x, y, z);
    return g;
  }
}

const TOPS = ['#2b3543', '#8f2f36', '#2f5f52', '#b89358', '#33507f', '#d5d9dd', '#54386f', '#44484f', '#7d5238', '#c96f4a', '#e7dcc4', '#1f2a22'];
const UNDER = ['#e9e7e1', '#cfd6dc', '#26282d', '#d9c7a4', '#9fb4c8'];
const TROUSERS = ['#2a3a55', '#b9aa8c', '#1c1d21', '#64614f', '#3f4d66', '#4a4038', '#7f838a', '#2f3a2e', '#1f2c44'];
const SKINS = ['#efc7a8', '#dcab85', '#bf8760', '#9c6746', '#70452d', '#50301f', '#e6bb98'];
const HAIRS = ['#17120f', '#35241a', '#7a5530', '#231a16', '#a8804a', '#6b6b6e', '#4b2a1b'];
const SHOES = ['#17181c', '#dfe0e2', '#503624', '#26364c', '#8d8f93'];

interface Look { idx: number; player: boolean; uniform?: Uniform; seg: number; plain?: boolean }

function tailor(o: Look): THREE.BufferGeometry {
  const { idx, player, uniform } = o;
  const T = new Tailor(o.seg);
  const lod = !!o.plain;
  const fem = !player && !lod && idx % 2 === 1;
  const h1 = hash(idx + 3), h2 = hash(idx * 3 + 11), h3 = hash(idx * 7 + 5);
  const topC = uniform?.jacket ?? (player ? '#26384f' : TOPS[Math.floor(h1 * TOPS.length)]);
  const pantsC = uniform?.pants ?? (player ? '#23272f' : TROUSERS[Math.floor(h2 * TROUSERS.length)]);
  const skin = player ? '#c08a63' : SKINS[Math.floor(h3 * SKINS.length)];
  const hairC = player ? '#211813' : HAIRS[Math.floor(hash(idx * 5 + 2) * HAIRS.length)];
  const shoe = uniform ? '#14151a' : SHOES[Math.floor(hash(idx * 11 + 1) * SHOES.length)];
  const under = UNDER[idx % UNDER.length];
  // 0 tee, 1 hoodie, 2 suit, 3 open jacket, 4 dress
  const style = lod ? 0 : uniform ? 5 : player ? 3 : fem ? [0, 3, 4, 1, 0, 4, 2][Math.floor(hash(idx + 41) * 7)] : [0, 1, 2, 3, 0, 1, 3][Math.floor(hash(idx + 41) * 7)];
  const bare = style === 0 || style === 4;
  const bulk = (style === 0 || style === 4 ? 1 : style === 1 ? 1.07 : 1.045) * (lod ? 1 : 0.97 + h2 * 0.08);
  const sh = fem ? 0.9 : 1.03;
  const wa = fem ? 0.86 : 0.97;
  const hp = fem ? 1.05 : 0.98;
  const fold = (x: number, y: number, z: number): number => 0.95 + 0.07 * Math.sin(y * 38 + x * 21 + idx) * Math.sin(z * 29 - y * 17);

  // ---------- Torso: one surface from hem to neck, with real shoulders under the sleeves ----------
  const hem = style === 0 ? 0.95 : style === 4 ? 0.98 : 0.9;
  const chest: Ring[] = [
    [hem, 0.162 * hp * bulk, 0.112 * bulk, -0.004], [hem + 0.03, 0.167 * hp * bulk, 0.116 * bulk, -0.004], [1.04, 0.154 * hp * bulk, 0.108 * bulk],
    [1.12, 0.142 * wa * bulk, 0.1 * bulk, 0.002], [1.2, 0.148 * wa * bulk, 0.104 * bulk, 0.004], [1.29, 0.166 * sh * bulk, 0.114 * bulk, 0.006],
    [1.36, 0.178 * sh * bulk, 0.117 * bulk, 0.004], [1.42, 0.184 * sh * bulk, 0.108 * bulk, -0.002], [1.465, 0.16 * sh * bulk, 0.09 * bulk, -0.008],
    [1.495, 0.112 * sh, 0.073, -0.01], [1.52, 0.068, 0.06, -0.008],
  ];
  T.add(T.loft(chest, 0, 0, 0, 0.86), topC, 1, 1, B.body, fold);
  if (fem) for (const s of [-1, 1]) T.add(T.ball(0.066, 0.06, 0.05, s * 0.062, 1.315, 0.078), topC, 1, 1, B.body, fold);
  if (style !== 4) T.add(T.loft([[0.83, 0.1 * hp, 0.085], [0.87, 0.15 * hp, 0.105, -0.004], [0.94, 0.16 * hp, 0.11, -0.006], [1.02, 0.15 * hp, 0.1]], 0, 0, 0, 0.9), pantsC, 1, 2, B.body);
  else { // skirt hangs from the hips and sways a little with the body
    T.add(T.loft([[0.56, 0.205, 0.17], [0.66, 0.19, 0.155], [0.8, 0.178, 0.137], [0.92, 0.165, 0.118], [1.0, 0.152, 0.106]], 0, 0, 0, 0.95), topC, 1, 1, B.body, (x, y, z) => 0.88 + 0.16 * Math.abs(Math.sin(Math.atan2(z, x) * 7)) * (1.1 - y));
  }

  // ---------- Clothing details ----------
  if (!lod) {
    const front = (y: number): number => 0.117 * bulk + (y > 1.4 ? -0.018 : 0.004);
    /** A strip of cloth laid over the chest, following its curve. */
    const surf = (x: number, y: number): number => {
      let k = 0;
      while (k < chest.length - 2 && chest[k + 1][0] < y) k++;
      const a = chest[k], b = chest[k + 1], t = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0])));
      const mix = (n: 1 | 2 | 3): number => (a[n] ?? 0) + ((b[n] ?? 0) - (a[n] ?? 0)) * t;
      const q = Math.min(0.98, Math.abs(x) / mix(1));
      return mix(3) + mix(2) * Math.pow(1 - Math.pow(q, 2 / 0.86), 0.43);
    };
    const strip = (x0: number, y0: number, x1: number, y1: number, w: number, hex: string, lift = 0.004): void => {
      const g = new THREE.PlaneGeometry(1, 1, Math.max(1, Math.round(w / 0.022)), Math.max(2, Math.round((y1 - y0) / 0.035)));
      const p = g.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const v = p.getY(i) + 0.5, y = y0 + (y1 - y0) * v, x = x0 + (x1 - x0) * v + p.getX(i) * w;
        p.setXYZ(i, x, y, surf(x, y) + lift);
      }
      g.computeVertexNormals();
      T.add(g, hex, 1, 1, B.body);
    };
    if (style === 2) { // shirt, tie, lapels
      strip(0, 1.16, 0, 1.49, 0.08, '#eceae4', 0.001);
      strip(0, 1.18, 0, 1.44, 0.024, ['#7a2430', '#23395c', '#2f4f3c'][idx % 3], 0.007);
      for (const s of [-1, 1]) strip(s * 0.024, 1.15, s * 0.055, 1.475, 0.032, shade(topC, 1.25), 0.006);
      T.add(T.ball(0.007, 0.007, 0.004, 0, 1.12, front(1.12) + 0.004), '#101114', 3, 3, B.body);
    } else if (style === 3) { // open jacket over a tee
      strip(0, 0.91, 0, 1.485, 0.1, player ? '#d9d6cf' : under, 0.001);
      for (const s of [-1, 1]) strip(s * 0.052, 0.905, s * 0.052, 1.48, 0.012, shade(topC, 1.35), 0.006);
      T.add(T.loft([[1.485, 0.095, 0.08, -0.008], [1.53, 0.083, 0.074, -0.012], [1.555, 0.07, 0.064, -0.012]]), shade(topC, 1.18), 1, 1, B.body);
    } else if (style === 1) { // hood, strings, front pocket
      T.add(T.ball(0.105, 0.065, 0.07, 0, 1.475, -0.088, 0.35), shade(topC, 0.9), 1, 1, B.body);
      T.add(T.loft([[1.48, 0.1, 0.08, -0.004], [1.525, 0.083, 0.075, -0.006]]), shade(topC, 1.12), 1, 1, B.body);
      for (const s of [-1, 1]) strip(s * 0.028, 1.3, s * 0.03, 1.43, 0.006, '#d8d8d6', 0.006);
      strip(0, 1.0, 0, 1.1, 0.2, shade(topC, 0.88), 0.004);
    } else if (style === 0) T.add(T.loft([[1.492, 0.088, 0.071, -0.008], [1.512, 0.074, 0.064, -0.008]]), shade(topC, 1.2), 1, 1, B.body);
    if (style === 0 || style === 2 || uniform) T.add(T.loft([[1.005, 0.158 * hp * bulk, 0.113 * bulk, -0.002], [1.03, 0.157 * hp * bulk, 0.112 * bulk, -0.002]], 0, 0, 0, 0.9), '#17161a', 3, 3, B.body);
    if (uniform?.stripe) for (const y of [1.14, 1.3]) T.add(T.loft([[y, 0.171 * bulk, 0.12 * bulk, 0.004], [y + 0.035, 0.174 * bulk, 0.121 * bulk, 0.004]], 0, 0, 0, 0.86), uniform.stripe, 1, 1, B.body);
    if (uniform) { // badge and collar
      T.add(T.ball(0.016, 0.02, 0.006, 0.075, 1.37, front(1.37) - 0.002), '#c9ccd1', 3, 3, B.body);
      T.add(T.loft([[1.48, 0.098, 0.078, -0.008], [1.53, 0.078, 0.069, -0.01]]), shade(topC, 1.3), 1, 1, B.body);
    }
    if (idx % 6 === 1 && !player && !uniform) { // backpack with straps
      T.add(T.ball(0.125, 0.18, 0.075, 0, 1.24, -0.165), ['#a44a22', '#274a86', '#2c5a3c'][idx % 3], 1, 1, B.body, fold);
      for (const s of [-1, 1]) strip(s * 0.105, 1.14, s * 0.108, 1.465, 0.03, '#23242a', 0.008);
    }
  }

  // ---------- Neck and head ----------
  T.add(T.loft([[1.47, 0.06, 0.058, -0.008], [1.53, 0.05, 0.052, -0.004], [1.58, 0.047, 0.051, 0.004], [1.62, 0.05, 0.056, 0.01]]), shade(skin, 0.93), 0, 0, B.body);
  const HY = 1.665;
  const head = new THREE.SphereGeometry(1, lod ? 10 : 30, lod ? 8 : 24);
  {
    const p = head.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (y < 0) { // jaw narrows to a chin; the back of the skull tucks into the neck
        const t = -y;
        x *= 1 - (fem ? 0.36 : 0.28) * Math.pow(t, 1.4);
        z *= z > 0 ? 1 - 0.13 * t : 1 - 0.34 * t;
        if (z > 0) y *= 1.06;
      } else if (z < 0) z *= 1.09;
      if (z > 0.55 && y > -0.18 && y < 0.16 && Math.abs(x) > 0.22 && Math.abs(x) < 0.62) z -= 0.075 * (1 - Math.abs(Math.abs(x) - 0.42) / 0.2) * (1 - Math.abs(y + 0.01) / 0.17); // eye sockets
      if (z > 0.5 && y > 0.14 && y < 0.34) z += 0.035; // brow ridge
      if (z > 0.4 && y > -0.42 && y < -0.1 && Math.abs(x) > 0.35) z += 0.03; // cheekbones
      p.setXYZ(i, x * 0.076, y * 0.112 + HY, z * 0.096);
    }
    head.computeVertexNormals();
  }
  T.add(head, skin, 0, 0, B.body, lod ? undefined : (x, y, z) => 1 - 0.09 * Math.max(0, 1 - Math.hypot((Math.abs(x) - 0.033) / 0.02, (y - HY) / 0.014)) * (z > 0 ? 1 : 0));
  if (!lod) {
    const ey = HY + 0.002;
    for (const s of [-1, 1]) {
      T.add(T.ball(0.0135, 0.0078, 0.008, s * 0.0325, ey, 0.0825), '#ece8e2', 4, 0, B.body);
      T.add(T.ball(0.0066, 0.0066, 0.004, s * 0.0325, ey, 0.0888), [ '#3a2417', '#4d6b80', '#4a5a34', '#2a1a12'][idx % 4], 4, 3, B.body);
      T.add(T.ball(0.0155, 0.0052, 0.009, s * 0.0325, ey + 0.0078, 0.0826, 0.25), shade(skin, 0.9), 0, 0, B.body); // upper lid
      T.add(T.ball(0.0185, 0.0036, 0.006, s * 0.0335, ey + 0.0235, 0.087, 0, s * -0.14), shade(hairC, 0.85), 2, 3, B.body); // brow
      T.add(T.ball(0.009, 0.0185, 0.012, s * 0.0765, HY - 0.006, -0.004, 0, s * -0.12), shade(skin, 0.92), 0, 0, B.body); // ear
      T.add(T.ball(0.0075, 0.006, 0.007, s * 0.0095, HY - 0.031, 0.0975), shade(skin, 0.94), 0, 0, B.body); // nostril wing
    }
    T.add(T.loft([[HY + 0.012, 0.0065, 0.006, 0.092], [HY - 0.008, 0.0085, 0.009, 0.0965], [HY - 0.026, 0.0112, 0.0115, 0.1025], [HY - 0.036, 0.009, 0.008, 0.099]]), shade(skin, 0.98), 0, 0, B.body);
    const lip = shade(new THREE.Color(skin).lerp(new THREE.Color('#a03c3c'), fem ? 0.4 : 0.22).getStyle(), 0.9);
    T.add(T.ball(0.0225, 0.0042, 0.007, 0, HY - 0.0555, 0.0868), lip, 0, 0, B.body);
    T.add(T.ball(0.0195, 0.0052, 0.007, 0, HY - 0.063, 0.0858), shade(lip, 1.08), 0, 0, B.body);
    if (!fem && !player && idx % 5 === 2 || player) { // short beard / stubble shell
      const g = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI, Math.PI * 0.58, Math.PI * 0.4);
      g.scale(0.0725, 0.121, 0.094);
      g.translate(0, HY, 0.0005);
      T.add(g, new THREE.Color(skin).lerp(new THREE.Color(hairC), player ? 0.42 : 0.75).getStyle(), 2, 0, B.body);
    }
  }

  // ---------- Hair: a layered shell with a real hairline, strands painted along the flow ----------
  const hat = uniform?.hat ?? (!player && !lod && idx % 9 === 4 ? ['#7d2a2a', '#23405c', '#2b2d33'][idx % 3] : undefined);
  const strands = (x: number, y: number, z: number): number => 0.78 + 0.34 * hash(Math.round(Math.atan2(x, z + 0.02) * 26) + idx) + Math.max(0, y - HY) * 1.3;
  const hairCap = (len: number, puff: number, hairline: number): void => {
    const g = new THREE.SphereGeometry(1, lod ? 10 : 34, lod ? 6 : 18, 0, Math.PI * 2, 0, Math.PI * 0.72);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const a = Math.atan2(x, z); // 0 = face
      const front = Math.max(0, 1 - Math.abs(a) / 1.25);
      const low = hairline * front + (1 - front) * -len; // where the edge sits at this angle
      if (y < low) y = low + (y - low) * 0.12;
      const r = Math.sqrt(Math.max(0, 1 - Math.min(1, y * y)));
      const l = Math.hypot(x, z) || 1;
      const k = 1 + puff * (0.55 + 0.45 * Math.sin(a * 9 + y * 5 + idx)) + 0.018 * Math.sin(a * 23 + idx * 2);
      x = (x / l) * r * k; z = (z / l) * r * k;
      if (z < 0) z *= 1.1;
      p.setXYZ(i, x * 0.0805, y * 0.1185 * (1 + puff * 0.5) + HY + 0.002, z * 0.1005 - 0.0015);
    }
    g.computeVertexNormals();
    T.add(g, hairC, 2, 3, B.body, lod ? undefined : strands);
  };
  const cut = lod ? 0 : fem ? 1 + (Math.floor(hash(idx + 77) * 4)) : player ? 5 : [0, 5, 6, 0, 7][Math.floor(hash(idx + 77) * 5)];
  if (cut === 6) hairCap(0.34, 0.0, 0.5); // cropped
  else if (cut === 7) { /* shaved head */ } else if (cut === 4) { // curls
    hairCap(0.42, 0.1, 0.5);
    for (let k = 0; k < 26; k++) { const a = k * 2.4, y = 1 - (k / 26) * 1.15, r = Math.sqrt(Math.max(0, 1 - y * y)); if (Math.cos(a) * r > 0.55 && y < 0.55) continue; T.add(T.ball(0.03, 0.03, 0.03, Math.sin(a) * r * 0.088, HY + 0.012 + y * 0.118, Math.cos(a) * r * 0.1 - 0.006, 0, 0, 0.8), hairC, 2, 3, B.body, strands); }
  } else hairCap(cut === 5 ? 0.42 : cut === 0 ? 0.4 : 0.5, cut === 5 ? 0.07 : 0.045, cut === 5 ? 0.58 : 0.52);
  if (cut === 1) T.add(T.loft([[HY + 0.05, 0.078, 0.045, -0.055], [HY - 0.03, 0.09, 0.05, -0.062], [HY - 0.13, 0.098, 0.046, -0.07], [HY - 0.23, 0.088, 0.034, -0.082], [HY - 0.29, 0.06, 0.018, -0.086]]), hairC, 2, 3, B.body, strands);
  if (cut === 2) { T.add(T.ball(0.04, 0.04, 0.04, 0, HY + 0.085, -0.098), hairC, 2, 3, B.body, strands); }
  if (cut === 3) T.add(T.loft([[HY + 0.05, 0.02, 0.022, -0.1], [HY + 0.01, 0.03, 0.03, -0.122], [HY - 0.09, 0.028, 0.028, -0.13], [HY - 0.2, 0.012, 0.012, -0.124]]), hairC, 2, 3, B.body, strands);
  if (hat) {
    const g = new THREE.SphereGeometry(1, lod ? 10 : 26, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
    g.scale(0.088, 0.086, 0.106);
    g.rotateX(-0.1);
    g.translate(0, HY + 0.045, -0.002);
    T.add(g, hat, 1, 3, B.body);
    T.add(T.ball(0.07, 0.005, 0.06, 0, HY + 0.05, 0.115, 0.12), shade(hat, 0.75), 1, 3, B.body);
  }
  if (!lod && !player && !uniform && idx % 8 === 5) { // glasses
    for (const s of [-1, 1]) { const r = new THREE.TorusGeometry(0.0195, 0.0018, 6, 18); r.translate(s * 0.0335, HY + 0.001, 0.0965); T.add(r, '#1d1f24', 3, 3, B.body); const tm = new THREE.BoxGeometry(0.002, 0.003, 0.09); tm.translate(s * 0.074, HY + 0.004, 0.05); T.add(tm.toNonIndexed(), '#1d1f24', 3, 3, B.body); }
    T.add(T.ball(0.012, 0.0018, 0.002, 0, HY + 0.004, 0.0985), '#1d1f24', 3, 3, B.body);
  }

  // ---------- Arms ----------
  for (const s of [-1, 1]) {
    const up = s < 0 ? B.la : B.ra, lo = s < 0 ? B.laLow : B.raLow;
    const x = s * SH_X * (fem ? 0.94 : 1.0);
    const sl = bare ? 1 : 1.12 * bulk;
    const y0 = SHOULDER;
    // Sleeve starts inside the shoulder, so there is no ball joint to see
    const sleeve: Ring[] = [[0.034, 0.024, 0.036, -0.004, -s * 0.03], [0.018, 0.045, 0.053, -0.003, -s * 0.014], [-0.02, 0.0525 * sl, 0.056 * sl], [-0.08, 0.051 * sl, 0.054 * sl], [-0.16, 0.046 * sl, 0.049 * sl]];
    if (bare) {
      T.add(T.loft([...sleeve.map(([a, b, c, d, e]) => [a, b * 1.06, c * 1.06, d, e] as Ring), [-0.17, 0.052, 0.054]], x, y0), topC, 1, 1, up, fold);
      T.add(T.loft([[-0.12, 0.043, 0.045], [-0.2, 0.04, 0.042], [-0.26, 0.036, 0.038], [-0.285, 0.036, 0.037], [-0.33, 0.037, 0.038], [-0.42, 0.031, 0.031], [-0.5, 0.0235, 0.025], [-0.53, 0.022, 0.025]], x, y0), skin, 0, 0, up);
    } else {
      T.add(T.loft([...sleeve, [-0.24, 0.0425 * sl, 0.045 * sl], [-0.285, 0.041 * sl, 0.044 * sl], [-0.33, 0.041 * sl, 0.043 * sl], [-0.42, 0.036 * sl, 0.037 * sl], [-0.5, 0.032 * sl, 0.033 * sl], [-0.515, 0.031 * sl, 0.032 * sl]], x, y0), topC, 1, 1, up, fold);
      T.add(T.loft([[-0.505, 0.027, 0.028], [-0.54, 0.0225, 0.025]], x, y0), style === 2 ? '#eceae4' : skin, style === 2 ? 1 : 0, 0, lo);
    }
    // Hand: palm, curled fingers, thumb
    const hy = y0 - 0.575;
    T.add(T.ball(0.0165, 0.042, 0.033, x, hy, 0.003), skin, 0, 0, lo);
    if (!lod) {
      for (let f = 0; f < 4; f++) { const fz = -0.021 + f * 0.0148; const L = [0.034, 0.041, 0.044, 0.038][f]; T.add(T.ball(0.0078, L * 0.62, 0.0082, x - s * 0.003, hy - 0.047, fz + 0.003, 0.06), skin, 0, 0, lo); T.add(T.ball(0.0072, L * 0.5, 0.0076, x - s * 0.013, hy - 0.077, fz + 0.006, 0.1, s * -0.5), shade(skin, 0.97), 0, 0, lo); }
      T.add(T.ball(0.0095, 0.031, 0.0095, x - s * 0.007, hy - 0.012, 0.036, -0.5), skin, 0, 0, lo);
    }
  }

  // ---------- Legs and shoes ----------
  for (const s of [-1, 1]) {
    const up = s < 0 ? B.ll : B.rl, lo = s < 0 ? B.llLow : B.rlLow;
    const x = s * HIP_X * hp;
    const w = style === 2 ? 1.06 : fem ? 0.95 : 1.04;
    const legC = style === 4 ? skin : pantsC;
    const st: Stuff = style === 4 ? 0 : 1;
    T.add(T.loft([
      [0.02, 0.074, 0.088, -0.006, -s * 0.01], [-0.05, 0.083 * w, 0.092 * w, -0.004], [-0.16, 0.079 * w, 0.085 * w], [-0.3, 0.066 * w, 0.071 * w, 0.003], [-0.42, 0.055 * w, 0.06 * w, 0.004],
      [-0.47, 0.053 * w, 0.058 * w, 0.004], [-0.53, 0.052 * w, 0.057 * w, -0.003], [-0.63, 0.052 * w, 0.058 * w, -0.01], [-0.74, 0.043 * w, 0.048 * w, -0.008], [-0.83, 0.041 * w, 0.045 * w, -0.002], [-0.855, 0.042 * w, 0.047 * w],
    ], x, HIP), legC, st, style === 4 ? 0 : 2, up, st === 1 ? (a, y, z) => 0.95 + 0.07 * Math.sin(y * 31 + idx) * Math.sin(a * 40 + z * 33) : undefined);
    T.add(T.loft([[0.0, 0.041, 0.096, 0.036], [0.014, 0.0445, 0.103, 0.036], [0.03, 0.0445, 0.103, 0.036]], x, 0, 0, 0.75), lod ? shoe : shade(shoe === '#dfe0e2' ? '#ffffff' : shoe, shoe === '#dfe0e2' ? 0.95 : 0.55), 3, 3, lo);
    T.add(T.loft([[0.028, 0.043, 0.1, 0.035], [0.055, 0.041, 0.09, 0.028], [0.078, 0.038, 0.06, 0.004], [0.105, 0.036, 0.045, -0.008]], x, 0, 0, 0.82), shoe, 3, 3, lo);
  }

  const g = mergeGeometries(T.parts, false)!;
  for (const p of T.parts) p.dispose();
  return g;
}

/** Bone weights with a soft blend across elbows, knees, hips and shoulders. */
function weigh(g: THREE.BufferGeometry): void {
  const p = g.getAttribute('position'), b = g.getAttribute('aBone');
  const si = new Uint16Array(p.count * 4), sw = new Float32Array(p.count * 4);
  const ss = (a: number, c: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (c - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), bone = b.getX(i);
    let a = bone, c = 0, w = 1;
    if (bone === B.la || bone === B.ra) { // upper sleeve runs the whole arm: split at the elbow, melt into the body at the top
      const e = SHOULDER - ELBOW;
      if (y > SHOULDER - 0.03) { c = B.body; w = 1 - ss(SHOULDER - 0.03, SHOULDER + 0.04, y) * 0.75; }
      else { c = bone + 1; w = ss(e - 0.045, e + 0.045, y); }
    } else if (bone === B.ll || bone === B.rl) {
      const k = HIP - KNEE;
      if (y > HIP - 0.06) { c = B.body; w = 1 - ss(HIP - 0.06, HIP + 0.03, y) * 0.7; }
      else { c = bone + 1; w = ss(k - 0.06, k + 0.06, y); }
    }
    si[i * 4] = a; si[i * 4 + 1] = c;
    sw[i * 4] = w; sw[i * 4 + 1] = 1 - w;
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
}

/** Cloth weave and creases, soft skin, glossy eyes, hair sheen: one material for everybody. */
let shared: THREE.MeshStandardMaterial | null = null;
function material(): THREE.MeshStandardMaterial {
  if (shared) return shared;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, envMapIntensity: 0.8 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aStuff; varying float vSt; varying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSt = aStuff; vRest = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying float vSt; varying vec3 vRest;
      float hhH(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float hhN(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
        return mix(mix(mix(hhH(i),hhH(i+vec3(1,0,0)),f.x),mix(hhH(i+vec3(0,1,0)),hhH(i+vec3(1,1,0)),f.x),f.y),mix(mix(hhH(i+vec3(0,0,1)),hhH(i+vec3(1,0,1)),f.x),mix(hhH(i+vec3(0,1,1)),hhH(i+vec3(1,1,1)),f.x),f.y),f.z); }
      float hhCrease(vec3 p){ return hhN(p * vec3(16.,9.,16.)) * .7 + hhN(p * vec3(38.,20.,38.) + 5.) * .3; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        bool cloth = vSt > .5 && vSt < 1.5; bool skinM = vSt < .5; bool hairM = vSt > 1.5 && vSt < 2.5; bool eyeM = vSt > 3.5;
        if (cloth) { float w = sin(vRest.x * 1500.) * sin(vRest.y * 1500.); diffuseColor.rgb *= .9 + .2 * hhCrease(vRest) + w * .035; }
        if (skinM) diffuseColor.rgb *= .95 + .1 * hhN(vRest * 90.);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = skinM ? .56 : hairM ? .5 : eyeM ? .12 : cloth ? .92 : .48;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (cloth) { float e = .006; float c0 = hhCrease(vRest);
          vec3 gN = vec3(hhCrease(vRest + vec3(e,0,0)) - c0, hhCrease(vRest + vec3(0,e,0)) - c0, hhCrease(vRest + vec3(0,0,e)) - c0) / e;
          normal = normalize(normal - (viewMatrix * vec4(gN, 0.)).xyz * .035); }`)
      // Light bleeds a little through skin at grazing angles
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (skinM) { float rim = pow(1. - abs(dot(normalize(vViewPosition), normal)), 2.5); totalEmissiveRadiance += diffuseColor.rgb * vec3(.16,.05,.035) * rim; }');
  };
  return (shared = m);
}

const cache = new Map<string, THREE.BufferGeometry>();

export function buildHuman(idx: number, isPlayer: boolean, uniform?: Uniform): Human {
  const key = `${isPlayer ? 'p' : idx % 60}|${uniform ? JSON.stringify(uniform) : ''}`;
  let g = cache.get(key);
  if (!g) {
    g = tailor({ idx: isPlayer ? 0 : idx % 60, player: isPlayer, uniform, seg: 18 });
    weigh(g);
    g.deleteAttribute('aBone');
    g.deleteAttribute('aSlot');
    cache.set(key, g);
  }
  const group = new THREE.Group();
  const root = new THREE.Group();
  const tall = isPlayer ? 1.04 : (idx % 2 ? 0.965 : 1.03) + (hash(idx + 9) - 0.5) * 0.09;
  root.scale.set(tall * (0.98 + hash(idx + 19) * 0.06), tall, tall);
  group.add(root);

  const bone = (x: number, y: number, parent: THREE.Object3D): THREE.Bone => { const b = new THREE.Bone(); b.position.set(x, y, 0); parent.add(b); return b; };
  const m = new THREE.SkinnedMesh(g, material());
  m.castShadow = true;
  const body = bone(0, 0, m);
  const limb = (x: number, y: number, len: number): [THREE.Bone, THREE.Bone] => { const a = bone(x, y, body); const b = bone(0, -len, a); a.userData.lower = b; return [a, b]; };
  const [la, la2] = limb(-SH_X, SHOULDER, ELBOW);
  const [ra, ra2] = limb(SH_X, SHOULDER, ELBOW);
  const [ll, ll2] = limb(-HIP_X, HIP, KNEE);
  const [rl, rl2] = limb(HIP_X, HIP, KNEE);
  root.add(m);
  m.updateMatrixWorld(true);
  m.bind(new THREE.Skeleton([body, la, la2, ra, ra2, ll, ll2, rl, rl2]));
  m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.5); // fixed: covers sitting, lying and punching
  return { group, leftArm: la, rightArm: ra, leftLeg: ll, rightLeg: rl };
}

/** Low-detail version for the instanced crowd: tint slots and limb tags instead of a skeleton. */
export function crowdGeometry(): THREE.BufferGeometry {
  const g = tailor({ idx: 2, player: false, seg: 9, plain: true });
  const b = g.getAttribute('aBone');
  const limb = new Float32Array(b.count);
  for (let i = 0; i < b.count; i++) { const k = b.getX(i); limb[i] = k === B.la || k === B.laLow ? 2 : k === B.ra || k === B.raLow ? -2 : k === B.ll || k === B.llLow ? -1 : k === B.rl || k === B.rlLow ? 1 : 0; }
  g.setAttribute('aLimb', new THREE.BufferAttribute(limb, 1));
  g.setAttribute('aPart', g.getAttribute('aSlot'));
  for (const n of ['aBone', 'aSlot', 'aStuff', 'color']) g.deleteAttribute(n);
  return g;
}
