import * as THREE from 'three';
import { CANDIDATES } from '../systems/civics';
import { kerb, pickCell } from '../systems/crime';
import { FUEL, METRO, XS, ZS, cityHallDoor, isJunction, signal } from '../systems/services';
import type { LightSource } from './lightPool';
import type { Streetscape } from './streetscape';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const M = (color: string, rough = 0.7, metal = 0.05): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
const glow = (hex: string, k = 1): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k) });

function board(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const type = (g: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, fill: string, weight = 900, align: CanvasTextAlign = 'left', max?: number): void => {
  g.font = `${weight} ${px}px Inter, system-ui, sans-serif`;
  g.fillStyle = fill;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillText(s, x, y, max);
};

/** Public buildings and services on the street, plus life in the sky. */
export class CityServices {
  /** Everything that never changes, ready to be welded into the scenery. */
  readonly statics: THREE.Object3D[] = [];
  private ads: THREE.Group[] = [];
  private adMats: THREE.MeshStandardMaterial[] = [];
  private plane = new THREE.Group();
  private planeT = 20;
  private birds!: THREE.InstancedMesh;
  private heads!: THREE.InstancedMesh;
  private lens!: THREE.InstancedMesh;
  private near: { x: number; z: number; ix: number; iz: number }[] = [];
  private lastX = 1e9;
  private lastZ = 1e9;
  private sparks!: THREE.Points;
  private sv: Float32Array = new Float32Array(0);
  private sl: Float32Array = new Float32Array(0);
  private showT = 0;
  private burstT = 0;
  facing = 0; // so the show is in front of whoever is watching
  onBurst: () => void = () => {};

  constructor(private scene: THREE.Scene, street: Streetscape, colliders: THREE.Box3[], lights: LightSource[]) {
    const steel = M('#2c3138', 0.4, 0.75);
    const white = M('#e9e7e2', 0.6);
    const put = (g: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material): THREE.Mesh => {
      const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      q.position.set(x, y, z);
      q.castShadow = q.receiveShadow = true;
      g.add(q);
      return q;
    };

    // ---------- Metro entrances ----------
    const mSign = new THREE.MeshBasicMaterial({ map: board(256, 256, (g) => { g.fillStyle = '#c8323f'; g.beginPath(); g.arc(128, 128, 124, 0, 7); g.fill(); type(g, 'M', 128, 138, 176, '#fff', 900, 'center'); }), transparent: true });
    const glass = new THREE.MeshStandardMaterial({ color: '#a9cbd4', transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0.3 });
    for (const s of METRO) {
      street.clearSpots(s.x, s.z, 5);
      const g = new THREE.Group();
      put(g, 4.2, 0.12, 2.3, 0, 2.75, 0, steel);
      for (const [x, z] of [[-2, -1], [2, -1], [-2, 1], [2, 1]]) put(g, 0.1, 2.75, 0.1, x, 1.37, z, steel);
      for (const z of [-1.02, 1.02]) put(g, 4, 1.9, 0.04, 0, 1.2, z, glass);
      for (let i = 0; i < 6; i++) put(g, 0.6, 0.1, 1.8, -1.5 + i * 0.6, 0.14 - i * 0.022, 0, M('#6f757c', 0.9)); // steps into the dark
      put(g, 0.1, 2.3, 1.9, 1.85, 1.2, 0, M('#0b0c0f', 1));
      const bar = put(g, 3.9, 0.36, 0.06, 0, 2.48, 1.08, new THREE.MeshBasicMaterial({ map: board(1024, 96, (c) => { c.fillStyle = '#14171c'; c.fillRect(0, 0, 1024, 96); type(c, s.name, 512, 50, 56, '#fff', 800, 'center', 980); }) }));
      bar.castShadow = false;
      for (const r of [0, Math.PI]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), mSign); q.position.set(-2.35, 3.5, r ? -0.03 : 0.03); q.rotation.y = r; g.add(q); }
      put(g, 0.08, 3.4, 0.08, -2.35, 1.7, 0, steel);
      g.position.set(s.x, 0.17, s.z);
      scene.add(g);
      this.statics.push(g);
      colliders.push(new THREE.Box3(new THREE.Vector3(s.x + 0.4, 0, s.z - 1.1), new THREE.Vector3(s.x + 2.1, 2.9, s.z + 1.1)));
      lights.push({ pos: new THREE.Vector3(s.x, 2.4, s.z + 1.6), color: new THREE.Color('#ffe9cf'), intensity: 13, distance: 10, decay: 1.5, night: true });
    }

    // ---------- Fuel stations: a canopy over the kerb lane ----------
    const price = new THREE.MeshBasicMaterial({ map: board(256, 384, (g) => { g.fillStyle = '#10313a'; g.fillRect(0, 0, 256, 384); g.fillStyle = '#ffb648'; g.fillRect(0, 0, 256, 92); type(g, 'AVERON', 128, 34, 40, '#10313a', 900, 'center'); type(g, 'FUEL', 128, 70, 34, '#10313a', 900, 'center'); type(g, 'Regular', 128, 142, 32, '#cfe6ea', 700, 'center'); type(g, '1.10', 128, 200, 74, '#fff', 900, 'center'); type(g, 'Diesel', 128, 272, 32, '#cfe6ea', 700, 'center'); type(g, '1.24', 128, 330, 74, '#fff', 900, 'center'); }) });
    const amber = M('#ffb648', 0.5);
    for (const s of FUEL) {
      street.clearSpots(s.x, s.z, 13);
      const g = new THREE.Group();
      put(g, 15, 0.5, 6.4, 0, 5.2, -0.6, white);
      put(g, 15.1, 0.26, 6.5, 0, 5.05, -0.6, amber);
      for (const x of [-5.6, 5.6]) put(g, 0.36, 5, 0.36, x, 2.5, -3.1, steel);
      for (const x of [-3, 3]) { // pumps
        put(g, 0.8, 1.7, 0.5, x, 0.95, -2.7, white);
        put(g, 0.6, 0.42, 0.04, x, 1.4, -2.43, glow('#8fe3f0', 0.9));
        put(g, 0.82, 0.24, 0.52, x, 0.32, -2.7, amber);
        put(g, 0.08, 0.5, 0.1, x + 0.46, 1.1, -2.6, M('#15171a', 0.6));
      }
      for (const x of [-4, 0, 4]) put(g, 1.6, 0.04, 1.6, x, 4.92, -0.5, glow('#fff4dc', 1.2)).castShadow = false;
      const p = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.6, 0.16), [amber, amber, amber, amber, price, price]);
      p.position.set(-8.8, 3.3, -3);
      g.add(p);
      put(g, 0.16, 2.2, 0.16, -8.8, 1.1, -3, steel);
      g.position.set(s.x, 0.05, s.z);
      scene.add(g);
      this.statics.push(g);
      lights.push({ pos: new THREE.Vector3(s.x, 4.5, s.z), color: new THREE.Color('#fff0d6'), intensity: 24, distance: 17, decay: 1.4, night: true });
    }

    // ---------- City Hall frontage ----------
    {
      const d = cityHallDoor();
      street.clearSpots(d.x, d.z, 9);
      const g = new THREE.Group();
      const sign = new THREE.MeshBasicMaterial({ map: board(1024, 160, (c) => { c.fillStyle = '#1d2c44'; c.fillRect(0, 0, 1024, 160); c.strokeStyle = '#d6b465'; c.lineWidth = 8; c.strokeRect(10, 10, 1004, 140); type(c, 'AVERON CITY HALL', 512, 84, 82, '#f3e6c4', 900, 'center'); }) });
      for (const x of [-2.6, 2.6]) { put(g, 0.7, 4.2, 0.7, x, 2.1, 0, white); put(g, 0.95, 0.24, 0.95, x, 4.2, 0, white); put(g, 0.95, 0.3, 0.95, x, 0.15, 0, white); }
      put(g, 6.6, 0.7, 1.1, 0, 4.65, 0, white);
      const sg = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 0.9), sign);
      sg.position.set(0, 4.66, 0.57);
      g.add(sg);
      put(g, 2.2, 0.05, 3, 0, 0.03, 0.2, M('#7a2430', 0.95));
      [-6.6, -4.8, 4.8, 6.6].forEach((x, i) => { const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 8, 8), steel); pole.position.set(x, 4, 0); pole.castShadow = true; g.add(pole); const f = put(g, 1.7, 1.05, 0.04, x + 0.88, 7.2, 0, M(['#1d2c44', '#ff7f8f', '#d6b465', '#1d2c44'][i], 0.9)); f.rotation.y = 0.2; });
      g.position.set(d.x, 0.17, d.z);
      scene.add(g);
      this.statics.push(g);
      for (const x of [-2.6, 2.6]) colliders.push(new THREE.Box3(new THREE.Vector3(d.x + x - 0.5, 0, d.z - 0.5), new THREE.Vector3(d.x + x + 0.5, 4.4, d.z + 0.5)));
      lights.push({ pos: new THREE.Vector3(d.x, 3.6, d.z + 1.6), color: new THREE.Color('#ffe2b0'), intensity: 22, distance: 14, decay: 1.4, night: true });
    }

    // ---------- Campaign billboards: every candidate, all over town ----------
    const posters = [...CANDIDATES, { id: 'vote', name: 'VOTE', party: 'City Hall, today', color: '#ff7f8f', bio: '', plan: null }].map((c, i) => board(1024, 512, (g) => {
      const k = g.createLinearGradient(0, 0, 1024, 512);
      k.addColorStop(0, c.color); k.addColorStop(1, `#${new THREE.Color(c.color).multiplyScalar(0.38).getHexString()}`);
      g.fillStyle = k; g.fillRect(0, 0, 1024, 512);
      if (c.plan) { // simple portrait silhouette
        g.fillStyle = 'rgba(255,255,255,.14)'; g.beginPath(); g.arc(800, 250, 230, 0, 7); g.fill();
        g.fillStyle = 'rgba(12,10,20,.62)'; g.beginPath(); g.ellipse(800, 520, 190, 180, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(800, 240, 82, 106, 0, 0, 7); g.fill();
        if (i % 2 === 0 || i === 3) { g.beginPath(); g.ellipse(800, 226, 104, 118, 0, Math.PI * 0.95, Math.PI * 2.05); g.fill(); }
        const [a, b] = c.name.split(' ');
        type(g, a, 54, 150, 74, '#fff', 700); type(g, b.toUpperCase(), 50, 248, 132, '#fff', 900, 'left', 520);
        type(g, c.party, 54, 350, 46, 'rgba(255,255,255,.92)', 700);
        type(g, ['Care for all.', 'Less tax. More city.', 'Safe streets. Now.', 'Move freely.'][i], 54, 430, 44, 'rgba(255,255,255,.92)', 600);
      } else { type(g, 'VOTE', 512, 210, 260, '#fff', 900, 'center'); type(g, 'Polls are open at City Hall', 512, 400, 58, '#fff', 700, 'center'); }
    }));
    this.adMats = posters.map((t) => new THREE.MeshStandardMaterial({ map: t, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.25, roughness: 0.6 }));
    let seed = 5;
    const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const spots: [number, number, number][] = [[-13, 26.5, Math.PI], [46, -17, 0], [-66, 17.5, Math.PI / 2]];
    for (let i = 0; i < 26; i++) { const c = pickCell(['tower', 'mall', 'market', 'houses', 'campus', 'station', 'apartments', 'lake', 'school'], { x: (rnd() - 0.5) * 2200, z: -300 - rnd() * 1400 }, 0, 260, rnd); const k = kerb(c); spots.push([k.x + (rnd() - 0.5) * 30, c.z1 + 1.3, 0]); }
    spots.forEach(([x, z, ry], i) => {
      const g = new THREE.Group();
      put(g, 0.16, 2.6, 0.16, -1.7, 1.3, 0, steel);
      put(g, 0.16, 2.6, 0.16, 1.7, 1.3, 0, steel);
      put(g, 4.5, 2.35, 0.14, 0, 3.4, 0, steel);
      const f = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 2.15), this.adMats[i % CANDIDATES.length]);
      f.position.set(0, 3.4, 0.08);
      g.add(f);
      g.userData.face = f;
      g.userData.own = i % CANDIDATES.length;
      g.position.set(x, 0.17, z);
      g.rotation.y = ry;
      g.visible = false;
      scene.add(g);
      this.ads.push(g);
    });

    this.buildSignals(steel);
    this.buildSky(white);
    this.buildFireworks();
  }

  /** Campaign posters go up and come down with the calendar. */
  setSeason(phase: 'term' | 'campaign' | 'vote'): void {
    this.ads.forEach((g, i) => {
      g.visible = phase !== 'term';
      (g.userData.face as THREE.Mesh).material = this.adMats[phase === 'vote' && i % 2 === 0 ? CANDIDATES.length : g.userData.own as number];
    });
  }

  // ---------- Signals ----------
  private buildSignals(steel: THREE.Material): void {
    // One approach: pole on the far right corner, arm over the lanes, head facing oncoming traffic (-Z)
    const b = (w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const g = mergeGeometries([b(0.16, 6, 0.16, -8.8, 3, 0), b(5.6, 0.12, 0.12, -6.0, 5.9, 0), b(0.46, 1.3, 0.34, -3.4, 5.45, 0), b(0.34, 0.95, 0.28, -8.8, 3.1, -0.1)], false)!;
    this.heads = new THREE.InstancedMesh(g, steel, 120);
    const lens = new THREE.CircleGeometry(0.15, 14).rotateY(Math.PI);
    this.lens = new THREE.InstancedMesh(lens, new THREE.MeshBasicMaterial({ toneMapped: true }), 480);
    for (const m of [this.heads, this.lens]) { m.frustumCulled = false; m.count = 0; this.scene.add(m); }
    this.heads.castShadow = true;
  }

  private stepSignals(px: number, pz: number, time: number): void {
    if (Math.abs(px - this.lastX) + Math.abs(pz - this.lastZ) > 30) {
      this.lastX = px; this.lastZ = pz;
      this.near = [];
      XS.forEach((x, ix) => { if (Math.abs(x - px) < 260) ZS.forEach((z, iz) => { if (Math.hypot(x - px, z - pz) < 260 && isJunction(x, z)) this.near.push({ x, z, ix, iz }); }); });
      this.near.sort((a, b) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(b.x - px, b.z - pz));
      this.near.length = Math.min(this.near.length, 30);
      const d = new THREE.Object3D();
      let n = 0;
      for (const j of this.near) for (let k = 0; k < 4; k++) { // travelling +z, +x, -z, -x
        const a = (k * Math.PI) / 2;
        d.position.set(j.x + Math.sin(a) * 9.6, 0.1, j.z + Math.cos(a) * 9.6);
        d.rotation.y = a;
        d.updateMatrix();
        this.heads.setMatrixAt(n, d.matrix);
        for (let q = 0; q < 3; q++) {
          const l = new THREE.Vector3(-3.4, 5.85 - q * 0.4, -0.18).applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
          const e = d.position.clone().add(l);
          const m = new THREE.Matrix4().makeRotationY(a).setPosition(e);
          this.lens.setMatrixAt(n * 3 + q, m);
        }
        n++;
      }
      this.heads.count = n;
      this.lens.count = n * 3;
      this.heads.instanceMatrix.needsUpdate = this.lens.instanceMatrix.needsUpdate = true;
    }
    const on = [new THREE.Color(5, 0.35, 0.25), new THREE.Color(4.5, 2.4, 0.2), new THREE.Color(0.25, 4, 1.3)];
    const off = [new THREE.Color(0.09, 0.02, 0.02), new THREE.Color(0.08, 0.06, 0.02), new THREE.Color(0.02, 0.07, 0.04)];
    let n = 0;
    for (const j of this.near) for (let k = 0; k < 4; k++) {
      const s = signal(j.ix, j.iz, k % 2 === 0, time);
      const lit = s === 'red' ? 0 : s === 'amber' ? 1 : 2;
      for (let q = 0; q < 3; q++) this.lens.setColorAt(n * 3 + q, q === lit ? on[q] : off[q]);
      n++;
    }
    if (this.lens.instanceColor) this.lens.instanceColor.needsUpdate = true;
  }

  // ---------- Sky ----------
  private buildSky(white: THREE.Material): void {
    const add = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material = white): void => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, y, z); this.plane.add(q); };
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(2, 30, 6, 14), white);
    body.rotation.x = Math.PI / 2;
    this.plane.add(body);
    add(34, 0.4, 5, 0, -0.6, 1); add(12, 0.3, 3, 0, 0.6, -14.5); add(0.4, 6, 4, 0, 3.4, -14.5, M('#c8323f'));
    for (const x of [-8, 8]) add(2, 2, 4.4, x, -1.8, 2.4, M('#c9ccd2', 0.4, 0.5));
    add(0.7, 0.7, 0.7, 17, -0.5, 1, glow('#30ff70', 5)); add(0.7, 0.7, 0.7, -17, -0.5, 1, glow('#ff3030', 5)); add(0.6, 0.6, 0.6, 0, 2.2, 0, glow('#ffffff', 6));
    this.plane.visible = false;
    this.scene.add(this.plane);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.3, -0.75, 0.1, -0.1, 0, 0, -0.15, 0, 0, 0.3, 0, 0, -0.15, 0.75, 0.1, -0.1], 3));
    g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ color: '#3a3d42', side: THREE.DoubleSide, roughness: 1 });
    m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += abs(position.x) * instanceMatrix[3].w * 0. + abs(position.x) * sin(instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 1.3 + instanceMatrix[3].y * 9.) * .7;'); };
    this.birds = new THREE.InstancedMesh(g, m, 26);
    this.birds.frustumCulled = false;
    this.scene.add(this.birds);
  }

  private stepSky(dt: number, time: number, px: number, pz: number, night: number): void {
    this.planeT -= dt;
    if (this.planeT <= 0) {
      if (!this.plane.visible) { // starts a pass over wherever the player is
        this.plane.visible = true;
        const a = Math.random() * 6.28;
        this.plane.userData = { a, x: px - Math.sin(a) * 1300, z: pz - Math.cos(a) * 1300, d: 0 };
      }
      const u = this.plane.userData as { a: number; x: number; z: number; d: number };
      u.d += dt * 92;
      this.plane.position.set(u.x + Math.sin(u.a) * u.d, 250, u.z + Math.cos(u.a) * u.d);
      this.plane.rotation.y = u.a;
      if (u.d > 2700) { this.plane.visible = false; this.planeT = 45 + Math.random() * 60; }
    }
    this.birds.visible = night < 0.6;
    if (!this.birds.visible) return;
    const d = new THREE.Object3D();
    const cx = Math.round(px / 160) * 160 + Math.sin(time * 0.05) * 60, cz = Math.round(pz / 160) * 160 + Math.cos(time * 0.043) * 60;
    for (let i = 0; i < 26; i++) {
      const f = i % 2, a = time * (0.16 + f * 0.05) + i * 0.13 + f * 3, r = 38 + f * 26 + (i % 5) * 2.2;
      d.position.set(cx + Math.cos(a) * r, 36 + f * 9 + Math.sin(a * 2 + i) * 3, cz + Math.sin(a) * r);
      d.rotation.y = -a;
      d.updateMatrix();
      this.birds.setMatrixAt(i, d.matrix);
    }
    this.birds.instanceMatrix.needsUpdate = true;
  }

  // ---------- Fireworks ----------
  private buildFireworks(): void {
    const N = 1500;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3).fill(-500), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    this.sv = new Float32Array(N * 3);
    this.sl = new Float32Array(N);
    const dot = document.createElement('canvas');
    dot.width = dot.height = 32;
    const q = dot.getContext('2d')!, gr = q.createRadialGradient(16, 16, 1, 16, 16, 16);
    gr.addColorStop(0, '#fff'); gr.addColorStop(0.35, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    q.fillStyle = gr;
    q.fillRect(0, 0, 32, 32);
    this.sparks = new THREE.Points(g, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(dot), size: 3.2, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this.sparks.frustumCulled = false;
    this.sparks.visible = false;
    this.scene.add(this.sparks);
  }

  celebrate(sec: number): void { this.showT = sec; }

  private stepFireworks(dt: number, px: number, pz: number): void {
    if (this.showT <= 0 && !this.sparks.visible) return;
    this.showT -= dt;
    this.burstT -= dt;
    this.sparks.visible = this.showT > -4;
    const p = this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute, c = this.sparks.geometry.getAttribute('color') as THREE.BufferAttribute;
    const n = this.sl.length;
    if (this.burstT <= 0 && this.showT > 0) {
      this.burstT = 0.35 + Math.random() * 0.6;
      const a = this.facing + (Math.random() - 0.5) * 1.5, r = 70 + Math.random() * 70, x = px + Math.sin(a) * r, y = 42 + Math.random() * 34, z = pz + Math.cos(a) * r;
      const col = new THREE.Color().setHSL(Math.random(), 0.9, 0.6);
      let k = 130;
      for (let i = 0; i < n && k > 0; i++) if (this.sl[i] <= 0) {
        k--;
        this.sl[i] = 1.6 + Math.random() * 0.9;
        const u = Math.random() * 2 - 1, t = Math.random() * 6.28, s = Math.sqrt(1 - u * u), v = 17 + Math.random() * 5;
        this.sv[i * 3] = Math.cos(t) * s * v; this.sv[i * 3 + 1] = u * v; this.sv[i * 3 + 2] = Math.sin(t) * s * v;
        p.setXYZ(i, x, y, z);
        c.setXYZ(i, col.r * 4, col.g * 4, col.b * 4);
      }
      this.onBurst();
    }
    for (let i = 0; i < n; i++) if (this.sl[i] > 0) {
      this.sl[i] -= dt;
      const f = Math.pow(0.35, dt);
      this.sv[i * 3] *= f; this.sv[i * 3 + 1] = this.sv[i * 3 + 1] * f - 7 * dt; this.sv[i * 3 + 2] *= f;
      if (this.sl[i] <= 0) p.setXYZ(i, 0, -500, 0);
      else { p.setXYZ(i, p.getX(i) + this.sv[i * 3] * dt, p.getY(i) + this.sv[i * 3 + 1] * dt, p.getZ(i) + this.sv[i * 3 + 2] * dt); const q = Math.pow(0.45, dt); c.setXYZ(i, c.getX(i) * q, c.getY(i) * q, c.getZ(i) * q); }
    }
    p.needsUpdate = c.needsUpdate = true;
  }

  update(dt: number, time: number, px: number, pz: number, night: number): void {
    this.stepSignals(px, pz, time);
    this.stepSky(dt, time, px, pz, night);
    this.stepFireworks(dt, px, pz);
    for (const m of this.adMats) m.emissiveIntensity = 0.12 + night * 0.55;
  }
}
