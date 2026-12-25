import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { playSfx } from '../systems/audio';
import { GUNS, type GunDef, type GunId } from '../systems/crime';
import { WEAR_PER_SHOT, jamChance, magOf, newCare, reloadSec, spreadFactor, type GunCare, type Stance } from '../systems/inventory';
import { EYES } from './eyes';
import { fist, type Human } from './humans';

// ---------- The guns ----------
const steel = new THREE.MeshStandardMaterial({ color: '#2b2e33', metalness: 0.88, roughness: 0.34 });
const polymer = new THREE.MeshStandardMaterial({ color: '#17181b', metalness: 0.05, roughness: 0.72 });
const wood = new THREE.MeshStandardMaterial({ color: '#5a3820', metalness: 0, roughness: 0.55 });
const brass = new THREE.MeshStandardMaterial({ color: '#c79a45', metalness: 0.9, roughness: 0.3 });
const lens = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.25, 0.15) });

/** The moving parts of a gun, for whoever is animating it. */
export interface GunRig { muzzle: THREE.Object3D; mag: THREE.Object3D; feed: THREE.Vector3; fore: THREE.Vector3; slide: THREE.Object3D; travel: number; sup: THREE.Object3D; sight: THREE.Object3D; extra: THREE.Object3D; long: boolean; line: number }
export const rigOf = (g: THREE.Object3D): GunRig => g.userData.gun as GunRig;

type P2 = [number, number];
/** A flat side view (how far along the barrel, how high) given thickness and softened edges. */
function slab(pts: P2[], w: number, bevel = 0.0025): THREE.BufferGeometry {
  const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, w - bevel * 2), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, steps: 1 });
  g.translate(0, 0, -(w - bevel * 2) / 2).rotateY(-Math.PI / 2);
  return g.toNonIndexed();
}
const box = (w: number, h: number, l: number, y: number, z: number, x = 0): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, l).translate(x, y, z).toNonIndexed();
/** A tube along the barrel. */
const tube = (r: number, l: number, y: number, z: number, x = 0, r2 = r): THREE.BufferGeometry => new THREE.CylinderGeometry(r2, r, l, 14).rotateX(Math.PI / 2).translate(x, y, z).toNonIndexed();
const guard = (y: number, z: number, r = 0.021): THREE.BufferGeometry => new THREE.TorusGeometry(r, 0.0028, 5, 16).rotateY(Math.PI / 2).scale(1, 0.85, 1.15).translate(0, y, z).toNonIndexed();

