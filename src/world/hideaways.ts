import * as THREE from 'three';
import { WAYS } from '../systems/society';
import { UNDERCROFT, kerb } from '../systems/crime';
import { CITY_CELLS } from '../systems/cityPlan';
import { Kit } from './boats';
import type { Solids } from './solids';
import { createSignTexture } from './textures';

export interface Front { key: string; site: string; name: string; sub: string; accent: string; kind: 'shop' | 'op' | 'home'; /** Worth more than a shop window. */ big?: boolean; state: 'building' | 'open' | 'shut' }
interface Host { scene: THREE.Scene; solids: Solids; clear: (x: number, z: number, r: number) => void; lamp: (x: number, y: number, z: number, hex: string, power: number, range: number) => void; groundAt: (x: number, z: number) => number }
const hue = (s: string): string => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return `#${new THREE.Color().setHSL(h / 360, 0.5, 0.24).getHexString()}`; };

/** The small doors under red lamps, and a front on the street for everything you own. */
export class Hideaways {
  private shown = new Map<string, { look: string; g: THREE.Group; x: number; z: number; gone: () => void }>();
  private spots = new Map<string, { x: number; z: number }>();
  private sig = '';

  constructor(private h: Host) { for (const w of WAYS) if (w.look !== 'none') this.way(w.look, w.x, w.z); }

  private way(look: 'hut' | 'grate' | 'pump', x: number, z: number): void {
    const y = this.h.groundAt(x, z), k = new Kit(this.h.solids);
    k.finish = 'dull';
    if (look === 'grate') {
      k.box(1.5, 0.05, 1.5, x, y + 0.03, z, '#1a1b1e'); for (let i = 0; i < 9; i++) k.box(0.05, 0.05, 1.4, x - 0.6 + i * 0.15, y + 0.07, z, '#6b6257', { air: true });
      k.box(0.12, 1.3, 0.12, x - 1, y + 0.65, z - 0.8, '#33363b'); k.box(0.2, 0.22, 0.2, x - 1, y + 1.4, z - 0.8, '#ff2038', { part: 'lamp', air: true });
      this.h.lamp(x - 0.8, y + 1.5, z - 0.5, '#ff3048', 7, 6);
    } else {
      this.h.clear(x, z, 3.4);
      const pump = look === 'pump', wall = pump ? '#7a4c3c' : '#5c6166', bz = z - 1.3;
      k.box(2.8, 2.9, 2.2, x, y + 1.45, bz, wall); k.box(3.1, 0.2, 2.5, x, y + 3, bz, '#2f3236'); k.box(1.1, 2.1, 0.08, x, y + 1.08, bz + 1.13, '#262a2f', { air: true }); k.box(0.07, 0.24, 0.08, x + 0.4, y + 1.1, bz + 1.2, '#9a9da2', { air: true });
      k.box(0.2, 0.2, 0.14, x, y + 2.5, bz + 1.17, '#ff2038', { part: 'lamp', air: true });
      if (pump) { k.cyl(0.16, 0.16, 2.6, x + 1.6, y + 1.3, bz, '#4a5a52'); k.ring(0.32, 0.04, x + 1.6, y + 1.5, bz + 0.3, '#a8322c'); } else for (let i = 0; i < 6; i++) k.box(0.7, 0.05, 0.05, x - 0.95, y + 2.2 - i * 0.12, bz + 1.13, '#33363b', { air: true });
      this.h.lamp(x, y + 2.4, z + 0.8, '#ff3048', 8, 7);
    }
    this.h.scene.add(k.build());
  }

