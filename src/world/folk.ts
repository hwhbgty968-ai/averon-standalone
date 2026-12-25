import * as THREE from 'three';
import { kerb, type Pt } from '../systems/crime';
import { BOXES, LOCKUP, SHED, placeFor } from '../systems/saga';
import { playAt } from '../systems/audio';
import { Kit } from './boats';
import type { Human, Uniform } from './humans';
import type { Solids } from './solids';

/** An office that measures things. A green door on the side of a tower, and a very clean brass plate. */
const NINTH_CELL = placeFor(['tower', 'twin'], { x: 0, z: -330 }, 0, 0);
export const PLATE: Pt = { x: NINTH_CELL.cx - 13, z: NINTH_CELL.z1 + 1.3 };
export const NINTH_ADDRESS = NINTH_CELL.name;

interface Host {
  scene: THREE.Scene; solids: Solids;
  clear: (x: number, z: number, r: number) => void;
  ground: (x: number, z: number) => number;
  lamp: (x: number, y: number, z: number, hex: string, power: number, range: number) => void;
  human: (idx: number, wear?: Uniform) => Human;
  blocked: (x: number, z: number, r: number) => boolean;
}
interface Standing { h: Human; x: number; z: number; yaw: number; label: string; t: number; r: number }
interface Prop { g: THREE.Group; x: number; z: number; label: string }

/** People who are waiting for you, things that were left for you, and telephones that should not ring. */
export class Folk {
  private who = new Map<string, Standing>();
  private things = new Map<string, Prop>();
  private bells: { glow: THREE.MeshStandardMaterial; x: number; z: number }[] = [];
  /** Which telephone is ringing. */
  ringing = -1;
  private next = 0;

  constructor(private host: Host) {
    for (const b of BOXES) this.box(b.x, b.z, b.yaw);
    this.plate();
    this.shed();
  }

  // ---------------------------------------------------------------- People

  put(id: string, o: { x: number; z: number; yaw?: number; idx: number; wear?: Uniform; label: string }): void {
    if (this.who.has(id)) return;
    const h = this.host.human(o.idx, o.wear);
    for (let i = 1; i < 9 && this.host.blocked(o.x, o.z, 0.35); i++) o = { ...o, x: o.x + (i % 2 ? i : -i) * 0.6 }; // not inside a lamp post
    h.group.position.set(o.x, this.host.ground(o.x, o.z), o.z); h.group.rotation.y = o.yaw ?? 0;
    this.host.scene.add(h.group);
    this.who.set(id, { h, x: o.x, z: o.z, yaw: o.yaw ?? 0, label: o.label, t: o.idx, r: 3.4 });
  }
  has(id: string): boolean { return this.who.has(id) || this.things.has(id); }
  drop(id: string): void {
    const q = this.who.get(id), p = this.things.get(id);
    if (q) { q.h.group.removeFromParent(); this.who.delete(id); }
    if (p) { p.g.removeFromParent(); this.things.delete(id); }
  }
  clear(): void { for (const id of [...this.who.keys(), ...this.things.keys()]) this.drop(id); }

  // ---------------------------------------------------------------- Things

