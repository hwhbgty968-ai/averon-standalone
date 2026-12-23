import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ALLEYS, SHADY, around, type ShadyPerson } from '../systems/shady';
import { PATTER, PITCH, SCATTER } from '../systems/street';
import { Kit } from './boats';
import { buildHuman, fist, type Human } from './humans';
import type { Solids } from './solids';

export interface ShadyHost {
  scene: THREE.Scene;
  solids: Solids;
  addLamp: (x: number, y: number, z: number, color: string, power: number, range: number) => void;
  gait: (h: Human, swing: number) => void;
  say: (who: string, text: string) => void;
  /** Is there a police officer or police car within r metres? */
  police: (x: number, z: number, r: number) => boolean;
}
/** post: standing about. walk: stretching their legs. deal: with a customer. run: police. hide: gone for a while. */
type Doing = 'post' | 'walk' | 'deal' | 'run' | 'hide';
interface Figure { spec: ShadyPerson; h: Human | null; yaw: number; y: number; on: boolean; x: number; z: number; tx: number; tz: number; doing: Doing; t: number; stuck: number; next: number; pitched: number; habit: number }
interface Buyer { h: Human; f: Figure; x: number; z: number; yaw: number; y: number; state: 'come' | 'deal' | 'go'; t: number; from: [number, number]; pair: [string, string]; said: number; stuck: number }

const TAGS = ['NO GODS NO RENT', 'THE LION EATS LAST', 'SEAT 14', 'WHO TURNED OFF THE LIGHT', 'KESTREL FLIES', 'EAT THE ASX'];
const low = (m: THREE.Object3D, r: number): void => { const l = m.userData.lower as THREE.Object3D | undefined; if (l) l.rotation.x = r; };

/** Two hands meeting: what changes hands does so between one and three seconds in. */
function give(h: Human, t: number): void {
  const k = Math.max(0, Math.min(1, Math.min(t - 1, 3.6 - t) * 2.4));
  h.rightArm.rotation.x = 0.1 - k * 0.75;
  low(h.rightArm, -0.6 - k * 0.15);
  fist(h.rightArm, 0.8 - k * 0.4);
}