interface Spec { steel: THREE.BufferGeometry[]; polymer: THREE.BufferGeometry[]; wood?: THREE.BufferGeometry[]; slide: THREE.BufferGeometry[]; mag: THREE.BufferGeometry[]; extra: THREE.BufferGeometry[]; travel: number; muzzle: P2; sight: P2; feed: P2; fore: P2; long: boolean; /** How high you look along it with nothing fitted. */ line: number }
/** Four invented guns. Lengths are in metres: z along the barrel, y up, and the grip sits at zero. */
const SPECS: Record<GunId, () => Spec> = {
  sidewinder: () => ({
    steel: [tube(0.0055, 0.03, 0.046, 0.158), box(0.0035, 0.006, 0.004, 0.0665, 0.142)],
    polymer: [
      slab([[-0.028, 0.03], [0.15, 0.03], [0.15, 0.012], [0.088, 0.01], [0.034, 0.004], [0.018, -0.03], [0.006, -0.092], [-0.042, -0.088], [-0.03, -0.03], [-0.036, 0.012]], 0.027),
      guard(-0.006, 0.062),
      slab([[0.052, 0.004], [0.06, 0.004], [0.066, -0.02], [0.061, -0.021]], 0.006, 0.001),
    ],
    slide: [slab([[-0.034, 0.031], [-0.034, 0.057], [-0.026, 0.0625], [0.146, 0.0625], [0.153, 0.055], [0.153, 0.031]], 0.0255), ...[0, 1, 2, 3, 4].map((i) => box(0.0275, 0.02, 0.0024, 0.047, -0.024 + i * 0.0055)), box(0.012, 0.006, 0.006, 0.066, -0.027)],
    mag: [slab([[-0.036, -0.088], [0.006, -0.092], [0.004, -0.102], [-0.04, -0.099]], 0.026)],
    extra: [slab([[-0.038, -0.1], [0.004, -0.103], [-0.002, -0.142], [-0.046, -0.138]], 0.024)],
    travel: 0.034, muzzle: [0.175, 0.046], sight: [0.0, 0.066], feed: [-0.02, -0.105], fore: [0.012, -0.045], long: false, line: 0.0705,
  }),
  hornet: () => ({
    steel: [tube(0.0095, 0.1, 0.05, 0.3), tube(0.0125, 0.03, 0.05, 0.356), slab([[-0.085, 0.026], [-0.085, 0.07], [0.25, 0.07], [0.25, 0.026]], 0.036), box(0.02, 0.006, 0.3, 0.075, 0.08), box(0.003, 0.015, 0.004, 0.085, 0.222), box(0.003, 0.016, 0.008, 0.085, -0.052, 0.0075), box(0.003, 0.016, 0.008, 0.085, -0.052, -0.0075),
      box(0.006, 0.006, 0.2, 0.055, -0.17, 0.013), box(0.006, 0.006, 0.2, 0.055, -0.17, -0.013), slab([[-0.275, -0.02], [-0.275, 0.066], [-0.262, 0.066], [-0.262, -0.02]], 0.034)],
    polymer: [
      slab([[-0.03, 0.028], [0.12, 0.028], [0.12, 0.01], [0.034, 0.006], [0.016, -0.03], [0.004, -0.088], [-0.04, -0.084], [-0.03, -0.03], [-0.036, 0.01]], 0.03), guard(-0.006, 0.06),
      slab([[0.13, 0.03], [0.245, 0.03], [0.245, 0.004], [0.2, -0.004], [0.13, 0.002]], 0.042), slab([[0.158, 0], [0.186, 0], [0.18, -0.062], [0.162, -0.062]], 0.026),
    ],
    slide: [box(0.05, 0.01, 0.02, 0.058, 0.02)],
    mag: [slab([[0.084, 0.02], [0.118, 0.02], [0.128, -0.13], [0.094, -0.132]], 0.022)],
    extra: [slab([[0.094, -0.13], [0.128, -0.128], [0.136, -0.205], [0.101, -0.208]], 0.022)],
    travel: 0.04, muzzle: [0.375, 0.05], sight: [0.04, 0.079], feed: [0.108, -0.07], fore: [0.172, -0.035], long: false, line: 0.0925,
  }),
  longhorn: () => ({
    steel: [tube(0.0115, 0.5, 0.056, 0.41), tube(0.0105, 0.4, 0.031, 0.36), slab([[-0.05, 0.012], [-0.06, 0.052], [-0.044, 0.07], [0.16, 0.07], [0.17, 0.02], [0.12, 0.012]], 0.036), box(0.004, 0.009, 0.005, 0.071, 0.655), box(0.03, 0.03, 0.012, 0.044, 0.56), guard(0.0, 0.03, 0.024)],
    polymer: [slab([[-0.335, -0.052], [-0.335, 0.034], [-0.322, 0.034], [-0.322, -0.052]], 0.037)],
    wood: [slab([[-0.045, 0.054], [-0.09, 0.05], [-0.15, 0.036], [-0.322, 0.034], [-0.322, -0.052], [-0.2, -0.024], [-0.13, -0.02], [-0.075, -0.052], [-0.052, -0.046], [-0.03, 0.012]], 0.034, 0.005)],
    slide: [new THREE.CylinderGeometry(0.0225, 0.0225, 0.16, 14).rotateX(Math.PI / 2).translate(0, 0.031, 0.35).toNonIndexed(), ...[0, 1, 2, 3, 4, 5].map((i) => tube(0.0242, 0.007, 0.031, 0.29 + i * 0.024))],
    mag: [], extra: [box(0.03, 0.03, 0.09, 0.052, -0.21, 0.026)],
    travel: 0.1, muzzle: [0.67, 0.056], sight: [0.05, 0.072], feed: [0.07, 0], fore: [0.3, 0.012], long: true, line: 0.0765,
  }),
  drover: () => ({
    steel: [tube(0.0088, 0.2, 0.052, 0.47), tube(0.0125, 0.05, 0.052, 0.588), slab([[0.44, 0.052], [0.452, 0.1], [0.462, 0.1], [0.474, 0.052]], 0.01), box(0.022, 0.007, 0.42, 0.0785, 0.16), box(0.003, 0.021, 0.008, 0.0915, -0.03, 0.0085), box(0.003, 0.021, 0.008, 0.0915, -0.03, -0.0085), tube(0.0125, 0.11, 0.05, -0.12)],
    polymer: [
      slab([[-0.07, 0.022], [-0.07, 0.074], [0.13, 0.074], [0.13, 0.01], [0.04, 0.006]], 0.036),
      slab([[-0.022, 0.02], [0.034, 0.008], [0.014, -0.03], [-0.002, -0.094], [-0.044, -0.088], [-0.036, -0.03]], 0.03), guard(-0.008, 0.058),
      slab([[0.13, 0.076], [0.4, 0.074], [0.4, 0.034], [0.13, 0.02]], 0.046, 0.006),
      slab([[-0.33, -0.056], [-0.335, 0.066], [-0.15, 0.07], [-0.15, 0.034], [-0.22, 0.026], [-0.29, -0.052]], 0.036, 0.004),
    ],
    slide: [box(0.05, 0.012, 0.018, 0.062, -0.05)],
    mag: [slab([[0.074, 0.012], [0.128, 0.012], [0.133, -0.055], [0.152, -0.125], [0.098, -0.138], [0.08, -0.06]], 0.024)],
    extra: [slab([[0.099, -0.135], [0.151, -0.122], [0.176, -0.182], [0.126, -0.2]], 0.024)],
    travel: 0.045, muzzle: [0.615, 0.052], sight: [0.06, 0.083], feed: [0.115, -0.07], fore: [0.24, 0.022], long: true, line: 0.1005,
  }),
};
const parts = new Map<GunId, { spec: Spec; steel: THREE.BufferGeometry; polymer: THREE.BufferGeometry; wood: THREE.BufferGeometry | null; slide: THREE.BufferGeometry; mag: THREE.BufferGeometry | null; extra: THREE.BufferGeometry }>();
let dressing: { sup: THREE.BufferGeometry; sight: THREE.BufferGeometry; dot: THREE.BufferGeometry } | null = null;

