import * as THREE from 'three';
import type { Human } from './humans';
import type { Solid } from './solids';

/**
 * Bodies with weight. Ten rigid parts, nine joints that bend only the way joints bend, and muscles that let go a little
 * at a time. A push goes in where it landed and everything after that is worked out as it happens: knees give, hands go
 * out for the ground, a car takes the legs first, and whatever is in the way (a kerb, a bench, a wall, a bonnet) is in
 * the way. The weights and the falls were matched against the same skeleton simulated in Unreal Engine 5.9.
 *
 * It is the method from Müller et al., "Detailed Rigid Body Simulation with Extended Position Based Dynamics" (2020):
 * very small steps, positions put right first, speeds read back from them. That cannot blow up, and it is cheap.
 */
export type Part = 'body' | 'head' | 'leftArm' | 'leftHand' | 'rightArm' | 'rightHand' | 'leftLeg' | 'leftFoot' | 'rightLeg' | 'rightFoot';
export const PARTS: Part[] = ['body', 'head', 'leftArm', 'leftHand', 'rightArm', 'rightHand', 'leftLeg', 'leftFoot', 'rightLeg', 'rightFoot'];
const N = 10, PAR = [-1, 0, 0, 2, 0, 4, 0, 6, 0, 8];
const KG = [36, 5, 2.4, 1.9, 2.4, 1.9, 8.5, 5, 8.5, 5];
export const WEIGHT = KG.reduce((a, b) => a + b, 0);
/** Width, height and depth of each part: how hard it is to turn. */
const SIZE = [[0.27, 0.52, 0.17], [0.15, 0.22, 0.18], [0.09, 0.26, 0.09], [0.08, 0.34, 0.08], [0.09, 0.26, 0.09], [0.08, 0.34, 0.08], [0.14, 0.38, 0.14], [0.11, 0.44, 0.14], [0.14, 0.38, 0.14], [0.11, 0.44, 0.14]];
/** Newton metres each joint can manage when they are well. */
const MIGHT = [0, 22, 46, 26, 46, 26, 150, 120, 150, 120];
/** What is left once nobody is using them: tendons and clothes. */
const DRAG = [0, 1.6, 1.3, 0.6, 1.3, 0.6, 4.2, 2.2, 4.2, 2.2];
const G = 9.81, STEP = 1 / 480;

/** A moving or parked car, as something to be hit by. */
export interface Hull { x: number; y: number; z: number; yaw: number; len: number; wide: number; kind: 'low' | 'sport' | 'tall' | 'box'; vx: number; vz: number; id?: unknown }
/** The shape of a car from the side, nose first: how far along (1 front, -1 back) and how high. */
const SIDE: Record<Hull['kind'], [number, number][]> = {
  low: [[1, 0.62], [0.95, 0.84], [0.8, 0.97], [0.4, 1.11], [0.1, 1.62], [-0.4, 1.63], [-0.6, 1.27], [-0.95, 1.12], [-1, 0.9]],
  sport: [[1, 0.5], [0.92, 0.68], [0.5, 0.94], [0.25, 1.06], [0, 1.37], [-0.4, 1.36], [-0.62, 1.11], [-0.96, 1.07], [-1, 0.85]],
  tall: [[1, 0.82], [0.92, 1.1], [0.5, 1.28], [0.12, 1.94], [-0.82, 1.98], [-0.96, 1.4], [-1, 1.1]],
  box: [[1, 1.0], [0.93, 1.45], [0.82, 2.4], [-1, 2.5]],
};

/** What bodies need to know about the place they are in. */
export interface Grounds {
  /** Open ground under a point, ignoring anything built on it. Null is water. */
  base: (x: number, z: number) => number | null;
  /** Everything solid near here. */
  near: (x: number, z: number, r: number, out: Solid[]) => void;
  cars: (x: number, z: number, r: number, out: Hull[]) => void;
}

/** How somebody goes: worked out from what happened to them, then lived through by the muscles. */
export interface Way {
  /** How much of their own weight they can still carry (0 to 1), for how long, and how long that takes to go. */
  carry: number; hold: number; fade: number;
  /** Strength in the joints, when it starts to go, and how long that takes. */
  tone: number; limp: number; ebb: number;
  /** Where the hand goes. */
  wound?: Part;
  /** Hands out for the ground, 0 to 1. */
  brace: number;
  /** Staggering this way (world yaw) at this many metres a second while they can. */
  yaw: number; stumble: number;
  /** Seconds of moving about on the ground afterwards. */
  writhe: number;
  /** A leg that will not take weight. */
  lame?: 'left' | 'right';
  /** Out cold on their feet: arms locked where they were. */
  stiff?: boolean;
}

interface Ball { b: number; x: number; y: number; z: number; r: number; foot: boolean }