  static bag(): THREE.Group {
    const k = new Kit(); k.finish = 'dull';
    k.box(0.62, 0.34, 0.3, 0, 0.18, 0, '#b8a277'); k.box(0.5, 0.1, 0.2, 0, 0.39, 0, '#a8926a'); k.box(0.64, 0.03, 0.06, 0, 0.45, 0, '#6a5538');
    for (const x of [-0.18, 0.18]) k.box(0.05, 0.37, 0.32, x, 0.18, 0, '#7a6240');
    k.ring(0.13, 0.015, 0, 0.5, 0, '#6a5538');
    return k.build(true);
  }
  leave(id: string, kind: 'bag' | 'tin' | 'files' | 'case' | 'soil' | 'crate' | 'shoe', x: number, z: number, label: string): void {
    if (this.things.has(id)) return;
    let g: THREE.Group;
    if (kind === 'bag') g = Folk.bag();
    else {
      const k = new Kit(); k.finish = 'dull';
      if (kind === 'tin') { k.box(0.5, 0.42, 0.5, 0, 0.21, 0, '#8a8d92'); k.box(0.12, 0.035, 0.08, 0.08, 0.44, 0.1, '#8a2f3a'); }
      if (kind === 'files') { k.box(1.7, 0.08, 0.46, 0, 0.46, 0, '#6a4a30'); for (const s of [-0.7, 0.7]) k.box(0.1, 0.42, 0.42, s, 0.21, 0, '#3a3f47'); for (let i = 0; i < 3; i++) k.box(0.24, 0.03, 0.33, -0.42 + i * 0.42, 0.515, 0, ['#c9b98a', '#d9cba0', '#bba878'][i], { ry: (i - 1) * 0.12 }); k.ball(0.07, 0, 0.57, 0, '#7d7a74'); }
      if (kind === 'case') { k.box(0.5, 0.36, 0.13, 0, 0.18, 0, '#3a2416'); k.box(0.16, 0.04, 0.04, 0, 0.39, 0, '#241810'); for (const s of [-0.15, 0.15]) k.box(0.05, 0.05, 0.02, s, 0.29, 0.07, '#c9a24a'); }
      if (kind === 'soil') for (let i = 0; i < 5; i++) k.box(0.7, 0.24, 0.44, (i % 2) * 0.12, 0.12 + i * 0.22, (i % 3) * 0.05, i % 2 ? '#5a4a34' : '#6a573c', { ry: i * 0.3 });
      if (kind === 'crate') { k.box(1, 0.9, 1, 0, 0.45, 0, '#7a5a3a'); k.box(1.04, 0.08, 1.04, 0, 0.72, 0, '#3b2a20'); k.box(1.04, 0.08, 1.04, 0, 0.18, 0, '#3b2a20'); }
      if (kind === 'shoe') { k.box(0.11, 0.07, 0.3, 0, 0.055, 0, '#5a3a22'); k.box(0.11, 0.1, 0.13, 0, 0.13, -0.08, '#5a3a22'); k.box(0.12, 0.02, 0.31, 0, 0.012, 0, '#241810'); }
      g = k.build(true);
    }
    g.position.set(x, this.host.ground(x, z), z); g.rotation.y = 0.4;
    this.host.scene.add(g);
    this.things.set(id, { g, x, z, label });
  }

  // ---------------------------------------------------------------- Telephones, and a door