/** One gun, held in the right hand (the barrel points along the forearm). */
export function buildGun(id: GunId): THREE.Group {
  let p = parts.get(id);
  if (!p) {
    const spec = SPECS[id](), all = (l?: THREE.BufferGeometry[]): THREE.BufferGeometry | null => (l?.length ? mergeGeometries(l.map((g) => { g.deleteAttribute('uv'); return g; })) : null);
    parts.set(id, (p = { spec, steel: all(spec.steel)!, polymer: all(spec.polymer)!, wood: all(spec.wood), slide: all(spec.slide)!, mag: all(spec.mag), extra: all(spec.extra)! }));
  }
  dressing ??= {
    sup: mergeGeometries([tube(0.0165, 0.13, 0, 0.065), tube(0.0125, 0.012, 0, -0.004)])!,
    sight: mergeGeometries([box(0.026, 0.008, 0.05, 0.004, 0), box(0.003, 0.03, 0.012, 0.022, 0.014, 0.0125), box(0.003, 0.03, 0.012, 0.022, 0.014, -0.0125), box(0.028, 0.003, 0.012, 0.0365, 0.014)])!,
    dot: new THREE.SphereGeometry(0.0014, 6, 5).translate(0, 0.022, 0.014),
  };
  const g = new THREE.Group(), { spec } = p;
  const add = (geo: THREE.BufferGeometry | null, m: THREE.Material): THREE.Mesh => { const q = new THREE.Mesh(geo ?? new THREE.BufferGeometry(), m); q.castShadow = true; g.add(q); return q; };
  add(p.steel, steel); add(p.polymer, polymer);
  if (p.wood) add(p.wood, wood);
  const slide = add(p.slide, id === 'longhorn' ? wood : steel), mag = add(p.mag, id === 'drover' ? polymer : steel), extra = add(p.extra, polymer), sup = add(dressing.sup, polymer), sight = add(dressing.sight, polymer);
  sight.add(new THREE.Mesh(dressing.dot, lens));
  sup.position.set(0, spec.muzzle[1], spec.muzzle[0] - 0.01);
  sight.position.set(0, spec.sight[1], spec.sight[0]);
  sup.visible = sight.visible = extra.visible = false;
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, spec.muzzle[1], spec.muzzle[0]);
  g.add(muzzle);
  g.userData.gun = { muzzle, mag, feed: V(0, spec.feed[1], spec.feed[0]), fore: V(0, spec.fore[1], spec.fore[0]), slide, travel: spec.travel, sup, sight, extra, long: spec.long, line: spec.line } satisfies GunRig;
  toHand(g);
  return g;
}
/** The forearm hangs down -y, so a gun is turned to carry on out of the fist. */
export function toHand(g: THREE.Object3D): void { g.rotation.set(Math.PI / 2, 0, 0); g.position.set(0.012, -0.335, 0.075); }

// ---------- Holding them ----------
const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
/** The middle of the closed hand, from the elbow. */
const PALM = V(0, -0.315, 0.02);
const lowerOf = (arm: THREE.Object3D): THREE.Object3D | undefined => arm.userData.lower as THREE.Object3D | undefined;

/** Put a hand on something: bends the elbow to the right length, turns the shoulder to point there, and lets the elbow hang towards `pole`. */
function reach(arm: THREE.Object3D, to: THREE.Vector3, pole: THREE.Vector3): void {
  const low = lowerOf(arm);
  if (!low) return;
  arm.userData.held = true;
  const e = low.position, t = to.clone().sub(arm.position), far = t.length(), hand = V();
  let a = 0, b = -2.5;
  const len = (r: number): number => hand.set(PALM.x, PALM.y * Math.cos(r) - PALM.z * Math.sin(r), PALM.y * Math.sin(r) + PALM.z * Math.cos(r)).add(e).length();
  if (len(0) > far) for (let i = 0; i < 13; i++) { const m = (a + b) / 2; if (len(m) > far) a = m; else b = m; }
  else b = 0;
  len(b);
  low.rotation.x = b;
  t.normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(hand.normalize(), t), flat = (v: THREE.Vector3): THREE.Vector3 => v.addScaledVector(t, -v.dot(t)).normalize();
  const now = flat(e.clone().applyQuaternion(q)), want = flat(pole.clone());
  arm.quaternion.copy(q).premultiply(new THREE.Quaternion().setFromAxisAngle(t, Math.atan2(now.clone().cross(want).dot(t), now.dot(want))));
}
/** Turn the wrist, without moving the hand, so the thumb side faces `thumb`. The forearm turns with it, as yours does. */
function roll(arm: THREE.Object3D, thumb: THREE.Vector3): void {
  const low = lowerOf(arm);
  if (!low) return;
  const u = thumb.clone().applyQuaternion(arm.quaternion.clone().invert()).applyAxisAngle(V(1, 0, 0), -low.rotation.x);
  low.rotation.y = Math.atan2(u.x, u.z);
}
/** Close a hand round something: its middle ends up `off` from the palm, `back` short of the knuckles, with the thumb side facing `thumb`. */
function clasp(arm: THREE.Object3D, at: THREE.Vector3, thumb: THREE.Vector3, pole: THREE.Vector3, off: number, back: number): void {
  const low = lowerOf(arm), knuckle = low?.children.find((c) => (c as THREE.Bone).isBone)?.position;
  if (!low || !knuckle) return;
  const inner = arm.position.x < 0 ? 1 : -1, to = at.clone(), mid = V();
  for (let i = 0; i < 4; i++) {
    reach(arm, to, pole); roll(arm, thumb);
    mid.set(inner * off, knuckle.y + back, knuckle.z).applyEuler(low.rotation).add(low.position).applyQuaternion(arm.quaternion).add(arm.position);
    to.add(at).sub(mid);
  }
}
/** Put your left shoulder into it, by so many metres: nobody sees the rest of you from in here. 0 puts it back. */
export function lean(h: Human, by: number): void {
  const a = h.rightArm, home = (a.userData.home ??= a.position.clone()) as THREE.Vector3;
  a.position.copy(home); a.position.z += by;
}
/** Let go: arms hang straight again before the next pose. */
export function letGo(h: Human): void { for (const a of [h.leftArm, h.rightArm]) if (a.userData.held) { a.userData.held = false; a.rotation.set(a.rotation.x, 0, 0); const l = lowerOf(a); if (l) l.rotation.y = 0; } }

/** Levelling a pistol, for everyone but the player: gun in the right hand, the other hand under it. */
export function aimPose(h: Human, recoil = 0): void {
  h.leftArm.rotation.set(-1.47 - recoil * 0.25, 0, 0);
  h.rightArm.rotation.set(-1.3, 0, -0.62);
  h.leftArm.userData.held = h.rightArm.userData.held = true;
  const l = lowerOf(h.leftArm), r = lowerOf(h.rightArm);
  if (l) l.rotation.x = -0.06;
  if (r) r.rotation.x = -0.3;
  fist(h.leftArm, 0.8); fist(h.rightArm, 0.6);
}
/** The arm whose hand a gun goes in. */
export const gunArm = (h: Human): THREE.Object3D => lowerOf(h.leftArm) ?? h.leftArm;

