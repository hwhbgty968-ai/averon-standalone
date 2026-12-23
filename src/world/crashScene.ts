import * as THREE from 'three';
import { buildHuman, type Uniform } from './humans';
import { startSiren, stopSiren } from '../systems/audio';

/**
 * Crash aftermath: smoke and fire on the wrecked car, a fire truck with firefighters putting it out,
 * an ambulance with paramedics, and a police car for big crashes. Everything arrives, works, then leaves.
 * Non-graphic: nobody is shown injured, the crews just treat the player.
 */

export type SceneEvent = 'paramedic_ready' | 'fire_out' | 'cleared';

export interface SceneOpts {
  pos: THREE.Vector3;
  yaw: number;
  fire: boolean;
  injured: boolean;
}

interface Vehicle {
  group: THREE.Group;
  target: THREE.Vector3;
  start: THREE.Vector3;
  arrived: boolean;
  leaving: boolean;
  lights: THREE.MeshBasicMaterial[];
  kind: 'fire' | 'ambulance';
}

const FIRE_UNIFORM: Uniform = { jacket: '#b45309', pants: '#1f2937', hat: '#facc15', stripe: '#e5e7eb' };
const MEDIC_UNIFORM: Uniform = { jacket: '#15803d', pants: '#1e293b', stripe: '#fbbf24' };

function box(w: number, h: number, l: number, color: string, x: number, y: number, z: number, rough = 0.5, metal = 0.2): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

function wheels(g: THREE.Group, w: number, zs: number[]): void {
  const mat = new THREE.MeshStandardMaterial({ color: '#15171c', roughness: 0.85 });
  const rim = new THREE.MeshStandardMaterial({ color: '#cfd5dd', metalness: 0.8, roughness: 0.3 });
  for (const z of zs) {
    for (const sx of [-1, 1]) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.38, 20), mat);
      t.rotation.z = Math.PI / 2;
      t.position.set(sx * (w / 2 - 0.05), 0.55, z);
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.4, 14), rim);
      r.rotation.z = Math.PI / 2;
      r.position.copy(t.position);
      g.add(t, r);
    }
  }
}

function lightBar(g: THREE.Group, y: number, z: number): THREE.MeshBasicMaterial[] {
  const red = new THREE.MeshBasicMaterial({ color: '#ff1e1e' });
  const blue = new THREE.MeshBasicMaterial({ color: '#2a6bff' });
  const a = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.2, 0.34), red);
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.2, 0.34), blue);
  a.position.set(-0.5, y, z);
  b.position.set(0.5, y, z);
  g.add(a, b);
  return [red, blue];
}

function makeAmbulance(): { group: THREE.Group; lights: THREE.MeshBasicMaterial[] } {
  const g = new THREE.Group();
  g.add(box(2.4, 2.3, 3.8, '#f4f6f8', 0, 1.75, -0.7));
  g.add(box(2.38, 1.5, 1.7, '#f4f6f8', 0, 1.35, 1.95));
  g.add(box(2.1, 0.7, 0.08, '#101a2a', 0, 1.8, 2.82, 0.1, 0.8)); // windscreen
  g.add(box(2.42, 0.3, 5.5, '#d62828', 0, 1.2, 0.2)); // stripe
  for (const sx of [-1, 1]) {
    g.add(box(0.06, 0.8, 0.16, '#d62828', sx * 1.21, 2.1, -0.7));
    g.add(box(0.06, 0.16, 0.8, '#d62828', sx * 1.21, 2.1, -0.7));
  }
  g.add(box(2.38, 0.3, 0.2, '#2a2f38', 0, 0.45, 2.9)); // bumper
  wheels(g, 2.4, [-1.9, 1.9]);
  const lights = lightBar(g, 2.98, 0.3);
  return { group: g, lights };
}