// Results of the little sums below, so that nothing has to be allocated
let ox = 0, oy = 0, oz = 0;
function turn(q: Float64Array, o: number, x: number, y: number, z: number): void {
  const a = q[o], b = q[o + 1], c = q[o + 2], w = q[o + 3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  ox = x + w * tx + b * tz - c * ty; oy = y + w * ty + c * tx - a * tz; oz = z + w * tz + a * ty - b * tx;
}
function unturn(q: Float64Array, o: number, x: number, y: number, z: number): void {
  const a = -q[o], b = -q[o + 1], c = -q[o + 2], w = q[o + 3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  ox = x + w * tx + b * tz - c * ty; oy = y + w * ty + c * tx - a * tz; oz = z + w * tz + a * ty - b * tx;
}
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const smooth = (v: number): number => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };
const QT = new THREE.Quaternion(), QU = new THREE.Quaternion(), QG = new THREE.Quaternion(), VT = new THREE.Vector3(), VU = new THREE.Vector3(), EU = new THREE.Euler();
const lowOf = (m: THREE.Object3D): THREE.Object3D => m.userData.lower as THREE.Object3D;
/** The ten bones in the order everything here uses. */
export function bonesOf(h: Human): THREE.Object3D[] { return [h.body!, h.head!, h.leftArm, lowOf(h.leftArm), h.rightArm, lowOf(h.rightArm), h.leftLeg, lowOf(h.leftLeg), h.rightLeg, lowOf(h.rightLeg)]; }
const PALM = [0.012, -0.31, 0.04];
const ORIGIN = new THREE.Vector3();
/** Where the figure stands in the world. Rooms are only ever moved, never turned. */
const stands = (g: THREE.Object3D): THREE.Vector3 => { ORIGIN.copy(g.position); for (let p = g.parent; p; p = p.parent) ORIGIN.add(p.position); return ORIGIN; };

export class Doll {
  private x = new Float64Array(N * 3); private xp = new Float64Array(N * 3); private v = new Float64Array(N * 3);
  private q = new Float64Array(N * 4); private qp = new Float64Array(N * 4); private w = new Float64Array(N * 3);
  private ii = new Float64Array(N * 3);
  /** Centre of each part from its own joint, and each joint from the middle of the part above. */
  private com = new Float64Array(N * 3); private at = new Float64Array(N * 3);
  /** Where the muscles are trying to put each joint. */
  private aim = new Float64Array(N * 4); private pull = new Float64Array(N);
  /** Joints pressed against how far they will go: ligaments do not bounce. */
  private tight = new Uint8Array(N);
  /** Parts pressed against something. People are soft: they do not roll far. */
  private lies = new Uint8Array(N);
  private balls: Ball[] = [];
  private pairs: [number, number, number][] = [];
  private under = new Float64Array(0); // open ground under each ball: height, slope x, slope z, x, z
  private solids: Solid[] = []; private hulls: Hull[] = [];
  private scale: number;
  private left = 0;
  t = 0;
  /** Lying there, and for how long. */
  down = 0;
  asleep = false;
  private still = 0;
  private phase = Math.random() * 6;
  private twitch = 1.6 + Math.random() * 3;
  /** Which of the two is the good knee, and other small differences between one person and the next. */
  private side = Math.random() < 0.5 ? -1 : 1;
  /** Metres per second at which something last met something, and which part it was. Read and cleared by whoever makes the noise. */
  hit = 0; hitPart = 0; hitCar = false;
  wet = false;
  /** Hit something hard enough to end it, whatever they had been doing. */
  worst = 0;
  private lead = 0; private flung = false;

  constructor(readonly h: Human, public way: Way, vx = 0, vy = 0, vz = 0) {
    const root = h.body!.parent!.parent ?? h.group; // Figure sits inside the scaled root
    this.scale = root === h.group ? h.body!.parent!.scale.x : root.scale.x;
    const s = this.scale, B = bonesOf(h), J = B.map((b) => b.position.clone());
    J[0].set(0, 0, 0);
    // Middles
    const mid: number[][] = [[0, 1.17, 0], [0, 0.115, 0.02], [], [0.006, -0.16, 0.02], [], [-0.006, -0.16, 0.02], [], [0, -0.215, 0.012], [], [0, -0.215, 0.012]];
    for (const b of [2, 4, 6, 8]) mid[b] = J[b + 1].toArray().map((c) => c * 0.46);
    for (let b = 0; b < N; b++) {
      const m = KG[b], [sx, sy, sz] = SIZE[b], thin = b > 1 ? 1.7 : 1.15; // thin parts turn a touch slower, which keeps light arms steady on a heavy body
      this.ii.set([12 / (m * thin * (sy * sy + sz * sz)), 12 / (m * thin * (sx * sx + sz * sz)) / (b > 1 ? 2.2 : 1), 12 / (m * thin * (sx * sx + sy * sy))], b * 3);
      this.com.set(mid[b].map((c) => c * s), b * 3);
      if (b) this.at.set([0, 1, 2].map((k) => (J[b].getComponent(k) - mid[PAR[b]][k]) * s), b * 3);
      this.aim[b * 4 + 3] = 1;
    }
    const ball = (b: number, x: number, y: number, z: number, r: number, foot = false): void => { this.balls.push({ b, x: (x - mid[b][0]) * s, y: (y - mid[b][1]) * s, z: (z - mid[b][2]) * s, r: r * s, foot }); };
    for (const k of [-1, 1]) { ball(0, k * 0.105, 1.31, -0.005, 0.112); ball(0, k * 0.088, 0.97, -0.012, 0.118); }
    ball(0, 0, 1.13, 0.012, 0.112);
    ball(1, 0, 0.125, 0.02, 0.1);
    for (const b of [2, 4]) { ball(b, J[b + 1].x, J[b + 1].y, J[b + 1].z, 0.046); ball(b + 1, PALM[0] * (b === 2 ? -1 : 1), PALM[1], PALM[2], 0.042); }
    for (const b of [6, 8]) {
      const kx = J[b].x + J[b + 1].x, ky = J[b].y + J[b + 1].y, kz = J[b].z + J[b + 1].z;
      ball(b, J[b + 1].x, J[b + 1].y, J[b + 1].z, 0.062); ball(b + 1, kx * 0.06 / Math.abs(kx || 1), 0.055 - ky, -0.045 - kz, 0.052, true); ball(b + 1, kx * 0.1 / Math.abs(kx || 1), 0.045 - ky, 0.13 - kz, 0.042, true);
    }
    this.under = new Float64Array(this.balls.length * 5);
    // 0,2 chest 1,3 hips 4 belly 5 head | 6 elbow 7 hand | 8 9 | 10 knee 11 heel 12 toe | 13 14 15
    const rest = this.balls.map((b) => { let k = b.b, x = b.x + mid[k][0] * s, y = b.y + mid[k][1] * s, z = b.z + mid[k][2] * s; while (k >= 0) { x += J[k].x * s; y += J[k].y * s; z += J[k].z * s; k = PAR[k]; } return [x, y, z]; });
    const pair = (a: number, b: number): void => { const A = rest[a], C = rest[b]; this.pairs.push([a, b, Math.min(this.balls[a].r + this.balls[b].r, Math.hypot(A[0] - C[0], A[1] - C[1], A[2] - C[2]) * 0.96)]); };
    for (const a of [6, 7, 8, 9]) for (const b of [0, 1, 2, 3, 4, 5]) pair(a, b);
    pair(10, 13); pair(11, 14); pair(12, 15); pair(11, 15); pair(12, 14); pair(7, 9); pair(10, 0); pair(13, 2); pair(10, 4); pair(13, 4); pair(10, 5); pair(13, 5);
    this.read();
    for (let b = 0; b < N; b++) { this.v[b * 3] = vx; this.v[b * 3 + 1] = vy; this.v[b * 3 + 2] = vz; }
  }

  /** Takes up exactly the pose the figure is in now. */
  private read(): void {
    const g = this.h.group, s = this.scale, B = bonesOf(this.h), O: THREE.Vector3[] = [], R: THREE.Quaternion[] = [], home = stands(g).clone();
    for (let b = 0; b < N; b++) {
      const p = PAR[b], q = p < 0 ? g.quaternion.clone() : R[p].clone(), o = VT.copy(B[b].position).multiplyScalar(s).applyQuaternion(q).add(p < 0 ? home : O[p]).clone();
      R[b] = q.multiply(B[b].quaternion); O[b] = o;
      VU.fromArray(this.com, b * 3).applyQuaternion(R[b]).add(o);
      this.x.set([VU.x, VU.y, VU.z], b * 3); this.q.set([R[b].x, R[b].y, R[b].z, R[b].w], b * 4);
    }
  }
  /** Puts the figure in the shape the body is in. The figure itself can be standing anywhere. */
  write(): void {
    const g = this.h.group, B = bonesOf(this.h);
    QG.copy(g.quaternion).invert();
    for (let b = N - 1; b >= 0; b--) {
      const p = PAR[b]; QT.fromArray(this.q, b * 4);
      if (p < 0) B[b].quaternion.copy(QG).multiply(QT);
      else B[b].quaternion.copy(QU.fromArray(this.q, p * 4).invert().multiply(QT));
    }
    turn(this.q, 0, -this.com[0], -this.com[1], -this.com[2]);
    B[0].position.set(this.x[0] + ox, this.x[1] + oy, this.x[2] + oz).sub(stands(g)).applyQuaternion(QG).divideScalar(this.scale);
  }

  // ---------------------------------------------------------------- What anybody else might want to know
  /** Middle of the hips, in the world. */
  hips(out: THREE.Vector3): THREE.Vector3 { turn(this.q, 0, -this.com[0], 0.95 * this.scale - this.com[1], -this.com[2]); return out.set(this.x[0] + ox, this.x[1] + oy, this.x[2] + oz); }
  spot(part: number, out: THREE.Vector3): THREE.Vector3 { return out.set(this.x[part * 3], this.x[part * 3 + 1], this.x[part * 3 + 2]); }
  speed(): number { return Math.hypot(this.v[0], this.v[1], this.v[2]); }
  velocity(out: THREE.Vector3): THREE.Vector3 { return out.set(this.v[0], this.v[1], this.v[2]); }
  /** 1 upright, 0 flat, -1 on their head. */
  get upright(): number { turn(this.q, 0, 0, 1, 0); return oy; }
  get faceUp(): boolean { turn(this.q, 0, 0, 0, 1); return oy > 0; }
  /** The way they will be looking once they are back on their feet. */
  heading(): number {
    turn(this.q, 0, 0, 1, 0); const x = ox, z = oz, up = this.faceUp;
    if (Math.hypot(x, z) < 0.2) { turn(this.q, 0, 0, 0, 1); return Math.atan2(ox, oz); }
    return up ? Math.atan2(-x, -z) : Math.atan2(x, z);
  }
  /** Lying, and finished moving about. */
  get settled(): boolean { return this.asleep || this.down > 0.5; }

  // ---------------------------------------------------------------- Pushing them about
  /** A blow to one part, in newton seconds (kilos times metres a second), at a point if it matters where. */
  knock(part: number, jx: number, jy: number, jz: number, px?: number, py?: number, pz?: number): void {
    const o = part * 3, m = 1 / KG[part];
    this.asleep = false; this.still = 0;
    this.v[o] += jx * m; this.v[o + 1] += jy * m; this.v[o + 2] += jz * m;
    if (px === undefined) return;
    const rx = px - this.x[o], ry = py! - this.x[o + 1], rz = pz! - this.x[o + 2];
    this.inv(part, ry * jz - rz * jy, rz * jx - rx * jz, rx * jy - ry * jx);
    this.w[o] += ox; this.w[o + 1] += oy; this.w[o + 2] += oz;
  }
  /** Everything at once: a blast, or the car stopping without them. */
  heave(vx: number, vy: number, vz: number, spin = 0): void {
    this.asleep = false; this.still = 0;
    for (let b = 0; b < N; b++) { this.v[b * 3] += vx; this.v[b * 3 + 1] += vy; this.v[b * 3 + 2] += vz; this.w[b * 3] += (Math.random() - 0.5) * spin; this.w[b * 3 + 2] += (Math.random() - 0.5) * spin; }
  }
  wake(): void { this.asleep = false; this.still = 0; }
  /** The last of it. */
  die(): void { this.way = { ...this.way, writhe: 0, carry: 0, tone: Math.min(this.way.tone, 0.25), limp: this.t, ebb: 0.9 }; this.wake(); }

  private inv(b: number, x: number, y: number, z: number): void {
    unturn(this.q, b * 4, x, y, z);
    const o = b * 3; turn(this.q, b * 4, ox * this.ii[o], oy * this.ii[o + 1], oz * this.ii[o + 2]);
  }
  /** How easily part b moves along n when pushed at r from its middle. */
  private ease(b: number, rx: number, ry: number, rz: number, nx: number, ny: number, nz: number): number {
    unturn(this.q, b * 4, ry * nz - rz * ny, rz * nx - rx * nz, rx * ny - ry * nx);
    const o = b * 3; return 1 / KG[b] + ox * ox * this.ii[o] + oy * oy * this.ii[o + 1] + oz * oz * this.ii[o + 2];
  }
  private roll(b: number, x: number, y: number, z: number): void {
    const q = this.q, o = b * 4, a = q[o], c = q[o + 1], d = q[o + 2], w = q[o + 3];
    x *= 0.5; y *= 0.5; z *= 0.5;
    const A = a + x * w + y * d - z * c, C = c + y * w + z * a - x * d, D = d + z * w + x * c - y * a, W = w - x * a - y * c - z * d, l = 1 / Math.sqrt(A * A + C * C + D * D + W * W);
    q[o] = A * l; q[o + 1] = C * l; q[o + 2] = D * l; q[o + 3] = W * l;
  }
  private shove(b: number, rx: number, ry: number, rz: number, px: number, py: number, pz: number): void {
    const o = b * 3, m = 1 / KG[b];
    this.x[o] += px * m; this.x[o + 1] += py * m; this.x[o + 2] += pz * m;
    this.inv(b, ry * pz - rz * py, rz * px - rx * pz, rx * py - ry * px);
    this.roll(b, ox, oy, oz);
  }
  /** Turns part b by `angle` about a unit axis, and the part above it back by its share. */
  private twist(b: number, nx: number, ny: number, nz: number, angle: number): void {
    const p = PAR[b];
    this.inv(p, nx, ny, nz); const px = ox, py = oy, pz = oz, wp = px * nx + py * ny + pz * nz;
    this.inv(b, nx, ny, nz); const cx = ox, cy = oy, cz = oz, wb = cx * nx + cy * ny + cz * nz, l = angle / (wp + wb);
    this.roll(b, cx * l, cy * l, cz * l); this.roll(p, -px * l, -py * l, -pz * l);
  }

  // ---------------------------------------------------------------- Joints
  private joint(b: number): void {
    const p = PAR[b], o = b * 3, u = p * 3;
    turn(this.q, p * 4, this.at[o], this.at[o + 1], this.at[o + 2]); const ax = ox, ay = oy, az = oz;
    turn(this.q, b * 4, -this.com[o], -this.com[o + 1], -this.com[o + 2]); const bx = ox, by = oy, bz = oz;
    const dx = this.x[o] + bx - this.x[u] - ax, dy = this.x[o + 1] + by - this.x[u + 1] - ay, dz = this.x[o + 2] + bz - this.x[u + 2] - az, c = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (c < 1e-7) return;
    const nx = dx / c, ny = dy / c, nz = dz / c, l = c / (this.ease(p, ax, ay, az, nx, ny, nz) + this.ease(b, bx, by, bz, nx, ny, nz));
    this.shove(p, ax, ay, az, nx * l, ny * l, nz * l); this.shove(b, bx, by, bz, -nx * l, -ny * l, -nz * l);
  }
  /** Elbows and knees: one way only, and only so far. */
  private hinge(b: number, lo: number, hi: number): void {
    const p = PAR[b] * 4, c = b * 4;
    turn(this.q, p, 1, 0, 0); let ax = ox, ay = oy, az = oz;
    turn(this.q, c, 1, 0, 0);
    let nx = oy * az - oz * ay, ny = oz * ax - ox * az, nz = ox * ay - oy * ax; const s = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (s > 1e-6) { nx /= s; ny /= s; nz /= s; this.twist(b, nx, ny, nz, Math.min(s, 1)); }
    turn(this.q, p, 1, 0, 0); ax = ox; ay = oy; az = oz;
    turn(this.q, p, 0, 1, 0); const ux = ox, uy = oy, uz = oz;
    turn(this.q, c, 0, 1, 0);
    let a = Math.atan2((uy * oz - uz * oy) * ax + (uz * ox - ux * oz) * ay + (ux * oy - uy * ox) * az, ux * ox + uy * oy + uz * oz);
    const mid = (lo + hi) / 2; if (a < mid - Math.PI) a += Math.PI * 2; else if (a > mid + Math.PI) a -= Math.PI * 2;
    const d = a < lo ? lo - a : a > hi ? hi - a : 0;
    if (d) { this.twist(b, ax, ay, az, clamp(d, -0.06, 0.06)); this.tight[b] = 1; }
  }
  /** Hips, shoulders and the neck: forward and back, out to the side, and round. `up` is 1 for the neck. */
  private socket(b: number, up: number, a0: number, a1: number, s0: number, s1: number, tw: number): void {
    const p = PAR[b] * 4, c = b * 4;
    turn(this.q, c, 0, up, 0); const wx = ox, wy = oy, wz = oz;
    unturn(this.q, p, wx, wy, wz); let dx = ox, dy = oy, dz = oz;
    const a = Math.atan2(up * dz, up * dy), s = Math.asin(clamp(dx, -1, 1)), flat = Math.abs(dx) > 0.93, A = flat ? a : clamp(a, a0, a1), S = clamp(s, s0, s1);
    if (A !== a || S !== s) {
      this.tight[b] = 1;
      const cs = Math.cos(S), tx = Math.sin(S), ty = up * Math.cos(A) * cs, tz = up * Math.sin(A) * cs;
      let nx = dy * tz - dz * ty, ny = dz * tx - dx * tz, nz = dx * ty - dy * tx; const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (l > 1e-6) { nx /= l; ny /= l; nz /= l; turn(this.q, p, nx, ny, nz); this.twist(b, ox, oy, oz, Math.min(0.035, Math.atan2(l, dx * tx + dy * ty + dz * tz))); }
      turn(this.q, c, 0, up, 0); unturn(this.q, p, ox, oy, oz); dx = ox; dy = oy; dz = oz;
    }
    // What is left after swinging the limb straight there is the turn about its own length
    const q = this.q, px = -q[p], py = -q[p + 1], pz = -q[p + 2], pw = q[p + 3], cx = q[c], cy = q[c + 1], cz = q[c + 2], cw = q[c + 3];
    const rx = pw * cx + px * cw + py * cz - pz * cy, ry = pw * cy - px * cz + py * cw + pz * cx, rz = pw * cz + px * cy - py * cx + pz * cw, rw = pw * cw - px * cx - py * cy - pz * cz;
    // shortest arc from (0,up,0) to d
    let sw = 1 + up * dy, sx = up * dz, sz = -up * dx; if (sw < 0.12) return; const sure = clamp((sw - 0.12) * 3, 0, 1); const sl = 1 / Math.sqrt(sw * sw + sx * sx + sz * sz); sw *= sl; sx *= sl; sz *= sl;
    const ty = sw * ry - sz * rx + sx * rz, t0 = sw * rw + sx * rx + sz * rz; // y and w of inverse(swing) * relative
    let t = 2 * Math.atan2(ty, t0); if (t > Math.PI) t -= Math.PI * 2; else if (t < -Math.PI) t += Math.PI * 2;
    const e = t > tw ? tw - t : t < -tw ? -tw - t : 0;
    if (e) { this.tight[b] = 1; turn(this.q, c, 0, 1, 0); this.twist(b, ox, oy, oz, clamp(e, -0.02, 0.02) * sure); }
  }
  /** Muscle, then the slack that is always there. */
  private motor(b: number, h: number): void {
    const p = PAR[b], o = b * 3, u = p * 3, w = this.w, power = this.pull[b];
    let dx = w[u] - w[o], dy = w[u + 1] - w[o + 1], dz = w[u + 2] - w[o + 2];
    const push = (cap: number): void => {
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz); if (l < 1e-5) return;
      const nx = dx / l, ny = dy / l, nz = dz / l;
      this.inv(p, nx, ny, nz); const px = ox, py = oy, pz = oz;
      this.inv(b, nx, ny, nz); const cx = ox, cy = oy, cz = oz, k = Math.min(cap * h, l / (px * nx + py * ny + pz * nz + cx * nx + cy * ny + cz * nz));
      w[o] += cx * k; w[o + 1] += cy * k; w[o + 2] += cz * k; w[u] -= px * k; w[u + 1] -= py * k; w[u + 2] -= pz * k;
    };
    if (power > 0.01) {
      QT.fromArray(this.q, p * 4); QU.fromArray(this.aim, b * 4); QT.multiply(QU); QU.fromArray(this.q, b * 4).invert(); QT.multiply(QU);
      const s = (QT.w < 0 ? -2 : 2) * 11;
      dx += QT.x * s; dy += QT.y * s; dz += QT.z * s;
      push(power);
      dx = w[u] - w[o]; dy = w[u + 1] - w[o + 1]; dz = w[u + 2] - w[o + 2];
    }
    push(this.tight[b] ? DRAG[b] * 7 + 4 : DRAG[b]);
  }

  // ---------------------------------------------------------------- Meeting the world
  /** One ball has gone `deep` into something facing (nx, ny, nz) that is moving at (sx, sz). */
  private touch(k: Ball, lx: number, ly: number, lz: number, nx: number, ny: number, nz: number, deep: number, sx: number, sz: number, mu: number, h: number, car: boolean): void {
    const b = k.b, o = b * 3;
    turn(this.qp, b * 4, k.x, k.y, k.z);
    const mx = this.x[o] + lx - this.xp[o] - ox - sx * h, my = this.x[o + 1] + ly - this.xp[o + 1] - oy, mz = this.x[o + 2] + lz - this.xp[o + 2] - oz - sz * h;
    const into = -(mx * nx + my * ny + mz * nz), d = Math.min(deep, Math.max(0, into) + (car ? 0.3 : 1.4) * h);
    if (d <= 0) return;
    const sp = into / h; if (sp > this.hit) { this.hit = sp; this.hitPart = b; this.hitCar = car; } if (sp > this.worst && b < 2) this.worst = sp;
    if (!car) this.lies[b] = 1;
    const rx = lx - nx * k.r, ry = ly - ny * k.r, rz = lz - nz * k.r;
    this.shove(b, rx, ry, rz, ...this.scaled(nx, ny, nz, d / this.ease(b, rx, ry, rz, nx, ny, nz)));
    let tx = mx + into * nx, ty = my + into * ny, tz = mz + into * nz; const m = Math.sqrt(tx * tx + ty * ty + tz * tz);
    if (m < 1e-9) return;
    tx /= m; ty /= m; tz /= m;
    const f = m < mu * 1.25 * d ? m : Math.min(m, mu * d);
    this.shove(b, rx, ry, rz, ...this.scaled(tx, ty, tz, -f / this.ease(b, rx, ry, rz, tx, ty, tz)));
  }
  private trio: [number, number, number] = [0, 0, 0];
  private scaled(x: number, y: number, z: number, k: number): [number, number, number] { this.trio[0] = x * k; this.trio[1] = y * k; this.trio[2] = z * k; return this.trio; }

  private world(h: number, back: number): void {
    for (let i = 0; i < this.balls.length; i++) {
      const k = this.balls[i], o = k.b * 3;
      const spot = (): void => { turn(this.q, k.b * 4, k.x, k.y, k.z); lx = ox; ly = oy; lz = oz; x = this.x[o] + ox; y = this.x[o + 1] + oy; z = this.x[o + 2] + oz; };
      let lx = 0, ly = 0, lz = 0, x = 0, y = 0, z = 0; spot();
      const slip = k.foot && this.lead > 0.05 ? 0.3 : 0.72, r = k.r, U = i * 5;
      const g = this.under[U] + this.under[U + 1] * (x - this.under[U + 3]) + this.under[U + 2] * (z - this.under[U + 4]);
      if (y - r < g) {
        const sx = -this.under[U + 1], sz = -this.under[U + 2], l = 1 / Math.sqrt(1 + sx * sx + sz * sz);
        this.touch(k, lx, ly, lz, sx * l, l, sz * l, (g + r - y) * l, 0, 0, slip, h, false); spot();
      }
      for (const s of this.solids) {
        if (y - r > s.y1 || y + r < s.y0) continue;
        const dx = x - s.x, dz = z - s.z;
        if (s.y1 - s.y0 <= 0.02) { // a flat thing to lie on
          const a = Math.abs(dx * s.c - dz * s.s), b = Math.abs(dx * s.s + dz * s.c);
          if ((s.round ? (dx / s.hw) ** 2 + (dz / s.hd) ** 2 < 1 : a < s.hw && b < s.hd) && y > s.y1 - 0.12) { this.touch(k, lx, ly, lz, 0, 1, 0, s.y1 + r - y, 0, 0, slip, h, false); spot(); }
          continue;
        }
        let nx = 0, ny = 0, nz = 0, deep = 0;
        const top = s.y1 - y;
        if (s.round) {
          const R = (s.hw + s.hd) / 2, d = Math.sqrt(dx * dx + dz * dz), e = d - R;
          if (e > r) continue;
          const ey = y > s.y1 ? y - s.y1 : y < s.y0 ? y - s.y0 : 0, ex = Math.max(0, e), l = Math.sqrt(ex * ex + ey * ey), ux = dx / (d || 1), uz = dz / (d || 1);
          if (l > r) continue;
          if (l > 1e-5) { nx = (ux * ex) / l; nz = (uz * ex) / l; ny = ey / l; deep = r - l; } else if (top < Math.min(0.4, -e)) { ny = 1; deep = top + r; } else { nx = ux; nz = uz; deep = r - e; }
        } else {
          const a = dx * s.c - dz * s.s, b = dx * s.s + dz * s.c, A = Math.abs(a) - s.hw, B = Math.abs(b) - s.hd;
          if (A > r || B > r) continue;
          const ea = A > 0 ? Math.sign(a) * A : 0, eb = B > 0 ? Math.sign(b) * B : 0, ey = y > s.y1 ? y - s.y1 : y < s.y0 ? y - s.y0 : 0, l = Math.sqrt(ea * ea + eb * eb + ey * ey);
          if (l > r) continue;
          let na = 0, nb = 0;
          if (l > 1e-5) { na = ea / l; nb = eb / l; ny = ey / l; deep = r - l; } else if (top < Math.min(0.4, -A, -B) || top < 0.12) { ny = 1; deep = top + r; } else if (A > B) { na = Math.sign(a); deep = r - A; } else { nb = Math.sign(b); deep = r - B; }
          nx = na * s.c + nb * s.s; nz = -na * s.s + nb * s.c;
        }
        this.touch(k, lx, ly, lz, nx, ny, nz, deep, 0, 0, slip, h, false); spot();
      }
      for (const c of this.hulls) {
        const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw), dx = x - (c.x - c.vx * back), dz = z - (c.z - c.vz * back), along = dx * sn + dz * cs, side = dx * cs - dz * sn, L = c.len / 2, W = c.wide / 2;
        if (Math.abs(along) > L + r || Math.abs(side) > W + r) continue;
        const P = SIDE[c.kind], f = clamp(along / L, -1, 1); let i0 = 0; while (i0 < P.length - 2 && P[i0 + 1][0] > f) i0++;
        const [f0, h0] = P[i0], [f1, h1] = P[i0 + 1], hy = c.y + h0 + ((f - f0) / (f1 - f0 || 1)) * (h1 - h0), rise = (h1 - h0) / ((f1 - f0) * L || 1), nl = 1 / Math.sqrt(1 + rise * rise), up = (hy - y) * nl + r;
        if (up <= 0) continue;
        const fast = Math.hypot(c.vx, c.vz), front = L + r - along, rear = L + r + along, flank = W + r - Math.abs(side);
        if (y - c.y < 0.3 && fast > 2.5 && Math.min(front, rear) > 0.3) { this.wheels = Math.max(this.wheels, fast); continue; } // gone under it
        let nx: number, ny = 0, nz: number, deep: number;
        if (up < front && up < rear && up < flank) { ny = nl; nx = -rise * nl * sn; nz = -rise * nl * cs; deep = up; }
        else if (flank < front && flank < rear) { const g2 = Math.sign(side) || 1; nx = cs * g2; nz = -sn * g2; deep = flank; }
        else { const g2 = front < rear ? 1 : -1; nx = sn * g2; nz = cs * g2; deep = Math.min(front, rear); }
        if (fast > 2) { this.flung = true; this.struck = c.id ?? c; }
        this.touch(k, lx, ly, lz, nx, ny, nz, deep, c.vx, c.vz, ny > 0.3 ? 0.35 : 0.5, h, true); spot();
      }
    }
  }
  /** Speed of a car that has gone over them since this was last read, and the last thing that hit them. */
  wheels = 0; struck: unknown = null;

  private itself(): void {
    for (const [a, b, r] of this.pairs) {
      const A = this.balls[a], B = this.balls[b], u = A.b * 3, o = B.b * 3;
      turn(this.q, A.b * 4, A.x, A.y, A.z); const ax = ox, ay = oy, az = oz;
      turn(this.q, B.b * 4, B.x, B.y, B.z);
      const dx = this.x[o] + ox - this.x[u] - ax, dy = this.x[o + 1] + oy - this.x[u + 1] - ay, dz = this.x[o + 2] + oz - this.x[u + 2] - az, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= r * r || d2 < 1e-8) continue;
      const bx = ox, by = oy, bz = oz, d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, l = (Math.min(r - d, 0.0025)) / (this.ease(A.b, ax, ay, az, nx, ny, nz) + this.ease(B.b, bx, by, bz, nx, ny, nz));
      this.shove(A.b, ax, ay, az, -nx * l, -ny * l, -nz * l); this.shove(B.b, bx, by, bz, nx * l, ny * l, nz * l);
    }
  }

  // ---------------------------------------------------------------- What they are trying to do about it
  private want(b: number, x: number, y = 0, z = 0): void { QT.setFromEuler(EU.set(x, y, z)); this.aim.set([QT.x, QT.y, QT.z, QT.w], b * 4); }
  private mind(dt: number, air: number): void {
    const W = this.way, t = this.t, at = this.hips(VT), hipY = at.y - this.floorAt(4, at.x, at.y, at.z);
    turn(this.q, 0, 0, 1, 0); const ux = ox, uy = oy, uz = oz;
    turn(this.q, 0, 0, 0, 1); const fx = ox, fy = oy, fz = oz;
    // Which way they are going over, as they feel it: ahead of them, and to their right
    const l = Math.hypot(fx, fz) || 1, ahead = (ux * fx + uz * fz) / l, across = (ux * fz - uz * fx) / l;
    const standing = uy > 0.55 && hipY > 0.42 && air < 0.35;
    const carry = standing ? W.carry * (1 - smooth((t - W.hold) / Math.max(0.05, W.fade))) : 0;
    this.lead += (carry - this.lead) * Math.min(1, dt * 14);
    const low = hipY < 0.34 && Math.abs(uy) < 0.72, slow = this.speed() < 0.9;
    this.down = low && slow ? this.down + dt : low ? this.down : 0;
    const alive = W.tone * (1 - smooth((t - W.limp) / Math.max(0.05, W.ebb)));
    const hurt = this.down > 0.35 ? clamp((W.writhe - this.down) / Math.min(3, W.writhe || 1), 0, 1) : 0;
    let tone = Math.max(alive, hurt * 0.3);
    if (this.flung && air > 0.3) tone = Math.max(tone * 0.6, Math.min(W.tone, 0.16));
    // The body lets go one last time
    this.twitch -= this.down > 0 ? dt : 0;
    const jolt = this.twitch < 0 && this.twitch > -0.22 && W.tone > 0.05 && !hurt && this.down < 9 ? 0.16 : 0; if (this.twitch < -0.22) this.twitch = this.down < 5 ? 1 + Math.random() * 2.4 : 99;
    for (let b = 1; b < N; b++) this.pull[b] = (jolt > tone ? (b > 5 ? 0.09 : 0.02) : tone) * MIGHT[b] * (uy < 0.45 && b > 5 ? 0.45 : 1);
    if (W.lame) { const b = W.lame === 'left' ? 6 : 8; this.pull[b] *= 0.12; this.pull[b + 1] *= 0.05; }
    this.phase += dt * (this.down > 0 ? 1.7 : 7.5);
    const s = Math.sin(this.phase), c = Math.cos(this.phase), hand = W.wound;
    if (this.down > 0.35) { // on the ground: knees come up, a hand goes to where it hurts, the head rolls
      const up = this.faceUp, k = this.side;
      this.want(1, up ? 0.12 : -0.2, 0.5 * Math.sin(this.phase * 0.6) + (up ? 0 : 0.7 * k));
      this.want(2, up ? -0.12 + 0.1 * s : -1.3 + 0.2 * s, up ? 1.15 : 0.35, up ? -0.12 : -0.5); this.want(3, -1.35 + 0.15 * s); this.want(4, up ? -0.2 - 0.1 * s : -0.7, up ? -1.15 : -0.35, up ? 0.12 : 0.5); this.want(5, -1.3 - 0.12 * c);
      this.want(6, -0.5 - 0.35 * s * (k > 0 ? 1 : 0.3)); this.want(7, 0.95 + 0.5 * s * (k > 0 ? 1 : 0.3)); this.want(8, -0.5 + 0.35 * s * (k < 0 ? 1 : 0.3)); this.want(9, 0.95 - 0.5 * s * (k < 0 ? 1 : 0.3));
      return;
    }
    if (W.stiff) { this.want(2, -0.9, 0.2, -0.15); this.want(3, -0.35); this.want(4, -0.7, -0.2, 0.2); this.want(5, -1.9); this.want(6, 0.02); this.want(7, 0.05); this.want(8, -0.1); this.want(9, 0.12); this.want(1, -0.3); return; }
    const over = smooth((0.93 - uy) / 0.35), br = W.brace * over; // 0 still up, 1 going
    // The chin tucks, whichever way it is
    this.want(1, ahead < -0.15 ? 0.55 : 0.1 - 0.3 * br, 0, -0.25 * across);
    // Hands go out to where the ground is coming from
    for (const [b, k] of [[2, -1], [4, 1]] as const) {
      const mine = clamp(across * k, 0, 1), fw = clamp(ahead * 1.6, -1, 1);
      const rx = fw > 0 ? -1.55 * fw : 0.95 * -fw, rz = (0.35 + 0.9 * mine) * k;
      this.want(b, -0.4 + (rx + 0.4) * br, 0, 0.18 * k + (rz - 0.18 * k) * br); this.want(b + 1, -0.75 + 0.45 * br);
    }
    if (hand) this.reach(hand, 1 - br * 0.7);
    // Legs: staggering while they can, folding when they cannot
    const fwd = Math.sin(W.yaw) * fx + Math.cos(W.yaw) * fz, going = W.stumble > 0.1 && carry > 0.2 ? 1 : 0, d = fwd >= 0 ? 1 : -1, sag = 1 - smooth(carry / Math.max(0.2, W.carry));
    for (const [b, k] of [[6, 1], [8, -1]] as const) {
      const lift = Math.max(0, c * k), hip = -0.18 - 0.42 * s * k * d * going - 0.45 * sag, knee = 0.32 + 0.75 * lift * going + 1.15 * sag;
      if (this.flung || air > 0.35) { this.want(b, -0.55 - 0.3 * s * k); this.want(b + 1, 0.8 + 0.3 * c * k); }
      else { this.want(b, hip, 0, 0.05 * -k); this.want(b + 1, knee); }
    }
  }
  /** A hand to the place that hurts. */
  private reach(to: Part, k: number): void {
    if (k <= 0.3) return;
    const right = to === 'leftArm' || to === 'leftHand' || (to !== 'rightArm' && to !== 'rightHand' && this.side > 0), b = right ? 4 : 2, s = right ? -1 : 1;
    if (to === 'head') { this.want(b, -1.9, 0.35 * s, 0); this.want(b + 1, -2.1); }
    else if (to === 'leftLeg' || to === 'rightLeg' || to === 'leftFoot' || to === 'rightFoot') { this.want(b, -0.75, 0.15 * s); this.want(b + 1, -0.25); }
    else if (to === 'leftArm' || to === 'rightArm' || to === 'leftHand' || to === 'rightHand') { this.want(b, -0.85, 1.05 * s, 0); this.want(b + 1, -1.75); }
    else { this.want(b, -0.62, 0.85 * s, 0); this.want(b + 1, -1.85); if (this.way.tone > 0.45) { this.want(right ? 2 : 4, -0.45, -0.6 * s); this.want(right ? 3 : 5, -1.55); } }
  }

  // ---------------------------------------------------------------- Time
  step(dt: number, W: Grounds): void {
    this.t += dt;
    if (this.asleep) { this.write(); return; }
    this.gather(W, dt);
    let low = 9; // how far the nearest foot is off the ground
    for (let i = 0; i < this.balls.length; i++) { const k = this.balls[i]; if (!k.foot) continue; turn(this.q, k.b * 4, k.x, k.y, k.z); const y = this.x[k.b * 3 + 1] + oy - k.r; low = Math.min(low, y - this.floorAt(i, this.x[k.b * 3] + ox, y, this.x[k.b * 3 + 2] + oz)); }
    this.mind(dt, Math.max(0, low));
    this.left += dt;
    const n = Math.min(24, Math.floor(this.left / STEP)); this.left -= n * STEP; if (this.left > STEP) this.left = 0;
    for (let i = 0; i < n; i++) this.tick(STEP, (n - 1 - i) * STEP);
    // Asleep once nothing is moving and nobody is trying to
    let fast = 0; for (let i = 0; i < N * 3; i++) fast = Math.max(fast, Math.abs(this.v[i]), Math.abs(this.w[i]) * 0.2);
    const done = this.down > Math.max(0.6, this.way.writhe) && this.t > this.way.limp + this.way.ebb;
    this.still = fast < 0.09 && done ? this.still + dt : 0;
    if (this.still > 0.5 && (this.twitch > 50 || this.down > 9)) { this.asleep = true; this.v.fill(0); this.w.fill(0); }
    this.write();
  }
  private floorAt(i: number, x: number, y: number, z: number): number {
    const U = i * 5; let g = this.under[U] + this.under[U + 1] * (x - this.under[U + 3]) + this.under[U + 2] * (z - this.under[U + 4]);
    for (const s of this.solids) if (s.y1 > g && s.y1 < y + 0.3) { const dx = x - s.x, dz = z - s.z; if (s.round ? (dx / s.hw) ** 2 + (dz / s.hd) ** 2 < 1 : Math.abs(dx * s.c - dz * s.s) < s.hw && Math.abs(dx * s.s + dz * s.c) < s.hd) g = s.y1; }
    return g;
  }
  private gather(W: Grounds, dt: number): void {
    const sp = this.speed() * dt, r = 1.5 + sp;
    this.solids.length = this.hulls.length = 0;
    W.near(this.x[0], this.x[2], r, this.solids);
    // Only what is at the right height, so a body in the road does not think about the roof
    let j = 0; for (const s of this.solids) if (s.y1 > this.x[1] - 1.9 - sp && s.y0 < this.x[1] + 1.4 + sp) this.solids[j++] = s; this.solids.length = j;
    W.cars(this.x[0], this.x[2], r + 3, this.hulls);
    this.wet = false;
    for (let i = 0; i < this.balls.length; i++) {
      const k = this.balls[i], U = i * 5; turn(this.q, k.b * 4, k.x, k.y, k.z);
      const x = this.x[k.b * 3] + ox, z = this.x[k.b * 3 + 2] + oz, g = W.base(x, z);
      if (g === null) { this.under[U] = -60; this.under[U + 1] = this.under[U + 2] = 0; this.wet = true; }
      else { const gx = W.base(x + 0.3, z), gz = W.base(x, z + 0.3); this.under[U] = g; this.under[U + 1] = gx === null ? 0 : clamp((gx - g) / 0.3, -1.6, 1.6); this.under[U + 2] = gz === null ? 0 : clamp((gz - g) / 0.3, -1.6, 1.6); }
      this.under[U + 3] = x; this.under[U + 4] = z;
    }
  }
  /** Where the top of the water is. */
  static WATER = -0.62;
  private tick(h: number, back: number): void {
    const x = this.x, v = this.v, q = this.q, w = this.w, up = this.lead, way = this.way;
    for (let b = 0; b < N; b++) {
      const o = b * 3;
      v[o + 1] -= G * h;
      if (this.wet && x[o + 1] < Doll.WATER) { const d = Math.min(1, (Doll.WATER - x[o + 1]) * 5); v[o + 1] += G * 1.06 * d * h; const k = 1 - Math.min(0.9, 2.6 * d * h); v[o] *= k; v[o + 1] *= k; v[o + 2] *= k; w[o] *= k; w[o + 1] *= k; w[o + 2] *= k; }
      const f = Math.sqrt(v[o] * v[o] + v[o + 1] * v[o + 1] + v[o + 2] * v[o + 2]), a = 1 - Math.min(0.5, f * 0.0035 * h); // the air
      v[o] *= a; v[o + 1] *= a; v[o + 2] *= a;
    }
    if (up > 0.01) { // still partly on their feet
      if (v[1] < 0.12) v[1] = Math.min(0.12, v[1] + G * up * (WEIGHT / KG[0]) * h * 0.94); // enough to slow it, never enough to get back up
      turn(q, 0, 0, 1, 0);
      const lean = way.stumble > 0.1 ? 0.13 : 0.04, tx = Math.sin(way.yaw) * lean, tz = Math.cos(way.yaw) * lean, ex = oy * tz - oz, ey = oz * tx - ox * tz, ez = ox - oy * tx, k = 46 * up * h, d = 1 - 5 * up * h;
      w[0] = w[0] * d + ex * k; w[1] = w[1] * d + ey * k; w[2] = w[2] * d + ez * k;
      const sx = Math.sin(way.yaw) * way.stumble, sz = Math.cos(way.yaw) * way.stumble, g = Math.min(1, 7 * up * h * (WEIGHT / KG[0]));
      if (way.stumble > 0.1) { v[0] += (sx - v[0]) * g; v[2] += (sz - v[2]) * g; } else { v[0] -= v[0] * g * 0.4; v[2] -= v[2] * g * 0.4; }
    }
    this.xp.set(x); this.qp.set(q);
    for (let b = 0; b < N; b++) { const o = b * 3; x[o] += v[o] * h; x[o + 1] += v[o + 1] * h; x[o + 2] += v[o + 2] * h; this.roll(b, w[o] * h, w[o + 1] * h, w[o + 2] * h); }
    this.tight.fill(0); this.lies.fill(0);
    for (const b of [3, 5]) this.hinge(b, -2.5, 0.02);
    for (const b of [7, 9]) this.hinge(b, -0.02, 2.45);
    this.socket(1, 1, -0.65, 0.85, -0.6, 0.6, 1.15);
    this.socket(2, -1, -3.0, 0.95, -1.5, 0.55, 1.4); this.socket(4, -1, -3.0, 0.95, -0.55, 1.5, 1.4);
    this.socket(6, -1, -2.05, 0.42, -0.72, 0.3, 0.6); this.socket(8, -1, -2.05, 0.42, -0.3, 0.72, 0.6);
    this.itself();
    for (let b = 1; b < N; b++) this.joint(b);
    this.world(h, back);
    for (let b = N - 1; b > 0; b--) this.joint(b);
    const k = 1 / h;
    for (let b = 0; b < N; b++) {
      const o = b * 3, u = b * 4;
      for (let a = 0; a < 3; a++) v[o + a] = clamp((x[o + a] - this.xp[o + a]) * k, -70, 70);
      const px = -this.qp[u], py = -this.qp[u + 1], pz = -this.qp[u + 2], pw = this.qp[u + 3], a = q[u], c = q[u + 1], d = q[u + 2], e = q[u + 3], W = e * pw - a * px - c * py - d * pz, s = (W < 0 ? -2 : 2) * k * 0.9985;
      w[o] = clamp((e * px + a * pw + c * pz - d * py) * s, -45, 45); w[o + 1] = clamp((e * py - a * pz + c * pw + d * px) * s, -45, 45); w[o + 2] = clamp((e * pz + a * py - c * px + d * pw) * s, -45, 45);
    }
    if (up < 0.05) for (let b = 0; b < N; b++) if (this.lies[b]) { const o = b * 3, d = 1 - 7 * h, e = 1 - 1.1 * h; w[o] *= d; w[o + 1] *= d; w[o + 2] *= d; v[o] *= e; v[o + 2] *= e; }
    for (let b = 1; b < N; b++) this.motor(b, h);
  }
}