// ---------- What a shot looks like ----------
function picture(size: number, draw: (x: CanvasRenderingContext2D, n: number) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
let pics: { flame: THREE.Texture; star: THREE.Texture; smoke: THREE.Texture } | null = null;
const art = (): NonNullable<typeof pics> => (pics ??= {
  // Side view of the flame, from the muzzle on the left out to ragged tips
  flame: picture(128, (x, n) => {
    for (let i = 0; i < 46; i++) {
      const a = (Math.random() - 0.5) * 0.62, l = n * (0.3 + Math.random() * 0.66), g = x.createLinearGradient(4, 0, l, 0);
      g.addColorStop(0, 'rgba(255,250,225,.55)'); g.addColorStop(0.35, 'rgba(255,196,92,.35)'); g.addColorStop(1, 'rgba(255,84,16,0)');
      x.save(); x.translate(4, n / 2); x.rotate(a); x.fillStyle = g; x.beginPath(); x.moveTo(0, -2); x.quadraticCurveTo(l * 0.4, -7 - Math.random() * 7, l, 0); x.quadraticCurveTo(l * 0.4, 7 + Math.random() * 7, 0, 2); x.fill(); x.restore();
    }
  }),
  star: picture(128, (x, n) => {
    x.translate(n / 2, n / 2);
    const g = x.createRadialGradient(0, 0, 0, 0, 0, n / 2);
    g.addColorStop(0, 'rgba(255,250,230,1)'); g.addColorStop(0.22, 'rgba(255,205,110,.75)'); g.addColorStop(0.55, 'rgba(255,120,30,.2)'); g.addColorStop(1, 'rgba(255,90,10,0)');
    x.fillStyle = g; x.fillRect(-n / 2, -n / 2, n, n);
    x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) { x.rotate(0.9 + Math.random() * 0.2); const l = n * (0.28 + Math.random() * 0.2); x.fillStyle = 'rgba(255,190,90,.5)'; x.beginPath(); x.moveTo(-3, 0); x.lineTo(0, -l); x.lineTo(3, 0); x.fill(); }
  }),
  smoke: picture(64, (x, n) => {
    for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, r = Math.random() * n * 0.24, q = n * (0.1 + Math.random() * 0.16), cx = n / 2 + Math.cos(a) * r, cy = n / 2 + Math.sin(a) * r, g = x.createRadialGradient(cx, cy, 0, cx, cy, q); g.addColorStop(0, 'rgba(235,232,226,.2)'); g.addColorStop(1, 'rgba(235,232,226,0)'); x.fillStyle = g; x.fillRect(0, 0, n, n); }
  }),
});

interface Bit { m: THREE.Mesh | THREE.Sprite; t: number; v: THREE.Vector3; w: number }
/** Muzzle flashes, tracers, spent cases, smoke and dust, reused from a small pool. */
export class ShotFx {
  private lines: { m: THREE.Mesh; t: number }[] = [];
  private puffs: Bit[] = [];
  private cases: Bit[] = [];
  private flames: { g: THREE.Group; star: THREE.Sprite; t: number; tip?: THREE.Object3D }[] = [];

  /** See-through things, left out of the contact-shadow pass so they don't leave dark cut-outs. */
  get soft(): THREE.Object3D[] { return [...this.flames.map((f) => f.g), ...this.puffs.map((p) => p.m), ...this.lines.map((l) => l.m)]; }