/** Back alleys and the people who prefer them. */
export class Shady {
  readonly root = new THREE.Group();
  private folk: Figure[] = SHADY.map((spec) => ({ spec, h: null, yaw: spec.yaw, y: 0, on: false, x: spec.x, z: spec.z, tx: spec.x, tz: spec.z, doing: 'post' as Doing, t: 0, stuck: 0, next: 5 + (spec.idx % 7), pitched: 0, habit: 0 }));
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
    for (const f of this.folk) if (f.on) { const d = Math.hypot(f.x - x, f.z - z); if (d < r && f.doing !== 'run' && f.doing !== 'hide') { r = d; best = f.spec; } }
    return best;
  }

  private buyers: Buyer[] = [];
  private spare: Human[] = [];
  /** Set when a dealer has to run from the police while you are close enough to have warned them. */
  spooked: string | null = null;

  /** Doing business this second. */
  busy(id: string): boolean { return this.buyers.some((b) => b.f.spec.id === id && b.state === 'deal'); }
  /** Is somebody watching this corner whom the dealer has not noticed? */
  watched(id: string): boolean { const f = this.folk.find((q) => q.spec.id === id); return !!f && f.on && f.doing !== 'run' && this.host.police(f.x, f.z, 55); }
  /** They leave, fast, and stay away for a bit. */
  scatter(id: string): void { const f = this.folk.find((q) => q.spec.id === id); if (f) this.bolt(f); }
  /** Somebody in the way of a fist: takes them off the corner and hands them over. */
  taken(x: number, z: number, r: number): { spec: ShadyPerson; x: number; z: number; yaw: number } | null {
    const p = this.person(x, z, r), f = p && this.folk.find((q) => q.spec === p);
    if (!f?.h) return null;
    f.h.group.visible = false; f.doing = 'hide'; f.t = 150;
    for (const b of this.buyers) if (b.f === f) this.leave(b);
    return { spec: p!, x: f.x, z: f.z, yaw: f.yaw };
  }

  private bolt(f: Figure): void {
    if (f.doing === 'run' || f.doing === 'hide') return;
    f.doing = 'run'; f.t = 0; f.stuck = 0;
    const a = ALLEYS.find((q) => Math.hypot(q.x - f.spec.x, q.z - f.spec.z) < 14), away = this.host.police(f.x, f.z + 24, 30) ? -1 : 1;
    f.tx = a ? a.x : f.spec.x - 24; f.tz = a ? a.z + away * 26 : f.spec.z + away * 18;
    for (const b of this.buyers) if (b.f === f) this.leave(b);
  }
  private leave(b: Buyer): void { b.state = 'go'; b.t = 0; b.stuck = 0; }

  /** One step towards somewhere, sliding along whatever is in the way. True once there. */
  private step(q: { x: number; z: number; yaw: number; stuck: number }, tx: number, tz: number, v: number, dt: number): boolean {
    const dx = tx - q.x, dz = tz - q.z, d = Math.hypot(dx, dz);
    if (d < 0.25) return true;
    const clear = (x: number, z: number): boolean => !this.host.solids.blocked(x, z, 0.28, 0.35, 1.6, 1);
    const want = Math.atan2(dx, dz), s = Math.min(d, v * dt);
    for (const off of [0, 0.7, -0.7, 1.35, -1.35]) {
      const x = q.x + Math.sin(want + off) * s, z = q.z + Math.cos(want + off) * s;
      if (!clear(x, z) && clear(q.x, q.z)) continue;
      q.x = x; q.z = z;
      q.stuck = off ? q.stuck + dt : Math.max(0, q.stuck - dt);
      const y = want + off * 0.6;
      q.yaw += Math.atan2(Math.sin(y - q.yaw), Math.cos(y - q.yaw)) * Math.min(1, dt * 7);
      return false;
    }
    q.stuck += dt;
    return false;
  }

  private customer(f: Figure): void {
    const a = ALLEYS.find((q) => Math.hypot(q.x - f.spec.x, q.z - f.spec.z) < 14), s = Math.random() < 0.5 ? -1 : 1;
    const from: [number, number] = a ? [a.x + (Math.random() - 0.5) * 2, a.z + s * 17] : [f.x + 16 * s, f.z + 6];
    if (this.host.solids.blocked(from[0], from[1], 0.35, 0.35, 1.6, 1)) { f.next = 4; return; }
    const h = this.spare.pop() ?? buildHuman(3 + Math.floor(Math.random() * 50), false);
    if (!h.group.parent) this.root.add(h.group);
    h.group.visible = true;
    this.buyers.push({ h, f, x: from[0], z: from[1], yaw: 0, y: this.host.solids.floorAt(from[0], from[1], 0.8) ?? 0, state: 'come', t: 0, from, pair: PATTER[Math.floor(Math.random() * PATTER.length)], said: 0, stuck: 0 });
  }

  private stepBuyer(b: Buyer, dt: number, near: number): void {
    const f = b.f, h = b.h;
    b.t += dt;
    if (b.state === 'deal') {
      const want = Math.atan2(f.x - b.x, f.z - b.z);
      b.yaw += Math.atan2(Math.sin(want - b.yaw), Math.cos(want - b.yaw)) * Math.min(1, dt * 6);
      if (near < 11 && b.said === 0 && b.t > 0.4) { b.said = 1; this.host.say('Customer', b.pair[0]); }
      if (near < 11 && b.said === 1 && b.t > 2.8) { b.said = 2; this.host.say(f.spec.name, b.pair[1]); }
      this.host.gait(h, 0);
      give(h, b.t); // both hands meet in the middle, below the belt, quickly
      if (b.t > 5.4) { this.leave(b); f.doing = 'post'; f.t = 0; }
    } else {
      const to: [number, number] = b.state === 'come' ? [f.x + Math.sin(f.yaw) * 0.95, f.z + Math.cos(f.yaw) * 0.95] : b.from;
      const there = this.step(b, to[0], to[1], b.state === 'go' ? 2 : 1.5, dt);
      this.host.gait(h, Math.sin(this.time * 7 + b.from[0]) * 0.36);
      if (b.state === 'come' && (there || Math.hypot(f.x - b.x, f.z - b.z) < 1.15)) { b.state = 'deal'; b.t = 0; f.doing = 'deal'; f.t = 0; }
      else if ((b.state === 'go' && there) || b.stuck > 4 || b.t > 45) {
        if (b.state === 'come') { this.leave(b); return; }
        h.group.visible = false; this.spare.push(h); this.buyers.splice(this.buyers.indexOf(b), 1);
        if (f.doing === 'deal') f.doing = 'post';
        return;
      }
    }
    h.group.position.set(b.x, b.y, b.z);
    h.group.rotation.y = b.yaw;
  }

  /** `hot` means the police are after you: nobody here wants to be near that. */
  update(dt: number, cam: THREE.Vector3, px: number, pz: number, hour: number, night: number, hot: boolean): void {
    this.time += dt;
    for (const f of this.folk) {
      const p = f.spec, d = Math.hypot(f.x - cam.x, f.z - cam.z), near = Math.hypot(px - f.x, pz - f.z), sells = p.role === 'dealer';
      f.on = around(p, hour) && !this.away(p.id);
      if (f.doing === 'hide') { f.t -= dt; if (f.t <= 0 && !hot) { f.doing = 'post'; f.t = 0; f.x = p.x; f.z = p.z; f.yaw = p.yaw; } f.on = false; if (f.h) f.h.group.visible = false; continue; }
      if (d > 85) { if (f.h) f.h.group.visible = false; continue; }
      if (!f.on) {
        if (f.h && d > 30) f.h.group.visible = false; // do not blink out while somebody is looking
        if (!f.h?.group.visible) continue;
      } else if (!f.h) {
        f.h = buildHuman(p.idx, false, { jacket: p.jacket, pants: p.pants, hat: p.hat });
        this.root.add(f.h.group);
      } else f.h.group.visible = true;
      const h = f.h!, dx = px - f.x, dz = pz - f.z;
      f.t += dt;
      f.pitched = Math.max(0, f.pitched - dt);
      // Police, or you with the police behind you
      if (f.doing !== 'run' && p.role !== 'cups' && ((hot && near < 40) || this.host.police(f.x, f.z, 17))) {
        if (near < 30) { this.host.say(p.name, SCATTER[p.idx % SCATTER.length]); if (!hot && sells) this.spooked = p.id; }
        this.bolt(f);
      }
      let swing = 0;
      if (f.doing === 'run') {
        const there = this.step(f, f.tx, f.tz, 4.6, dt);
        swing = Math.sin(this.time * 11 + p.idx) * 0.75;
        if (there || f.stuck > 1.5 || f.t > 9) { if (near > 9 || f.t > 12) { f.doing = 'hide'; f.t = 45 + (p.idx % 30); h.group.visible = false; } }
      } else if (f.doing === 'walk') {
        if (near < 3.4) f.doing = 'post';
        else {
          swing = Math.sin(this.time * 5.4 + p.idx) * 0.3;
          if (this.step(f, f.tx, f.tz, 1.05, dt) || f.stuck > 1.2) { f.doing = 'post'; f.t = 0; f.stuck = 0; }
        }
      }
      if (f.doing === 'post' && f.on) {
        f.next -= dt;
        if (sells && f.next <= 0 && near > 3.2 && d < 60 && !this.buyers.some((b) => b.f === f)) { f.next = 16 + Math.random() * 22; this.customer(f); }
        else if ((sells || p.role === 'lurker') && f.t > 9 + (p.idx % 6) && near > 5 && p.id !== 'l2' && !this.buyers.some((b) => b.f === f && b.state === 'come')) {
          const a = ALLEYS.find((q) => Math.hypot(q.x - p.x, q.z - p.z) < 14), far = Math.hypot(f.x - p.x, f.z - p.z) > 1;
          f.tx = far ? p.x : p.x + (a ? 0 : (Math.random() - 0.5) * 7); f.tz = far ? p.z : p.z + (Math.random() < 0.5 ? -1 : 1) * (2.5 + Math.random() * 3.5);
          f.doing = 'walk'; f.t = 0; f.stuck = 0;
        }
        const pitch = PITCH[p.id];
        if (pitch && near < 6 && near > 2 && !f.pitched) { f.pitched = 70; this.host.say(p.name, pitch[Math.floor(Math.random() * pitch.length)]); }
      }
      f.y = this.host.solids.floorAt(f.x, f.z, 0.8) ?? f.y;
      h.group.position.set(f.x, f.y, f.z);
      if (swing) { this.host.gait(h, swing); h.group.rotation.y = f.yaw; continue; }
      // They notice you before you notice them
      const buyer = this.buyers.find((b) => b.f === f && b.state === 'deal');
      const glance = Math.sin(this.time * 0.35 + p.idx) > 0.55 ? Math.sin(this.time * 0.9 + p.idx) * 0.9 : 0;
      const want = buyer ? Math.atan2(buyer.x - f.x, buyer.z - f.z) : near < 7 ? Math.atan2(dx, dz) : p.yaw + glance;
      f.yaw += Math.atan2(Math.sin(want - f.yaw), Math.cos(want - f.yaw)) * Math.min(1, dt * 2.6);
      h.group.rotation.y = f.yaw;
      this.host.gait(h, 0);
      const b = Math.sin(this.time * 1.2 + p.idx) * 0.03, phone = sells && !buyer && near > 4 && Math.sin(this.time * 0.21 + p.idx * 2) > 0.35;
      if (p.id === 'l2' && near > 4) for (const a of [h.leftArm, h.rightArm]) { a.rotation.x = -0.95 + b; low(a, -0.35); } // warming their hands
      else if (p.role === 'cups') { h.leftArm.rotation.x = -0.6 + Math.sin(this.time * 3) * 0.13; h.rightArm.rotation.x = -0.6 - Math.sin(this.time * 3) * 0.13; low(h.leftArm, -0.7); low(h.rightArm, -0.7); }
      else for (const a of [h.leftArm, h.rightArm]) { a.rotation.x = 0.12 + b; low(a, -0.75); fist(a, 0.7); } // hands in pockets
      if (phone) { h.rightArm.rotation.x = -0.55 + b; low(h.rightArm, -1.7); }
      if (buyer) give(h, buyer.t);
      h.leftLeg.rotation.x = -0.06;
      h.rightLeg.rotation.x = 0.05;
    }
    for (const b of [...this.buyers]) this.stepBuyer(b, dt, Math.hypot(px - b.x, pz - b.z));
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

  crew(): THREE.Object3D[] { return [...this.buyers.map((b) => b.h.group), ...this.folk.flatMap((f) => (f.h ? [f.h.group] : [])), ...this.fires.map((f) => f.m)]; }
}