  /** The first clear stretch of pavement on that block. */
  /** A stretch of blank wall on a pavement, facing the street, near here. The old town has no plan to look one up on. */
  wallNear(x: number, z: number, busy: { x: number; z: number }[]): { x: number; z: number }[] {
    const s = this.h.solids, out: { x: number; z: number; d: number }[] = [], flat = (px: number, pz: number): boolean => { const y = this.h.groundAt(px, pz); return y > 0.12 && y < 0.6; };
    for (let i = -30; i <= 30; i++) for (let j = -60; j <= 60; j++) {
      const px = Math.round(x) + i * 3, pz = Math.round(z) + j * 1.5, d = Math.hypot(px - x, pz - z);
      if (d < 26 || d > 92 || !s.blocked(px, pz - 1.7, 3, 0.2, 1) || s.blocked(px, pz + 0.9, 0.3, 0.3)) continue;
      if (![-2, 2].every((q) => s.blocked(px + q, pz - 1.7, 3, 0.2, 1)) || ![-2.4, -1.2, 0, 1.2, 2.4].every((q) => [-0.7, 0.3, 1.2, 2.4].every((v) => !s.blocked(px + q, pz + v, 0.3, 0.3)) && flat(px + q, pz + 1.4) && flat(px + q, pz + 2.4))) continue;
      if (busy.some((b) => Math.abs(b.x - px) < 6.5 && Math.abs(b.z - pz) < 7)) continue;
      out.push({ x: px, z: pz, d });
    }
    return out.sort((a, b) => a.d - b.d);
  }
  spotFor(site: string, half = 2.6): { x: number; z: number } | null {
    if (site[0] === '@') { const [x, z] = site.slice(1).split(',').map(Number); return { x, z }; }
    const key = `${site}|${half}`, had = this.spots.get(key), c = CITY_CELLS.find((q) => q.id === site);
    if (had || !c) return had ?? null;
    const y = 0.3, z = c.z1 + 1.1, free = (x: number): boolean => { for (let i = -half; i <= half; i += half / 4) for (const q of [-0.7, 0.3, 1.2, 2.2]) if (this.h.solids.blocked(x + i, z + q, y, 0.3)) return false; return true; };
    const at = [0, 7, -7, 12, -12, 4, -4, 17, -17].filter((q) => (Math.abs(q) < c.w / 2 - 3) && !(c === UNDERCROFT && Math.abs(q) < 6)).find((q) => free(c.cx + q)), p = at === undefined ? { x: kerb(c).x + (c === UNDERCROFT ? 9 : 0), z } : { x: c.cx + at, z };
    this.spots.set(key, p);
    return p;
  }

  /** Every front that is up. */
  doors(): { x: number; z: number }[] { return [...this.shown.values()].map((v) => ({ x: v.x, z: v.z })); }