  private box(x: number, z: number, yaw: number): void {
    this.host.clear(x, z, 2.2);
    const y = this.host.ground(x, z), k = new Kit(), G = '#2f4a40', D = '#22362f';
    k.finish = 'dull';
    k.box(1.06, 0.12, 1.06, 0, 0.06, 0, '#4a4d50'); k.box(1.1, 0.2, 1.1, 0, 2.36, 0, G); k.box(0.94, 0.12, 0.94, 0, 2.52, 0, D);
    for (const a of [-0.47, 0.47]) for (const b of [-0.47, 0.47]) k.box(0.1, 2.2, 0.1, a, 1.2, b, G);
    k.box(0.88, 0.6, 0.05, 0, 0.42, -0.47, G); for (const s of [-1, 1]) k.box(0.05, 0.6, 0.88, s * 0.47, 0.42, 0, G);
   
    for (const q of [1.0, 1.5, 1.96]) { k.box(0.88, 0.04, 0.05, 0, q, -0.47, D); for (const s of [-1, 1]) k.box(0.05, 0.04, 0.88, s * 0.47, q, 0, D); }
    k.box(0.4, 0.56, 0.16, 0, 1.42, -0.36, '#1b1d20'); k.box(0.07, 0.32, 0.07, -0.14, 1.46, -0.245, '#0f1012'); k.cyl(0.08, 0.08, 0.03, 0.07, 1.46, -0.265, '#c9c3b2', { rx: Math.PI / 2, seg: 14 }); k.box(0.24, 0.03, 0.12, 0.05, 1.17, -0.27, '#8a8d92');
    const g = k.build(true), glow = new THREE.MeshStandardMaterial({ color: '#f4e8c4', emissive: '#ffdf9a', emissiveIntensity: 0.25 });
    for (const s of [0, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.13, 0.02), glow); m.position.set(0, 2.36, s ? 0.56 : -0.56); g.add(m); }
    g.position.set(x, y, z); g.rotation.y = yaw; this.host.scene.add(g);
    this.host.solids.box(x - Math.sin(yaw) * 0.3, z - Math.cos(yaw) * 0.3, 1, 0.5, y, y + 2.5, yaw);
    this.bells.push({ glow, x, z });
  }

  private plate(): void {
    const { x, z } = PLATE;
    this.host.clear(x, z, 3.6);
    const y = this.host.ground(x, z), k = new Kit(this.host.solids);
    k.finish = 'dull';
    k.box(3.2, 3.3, 1.5, x, y + 1.65, z - 0.5, '#8b8880'); k.box(3.5, 0.24, 1.9, x, y + 3.42, z - 0.45, '#6f6c66'); k.box(3.5, 0.12, 1.4, x, y + 0.06, z + 0.55, '#77746d', { air: true });
    for (const s of [-1, 1]) k.box(0.3, 2.9, 0.16, x + s * 0.86, y + 1.5, z + 0.33, '#a29f97', { air: true }); k.box(2.02, 0.26, 0.18, x, y + 2.78, z + 0.34, '#a29f97', { air: true });
    k.box(1.42, 2.5, 0.1, x, y + 1.37, z + 0.3, '#1f3b31', { air: true }); for (const s of [-1, 1]) for (const q of [0.75, 1.9]) k.box(0.5, 0.85, 0.04, x + s * 0.33, y + q, z + 0.37, '#2a4d40', { air: true });
    k.ball(0.055, x + 0.12, y + 1.32, z + 0.41, '#d9b45a'); k.box(0.34, 0.07, 0.03, x, y + 1.05, z + 0.4, '#d9b45a', { air: true });
    const c = document.createElement('canvas'); c.width = 512; c.height = 340; const g = c.getContext('2d')!;
    g.fillStyle = '#c9a24a'; g.fillRect(0, 0, 512, 340); g.strokeStyle = '#6a4f1c'; g.lineWidth = 10; g.strokeRect(14, 14, 484, 312); g.fillStyle = '#3a2a0c'; g.textAlign = 'center'; g.font = '700 58px Georgia, serif'; g.fillText('WEIGHTS', 256, 104); g.font = 'italic 40px Georgia, serif'; g.fillText('and', 256, 152); g.font = '700 58px Georgia, serif'; g.fillText('MEASURES', 256, 212); g.font = '34px Georgia, serif'; g.fillText('No callers', 256, 282);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.42), new THREE.MeshStandardMaterial({ map: t, metalness: 0.35, roughness: 0.35 })); m.position.set(x + 1.28, y + 1.55, z + 0.265); this.host.scene.add(m);
    k.box(0.66, 0.46, 0.03, x + 1.28, y + 1.55, z + 0.245, '#6a4f1c', { air: true });
    k.box(0.12, 0.12, 0.34, x, y + 3.02, z + 0.42, '#23252b', { air: true }); k.ball(0.11, x, y + 2.98, z + 0.62, '#ffe6b0', 'lamp');
    const grp = k.build(true); this.host.scene.add(grp);
    this.host.lamp(x, y + 2.9, z + 1.2, '#ffe0a8', 12, 9);
  }

  /** Brick, a tin roof, a shutter that has never gone all the way up, and somewhere to sit. */
  private shed(): void {
    const x = SHED.x, z = LOCKUP.z1 + 0.35;
    this.host.clear(x, z, 4.2);
    const y = this.host.ground(x, z + 1.6), k = new Kit(this.host.solids), B = '#7a4c3c';
    k.finish = 'dull';
    k.box(5.4, 3, 0.2, x, y + 1.5, z - 0.95, B); for (const s of [-1, 1]) k.box(0.2, 3, 2, x + s * 2.6, y + 1.5, z, B); k.box(5.4, 0.62, 0.2, x, y + 2.69, z + 0.95, B); for (const s of [-1, 1]) k.box(0.7, 2.4, 0.2, x + s * 2.15, y + 1.2, z + 0.95, B);
    k.box(5.8, 0.12, 2.5, x, y + 3.08, z + 0.05, '#4f5357'); for (let i = 0; i < 12; i++) k.box(0.05, 0.05, 2.5, x - 2.6 + i * 0.47, y + 3.16, z + 0.05, '#5c6166', { air: true });
    for (let i = 0; i < 7; i++) k.box(3.6, 0.12, 0.05, x, y + 2.32 - i * 0.125, z + 0.9, i % 2 ? '#5d6b66' : '#54615c', { air: true }); k.box(3.62, 0.08, 0.09, x, y + 1.5, z + 0.9, '#3f4a46', { air: true });
    k.box(4.9, 0.04, 1.7, x, y + 0.03, z, '#4a4642'); k.box(1.5, 0.05, 0.4, x - 1.4, y + 1.5, z - 0.64, '#6a4a30', { air: true }); for (let i = 0; i < 4; i++) k.cyl(0.07, 0.07, 0.2, x - 1.95 + i * 0.34, y + 1.625, z - 0.64, ['#b8463a', '#c9b98a', '#4a6a7a', '#c9b98a'][i], { seg: 10 });
    for (const [dx, dz, s, c] of [[-1.7, -0.3, 0.6, '#7a5a3a'], [-0.9, -0.45, 0.5, '#6a4a30'], [1.7, -0.35, 0.62, '#7a5a3a']] as const) k.box(s, s, s, x + dx, y + 0.05 + s / 2, z + dz, c); k.box(0.46, 0.4, 0.46, x + 1.7, y + 0.87, z - 0.35, '#8a6a44', { ry: 0.4 });
    k.box(0.5, 0.42, 0.5, x - 1.5, y + 0.21, z + 1.5, '#7a5a3a', { ry: 0.2 }); k.box(0.24, 0.26, 0.2, x + 0.1, y + 0.18, z - 0.5, '#8a8d92'); // a crate to sit on, and a paraffin stove
    k.box(0.2, 0.1, 0.26, x, y + 2.82, z + 1.12, '#23252b', { air: true }); k.ball(0.09, x, y + 2.74, z + 1.14, '#ffd9a0', 'lamp');
    this.host.scene.add(k.build(true));
    this.host.lamp(x, y + 2.6, z + 1.7, '#ffcf8a', 11, 9);
  }

  // ---------------------------------------------------------------- What you can do here

  near(x: number, z: number): { id: string; label: string } | null {
    let best: { id: string; label: string } | null = null, bd = 9;
    for (const [id, q] of this.who) { const d = Math.hypot(q.x - x, q.z - z); if (d < q.r && d < bd) { bd = d; best = { id, label: q.label }; } }
    for (const [id, q] of this.things) { const d = Math.hypot(q.x - x, q.z - z); if (d < 2.6 && d < bd) { bd = d; best = { id, label: q.label }; } }
    if (best) return best;
    for (let i = 0; i < this.bells.length; i++) if (Math.hypot(this.bells[i].x - x, this.bells[i].z - z) < 2.3) return { id: `phone_${i}`, label: this.ringing === i ? 'Answer it' : 'A telephone' };
    if (Math.hypot(PLATE.x - x, PLATE.z + 0.9 - z) < 2.5) return { id: 'plate', label: 'Weights and Measures' };
    return null;
  }

  update(dt: number, px: number, pz: number, out: boolean): void {
    for (const q of this.who.values()) {
      q.t += dt;
      const d = Math.hypot(px - q.x, pz - q.z), want = d < 9 ? Math.atan2(px - q.x, pz - q.z) : q.yaw + Math.sin(q.t * 0.23) * 0.5, r = q.h.group.rotation;
      q.h.group.visible = d < 170;
      r.y += Math.atan2(Math.sin(want - r.y), Math.cos(want - r.y)) * Math.min(1, dt * 2.6);
      const s = Math.sin(q.t * 1.1) * 0.05, near = d < 4;
      q.h.leftArm.rotation.x = s; q.h.rightArm.rotation.x = near ? -0.3 + Math.sin(q.t * 2.1) * 0.16 : -s;
      for (const [a, k] of [[q.h.leftArm, -0.25], [q.h.rightArm, near ? -0.8 : -0.25]] as const) { const l = a.userData.lower as THREE.Object3D | undefined; if (l) l.rotation.x = k; }
      if (q.h.head) q.h.head.rotation.y = near ? 0 : Math.sin(q.t * 0.41) * 0.6;
    }
    for (let i = 0; i < this.bells.length; i++) {
      const b = this.bells[i], on = this.ringing === i;
      b.glow.emissiveIntensity = on ? 0.6 + Math.abs(Math.sin(performance.now() / 160)) * 1.6 : 0.25;
      if (on && out && (this.next -= dt) <= 0) { this.next = 2.6; const d = Math.hypot(px - b.x, pz - b.z); if (d < 90) playAt('ring', d * 0.4); }
    }
  }
}