function makeFireTruck(): { group: THREE.Group; lights: THREE.MeshBasicMaterial[] } {
  const g = new THREE.Group();
  g.add(box(2.7, 2.4, 4.6, '#c1121f', 0, 1.8, -1.0));
  g.add(box(2.7, 2.0, 1.9, '#c1121f', 0, 1.6, 2.2));
  g.add(box(2.3, 0.75, 0.08, '#101a2a', 0, 2.05, 3.17, 0.1, 0.8));
  g.add(box(2.72, 0.2, 6.2, '#f1f1f1', 0, 1.35, 0.1)); // white stripe
  g.add(box(2.4, 0.18, 0.9, '#d9d9d9', 0, 0.5, 3.15)); // bumper
  // ladder on the roof
  for (const sx of [-0.45, 0.45]) g.add(box(0.1, 0.1, 5.4, '#c8ccd2', sx, 3.2, -0.6, 0.3, 0.7));
  for (let i = 0; i < 10; i++) g.add(box(1.0, 0.06, 0.06, '#c8ccd2', 0, 3.2, -3.0 + i * 0.55, 0.3, 0.7));
  // hose reel panel
  g.add(box(0.06, 1.0, 1.6, '#9ca3af', 1.36, 1.8, -1.2, 0.4, 0.6));
  g.add(box(0.06, 1.0, 1.6, '#9ca3af', -1.36, 1.8, -1.2, 0.4, 0.6));
  wheels(g, 2.7, [-2.2, 2.0]);
  const lights = lightBar(g, 2.78, 1.8);
  return { group: g, lights };
}

export class CrashScene {
  private vehicles: Vehicle[] = [];
  private crew: THREE.Group[] = [];
  private onEvent: (e: SceneEvent, kind?: string) => void;
  public active = false;
  private t = 0;
  private opts: SceneOpts | null = null;
  private hoseStart = -1;
  private fireOutSent = false;
  private medicSent = false;
  private fireLevel = 0;
  readonly fireGroup: THREE.Group;
  /** Not in the scene itself: the light pool renders it, so a fire never changes the light count. */
  readonly fireLight: THREE.PointLight;
  private flames: THREE.Mesh[] = [];
  private embers: THREE.Mesh[] = [];
  private smoke: THREE.Mesh[] = [];
  private smokeGroup: THREE.Group;
  private spray: THREE.Mesh[] = [];
  private nozzle = new THREE.Vector3();
  private leaveAt = 0;
  private smokeLevel = 0;
  private smokePos = new THREE.Vector3();
  private fireTarget = new THREE.Vector3();

