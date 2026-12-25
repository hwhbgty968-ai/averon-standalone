import * as THREE from 'three';
import type { CarRig } from './carFx';
import type { Human } from './humans';
import { playSfx } from '../systems/audio';

const ease = (k: number): number => { const q = Math.max(0, Math.min(1, k)); return q * q * (3 - 2 * q); };
const lower = (o: THREE.Object3D): THREE.Object3D | undefined => o.userData.lower as THREE.Object3D | undefined;

// ---------- A door that comes off the bodywork ----------
type Plane = [nx: number, ny: number, nz: number, d: number]; // inside where n·p + d >= 0
/** Cuts a car's shape along flat planes: what is inside all of them, and everything else. Works on plain triangle lists. */
export function carve(g: THREE.BufferGeometry, planes: Plane[], skip: (i: number) => boolean = () => false): { inside: THREE.BufferGeometry; rest: THREE.BufferGeometry } {
  const names = Object.keys(g.attributes), at = names.map((n) => g.getAttribute(n) as THREE.BufferAttribute), P = names.indexOf('position');
  type V = number[][];
  const read = (i: number): V => at.map((a) => { const o: number[] = []; for (let k = 0; k < a.itemSize; k++) o.push(a.array[i * a.itemSize + k]); return o; });
  const mix = (a: V, b: V, t: number): V => a.map((l, i) => l.map((v, k) => v + (b[i][k] - v) * t));
  const far = (v: V, p: Plane): number => v[P][0] * p[0] + v[P][1] * p[1] + v[P][2] * p[2] + p[3];
  const outs: [number[][], number[][]] = [at.map(() => []), at.map(() => [])];
  const put = (o: number[][], poly: V[]): void => { for (let i = 1; i + 1 < poly.length; i++) for (const v of [poly[0], poly[i], poly[i + 1]]) v.forEach((l, k) => o[k].push(...l)); };
  const n = at[P].count;
  for (let i = 0; i + 2 < n; i += 3) {
    let poly: V[] = [read(i), read(i + 1), read(i + 2)];
    if (skip(i) || planes.some((p) => poly.every((v) => far(v, p) < 0))) { put(outs[1], poly); continue; }
    for (const p of planes) {
      const keep: V[] = [], lose: V[] = [];
      for (let k = 0; k < poly.length; k++) {
        const a = poly[k], b = poly[(k + 1) % poly.length], da = far(a, p), db = far(b, p);
        (da >= 0 ? keep : lose).push(a);
        if (da >= 0 !== db >= 0) { const m = mix(a, b, da / (da - db)); keep.push(m); lose.push(m); }
      }
      if (lose.length > 2) put(outs[1], lose);
      poly = keep;
      if (poly.length < 3) break;
    }
    if (poly.length > 2) put(outs[0], poly);
  }
  const make = (o: number[][]): THREE.BufferGeometry => { const q = new THREE.BufferGeometry(); names.forEach((nm, k) => q.setAttribute(nm, new THREE.BufferAttribute(new Float32Array(o[k]), at[k].itemSize))); return q; };
  return { inside: make(outs[0]), rest: make(outs[1]) };
}

export type DoorKind = 'sedan' | 'suv' | 'sport' | 'rear';
/** Where the front door is on each car: hinge edge, back edge, the line of the window sill, and the top of the frame. */
const DOOR: Record<DoorKind, { f: number; b: number; belt: number; top: number }> = {
  sedan: { f: 0.94, b: -0.28, belt: 0.985, top: 1.4 }, rear: { f: -0.28, b: -1.06, belt: 0.985, top: 1.4 }, suv: { f: 0.98, b: -0.28, belt: 1.12, top: 1.7 }, sport: { f: 0.86, b: -0.62, belt: 0.85, top: 1.16 },
};
const WIDE = 1.12; // how far a car door opens, in radians

/** One car door, cut out of the car it belongs to and hung on its own hinge. */
export class CarDoor {
  readonly leaf = new THREE.Group();
  angle = 0; want = 0; speed = 3.4;
  private swaps: { mesh: THREE.Mesh; was: THREE.BufferGeometry; rest: THREE.BufferGeometry }[] = [];