  /** Put up, repaint or take down fronts so the street matches the books. */
  sync(list: Front[]): void {
    const sig = JSON.stringify(list);
    if (sig === this.sig) return;
    this.sig = sig;
    for (const [k, v] of [...this.shown]) if (!list.some((f) => f.key === k && JSON.stringify(f) === v.look)) { this.h.scene.remove(v.g); v.g.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); v.gone(); this.shown.delete(k); }
    for (const f of list) {
      if (this.shown.has(f.key)) continue;
      const p = this.spotFor(f.site, f.big ? 4.4 : f.kind === 'home' ? 2.2 : 2.6);
      if (!p) continue;
      this.h.clear(p.x, p.z, f.big ? 5.5 : 4);
      const g = f.kind === 'home' ? this.home(f) : f.kind === 'op' ? this.door(f) : f.big ? this.house(f) : this.shop(f);
      g.position.set(p.x, this.h.groundAt(p.x, p.z + 1.6), p.z);
      this.h.scene.add(g);
      const w = f.big ? 8.8 : f.kind === 'shop' ? 5.3 : f.kind === 'home' ? 4.3 : 3.1;
      this.shown.set(f.key, { look: JSON.stringify(f), g, x: p.x, z: p.z, gone: this.h.solids.shed(p.x, p.z, w, f.kind === 'shop' ? 1.7 : 1.5, 0, f.kind === 'home' ? 7 : 4) });
    }
  }
  private sign(name: string, sub: string, w: number, h: number, bg: string, y: number, z: number): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: createSignTexture(name.toUpperCase(), sub.toUpperCase(), bg, '#fff6e6', '#ffd9a0'), toneMapped: false }));
    m.position.set(0, y, z);
    return m;
  }
  private shop(f: Front): THREE.Group {
    const k = new Kit(), c = hue(f.name + f.sub);
    k.finish = 'dull';
    k.box(5.2, 3.7, 1.5, 0, 1.85, 0, '#cfc6b6'); k.box(5.5, 0.22, 1.9, 0, 3.75, 0.05, '#3a3632'); k.box(5.2, 0.5, 0.1, 0, 0.25, 0.79, c);
    if (f.state === 'building') {
      for (let i = 0; i < 5; i++) k.rod([-2.6 + i * 1.3, 0, 1.4], [-2.6 + i * 1.3, 3.9, 1.4], 0.035, '#b8bcc0'); for (const y of [1.3, 2.6, 3.8]) k.rod([-2.7, y, 1.4], [2.7, y, 1.4], 0.03, '#b8bcc0'); k.box(5.2, 0.06, 0.6, 0, 1.95, 1.2, '#a5804f'); k.box(4.6, 2.2, 0.05, 0, 1.6, 0.8, '#7f8d96');
    } else {
      k.box(2.9, 1.7, 0.06, -0.85, 1.5, 0.78, f.state === 'open' ? '#ffd9a0' : '#1c232a', { part: 'lamp' }); for (const x of [-2.35, -1.35, -0.35, 0.65]) k.box(0.08, 1.8, 0.1, x, 1.5, 0.8, '#2c2a28'); k.box(3.1, 0.09, 0.14, -0.85, 0.62, 0.82, '#2c2a28');
      k.box(1.1, 2.3, 0.08, 1.75, 1.2, 0.79, c); k.box(0.7, 1.2, 0.04, 1.75, 1.55, 0.84, f.state === 'open' ? '#ffe7bd' : '#1c232a', { part: 'lamp' }); k.ball(0.05, 1.35, 1.15, 0.88, '#d8b45a');
      for (let i = 0; i < 10; i++) k.box(0.52, 0.05, 1.1, -2.34 + i * 0.52, 2.62, 1.25, i % 2 ? c : '#f1e8d6', { rx: 0.32 });
    }
    const g = k.build(); g.add(this.sign(f.name, f.sub, 5, 0.95, c, 3.2, 0.83)); return g;
  }
  /** A front with floors above it: hotels, clubs, cinemas, anything people travel to. */
  private house(f: Front): THREE.Group {
    const k = new Kit(), c = hue(f.name + f.sub), open = f.state === 'open', H = 10.4, wall = ['#d8cdb8', '#b98f74', '#9aa3a6', '#cdb9a0'][f.key.length % 4];
    k.finish = 'dull';
    k.box(8.6, H, 1.6, 0, H / 2, 0, wall); k.box(9, 0.4, 2, 0, H + 0.1, 0, '#3a3632'); k.box(8.7, 0.22, 1.75, 0, 3.9, 0, '#e9e2d4'); k.box(8.62, 0.6, 1.66, 0, 0.3, 0, c);
    for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) { const x = -3.15 + i * 2.1, y = 5.5 + j * 2.9; k.box(1.24, 1.9, 0.08, x, y, 0.8, '#efe8da'); k.box(1.02, 1.68, 0.06, x, y, 0.84, open && (i * 3 + j * 5 + f.name.length) % 4 ? '#ffe0a6' : '#1c232a', { part: 'lamp' }); k.box(0.05, 1.68, 0.08, x, y, 0.86, '#efe8da'); k.box(1.4, 0.12, 0.3, x, y - 1, 0.92, '#e9e2d4'); }
    for (const s of [-1, 1]) { k.box(2.3, 2.2, 0.06, s * 2.85, 1.85, 0.8, open ? '#ffd9a0' : '#1c232a', { part: 'lamp' }); for (const q of [-1.15, 0, 1.15]) k.box(0.09, 2.3, 0.12, s * 2.85 + q, 1.85, 0.84, '#2c2a28'); }
    k.box(2.7, 2.9, 0.1, 0, 1.6, 0.8, '#2c2a28'); for (const s of [-1, 1]) { k.box(1.12, 2.5, 0.06, s * 0.6, 1.42, 0.86, open ? '#ffe7bd' : '#1c232a', { part: 'lamp' }); k.cyl(0.03, 0.03, 0.9, s * 0.12, 1.4, 0.96, '#d8b45a'); }
    k.box(3.6, 0.22, 1.7, 0, 3.25, 1.6, c); for (const s of [-1, 1]) k.cyl(0.05, 0.05, 3.2, s * 1.6, 1.6, 2.3, '#d8b45a'); if (open) k.box(3.3, 0.05, 1.4, 0, 3.12, 1.6, '#ffe7bd', { part: 'lamp' });
    if (f.state === 'building') { for (let i = 0; i < 7; i++) k.rod([-4.3 + i * 1.43, 0, 1.7], [-4.3 + i * 1.43, H, 1.7], 0.04, '#b8bcc0'); for (const y of [2, 4, 6, 8, 10]) { k.rod([-4.4, y, 1.7], [4.4, y, 1.7], 0.035, '#b8bcc0'); k.box(8.8, 0.06, 0.7, 0, y, 1.3, '#a5804f'); } }
    const g = k.build(), s = this.sign(f.name, f.sub, 6.4, 1.2, c, H + 1, 0.3);
    const over = this.sign(f.name, f.sub, 3.6, 0.68, c, 3.72, 2.47);
    g.add(s, over);
    const back = s.clone(); back.position.z = 0.22; back.rotation.y = Math.PI; g.add(back);
    return g;
  }
  /** Somebody's front door, with somebody's curtains. */
  private home(f: Front): THREE.Group {
    const k = new Kit(), c = hue(f.key + f.name), H = 7.2, wall = ['#9c5a45', '#c9b48f', '#8b9a94', '#b98f74', '#d9cfbb'][f.name.length % 5], lit = '#ffdca6';
    k.finish = 'dull';
    k.box(4.2, H, 1.5, 0, H / 2, 0, wall); k.box(4.5, 0.26, 1.85, 0, H + 0.1, 0, '#3a3632'); k.box(4.3, 0.14, 1.62, 0, 3.55, 0, '#e9e2d4');
    k.box(1.5, 0.18, 0.7, -1.05, 0.09, 1.05, '#bdb6a8'); k.box(1.24, 2.5, 0.06, -1.05, 1.36, 0.77, '#efe8da'); k.box(1, 2.12, 0.08, -1.05, 1.24, 0.8, c); k.box(0.56, 0.3, 0.05, -1.05, 1.98, 0.83, lit, { part: 'lamp' }); k.ball(0.04, -0.68, 1.14, 0.88, '#d8b45a'); k.box(0.2, 0.05, 0.04, -1.05, 1.42, 0.86, '#d8b45a');
    for (const [x, y, w, h] of [[0.95, 1.7, 1.5, 1.4], [-1.05, 5.1, 1.1, 1.5], [0.95, 5.1, 1.1, 1.5]] as const) { k.box(w + 0.22, h + 0.22, 0.06, x, y, 0.76, '#efe8da'); k.box(w, h, 0.05, x, y, 0.79, y > 3 ? '#2a3440' : lit, y > 3 ? {} : { part: 'lamp' }); for (const s of [-1, 1]) k.box(w * 0.2, h, 0.04, x + s * w * 0.4, y, 0.82, c); k.box(0.05, h, 0.05, x, y, 0.83, '#efe8da'); k.box(w + 0.36, 0.09, 0.24, x, y - h / 2 - 0.14, 0.86, '#e9e2d4'); }
    k.box(1.5, 0.2, 0.24, 0.95, 0.98, 0.95, '#5a4330'); for (let i = 0; i < 7; i++) k.ball(0.09, 0.35 + i * 0.2, 1.14, 0.95 + (i % 2) * 0.05, i % 3 ? '#d6456a' : '#4c8a43');
    return k.build();
  }
  /** Nothing to see here. */
  private door(f: Front): THREE.Group {
    const k = new Kit();
    k.finish = 'dull';
    k.box(3, 3, 1.4, 0, 1.5, 0, '#5a5450'); k.box(3.2, 0.16, 1.7, 0, 3.06, 0, '#2b2c30'); for (let i = 0; i < 12; i++) k.box(1.7, 0.15, 0.06, -0.5, 0.24 + i * 0.18, 0.73, i % 2 ? '#6e747a' : '#7d848b'); k.box(0.7, 2.1, 0.07, 0.95, 1.1, 0.73, '#2e3338'); k.box(0.3, 0.07, 0.03, 0.95, 1.6, 0.78, '#0c0d0f');
    k.box(0.16, 0.16, 0.12, 0.95, 2.5, 0.75, f.state === 'open' ? '#ffb347' : '#5a5f66', { part: 'lamp' });
    if (f.state === 'shut') { k.box(3, 0.12, 0.02, 0, 1.3, 0.8, '#ffd23a', { rz: 0.24 }); k.box(3, 0.12, 0.02, 0, 1.3, 0.8, '#ffd23a', { rz: -0.24 }); }
    return k.build();
  }
  near(x: number, z: number): { key: string } | null {
    for (const [key, v] of this.shown) if (Math.hypot(v.x - x, v.z + 1.8 - z) < 3.2) return { key };
    return null;
  }
  at(key: string): { x: number; z: number } | null { const v = this.shown.get(key); return v ? { x: v.x, z: v.z + 2.6 } : null; }
}
