import * as THREE from 'three';
import type { Solids } from './solids';
import { loadPolyHavenAsphalt } from './viceAtmosphere';

export interface StuntJumpDef {
  id: string;
  name: string;
  x: number;
  z: number;
  yaw: number;
  length: number;
  width: number;
  height: number;
}

export const STUNT_JUMPS: StuntJumpDef[] = [
  { id: 'skyway_west', name: 'West Harbour Launch', x: -215, z: 80, yaw: Math.PI / 2, length: 14, width: 6.5, height: 2.6 },
  { id: 'skyway_east', name: 'Eastside Pier Jump', x: 215, z: 80, yaw: -Math.PI / 2, length: 14, width: 6.5, height: 2.6 },
  { id: 'avenue_leap', name: 'Midtown Avenue Ramp', x: 144, z: 132, yaw: Math.PI / 2, length: 12, width: 6.0, height: 2.3 },
];

export const FLYOVER_Z = 80;
export const FLYOVER_DECK_Y = 5.8;

/**
 * Builds AVERON's drivable multi-level elevation infrastructure:
 * - The AVERON Skyway (drivable elevated flyover along z = 80 with smooth 7.7% on/off ramps)
 * - Lit underpass clearance portals where cross-avenues pass underneath
 * - Coastal hillside overlook terrace with retaining walls
 * - 3 glowing stunt jump ramps with air-time / distance tracking
 *
 * All walkable/drivable surfaces register into `solids` using smooth steps (< STEP = 0.6m)
 * so cars (with real suspension pitch) and pedestrians glide seamlessly up and over!
 */
export class ElevationSystem {
  public readonly group = new THREE.Group();
  private stuntCooldown = 0;
  private activeJump: { id: string; name: string; startX: number; startZ: number; peakY: number; airSec: number } | null = null;
  private wasAirborne = false;

  constructor(scene: THREE.Scene, solids: Solids) {
    this.buildSkywayFlyover(solids);
    this.buildCoastalOverlook(solids);
    this.buildStuntJumps(solids);
    scene.add(this.group);
  }

