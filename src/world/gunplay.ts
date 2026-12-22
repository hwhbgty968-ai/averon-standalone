import * as THREE from 'three';
import { playSfx } from '../systems/audio';
import { GUNS, type GunDef, type GunId } from '../systems/crime';
import { fist, type Human } from './humans';

const metal = new THREE.MeshStandardMaterial({ color: '#23262c', metalness: 0.75, roughness: 0.35 });
const grip = new THREE.MeshStandardMaterial({ color: '#15110e', roughness: 0.8 });

/** Simple invented shapes, held in the right hand (barrel points along the forearm). */
export function buildGun(id: GunId): THREE.Group {
  const g = new THREE.Group();
  const add = (w: number, h: number, l: number, x: number, y: number, z: number, m: THREE.Material): void => {
    const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m);
    q.position.set(x, y, z);
    g.add(q);
  };
  if (id === 'sidewinder') { add(0.035, 0.055, 0.21, 0, 0.03, 0.08, metal); add(0.032, 0.12, 0.05, 0, -0.045, 0, grip); }
  else if (id === 'hornet') { add(0.05, 0.075, 0.32, 0, 0.03, 0.12, metal); add(0.035, 0.12, 0.05, 0, -0.05, 0, grip); add(0.03, 0.17, 0.045, 0, -0.08, 0.13, metal); add(0.02, 0.02, 0.12, 0, 0.03, 0.33, metal); }
  else { add(0.045, 0.05, 0.72, 0, 0.035, 0.3, metal); add(0.05, 0.045, 0.2, 0, -0.005, 0.34, grip); add(0.045, 0.09, 0.3, 0, -0.02, -0.12, grip); }
  // The forearm hangs down -y, so turn the gun to continue out of the fist
  g.rotation.x = Math.PI / 2;
  g.position.set(-0.022, -0.335, 0.088);
  return g;
}

export function aimPose(h: Human, recoil = 0): void {
  const low = (m: THREE.Object3D, r: number): void => { const l = m.userData.lower as THREE.Object3D | undefined; if (l) l.rotation.x = r; };
  h.rightArm.rotation.x = -1.47 - recoil * 0.25;
  low(h.rightArm, -0.06);
  h.leftArm.rotation.set(-1.3, 0, 0.62); // the other hand comes across to steady it
  low(h.leftArm, -0.3);
  fist(h.rightArm, 0.8); fist(h.leftArm, 0.6);
}

/** Muzzle flashes, tracers and dust puffs, reused from a small pool. */
export class ShotFx {
  private lines: { m: THREE.Mesh; t: number }[] = [];
  private puffs: { m: THREE.Mesh; t: number }[] = [];
  private flash: THREE.Mesh;
  private flashT = 0;

  constructor(scene: THREE.Scene) {
    const lg = new THREE.BoxGeometry(0.018, 0.018, 1);
    lg.translate(0, 0, 0.5);
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.8, 1.4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.1, 7, 5), new THREE.MeshBasicMaterial({ color: '#b9b2a6', transparent: true, depthWrite: false }));
      m.visible = p.visible = false;
      m.frustumCulled = false;
      scene.add(m, p);
      this.lines.push({ m, t: 0 });
      this.puffs.push({ m: p, t: 0 });
    }
    this.flash = new THREE.Mesh(new THREE.OctahedronGeometry(0.13), new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 5, 2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.flash.visible = false;
    scene.add(this.flash);
  }

  shot(from: THREE.Vector3, to: THREE.Vector3, puff: boolean): void {
    const l = this.lines.reduce((a, b) => (a.t < b.t ? a : b));
    l.t = 0.07;
    l.m.visible = true;
    l.m.position.copy(from);
    l.m.lookAt(to);
    l.m.scale.z = Math.max(0.1, from.distanceTo(to));
    this.flashT = 0.05;
    this.flash.visible = true;
    this.flash.position.copy(from);
    this.flash.scale.setScalar(0.8 + Math.random() * 0.7);
    this.flash.rotation.z = Math.random() * 3;
    if (puff) {
      const p = this.puffs.reduce((a, b) => (a.t < b.t ? a : b));
      p.t = 0.35;
      p.m.visible = true;
      p.m.position.copy(to);
    }
  }

  update(dt: number): void {
    for (const l of this.lines) if (l.t > 0) { l.t -= dt; (l.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, l.t / 0.07); if (l.t <= 0) l.m.visible = false; }
    for (const p of this.puffs) if (p.t > 0) { p.t -= dt; const k = 1 - p.t / 0.35; p.m.scale.setScalar(0.6 + k * 2.6); p.m.position.y += dt * 0.5; (p.m.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - k); if (p.t <= 0) p.m.visible = false; }
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.flash.visible = false; }
  }
}

