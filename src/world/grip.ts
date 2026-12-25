// Hands that are really on something: which way the palm faces, what the fingers go round, and an arm that makes sense of it.
import * as THREE from 'three';
import { hand } from './humans';

type V3 = THREE.Vector3;
/** Something to put a hand on. With an `axis` it is a limb and gets held; without one it is a flat bit of somebody. */
export interface Touch {
  /** The middle of the limb, or the surface. */
  at: V3;
  /** The way the palm faces. */
  into: V3;
  axis?: V3;
  /** How thick the limb is. */
  r: number;
  curl: number; thumb: number;
  /** Between finger and thumb. */
  pinch?: boolean;
}
/** Where a hand has got to: what it is touching, which way it is turned, and how the elbow is being carried. */
export interface Laid { p: V3; q: THREE.Quaternion; r: number; curl: number; thumb: number; pinch: boolean; swivel: number; /** Which way round the limb the fingers go, once that has been settled. */ way: number }
export const laid = (): Laid => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), r: 0, curl: 0, thumb: 0, pinch: false, swivel: 0, way: 0 });

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const lowOf = (arm: THREE.Object3D): THREE.Object3D => arm.userData.lower as THREE.Object3D;
const wristIn = (low: THREE.Object3D): V3 => low.userData.wrist as V3;
const DOWN = new THREE.Vector3(0, -1, 0);
const S = new THREE.Vector3(), T = new THREE.Vector3(), D = new THREE.Vector3(), P = new THREE.Vector3(), E = new THREE.Vector3(), U = new THREE.Vector3(), W = new THREE.Vector3(), X = new THREE.Vector3(), F = new THREE.Vector3(), N = new THREE.Vector3(), O = new THREE.Vector3();
const BQ = new THREE.Quaternion(), HQ = new THREE.Quaternion(), QU = new THREE.Quaternion(), QL = new THREE.Quaternion(), QT = new THREE.Quaternion(), QR = new THREE.Quaternion(), M = new THREE.Matrix4();
const bestU = new THREE.Quaternion(), bestL = new THREE.Quaternion(), bestR = new THREE.Quaternion();