  constructor(private rig: CarRig, kind: DoorKind, readonly side: 1 | -1 = 1) {
    const D = DOOR[kind], hx = side * 0.9, hinge: [number, number] = [hx, D.f];
    this.leaf.position.set(hinge[0], 0, hinge[1]);
    const ends: Plane[] = [[0, 0, -1, D.f], [0, 0, 1, -D.b]];
    const low: Plane[] = [...ends, [side, 0, 0, -0.7], [0, -1, 0, D.belt], [0, 1, 0, -0.17]];
    const high: Plane[] = [...ends, [side, 0.42, 0, -0.66 - 0.42 * D.belt], [0, 1, 0, -D.belt], [0, -1, 0, D.top]];
    for (const mesh of rig.shell.children) {
      if (!(mesh instanceof THREE.Mesh) || mesh.geometry.index || !mesh.geometry.getAttribute('position')) continue;
      const part = mesh.userData.panel as string | undefined;
      if (part === 'lamp' || mesh === rig.driver || mesh === rig.brakes || mesh.userData.plate) continue;
      const g = mesh.geometry as THREE.BufferGeometry, hub = g.getAttribute('aHub') as THREE.BufferAttribute | undefined, turns = (i: number): boolean => !!hub && hub.getW(i) > 0.5;
      const a = carve(g, low, turns), b = carve(a.rest, high, turns);
      a.rest.dispose();
      for (const q of [a.inside, b.inside]) {
        if (!q.getAttribute('position').count) { q.dispose(); continue; }
        q.translate(-hinge[0], 0, -hinge[1]);
        const m = new THREE.Mesh(q, mesh.material as THREE.Material);
        m.castShadow = mesh.castShadow; m.receiveShadow = mesh.receiveShadow; m.renderOrder = mesh.renderOrder;
        this.leaf.add(m);
      }
      this.swaps.push({ mesh, was: g, rest: b.rest });
      mesh.geometry = b.rest;
    }
    // The inside of the door: card, armrest and pocket
    const mat = new THREE.MeshStandardMaterial({ color: '#1b1c1f', roughness: 0.85, side: THREE.DoubleSide }), arm = new THREE.MeshStandardMaterial({ color: '#33302c', roughness: 0.7 });
    const len = D.f - D.b, card = new THREE.Mesh(new THREE.PlaneGeometry(len - 0.05, D.belt - 0.3), mat);
    card.rotation.y = -side * Math.PI / 2; card.position.set(-side * 0.055, (D.belt + 0.26) / 2, -len / 2);
    const rest = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, len * 0.5), arm); rest.position.set(-side * 0.09, D.belt - 0.27, -len * 0.52);
    this.leaf.add(card, rest);
    rig.shell.add(this.leaf);
  }
  /** Moves it. True once it is shut and back in the bodywork. */
  step(dt: number): boolean {
    const d = this.want - this.angle;
    this.angle += Math.sign(d) * Math.min(Math.abs(d), this.speed * dt);
    this.leaf.rotation.y = -this.side * this.angle;
    return this.want === 0 && this.angle < 0.001;
  }
  put(): void {
    for (const s of this.swaps) { if (s.mesh.geometry === s.rest) s.mesh.geometry = s.was; s.rest.dispose(); }
    this.swaps = [];
    this.leaf.removeFromParent();
    this.leaf.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
  }
  get open(): number { return this.angle / WIDE; }
}

// ---------- Getting in and out ----------
interface Ride { group: THREE.Group; pos: THREE.Vector3; yaw: number }
export interface BoardOpts {
  /** Somebody is after you. */
  rush: boolean;
  /** Not yours, and locked: the window goes first. */
  smash?: boolean;
  /** There is somebody in it. Called as they are pulled out, with where they land. */
  pull?: (x: number, z: number) => void;
  done: () => void;
}
type Stage = 'walk' | 'slide' | 'smash' | 'open' | 'in' | 'shut' | 'push' | 'out' | 'stand';
const SECS: Record<Stage, [calm: number, rush: number]> = { walk: [0, 0], slide: [0.62, 0.5], smash: [0.62, 0.42], open: [0.46, 0.26], in: [0.78, 0.44], shut: [0.34, 0.18], push: [0.34, 0.18], out: [0.72, 0.4], stand: [0, 0] };
const SEAT: Record<DoorKind, { y: number; z: number }> = { sedan: { y: 0.61, z: 0.02 }, rear: { y: 0.61, z: -0.8 }, suv: { y: 0.68, z: 0.02 }, sport: { y: 0.46, z: -0.22 } };
const HIP = 0.93, SCALE = 1.14;

