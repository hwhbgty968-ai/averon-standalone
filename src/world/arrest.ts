import * as THREE from 'three';
import { playSfx } from '../systems/audio';
import { Struggle, STALL_MAX, pickTakedown, slipRate, type Hold, type Odds, type Takedown } from '../systems/arrest';
import { CarDoor } from './boarding';
import type { CarRig } from './carFx';
import { bend, comeFrom, heavy, holding, laid, lay, palmAt, place, reachFor, upright, type Held, type Laid, type Stoop, type Touch } from './grip';
import { restPose, unwind, type Lying } from './fight';
import { fist, type Human } from './humans';

type V3 = THREE.Vector3;
type Pt = { x: number; z: number };
type Placed = Pt & { yaw: number };
export interface ArrestHost {
  scene: THREE.Scene;
  me: () => Human;
  pos: V3;
  turn: (yaw: number, now?: boolean) => void;
  gait: (h: Human, swing: number) => void;
  ground: (x: number, z: number) => number;
  /** Walls, cars, anything you could not stand in. */
  blocked: (x: number, z: number, r: number) => boolean;
  /** Somebody out for a walk. */
  person: (x: number, z: number) => boolean;
  /** Only the things that never move. */
  solid: (x: number, z: number, r: number) => boolean;
  /** How far along a line you can see, 0 to 1. */
  sight: (from: V3, to: V3) => number;
  watch: (at: V3 | null, look?: V3) => void;
  say: (who: string, text: string) => void;
  shake: (k: number) => void;
  hide: (on: boolean) => void;
  /** Somebody's torch. One of the city's own lights, borrowed. */
  torch: { pos: THREE.Vector3; intensity: number };
  /** How dark it is, 0 to 1. */
  dusk: () => number;
}
/** Who had hold of you, and how it had been going. */
export interface Grabbed { cops: Pt[]; car: Placed | null; calm: boolean; down: boolean; stars: number; slips: number }
export interface BustOpts extends Grabbed { strength: number; /** What you were driving a moment ago. */ ride: Placed | null }
export interface Fight { fought: boolean; kicks: number }
export interface Escape extends Fight { how: 'free'; cops: Placed[]; car: Placed | null; cuffs: 0 | 1 | 2 }
export type Ending = ({ how: 'taken' } & Fight) | Escape;
export interface ArrestHud { grip: number; stun: boolean; kick: boolean; cuffs: number; at: string; slip: number | null }

const HIP = 0.93, S = 1.14; // S: cars are drawn a little bigger than their numbers
const TAU = Math.PI * 2;
const clamp = (v: number, a = 0, b = 1): number => Math.max(a, Math.min(b, v));
const ease = (v: number): number => { const t = clamp(v); return t * t * (3 - 2 * t); };
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const lowOf = (m: THREE.Object3D): THREE.Object3D => m.userData.lower as THREE.Object3D;
const pick = <T>(l: T[]): T => l[Math.floor(Math.random() * l.length)];
/** From somebody's own right and front, to the world. */
const from = (o: Placed, r: number, f: number): Pt => ({ x: o.x + Math.cos(o.yaw) * r + Math.sin(o.yaw) * f, z: o.z - Math.sin(o.yaw) * r + Math.cos(o.yaw) * f });
const local = (o: Placed, p: Pt): { r: number; f: number } => { const dx = p.x - o.x, dz = p.z - o.z, c = Math.cos(o.yaw), s = Math.sin(o.yaw); return { r: dx * c - dz * s, f: dx * s + dz * c }; };

// ---------------------------------------------------------------- What they say
const LINES = {
  grab: ['Hands! Let me see your HANDS!', 'Do not move. Do not even think about moving.', 'Police! Stay RIGHT there!'],
  calm: ['That is it. Nice and slow. Hands where they are.', 'Thank you. You would be amazed how few people do that.'],
  car0: ['Out of the car. Out. OUT.', 'Step away from the vehicle! I said AWAY!'],
  floor: ['Get on the ground! On the GROUND!', 'Down! Face down! NOW!'],
  car: ['Up against the car. Hands on the bonnet.', 'On the car. Chest down. Mind the paint.'],
  curb: ['Over here. On your knees. Facing the road.', 'Kerb. Knees. In that order.'],
  pin: ['Give me your arm. Give me your ARM.', 'Stop moving! I have only got the one back!', 'Other hand. Behind you. BEHIND you.'],
  spread: ['Feet apart. Wider. You are not at the ballet.', 'Anything in your pockets that is going to stab me?'],
  cuff: ['That is one.', 'Left one first. There we go.', 'Hold still. They pinch if you wriggle.'],
  both: ['And that is two. You are under arrest.', 'Done. You are nicked.', 'Two for two. You are under arrest.'],
  rights: ['You do not have to say anything. Nobody ever takes us up on that.', 'Anything you say will be written down by somebody with bad handwriting.', 'You have the right to a lawyer. You have the right to a better lawyer, if you can afford one.'],
  radio: ['Control, one in custody. Yes. Yes, that one.', 'Control, we have them. Tell the canteen we will be late.'],
  sit: ['Sit. Legs out. Stay there.', 'Sit yourself down. You are not going anywhere for a minute.'],
  up: ['Up you come. On three. Three.', 'On your feet. Come on.'],
  walk: ['Walk. Nice and steady.', 'Keep moving. Car is just there.'],
  load: ['Mind your head on the car. Everybody forgets about the car.', 'Head down. In you get.'],
  back: ['Comfortable? Good. It gets worse.', 'Do NOT be sick in there. We only had it cleaned on Tuesday.'],
  warn: ['STOP RESISTING!', 'Stop fighting! Last chance!', 'Taser, taser! Stop it NOW!'],
  tase: ['Well, I did say.', 'Fifty thousand volts. Every time, they are surprised.'],
  ow: ['Ow! My SHIN!', 'Right in the knee!', 'They are kicking! They are KICKING!', 'Oof. Hold their legs! HOLD THEIR LEGS!'],
  free: ['They are loose! THEY ARE LOOSE!', 'Runner! We have got a RUNNER!', 'Oh, you are JOKING.'],
};

// ---------------------------------------------------------------- Shapes a body makes
type Pose = 'stand' | 'seized' | 'prone' | 'bonnet' | 'kneel' | 'sit' | 'duck' | 'seat' | 'hold' | 'aim' | 'knee' | 'legs' | 'crouch' | 'lean' | 'reel' | 'radio' | 'door';
const legs = (h: Human, lean: number, l: [number, number], r: [number, number], apart = 0): void => {
  h.leftLeg.rotation.x = l[0] - lean; lowOf(h.leftLeg).rotation.x = l[1]; h.rightLeg.rotation.x = r[0] - lean; lowOf(h.rightLeg).rotation.x = r[1];
  h.leftLeg.rotation.z = -apart; h.rightLeg.rotation.z = apart;
};
/** Bends at the hips instead of the ankles, with the hips this high off the ground. */
const torso = (h: Human, lean: number, hip = HIP): void => { h.body!.rotation.x = lean; h.body!.position.set(0, hip - HIP * Math.cos(lean), -HIP * Math.sin(lean)); };
/** Puts the figure in the shape. Arms are only a starting point: hands usually have somewhere to be. */
function shape(h: Human, p: Pose, t: number, drop = 0.1, cheek = -1): void {
  unwind(h);
  for (const a of [h.leftArm, h.rightArm]) { a.rotation.x = -0.05; lowOf(a).rotation.x = -0.15; }
  const breath = Math.sin(t * 2.2) * 0.012;
  switch (p) {
    case 'stand': case 'radio': case 'door': torso(h, breath); legs(h, 0, [-0.02, 0.05], [0.03, 0.06], 0.05); break;
    case 'seized': torso(h, -0.1 + breath); legs(h, -0.1, [-0.2, 0.4], [0.16, 0.35], 0.07); h.head!.rotation.x = -0.12; break;
    case 'hold': torso(h, 0.2); legs(h, 0.2, [-0.35, 0.4], [0.25, 0.35], 0.06); break;
    case 'aim': torso(h, 0.1, 0.88); legs(h, 0.1, [-0.38, 0.45], [0.25, 0.4], 0.09); break;
    case 'prone': h.body!.rotation.x = Math.PI / 2; h.body!.position.set(0, 0.125, -HIP); h.head!.rotation.set(-0.28, 1.05 * cheek, 0); legs(h, 0, [0.02, 0.06], [0.0, 0.1], 0.1); break;
    case 'bonnet': torso(h, 1.05); legs(h, 1.05, [0.16, 0.06], [0.16, 0.06], 0.24); h.head!.rotation.set(-0.1, 0.95 * cheek, 0); break;
    case 'kneel': torso(h, 0.32, 0.5); legs(h, 0.32, [0.06, 1.5], [0.02, 1.54], 0.08); h.head!.rotation.x = 0.25; break;
    case 'sit': torso(h, 0.3, 0.13); { const up = Math.asin(clamp((0.36 - drop) / 0.51, -0.3, 0.9)); legs(h, 0.3, [-1.57 - up, 1.5 + up], [-1.5 - up, 1.2 + up], 0.12); } h.head!.rotation.x = 0.28 + Math.sin(t * 0.7) * 0.08; break;
    case 'duck': torso(h, 0.85, 0.76); legs(h, 0.85, [-0.75, 1.0], [-0.35, 0.9], 0.05); h.head!.rotation.x = 0.35; break;
    case 'seat': torso(h, 0.1, 0.61); legs(h, 0.1, [-1.42, 1.22], [-1.42, 1.22], 0.08); break;
    case 'knee': torso(h, 0.82, 0.5); legs(h, 0.82, [-1.6, 1.72], [-0.05, 1.5], 0.1); break;
    case 'legs': torso(h, 0.85, 0.5); legs(h, 0.85, [-0.1, 1.62], [0, 1.55], 0.12); break;
    case 'crouch': torso(h, 0.4, 0.42); legs(h, 0.4, [-1.7, 2.15], [-0.75, 2.2], 0.1); break;
    case 'lean': torso(h, 0.42, 0.88); legs(h, 0.42, [-0.42, 0.5], [0.22, 0.4], 0.09); break;
    case 'reel': torso(h, -0.42, 0.84); legs(h, -0.42, [-0.75, 0.7], [-0.1, 0.5], 0.1); h.head!.rotation.x = -0.35; break;
  }
}
const T = new THREE.Vector3(), E = new THREE.Vector3(), D = new THREE.Vector3(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), U = new THREE.Vector3(), W = new THREE.Vector3();
const DOWNWARD = new THREE.Vector3(0, -1, 0);
const QA = new THREE.Quaternion(), QB = new THREE.Quaternion();
/** Two bones and somewhere for the hand to be, in the world. The elbow goes towards `pole`, in the figure's own space. */
export function handTo(arm: THREE.Object3D, target: V3, pole: V3, w = 1): void {
  const low = lowOf(arm), palm = low.userData.knuckle as V3 | undefined, body = arm.parent;
  if (!palm || !body || w <= 0) return;
  body.updateWorldMatrix(true, false);
  T.copy(target); body.worldToLocal(T).sub(arm.position);
  const a = low.position.length(), b = palm.length(), d = clamp(T.length(), Math.abs(a - b) + 0.02, (a + b) * 0.995);
  D.copy(T).normalize();
  const x = (a * a - b * b + d * d) / (2 * d), hgt = Math.sqrt(Math.max(0, a * a - x * x));
  P.copy(pole).addScaledVector(D, -pole.dot(D)).normalize();
  E.copy(D).multiplyScalar(x).addScaledVector(P, hgt);
  Q.setFromUnitVectors(U.copy(low.position).normalize(), W.copy(E).normalize());
  const upper = QA.copy(Q);
  W.copy(D).multiplyScalar(d).sub(E).normalize().applyQuaternion(QB.copy(upper).invert());
  Q.setFromUnitVectors(U.copy(palm).normalize(), W);
  arm.quaternion.slerp(upper, w); low.quaternion.slerp(Q, w);
}
const wristOf = (arm: THREE.Object3D, out: V3): V3 => { const l = lowOf(arm); return l.localToWorld(out.copy(l.userData.wrist as V3).multiplyScalar(0.97)); };
const BACK_POLE = [new THREE.Vector3(-1, 0.1, -0.75), new THREE.Vector3(1, 0.1, -0.75)], DOWN_POLE = [new THREE.Vector3(-0.8, -1, -0.5), new THREE.Vector3(0.8, -1, -0.5)];