/** The part of a hand that does the touching, from the wrist, before the wrist turns. */
export function contact(low: THREE.Object3D, o: { r: number; pinch: boolean }, out: V3): V3 {
  const s = low.userData.side as number, held = o.r > 0;
  return out.set(-s * (o.pinch ? 0.034 : held ? 0.025 + o.r : 0.024), o.pinch ? -0.088 : -0.062, o.pinch ? 0.058 : 0.018);
}
/** Which way to turn a hand that has come from `F` to lie on something. */
function facing(t: Touch, s: number, way: number, out: THREE.Quaternion): number {
  N.copy(t.into).normalize();
  if (t.axis) {
    N.addScaledVector(t.axis, -N.dot(t.axis)).normalize();
    O.crossVectors(t.axis, N).normalize();
    const d = O.dot(F); if (!way || d * way < -0.6) way = d < 0 ? -1 : 1; // fingers across it, and no changing their minds
    O.multiplyScalar(way);
    X.copy(F).addScaledVector(N, -F.dot(N)).normalize(); // and not further round than a wrist goes
    const a = Math.acos(clamp(O.dot(X), -1, 1)), k = a > 0.05 ? Math.min(0.75, a * 0.55) / a : 0;
    O.lerp(X, k).addScaledVector(N, -O.dot(N)).normalize();
  } else O.copy(F).addScaledVector(N, -F.dot(N)).normalize();
  if (O.lengthSq() < 0.5) O.copy(DOWN).addScaledVector(N, N.y).normalize();
  X.copy(N).multiplyScalar(-s); T.copy(O).negate();
  out.setFromRotationMatrix(M.makeBasis(X, T, S.crossVectors(X, T)));
  return way;
}
/** One way of holding the elbow. Leaves the three turns in QU, QL and QR, and says how uncomfortable it is. */
function pose(low: THREE.Object3D, at: V3, pole: V3, swivel: number): number {
  const w0 = wristIn(low), a = low.position.length(), b = w0.length(), d = clamp(at.length(), Math.abs(a - b) + 0.02, (a + b) * 0.998);
  D.copy(at).normalize();
  const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x));
  P.copy(pole).addScaledVector(D, -pole.dot(D)).normalize().applyAxisAngle(D, swivel);
  E.copy(D).multiplyScalar(x).addScaledVector(P, h);
  QU.setFromUnitVectors(U.copy(low.position).normalize(), W.copy(E).normalize());
  W.copy(D).multiplyScalar(d).sub(E).normalize().applyQuaternion(QT.copy(QU).invert());
  QL.setFromUnitVectors(U.copy(w0).normalize(), W);
  QR.copy(QU).multiply(QL).invert().multiply(HQ);
  // Turning the hand over is mostly the forearm. The rest is the wrist.
  const n = U, p = QR.x * n.x + QR.y * n.y + QR.z * n.z, tw = wrap(2 * Math.atan2(p, QR.w)), roll = clamp(tw * 0.75, -1.35, 1.35);
  QT.setFromAxisAngle(n, tw); W.set(0, 0, 0);
  const swing = 2 * Math.acos(Math.min(1, Math.abs(QT.invert().premultiply(QR).w)));
  QT.setFromAxisAngle(n, roll); QL.multiply(QT); QR.premultiply(QT.invert());
  return swing + Math.max(0, swing - 1) * 3 + Math.abs(tw) * 0.55 + Math.max(0, Math.abs(tw) - 1.5) * 2 + Math.abs(swivel) * 0.35;
}
/** Where the hand should be, given what it is on. */
export function place(arm: THREE.Object3D, t: Touch, pole: V3, out: Laid): void {
  const low = lowOf(arm), s = low.userData.side as number;
  // The way a forearm would come in, with the elbow hanging. Not the way this one happens to be: it is about to be moved.
  F.copy(t.at).sub(arm.getWorldPosition(S)).normalize().addScaledVector(D.copy(pole).normalize().transformDirection(arm.parent!.matrixWorld), -0.45).normalize();
  out.way = facing(t, s, out.way, out.q);
  out.p.copy(t.at); out.r = t.axis && !t.pinch ? t.r : 0; out.curl = t.curl; out.thumb = t.thumb; out.pinch = !!t.pinch;
}
/** Puts it there. `w` is how much of the way, and `loose` is for a hand between two things, which has no reason to stick its elbow out. Returns how far short it fell, in metres. */
export function lay(arm: THREE.Object3D, g: Laid, pole: V3, w: number, ease = 1, loose = 0): number {
  const low = lowOf(arm), body = arm.parent!;
  body.updateWorldMatrix(true, false);
  const k = body.matrixWorld.getMaxScaleOnAxis();
  body.getWorldQuaternion(BQ); HQ.copy(BQ).invert().multiply(g.q).normalize();
  const c = new THREE.Vector3(), at = new THREE.Vector3(), aim = (): void => { at.copy(g.p).sub(contact(low, g, c).multiplyScalar(k).applyQuaternion(HQ).applyQuaternion(BQ)); body.worldToLocal(at).sub(arm.position); };
  aim();
  let best = Infinity, sw = 0;
  for (let i = -4; i <= 4; i++) { const v = i * 0.3, q = (pose(low, at, pole, v) - Math.abs(v) * 0.35) * (1 - loose * 0.9) + Math.abs(v) * 0.4 + Math.abs(v - g.swivel) * (ease < 1 ? 0.35 : 0); if (q < best) { best = q; sw = v; } }
  g.swivel += ease < 1 ? clamp((sw - g.swivel) * ease, -0.08, 0.08) : sw - g.swivel;
  // A wrist only goes so far. When it runs out the hand turns less, and the arm makes up for it, so that the palm stays put.
  const lim = 1.3;
  for (let n = 0; n < 5; n++) {
    pose(low, at, pole, g.swivel); QR.normalize();
    const ang = 2 * Math.acos(Math.min(1, Math.abs(QR.w)));
    bestU.copy(QU); bestL.copy(QL); bestR.copy(QR);
    if (ang <= lim + 0.01) break;
    bestR.identity().slerp(QR, lim / ang); HQ.copy(QU).multiply(QL).multiply(bestR); aim();
  }
  arm.quaternion.slerp(bestU, w); low.quaternion.slerp(bestL, w);
  hand(arm, 0.2 + (g.curl - 0.2) * w, QT.identity().slerp(bestR, w), g.thumb * w);
  return Math.max(0, at.length() - (low.position.length() + wristIn(low).length()) * 0.998) * k;
}
/** Where the palm has really ended up. For checking. */
export function palmAt(arm: THREE.Object3D, g: Laid, out: V3): V3 {
  const low = lowOf(arm), w = low.userData.palm as THREE.Object3D;
  arm.updateWorldMatrix(true, true);
  return low.localToWorld(contact(low, g, out).applyQuaternion(w.quaternion).add(wristIn(low)));
}

