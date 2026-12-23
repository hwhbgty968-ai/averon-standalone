import * as THREE from 'three';
import { buildTruck, carMaterial } from './cars';
import { NOISE } from './cinematic';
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

function makeTruck(kind: 'fire' | 'ambulance'): { group: THREE.Group; lights: THREE.MeshBasicMaterial[] } {
  const g = new THREE.Group(), m = new THREE.Mesh(buildTruck(kind), carMaterial());
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  return { group: g, lights: lightBar(g, kind === 'fire' ? 2.83 : 2.96, kind === 'fire' ? 2.75 : 0.9) };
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
  private smoke: THREE.Sprite[] = [];
  private smokeGroup: THREE.Group;
  private spray: THREE.Sprite[] = [];
  private nozzle = new THREE.Vector3();
  private leaveAt = 0;
  private smokeLevel = 0;
  private smokePos = new THREE.Vector3();
  private fireTarget = new THREE.Vector3();

  /** Fire, smoke and spray, which must stay out of depth-only passes. */
  get soft(): THREE.Object3D[] { return [this.fireGroup, this.smokeGroup, ...this.spray]; }

  constructor(private scene: THREE.Scene, private ground: (x: number, z: number, y: number) => number, onEvent: (e: SceneEvent, kind?: string) => void) {
    this.onEvent = onEvent;
    this.fireGroup = new THREE.Group();
    // Tongues of fire: sheets that turn to face you, torn into shape by rising noise
    const flameVert = `
      uniform float uSeed; uniform vec2 uSize; varying vec2 vUv;
      void main(){
        vUv = uv;
        vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.);
        vec3 up = (viewMatrix * vec4(0., 1., 0., 0.)).xyz;
        c.xyz += vec3(1., 0., 0.) * position.x * uSize.x + up * (position.y + .5) * uSize.y * length(modelMatrix[1].xyz);
        gl_Position = projectionMatrix * c;
      }`;
    const flameFrag = `
      uniform float uTime, uSeed, uLevel; varying vec2 vUv;
      ${NOISE}
      float fb(vec2 p){ return cfN(p) * .5 + cfN(p * 2.1 + 3.) * .28 + cfN(p * 4.3 + 7.) * .15 + cfN(p * 8.9) * .07; }
      void main(){
        float v = vUv.y, x = (vUv.x - .5) * 2.;
        x += (fb(vec2(uSeed * 19., v * 1.7 - uTime * 1.9)) - .5) * 1.5 * v;
        float n = fb(vec2(vUv.x * 3.2 + uSeed * 31., v * 2.4 - uTime * 2.7)), n2 = fb(vec2(vUv.x * 7. - uSeed * 11., v * 4.6 - uTime * 4.4));
        float shape = 1. - smoothstep(.0, 1., abs(x) / (.82 * pow(1. - v, .62) + .02));
        float f = shape * 1.5 + (n - .5) * 1.7 + (n2 - .5) * .8 - v * .62 - .14;
        f *= smoothstep(0., .07, v) * smoothstep(1., .82, abs(vUv.x - .5) * 2.);
        float a = smoothstep(.12, .5, f) * uLevel; if (a < .01) discard;
        vec3 c = mix(vec3(.85, .07, .01), vec3(2.2, .55, .05), smoothstep(.15, .6, f));
        c = mix(c, vec3(3.4, 1.9, .5), smoothstep(.6, 1.1, f));
        c = mix(vec3(.05, .03, .03), c, smoothstep(.1, .34, f)); // sooty edges
        gl_FragColor = vec4(c * (1. - v * .25), a * .8);
      }`;
    const sheet = new THREE.PlaneGeometry(1, 1);
    for (const [x, z, w, h, seed] of [[0, 0.3, 2.6, 3.5, 0.1], [0.4, 1.3, 1.9, 2.5, 0.3], [-0.4, -1.2, 2.1, 2.7, 0.5], [0.6, -0.4, 1.4, 1.9, 0.7], [-0.6, 0.7, 1.5, 2.1, 0.9], [0.1, 1.9, 1.3, 1.5, 0.2]]) {
      const mat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uSeed: { value: seed }, uLevel: { value: 1 }, uSize: { value: new THREE.Vector2(w, h) } }, vertexShader: flameVert, fragmentShader: flameFrag, transparent: true, depthWrite: false });
      const c = new THREE.Mesh(sheet, mat);
      c.position.set(x, 0.55, z);
      c.frustumCulled = false;
      c.renderOrder = 5;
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
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const cx = cv.getContext('2d')!;
    for (let i = 0; i < 34; i++) { // one lumpy ball of smoke
      const a = i * 2.4, r = Math.sqrt(i) * 6.6, px = 64 + Math.cos(a) * r, py = 64 + Math.sin(a) * r, s = 13 + ((i * 7) % 13), q = cx.createRadialGradient(px, py, 0, px, py, s);
      q.addColorStop(0, `rgba(${150 + ((i * 41) % 100)},${150 + ((i * 41) % 100)},${150 + ((i * 41) % 100)},.3)`); q.addColorStop(1, 'rgba(180,180,180,0)');
      cx.fillStyle = q; cx.fillRect(0, 0, 128, 128);
    }
    const puff = new THREE.CanvasTexture(cv);
    for (let i = 0; i < 18; i++) {
      const p = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, color: '#3a3b3f', transparent: true, opacity: 0.5, depthWrite: false, rotation: i * 1.9 }));
      p.userData.phase = i / 18;
      p.renderOrder = 4;
      this.smoke.push(p);
      this.smokeGroup.add(p);
    }
    this.smokeGroup.visible = false;
    scene.add(this.smokeGroup);

    for (let i = 0; i < 40; i++) {
      const d = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, color: '#dcebf5', transparent: true, opacity: 0.55, depthWrite: false, rotation: i }));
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
      const m = makeTruck(kind);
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
        const s = (1.1 + ph * 3.6) * (0.5 + lvl * 0.7);
        p.scale.setScalar(s);
        p.material.opacity = Math.min(1, ph * 8) * (1 - ph) * 0.75 * Math.min(1, lvl + 0.2);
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
          dd.scale.setScalar(0.12 + ph * ph * 1.5);
          dd.material.opacity = 0.75 - ph * 0.45;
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
