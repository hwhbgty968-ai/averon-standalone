import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ALLEYS, SHADY, around, type ShadyPerson } from '../systems/shady';
import { Kit } from './boats';
import { buildHuman, fist, type Human } from './humans';
import type { Solids } from './solids';

export interface ShadyHost {
  scene: THREE.Scene;
  solids: Solids;
  addLamp: (x: number, y: number, z: number, color: string, power: number, range: number) => void;
}
interface Figure { spec: ShadyPerson; h: Human | null; yaw: number; y: number; on: boolean }

const TAGS = ['NO GODS NO RENT', 'THE LION EATS LAST', 'SEAT 14', 'WHO TURNED OFF THE LIGHT', 'KESTREL FLIES', 'EAT THE ASX'];
const low = (m: THREE.Object3D, r: number): void => { const l = m.userData.lower as THREE.Object3D | undefined; if (l) l.rotation.x = r; };

/** Back alleys and the people who prefer them. */
export class Shady {
  readonly root = new THREE.Group();
  private folk: Figure[] = SHADY.map((spec) => ({ spec, h: null, yaw: spec.yaw, y: 0, on: false }));
  private fires: { m: THREE.Mesh; x: number; z: number }[] = [];
  private lamps: { m: THREE.MeshBasicMaterial; seed: number }[] = [];
  private time = 0;
  /** People who are lying low because somebody talked. */
  away: (id: string) => boolean = () => false;

  constructor(private host: ShadyHost) {
    ALLEYS.forEach((a, i) => this.dress(a.x, a.z, i));
    this.cupTable(-96, 129.6);
    host.scene.add(this.root);
  }

  /** Distance to the wall on each side of the alley, measured from what is really there. */
  private walls(x: number, z: number): [number, number] {
    const go = (s: number): number => { for (let d = 0.6; d < 9; d += 0.1) if (this.host.solids.blocked(x + s * d, z, 0.3, 0.05, 1.7, 1.2)) return d; return 9; };
    return [go(-1), go(1)];
  }