  constructor(scene: THREE.Scene) {
    const a = art(), lg = new THREE.BoxGeometry(0.011, 0.011, 1).translate(0, 0, 0.5);
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.6, 1.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.visible = m.frustumCulled = false;
      scene.add(m);
      this.lines.push({ m, t: 0 });
    }
    for (let i = 0; i < 22; i++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: a.smoke, transparent: true, depthWrite: false }));
      m.visible = false;
      scene.add(m);
      this.puffs.push({ m, t: 0, v: new THREE.Vector3(), w: 1 });
    }
    const shell = new THREE.CylinderGeometry(0.0052, 0.0052, 0.024, 8).rotateX(Math.PI / 2);
    for (let i = 0; i < 26; i++) {
      const m = new THREE.Mesh(shell, brass);
      m.visible = false;
      scene.add(m);
      this.cases.push({ m, t: 0, v: new THREE.Vector3(), w: 0 });
    }
    const flame = new THREE.PlaneGeometry(0.42, 0.24).translate(0.2, 0, 0).rotateY(-Math.PI / 2);
    const cross = mergeGeometries([flame, flame.clone().rotateZ(Math.PI / 2)])!;
    for (let i = 0; i < 5; i++) {
      const g = new THREE.Group(), mat = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false } as const;
      g.add(new THREE.Mesh(cross, new THREE.MeshBasicMaterial({ map: a.flame, color: new THREE.Color(3.4, 2.7, 2), ...mat })));
      const star = new THREE.Sprite(new THREE.SpriteMaterial({ map: a.star, color: new THREE.Color(2.6, 2, 1.5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      g.add(star);
      g.visible = false;
      g.userData.solid = false;
      scene.add(g);
      this.flames.push({ g, star, t: 0 });
    }
  }

  private puff(at: THREE.Vector3, size: number, life: number, v: THREE.Vector3, tint: string): void {
    const p = this.puffs.reduce((a, b) => (a.t < b.t ? a : b));
    p.t = p.w = life;
    p.m.visible = true;
    p.m.position.copy(at);
    p.m.scale.setScalar(size);
    p.m.userData.size = size;
    p.v.copy(v);
    ((p.m as THREE.Sprite).material as THREE.SpriteMaterial).color.set(tint);
  }

  shot(from: THREE.Vector3, to: THREE.Vector3, puff: boolean, quiet = false, tip?: THREE.Object3D | null): void { // tip: null when it is your own, seen from behind: a full-sized flash would fill the view
    const l = this.lines.reduce((a, b) => (a.t < b.t ? a : b)), d = to.clone().sub(from).normalize();
    l.t = 0.06;
    l.m.visible = true;
    l.m.position.copy(from).addScaledVector(d, 0.5);
    l.m.lookAt(to);
    l.m.scale.z = Math.max(0.1, from.distanceTo(to) - 0.5);
    const f = this.flames.find((q) => q.t > 0.04 && q.g.position.distanceToSquared(from) < 0.02) ?? this.flames.reduce((a, b) => (a.t < b.t ? a : b)); // one flame however many pellets
    if (f.t < 0.04) {
      f.t = 0.05;
      f.tip = tip ?? undefined;
      f.g.visible = true;
      f.g.position.copy(from);
      f.g.lookAt(to);
      f.g.rotateZ(Math.random() * 6.28);
      const near = tip === null ? 0.5 : 1;
      f.g.scale.setScalar((quiet ? 0.28 : 0.85) * (0.8 + Math.random() * 0.5) * near);
      f.star.scale.setScalar(0.26 + Math.random() * 0.12);
      this.puff(from.clone().addScaledVector(d, 0.12), 0.16 * near, 0.7 * near, d.clone().multiplyScalar(0.7).setY(d.y * 0.7 + 0.35), '#cfcac2');
    }
    if (puff) this.puff(to, 0.2, 0.55, d.clone().multiplyScalar(-0.9).setY(0.6), '#a89f91');
  }

  /** A spent case, thrown out to the right. */
  eject(from: THREE.Vector3, right: THREE.Vector3, floor: number): void {
    const c = this.cases.reduce((a, b) => (a.t < b.t ? a : b));
    c.t = 1.6;
    c.w = floor + 0.006;
    c.m.visible = true;
    c.m.position.copy(from);
    c.v.copy(right).multiplyScalar(1.5 + Math.random() * 0.9).add(new THREE.Vector3(0, 1.5 + Math.random() * 0.8, 0));
    c.m.rotation.set(Math.random() * 6, Math.random() * 6, 0);
  }

  update(dt: number): void {
    for (const l of this.lines) if (l.t > 0) { l.t -= dt; (l.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, l.t / 0.06) * 0.8; if (l.t <= 0) l.m.visible = false; }
    for (const p of this.puffs) if (p.t > 0) {
      p.t -= dt;
      const k = 1 - Math.max(0, p.t) / p.w;
      p.m.position.addScaledVector(p.v, dt * (1 - k));
      p.m.scale.setScalar((p.m.userData.size as number) * (1 + k * 3.4));
      ((p.m as THREE.Sprite).material as THREE.SpriteMaterial).opacity = 0.75 * (1 - k) ** 1.5;
      if (p.t <= 0) p.m.visible = false;
    }
    for (const c of this.cases) if (c.t > 0) {
      c.t -= dt;
      c.v.y -= 9.8 * dt;
      c.m.position.addScaledVector(c.v, dt);
      if (c.m.position.y < c.w) { c.m.position.y = c.w; if (c.v.y < -0.6) playSfx('case'); c.v.multiplyScalar(0.4); c.v.y = c.v.y < -0.3 ? -c.v.y * 0.7 : 0; }
      else { c.m.rotation.x += dt * 22; c.m.rotation.y += dt * 13; }
      if (c.t <= 0) c.m.visible = false;
    }
    for (const f of this.flames) if (f.t > 0) { f.t -= dt; f.tip?.getWorldPosition(f.g.position); if (f.t <= 0) f.g.visible = false; }
  }
}

// ---------- Using them ----------
export interface Ammo { owned: (id: GunId) => boolean; spare: (id: GunId) => number; take: (id: GunId, n: number) => number; quiet: () => boolean; care: (id: GunId) => GunCare | undefined }

/** The gun in the player's hand: magazine, fire rate, reloads, jams, recoil and spread. Where bullets go is decided by the caller. */
export class Gunplay {
  gun: GunDef | null = null;
  aiming = false;
  trigger = false;
  recoil = 0;
  ready = 0; // stays up briefly after firing
  reloading = 0;
  /** Seconds of the reload under way, for the animation. */
  private whole = 1;
  jammed = false;
  /** 0 to 1: climbs while the trigger is held, and the shots spread with it. */
  heat = 0;
  /** What the gun has pushed the view up by and will let back down. */
  climb = 0;
  private cd = 0;
  private fresh = false;
  private mags: Partial<Record<GunId, number>> = {};
  private models = new Map<GunId, THREE.Group>();
  private worn = new Map<GunId, THREE.Group>();
  private body: THREE.Object3D | null = null;
  private spine: THREE.Object3D | null = null;
  ammo: Ammo = { owned: () => false, spare: () => 0, take: () => 0, quiet: () => false, care: () => undefined };

  /** `spine`: what turns when they bend, so what is on their back goes with it. */
  attach(body: THREE.Object3D, spine?: THREE.Object3D): void { this.body = body; this.spine = spine ?? body; }
  /** Falling: it stays in the hand that has it, wherever that goes. The next `hold` takes it back. */
  cling(h: Human): void { const m = this.model, low = lowerOf(h.leftArm); if (m && low && m.parent === this.body) low.attach(m); }

  private at = V();
  private turn = new THREE.Quaternion();
  private placed = false;
  /** Set when you see it out of your own eyes: which way you look, whether you are running, and how much width there is. */
  eyes: { yaw: number; run: boolean; going: number; width: number } | null = null;
  /** 0 to 1: how far it is up to your eye. */
  sighted = 0;
  private lag = { yaw: 0, pitch: 0, x: 0, y: 0 };
  private blow = 1;
  /** Hit somebody with it. */
  bash(): void { this.blow = 0; }
  /** How far the body stands side-on behind a long gun. */
  twist = 0;

  /** Where the gun is and both hands on it. `pitch` is where the player is looking, up or down. */
  hold(h: Human, dt: number, pitch: number, stride: number): void {
    const m = this.model;
    if (!m) return;
    if (this.body && m.parent !== this.body) { this.body.add(m); m.scale.setScalar(1); this.placed = false; }
    const r = rigOf(m), k = this.jammed ? -1 : this.changing, up = k < 0 && (this.aiming || this.ready > 0), long = this.long, rec = this.recoil;
    const turnTo = up && long ? 0.6 : 0;
    this.twist += (turnTo - this.twist) * Math.min(1, dt * 12);
    const to = V(), e = new THREE.Euler(0, 0, 0, 'YXZ');
    if (up) { if (long) { to.set(0.0, 1.415 + Math.sin(pitch) * 0.12, 0.33); e.set(-pitch, this.twist, 0); } else { to.set(-0.03, 1.43 + Math.sin(pitch) * 0.42, 0.44); e.set(-pitch, 0.03, 0); } }
    else if (k >= 0) { to.set(long ? -0.06 : -0.05, long ? 1.27 : 1.32, long ? 0.27 : 0.33); e.set(long ? -0.3 : -0.42, long ? 0.42 : 0.28, long ? -0.3 : -0.45); }
    else if (long) { to.set(-0.1, 1.1 + Math.abs(Math.sin(stride)) * 0.012, 0.22); e.set(0.62, 0.72, -0.12); }
    else { to.set(-0.235, 0.985, 0.17 + Math.sin(stride) * 0.05); e.set(0.98, 0.05, 0); }
    if (this.eyes) this.own(this.eyes, r, k, pitch, stride, dt, to, e); else this.sighted = 0;
    if (this.blow < 1) { // out and across, then back
      this.blow = Math.min(1, this.blow + dt / 0.34);
      const b = Math.sin(Math.PI * Math.pow(this.blow, 0.6));
      to.x += 0.1 * b; to.y += 0.07 * b; to.z += (this.eyes ? 0.2 : 0.3) * b; e.x -= 0.5 * b; e.y += (long ? 0.9 : 0.55) * b; e.z += 0.5 * b;
    }
    const q = new THREE.Quaternion().setFromEuler(e), s = this.blow < 1 ? 1 - Math.exp(-dt * 34) : this.placed ? 1 - Math.exp(-dt * (this.eyes ? 16 : up ? 20 : 12)) : 1;
    if (!this.placed && this.eyes) { this.at.copy(to).y -= 0.32; this.turn.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.7)); } // up into view
    else { this.at.lerp(to, s); this.turn.slerp(q, s); }
    this.placed = true;
    // The shot drives it straight back into you and lifts the front
    m.position.copy(V(0, 0, -(long ? 0.035 : 0.045) * rec).applyQuaternion(this.turn)).add(this.at);
    m.quaternion.copy(this.turn).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -(long ? 0.03 : this.eyes ? 0.085 : 0.13) * rec));
    const on = (p: THREE.Vector3): THREE.Vector3 => p.clone().applyQuaternion(m.quaternion).add(m.position);
    reach(h.leftArm, on(V(0, -0.04, -0.012)), V(-0.5, -1, -0.25));
    r.mag.position.set(0, 0, 0); r.extra.position.set(0, 0, 0);
    lean(h, this.eyes ? 0.1 : 0);
    if (k >= 0) {
      // Off hand: to the magazine, down to the belt with it, back up with a full one, and home
      const feed = on(r.feed), belt = V(0.17, 0.98, 0.1), sm = (x: number): number => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
      const down = k < 0.42 ? sm((k - 0.16) / 0.24) : 1 - sm((k - 0.46) / 0.26), hand = feed.clone().lerp(belt, down);
      if (k > 0.86) hand.lerp(on(r.fore), sm((k - 0.86) / 0.14));
      reach(h.rightArm, hand, V(0.6, -1, -0.1));
      const drop = k > 0.14 && k < 0.45;
      if (drop) { r.mag.position.y = -Math.pow((k - 0.14) * this.whole, 2) * 5; r.extra.position.y = r.mag.position.y; }
      else if (k < 0.74 && k >= 0.45) { const d = hand.clone().sub(feed).applyQuaternion(m.quaternion.clone().invert()); r.mag.position.copy(d); r.extra.position.copy(d); }
    } else if (up || long || this.eyes) reach(h.rightArm, on(r.fore.clone().add(V(0, long ? -0.012 : 0, this.gun!.id === 'longhorn' ? r.slide.position.z : 0))), V(0.55, -1, -0.1));
    if (this.eyes) this.grip(h, m, on, r, k);
    fist(h.leftArm, 0.85); fist(h.rightArm, up || long || this.eyes ? 0.7 : 0.25);
  }

  /** This close, hands have to be round the thing: wrists turned to it, and the off hand under the barrel or over the other one. */
  private grip(h: Human, m: THREE.Object3D, on: (p: THREE.Vector3) => THREE.Vector3, r: GunRig, k: number): void {
    const way = (x: number, y: number, z: number): THREE.Vector3 => V(x, y, z).applyQuaternion(m.quaternion);
    const id = this.gun!.id, pump = id === 'longhorn';
    lean(h, this.long ? 0.17 : 0.05);
    clasp(h.leftArm, on(pump ? V(0, -0.058, -0.11) : V(0, -0.052, -0.016)), pump ? way(0.25, 1, -0.35) : way(0.05, 1, 0.25), V(-0.7, -1, -0.2), 0.024, 0.014);
    if (k >= 0) { roll(h.rightArm, way(0.8, 0.6, 0)); return; }
    if (this.long) clasp(h.rightArm, on(V(0, pump ? 0.012 : 0.02, r.fore.z + (pump ? r.slide.position.z : -0.03))), way(1, 0.2, 0), V(0.7, -1, -0.1), 0.046, 0.03);
    else if (id === 'hornet') clasp(h.rightArm, on(V(0, -0.034, 0.172)), way(-0.1, 1, 0.1), V(0.7, -1, -0.1), 0.022, 0.012);
    else clasp(h.rightArm, on(V(0.004, -0.056, 0.004)), way(0.2, 1, 0.3), V(0.7, -1, -0.2), 0.044, 0.022);
  }

  /** The same, from where you stand: low and to the right, or up with the sights between your eye and what you look at. */
  private own(o: NonNullable<Gunplay['eyes']>, r: GunRig, k: number, pitch: number, stride: number, dt: number, to: THREE.Vector3, e: THREE.Euler): void {
    this.twist = 0;
    const long = this.long, aim = this.aiming && k < 0, run = o.run && !aim && k < 0 && this.ready <= 0, side = Math.min(1, o.width / 1.25), l = this.lag;
    this.sighted += ((aim ? 1 : 0) - this.sighted) * (1 - Math.exp(-dt * 14));
    // It trails a little behind where you turn, and swings with your steps
    const dy = Math.atan2(Math.sin(o.yaw - l.yaw), Math.cos(o.yaw - l.yaw)), dp = pitch - l.pitch, soft = 1 - Math.exp(-dt * 11), lim = (v: number): number => Math.max(-0.05, Math.min(0.05, v * 0.5));
    l.yaw = o.yaw; l.pitch = pitch;
    if (Math.abs(dy) < 0.5) { l.x += (lim(dy) - l.x) * soft; l.y += (lim(dp) - l.y) * soft; }
    const calm = aim ? 0.12 : 1, step = Math.min(1, o.going / 6) * calm;
    if (aim) { to.set(0, -(r.sight.visible ? r.sight.position.y + 0.022 : r.line), long ? 0.35 : this.gun!.id === 'hornet' ? 0.35 : 0.43); e.set(0, 0, 0); }
    else if (k >= 0) { to.set((long ? -0.1 : -0.06) * side, long ? -0.07 : -0.1, long ? 0.3 : 0.4); e.set(long ? -0.16 : -0.34, long ? 0.3 : 0.3, 0.6); } // rolled over, so you see the magazine go in
    else if (run) { to.set((long ? -0.08 : -0.12) * side, long ? -0.2 : -0.185, long ? 0.3 : 0.4); e.set(long ? 0.12 : 0.3, long ? 0.7 : 0.35, long ? -0.2 : 0); }
    else { to.set((long ? -0.125 : -0.12) * side, long ? -0.17 : -0.155, this.gun!.id === 'longhorn' ? 0.25 : long ? 0.3 : 0.42); e.set(0.01, 0.05 * side, 0); }
    to.x += l.x * (aim ? 0.35 : 1) + Math.sin(stride) * 0.011 * step * (run ? 2.4 : 1);
    to.y += l.y * (aim ? 0.35 : 1) - Math.abs(Math.cos(stride)) * 0.012 * step * (run ? 2 : 1) + Math.sin(performance.now() / 900) * 0.0022 * calm;
    e.y += l.x * 0.7 * calm; e.x -= l.y * 0.7 * calm;
    to.add(EYES);
  }


  get mag(): number { return this.gun ? this.mags[this.gun.id] ?? 0 : 0; }
  get full(): number { return this.gun ? magOf(this.gun.id, this.ammo.care(this.gun.id)) : 0; }
  /** 0 to 1 through the reload, or -1. */
  get changing(): number { return this.reloading > 0 ? 1 - this.reloading / this.whole : -1; }
  get long(): boolean { return this.gun?.slot === 'long'; }
  get model(): THREE.Group | null { return this.gun ? this.models.get(this.gun.id) ?? null : null; }
  loaded(id: GunId): number { return this.mags[id] ?? 0; }
  spread(s: Omit<Stance, 'sight'>): number { return this.gun ? this.gun.spread * spreadFactor({ ...s, sight: !!this.ammo.care(this.gun.id)?.sight }, this.heat) : 0; }

  private fit(m: THREE.Group, id: GunId): void { const c = this.ammo.care(id), r = rigOf(m); r.sup.visible = !!c?.quiet; r.sight.visible = !!c?.sight; r.extra.visible = !!c?.long; }

  /** Whatever is not in your hand hangs on you: a pistol at the hip, a long gun across your back. */
  wear(side: GunId | null, long: GunId | null): void {
    if (!this.body) return;
    for (const [id, m] of this.worn) m.visible = (id === side || id === long) && this.gun?.id !== id;
    for (const id of [side, long]) {
      if (!id || this.gun?.id === id) continue;
      let m = this.worn.get(id);
      if (!m) {
        m = buildGun(id);
        const back = GUNS.find((g) => g.id === id)!.slot === 'long';
        // Flat against the back, butt at the right shoulder and muzzle down by the left hip
        if (back) { m.setRotationFromMatrix(new THREE.Matrix4().makeBasis(V(0, 0, 1), V(-0.8, -0.6, 0), V(0.6, -0.8, 0))); m.position.set(0.0, 1.21, -0.175); }
        else { m.rotation.set(id === 'hornet' ? 1.35 : 1.45, 0, 0); m.position.set(id === 'hornet' ? -0.215 : -0.19, 0.985, 0.01); }
        this.worn.set(id, m);
        this.spine!.add(m);
        m.visible = true;
      }
      this.fit(m, id);
    }
  }

  equip(id: GunId | null): boolean {
    if (id && !this.ammo.owned(id)) return false;
    for (const m of this.models.values()) m.visible = false;
    this.gun = id ? GUNS.find((g) => g.id === id)! : null;
    this.trigger = this.aiming = this.jammed = false;
    this.reloading = this.heat = this.climb = 0;
    this.placed = false;
    if (!id) this.twist = this.sighted = 0;
    if (this.gun && this.body) {
      let m = this.models.get(this.gun.id);
      if (!m) { m = buildGun(this.gun.id); this.models.set(this.gun.id, m); this.body.add(m); }
      this.fit(m, this.gun.id);
      m.visible = true;
      this.ready = 0.8;
      this.cd = this.long ? 0.5 : 0.3; // time to bring it up
      playSfx('reload');
      if (this.mags[this.gun.id] === undefined) this.fill();
    }
    return true;
  }

  private fill(): void {
    if (!this.gun) return;
    const chambered = this.mag > 0 && this.long ? 1 : 0; // one already up the spout
    this.mags[this.gun.id] = this.mag + this.ammo.take(this.gun.id, this.full + chambered - this.mag);
  }

  /** R: clear a jam if there is one, otherwise change the magazine. */
  reload(): void {
    if (!this.gun || this.reloading > 0) return;
    if (this.jammed) { this.whole = this.reloading = 0.9; playSfx('rack'); return; }
    if (this.mag >= this.full || this.ammo.spare(this.gun.id) <= 0) return;
    this.whole = this.reloading = reloadSec(this.gun.id, this.ammo.care(this.gun.id), this.mag <= 0);
    this.aiming = false;
    playSfx('mag_out');
  }

  press(): void { this.trigger = true; this.fresh = true; }
  release(): void { this.trigger = false; }

  /** True on the frames a shot leaves the barrel. */
  update(dt: number): boolean {
    this.cd = Math.max(0, this.cd - dt);
    this.recoil = Math.max(0, this.recoil - dt * 6);
    this.ready = Math.max(0, this.ready - dt);
    this.heat = Math.max(0, this.heat - dt * (this.trigger ? 0.5 : 2.6));
    const g = this.gun, m = this.model;
    if (m) {
      const r = rigOf(m), k = this.changing, pump = g!.id === 'longhorn' ? Math.sin(Math.min(1, Math.max(0, 1 - (this.cd - 0.08) / 0.55)) * Math.PI) * (this.cd > 0.08 && this.recoil < 0.9 ? 1 : 0) : 0;
      r.slide.position.z = -r.travel * (g!.id === 'longhorn' ? pump : this.jammed ? 0.5 : this.mag <= 0 && k < 0.8 ? 1 : Math.max(0, this.recoil * 2 - 1));
      r.mag.visible = this.jammed || !(k > 0.3 && k < 0.45);
      r.extra.visible = !!this.ammo.care(g!.id)?.long && (r.mag.visible || g!.id === 'longhorn');
    }
    if (!g) return false;
    if (this.reloading > 0) {
      const was = this.changing;
      this.reloading -= dt;
      if (was < 0.76 && this.changing >= 0.76 && !this.jammed) playSfx('reload');
      if (this.reloading <= 0) { this.reloading = 0; if (this.jammed) this.jammed = false; else this.fill(); }
      return false;
    }
    if (!this.trigger || this.cd > 0 || (!g.auto && !this.fresh)) return false;
    this.fresh = false;
    this.ready = 1.2;
    if (this.jammed) { playSfx('click'); this.cd = 0.3; return false; }
    if (this.mag <= 0) { playSfx('click'); this.cd = 0.3; this.reload(); return false; }
    this.mags[g.id] = this.mag - 1;
    this.cd = g.rate;
    this.recoil = 1;
    this.heat = Math.min(1, this.heat + (g.auto ? 0.14 : 0.3));
    const care = this.ammo.care(g.id) ?? newCare();
    if (Math.random() < jamChance(care.wear)) this.jammed = true;
    care.wear = Math.min(1, care.wear + WEAR_PER_SHOT * (g.pellets > 1 ? 3 : 1));
    playSfx(this.ammo.quiet() ? 'shot_quiet' : g.pellets > 1 ? 'shotgun' : g.slot === 'long' ? 'rifle' : 'shot');
    return true;
  }
}

