import * as THREE from 'three';
import { STREET_RACES, type GarageState, type StreetRaceDef } from '../systems/garageAndRaces';

export interface ActiveRaceStatus {
  race: StreetRaceDef;
  cpIdx: number;
  total: number;
  elapsedSec: number;
  distToNext: number;
}

export interface RaceFinishResult {
  race: StreetRaceDef;
  elapsedSec: number;
  beatPar: boolean;
  prize: number;
  isNewBest: boolean;
}

/**
 * 3D Street Race checkpoint rings + Mod Shop visual attachments (neon underglow & carbon GT spoiler).
 */
export class RacesAndModsWorld {
  private readonly group = new THREE.Group();
  private activeRing: THREE.Mesh;
  private activeBeam: THREE.Mesh;
  private nextRing: THREE.Mesh;

  private activeRace: StreetRaceDef | null = null;
  private cpIdx = 0;
  private elapsedSec = 0;

  private modGroupName = '__averon_car_mods__';

  constructor(scene: THREE.Scene) {
    const ringGeo = new THREE.TorusGeometry(4.4, 0.24, 12, 32);
    ringGeo.rotateX(Math.PI / 2);
    this.activeRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: '#f59e0b', transparent: true, opacity: 0.92 })
    );
    this.activeBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(4.2, 4.2, 26, 20, 1, true),
      new THREE.MeshBasicMaterial({ color: '#f59e0b', transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false })
    );
    this.nextRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.42 })
    );

    this.activeRing.visible = false;
    this.activeBeam.visible = false;
    this.nextRing.visible = false;
    this.group.add(this.activeRing, this.activeBeam, this.nextRing);
    scene.add(this.group);
  }

  public isRacing(): boolean {
    return this.activeRace !== null;
  }

  public startRace(raceId: string): StreetRaceDef | null {
    const def = STREET_RACES.find((r) => r.id === raceId) ?? null;
    if (!def) return null;
    this.activeRace = def;
    this.cpIdx = 0;
    this.elapsedSec = 0;
    this.placeMarkers();
    return def;
  }

  public cancelRace(): void {
    this.activeRace = null;
    this.activeRing.visible = false;
    this.activeBeam.visible = false;
    this.nextRing.visible = false;
  }

  public getActiveTarget(): { x: number; z: number; label: string } | null {
    if (!this.activeRace) return null;
    const cp = this.activeRace.checkpoints[this.cpIdx];
    return { x: cp.x, z: cp.z, label: `${this.activeRace.name} (${this.cpIdx + 1}/${this.activeRace.checkpoints.length})` };
  }

  private placeMarkers(): void {
    if (!this.activeRace) return;
    const cp = this.activeRace.checkpoints[this.cpIdx];
    const y = (cp.y ?? 0) + 0.5;
    this.activeRing.position.set(cp.x, y, cp.z);
    this.activeBeam.position.set(cp.x, y + 13, cp.z);
    this.activeRing.visible = true;
    this.activeBeam.visible = true;

    const next = this.activeRace.checkpoints[this.cpIdx + 1];
    if (next) {
      this.nextRing.position.set(next.x, (next.y ?? 0) + 0.5, next.z);
      this.nextRing.visible = true;
    } else {
      this.nextRing.visible = false;
    }
  }

  public tickRace(
    dt: number,
    carPos: THREE.Vector3,
    bestTimes: Record<string, number>
  ): { status: ActiveRaceStatus | null; checkpointHit?: number; finished?: RaceFinishResult } {
    if (!this.activeRace) return { status: null };
    this.elapsedSec += dt;
    this.activeRing.rotation.z += dt * 1.4;
    const pulse = 1 + Math.sin(this.elapsedSec * 5) * 0.05;
    this.activeRing.scale.set(pulse, pulse, 1);

    const cp = this.activeRace.checkpoints[this.cpIdx];
    const dist = Math.hypot(carPos.x - cp.x, carPos.z - cp.z);
    if (dist <= 7.2) {
      this.cpIdx += 1;
      if (this.cpIdx >= this.activeRace.checkpoints.length) {
        const race = this.activeRace;
        const elapsedSec = Math.round(this.elapsedSec * 10) / 10;
        const beatPar = elapsedSec <= race.parSec;
        const prevBest = bestTimes[race.id];
        const isNewBest = prevBest === undefined || elapsedSec < prevBest;
        const prize = beatPar ? race.prize : Math.round(race.prize * 0.35);
        this.cancelRace();
        return { status: null, finished: { race, elapsedSec, beatPar, prize, isNewBest } };
      }
      this.placeMarkers();
      return {
        status: {
          race: this.activeRace,
          cpIdx: this.cpIdx,
          total: this.activeRace.checkpoints.length,
          elapsedSec: this.elapsedSec,
          distToNext: Math.hypot(
            carPos.x - this.activeRace.checkpoints[this.cpIdx].x,
            carPos.z - this.activeRace.checkpoints[this.cpIdx].z
          ),
        },
        checkpointHit: this.cpIdx,
      };
    }

    return {
      status: {
        race: this.activeRace,
        cpIdx: this.cpIdx,
        total: this.activeRace.checkpoints.length,
        elapsedSec: this.elapsedSec,
        distToNext: dist,
      },
    };
  }

  /**
   * Apply visual mods (paint tint, neon underglow strip + light, carbon GT spoiler) to the player's car group.
   */
  public applyCarMods(carGroup: THREE.Group, garage: GarageState): void {
    // 1. Update car paint uniform if present on the CarRig
    const rig = carGroup.userData.car as { shell?: THREE.Object3D; paint?: THREE.Color } | undefined;
    if (rig?.paint) {
      rig.paint.set(garage.paintHex);
    } else {
      // Fallback: tint any StandardMaterial mesh with vertexColors=false or paint material
      carGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
          const u = (obj.material.userData as { shader?: { uniforms?: { uPaint?: { value: THREE.Color } } } })?.shader;
          if (u?.uniforms?.uPaint) u.uniforms.uPaint.value.set(garage.paintHex);
        }
      });
    }

    // 2. Rebuild attached mod group (underglow + GT spoiler)
    const old = carGroup.getObjectByName(this.modGroupName);
    if (old) carGroup.remove(old);

    const modGrp = new THREE.Group();
    modGrp.name = this.modGroupName;

    if (garage.underglowHex) {
      const glowMat = new THREE.MeshBasicMaterial({ color: garage.underglowHex, transparent: true, opacity: 0.9 });
      for (const sx of [-0.9, 0.9]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 3.4), glowMat);
        bar.position.set(sx, 0.16, 0);
        modGrp.add(bar);
      }
      const underLight = new THREE.PointLight(garage.underglowHex, 6.5, 8.5);
      underLight.position.set(0, 0.28, 0);
      modGrp.add(underLight);
    }

    if (garage.spoiler) {
      const carbonMat = new THREE.MeshStandardMaterial({ color: '#111827', metalness: 0.55, roughness: 0.3 });
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.06, 0.34), carbonMat);
      wing.position.set(0, 1.18, -2.06);
      wing.rotation.x = 0.08;
      modGrp.add(wing);
      for (const sx of [-0.66, 0.66]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.14), carbonMat);
        strut.position.set(sx, 1.03, -2.04);
        modGrp.add(strut);
      }
    }

    carGroup.add(modGrp);
  }
}