export interface Ammo { owned: (id: GunId) => boolean; spare: (id: GunId) => number; take: (id: GunId, n: number) => number; quiet: () => boolean }

/** The gun in the player's hand: magazine, fire rate, reloads, recoil. Where bullets go is decided by the caller. */
export class Gunplay {
  gun: GunDef | null = null;
  aiming = false;
  trigger = false;
  recoil = 0;
  ready = 0; // stays up briefly after firing
  reloading = 0;
  private cd = 0;
  private fresh = false;
  private mags: Partial<Record<GunId, number>> = {};
  private models = new Map<GunId, THREE.Group>();
  private hand: THREE.Object3D | null = null;
  ammo: Ammo = { owned: () => false, spare: () => 0, take: () => 0, quiet: () => false };

  attach(hand: THREE.Object3D): void { this.hand = hand; }

  get mag(): number { return this.gun ? this.mags[this.gun.id] ?? 0 : 0; }

  equip(id: GunId | null): boolean {
    if (id && !this.ammo.owned(id)) return false;
    for (const m of this.models.values()) m.visible = false;
    this.gun = id ? GUNS.find((g) => g.id === id)! : null;
    this.trigger = this.aiming = false;
    this.reloading = 0;
    if (this.gun && this.hand) {
      let m = this.models.get(this.gun.id);
      if (!m) { m = buildGun(this.gun.id); this.models.set(this.gun.id, m); this.hand.add(m); }
      m.visible = true;
      this.ready = 1;
      playSfx('reload');
      if (!this.mag) this.fill();
    }
    return true;
  }

  private fill(): void {
    if (!this.gun) return;
    this.mags[this.gun.id] = this.mag + this.ammo.take(this.gun.id, this.gun.mag - this.mag);
  }

  reload(): void {
    if (!this.gun || this.reloading > 0 || this.mag >= this.gun.mag || this.ammo.spare(this.gun.id) <= 0) return;
    this.reloading = this.gun.reload;
    playSfx('reload');
  }

  press(): void { this.trigger = true; this.fresh = true; }
  release(): void { this.trigger = false; }

  /** True on the frames a shot leaves the barrel. */
  update(dt: number): boolean {
    this.cd = Math.max(0, this.cd - dt);
    this.recoil = Math.max(0, this.recoil - dt * 5);
    this.ready = Math.max(0, this.ready - dt);
    const g = this.gun;
    if (!g) return false;
    if (this.reloading > 0) {
      this.reloading -= dt;
      if (this.reloading <= 0) { this.reloading = 0; this.fill(); }
      return false;
    }
    if (!this.trigger || this.cd > 0 || (!g.auto && !this.fresh)) return false;
    this.fresh = false;
    this.ready = 1.2;
    if (this.mag <= 0) { playSfx('click'); this.cd = 0.3; this.reload(); return false; }
    this.mags[g.id] = this.mag - 1;
    this.cd = g.rate;
    this.recoil = 1;
    playSfx(this.ammo.quiet() ? 'shot_quiet' : g.pellets > 1 ? 'shotgun' : 'shot');
    return true;
  }
}
