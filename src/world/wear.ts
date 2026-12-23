import * as THREE from 'three';
import type { CarRig } from './carFx';

/** One knock: which way it came from (from the middle of the car, across and along), and how deep. */
export type Knock = [side: number, ahead: number, depth: number];
export interface WearSave { knocks: Knock[]; dirt: number }
const MOST = 8;

const noise = (x: number, y: number, z: number): number => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return s - Math.floor(s); };
/** Smooth lumps about a hand across, so metal crumples rather than turning to sand. */
function lumps(x: number, y: number, z: number): number {
  const q = 5.2, a = x * q, b = y * q, c = z * q, i = Math.floor(a), j = Math.floor(b), k = Math.floor(c), f = (t: number): number => t * t * (3 - 2 * t), u = f(a - i), v = f(b - j), w = f(c - k);
  let n = 0;
  for (const [dx, dy, dz] of [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]]) n += noise(i + dx, j + dy, k + dz) * (dx ? u : 1 - u) * (dy ? v : 1 - v) * (dz ? w : 1 - w);
  return n;
}
/** How deep a knock goes at this speed, in metres. Below a jog it is a scratch. */
export const depthOf = (kmh: number): number => Math.max(0.035, Math.min(0.46, (kmh - 8) / 210));
/** Knocks in the same place get deeper, not more numerous. */
export function addKnock(list: Knock[], side: number, ahead: number, depth: number): Knock[] {
  const l = Math.hypot(side, ahead) || 1, x = side / l, z = ahead / l, same = list.find((k) => k[0] * x + k[1] * z > 0.9);
  if (same) { same[2] = Math.min(0.5, Math.max(same[2], depth) + Math.min(same[2], depth) * 0.35); return list; }
  list.push([Math.round(x * 100) / 100, Math.round(z * 100) / 100, depth]);
  if (list.length > MOST) { let least = 0; list.forEach((k, i) => { if (k[2] < list[least][2]) least = i; }); list.splice(least, 1); }
  return list;
}
/** Bent steering: a knock on one front corner drags the car that way. */
export const pullOf = (list: Knock[]): number => Math.max(-0.22, Math.min(0.22, list.reduce((a, [x, z, d]) => a + (z > 0.25 && d > 0.12 ? x * d * 0.75 : 0), 0)));
export const wornWord = (list: Knock[], dirt: number): string => { const d = list.reduce((a, k) => a + k[2], 0); return d > 1 ? 'a wreck that still drives' : d > 0.45 ? 'badly dented' : d > 0.12 ? 'dented' : d > 0 ? 'scratched' : dirt > 0.6 ? 'filthy' : dirt > 0.25 ? 'dusty' : 'clean'; };

const HURT = new THREE.LineBasicMaterial({ color: '#dfe9ee', transparent: true, opacity: 0.62, depthWrite: false });
interface Part { mesh: THREE.Mesh; was: THREE.BufferGeometry; lamp: boolean }

/** Everything that has happened to one car, on its bodywork. The first knock gives the car a body of its own to bend. */
export class Wear {
  knocks: Knock[] = [];
  dirt = 0;
  private parts: Part[] | null = null;
  private crack: THREE.LineSegments | null = null;
  constructor(private rig: CarRig) {}

  get pull(): number { return pullOf(this.knocks); }
  /** How much of the lamps at the front is left. */
  get lamps(): number { return 1 - Math.min(0.75, Math.max(0, ...this.knocks.map(([, z, d]) => (z > 0.5 ? d * 2.2 : 0)))); }
  load(s: WearSave): void { this.knocks = s.knocks.map((k) => [...k] as Knock); this.dirt = s.dirt; this.shape(); this.grime(); }
  save(): WearSave { return { knocks: this.knocks, dirt: Math.round(this.dirt * 100) / 100 }; }

  /** `side` and `ahead` point from the car at whatever it hit. */
  hit(side: number, ahead: number, kmh: number): void { addKnock(this.knocks, side, ahead, depthOf(kmh)); this.shape(); }
  /** Dust while driving, mud off the road, and rain washing some of it off again. */
  road(dt: number, speed: number, rough: boolean, rain: number): void {
    const was = this.dirt;
    this.dirt = Math.max(0, Math.min(1, this.dirt + dt * (Math.min(30, speed) * (rough ? 0.0011 : 0.00011) - (rough ? 0 : rain * 0.012))));
    if (Math.abs(this.dirt - was) > 0) this.grime();
  }
  wash(): void { this.dirt = 0; this.grime(); }
  mend(): void { this.knocks = []; this.dirt = 0; this.shape(); this.grime(); }
  private grime(): void { (this.rig.drive.uGrime ??= { value: 0 }).value = this.dirt; }