// ---------------------------------------------------------------- Handcuffs
/** Two rings and three links. Each ring goes on when it is told to. */
class Cuffs {
  private rings: THREE.Group[] = [];
  private links: THREE.Mesh[] = [];
  on = 0;
  /** The right hand first, if that is the side it can be seen from. */
  right = false;
  private a = new THREE.Vector3(); private b = new THREE.Vector3();
  constructor(scene: THREE.Scene) {
    const steel = new THREE.MeshStandardMaterial({ color: '#d5dade', metalness: 0.95, roughness: 0.22, emissive: '#30343a', emissiveIntensity: 0.5 });
    for (let i = 0; i < 2; i++) {
      const g = new THREE.Group();
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.041, 0.0062, 8, 26).scale(1, 1, 1.7), steel), hoop2 = new THREE.Mesh(new THREE.TorusGeometry(0.041, 0.0035, 6, 26), steel);
      hoop2.position.z = 0.011;
      const lock = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.036, 0.02), steel); lock.position.x = 0.047;
      g.add(hoop, hoop2, lock); g.visible = false; g.traverse((o) => { o.castShadow = true; o.frustumCulled = false; });
      this.rings.push(g); scene.add(g);
    }
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0036, 6, 14).scale(1.45, 1, 1), steel); m.visible = false; m.frustumCulled = false; this.links.push(m); scene.add(m); }
  }
  get parts(): THREE.Object3D[] { return [...this.rings, ...this.links]; }
  /** `held` is the ring that an officer still has hold of. */
  put(me: Human, on: number, t = 0, held: { p: V3; axis: V3 } | null = null): void {
    this.on = on;
    const arms = this.right ? [me.rightArm, me.leftArm] : [me.leftArm, me.rightArm];
    const any = on > 0 || !!held;
    this.rings.forEach((g) => { g.visible = any; });
    this.links.forEach((l) => { l.visible = any; });
    if (!any) return;
    const ends = [this.a, this.b];
    arms.forEach((arm, i) => {
      if (i >= on) return;
      arm.updateWorldMatrix(true, true);
      wristOf(arm, ends[i]);
      const low = lowOf(arm); // the hoop goes round the arm, wherever the arm is going
      low.getWorldQuaternion(Q); W.copy(low.userData.wrist as V3).normalize().applyQuaternion(Q);
      this.rings[i].position.copy(ends[i]); this.rings[i].quaternion.setFromUnitVectors(U.set(0, 0, 1), W);
    });
    if (held && on < 2) {
      ends[on].copy(held.p); this.rings[on].position.copy(held.p); this.rings[on].quaternion.setFromUnitVectors(U.set(0, 0, 1), W.copy(held.axis));
    }
    if (on === 1 && !held) { // the other one swings about
      this.b.set(this.a.x + Math.sin(t * 7) * 0.03, this.a.y - 0.13, this.a.z + Math.cos(t * 5.3) * 0.03);
      this.rings[1].position.copy(this.b); this.rings[1].rotation.set(0.2, Math.sin(t * 6) * 0.5, 0);
    }
    if (!on) { this.b.set(this.a.x + Math.sin(t * 7) * 0.02, this.a.y - 0.12, this.a.z + Math.cos(t * 5.3) * 0.02); this.rings[1].position.copy(this.b); this.rings[1].rotation.set(0.2, Math.sin(t * 6) * 0.5, 0); }
    this.links.forEach((l, i) => { const k = 0.3 + i * 0.2; l.position.lerpVectors(this.a, this.b, k); D.copy(this.b).sub(this.a).normalize(); l.quaternion.setFromUnitVectors(U.set(1, 0, 0), D); l.rotateX(i % 2 ? Math.PI / 2 : 0); });
  }
}

// ---------------------------------------------------------------- The scene
interface Actor {
  h: Human; x: number; z: number; y: number; yaw: number;
  pose: Pose; was: Lying | null; k: number; sec: number;
  /** Where each hand is, and how sure of it. */
  /** `near` is how close they are to being able to reach it. */
  hands: [Reach | null, Reach | null]; near: [number, number];
  /** Where they have got to, where they were before that, and how long since they were told. */
  laid: [Laid, Laid]; from: [Laid | null, Laid | null]; held: [Held | null, Held | null]; arms: [Held | null, Held | null]; told: [number, number];
  /** Leaning in to reach something. */
  stoop: Stoop; eased: number;
  /** The shape they are in, before any of that. */
  plain: ReturnType<typeof restPose> | null;
  goal: () => Placed; pace: number; gone: number; step: number;
}
type Reach = (who: Actor) => Touch | V3;
type Shot = 'burst' | 'slam' | 'wide' | 'low' | 'face' | 'hands' | 'hands2' | 'top' | 'front' | 'over' | 'walk' | 'door' | 'window';
interface Beat { id: string; sec: number; hold: Hold; shot: Shot; on?: () => void; at?: [number, () => void][]; until?: () => boolean }

export class ArrestScene {
  private cuffs: Cuffs;
  private a!: Actor; private b!: Actor; private m!: Actor;
  private beats: Beat[] = [];
  private i = -1; private t = 0; private fired = 0; private stall = 0;
  private live = false; private free = -1;
  private o!: BustOpts;
  private fight!: Struggle;
  private way: Takedown = 'floor';
  private last: Takedown | null = null;
  private done: ((e: Ending) => void) | null = null;
  private clock = 0;
  private car: Placed | null = null; private rig: { group: THREE.Group; lights: THREE.MeshBasicMaterial[] } | null = null;
  private lean: Placed | null = null; private own = false;
  private door: CarDoor | null = null; private side: 1 | -1 = 1; private rock = 0;
  private back: [number, number] = [0, 0]; private backTo: [number, number] = [0, 0];
  private kicking = 0; private landed = true; private leg: 1 | -1 = 1; private hurtA = 0;
  private shot: Shot = 'wide'; private mirror = 1; private base!: Placed; private cam = new THREE.Vector3(); private look = new THREE.Vector3(); private cutT = 0;
  private wires: THREE.LineSegments; private zap = 0; private resume: Shot | null = null; private taser: THREE.Mesh;
  private rising = -1; private buckT = 0; private drop = 0.1;
  /** Which side your face is turned to, which is also where the camera has room. */
  private cheek: 1 | -1 = -1;
  /** Cuffs you ran off with: how many wrists, and how nearly out of them you are. */
  worn: 0 | 1 | 2 = 0;
  slip = 0;
  private timer = 0;