// ---------------------------------------------------------------- What happened to them

export interface Blow {
  by: 'shot' | 'car' | 'blow' | 'fall' | 'blast' | 'thrown';
  /** Where it landed. */
  part?: Part;
  /** The way it was travelling. */
  yaw: number;
  /** How much of it there was: 1 is a pistol, a cross, or a firm push. */
  force: number;
  dead: boolean;
  /** The way they were looking. */
  facing: number;
}
const any = (a: number, b: number): number => a + Math.random() * (b - a);

/** Which part of somebody a shot has found: how high above their feet, how far to the shooter's right of their middle, and whether it came from behind. */
export function spotHit(up: number, right: number, behind: boolean): Part {
  const left = right > 0 === behind; // the figure's 'left' limbs are the ones on the shooter's left when it is facing them
  if (up > 1.47 && Math.abs(right) < 0.2) return 'head';
  if (up > 0.88) return Math.abs(right) > 0.2 ? (left ? 'leftArm' : 'rightArm') : 'body';
  return up > 0.42 ? (left ? 'leftLeg' : 'rightLeg') : left ? 'leftFoot' : 'rightFoot';
}

/** The way somebody goes, from what did it. No two are quite the same. */
export function wayOf(b: Blow): Way {
  const base: Way = { carry: 0, hold: 0, fade: 0.2, tone: 0.3, limp: 0.3, ebb: 0.8, brace: 1, yaw: b.yaw, stumble: 0, writhe: b.dead ? 0 : any(5, 9), wound: b.part };
  if (b.by === 'car' || b.by === 'blast') return { ...base, tone: b.dead ? 0.22 : 0.45, limp: b.dead ? 0.15 : 1.5, ebb: b.dead ? 0.5 : 2, brace: b.dead ? 0.2 : 0.8, wound: 'body', writhe: b.dead ? 0 : any(6, 10) };
  if (b.by === 'thrown') return { ...base, tone: 0.6, limp: 2.5, ebb: 1.5, brace: 1, wound: undefined, writhe: any(1.5, 3) };
  if (b.by === 'fall') return { ...base, tone: b.dead ? 0.3 : 0.6, limp: b.dead ? 0 : 2, ebb: b.dead ? 0.3 : 1.5, brace: 1, wound: 'leftLeg', writhe: b.dead ? 0 : any(3, 5) };
  if (b.by === 'blow') { // out before they land, or knocked off their feet
    if (b.dead || b.force > 1.25) return { ...base, tone: 0.5, stiff: Math.random() < 0.35, limp: any(0.2, 0.45), ebb: 0.35, brace: 0, wound: undefined, carry: Math.random() < 0.4 ? 0.7 : 0, hold: 0.12, fade: 0.35, writhe: 0 };
    return { ...base, tone: 0.55, carry: 0.8, hold: any(0.05, 0.25), fade: 0.3, stumble: any(0.8, 1.7), limp: 1.6, ebb: 1, wound: b.part ?? 'head', writhe: any(3, 6) };
  }
  // Shot
  if (b.part === 'head') return { ...base, carry: 0, tone: 0.05, limp: 0, ebb: 0.05, brace: 0, wound: undefined, writhe: 0 };
  if (b.part === 'leftLeg' || b.part === 'rightLeg' || b.part === 'leftFoot' || b.part === 'rightFoot') return { ...base, lame: b.part.startsWith('left') ? 'left' : 'right', carry: 0.62, hold: 0.06, fade: 0.4, tone: 0.75, limp: b.dead ? 2.2 : 4, ebb: 2.5, stumble: 0.3, writhe: b.dead ? any(4, 7) : any(8, 13) };
  const r = Math.random();
  if (!b.dead) return { ...base, carry: 0.85, hold: any(0.25, 0.7), fade: any(0.5, 0.9), tone: 0.65, limp: 2.5, ebb: 2, stumble: any(0.6, 1.4), writhe: any(8, 13) };
  if (r < 0.3) return { ...base, carry: 0.35, hold: 0, fade: any(0.25, 0.5), tone: 0.2, limp: 0.05, ebb: any(0.5, 0.9), brace: 0.25, stumble: any(0, 0.6), writhe: 0 }; // straight down
  if (r < 0.75) return { ...base, carry: 0.88, hold: any(0.2, 0.7), fade: any(0.55, 1.1), tone: 0.55, limp: any(0.9, 1.7), ebb: any(0.8, 1.6), brace: 0.6, stumble: any(0.5, 1.5), writhe: any(1.5, 5) }; // a step or two, then the knees
  return { ...base, carry: 0.92, hold: any(0.7, 1.4), fade: any(0.9, 1.6), tone: 0.6, limp: any(1.6, 2.6), ebb: 1.6, brace: 0.8, stumble: any(0.2, 0.7), writhe: any(4, 8) }; // it takes them a moment to understand
}