/** How far somebody has leaned (forward, sideways), turned, stepped (right, forward) and bent their knees to get at something. */
export type Stoop = [lean: number, side: number, twist: number, right: number, fwd: number, dip: number];
export const upright = (): Stoop => [0, 0, 0, 0, 0, 0];
const HIP = 0.93, ARM = 0.5, LOW: Stoop = [-0.1, -0.4, -0.55, -0.35, -0.2, 0], EASY = [0.5, 1.1, 0.7, 1.1, 0.9, 0.9], X1 = new THREE.Vector3(1, 0, 0), Y1 = new THREE.Vector3(0, 1, 0), Z1 = new THREE.Vector3(0, 0, 1);
const turned = (s: Stoop, base: THREE.Quaternion, out: THREE.Quaternion): THREE.Quaternion => out.setFromAxisAngle(X1, s[0]).multiply(QT.setFromAxisAngle(Z1, s[1])).multiply(base).multiply(QT.setFromAxisAngle(Y1, s[2]));
/** The least of it that gets both hands there. The body has to be in its pose, and `at` is in the world. */
export function reachFor(h: { group: THREE.Object3D; body?: THREE.Object3D; leftArm: THREE.Object3D; rightArm: THREE.Object3D }, at: [V3 | null, V3 | null], most: { lean: number; step: number; dip: number }): Stoop {
  const out = upright(), body = h.body!, base = body.quaternion.clone(), hip = new THREE.Vector3(0, HIP, 0).applyQuaternion(base).add(body.position), hi: Stoop = [most.lean, 0.4, 0.55, most.step, most.step, most.dip];
  const goals = [h.leftArm, h.rightArm].flatMap((arm, i) => at[i] ? [{ to: h.group.worldToLocal(at[i]!.clone()), sh: arm.position.clone().setY(arm.position.y - HIP) }] : []);
  if (!goals.length) return out;
  const q = new THREE.Quaternion(), v = new THREE.Vector3(), short = (s: Stoop): number => {
    turned(s, base, q); let n = 0;
    for (const g of goals) { v.copy(g.sh).applyQuaternion(q).add(hip); v.x += s[3]; v.y -= s[5]; v.z += s[4]; const d = Math.max(0, v.distanceTo(g.to) - ARM); n += d * d; }
    return n;
  };
  for (let n = 0; n < 24; n++) {
    const now = short(out); if (now < 1e-5) break;
    const slope = out.map((o, i) => { if ((o >= hi[i] && i !== 1 && i !== 2 && i !== 3) || hi[i] === 0) return 0; const t = [...out] as Stoop; t[i] += 0.01; return ((short(t) - now) / 0.01) / EASY[i]; });
    const len = slope.reduce((a, s, i) => a + s * s * EASY[i], 0); if (len < 1e-9) break;
    const k = Math.min(1.6 * now / len, 0.25 / Math.sqrt(len));
    slope.forEach((s, i) => { out[i] = clamp(out[i] - s * k, Math.max(LOW[i], i > 2 ? -most.step : LOW[i]), hi[i]); });
    if (out[5] < 0) out[5] = 0;
  }
  return out;
}
/** Bends them that far, from the hips, with their feet where they were. */
export function bend(h: { group: THREE.Object3D; body?: THREE.Object3D; head?: THREE.Object3D; leftLeg: THREE.Object3D; rightLeg: THREE.Object3D }, s: Stoop): void {
  const body = h.body!, was = body.quaternion.clone(), hip = new THREE.Vector3(0, HIP, 0).applyQuaternion(was).add(body.position), q = turned(s, was, new THREE.Quaternion());
  body.quaternion.copy(q); body.position.copy(hip).sub(E.set(0, HIP, 0).applyQuaternion(q)); body.position.x += s[3]; body.position.z += s[4]; body.position.y -= s[5];
  const knee = Math.acos(clamp(1 - s[5] / 0.86, 0, 1)), undo = q.clone().invert().multiply(was);
  for (const l of [h.leftLeg, h.rightLeg]) { l.quaternion.premultiply(undo); if (knee > 0.001) { l.rotateX(-knee); lowOf(l).rotateX(knee * 2); } }
  if (h.head) h.head.rotation.x += s[0] * 0.25;
  h.group.updateMatrixWorld(true);
}

/** How an arm is being held just now, to come away from smoothly. */
export type Held = [THREE.Quaternion, THREE.Quaternion, THREE.Quaternion];
export const holding = (arm: THREE.Object3D): Held => [arm.quaternion.clone(), lowOf(arm).quaternion.clone(), (lowOf(arm).userData.palm as THREE.Object3D).quaternion.clone()];
/** Part of the way from how it was to how it is now. */
export function comeFrom(arm: THREE.Object3D, was: Held, k: number, curl: number, thumb: number): void {
  const low = lowOf(arm), to = holding(arm);
  arm.quaternion.slerpQuaternions(was[0], to[0], k); low.quaternion.slerpQuaternions(was[1], to[1], k);
  hand(arm, 0.25 + (curl - 0.25) * k, new THREE.Quaternion().slerpQuaternions(was[2], to[2], k), thumb * k);
}
/** Arms have weight. However it is meant to be held, it gets there no faster than this many radians. Hands back where it has got to. */
export function heavy(arm: THREE.Object3D, last: Held | null, most: number): Held {
  const now = holding(arm); if (!last) return now;
  const joints = [arm, lowOf(arm), lowOf(arm).userData.palm as THREE.Object3D];
  if (joints.every((j, n) => last[n].angleTo(now[n]) <= most)) return now;
  const to = now.map((q, n) => last[n].clone().rotateTowards(q, most)) as Held;
  arm.quaternion.copy(to[0]); lowOf(arm).quaternion.copy(to[1]);
  hand(arm, lowOf(arm).userData.closed as number, to[2], lowOf(arm).userData.thumb as number);
  return to;
}