  constructor(private host: ArrestHost) {
    this.cuffs = new Cuffs(host.scene);
    this.wires = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(12 * 2 * 3), 3)), new THREE.LineBasicMaterial({ color: '#ffe9a0' }));
    this.wires.visible = false; this.wires.frustumCulled = false;
    this.taser = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.075, 0.17), new THREE.MeshStandardMaterial({ color: '#f4c20d', roughness: 0.5 }));
    this.taser.visible = false; this.taser.frustumCulled = false;
    host.scene.add(this.wires, this.taser);
    window.addEventListener('keydown', (e) => {
      if (!this.live || e.repeat || document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement) return;
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.pull(-1);
      else if (e.code === 'KeyD' || e.code === 'ArrowRight') this.pull(1);
      else if (e.code === 'Space' || e.code === 'KeyW' || e.code === 'KeyQ') this.pull(0);
      else if (e.code === 'KeyK') this.kick();
    });
  }
  get busy(): boolean { return this.live; }
  /** Everything small, for drawing once in advance. */
  get parts(): THREE.Object3D[] { return [...this.cuffs.parts, this.wires, this.taser]; }
  get kind(): Takedown { return this.way; }
  get beat(): string { return this.free >= 0 ? 'free' : this.beats[this.i]?.id ?? ''; }

  // ---------- Setting it up ----------
  begin(o: BustOpts, cops: [Human, Human], rig: { group: THREE.Group; lights: THREE.MeshBasicMaterial[] }, done: (e: Ending) => void, force?: Takedown): void {
    const h = this.host, p = h.pos;
    this.o = o; this.done = done; this.rig = rig; this.fight = new Struggle({ stars: o.stars, strength: o.strength, slips: o.slips } satisfies Odds);
    this.i = -1; this.free = -1; this.rock = 0; this.kicking = 0; this.landed = true; this.hurtA = 0; this.zap = 0; this.resume = null; this.own = false;
    window.clearTimeout(this.timer);
    this.back = this.worn === 2 ? [1, 1] : [0, 0]; this.backTo = [...this.back];
    const yaw = h.me().group.rotation.y, here: Placed = { x: p.x, z: p.z, yaw };
    const actor = (hu: Human, at: Placed, pose: Pose): Actor => ({ h: hu, x: at.x, z: at.z, y: h.ground(at.x, at.z), yaw: at.yaw, pose, was: null, k: 1, sec: 1, hands: [null, null], near: [1, 1], laid: [laid(), laid()], from: [null, null], held: [null, null], arms: [null, null], told: [1, 1], stoop: upright(), eased: 0, plain: null, goal: () => at, pace: 4.6, gone: 0, step: 0 });
    this.m = actor(h.me(), here, 'stand'); this.m.was = restPose(h.me()); this.m.k = 0; this.m.sec = 0.25;
    this.car = this.findCar();
    const spots = [0, 1].map((n) => { const c = o.cops[n], d = c ? Math.hypot(c.x - p.x, c.z - p.z) : 99; if (c && d < 6) return c; for (let q = 0; q < 8; q++) { const s = from(here, (n ? -1 : 1) * (1.2 + q * 0.1), (n ? 2.2 : -1.6) + q * 0.1); if (!h.blocked(s.x, s.z, 0.3)) return s; } return from(here, n ? -0.8 : 0.5, n ? 1 : -0.7); });
    this.a = actor(cops[0], { ...spots[0], yaw: Math.atan2(p.x - spots[0].x, p.z - spots[0].z) }, 'hold');
    this.b = actor(cops[1], { ...spots[1], yaw: Math.atan2(p.x - spots[1].x, p.z - spots[1].z) }, 'aim');
    for (const c of cops) { c.group.visible = true; c.group.rotation.set(0, 0, 0); }
    const g = rig.group;
    if (this.car) { g.position.set(this.car.x, h.ground(this.car.x, this.car.z), this.car.z); g.rotation.set(0, this.car.yaw, 0); g.visible = true; this.side = local(this.car, here).r >= 0 ? 1 : -1; } else g.visible = false;
    // Whose bonnet it is going to be
    const ride = o.ride && Math.hypot(o.ride.x - p.x, o.ride.z - p.z) < 5.5 ? o.ride : null;
    const at = (c: Placed | null): Placed | null => { 
      if (c) for (const n of [1, -1]) for (const f of [1.5, -2]) { // the bonnet if you can get to it, the boot if not, and this side before the far one
        const s = (local(c, here).r >= 0 ? 1 : -1) * n, q = from(c, s * 1.24, f), out = from(c, s * 1.7, f);
        if (!h.solid(q.x, q.z, 0.25) && !h.solid(out.x, out.z, 0.25) && Math.abs(h.ground(q.x, q.z) - h.ground(c.x, c.z)) < 0.12) return { ...q, yaw: c.yaw - (s * Math.PI) / 2 };
      }
      return null;
    };
    const curb = this.findCurb(), onRide = at(ride), onCar = onRide ?? at(this.car);
    this.way = force ?? pickTakedown({ down: o.down, calm: o.calm, drove: !!onRide, stars: o.stars, curb: !!curb, car: !!onCar, last: this.last });
    if ((this.way === 'curb' && !curb) || (this.way === 'car' && !onCar)) this.way = 'floor';
    this.own = this.way === 'car' && !!onRide;
    this.last = this.way; this.lean = this.way === 'car' ? onCar : this.way === 'curb' ? curb : null;
    { const c = this.own ? ride : this.car; this.cheek = this.way === 'car' && c && onCar ? ((local(c, onCar).f > 0 ? 1 : -1) * (local(c, onCar).r > 0 ? 1 : -1) as 1 | -1) : -1; }
    if (this.way === 'curb' && curb && this.car && Math.hypot(this.car.x - curb.x, this.car.z - curb.z) < 4.4 && !o.car) { // not parked on your feet
      const c = this.findCar(curb); if (c) { this.car = c; g.position.set(c.x, h.ground(c.x, c.z), c.z); g.rotation.y = c.yaw; this.side = local(c, curb).r >= 0 ? 1 : -1; }
    }
    if (this.way === 'floor') this.m.yaw = this.roomToFall(here);
    if (curb && this.way === 'curb') { const f = from(curb, 0, 0.6); this.drop = h.ground(curb.x, curb.z) - h.ground(f.x, f.z); }
    this.script();
    this.live = true;
    h.hide(false);
    this.next();
  }
  /** The nearest edge between somewhere you sit and somewhere your feet go. */
  private findCurb(): Placed | null {
    const h = this.host, p = h.pos;
    for (const r of [0.4, 1, 1.7, 2.5, 3.4, 4.4, 5.5, 6.8]) for (let q = 0; q < 12; q++) {
      const a = (q / 12) * TAU, x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r, y = h.ground(x, z);
      for (let w = 0; w < 4; w++) {
        const yaw = (w * Math.PI) / 2, s = Math.sin(yaw), c = Math.cos(yaw), drop = y - h.ground(x + s * 0.5, z + c * 0.5);
        if (drop < 0.05 || drop > 0.42 || Math.abs(y - h.ground(x - s * 0.7, z - c * 0.7)) > 0.05) continue;
        let e = 0; while (e < 0.5 && y - h.ground(x + s * e, z + c * e) < 0.05) e += 0.05; // right up to the edge
        const at = { x: x + s * (e - 0.22), z: z + c * (e - 0.22), yaw };
        const f = from(at, 0, 1.3), back = from(at, 0, -0.9);
        if (h.blocked(at.x, at.z, 0.3) || h.blocked(f.x, f.z, 0.3) || h.solid(back.x, back.z, 0.25) || !this.clearWay(p, at)) continue;
        return at;
      }
    }
    return null;
  }
  private clearWay(a: Pt, b: Pt): boolean { const d = Math.hypot(b.x - a.x, b.z - a.z), y = this.host.ground(a.x, a.z); for (let q = 0.6; q < d; q += 0.6) { const x = a.x + ((b.x - a.x) * q) / d, z = a.z + ((b.z - a.z) * q) / d; if (this.host.solid(x, z, 0.25) || Math.abs(this.host.ground(x, z) - y) > 0.5) return false; } return true; }
  /** The way with room for all of you. */
  private roomToFall(o: Placed): number {
    let best = o.yaw, most = -1;
    for (let q = 0; q < 12; q++) {
      const yaw = o.yaw + (q % 2 ? 1 : -1) * Math.ceil(q / 2) * (TAU / 12); let n = 0;
      for (const f of [0.5, 1, 1.4, -0.7, -1.1]) { const s = from({ ...o, yaw }, 0, f); if (!this.host.blocked(s.x, s.z, 0.28)) n++; }
      if (n > most) { most = n; best = yaw; if (n === 5) break; }
    }
    return best;
  }
  /** Theirs, if it is close enough. Otherwise one turns up. */
  private findCar(avoid?: Pt): Placed | null {
    const h = this.host, p = h.pos, c = this.o.car, y = h.ground(p.x, p.z);
    if (c && Math.hypot(c.x - p.x, c.z - p.z) > 2.2 && Math.hypot(c.x - p.x, c.z - p.z) < 15 && this.clearWay(p, c)) return { ...c };
    let best: (Placed & { s: number }) | null = null;
    for (let i = 0; i < 16; i++) for (const r of avoid ? [6.8, 8.6, 10] : [5.2, 6.8, 8.6]) {
      const a = (i / 16) * TAU, x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r, yaw = a + Math.PI / 2;
      if (Math.abs(h.ground(x, z) - y) > 0.6 || (avoid && Math.hypot(x - avoid.x, z - avoid.z) < 4.8)) continue;
      let ok = true;
      for (const [u, v] of [[0, 0], [0, 2.1], [0, -2.1], [0.9, 1], [-0.9, 1], [0.9, -1], [-0.9, -1], [1.7, -0.9]]) { const q = from({ x, z, yaw }, u, v); if (ok && h.blocked(q.x, q.z, 0.4)) ok = false; }
      if (!ok || !this.clearWay(p, { x, z })) continue;
      const s = h.ground(x, z) * 6 + r * 0.05;
      if (!best || s < best.s) best = { x, z, yaw, s };
    }
    return best && { x: best.x, z: best.z, yaw: best.yaw };
  }

  // ---------- Moving people about ----------
  private set(a: Actor, p: Pose, sec = 0.4): void { a.was = a.plain ?? restPose(a.h); a.pose = p; a.k = 0; a.sec = sec; }
  private stay(a: Actor, at: Placed, pace = 3): void { a.goal = () => at; a.pace = pace; }
  /** Beside you, wherever you are. `turn` is from the way you face. */
  private by(a: Actor, r: number, f: number, turn = 0, pace = 4.6): void { a.goal = () => ({ ...from(this.m, r, f), yaw: this.m.yaw + turn }); a.pace = pace; }
  private grip(a: Actor, l: Reach | null, r: Reach | null): void {
    a.hands = [l, r];
    for (const i of [0, 1] as const) { const g = a.laid[i], arm = i ? a.h.rightArm : a.h.leftArm; a.from[i] = g.curl && a.told[i] > 0.5 && a.near[i] > 0.8 ? { ...g, p: g.p.clone(), q: g.q.clone() } : null; a.held[i] = holding(arm); a.told[i] = 0; g.way = 0; }
  }
  /** A hold on a limb, from whichever side they happen to be standing. */
  private hold_(who: Actor, limb: THREE.Object3D, along: V3, k: number, r: number, curl: number, back = 0): Touch {
    const at = limb.localToWorld(along.clone().multiplyScalar(k)), axis = along.clone().transformDirection(limb.matrixWorld);
    const into = at.clone().sub(who.h.body!.localToWorld(new THREE.Vector3(0, 1.25, 0.05))).normalize();
    if (back) into.addScaledVector(new THREE.Vector3(0, 0, 1).transformDirection(this.m.h.body!.matrixWorld), back * 1.6).normalize();
    return { at, into, axis, r, curl, thumb: 0.9 };
  }
  private arm_ = (i: 0 | 1): THREE.Object3D => (i ? this.m.h.rightArm : this.m.h.leftArm);
  /** Just above the wrist, leaving room for something else to go on it. */
  private wrist = (i: 0 | 1): Reach => (q) => { const l = lowOf(this.arm_(i)); return this.hold_(q, l, l.userData.wrist as V3, 0.68, 0.047, 0.52, this.back[i]); };
  private elbow = (i: 0 | 1): Reach => (q) => { const a = this.arm_(i); return this.hold_(q, a, lowOf(a).position, 0.7, 0.059, 0.47, this.back[i] * 0.4); };
  private calf = (i: 0 | 1): Reach => (q) => { const l = lowOf(i ? this.m.h.rightLeg : this.m.h.leftLeg); return this.hold_(q, l, new THREE.Vector3(0, -0.3, -0.018), 1, 0.078, 0.38); };
  /** A flat hand on you: right, up the body from the feet, and front, with the way it presses. It goes where your body goes. */
  private spot = (x: number, y: number, z: number, into: [number, number, number], move?: () => [number, number, number], curl = 0.16): Reach => () => {
    const d = move?.() ?? [0, 0, 0], b = this.m.h.body!;
    return { at: b.localToWorld(new THREE.Vector3(x + d[0], y + d[1], z + d[2])), into: new THREE.Vector3(...into).normalize().transformDirection(b.matrixWorld), r: 0, curl, thumb: 0.15 };
  };
  private crown: Reach = () => { const h = this.m.h.head!; return { at: h.localToWorld(new THREE.Vector3(0, 0.172, 0.02)), into: DOWNWARD.clone().transformDirection(h.matrixWorld), r: 0, curl: 0.26, thumb: 0.3 }; };
  /** The cuff itself, on its way to a wrist, between finger and thumb. */
  private held: { p: V3; axis: V3 } | null = null;
  private bring = (i: 0 | 1, by_: number, from_: 0 | 1 | null): Reach => (q) => {
    const l = lowOf(this.arm_(i)), t = this.hold_(q, l, l.userData.wrist as V3, 0.97, 0, 0.62, this.back[i]), k = ease(clamp(this.t / by_));
    const start = t.at.clone().addScaledVector(t.into, -0.2).add(new THREE.Vector3(0, 0.05, 0));
    if (from_ !== null) wristOf(this.arm_(from_), start).addScaledVector(t.into, -0.1);
    const ring = start.lerp(t.at, k);
    if (from_ === null && this.worn) ring.addScaledVector(t.into, -0.035 - 0.065 * ease((this.t - by_) / 0.35)); // one on, one to go
    this.held = { p: ring, axis: t.axis! };
    return { ...t, at: ring.clone().addScaledVector(t.into, -0.041), pinch: true, thumb: 0.55 };
  };
  /** A spot in front of an officer. */
  private own_ = (a: Actor, r: number, u: number, f: number): Reach => { const v = new THREE.Vector3(); return () => { const q = from(a, r, f); return v.set(q.x, a.y + u, q.z); }; };
  private aim(): void { this.set(this.b, 'aim', 0.3); this.grip(this.b, this.own_(this.b, -0.03, 1.36, 0.52), this.own_(this.b, 0.03, 1.38, 0.56)); this.taser.visible = true; }
  private radio(): void { this.taser.visible = false; this.set(this.b, 'radio', 0.4); this.grip(this.b, this.own_(this.b, -0.17, 1.43, 0.12), this.own_(this.b, 0.2, 1.0, 0.1)); playSfx('radio'); this.host.say('Officer', pick(LINES.radio)); }

  // ---------- What happens, in order ----------
  private script(): void {
    const say = (l: string[]) => (): void => this.host.say('Officer', pick(l)), { a, b, m } = this, L = this.lean, bs: Beat[] = [], had = this.worn === 2;
    const calm = this.o.calm, near = (): boolean => { const g = m.goal(); return Math.hypot(g.x - m.x, g.z - m.z) < 0.08; };
    bs.push({ id: 'grab', sec: calm ? 1.5 : 1.15, hold: 'grab', shot: 'wide', on: () => {
      this.host.say('Officer', pick(calm ? LINES.calm : this.o.ride ? LINES.car0 : LINES.grab));
      if (!this.o.down) this.set(m, 'seized', 0.3);
      this.stay(m, { x: m.x, z: m.z, yaw: m.yaw });
      this.set(a, 'hold', 0.35); this.by(a, 0.3, -0.42, -0.35, 6.5); this.grip(a, this.elbow(0), this.wrist(1));
      this.by(b, -1.35, 1.75, Math.PI + 0.65, 5); this.aim();
    }, at: [[0.35, () => { playSfx('cloth'); this.host.shake(0.03); }]] });
    const one = this.cheek > 0 ? 1 : 0, two = one ? 0 : 1; this.cuffs.right = !had ? !!one : this.cuffs.right;
    const cuff = (): void => {
      if (had) return;
      bs.push({ id: 'cuff1', sec: 1.35, hold: 'cuff', shot: 'hands', on: () => { this.backTo[one] = 1; this.grip(a, this.wrist(one), this.bring(one, 0.75, null)); playSfx('cloth'); }, at: [[0.75, () => { this.worn = 1; playSfx('cuff'); this.host.shake(0.012); this.host.say('Officer', pick(LINES.cuff)); }]] });
      bs.push({ id: 'cuff2', sec: 1.75, hold: 'cuff', shot: 'hands2', on: () => { this.backTo[two] = 1; this.grip(a, this.wrist(two), this.bring(two, 0.9, one)); playSfx('cloth'); }, at: [[0.9, () => { this.worn = 2; playSfx('cuff'); this.host.shake(0.012); this.host.say('Officer', pick(LINES.both)); }]] });
    };
    const pat = (reach: number, low: number): void => { // up one side, down the other
      const go = (s: number): (() => [number, number, number]) => () => { const k = this.clock * 1.5; return [0, Math.sin(k + s) * reach, Math.cos(k * 1.7) * 0.03]; };
      this.grip(a, this.spot(-0.175, low, 0.03, [1, 0, 0], go(0)), this.spot(0.175, low, 0.03, [-1, 0, 0], go(2.1)));
    };
    if (this.way === 'floor') {
      bs.push({ id: 'down', sec: 1.05, hold: 'down', shot: 'low', on: () => {
        say(LINES.floor)(); this.set(m, 'prone', this.o.down ? 0.5 : 0.62); this.backTo = had ? [1, 1] : [0, 0];
        const f = from(m, 0, 0.35); this.stay(m, { ...f, yaw: m.yaw }, 2.6);
        this.set(a, 'knee', 0.75); this.by(a, 0.5, 0.02, -1.15, 4); this.grip(a, this.spot(-0.05, 1.28, -0.1, [0, 0, 1]), this.elbow(1));
        this.by(b, 1.7, 1.9, Math.PI - 0.7);
      }, at: [[0.5, () => { playSfx('thud'); this.host.shake(0.16); }]] });
      bs.push({ id: 'pin', sec: 2.1, hold: 'pin', shot: 'face', on: () => {
        say(LINES.pin)(); this.taser.visible = false;
        this.set(b, 'legs', 0.5); this.by(b, 0, -1.42, 0, 3.6); this.grip(b, this.calf(0), this.calf(1));
        if (!had) { this.backTo[one] = 0.55; this.grip(a, this.wrist(one), this.spot(0.03, 1.3, -0.1, [0, 0, 1])); }
      }, at: [[1, () => playSfx('gasp')]] });
      cuff();
      bs.push({ id: 'search', sec: 3.4, hold: 'held', shot: 'top', on: () => { say(LINES.rights)(); pat(0.3, 0.95); this.by(b, 1.35, -0.7, -0.9, 2.4); this.set(b, 'stand', 0.6); this.grip(b, null, null); }, at: [[0.4, () => playSfx('cloth')], [1.7, () => this.radio()]] });
      bs.push({ id: 'up', sec: 1.9, hold: 'held', shot: 'front', on: () => { say(LINES.up)(); this.set(m, 'kneel', 0.8); this.set(a, 'lean', 0.6); this.by(a, 0.32, -0.42, -0.35); this.grip(a, this.elbow(0), this.elbow(1)); this.set(b, 'lean', 0.5); this.by(b, -0.55, 0.05, 1.3); this.grip(b, null, this.elbow(0)); }, at: [[0.85, () => { this.set(m, 'stand', 0.75); playSfx('cloth'); }], [1.25, () => { this.set(a, 'hold', 0.5); this.set(b, 'stand', 0.5); }]] });
    } else if (this.way === 'car' && L) {
      const w = this.route(L, this.own ? this.o.ride! : this.car!);
      bs.push({ id: 'march', sec: 0.2, hold: 'walk', shot: 'walk', until: near, on: () => { say(LINES.car)(); this.set(m, 'seized', 0.3); this.march(w, L.yaw, 2.6); this.by(a, 0.12, -0.52, 0, 6); this.by(b, -1.5, 0.3, 0.7, 4); } });
      bs.push({ id: 'slam', sec: 0.85, hold: 'down', shot: 'slam', on: () => {
        this.set(m, 'bonnet', 0.32); this.set(a, 'lean', 0.35); this.by(a, -0.24 * this.cheek, -0.5, 0.12 * this.cheek); this.grip(a, this.spot(-0.08, 1.3, -0.1, [0, 0, 1]), this.elbow(1));
        const c = this.own ? this.o.ride! : this.car!, q = from(c, local(c, m).r >= 0 ? 2.1 : -2.1, 3); this.stay(b, { ...q, yaw: Math.atan2(m.x - q.x, m.z - q.z) });
      }, at: [[0.2, () => { playSfx('thud'); playSfx('clatter'); this.host.shake(0.15); this.rock = 1; }]] });
      bs.push({ id: 'spread', sec: 2, hold: 'pin', shot: 'face', on: () => { say(LINES.spread)(); if (!had) { this.backTo[one] = 0.5; this.grip(a, this.wrist(one), this.spot(0.02, 1.3, -0.1, [0, 0, 1])); } }, at: [[0.5, () => { playSfx('kick'); this.host.shake(0.04); }]] });
      cuff();
      bs.push({ id: 'search', sec: 3.2, hold: 'held', shot: 'top', on: () => { say(LINES.rights)(); pat(0.34, 0.86); }, at: [[0.4, () => playSfx('cloth')], [1.6, () => this.radio()]] });
      bs.push({ id: 'up', sec: 1, hold: 'held', shot: 'front', on: () => { say(LINES.up)(); this.set(m, 'stand', 0.7); this.set(a, 'hold', 0.6); this.by(a, 0.3, -0.45, -0.3); this.grip(a, this.elbow(0), this.elbow(1)); this.set(b, 'stand', 0.4); this.grip(b, null, null); } });
    } else if (L) {
      bs.push({ id: 'march', sec: 0.2, hold: 'walk', shot: 'walk', until: near, on: () => { say(LINES.curb)(); this.set(m, 'seized', 0.3); this.march([L], L.yaw, 2.2); this.by(a, 0.12, -0.52, 0, 6); this.by(b, -1.6, 0.4, 0.8, 4); } });
      bs.push({ id: 'knees', sec: 1.35, hold: 'down', shot: 'low', on: () => { this.set(m, 'kneel', 0.6); this.set(a, 'lean', 0.6); this.by(a, 0.24, -0.62, -0.2); this.grip(a, this.spot(-0.14, 1.5, 0, [0.15, -1, 0.1], undefined, 0.4), this.elbow(1)); this.by(b, -1.3, 1.5, Math.PI + 0.7); if (!had) this.backTo[one] = 0.5; }, at: [[0.42, () => { playSfx('thud'); this.host.shake(0.09); }]] });
      cuff();
      bs.push({ id: 'sit', sec: 1.5, hold: 'held', shot: 'front', on: () => { say(LINES.sit)(); this.set(m, 'sit', 0.9); this.grip(a, this.elbow(0), this.elbow(1)); this.by(b, -1.5, 1.55, Math.PI + 0.75); this.set(b, 'stand', 0.4); this.grip(b, null, null); this.taser.visible = false; }, at: [[0.75, () => playSfx('cloth')]] });
      bs.push({ id: 'search', sec: 4, hold: 'held', shot: 'face', on: () => { say(LINES.rights)(); this.set(a, 'crouch', 0.6); this.by(a, 0.85, 0.45, -2.1, 2.6); this.grip(a, this.spot(0.17, 1.1, 0.06, [-1, 0, 0], () => [0, Math.sin(this.clock * 1.6) * 0.1, 0]), this.elbow(1)); }, at: [[1.9, () => { this.cut('over'); this.radio(); }]] });
      bs.push({ id: 'up', sec: 1.7, hold: 'held', shot: 'low', on: () => { say(LINES.up)(); this.set(m, 'kneel', 0.55); this.set(a, 'lean', 0.4); this.by(a, 0.32, -0.42, -0.35); this.grip(a, this.elbow(0), this.elbow(1)); this.set(b, 'stand', 0.4); this.grip(b, null, null); }, at: [[0.65, () => { this.set(m, 'stand', 0.7); playSfx('cloth'); }], [1.1, () => this.set(a, 'hold', 0.5)]] });
    }
    const c = this.car;
    if (c) {
      const d = from(c, this.side * 1.62, -1.05), way = [...this.route(d, c)];
      bs.push({ id: 'walk', sec: 0.4, hold: 'walk', shot: 'walk', until: near, on: () => {
        say(LINES.walk)(); this.taser.visible = false; this.march(way, c.yaw - (this.side * Math.PI) / 2, 1.45);
        this.by(a, 0.26, -0.48, -0.15); this.grip(a, this.elbow(0), this.wrist(1));
        const q = from(c, this.side * 1.55, 0.35); this.stay(b, { ...q, yaw: c.yaw + Math.PI + this.side * 0.5 }, 2.7); this.set(b, 'stand', 0.4); this.grip(b, null, null);
      }, at: [[0.9, () => this.hang()]] });
      bs.push({ id: 'load', sec: 1.75, hold: 'load', shot: 'door', on: () => {
        say(LINES.load)(); this.hang(); this.set(m, 'duck', 0.6); this.grip(a, this.crown, this.elbow(1));
      }, at: [[0.5, () => { const s = from(c, this.side * 0.42, -0.86); this.stay(m, { x: s.x, z: s.z, yaw: c.yaw }, 1.9); }], [0.95, () => { this.grip(a, null, null); this.set(m, 'seat', 0.5); this.by(a, 0, 0); const q = from(c, this.side * 1.75, -1.25); this.stay(a, { ...q, yaw: c.yaw - (this.side * Math.PI) / 2 }); }]] });
      bs.push({ id: 'shut', sec: 0.55, hold: 'load', shot: 'door', on: () => { this.grip(a, null, null); this.set(a, 'stand', 0.4); if (this.door) { this.door.want = 0; this.door.speed = 5; } }, at: [[0.3, () => { playSfx('car_shut'); this.rock = 0.8; this.host.shake(0.05); }]] });
      bs.push({ id: 'back', sec: 4.2, hold: 'back', shot: 'window', on: () => { say(LINES.back)(); const q = from(c, this.side * 1.5, -2.7); this.stay(a, { ...q, yaw: c.yaw + this.side * 0.8 }, 2.2); } });
    }
    this.beats = bs;
  }
  /** Round the car, not through it. */
  private route(to: Pt, c: Placed): Pt[] {
    const me = local(c, this.m), t = local(c, to), s = Math.sign(t.r) || 1;
    if (Math.sign(me.r) === s && Math.abs(me.r) > 1.2) return [to];
    const end = me.f > t.f ? 3.3 : -3.3;
    return [...(Math.abs(me.f) < 2.9 && Math.sign(me.r) !== s ? [from(c, Math.sign(me.r || 1) * 1.9, end), from(c, s * 1.9, end)] : [from(c, s * 1.9, clamp(me.f, -3.3, 3.3))]), to];
  }
  private march(path: Pt[], yaw: number, pace: number): void {
    const w = path.slice(), m = this.m;
    m.pace = pace;
    m.goal = () => { while (w.length > 1 && Math.hypot(w[0].x - m.x, w[0].z - m.z) < 0.35) w.shift(); const g = w[0]; return { x: g.x, z: g.z, yaw: w.length === 1 && Math.hypot(g.x - m.x, g.z - m.z) < 0.5 ? yaw : Math.atan2(g.x - m.x, g.z - m.z) }; };
  }
  private hang(): void {
    if (this.door || !this.rig) return;
    this.door = new CarDoor(this.rig.group.userData.car as CarRig, 'rear', this.side);
    this.door.want = 1.12; this.door.speed = 2.6; playSfx('car_open');
  }
  private next(): void {
    this.i++; this.t = 0; this.fired = 0; this.stall = 0;
    const q = this.beats[this.i];
    if (!q) return this.finish();
    q.on?.();
    this.cut(q.shot);
  }

  // ---------- Fighting it ----------
  get hold(): Hold { return this.beats[this.i]?.hold ?? 'held'; }
  pull(side: 1 | -1 | 0): void { if (!this.live || this.free >= 0) return; const was = this.fight.pulls; this.fight.pull(side, this.hold); if (this.fight.pulls > was && was % 5 === 0) playSfx(this.worn === 2 ? 'clink' : 'cloth'); if (this.hold === 'back') this.rock = Math.max(this.rock, 0.35); }
  kick(): void { if (!this.live || this.free >= 0 || !this.fight.kick()) return; this.kicking = 0.42; this.landed = false; this.leg = this.leg === 1 ? -1 : 1; playSfx('whoosh'); }
  private land(): void {
    this.landed = true; this.fight.land(this.hold);
    if (this.hold === 'back') { playSfx('thud'); this.rock = 1.4; this.host.shake(0.09); if (this.door) this.door.angle = 0.05 + this.fight.grip * 0.1; return; } // the door is starting to give
    playSfx('kick'); this.host.shake(0.07); this.hurtA = 0.55;
    if (this.fight.kicks % 2 === 1) this.host.say('Officer', pick(LINES.ow));
  }
  private tased(): void {
    playSfx('taser'); playSfx('zap'); this.zap = 1.1; this.host.shake(0.1);
    if (/hands|face|top/.test(this.shot)) { this.resume = this.shot; this.cut(this.m.pose === 'bonnet' ? 'slam' : 'low'); } this.host.say('Officer', pick(LINES.tase));
    this.set(this.b, 'aim', 0.12); this.grip(this.b, this.own_(this.b, -0.03, 1.3, 0.52), this.own_(this.b, 0.03, 1.32, 0.56)); this.taser.visible = true;
    const at = [from(this.m, -1.3, 0.9), from(this.m, 1.4, 0.9), from(this.m, -1.3, -1.1)].find((q) => !this.host.blocked(q.x, q.z, 0.25)) ?? { x: this.b.x, z: this.b.z };
    this.stay(this.b, { ...at, yaw: Math.atan2(this.m.x - at.x, this.m.z - at.z) }, 7);
  }
  /** Out from under them. */
  private burst(): void {
    const { a, b, m } = this, inCar = this.hold === 'back' || (this.hold === 'load' && this.m.pose === 'seat'), flat = m.pose === 'prone' || m.pose === 'sit';
    this.free = flat || inCar ? 1.25 : m.pose === 'kneel' || m.pose === 'bonnet' ? 0.85 : 0.6;
    this.host.say('Officer', pick(LINES.free)); playSfx('kick'); this.host.shake(0.18); this.taser.visible = false;
    if (inCar && this.car) {
      this.hang(); if (this.door) { this.door.want = 1.12; this.door.speed = 9; } playSfx('thud'); playSfx('car_open'); this.rock = 1.6;
      const q = from(this.car, this.side * 2.3, -1.5); this.stay(m, { ...q, yaw: this.car.yaw + (this.side * Math.PI) / 2 }, 5);
    } else this.stay(m, { x: m.x, z: m.z, yaw: m.yaw });
    this.set(m, 'kneel', flat || inCar ? 0.55 : 0.2);
    this.rising = flat || inCar ? 0.6 : 0.4;
    if (!inCar) this.backTo = this.worn === 2 ? [1, 1] : [0, 0];
    for (const [q, s] of [[a, 1], [b, -1]] as const) {
      this.grip(q, null, null); this.set(q, 'reel', 0.16);
      let ang = Math.atan2(q.x - m.x, q.z - m.z), far = 1.5;
      if (!Number.isFinite(ang)) ang = m.yaw + s;
      while (far > 0.2 && this.host.blocked(q.x + Math.sin(ang) * far, q.z + Math.cos(ang) * far, 0.3)) far -= 0.3;
      this.stay(q, { x: q.x + Math.sin(ang) * far, z: q.z + Math.cos(ang) * far, yaw: ang + Math.PI }, 3.4);
    }
    this.resume = null; this.cut(inCar ? 'burst' : 'wide');
  }
  /** You stop fighting, and wake up at the station. */
  skip(): void { if (this.live && this.free < 0 && (this.i > 0 || this.t > 0.7)) this.finish(); }

  private result(): Fight { return { fought: this.fight.fought, kicks: this.fight.kicks }; }
  private finish(): void {
    const f = this.done, r = this.result();
    this.live = false; this.done = null; this.worn = 0; this.slip = 0;
    if (this.m.pose === 'seat') { this.host.hide(true); this.cuffs.put(this.host.me(), 0); }
    f?.({ how: 'taken', ...r });
    this.timer = window.setTimeout(() => { this.tidy(); this.host.hide(false); this.host.watch(null); }, 1200);
  }
  private away(): void {
    const f = this.done, r = this.result(), { a, b, m } = this, cuffs = this.worn;
    this.live = false; this.done = null; this.slip = 0;
    this.host.pos.set(m.x, this.host.ground(m.x, m.z), m.z); this.host.turn(m.yaw, true);
    this.tidy(true); this.host.watch(null);
    f?.({ how: 'free', cops: [a, b].map((q) => ({ x: q.x, z: q.z, yaw: q.yaw })), car: this.car, cuffs, ...r });
  }
  private tidy(keep = false): void {
    this.host.torch.intensity = 0;
    for (const c of [this.a, this.b]) if (c) { c.h.group.visible = false; fist(c.h.leftArm, 0.2); fist(c.h.rightArm, 0.2); }
    if (this.rig) { this.rig.group.visible = false; const s = (this.rig.group.userData.car as CarRig).shell; s.rotation.z = 0; }
    this.door?.put(); this.door = null;
    this.taser.visible = this.wires.visible = false;
    if (!keep) { this.worn = 0; this.cuffs.put(this.host.me(), 0); }
  }
  /** The car in shot, while somebody is choosing the shots: those get close on purpose. */
  get carGroup(): THREE.Object3D | null { return this.rig?.group ?? null; }
  /** Whatever was going on, it is not now. */
  stop(): void { window.clearTimeout(this.timer); this.host.torch.intensity = 0; if (this.live) { this.live = false; this.done = null; this.host.hide(false); this.host.watch(null); } if (this.a) this.tidy(); this.worn = 0; this.slip = 0; }

  // ---------- Every frame ----------
  update(dt: number): void {
    this.clock += dt;
    if (this.rig?.group.visible) { const on = Math.floor(this.clock * 6) % 2 === 0; this.rig.lights[0].color.set(on ? '#ff1e1e' : '#3a0505'); this.rig.lights[1].color.set(on ? '#0b1a55' : '#2a5bff'); }
    this.door?.step(dt);
    if (!this.live) return;
    this.hurtA = Math.max(0, this.hurtA - dt); this.zap = Math.max(0, this.zap - dt); this.rock = Math.max(0, this.rock - dt * 1.7); this.buckT += dt * (4 + this.fight.buck * 16);
    if (this.kicking > 0) { this.kicking = Math.max(0, this.kicking - dt); if (!this.landed && this.kicking < 0.24) this.land(); }
    if (this.free >= 0) { this.free -= dt; if (this.free < this.rising) { this.rising = -1; this.set(this.m, 'stand', 0.5); } if (this.free < 0) { this.free = 0; this.away(); return; } }
    else {
      const e = this.fight.tick(dt, this.hold);
      if (e === 'free') { this.burst(); return this.move(dt); }
      if (e === 'warn') this.host.say('Officer', pick(LINES.warn));
      if (e === 'tase') this.tased();
      if (this.resume && this.zap <= 0) { this.cut(this.resume); this.resume = null; }
      const q = this.beats[this.i];
      // They cannot get on with it while you are thrashing about, though not for ever
      if (this.fight.stalling && this.stall < STALL_MAX && q.hold !== 'walk') this.stall += dt; else if (this.zap <= 0) this.t += dt;
      while (q.at && this.fired < q.at.length && this.t >= q.at[this.fired][0]) q.at[this.fired++][1]();
      if (this.t >= q.sec && (!q.until || q.until() || this.t > 9)) this.next();
      if (!this.live) return;
    }
    this.move(dt);
  }
  private move(dt: number): void {
    for (const q of [this.m, this.a, this.b]) {
      const g = q.goal(), dx = g.x - q.x, dz = g.z - q.z, d = Math.hypot(dx, dz);
      // held back by what you are doing, if you are the one being walked
      const pace = q === this.m && this.free < 0 && this.hold === 'walk' ? q.pace * (1 - this.fight.grip * 0.75) * (this.fight.stun > 0 ? 0.2 : 1) : q.pace, s = Math.min(d, pace * dt, Math.max(0.35 * dt, d * dt * 9));
      if (d > 1e-4) { q.x += (dx / d) * s; q.z += (dz / d) * s; }
      const v = dt > 0 ? s / dt : 0;
      q.gone += (v - q.gone) * Math.min(1, dt * 10); q.step += v * dt * 2.7;
      q.yaw += wrap(g.yaw - q.yaw) * Math.min(1, dt * 8);
      q.y += (this.host.ground(q.x, q.z) - q.y) * Math.min(1, dt * 14);
      q.k = Math.min(1, q.k + dt / q.sec); q.eased = Math.min(1, dt * 9);
      for (const i of [0, 1] as const) q.told[i] = Math.min(1, q.told[i] + dt / 0.42);
    }
    for (const i of [0, 1] as const) this.back[i] += clamp(this.backTo[i] - this.back[i], -dt * 2.6, dt * 1.9);
    const m = this.m;
    this.host.pos.set(m.x, this.host.ground(m.x, m.z), m.z); this.host.turn(m.yaw, true);
  }
  private draw(q: Actor): void {
    const h = q.h, g = h.group, seat = q.pose === 'seat' && this.car && q === this.m ? 0.04 : 0;
    shape(h, q.pose, this.clock + (q === this.a ? 1.3 : 0), this.drop, this.cheek);
    if (q.gone > 0.4 && q.pose !== 'prone' && q.pose !== 'seat' && q.pose !== 'reel' && q.pose !== 'kneel' && q.pose !== 'sit') { // feet that get there
      const s = Math.sin(q.step) * Math.min(0.62, 0.2 + q.gone * 0.11), l = h.body!.rotation.x;
      h.leftLeg.rotation.x = s - l; h.rightLeg.rotation.x = -s - l; lowOf(h.leftLeg).rotation.x = 0.1 + Math.max(0, Math.cos(q.step)) * 0.75; lowOf(h.rightLeg).rotation.x = 0.1 + Math.max(0, -Math.cos(q.step)) * 0.75;
    }
    if (q === this.m) this.writhe(h);
    else if (q === this.a && this.hurtA > 0) { const k = Math.sin((this.hurtA / 0.55) * Math.PI); h.body!.rotation.x -= 0.24 * k; h.head!.rotation.x -= 0.5 * k; h.leftLeg.rotation.x -= 0.5 * k; }
    if (q.was && q.k < 1) {
      const now = restPose(h), k = ease(q.k);
      [h.body, h.head, h.leftArm, lowOf(h.leftArm), h.rightArm, lowOf(h.rightArm), h.leftLeg, lowOf(h.leftLeg), h.rightLeg, lowOf(h.rightLeg)].forEach((o, n) => o!.quaternion.copy(q.was!.q[n]).slerp(now.q[n], k));
      // It is the hips that travel, not the feet
      U.set(0, HIP, 0).applyQuaternion(q.was.q[0]).add(q.was.p); W.set(0, HIP, 0).applyQuaternion(now.q[0]).add(now.p);
      P.set(0, HIP, 0).applyQuaternion(h.body!.quaternion); h.body!.position.lerpVectors(U, W, k).sub(P);
    }
    g.position.set(q.x, q.y + seat, q.z); g.rotation.set(0, q.yaw, 0, 'YXZ'); g.updateMatrixWorld(true);
    if (q === this.m) { this.arms(h, this.back); g.updateMatrixWorld(true); return; }
    q.plain = restPose(h);
    const at = ([0, 1] as const).map((i) => {
      const t = q.hands[i]?.(q); if (!t || t instanceof THREE.Vector3) { q.near[i] = 1; return null; }
      const d = (i ? h.rightArm : h.leftArm).getWorldPosition(U).distanceTo(t.at); q.near[i] += clamp((1 - ease((d - 0.95) / 0.35)) * (1 - ease((this.miss[q === this.a ? 'a' : 'b'][i] - 0.07) / 0.12)) - q.near[i], -q.eased * 0.4, q.eased * 0.4);
      return d < 1.2 ? t.at : null;
    }) as [V3 | null, V3 | null];
    const down = q.pose === 'knee' || q.pose === 'legs' || q.pose === 'crouch', want = reachFor(h, at, { lean: down ? 0.75 : 0.6, step: down ? 0.22 : 0.45, dip: down ? 0 : 0.32 });
    want.forEach((v, n) => { q.stoop[n] += (v - q.stoop[n]) * q.eased; });
    bend(h, q.stoop);
    for (const i of [0, 1] as const) this.touch(q, i);
  }
  /** How far out of reach anything is, in metres. */
  readonly miss = { a: [0, 0], b: [0, 0] };
  /** One officer's hand, on whatever it has been told to be on. */
  private touch(q: Actor, i: 0 | 1): void {
    const arm = i ? q.h.rightArm : q.h.leftArm, g = q.laid[i], t = q.hands[i]?.(q), k = ease(q.told[i]), was = q.held[i], miss = this.miss[q === this.a ? 'a' : 'b'];
    miss[i] = 0;
    if (!t || t instanceof THREE.Vector3) {
      g.curl = 0; fist(arm, t ? 0.62 : 0.2); if (t) handTo(arm, t, DOWN_POLE[i], 1);
      if (was && k < 1) comeFrom(arm, was, k, t ? 0.62 : 0.2, 0);
      q.arms[i] = heavy(arm, q.arms[i], q.eased);
      return;
    }
    place(arm, t, DOWN_POLE[i], g);
    if (q.from[i] && q.told[i] < 0.3 && q.from[i]!.q.angleTo(g.q) > 1.5) q.from[i] = null; // too far round to turn in the air
    const f = q.from[i], first = !f && q.told[i] < 0.15;
    if (f && k < 1) { // off one thing and on to the next, without going through anybody
      const hop = Math.sin(k * Math.PI) * Math.min(1, f.p.distanceTo(g.p) / 0.2);
      g.p.lerpVectors(f.p, g.p, k).addScaledVector(t.into, -hop * 0.07); g.q.copy(f.q.clone().slerp(g.q, k)); g.curl = Math.max(0.1, g.curl - hop * 0.35); g.thumb = Math.max(0, g.thumb - hop * 0.35);
    }
    miss[i] = lay(arm, g, DOWN_POLE[i], ease(q.near[i]), first ? 1 : 0.2, f ? Math.sin(k * Math.PI) : 0);
    if (!f && was && k < 1) comeFrom(arm, was, k, g.curl, g.thumb);
    q.arms[i] = heavy(arm, q.arms[i], q.eased);
    if (g.pinch && this.held) { if (!f && k < 0.3) this.held = null; else palmAt(arm, g, this.held.p).addScaledVector(t.into, 0.041); } // it is wherever the fingers are
  }
  /** Your own two hands: behind you as far as they have been pulled, and otherwise doing what hands do. */
  private arms(h: Human, back: [number, number]): void {
    const v = new THREE.Vector3(), m = this.m, y = m.y, pull = this.fight.buck * 0.05 * Math.sin(this.buckT * 1.9);
    [h.leftArm, h.rightArm].forEach((arm, i) => {
      const s = i ? 1 : -1, k = ease(back[i]);
      if (k < 1) {
        const o = m.pose === 'prone' ? [0.36, 0.05, 0.6] : m.pose === 'bonnet' ? [0.42, 1.08, 0.62] : m.pose === 'kneel' ? (this.free >= 0 ? [0.3, 0.04, 0.5] : [0.24, 1.18, 0.16]) : [0.33, 1.42, 0.24], q = from(m, s * o[0], o[2]);
        if (m.pose !== 'stand') handTo(arm, v.set(q.x, y + o[1] + (m.pose === 'seized' ? Math.sin(this.buckT + i) * 0.05 * this.fight.buck : 0), q.z), DOWN_POLE[i], 1 - k);
      }
      if (k > 0) handTo(arm, h.body!.localToWorld(v.set(s * (0.05 + (1 - k) * 0.12) + pull, 0.94 + (1 - k) * 0.14 + pull * 0.5, -0.175)), BACK_POLE[i], k);
      fist(arm, 0.35 + this.fight.buck * 0.65);
    });
  }
  /** Not going quietly: twisting, bucking, and both feet. */
  private writhe(h: Human): void {
    const b = this.fight.buck, t = this.buckT, s = this.fight.side, m = this.m;
    if (this.zap > 0) { const j = (n: number): number => (Math.random() - 0.5) * n; h.body!.rotation.x += j(0.07) - (m.pose === 'prone' ? 0.05 : -0.1); h.head!.rotation.x += j(0.3); h.head!.rotation.z += j(0.25); for (const l of [h.leftLeg, h.rightLeg]) { l.rotation.x += j(0.3); lowOf(l).rotation.x += Math.abs(j(0.5)); } }
    if (b > 0.01) {
      h.body!.rotation.y += Math.sin(t) * 0.2 * b + s * 0.13 * b; h.body!.rotation.z += Math.sin(t * 0.8 + 1) * 0.07 * b;
      if (m.pose === 'prone') { h.body!.rotation.x -= Math.abs(Math.sin(t * 0.5)) * 0.1 * b; h.leftLeg.rotation.x += Math.sin(t * 0.9) * 0.28 * b; h.rightLeg.rotation.x -= Math.sin(t * 0.9) * 0.28 * b; lowOf(h.leftLeg).rotation.x += (0.5 + Math.sin(t * 0.9) * 0.5) * b; lowOf(h.rightLeg).rotation.x += (0.5 - Math.sin(t * 0.9) * 0.5) * b; } else if (m.pose === 'bonnet') h.body!.rotation.x -= (0.05 + Math.abs(Math.sin(t * 0.5)) * 0.12) * b; else if (m.pose !== 'kneel' && m.pose !== 'seat') { h.leftLeg.rotation.x += Math.sin(t * 0.7) * 0.2 * b; h.rightLeg.rotation.x -= Math.sin(t * 0.7) * 0.2 * b; }
      h.head!.rotation.y += Math.sin(t * 0.6) * 0.45 * b; h.head!.rotation.x -= 0.15 * b;
    }
    if (this.kicking > 0) { // a heel, backwards and hard
      const k = 1 - this.kicking / 0.42, wind = ease(k / 0.35) * (1 - ease((k - 0.35) / 0.15)), out = ease((k - 0.32) / 0.14) * (1 - ease((k - 0.62) / 0.38)), l = this.leg > 0 ? h.rightLeg : h.leftLeg, low = lowOf(l), front = m.pose === 'sit' || m.pose === 'seat';
      if (front) { l.rotation.x -= 0.35 * wind + 0.25 * out; low.rotation.x += 0.4 * wind - 1.35 * out; }
      else if (m.pose === 'prone') { l.rotation.x += 0.1 * out - 0.25 * wind; low.rotation.x += 1.9 * wind + 0.75 * out; h.body!.rotation.y += 0.15 * this.leg * out; }
      else { l.rotation.x += -0.55 * wind + 0.95 * out; low.rotation.x += 1.1 * wind + 0.15 * out; h.body!.rotation.x += (m.pose === 'bonnet' ? -0.05 : 0.18) * out; }
    }
  }
  /** After the player is drawn. */
  pose(dt: number): void {
    if (!this.live) return;
    const { a, b, m } = this;
    if (m.h !== this.host.me()) m.h = this.host.me();
    this.held = null; this.draw(m); this.draw(a); this.draw(b);
    this.cuffs.put(m.h, this.worn, this.clock, this.held);
    if (this.taser.visible) { const l = lowOf(b.h.rightArm); l.localToWorld(this.taser.position.copy(l.userData.knuckle as V3).multiplyScalar(1.08)); this.taser.position.y += 0.03; this.taser.rotation.set(0, b.yaw, 0); }
    this.sparks();
    const shell = this.car && this.rig ? (this.rig.group.userData.car as CarRig).shell : null;
    if (shell) shell.rotation.z = Math.sin(this.clock * 21) * 0.02 * this.rock * (this.own ? 0 : 1);
    this.film(dt);
  }
  private sparks(): void {
    const w = this.wires; w.visible = this.zap > 0;
    if (!w.visible) return;
    const p = w.geometry.getAttribute('position') as THREE.BufferAttribute, v = new THREE.Vector3(), q = new THREE.Vector3(), z = this.taser.position;
    for (let n = 0; n < 2; n++) { // two wires, each hanging a little, and the crackle where they end
      this.m.h.body!.localToWorld(v.set(n ? 0.09 : -0.07, 1.22, -0.1));
      for (let i = 0; i < 4; i++) for (const e of [0, 1]) { const k = (i + e) / 4; q.lerpVectors(z, v, k); q.y -= Math.sin(k * Math.PI) * 0.12; p.setXYZ((n * 4 + i) * 2 + e, q.x, q.y, q.z); }
      for (let i = 0; i < 2; i++) { const j = (): number => (Math.random() - 0.5) * 0.13; p.setXYZ(16 + (n * 2 + i) * 2, v.x, v.y, v.z); p.setXYZ(17 + (n * 2 + i) * 2, v.x + j(), v.y + Math.abs(j()), v.z + j()); }
    }
    p.needsUpdate = true;
  }

  // ---------- The camera ----------
  private cut(s: Shot): void {
    this.shot = s; this.cutT = 0; this.crowdT = 0; this.lift = 0; this.base = { x: this.m.x, z: this.m.z, yaw: s === 'walk' ? this.m.goal().yaw : this.m.yaw };
    if (this.way === 'curb' && this.lean && s !== 'walk' && this.i > 1 && this.i < this.beats.length - 4) this.base = { ...this.lean };
    let best = -1;
    for (const n of [1, -1]) {
      this.frame(n, this.cam, this.look);
      const y = this.host.ground(this.cam.x, this.cam.z), q = this.host.sight(this.look, this.cam) + (this.host.solid(this.cam.x, this.cam.z, 0.3) ? -0.5 : 0) + (y > this.cam.y - 0.12 ? -0.5 : 0) + (this.host.blocked(this.cam.x, this.cam.z, 0.3) ? -0.3 : 0) - this.inCar() - this.crowded() * 0.3 + (n > 0 === (s !== 'low') ? 0.01 : 0);
      if (q > best + 0.004) { best = q; this.mirror = n; }
    }
  }
  /** People between you and the camera, not counting anybody who is supposed to be there. */
  private crowded(): number {
    let n = 0;
    for (const k of [1, 0.8, 0.6, 0.4]) if (this.host.person(this.look.x + (this.cam.x - this.look.x) * k, this.look.z + (this.cam.z - this.look.z) * k)) n++;
    return n;
  }
  private lift = 0; private crowdT = 0; private crowd = false;
  /** How much of the view has a police car in it that nobody asked for. */
  private inCar(): number {
    if (!this.car || this.shot === 'door' || this.shot === 'window' || this.shot === 'burst') return 0;
    let n = 0;
    for (let k = 0; k <= 1; k += 0.2) { const q = local(this.car, { x: this.look.x + (this.cam.x - this.look.x) * k, z: this.look.z + (this.cam.z - this.look.z) * k }); if (Math.abs(q.r) < 1.3 && Math.abs(q.f) < 2.9) n += k > 0.7 ? 0.5 : 0.12; }
    return n;
  }
  /** Where the camera is for this shot, from one side or the other. */
  private frame(n: number, at: V3, look: V3): void {
    const b = this.base, y = this.host.ground(b.x, b.z), t = this.cutT;
    const put = (v: V3, r: number, u: number, f: number, o: Placed = b): void => { const q = from(o, r, f); v.set(q.x, y + u, q.z); };
    const m = this.m, c = this.car, hip = m.pose === 'prone' || m.pose === 'sit' ? 0.25 : m.pose === 'kneel' ? 0.75 : 1.05;
    switch (this.shot) {
      case 'wide': put(at, n * (3.1 - t * 0.1), 1.45, 2.6 - t * 0.12); put(look, 0, hip, 0, m); break;
      case 'slam': put(at, this.cheek * (2.7 - t * 0.1), 1.2, 0.75); put(look, 0, 1, 0.2, m); break;
      case 'low': put(at, n * 1.9, 0.42, 2.3 - t * 0.12); put(look, 0, Math.max(0.35, hip * 0.8), 0.1, m); break;
      case 'face': {
        const h = m.h.head!; h.getWorldPosition(look);
        if (m.pose === 'prone') put(at, -1.15 + t * 0.03, 0.26, 1.05); else if (m.pose === 'bonnet') put(at, this.cheek * 1.2, 1.36, 0.95 - t * 0.04); else put(at, n * 0.75, 0.62, 1.75 - t * 0.05);
        break;
      }
      case 'hands': case 'hands2': {
        const f = this.cheek > 0, w = wristOf(f ? m.h.rightArm : m.h.leftArm, new THREE.Vector3()), q = wristOf(f ? m.h.leftArm : m.h.rightArm, new THREE.Vector3()), two = this.shot === 'hands2';
        look.copy(w).lerp(q, two ? 0.5 : 0.1);
        if (m.pose === 'prone') { if (two) put(at, -0.68, 0.8 - t * 0.02, 0.12); else put(at, -0.8, 0.62 + t * 0.03, 0.02 - t * 0.04); } else if (m.pose === 'bonnet') put(at, this.cheek * (two ? 0.6 : 0.78), (two ? 1.8 : 1.6) - t * 0.03, two ? -0.02 : -0.15); else put(at, -0.7, 0.7 + t * 0.03, -0.6);
        break;
      }
      case 'top': if (m.pose === 'bonnet') { put(at, this.cheek * (2.5 - t * 0.06), 1.62, 1.1); put(look, 0, 0.98, 0.15, m); } else { put(at, -1.95 + t * 0.05, 1.35 - t * 0.06, 1.25); put(look, 0.1, 0.25, 0.1, m); } break;
      case 'front': put(at, n * 1.3, 1.1, 2.7 - t * 0.12); put(look, 0, hip + 0.05, 0, m); break;
      case 'over': put(at, n * 2.4, 1.05, 2.9 - t * 0.1); put(look, -n * 0.1, 0.62, 0.1); break;
      case 'walk': { const q = { x: m.x, z: m.z, yaw: b.yaw }; put(at, n * 3.1, 1.45, 1.5, q); put(look, 0, 1.05, 0, q); break; }
      case 'door': case 'window': case 'burst': if (c) {
        const s = this.side;
        if (this.shot === 'burst') { put(at, s * 5.4, 1.35, -3.4 + t * 0.2, c); put(look, 0, 0.75, 0, m); }
        else if (this.shot === 'door') { put(at, s * 3.4, 1.55, -3 + t * 0.06, c); put(look, s * 0.9, 0.98, -0.8, c); } else { put(at, s * (1.95 - t * 0.05), 1.34, -0.05 - t * 0.03, c); put(look, s * 0.4, 1.08, -1, c); }
        break;
      }
    }
  }
  private film(dt: number): void {
    this.cutT += dt;
    this.frame(this.mirror, this.cam, this.look);
    // Always somebody with a torch, and never pointing it where you would like
    const inside = this.shot === 'window', close = inside || /hands|face/.test(this.shot), lamp = this.host.torch;
    lamp.intensity = Math.max(inside ? 3 : /hands/.test(this.shot) ? 1.5 : 0, this.host.dusk() * (close ? 3.2 : 7));
    if (inside && this.car) { const q = from(this.car, this.side * 0.12, -0.45); lamp.pos.set(q.x, this.host.ground(this.car.x, this.car.z) + 1.42, q.z); }
    else lamp.pos.copy(this.look).lerp(this.cam, close ? 0.85 : 0.6).setY(this.cam.y + (close ? 0.35 : 0.9));
    // Somebody is holding this camera, and you are not making it easy
    const t = this.clock, w = 0.006 + this.fight.buck * 0.022 + (this.zap > 0 ? 0.02 : 0);
    const at = this.cam.clone(), look = this.look.clone();
    at.x += Math.sin(t * 1.7) * w; at.y += Math.sin(t * 2.3 + 1) * w; at.z += Math.cos(t * 1.9) * w;
    look.x += Math.sin(t * 7.1) * w * 0.7; look.y += Math.sin(t * 8.3) * w * 0.7;
    if ((this.crowdT -= dt) <= 0) { this.crowdT = 0.2; this.crowd = !/hands|window|face/.test(this.shot) && (this.crowded() > 0 || (this.shot === 'walk' && (this.host.blocked(this.cam.x, this.cam.z, 0.9) || this.host.sight(this.look, this.cam) < 0.97))); }
    this.lift += ((this.crowd ? 1 : 0) - this.lift) * Math.min(1, dt * 3); at.y += this.lift * 0.95; // over their heads
    const f = this.host.sight(this.look, at);
    if (f < 1) at.lerpVectors(this.look, at, Math.min(1, Math.max(f, 0.7 / Math.max(0.7, look.distanceTo(at)))));
    at.y = Math.max(at.y, this.host.ground(at.x, at.z) + 0.16);
    this.host.watch(at, look);
  }

  // ---------- On the run with them still on ----------
  /** Outside a scene: getting out of them, a tooth at a time. True when they come off. */
  wriggle(dt: number, o: { shim: boolean; near: boolean; moving: boolean }): boolean {
    if (this.live || !this.worn) return false;
    this.slip = Math.min(1, this.slip + slipRate(o) * (this.worn === 1 ? 2 : 1) * dt);
    if (this.slip < 1) return false;
    this.worn = 0; this.slip = 0; this.cuffs.put(this.host.me(), 0); playSfx('cuff');
    return true;
  }
  /** Hands behind your back, whatever the rest of you is doing. The figure has been put in its place already. */
  drag(me: Human): void {
    if (this.live || !this.worn) return;
    this.clock += 0.001;
    if (this.worn === 2) { me.group.updateMatrixWorld(true); const v = new THREE.Vector3(); [me.leftArm, me.rightArm].forEach((arm, i) => { handTo(arm, me.body!.localToWorld(v.set((i ? 1 : -1) * 0.05, 0.94, -0.175)), BACK_POLE[i]); fist(arm, 0.6); }); }
    this.cuffs.put(me, this.worn, performance.now() / 1000);
  }
  hud(): ArrestHud | null {
    if (this.live) return this.free >= 0 ? null : { grip: this.fight.grip, stun: this.fight.stun > 0, kick: this.fight.canKick, cuffs: this.worn, at: this.hold, slip: null };
    return this.worn === 2 ? { grip: 0, stun: false, kick: false, cuffs: this.worn, at: 'loose', slip: this.slip } : null;
  }
}