/** Sitting down, by how far down you are. */
function sit(h: Human, k: number, hands = 0): void {
  const q = ease(k);
  for (const [l, s] of [[h.leftLeg, 1], [h.rightLeg, -1]] as const) { l.rotation.x += (-1.42 - l.rotation.x) * q; l.rotation.z = s * 0.06 * q; const n = lower(l); if (n) n.rotation.x += (1.22 - n.rotation.x) * q; }
  for (const [a, s] of [[h.leftArm, 1], [h.rightArm, -1]] as const) { a.rotation.x += (-0.95 - a.rotation.x) * hands; a.rotation.z += (-s * 0.12 - a.rotation.z) * hands; const n = lower(a); if (n) n.rotation.x += (-0.55 - n.rotation.x) * hands; }
  const duck = Math.sin(Math.PI * Math.min(1, k * 1.15)); // mind your head
  if (h.body) h.body.rotation.x = duck * 0.5 - q * 0.12;
  if (h.head) h.head.rotation.x = duck * 0.25;
}
const reach = (a: THREE.Object3D, k: number, x = -1.15, z = 0, bend = -0.35): void => { a.rotation.x += (x - a.rotation.x) * k; a.rotation.z += (z - a.rotation.z) * k; const n = lower(a); if (n) n.rotation.x += (bend - n.rotation.x) * k; };

/** Walks somebody round to the driver's door, through it and into the seat, and back out again, while the street gets on with things. */
export class Boarding {
  stage: Stage | null = null;
  private t = 0;
  private car: Ride | null = null;
  private kind: DoorKind = 'sedan';
  private boxy = false;
  private o: BoardOpts | null = null;
  private way: [number, number][] = [];
  private doors: { d: CarDoor; car: Ride; hold: boolean }[] = [];
  private mine: CarDoor | null = null;
  private pulled = false;
  private late = 0;

  constructor(private who: () => Human, private pos: THREE.Vector3, private gait: (h: Human, swing: number) => void) {}
  private get me(): Human { return this.who(); }
  get on(): boolean { return this.stage !== null; }
  get rushed(): boolean { return !!this.o?.rush; }
  /** Still only walking up to it. */
  get early(): boolean { return this.stage === 'walk' || this.stage === 'slide'; }

  private local(x: number, z: number): [number, number] { const c = this.car!, dx = x - c.pos.x, dz = z - c.pos.z, s = Math.sin(c.yaw), k = Math.cos(c.yaw); return [(dx * k - dz * s) / SCALE, (dx * s + dz * k) / SCALE]; }
  private world(lx: number, lz: number): [number, number] { const c = this.car!, s = Math.sin(c.yaw), k = Math.cos(c.yaw); return [c.pos.x + (lx * k + lz * s) * SCALE, c.pos.z + (-lx * s + lz * k) * SCALE]; }
  private secs(s: Stage): number { return SECS[s][this.o!.rush ? 1 : 0]; }
  private go(s: Stage): void { this.stage = s; this.t = 0; }

  private take(car: Ride, look: string, o: BoardOpts): void {
    this.car = car; this.o = o; this.pulled = false; this.late = 0;
    this.boxy = look === 'van' || look === 'bus';
    this.kind = look === 'sport' || look === 'suv' ? look : 'sedan';
    this.mine = null;
  }
  private hang(): CarDoor | null {
    if (this.boxy) return null;
    const rig = this.car!.group.userData.car as CarRig, had = this.doors.find((q) => q.car === this.car);
    if (had) { had.hold = true; return had.d; }
    const d = new CarDoor(rig, this.kind);
    this.doors.push({ d, car: this.car!, hold: true });
    return d;
  }