  constructor(private scene: THREE.Scene, private ground: (x: number, z: number, y: number) => number, onEvent: (e: SceneEvent, kind?: string) => void) {
    this.onEvent = onEvent;
    this.fireGroup = new THREE.Group();
    const flameVert = `
      uniform float uTime; uniform float uSeed;
      varying vec2 vUv;
      void main(){
        vUv = uv;
        vec3 p = position;
        float h = uv.y;
        float w = sin(uTime*7.0 + uSeed*6.0 + h*6.0) * 0.18 + sin(uTime*13.0 + uSeed*3.0 + h*11.0) * 0.1;
        p.x += w * h * 1.4;
        p.z += cos(uTime*9.0 + uSeed*4.0 + h*7.0) * 0.16 * h * 1.4;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`;
    const flameFrag = `
      uniform float uTime; uniform float uSeed; uniform float uLevel;
      varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float v = 0.0; float a = 0.5; for(int i=0;i<4;i++){ v += a*noise(p); p *= 2.05; a *= 0.5; } return v; }
      void main(){
        float v = vUv.y;
        float u = vUv.x * 6.2831;
        vec2 q = vec2(cos(u)*1.3 + uSeed*9.0, sin(u)*1.3 + v*2.2 - uTime*2.6);
        float n = fbm(q * 1.6);
        float body = 1.0 - smoothstep(0.0, 1.0, v + (n - 0.5) * 0.9);
        body = clamp(body * 1.35, 0.0, 1.0);
        float heat = clamp(body * 0.95 - v * 0.6, 0.0, 1.0);
        vec3 col = mix(vec3(0.75, 0.08, 0.0), vec3(1.0, 0.3, 0.0), smoothstep(0.0, 0.5, heat));
        col = mix(col, vec3(1.0, 0.62, 0.08), smoothstep(0.6, 0.95, heat));
        
        float alpha = body * (1.0 - v * 0.55) * (0.35 + n * 0.9) * uLevel;
        gl_FragColor = vec4(col * 0.42, clamp(alpha * 0.9, 0.0, 1.0));
      }`;
    const tongues: [number, number, number, number, number][] = [
      // x, z, radius, height, seed
      [0, 0, 0.95, 3.6, 0.1], [0.5, 1.2, 0.8, 3.0, 0.3], [-0.6, -1.3, 0.85, 3.2, 0.5], [0.3, -0.5, 0.7, 4.0, 0.7],
      [-0.7, 0.8, 0.65, 2.6, 0.9], [0.8, -1.7, 0.6, 2.4, 0.2], [-0.2, 2.0, 0.6, 2.2, 0.4], [0.0, -2.0, 0.55, 2.0, 0.6],
      [0.9, 0.3, 0.5, 2.8, 0.8], [-0.9, -0.2, 0.5, 2.5, 0.15], [0.1, 0.9, 0.45, 3.4, 0.35], [-0.3, -0.9, 0.45, 3.1, 0.55],
    ];
    for (const [x, z, r, h, seed] of tongues) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uSeed: { value: seed }, uLevel: { value: 1 } },
        vertexShader: flameVert,
        fragmentShader: flameFrag,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const c = new THREE.Mesh(new THREE.ConeGeometry(r, h, 14, 10, true), mat);
      c.position.set(x, 1.0 + h * 0.5, z);
      c.userData.baseY = h * 0.5;
      c.userData.h = h;
      c.userData.seed = seed;
      this.flames.push(c);
      this.fireGroup.add(c);
    }
    // glowing embers
    const em = new THREE.MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < 16; i++) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.045, 5, 4), em);
      e.userData.phase = i / 16;
      e.userData.ox = (Math.random() - 0.5) * 2.2;
      e.userData.oz = (Math.random() - 0.5) * 4.0;
      this.embers.push(e);
      this.fireGroup.add(e);
    }
    this.fireLight = new THREE.PointLight('#ff7a2a', 0, 18, 1.6);
    this.fireLight.position.y = 2.2;
    this.fireGroup.visible = false;
    scene.add(this.fireGroup);

    this.smokeGroup = new THREE.Group();
    const sm = new THREE.MeshBasicMaterial({ color: '#2c2e33', transparent: true, opacity: 0.5, depthWrite: false });
    for (let i = 0; i < 12; i++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.7, 10, 8), sm.clone());
      p.userData.phase = i / 12;
      this.smoke.push(p);
      this.smokeGroup.add(p);
    }
    this.smokeGroup.visible = false;
    scene.add(this.smokeGroup);

    const wm = new THREE.MeshBasicMaterial({ color: '#bfe3ff', transparent: true, opacity: 0.75, depthWrite: false });
    for (let i = 0; i < 18; i++) {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 5), wm);
      d.visible = false;
      this.spray.push(d);
      scene.add(d);
    }
  }

  /** Smoke from a damaged car. level 0 = none, 1 = heavy. Call every frame. */
  public setSmoke(pos: THREE.Vector3, level: number): void {
    this.smokeLevel = level;
    this.smokePos.copy(pos);
  }

  public start(o: SceneOpts): void {
    if (this.active) this.clear(true);
    this.active = true;
    this.opts = o;
    this.t = 0;
    this.fireOutSent = false;
    this.medicSent = !o.injured;
    this.hoseStart = -1;
    this.leaveAt = 0;
    const yaw = o.yaw;
    const r = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const f = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    this.fireTarget.copy(o.pos);
    this.fireLevel = 0;
    this.fireGroup.visible = false;
    if (o.fire) {
      this.fireLevel = 1;
      this.fireGroup.visible = true;
      this.fireGroup.position.copy(o.pos);
    }
    const add = (kind: 'fire' | 'ambulance', target: THREE.Vector3, dir: number): void => {
      const m = kind === 'fire' ? makeFireTruck() : makeAmbulance();
      const start = target.clone().add(new THREE.Vector3(dir * 85, 0, 0));
      start.y = this.ground(start.x, start.z, o.pos.y);
      m.group.position.copy(start);
      m.group.rotation.y = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
      this.scene.add(m.group);
      this.vehicles.push({ group: m.group, target, start, arrived: false, leaving: false, lights: m.lights, kind });
    };
    if (o.fire) add('fire', o.pos.clone().addScaledVector(r, -7.5).addScaledVector(f, -3), 1);
    if (o.injured) add('ambulance', o.pos.clone().addScaledVector(r, 7.0).addScaledVector(f, -2), -1);
    startSiren();
  }

  private spawnCrew(v: Vehicle): void {
    const uniforms = v.kind === 'fire' ? FIRE_UNIFORM : MEDIC_UNIFORM;
    for (let i = 0; i < 2; i++) {
      const h = buildHuman(40 + i + (v.kind === 'fire' ? 0 : 5), false, uniforms);
      h.group.scale.setScalar(1.0);
      const sideX = v.kind === 'fire' ? 1 : -1;
      const toward = this.opts!.pos;
      h.group.position.set(v.target.x + (v.kind === 'fire' ? 3.4 * sideX : 3.2 * sideX) * (i === 0 ? 1 : 1.5), 0, v.target.z + (i ? -1.6 : 1.4));
      h.group.position.y = this.ground(h.group.position.x, h.group.position.z, toward.y);
      h.group.lookAt(toward.x, h.group.position.y, toward.z);
      h.group.userData.kind = v.kind;
      h.group.userData.arms = [h.leftArm, h.rightArm];
      h.group.userData.legs = [h.leftLeg, h.rightLeg];
      h.group.userData.idx = i;
      this.scene.add(h.group);
      this.crew.push(h.group);
    }
  }

  public update(dt: number, simTime: number): void {
    // Smoke from a damaged car (works without an active scene)
    const smokeOn = this.smokeLevel > 0.05 || (this.fireLevel > 0 && this.fireGroup.visible);
    this.smokeGroup.visible = smokeOn;
    if (smokeOn) {
      const lvl = Math.max(this.smokeLevel, this.fireLevel);
      this.smokeGroup.position.copy(this.smokePos.lengthSq() > 0 ? this.smokePos : this.fireTarget);
      for (const p of this.smoke) {
        const ph = (p.userData.phase + simTime * 0.22) % 1;
        p.position.set(Math.sin(ph * 6 + p.userData.phase * 20) * 0.5 * (1 + ph), 1.2 + ph * 5.5, Math.cos(ph * 5 + p.userData.phase * 9) * 0.4);
        const s = (0.5 + ph * 1.9) * (0.5 + lvl * 0.7);
        p.scale.setScalar(s);
        (p.material as THREE.MeshBasicMaterial).opacity = (1 - ph) * 0.5 * Math.min(1, lvl + 0.2);
      }
    }
    // Fire flicker
    if (this.fireGroup.visible) {
      for (const c of this.flames) {
        const m = c.material as THREE.ShaderMaterial;
        m.uniforms.uTime.value = simTime;
        m.uniforms.uLevel.value = Math.min(1, this.fireLevel * 1.25);
        const lvl = Math.max(0.05, this.fireLevel);
        const flick = 0.9 + 0.12 * Math.sin(simTime * 9 + c.userData.seed * 17);
        c.scale.set(lvl > 0.5 ? 1 : 0.6 + lvl * 0.8, lvl * flick, lvl > 0.5 ? 1 : 0.6 + lvl * 0.8);
        c.position.y = 1.0 + c.userData.baseY * c.scale.y;
      }
      for (const e of this.embers) {
        const ph = (e.userData.phase + simTime * 0.45) % 1;
        e.position.set(e.userData.ox + Math.sin(ph * 9 + e.userData.phase * 30) * 0.5, 1.2 + ph * 6, e.userData.oz + Math.cos(ph * 7) * 0.5);
        e.scale.setScalar((1 - ph) * (0.6 + this.fireLevel));
        e.visible = this.fireLevel > 0.1;
      }
      this.fireLight.intensity = (7 + Math.sin(simTime * 18) * 2 + Math.sin(simTime * 31) * 1.2) * this.fireLevel;
      if (this.fireLevel <= 0) this.fireGroup.visible = false;
    }
    if (!this.active || !this.opts) {
      for (const d of this.spray) d.visible = false;
      return;
    }
    this.t += dt;
    const flash = Math.sin(this.t * 14) > 0;

    for (const v of this.vehicles) {
      v.lights[0].color.set(flash ? '#ff1e1e' : '#3a0505');
      v.lights[1].color.set(flash ? '#0b1a55' : '#2a6bff');
      const dest = v.leaving ? v.start : v.target;
      const to = dest.clone().sub(v.group.position);
      to.y = 0;
      const d = to.length();
      if (d > 0.6) {
        const speed = Math.min(26, Math.max(4, d * 1.4)) * (v.leaving ? 1.1 : 1);
        v.group.position.addScaledVector(to.normalize(), Math.min(d, speed * dt));
        const y = this.ground(v.group.position.x, v.group.position.z, v.group.position.y);
        v.group.position.y += (y - v.group.position.y) * Math.min(1, dt * 9);
        v.group.rotation.y = Math.atan2(to.x, to.z);
      } else if (!v.leaving && !v.arrived) {
        v.arrived = true;
        v.group.rotation.y = this.opts.yaw;
        this.spawnCrew(v);
        if (v.kind === 'fire') this.hoseStart = this.t;
        if (v.kind === 'ambulance' && !this.medicSent) {
          this.medicSent = true;
          this.onEvent('paramedic_ready', 'paramedic');
        }
      }
    }

    // Hose: firefighters spray, fire shrinks, then goes out
    if (this.hoseStart >= 0 && this.fireLevel > 0) {
      const hosing = this.t - this.hoseStart;
      this.fireLevel = Math.max(0, 1 - hosing / 8);
      const ff = this.crew.find((c) => c.userData.kind === 'fire');
      if (ff) {
        this.nozzle.set(ff.position.x, ff.position.y + 1.6, ff.position.z);
        const tgt = new THREE.Vector3(this.fireTarget.x, this.fireTarget.y + 1.2, this.fireTarget.z);
        this.spray.forEach((dd, i) => {
          const ph = ((this.t * 1.6 + i / this.spray.length) % 1);
          dd.visible = true;
          dd.position.lerpVectors(this.nozzle, tgt, ph);
          dd.position.y += Math.sin(ph * Math.PI) * 1.1;
        });
      }
      if (this.fireLevel <= 0 && !this.fireOutSent) {
        this.fireOutSent = true;
        for (const dd of this.spray) dd.visible = false;
        this.smokeLevel = Math.max(this.smokeLevel, 0.4);
        this.onEvent('fire_out', 'firefighter');
      }
    }
    if (this.leaveAt === 0 && this.vehicles.length > 0 && this.vehicles.every((v) => v.arrived)) this.leaveAt = this.t + (this.opts.fire ? 26 : 45);
    if (this.leaveAt === 0 && this.t > 90) this.leaveAt = this.t;

    // Crew idle animation
    for (const c of this.crew) {
      const [la, ra] = c.userData.arms as THREE.Mesh[];
      const t = simTime + (c.userData.idx as number) * 1.7;
      const working = c.userData.kind === 'fire' && this.fireLevel > 0;
      ra.rotation.x = working ? -1.2 + Math.sin(t * 3) * 0.1 : -0.3 + Math.sin(t * 1.4) * 0.12;
      la.rotation.x = working ? -1.0 : 0.05;
      const lo = ra.userData.lower as THREE.Object3D | undefined;
      if (lo) lo.rotation.x = working ? -0.5 : -0.4;
    }

    if (this.leaveAt > 0 && this.t >= this.leaveAt) {
      for (const v of this.vehicles) v.leaving = true;
      for (const c of this.crew) c.visible = false;
      if (this.vehicles.every((v) => Math.hypot(v.group.position.x - v.start.x, v.group.position.z - v.start.z) < 1.5)) this.clear(false);
    }
  }

  public clear(silent: boolean): void {
    for (const v of this.vehicles) {
      this.scene.remove(v.group);
    }
    for (const c of this.crew) this.scene.remove(c);
    this.vehicles = [];
    this.crew = [];
    for (const d of this.spray) d.visible = false;
    this.active = false;
    stopSiren();
    if (!silent) this.onEvent('cleared');
  }

  public setFirePos(p: THREE.Vector3): void {
    this.fireGroup.position.copy(p);
  }
}