  private buildSkywayFlyover(solids: Solids): void {
    const z = FLYOVER_Z;
    const deckY = FLYOVER_DECK_Y;
    const deckW = 11.4;
    const deckLen = 220; // x = -110 .. +110
    const rampLen = 75;  // 5.8 / 75 = 7.7% smooth grade!

    const phAsphalt = loadPolyHavenAsphalt(20, 2);
    const asphaltMat = new THREE.MeshStandardMaterial(
      phAsphalt
        ? {
            color: '#9ca3af',
            map: phAsphalt.map,
            normalMap: phAsphalt.normalMap,
            normalScale: new THREE.Vector2(0.85, 0.85),
            roughnessMap: phAsphalt.roughnessMap,
            roughness: 0.62,
            metalness: 0.14,
          }
        : { color: '#222834', roughness: 0.58, metalness: 0.12 }
    );
    const concreteMat = new THREE.MeshStandardMaterial({ color: '#647082', roughness: 0.85, metalness: 0.08 });
    const railMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.4, metalness: 0.65 });
    const stripeMat = new THREE.MeshBasicMaterial({ color: '#facc15' });
    const cyanLed = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    const amberLed = new THREE.MeshBasicMaterial({ color: '#f59e0b' });

    // 1. Main Elevated Deck (x = -110 to +110, y = 5.8, thickness = 0.7 -> clearance 5.1m underneath!)
    const deck = new THREE.Mesh(new THREE.BoxGeometry(deckLen, 0.7, deckW), asphaltMat);
    deck.position.set(0, deckY - 0.35, z);
    deck.receiveShadow = true;
    deck.castShadow = true;
    this.group.add(deck);
    solids.box(0, z, deckLen, deckW, deckY - 0.7, deckY);

    // Dashed yellow center line along deck
    for (let x = -102; x <= 102; x += 12) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(6, 0.04, 0.24), stripeMat);
      dash.position.set(x, deckY + 0.02, z);
      this.group.add(dash);
    }

    // Side concrete parapets + guardrails + cyan underside LED edge strips
    for (const side of [-1, 1]) {
      const rz = z + side * (deckW / 2 - 0.3);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(deckLen, 0.95, 0.55), concreteMat);
      wall.position.set(0, deckY + 0.45, rz);
      this.group.add(wall);
      solids.box(0, rz, deckLen, 0.55, deckY, deckY + 0.95);

      const rail = new THREE.Mesh(new THREE.BoxGeometry(deckLen, 0.14, 0.14), railMat);
      rail.position.set(0, deckY + 1.15, rz);
      this.group.add(rail);

      const led = new THREE.Mesh(new THREE.BoxGeometry(deckLen, 0.12, 0.14), cyanLed);
      led.position.set(0, deckY - 0.72, z + side * (deckW / 2 - 0.1));
      this.group.add(led);
    }

    // Support piers positioned cleanly OUTSIDE cross-avenues (xs = -44, 50.67)
    const pierXs = [-104, -74, -18, 20, 78, 104];
    for (const px of pierXs) {
      for (const side of [-1, 1]) {
        const pz = z + side * (deckW / 2 - 1.2);
        const pier = new THREE.Mesh(new THREE.BoxGeometry(1.5, deckY - 0.7, 1.5), concreteMat);
        pier.position.set(px, (deckY - 0.7) / 2, pz);
        pier.castShadow = true;
        pier.receiveShadow = true;
        this.group.add(pier);
        solids.box(px, pz, 1.5, 1.5, 0, deckY - 0.7);
      }
      // Crossbeam cap
      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.65, deckW), concreteMat);
      cap.position.set(px, deckY - 0.95, z);
      this.group.add(cap);
    }

    // Overhead Skyway Streetlamps every 36m
    for (let lx = -90; lx <= 90; lx += 36) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 6.2, 6), railMat);
      pole.position.set(lx, deckY + 3.1, z - deckW / 2 + 0.3);
      this.group.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 2.4), railMat);
      arm.position.set(lx, deckY + 6.1, z - deckW / 2 + 1.4);
      this.group.add(arm);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 0.45), amberLed);
      head.position.set(lx, deckY + 6.0, z - deckW / 2 + 2.5);
      this.group.add(head);
    }

    // Lit Underpass Clearance Strips where Cross-Avenues (-44 and 50.67) pass underneath
    for (const ux of [-44, 50.67]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(18, 0.18, 0.5), amberLed);
      strip.position.set(ux, deckY - 0.75, z);
      this.group.add(strip);
    }

    // 2. Smooth West & East On/Off Ramps (28 steps each -> 0.207m rise per step, super smooth!)
    const steps = 28;
    const stepLen = rampLen / steps;
    for (const dir of [-1, 1]) {
      // Visual sloped ramp slab
      const slopeAngle = Math.atan2(deckY, rampLen);
      const hyp = Math.hypot(rampLen, deckY);
      const rampCenterX = dir * (deckLen / 2 + rampLen / 2);
      const visualRamp = new THREE.Mesh(new THREE.BoxGeometry(hyp, 0.65, deckW), asphaltMat);
      visualRamp.position.set(rampCenterX, deckY / 2 - 0.3, z);
      visualRamp.rotation.z = dir === -1 ? slopeAngle : -slopeAngle;
      visualRamp.receiveShadow = true;
      this.group.add(visualRamp);

      // Retaining side walls under ramp + guardrails
      for (const side of [-1, 1]) {
        const rz = z + side * (deckW / 2 - 0.25);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(hyp, 0.85, 0.45), concreteMat);
        rail.position.set(rampCenterX, deckY / 2 + 0.4, rz);
        rail.rotation.z = dir === -1 ? slopeAngle : -slopeAngle;
        this.group.add(rail);
      }

      // Smooth solid floor steps registered into `solids`
      for (let i = 0; i < steps; i++) {
        const frac = (i + 0.5) / steps;
        const yTop = deckY * (1 - frac);
        const sx = dir * (deckLen / 2 + frac * rampLen);
        solids.box(sx, z, stepLen + 0.4, deckW - 0.6, Math.max(0, yTop - 0.65), yTop);
      }
    }
  }

  private buildCoastalOverlook(solids: Solids): void {
    // Raised scenic coastal terrace overlooking the beach & ocean at x = -170, z = 128
    const ox = -170;
    const oz = 128;
    const h = 3.2;
    const stoneMat = new THREE.MeshStandardMaterial({ color: '#7c766e', roughness: 0.88 });
    const deckMat = new THREE.MeshStandardMaterial({ color: '#b4afa4', roughness: 0.72 });
    const railMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.6, roughness: 0.3 });

    const plat = new THREE.Mesh(new THREE.BoxGeometry(34, h, 20), stoneMat);
    plat.position.set(ox, h / 2, oz);
    plat.receiveShadow = true;
    plat.castShadow = true;
    this.group.add(plat);
    solids.box(ox, oz, 34, 20, 0, h);

    const top = new THREE.Mesh(new THREE.BoxGeometry(34.4, 0.2, 20.4), deckMat);
    top.position.set(ox, h + 0.05, oz);
    this.group.add(top);

    // Glass-style oceanfront parapet on the South edge
    const rail = new THREE.Mesh(new THREE.BoxGeometry(34, 0.9, 0.25), railMat);
    rail.position.set(ox, h + 0.55, oz + 9.8);
    this.group.add(rail);
    solids.box(ox, oz + 9.8, 34, 0.3, h, h + 1.0);

    // Wide sloped ramp connecting terrace down to the boulevard on the North side
    const rampSteps = 16;
    const rampLen = 28;
    const stepL = rampLen / rampSteps;
    const slope = Math.atan2(h, rampLen);
    const visual = new THREE.Mesh(new THREE.BoxGeometry(8, 0.4, Math.hypot(rampLen, h)), deckMat);
    visual.position.set(ox, h / 2 - 0.15, oz - 10 - rampLen / 2);
    visual.rotation.x = slope;
    this.group.add(visual);
    for (let i = 0; i < rampSteps; i++) {
      const f = (i + 0.5) / rampSteps;
      const yTop = h * (1 - f);
      solids.box(ox, oz - 10 - f * rampLen, 8, stepL + 0.3, 0, yTop);
    }
  }

  private buildStuntJumps(solids: Solids): void {
    const rampMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.65, metalness: 0.25 });
    const glowMat = new THREE.MeshBasicMaterial({ color: '#f97316' });

    for (const j of STUNT_JUMPS) {
      const g = new THREE.Group();
      g.position.set(j.x, 0, j.z);
      g.rotation.y = j.yaw;

      const angle = Math.atan2(j.height, j.length);
      const hyp = Math.hypot(j.length, j.height);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(j.width, 0.35, hyp), rampMat);
      deck.position.set(0, j.height / 2, 0);
      deck.rotation.x = -angle;
      g.add(deck);

      // Glowing launch stripes
      for (const s of [-1, 1]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, hyp), glowMat);
        strip.position.set(s * (j.width / 2 - 0.18), j.height / 2 + 0.18, 0);
        strip.rotation.x = -angle;
        g.add(strip);
      }
      this.group.add(g);

      // Register smooth solid ramp slices along its local Z axis
      const slices = 10;
      const sl = j.length / slices;
      const sin = Math.sin(j.yaw);
      const cos = Math.cos(j.yaw);
      for (let i = 0; i < slices; i++) {
        const f = (i + 0.5) / slices;
        const localZ = -j.length / 2 + f * j.length;
        const wx = j.x + sin * localZ;
        const wz = j.z + cos * localZ;
        const yTop = j.height * f;
        solids.box(wx, wz, j.width, sl + 0.3, 0, yTop, j.yaw);
      }
    }
  }

  /**
   * Track stunt jump launches and landings. Returns a completed stunt bonus when landing!
   */
  public tickStunt(
    dt: number,
    driving: boolean,
    carPos: THREE.Vector3,
    speedKmh: number
  ): { name: string; distanceM: number; reward: number } | null {
    if (this.stuntCooldown > 0) this.stuntCooldown -= dt;
    if (!driving) {
      this.activeJump = null;
      this.wasAirborne = false;
      return null;
    }

    // Detect launching off any stunt ramp at speed
    if (!this.activeJump && this.stuntCooldown <= 0 && speedKmh >= 48 && carPos.y > 1.4) {
      for (const j of STUNT_JUMPS) {
        if (Math.hypot(carPos.x - j.x, carPos.z - j.z) < j.length * 0.9) {
          this.activeJump = { id: j.id, name: j.name, startX: carPos.x, startZ: carPos.z, peakY: carPos.y, airSec: 0 };
          this.wasAirborne = true;
          break;
        }
      }
    }

    if (this.activeJump) {
      this.activeJump.airSec += dt;
      this.activeJump.peakY = Math.max(this.activeJump.peakY, carPos.y);
      const landed = this.wasAirborne && carPos.y <= 0.45 && this.activeJump.airSec > 0.35;
      if (landed || this.activeJump.airSec > 6) {
        const dist = Math.round(Math.hypot(carPos.x - this.activeJump.startX, carPos.z - this.activeJump.startZ));
        const name = this.activeJump.name;
        this.activeJump = null;
        this.wasAirborne = false;
        this.stuntCooldown = 4;
        if (dist >= 14) {
          const reward = Math.min(1500, Math.round(200 + dist * 14));
          return { name, distanceM: dist, reward };
        }
      }
    }
    return null;
  }
}