  enter(car: Ride, look: string, o: BoardOpts): void {
    this.take(car, look, o);
    const L = this.boxy ? (look === 'bus' ? 5.2 : 2.7) : 0, [x, z] = this.local(this.pos.x, this.pos.z), end: [number, number] = [1.52, this.boxy ? L * 0.62 : -0.5];
    this.way = [end];
    if (x < 0.95) { // wrong side: round the nose or the tail, or over the bonnet if there is no time
      const nose = this.boxy ? L + 0.8 : 2.95, front = z > -0.6;
      if (o.rush && !this.boxy && front) this.way = [[-1.35, 1.55], [1.45, 1.55], end];
      else { const e = front ? nose : -nose; this.way = [[Math.min(-1.3, x), e * 0.86], [-0.7, e], [0.7, e], [1.5, e * 0.8], end]; }
      if (Math.abs(x) < 0.95) this.way.shift();
    }
    this.go('walk');
  }
  leave(car: Ride, look: string, o: BoardOpts): void { this.take(car, look, o); this.mine = this.hang(); if (this.mine) { this.mine.want = WIDE; this.mine.speed = o.rush ? 7 : 4; } playSfx('car_open'); this.go('push'); }
  /** Changed your mind, or had it changed for you. */
  drop(): void { for (const q of this.doors) { q.hold = false; q.d.want = 0; } this.stage = null; this.o = null; this.car = null; this.mine = null; if (this.me.body) this.me.body.rotation.set(0, 0, 0); }

  /** Doors nobody is holding swing shut on their own. */
  swing(dt: number): void {
    for (const q of [...this.doors]) if (q.d.step(dt) && !q.hold) { q.d.put(); this.doors.splice(this.doors.indexOf(q), 1); playSfx('car_shut'); }
  }