  private shape(): void {
    if (!this.knocks.length) {
      for (const p of this.parts ?? []) { if (p.mesh.geometry !== p.was) p.mesh.geometry.dispose(); p.mesh.geometry = p.was; }
      this.parts = null;
      this.glassy(0);
      return;
    }
    this.parts ??= this.rig.shell.children.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh && !!o.userData.panel).map((mesh) => ({ mesh, was: mesh.geometry, lamp: mesh.userData.panel === 'lamp' }));
    const body = this.parts.find((p) => p.mesh === this.rig.body)!.was, bp = body.getAttribute('position'), hub = body.getAttribute('aHub');
    // Where each knock landed: the furthest bit of bodywork in that direction, at bumper height
    const at = this.knocks.map(([x, z]) => {
      let far = -1e9;
      for (let i = 0; i < bp.count; i += 3) if (!hub || hub.getW(i) < 0.5) far = Math.max(far, bp.getX(i) * x + bp.getZ(i) * z);
      let cx = 0, cz = 0, n = 0;
      for (let i = 0; i < bp.count; i += 3) if ((!hub || hub.getW(i) < 0.5) && bp.getY(i) < 1.1 && bp.getX(i) * x + bp.getZ(i) * z > far - 0.16) { cx += bp.getX(i); cz += bp.getZ(i); n++; }
      return { x: cx / Math.max(1, n), z: cz / Math.max(1, n), far };
    });
    for (const p of this.parts) {
      if (p.mesh.geometry !== p.was) p.mesh.geometry.dispose();
      const g = p.was.clone(), P = g.getAttribute('position') as THREE.BufferAttribute, N = g.getAttribute('normal') as THREE.BufferAttribute, W = g.getAttribute('aHub'), hurt = new Float32Array(P.count);
      const v = new THREE.Vector3();
      for (let i = 0; i < P.count; i++) {
        if (W && W.getW(i) > 0.5) continue; // wheels stay round
        v.fromBufferAttribute(P, i);
        const ox = v.x, oy = v.y, oz = v.z;
        for (const [k, [x, z, d]] of this.knocks.entries()) {
          const c = at[k], in_ = c.far - (ox * x + oz * z), wide = Math.hypot(ox - c.x, oz - c.z) - Math.max(0, in_) * 0.4, r = 0.34 + d * 1.15;
          const w = Math.exp(-((Math.max(0, wide) / r) ** 2)) * Math.max(0, 1 - Math.max(0, in_) / (0.35 + d * 2.6)) * Math.exp(-(((oy - 0.62) / 0.62) ** 2));
          if (w < 0.01) continue;
          const l = lumps(ox, oy, oz), m = d * w * (0.55 + l * 0.85);
          v.x -= x * m; v.z -= z * m; v.y += (l - 0.42) * d * w * 0.55;
          hurt[i] = Math.min(1, Math.max(hurt[i], w * Math.min(1, 0.3 + d * 3.2) * (0.55 + l * 0.7)));
        }
        P.setXYZ(i, v.x, v.y, v.z);
      }
      // Bent panels catch the light on their own terms, and lamps that took it full on are gone
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), o = new THREE.Vector3();
      for (let i = 0; i + 2 < P.count && !g.index; i += 3) {
        const h = Math.max(hurt[i], hurt[i + 1], hurt[i + 2]);
        if (h < 0.04) continue;
        a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1); c.fromBufferAttribute(P, i + 2);
        if (p.lamp && h > 0.5) { for (const j of [1, 2]) P.setXYZ(i + j, a.x, a.y, a.z); continue; }
        n.crossVectors(b.sub(a), c.sub(a)).normalize();
        for (let j = 0; j < 3; j++) { o.fromBufferAttribute(N, i + j); if (j === 0 && n.dot(o) < 0) n.negate(); o.lerp(n, Math.min(0.85, h * 1.3)).normalize(); N.setXYZ(i + j, o.x, o.y, o.z); }
      }
      g.setAttribute('aHurt', new THREE.BufferAttribute(hurt, 1));
      p.mesh.geometry = g;
    }
    this.glassy(Math.max(0, ...this.knocks.map(([, z, d]) => (z > 0.3 ? d : 0))));
  }

  /** A windscreen that has had enough: stars that spread further the harder it was hit. */
  private glassy(k: number): void {
    if (this.crack) { this.crack.removeFromParent(); this.crack.geometry.dispose(); this.crack = null; }
    const glass = this.rig.shell.children.find((o): o is THREE.Mesh => o.userData.panel === 'glass');
    if (k < 0.24 || !glass) return;
    const P = glass.geometry.getAttribute('position'), N = glass.geometry.getAttribute('normal'), front: THREE.Vector3[] = [];
    for (let i = 0; i < P.count; i++) if (N.getZ(i) > 0.35) front.push(new THREE.Vector3().fromBufferAttribute(P, i));
    if (front.length < 6) return;
    const min = front.reduce((a, q) => Math.min(a, q.y), 9), max = front.reduce((a, q) => Math.max(a, q.y), 0), wide = front.reduce((a, q) => Math.max(a, Math.abs(q.x)), 0) * 0.9;
    const on = (x: number, y: number): THREE.Vector3 => { let z = 0, w = 0; for (const q of front) { const d = 1 / ((q.x - x) ** 2 + (q.y - y) ** 2 + 0.0006) ** 2; z += q.z * d; w += d; } return new THREE.Vector3(x, y, z / w + 0.014); };
    const pts: THREE.Vector3[] = [], stars = k > 0.3 ? 2 : 1;
    for (let s = 0; s < stars; s++) {
      const cx = (noise(k, s, 3) - 0.5) * wide * 1.1, cy = min + (max - min) * (0.35 + noise(k, s, 8) * 0.4), arms = 9, reach = 0.1 + k * 0.9;
      const tip: THREE.Vector3[] = [];
      for (let i = 0; i < arms; i++) {
        let x = cx, y = cy, a = (i / arms) * 6.283 + noise(i, s, k) * 0.5, last = on(x, y);
        for (let q = 0; q < 6; q++) {
          a += (noise(i, q, k + s) - 0.5) * 0.7; x += (Math.cos(a) * reach) / 6; y += (Math.sin(a) * reach) / 9;
          if (Math.abs(x) > wide || y < min + 0.02 || y > max - 0.02) break;
          const next = on(x, y); pts.push(last, next); last = next;
          if (q === 1) tip.push(next);
        }
      }
      for (let i = 0; i + 1 < tip.length; i++) if (noise(i, k, 5) > 0.25) pts.push(tip[i], tip[i + 1]);
    }
    this.crack = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), HURT);
    this.crack.renderOrder = 4;
    this.rig.shell.add(this.crack);
  }
}