/** Everybody who is on their way down, or there already. */
export class Bodies {
  readonly all: Doll[] = [];
  /** More than this at once and the oldest finished one stops being worked out. */
  max = 7;
  onThud: (d: Doll, speed: number, part: number, car: boolean) => void = () => {};
  private quiet = new WeakMap<Doll, number>();
  constructor(private ground: Grounds) {}

  /** Lets go of somebody, from the pose they are in. */
  drop(h: Human, b: Blow, vx = 0, vy = 0, vz = 0, must = false): Doll | null {
    if (!h.body || !h.head) return null;
    this.release(h);
    if (!must && this.all.filter((d) => !d.asleep).length >= this.max) return null;
    const d = new Doll(h, wayOf(b), vx, vy, vz), i = Math.max(0, PARTS.indexOf(b.part ?? 'body')), s = Math.sin(b.yaw), c = Math.cos(b.yaw);
    if (b.by === 'shot') { const j = 13 * b.force; d.knock(i, s * j, 0.8, c * j); if (i > 1) d.knock(0, s * j * 0.35, 0, c * j * 0.35); else if (i === 1) d.knock(1, 0, 1.5, 0); }
    else if (b.by === 'blow') { const j = 30 * b.force; d.knock(0, s * j, 6 * b.force, c * j); d.knock(i === 0 ? 1 : i, s * 9 * b.force, 2, c * 9 * b.force); }
    this.all.push(d);
    return d;
  }
  of(h: Human): Doll | undefined { return this.all.find((d) => d.h.group === h.group); }
  release(h: Human): void { const i = this.all.findIndex((d) => d.h.group === h.group); if (i >= 0) this.all.splice(i, 1); }
  clear(): void { this.all.length = 0; }
  /** Something heavy going past, or a blast: wakes anybody lying there. */
  stir(x: number, z: number, r: number): void { const v = VT; for (const d of this.all) if (d.asleep && Math.hypot(d.spot(0, v).x - x, v.z - z) < r) d.wake(); }

  step(dt: number): void {
    for (const d of this.all) {
      d.step(dt, this.ground);
      const q = (this.quiet.get(d) ?? 0) - dt;
      if (d.hit > 1.1 && q <= 0) { this.onThud(d, d.hit, d.hitPart, d.hitCar); this.quiet.set(d, 0.11); } else this.quiet.set(d, q);
      d.hit = 0;
    }
  }
}