  /** One frame of it. Returns which way you face, or null when it has just finished. */
  step(dt: number, clock: number): number | null {
    const o = this.o!, c = this.car!, me = this.me, face = c.yaw - Math.PI / 2; // looking at the driver's side
    this.t += dt;
    const total = this.secs(this.stage!), k = total ? this.t / total : 0, y0 = c.pos.y;
    this.gait(me, 0);
    if (me.body) me.body.rotation.set(0, 0, 0);
    if (me.head) me.head.rotation.x = 0;
    const place = (lx: number, lz: number, y = 0): void => { const [x, z] = this.world(lx, lz); this.pos.set(x, y0 + y, z); };
    switch (this.stage) {
      case 'walk': {
        this.late += dt;
        const [tx, tz] = this.world(...this.way[0]), dx = tx - this.pos.x, dz = tz - this.pos.z, d = Math.hypot(dx, dz), v = o.rush ? 8.2 : 4.4;
        if (d < v * dt + 0.06 || this.late > 4) {
          const from = this.way.shift()!;
          if (this.late > 4) this.way = [];
          if (from[0] === -1.35 && this.way.length === 2) { this.go('slide'); playSfx('slide'); break; }
          if (!this.way.length) {
            place(1.52, this.boxy ? 1.7 : -0.5);
            this.go(o.smash ? 'smash' : 'open'); if (o.smash) break; this.begin();
          }
          break;
        }
        this.pos.x += (dx / d) * v * dt; this.pos.z += (dz / d) * v * dt;
        this.gait(me, Math.sin(clock * (o.rush ? 12.5 : 9)) * (o.rush ? 0.72 : 0.5));
        if (o.rush && me.body) me.body.rotation.x = 0.16;
        return Math.atan2(dx, dz);
      }
      case 'slide': { // across the bonnet on one hip
        const q = ease(k); place(-1.35 + q * 2.8, 1.55, Math.sin(Math.PI * Math.min(1, k)) * 0.34);
        const up = Math.sin(Math.PI * Math.min(1, k));
        for (const [l, s] of [[me.leftLeg, 1], [me.rightLeg, 0.8]] as const) { l.rotation.x = -1.35 * up * s; const n = lower(l); if (n) n.rotation.x = 0.25 * up; }
        if (me.body) { me.body.rotation.x = -0.5 * up; me.body.rotation.z = 0.25 * up; }
        reach(me.leftArm, up, 0.7, 0.5, -0.2); reach(me.rightArm, up, -0.6, -0.7, -0.5);
        if (k >= 1) { this.way = [this.way[this.way.length - 1]]; this.go('walk'); }
        return c.yaw + Math.PI / 2;
      }
      case 'smash': { // an elbow through the glass
        const back = k < 0.45 ? k / 0.45 : 1 - Math.min(1, (k - 0.45) / 0.16) * 1.6;
        reach(me.rightArm, 1, -1.1 + back * 0.7, -0.35, -2.1); reach(me.leftArm, 0.7, -0.6, 0.1, -1.1);
        if (me.body) { me.body.rotation.y = -0.55 * back + 0.35; me.body.rotation.x = 0.1; }
        if (!this.pulled && k > 0.56) { this.pulled = true; playSfx('glass'); }
        if (k >= 1) { this.go('open'); this.pulled = false; this.begin(); }
        return face;
      }
      case 'open': {
        reach(me.leftArm, Math.min(1, k * 3), -0.75, 0.05, -0.55 - k * 0.6);
        if (me.body) { me.body.rotation.x = 0.12; me.body.rotation.y = k * 0.35; }
        if (o.pull && !this.pulled && k > 0.8) { this.pulled = true; const [x, z] = this.world(2.0, -1.35); o.pull(x, z); }
        if (k >= (o.pull ? 1.9 : 1)) this.go('in');
        else if (o.pull && k > 1) { reach(me.rightArm, 1, -1.35, 0, -0.2); if (me.body) me.body.rotation.y = 0.6 * Math.sin((k - 1) * 3.4); }
        return face;
      }
      case 'in': {
        const s = SEAT[this.kind], q = ease(k), a = Math.min(1, k / 0.4), b = ease((k - 0.32) / 0.68), y = this.boxy ? 0.5 * b : (s.y - HIP / SCALE) * SCALE * b;
        if (this.boxy) place(1.52 - q * 1.0, 1.7, y);
        else place(1.52 + (1.12 - 1.52) * ease(a) + (0.38 - 1.12) * b, -0.5 + (0.02 + 0.5) * ease(a) + (s.z - 0.02) * b, y);
        sit(me, b, ease((k - 0.5) * 2)); reach(me.rightArm, 1 - b, -0.4, -0.3, -0.7);
        if (k >= 1) { this.go('shut'); if (this.mine) { this.mine.want = 0; this.mine.speed = o.rush ? 8 : 4.6; } }
        return face + (Math.PI / 2) * ease((k - 0.12) / 0.7);
      }
      case 'shut': {
        const s = SEAT[this.kind];
        if (this.boxy) place(0.5, 1.7, 0.5); else place(0.38, s.z, (s.y - HIP / SCALE) * SCALE);
        sit(me, 1, 1); reach(me.leftArm, Math.sin(Math.PI * Math.min(1, k)), -1.1, 0.75, -0.2);
        if (k >= 1) { this.free(); this.stage = null; if (this.me.body) this.me.body.rotation.set(0, 0, 0); o.done(); return null; }
        return c.yaw;
      }
      case 'push': {
        const s = SEAT[this.kind];
        if (this.boxy) place(0.5, 1.7, 0.5); else place(0.38, s.z, (s.y - HIP / SCALE) * SCALE);
        sit(me, 1, 0.6); reach(me.leftArm, ease(k), -1.0, 0.9, -0.15);
        if (k >= 1) this.go('out');
        return c.yaw;
      }
      case 'out': {
        const s = SEAT[this.kind], b = 1 - ease(k / 0.7), a = ease((k - 0.55) / 0.45);
        if (this.boxy) place(1.62 - b * 1.1, 1.7, 0.5 * b);
        else place(1.12 + (0.38 - 1.12) * b + 0.5 * a, 0.02 + (s.z - 0.02) * b - 0.55 * a, (s.y - HIP / SCALE) * SCALE * b);
        sit(me, b, b * 0.5);
        const yaw = c.yaw + (Math.PI / 2) * ease(k * 1.5);
        if (k >= 1) { if (this.mine) { this.mine.want = 0; this.mine.speed = o.rush ? 6.5 : 3; } this.free(); this.stage = null; if (this.me.body) this.me.body.rotation.set(0, 0, 0); o.done(); return null; }
        return yaw;
      }
    }
    return face;
  }
  private begin(): void { playSfx('car_open'); this.mine = this.hang(); if (this.mine) { this.mine.want = WIDE; this.mine.speed = this.o!.rush ? 6.5 : 3.4; } }
  private free(): void { for (const q of this.doors) q.hold = false; }
}

