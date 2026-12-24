import * as THREE from 'three';
import { WORLD_FX } from './cinematic';

const MARKS = 900, PUFFS = 90, SPARKS = 70;

/** Rubber on the road, smoke off the tyres and sparks off the bodywork. Fixed buffers, three draws, no garbage. */
export class CarFx {
  private marks: THREE.Mesh;
  private mp = new Float32Array(MARKS * 4 * 3);
  private ma = new Float32Array(MARKS * 4);
  private next = 0;
  private last: (THREE.Vector3 | null)[] = [null, null];
  private puffs: THREE.InstancedMesh;
  private puffLife = new Float32Array(PUFFS);
  private puff = Array.from({ length: PUFFS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), age: 9, life: 1, size: 1 }));
  private np = 0;
  private owed = 0;
  private sparks: THREE.LineSegments;
  private spark = Array.from({ length: SPARKS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0 }));
  private ns = 0;
  private d = new THREE.Object3D();

  constructor(scene: THREE.Scene) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.mp, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aA', new THREE.BufferAttribute(this.ma, 1).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let i = 0; i < MARKS; i++) { const o = i * 4; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    g.setIndex(idx);
    this.marks = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, side: THREE.DoubleSide,
      vertexShader: 'attribute float aA; varying float vA; varying vec3 vP; void main(){ vA = aA; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying float vA; varying vec3 vP; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
        void main(){ float k = vA * (.75 + .25 * h(floor(vP.xz * 22.))) * (1. - smoothstep(60., 130., distance(vP, cameraPosition))); if (k < .01) discard; gl_FragColor = vec4(vec3(.012), k); }`,
    }));
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!;
    for (let i = 0; i < 26; i++) { // a soft, lumpy ball of smoke
      const a = i * 2.4, r = 8 + (i % 7) * 4.4, px = 64 + Math.cos(a) * r, py = 64 + Math.sin(a) * r, s = 16 + ((i * 5) % 12);
      const q = x.createRadialGradient(px, py, 0, px, py, s);
      q.addColorStop(0, 'rgba(255,255,255,.17)'); q.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = q; x.fillRect(0, 0, 128, 128);
    }
    const map = new THREE.CanvasTexture(c);
    const pg = new THREE.PlaneGeometry(1, 1);
    pg.setAttribute('aL', new THREE.InstancedBufferAttribute(this.puffLife, 1).setUsage(THREE.DynamicDrawUsage));
    this.puffs = new THREE.InstancedMesh(pg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { map: { value: map }, uNight: WORLD_FX.uNight },
      vertexShader: 'attribute float aL; varying float vL; varying vec2 vUv; void main(){ vL = aL; vUv = uv; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform sampler2D map; uniform float uNight; varying float vL; varying vec2 vUv; void main(){ float a = texture2D(map, vUv).a * vL; if (a < .004) discard; gl_FragColor = vec4(mix(vec3(.62, .6, .58), vec3(.13, .13, .17), uNight), a); }',
    }), PUFFS);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 6), 3).setUsage(THREE.DynamicDrawUsage));
    this.sparks = new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: new THREE.Color(5, 2.6, 0.9), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    for (const o of [this.marks, this.puffs, this.sparks]) { o.frustumCulled = false; o.userData.solid = false; o.renderOrder = 4; scene.add(o); }
    this.marks.renderOrder = 1;
    this.puffs.visible = this.sparks.visible = false;
  }

  /** What must not be drawn into depth-only passes. */
  get soft(): THREE.Object3D[] { return [this.marks, this.puffs, this.sparks]; }

  /** One back wheel touching the road at `p`. `k` is how hard it is sliding (0 = gripping). */
  slide(wheel: 0 | 1, p: THREE.Vector3, k: number, wet: number, dt: number): void {
    const was = this.last[wheel];
    if (k < 0.12) { this.last[wheel] = null; return; }
    if (!was) { this.last[wheel] = p.clone(); return; }
    const dx = p.x - was.x, dz = p.z - was.z, len = Math.hypot(dx, dz);
    if (len > 0.28 && len < 4) {
      const nx = (-dz / len) * 0.11, nz = (dx / len) * 0.11, o = this.next * 12, a = Math.min(0.62, k * 0.7) * (1 - wet * 0.8);
      this.mp.set([was.x - nx, was.y, was.z - nz, was.x + nx, was.y, was.z + nz, p.x - nx, p.y, p.z - nz, p.x + nx, p.y, p.z + nz], o);
      this.ma.fill(a, this.next * 4, this.next * 4 + 4);
      this.next = (this.next + 1) % MARKS;
      const at = this.marks.geometry.attributes;
      at.position.needsUpdate = at.aA.needsUpdate = true;
      was.copy(p);
    } else if (len >= 4) was.copy(p);
    this.owed += k * dt * 26;
    while (this.owed > 1) {
      this.owed--;
      const q = this.puff[(this.np = (this.np + 1) % PUFFS)];
      q.p.set(p.x + (Math.random() - 0.5) * 0.3, p.y + 0.12, p.z + (Math.random() - 0.5) * 0.3);
      q.v.set((Math.random() - 0.5) * 1.1, 0.55 + Math.random() * 0.6, (Math.random() - 0.5) * 1.1);
      q.age = 0; q.life = 0.9 + Math.random() * 0.9; q.size = (0.7 + Math.random() * 0.6) * (1 + k * 0.6);
    }
  }

  /** Breath on a cold day. */
  mist(p: THREE.Vector3, yaw: number, k: number): void {
    for (let i = 0; i < 2; i++) {
      const q = this.puff[(this.np = (this.np + 1) % PUFFS)], v = 0.35 + i * 0.15;
      q.p.set(p.x + Math.sin(yaw) * 0.16, p.y - 0.02, p.z + Math.cos(yaw) * 0.16); q.v.set(Math.sin(yaw) * v, 0.12, Math.cos(yaw) * v);
      q.age = 0; q.life = 0.8 + i * 0.25; q.size = 0.1 * k + i * 0.03;
    }
  }

  burst(p: THREE.Vector3, power: number): void {
    for (let i = 0; i < Math.min(34, 8 + power * 26); i++) {
      const s = this.spark[(this.ns = (this.ns + 1) % SPARKS)], a = Math.random() * 6.28, v = 2 + Math.random() * 7 * power;
      s.p.copy(p); s.v.set(Math.cos(a) * v, 1 + Math.random() * 5, Math.sin(a) * v); s.t = 0.35 + Math.random() * 0.4;
    }
  }

  update(dt: number, cam: THREE.Camera): void {
    let live = 0;
    for (let i = 0; i < PUFFS; i++) {
      const q = this.puff[i];
      q.age += dt;
      const t = q.age / q.life;
      if (t < 1) {
        live++;
        q.p.addScaledVector(q.v, dt); q.v.multiplyScalar(1 - dt * 1.3);
        this.d.position.copy(q.p); this.d.quaternion.copy(cam.quaternion); this.d.rotateZ(i * 1.7 + t * 0.6); this.d.scale.setScalar(q.size * (0.7 + t * 2.6));
      } else this.d.scale.setScalar(0);
      this.d.updateMatrix();
      this.puffs.setMatrixAt(i, this.d.matrix);
      this.puffLife[i] = t < 1 ? Math.min(1, t * 9) * (1 - t) * (1 - t) * 0.62 : 0;
    }
    if ((this.puffs.visible = live > 0)) { this.puffs.instanceMatrix.needsUpdate = true; this.puffs.geometry.attributes.aL.needsUpdate = true; }
    const at = this.sparks.geometry.attributes.position as THREE.BufferAttribute;
    let lit = 0;
    this.spark.forEach((s, i) => {
      if (s.t > 0) { s.t -= dt; lit++; s.v.y -= 14 * dt; s.p.addScaledVector(s.v, dt); if (s.p.y < 0.05 && s.v.y < 0) s.v.y *= -0.35; }
      const k = s.t > 0 ? 0.035 : 0;
      at.setXYZ(i * 2, s.p.x, s.p.y, s.p.z); at.setXYZ(i * 2 + 1, s.p.x - s.v.x * k, s.p.y - s.v.y * k, s.p.z - s.v.z * k);
    });
    if ((this.sparks.visible = lit > 0)) at.needsUpdate = true;
  }
}

export interface CarRig {
  drive: { uSpin: { value: number }; uSteer: { value: number }; uGrime?: { value: number } };
  shell: THREE.Group;
  driver: THREE.Mesh;
  brakes: THREE.Mesh;
  body: THREE.Mesh;
}

/** The body moving on its springs: it squats, dives, leans out of corners and settles after a bump. */
export class Springs {
  private roll = 0; private rollV = 0; private pitch = 0; private pitchV = 0; private y = 0; private yV = 0;

  update(dt: number, side: number, ahead: number, rough: number): void {
    const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
    for (let i = 0; i < n; i++) {
      this.rollV += ((THREE.MathUtils.clamp(side, -1.4, 1.4) * 0.062 - this.roll) * 95 - this.rollV * 10) * h; this.roll += this.rollV * h;
      this.pitchV += ((THREE.MathUtils.clamp(ahead, -1.4, 1.2) * -0.034 - this.pitch) * 90 - this.pitchV * 9) * h; this.pitch += this.pitchV * h;
      this.yV += (-this.y * 160 - this.yV * 11) * h; this.y += this.yV * h;
    }
    this.yV += (Math.random() - 0.5) * rough;
  }

  bump(v: number): void { this.yV += v; }

  apply(g: THREE.Object3D): void {
    g.rotation.set(this.pitch, 0, this.roll);
    g.position.y = THREE.MathUtils.clamp(this.y, -0.08, 0.1);
  }
}
