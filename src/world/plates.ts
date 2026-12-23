import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { plateOf } from '../systems/speed';
import { plateSpots, type RideKind } from './cars';

/** Every car in traffic has a number on it. They share one sheet of plates, so a street full of them is one more draw. */
const COLS = 8, ROWS = 16;
export const SHEET = COLS * ROWS;
const at = new Map<string, number>(Array.from({ length: SHEET }, (_, i) => [plateOf(i), i]));

function paint(x: CanvasRenderingContext2D, text: string, l: number, t: number, w: number, h: number): void {
  x.fillStyle = '#f2efe3'; x.fillRect(l, t, w, h);
  x.fillStyle = '#d8653b'; x.fillRect(l, t, w, h * 0.13);
  x.fillStyle = '#1f7f7b'; x.fillRect(l, t + h * 0.89, w, h * 0.11);
  x.strokeStyle = '#8d8a80'; x.lineWidth = h * 0.05; x.strokeRect(l + h * 0.025, t + h * 0.025, w - h * 0.05, h * 0.95);
  x.fillStyle = '#1c2450'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `800 ${h * 0.72}px "Arial Narrow", Arial, sans-serif`;
  x.fillText(text, l + w / 2, t + h * 0.54, w * 0.9);
}
const tex = (c: HTMLCanvasElement): THREE.CanvasTexture => { const q = new THREE.CanvasTexture(c); q.colorSpace = THREE.SRGBColorSpace; q.anisotropy = 8; return q; };
const matt = (map: THREE.Texture): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ map, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 });
let sheetTex: THREE.CanvasTexture | null = null, sheetMat: THREE.MeshStandardMaterial | null = null;
function sheet(): THREE.CanvasTexture {
  if (sheetTex) return sheetTex;
  const c = document.createElement('canvas'); c.width = COLS * 160; c.height = ROWS * 32;
  const x = c.getContext('2d')!;
  for (let i = 0; i < SHEET; i++) paint(x, plateOf(i), (i % COLS) * 160, Math.floor(i / COLS) * 32, 160, 32);
  return (sheetTex = tex(c));
}
const shape = new Map<string, THREE.BufferGeometry>();
/** Front and back plates for one kind of car, with the picture taken from square `i` of the sheet, or all of it. */
function quads(kind: RideKind, i = -1): THREE.BufferGeometry {
  const key = `${kind}|${i}`, had = shape.get(key);
  if (had) return had;
  const g = mergeGeometries(plateSpots(kind).map((s) => { const q = new THREE.PlaneGeometry(0.5, 0.1); if (s.d < 0) q.rotateY(Math.PI); return q.translate(0, s.y, s.z + s.d * 0.034); }))!;
  if (i >= 0) { const u = g.getAttribute('uv'); for (let k = 0; k < u.count; k++) u.setXY(k, (u.getX(k) + (i % COLS)) / COLS, (u.getY(k) + ROWS - 1 - Math.floor(i / COLS)) / ROWS); }
  shape.set(key, g);
  return g;
}

/** The plates for one car. Known numbers come off the sheet, and anything personal is printed specially. */
export function plateMesh(kind: RideKind, text: string): THREE.Mesh {
  const i = at.get(text) ?? -1;
  let m: THREE.Mesh;
  if (i >= 0) m = new THREE.Mesh(quads(kind, i), (sheetMat ??= matt(sheet())));
  else { const c = document.createElement('canvas'); c.width = 320; c.height = 64; paint(c.getContext('2d')!, text, 0, 0, 320, 64); m = new THREE.Mesh(quads(kind), matt(tex(c))); }
  m.userData.solid = false;
  return m;
}

/** Plates for instanced traffic. */
export class FleetPlates {
  private readonly im: Record<'sedan' | 'suv', THREE.InstancedMesh>;
  private readonly no: Record<'sedan' | 'suv', THREE.InstancedBufferAttribute>;
  constructor(parent: THREE.Object3D, private readonly max: number) {
    const m = matt(sheet());
    m.customProgramCacheKey = () => 'fleet-plate';
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float iPlate;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = (uv + vec2(mod(iPlate, ${COLS}.), ${ROWS - 1}. - floor(iPlate / ${COLS}.))) / vec2(${COLS}., ${ROWS}.);`);
    };
    const no = {} as Record<'sedan' | 'suv', THREE.InstancedBufferAttribute>;
    const mk = (k: 'sedan' | 'suv'): THREE.InstancedMesh => {
      const g = quads(k).clone(); g.setAttribute('iPlate', (no[k] = new THREE.InstancedBufferAttribute(new Float32Array(max), 1)));
      const im = new THREE.InstancedMesh(g, m, max);
      im.frustumCulled = false; im.count = 0; im.userData.solid = false;
      parent.add(im);
      return im;
    };
    this.im = { sedan: mk('sedan'), suv: mk('suv') }; this.no = no;
  }
  begin(): void { this.im.sedan.count = this.im.suv.count = 0; }
  add(k: 'sedan' | 'suv', m: THREE.Matrix4, seed: number): void { const im = this.im[k]; if (im.count >= this.max) return; this.no[k].setX(im.count, seed % SHEET); im.setMatrixAt(im.count++, m); }
  end(): void { for (const k of ['sedan', 'suv'] as const) { this.im[k].instanceMatrix.needsUpdate = true; this.no[k].needsUpdate = true; } }
}
