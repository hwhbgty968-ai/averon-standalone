import * as THREE from 'three';
import { WORLD_FX } from './cinematic';

/** Small deterministic generator, so every tree looks the same on every load. */
export function seeded(seed: number): () => number {
  let s = Math.abs(Math.round(seed * 7919)) % 2147483646 + 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Left half: a sprig of broad leaves. Right half: a pine branch, stem at the bottom. Greyscale, so vertices set the colour. */
function leafAtlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const x = c.getContext('2d')!;
  const r = seeded(3);
  const leaf = (px: number, py: number, a: number, len: number, v: number): void => {
    x.save();
    x.translate(px, py);
    x.rotate(a);
    x.fillStyle = `rgb(${v},${v},${v})`;
    x.beginPath();
    x.moveTo(-len / 2, 0);
    x.quadraticCurveTo(-len * 0.05, -len * 0.42, len / 2, 0);
    x.quadraticCurveTo(-len * 0.05, len * 0.42, -len / 2, 0);
    x.fill();
    x.strokeStyle = `rgba(${v * 0.6},${v * 0.6},${v * 0.6},.8)`;
    x.lineWidth = 1.2;
    x.beginPath();
    x.moveTo(-len / 2, 0);
    x.lineTo(len * 0.42, 0);
    x.stroke();
    x.restore();
  };
  for (let i = 0; i < 74; i++) {
    const a = i * 2.39996;
    const d = Math.sqrt(i / 74) * 98;
    leaf(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, a + (r() - 0.5) * 1.5, 34 + r() * 16, 130 + (i / 74) * 60 + r() * 65);
  }
  x.lineCap = 'round';
  for (let i = 0; i < 62; i++) {
    const y = 250 - i * 3.9;
    const w = 14 + Math.sin(Math.min(1, (i + 6) / 60) * Math.PI) * 92;
    for (const s of [-1, 1]) {
      const v = 120 + r() * 125;
      x.strokeStyle = `rgb(${v},${v},${v})`;
      x.lineWidth = 3.4;
      x.beginPath();
      x.moveTo(384, y);
      x.lineTo(384 + s * w * (0.75 + r() * 0.35), y - 12 - r() * 16);
      x.stroke();
    }
  }
  x.strokeStyle = '#7a7a7a';
  x.lineWidth = 6;
  x.beginPath();
  x.moveTo(384, 254);
  x.lineTo(384, 14);
  x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

let shared: THREE.MeshStandardMaterial | null = null;

/** One material for every leaf in the city: cut-out edges, soft rounded lighting and a gentle breeze. */
export function leafMaterial(): THREE.MeshStandardMaterial {
  if (shared) return shared;
  const m = new THREE.MeshStandardMaterial({ map: leafAtlas(), vertexColors: true, roughness: 0.82, side: THREE.DoubleSide, alphaTest: 0.42, alphaToCoverage: true });
  m.userData.leaf = true;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = WORLD_FX.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec4 lw = vec4(position, 1.);
        #ifdef USE_INSTANCING
          lw = instanceMatrix * lw;
        #endif
        lw = modelMatrix * lw;
        float gust = .6 + .4 * sin(uTime * .35 + lw.x * .02);
        transformed += gust * .07 * vec3(sin(uTime * 1.7 + lw.x * .9 + lw.y * .5), .5 * sin(uTime * 2.3 + lw.z * 1.1), cos(uTime * 1.4 + lw.z * .8 + lw.y * .4)); }`);
    sh.fragmentShader = sh.fragmentShader
      // Both sides of a leaf take the canopy's rounded lighting, otherwise half of them would go black
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      // Undo the dark fringe around cut-outs, and keep far-away leaves from thinning out
      .replace('#include <map_fragment>', `
        { vec4 lt = texture2D(map, vMapUv);
          vec2 px = vMapUv * vec2(512., 256.);
          float lod = max(0., .5 * log2(max(dot(dFdx(px), dFdx(px)), dot(dFdy(px), dFdy(px)))));
          diffuseColor.rgb *= lt.rgb / max(lt.a, .2);
          diffuseColor.a *= lt.a * (1. + lod * .3); }`);
  };
  return (shared = m);
}

/** Collects leaf quads for any number of trees and hedges into one mesh. */
export class LeafCards {
  private p: number[] = [];
  private n: number[] = [];
  private t: number[] = [];
  private c: number[] = [];
  private i: number[] = [];

  get count(): number { return this.p.length / 12; }

  private quad(corners: THREE.Vector3[], normal: THREE.Vector3, u0: number, col: THREE.Color, shade: number): void {
    const b = this.p.length / 3;
    corners.forEach((v, k) => {
      this.p.push(v.x, v.y, v.z);
      this.n.push(normal.x, normal.y, normal.z);
      this.t.push(u0 + (k === 1 || k === 2 ? 0.496 : 0.004), k > 1 ? 0.99 : 0.01);
      this.c.push(col.r * shade, col.g * shade, col.b * shade);
    });
    this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }

  /** A rounded mass of leaves. `mid` is the middle of the whole crown, so light wraps around the tree and not each clump. */
  clump(at: THREE.Vector3, r: number, n: number, size: number, col: THREE.Color, mid: THREE.Vector3, rnd: () => number): void {
    const d = new THREE.Vector3();
    const f = new THREE.Vector3();
    const u = new THREE.Vector3();
    const v = new THREE.Vector3();
    const pos = new THREE.Vector3();
    const nor = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      const y = 1 - ((k + 0.5) / n) * 1.75; // few leaves right underneath, where nobody sees them
      const a = k * 2.39996 + rnd();
      const h = Math.sqrt(Math.max(0, 1 - y * y));
      d.set(Math.cos(a) * h, y, Math.sin(a) * h);
      pos.copy(d).multiplyScalar(r * (0.8 + rnd() * 0.3));
      pos.y *= 0.88;
      pos.add(at);
      f.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(2.1).add(d).normalize();
      u.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(f).normalize();
      v.crossVectors(f, u);
      const s = size * (0.8 + rnd() * 0.45) * 0.5;
      nor.copy(pos).sub(mid).normalize().multiplyScalar(0.75).addScaledVector(d, 0.35).normalize();
      const quad = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([q, w]) => pos.clone().addScaledVector(u, q * s).addScaledVector(v, w * s));
      this.quad(quad, nor, 0, col, (0.72 + 0.42 * (nor.y * 0.5 + 0.5)) * (0.86 + rnd() * 0.3));
    }
  }

  /** Rings of drooping branches, wide at the bottom and closing to a tip. */
  pine(x: number, y0: number, z: number, radius: number, height: number, tiers: number, per: number, col: THREE.Color, rnd: () => number): void {
    for (let t = 0; t < tiers; t++) {
      const f = t / tiers;
      const len = radius * (1 - f * 0.86) * (0.92 + rnd() * 0.16);
      const y = y0 + height * (0.08 + f * 0.88);
      const count = Math.max(4, Math.round(per * (1 - f * 0.45)));
      const turn = rnd() * 6.28;
      for (let k = 0; k < count; k++) {
        const a = turn + (k / count) * Math.PI * 2 + (rnd() - 0.5) * 0.3;
        const dx = Math.cos(a), dz = Math.sin(a);
        const l = len * (0.88 + rnd() * 0.24);
        const w = l * 0.42;
        const droop = l * (0.34 - f * 0.5);
        const at = (o: number, s: number): THREE.Vector3 => new THREE.Vector3(x + dx * o * l - dz * s * w, y - o * droop - Math.abs(s) * w * 0.22, z + dz * o * l + dx * s * w);
        if (k % 2) { // every other branch hangs on edge, so the tree is full from eye level and not only from above
          const up = (o: number, s: number): THREE.Vector3 => new THREE.Vector3(x + dx * o * l, y - o * droop + s * w * 0.8, z + dz * o * l);
          this.quad([up(0, -1), up(0, 1), up(1, 1), up(1, -1)], new THREE.Vector3(dx * 0.8, 0.6, dz * 0.8).normalize(), 0.5, col, (0.55 + f * 0.45) * (0.85 + rnd() * 0.3));
          continue;
        }
        this.quad([at(0, -1), at(0, 1), at(1, 1), at(1, -1)], new THREE.Vector3(dx * 0.7, 0.75, dz * 0.7).normalize(), 0.5, col, (0.62 + f * 0.45) * (0.85 + rnd() * 0.3));
      }
    }
    // Upright tip
    const s = radius * 0.3;
    for (const [ux, uz] of [[1, 0], [0, 1]]) {
      const v = (q: number, h: number): THREE.Vector3 => new THREE.Vector3(x + ux * q * s, y0 + height * (h ? 1.12 : 0.84), z + uz * q * s);
      this.quad([v(-1, 0), v(1, 0), v(1, 1), v(-1, 1)], new THREE.Vector3(uz * 0.5, 0.8, ux * 0.5).normalize(), 0.5, col, 1.1);
    }
  }

  /** Clipped hedge: leaves over the top and sides of a box. */
  hedge(x: number, y: number, z: number, w: number, h: number, d: number, col: THREE.Color, rnd: () => number): void {
    const mid = new THREE.Vector3(x, y - h, z);
    const spot = new THREE.Vector3();
    const n = Math.round((w * d + 2 * h * (w + d)) * 3.2);
    for (let k = 0; k < n; k++) {
      const q = rnd() * (w * d + 2 * h * (w + d));
      if (q < w * d) spot.set((rnd() - 0.5) * w, h / 2, (rnd() - 0.5) * d);
      else if (rnd() < w / (w + d)) spot.set((rnd() - 0.5) * w, (rnd() - 0.5) * h, (rnd() < 0.5 ? -0.5 : 0.5) * d);
      else spot.set((rnd() < 0.5 ? -0.5 : 0.5) * w, (rnd() - 0.5) * h, (rnd() - 0.5) * d);
      spot.add(new THREE.Vector3(x, y, z));
      this.clump(spot, 0.06, 1, 0.62, col, mid, rnd);
    }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    return g;
  }

  mesh(): THREE.Mesh {
    const m = new THREE.Mesh(this.geometry(), leafMaterial());
    m.receiveShadow = true;
    return m;
  }
}