  private dress(x: number, z: number, i: number): void {
    const [l, r] = this.walls(x, z), y = this.host.solids.floorAt(x, z, 0.6) ?? 0;
    const k = new Kit(this.host.solids);
    k.finish = 'dull';
    const s = i % 2 ? 1 : -1, wall = s > 0 ? r : l, other = s > 0 ? l : r;
    // A skip, its lid half open, and what did not fit in it
    const dx = x + s * (wall - 0.75), dz = z + 4.4, green = ['#2f4a3a', '#3a3f4a', '#5a3a2a'][i % 3];
    k.box(1.2, 1.15, 2.3, dx, y + 0.68, dz, green);
    k.box(1.3, 0.09, 2.4, dx, y + 1.28, dz, '#1d2022', { rz: s * 0.16 });
    for (const e of [-0.9, 0.9]) { k.box(1.26, 0.9, 0.08, dx, y + 0.68, dz + e, '#1f2a25', { air: true }); k.cyl(0.08, 0.08, 0.1, dx + 0.45, y + 0.08, dz + e, '#111', { rz: Math.PI / 2, seg: 8 }); }
    for (const [ox, oz, q] of [[-0.3, 1.75, 0.34], [0.35, 1.9, 0.28], [0.05, 2.3, 0.3], [0.2, -1.7, 0.32]] as const) k.ball(q, dx + ox * s, y + q * 0.7, dz + oz, '#15161a', 'dull', 0.8);
    // Pallets and boxes along the other wall
    const px = x - s * (other - 0.55);
    for (let n = 0; n < 4; n++) k.box(0.95, 0.09, 1.1, px, y + 0.07 + n * 0.14, z - 5.2, '#6d5237', { ry: n * 0.05 });
    k.box(0.6, 0.5, 0.6, px, y + 0.87, z - 5.1, '#8a6a45', { ry: 0.3 });
    k.box(0.55, 0.45, 0.5, px, y + 0.25, z - 6.4, '#7d6040', { ry: -0.2 });
    k.box(0.9, 0.02, 1.9, px, y + 0.02, z + 1.4, '#7a6a55', { air: true }); // flattened card somebody sleeps on
    k.box(0.05, 1.7, 3.7, x - s * (other - 0.06), y + 1.65, z + 3.4, '#7a6446', { air: true }); // a boarded-up window
    // Drainpipes, a duct and a caged lamp
    k.rod([x - l + 0.1, y, z - 2.4], [x - l + 0.1, y + 7, z - 2.4], 0.07, '#4a4d52');
    k.rod([x + r - 0.1, y, z + 1.1], [x + r - 0.1, y + 7, z + 1.1], 0.07, '#4a4d52');
    k.box(0.5, 0.7, 0.9, x + s * (wall - 0.3), y + 3.6, z - 1.2, '#6b7076', { air: true });
    k.box(0.26, 0.08, 0.2, x - s * (other - 0.12), y + 3.1, z - 0.2, '#2a2c30', { air: true });
    for (let n = 0; n < 9; n++) k.box(0.12 + (n % 3) * 0.06, 0.008, 0.16, x + Math.sin(n * 2.4) * 1.8, y + 0.015, z - 8 + n * 1.9, ['#c9c2b0', '#8c3a34', '#3e5c76'][n % 3], { ry: n, air: true });
    this.root.add(k.build());
    const bulb = new THREE.MeshBasicMaterial({ color: '#ffb866' });
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), bulb);
    b.position.set(x - s * (other - 0.16), y + 3.0, z - 0.2);
    this.root.add(b);
    this.lamps.push({ m: bulb, seed: i * 1.7 });
    // Standing water, and somebody's opinion on the wall
    const wet = new THREE.Mesh(new THREE.CircleGeometry(1, 18), new THREE.MeshStandardMaterial({ color: '#0b0d11', roughness: 0.05, metalness: 0.4, transparent: true, opacity: 0.75 }));
    wet.rotation.x = -Math.PI / 2;
    wet.scale.set(1.2, 2.1, 1);
    wet.position.set(x + 0.3, y + 0.012, z - 1.4);
    wet.receiveShadow = true;
    this.root.add(wet, this.tag(TAGS[i], x - s * (other - 0.1), y + 1.65, z + 3.4, s, i));
    if (i % 2 === 0) this.barrel(x + s * (wall - 1.1), y, z - 3.4);
  }

  private tag(text: string, x: number, y: number, z: number, s: number, i: number): THREE.Mesh {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 200;
    const g = c.getContext('2d')!;
    g.translate(256, 100);
    g.rotate(-0.06 + (i % 3) * 0.04);
    g.font = 'italic 900 62px Impact, sans-serif';
    g.textAlign = 'center';
    g.lineJoin = 'round';
    const w = text.split(' '), half = Math.ceil(w.length / 2), rows = [w.slice(0, half).join(' '), w.slice(half).join(' ')];
    rows.forEach((q, n) => {
      const yy = n * 68 - 8;
      g.lineWidth = 12;
      g.strokeStyle = 'rgba(12,12,16,.85)';
      g.strokeText(q, 0, yy, 480);
      g.fillStyle = ['#e2483a', '#3fb6c9', '#e8c23a', '#d86fb0'][i % 4];
      g.fillText(q, 0, yy, 480);
      g.fillRect(-120 + n * 90, yy + 6, 5, 30 + i * 6); // a drip
    });
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.33), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.9, depthWrite: false }));
    m.position.set(x, y, z);
    m.rotation.y = (s * Math.PI) / 2;
    return m;
  }

  private barrel(x: number, y: number, z: number): void {
    const k = new Kit(this.host.solids);
    k.finish = 'dull';
    k.cyl(0.3, 0.29, 0.86, x, y + 0.43, z, '#5b3a28', { seg: 14 });
    for (const h of [0.28, 0.58]) k.ring(0.3, 0.018, x, y + h, z, '#3a2519', Math.PI / 2);
    this.root.add(k.build());
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 128;
    const g = c.getContext('2d')!;
    for (const [w, h, col] of [[30, 118, 'rgba(255,70,10,.5)'], [21, 92, 'rgba(255,140,30,.7)'], [12, 60, 'rgba(255,230,150,.95)']] as const) {
      g.shadowBlur = 10;
      g.shadowColor = g.fillStyle = col;
      g.beginPath();
      g.moveTo(32, 122 - h);
      g.bezierCurveTo(32 + w * 0.5, 122 - h * 0.55, 32 + w, 122 - h * 0.35, 32, 122);
      g.bezierCurveTo(32 - w, 122 - h * 0.35, 32 - w * 0.5, 122 - h * 0.6, 32, 122 - h);
      g.fill();
    }
    const quads = [0, 1.05, 2.1].map((r) => new THREE.PlaneGeometry(0.62, 1.05).rotateY(r));
    const m = new THREE.Mesh(mergeGeometries(quads)!, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: new THREE.Color(1.5, 1.15, 0.9), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.position.set(x, y + 1.24, z);
    this.root.add(m);
    this.fires.push({ m, x, z });
    this.host.addLamp(x, y + 1.6, z, '#ff8a3c', 26, 13);
  }

  private cupTable(x: number, z: number): void {
    const y = this.host.solids.floorAt(x, z, 0.6) ?? 0.03, k = new Kit(this.host.solids);
    k.finish = 'dull';
    k.box(1.1, 0.05, 0.55, x, y + 0.82, z, '#3f6b4a');
    k.box(0.5, 0.8, 0.4, x, y + 0.4, z, '#8a6a45');
    for (const o of [-0.3, 0, 0.3]) k.cyl(0.05, 0.075, 0.13, x + o, y + 0.91, z, '#c23a34', { seg: 12, air: true });
    this.root.add(k.build());
  }

  person(x: number, z: number, r = 2.6): ShadyPerson | null {
    let best: ShadyPerson | null = null;
    for (const f of this.folk) if (f.on) { const d = Math.hypot(f.spec.x - x, f.spec.z - z); if (d < r) { r = d; best = f.spec; } }
    return best;
  }

  /** `hot` means the police are after you: nobody here wants to be near that. */
  update(dt: number, cam: THREE.Vector3, px: number, pz: number, hour: number, night: number, hot: boolean): void {
    this.time += dt;
    for (const f of this.folk) {
      const p = f.spec, d = Math.hypot(p.x - cam.x, p.z - cam.z);
      f.on = !hot && around(p, hour) && !this.away(p.id);
      if (d > 85) { if (f.h) f.h.group.visible = false; continue; }
      if (!f.on) {
        if (f.h && d > 30) f.h.group.visible = false; // do not blink out while somebody is looking
        if (!f.h?.group.visible) continue;
      } else if (!f.h) {
        f.h = buildHuman(p.idx, false, { jacket: p.jacket, pants: p.pants, hat: p.hat });
        f.y = this.host.solids.floorAt(p.x, p.z, 0.8) ?? 0;
        f.h.group.position.set(p.x, f.y, p.z);
        this.root.add(f.h.group);
      } else f.h.group.visible = true;
      const h = f.h!, dx = px - p.x, dz = pz - p.z, near = Math.hypot(dx, dz);
      // They notice you before you notice them
      const glance = Math.sin(this.time * 0.35 + p.idx) > 0.55 ? Math.sin(this.time * 0.9 + p.idx) * 0.9 : 0;
      const want = near < 7 ? Math.atan2(dx, dz) : p.yaw + glance;
      f.yaw += Math.atan2(Math.sin(want - f.yaw), Math.cos(want - f.yaw)) * Math.min(1, dt * 2.6);
      h.group.rotation.y = f.yaw;
      const b = Math.sin(this.time * 1.2 + p.idx) * 0.03;
      if (p.id === 'l2' && near > 4) for (const a of [h.leftArm, h.rightArm]) { a.rotation.x = -0.95 + b; low(a, -0.35); } // warming their hands
      else if (p.role === 'cups') { h.leftArm.rotation.x = -0.6 + Math.sin(this.time * 3) * 0.13; h.rightArm.rotation.x = -0.6 - Math.sin(this.time * 3) * 0.13; low(h.leftArm, -0.7); low(h.rightArm, -0.7); }
      else for (const a of [h.leftArm, h.rightArm]) { a.rotation.x = 0.12 + b; low(a, -0.75); fist(a, 0.7); } // hands in pockets
      h.leftLeg.rotation.x = -0.06;
      h.rightLeg.rotation.x = 0.05;
    }
    for (const [i, f] of this.fires.entries()) {
      f.m.visible = night > 0.08 && Math.hypot(f.x - cam.x, f.z - cam.z) < 160;
      f.m.scale.set(0.85 + Math.sin(this.time * 11 + i) * 0.12, 0.85 + Math.sin(this.time * 17 + i * 2) * 0.22, 0.85 + Math.cos(this.time * 13) * 0.12);
      f.m.rotation.y = Math.sin(this.time * 1.7 + i) * 0.5;
    }
    for (const l of this.lamps) { // each one is on its last legs
      const t = this.time * 1.3 + l.seed * 9, cut = Math.sin(t) > 0.86 && Math.sin(t * 23) > -0.2;
      l.m.color.setRGB(1, 0.66, 0.32).multiplyScalar(night < 0.08 ? 0.25 : cut ? 0.12 : 2.2);
    }
  }

  crew(): THREE.Object3D[] { return [...this.folk.flatMap((f) => (f.h ? [f.h.group] : [])), ...this.fires.map((f) => f.m)]; }
}
