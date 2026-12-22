import * as THREE from 'three';

export interface LightSource {
  pos: THREE.Vector3;
  color: THREE.Color;
  intensity: number;
  distance: number;
  decay: number;
  /** Outdoor lamps only burn after dusk. */
  night: boolean;
}

export const toSource = (l: THREE.PointLight, night: boolean): LightSource => {
  l.updateWorldMatrix(true, false);
  return { pos: new THREE.Vector3().setFromMatrixPosition(l.matrixWorld), color: l.color.clone(), intensity: l.intensity, distance: l.distance || 40, decay: l.decay, night };
};

/**
 * A handful of real lights that travel to wherever they matter. The number of lights never changes while playing, so
 * the graphics card never has to rebuild its shaders mid-game (which is what causes hitches when entering buildings).
 */
export class LightPool {
  private lights: THREE.PointLight[] = [];
  private holds: (LightSource | null)[] = [];
  sources: LightSource[] = [];

  constructor(scene: THREE.Scene, max: number) {
    for (let i = 0; i < max; i++) {
      const l = new THREE.PointLight('#ffffff', 0, 30, 1.4);
      l.position.set(0, -200, 0);
      scene.add(l);
      this.lights.push(l);
      this.holds.push(null);
    }
  }

  setCount(n: number): void {
    this.lights.forEach((l, i) => { l.visible = i < n; });
  }

  /** Jump straight to the right lights (used under a fade, when changing rooms). */
  snap(): void {
    this.holds.fill(null);
    for (const l of this.lights) l.intensity = 0;
  }

  update(dt: number, at: THREE.Vector3, dusk: number, indoor: LightSource[] | null): void {
    const n = this.lights.filter((l) => l.visible).length;
    const list = indoor ?? this.sources;
    const lit = (s: LightSource): number => s.intensity * (s.night ? dusk : 1);
    const want = list.filter((s) => lit(s) > 0.01).sort((a, b) => a.pos.distanceTo(at) - a.distance * 0.3 - (b.pos.distanceTo(at) - b.distance * 0.3)).slice(0, n);
    const free = want.filter((s) => !this.holds.includes(s));
    const k = Math.min(1, dt * 5);
    for (let i = 0; i < n; i++) {
      const l = this.lights[i];
      let s = this.holds[i];
      if (!s || !want.includes(s)) {
        l.intensity *= 1 - k * 1.6 > 0 ? 1 - k * 1.6 : 0;
        if (s && l.intensity > 0.4) continue;
        s = this.holds[i] = free.shift() ?? null;
        if (!s) { l.intensity = 0; continue; }
        l.color.copy(s.color);
        l.distance = s.distance;
        l.decay = s.decay;
      }
      l.position.copy(s.pos);
      l.intensity += (lit(s) - l.intensity) * (indoor ? 1 : k);
    }
  }
}