// ---------- Doors into buildings ----------
const DARK = new THREE.MeshBasicMaterial({ color: '#0b0a09' });
/** A door that opens in front of you, put over the one painted on the wall while you use it. */
export class Leaf {
  readonly root = new THREE.Group();
  private hinge = new THREE.Group();
  private pane: THREE.Mesh;
  private leafMat = new THREE.MeshStandardMaterial({ color: '#3a2a20', roughness: 0.5, metalness: 0.12 });
  private glow = new THREE.MeshBasicMaterial({ color: '#ffd9a0' });
  private hole: THREE.Mesh;
  angle = 0; want = 0; speed = 3;
  constructor(scene: THREE.Scene) {
    const w = 1.5, h = 2.75, box = (sx: number, sy: number, sz: number, x: number, y: number, z: number, m: THREE.Material, to: THREE.Object3D): THREE.Mesh => { const q = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); q.position.set(x, y, z); q.castShadow = q.receiveShadow = true; to.add(q); return q; };
    this.hole = new THREE.Mesh(new THREE.PlaneGeometry(w, h), DARK); this.hole.position.set(0, h / 2, 0.01); this.root.add(this.hole);
    const lit = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({ transparent: true, uniforms: { c: { value: this.glow.color } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; uniform vec3 c; void main(){ float a = smoothstep(.0, .75, 1. - u.y) * .5 + smoothstep(.55, 1., u.y) * .16; gl_FragColor = vec4(c * .75, a * smoothstep(0., .2, u.x) * smoothstep(0., .2, 1. - u.x)); }' }));
    lit.position.set(0, h / 2, 0.016); this.root.add(lit);
    for (const x of [-1, 1]) box(0.09, h + 0.06, 0.16, x * (w / 2 + 0.03), h / 2, 0.06, this.leafMat, this.root);
    box(w + 0.15, 0.1, 0.16, 0, h + 0.04, 0.06, this.leafMat, this.root);
    this.hinge.position.set(-w / 2 + 0.01, 0, 0.07); this.root.add(this.hinge);
    const cx = w / 2 - 0.01;
    for (const x of [0.12, w - 0.14]) box(0.22, h - 0.05, 0.06, x, h / 2, 0, this.leafMat, this.hinge);
    for (const [y, s] of [[0.24, 0.45], [1.05, 0.16], [h - 0.16, 0.26]] as const) box(w - 0.06, s, 0.055, cx, y, 0, this.leafMat, this.hinge);
    this.pane = box(w - 0.3, h - 0.5, 0.02, cx, h / 2 + 0.05, 0, new THREE.MeshPhysicalMaterial({ color: '#cfe0e6', transparent: true, opacity: 0.32, roughness: 0.08, metalness: 0.1 }), this.hinge);
    this.pane.castShadow = false;
    const brass = new THREE.MeshStandardMaterial({ color: '#c9a45a', roughness: 0.25, metalness: 0.9 });
    for (const z of [0.07, -0.07]) box(0.03, 0.5, 0.03, w - 0.16, 1.12, z, brass, this.hinge);
    this.root.visible = false;
    scene.add(this.root);
  }
  /** `yaw` is the way it faces: towards whoever is outside it. */
  at(x: number, y: number, z: number, yaw: number, colour: string, glow: string, openNow = false, big = false): void {
    this.root.scale.set(big ? 1.24 : 1, big ? 1.26 : 1, 1);
    this.root.position.set(x, y, z); this.root.rotation.y = yaw; this.root.visible = true;
    this.leafMat.color.set(colour); this.glow.color.set(glow);
    this.angle = openNow ? 1.45 : 0; this.want = this.angle; this.hinge.rotation.y = -this.angle;
  }
  step(dt: number): void {
    if (!this.root.visible) return;
    const d = this.want - this.angle;
    this.angle += Math.sign(d) * Math.min(Math.abs(d), this.speed * dt * (0.35 + Math.min(1, Math.abs(d) * 2)));
    this.hinge.rotation.y = -this.angle;
    if (this.want === 0 && this.angle < 0.004) { this.root.visible = false; playSfx('door_shut'); }
  }
  hide(): void { this.root.visible = false; }
}