/** A side view of a gun as it really is, with whatever is fitted, for menus. */
export function gunPicture(id: GunId, care: GunCare | undefined, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w * 2; c.height = h * 2;
  c.style.cssText = `width:${w}px;height:${h}px`;
  const x = c.getContext('2d')!, g = buildGun(id), r = rigOf(g), tris: { d: number; p: P2[]; f: string }[] = [];
  r.sup.visible = !!care?.quiet; r.sight.visible = !!care?.sight; r.extra.visible = !!care?.long;
  g.position.set(0, 0, 0); g.rotation.set(0, 0, 0);
  g.updateMatrixWorld(true);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Vector3(), n = new THREE.Vector3(), e = new THREE.Vector3(), sun = new THREE.Vector3(-0.72, 0.62, 0.3).normalize();
  let z0 = 9, z1 = -9, y0 = 9, y1 = -9;
  g.traverseVisible((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry.getAttribute('position')) return;
    const p = m.geometry.getAttribute('position'), idx = m.geometry.index, base = (m.material as THREE.MeshStandardMaterial).color, count = idx ? idx.count : p.count, at = (i: number, v: THREE.Vector3): THREE.Vector3 => v.fromBufferAttribute(p, idx ? idx.getX(i) : i).applyMatrix4(m.matrixWorld);
    for (let i = 0; i < count; i += 3) {
      at(i, a); at(i + 1, b); at(i + 2, q);
      n.crossVectors(b.clone().sub(a), e.copy(q).sub(a)).normalize();
      if (n.x > 0.02) continue; // the far side
      const s = 0.5 + Math.max(0, n.dot(sun)) * 1.15, k = new THREE.Color(Math.min(1, base.r * 2.6 + 0.045), Math.min(1, base.g * 2.6 + 0.045), Math.min(1, base.b * 2.6 + 0.05)).multiplyScalar(s);
      tris.push({ d: (a.x + b.x + q.x) / 3, p: [[a.z, a.y], [b.z, b.y], [q.z, q.y]], f: `#${k.getHexString()}` });
      for (const v of [a, b, q]) { z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
    }
  });
  tris.sort((m, o) => o.d - m.d);
  const k = Math.min((c.width - 16) / (z1 - z0), (c.height - 16) / (y1 - y0)), ox = (c.width - (z1 - z0) * k) / 2, oy = (c.height - (y1 - y0) * k) / 2;
  x.lineWidth = 0.8;
  for (const t of tris) { x.fillStyle = x.strokeStyle = t.f; x.beginPath(); t.p.forEach(([z, y], i) => { const X = ox + (z - z0) * k, Y = oy + (y1 - y) * k; if (i) x.lineTo(X, Y); else x.moveTo(X, Y); }); x.closePath(); x.fill(); x.stroke(); }
  return c;
}
