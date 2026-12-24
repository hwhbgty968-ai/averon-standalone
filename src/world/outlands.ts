import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FAR_PEOPLE, FAR_PUMPS, FLATS, GREYWATER, LAND_Z, ROADS, STRIPS, climate, fbm, landHeight, levelled, type FarPerson, type RoadPt } from '../systems/outlands';
import { Kit } from './boats';
import { NOISE } from './cinematic';
import { buildHuman, fist, type Human } from './humans';
import { buildPlane } from './planes';
import type { Solids } from './solids';
import { addAsphalt } from './asphalt';
import { CAR_SCALE, CarFleet, type RideKind } from './cars';
import { createSignTexture } from './textures';

export interface OutlandsHost {
  scene: THREE.Scene;
  solids: Solids;
  addLamp: (x: number, y: number, z: number, color: string, power: number, range: number) => void;
}

const CELL = 14, X0 = -2100, NX = 300, NZ = 176; // the terrain grid
const TILE = 25;
const col = (h: string): THREE.Color => new THREE.Color(h);
const seeded = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647;

/** The ground: grass blades, sand ripples, layered desert cliffs, rock on anything steep. */
function landMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWNn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(position,1.)).xyz; vWNn = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP; varying vec3 vWNn;\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float d = length(vWP - cameraPosition), nearK = 1. - smoothstep(30., 160., d), midK = 1. - smoothstep(200., 900., d);
        float slope = 1. - normalize(vWNn).y;
        float big = cfN(vWP.xz * .035) * .6 + cfN(vWP.xz * .17) * .4, mid = cfN(vWP.xz * .9), fine = cfN(vWP.xz * 7.) * .5 + cfN(vWP.xz * 23.) * .5;
        float green = smoothstep(-.02, .03, diffuseColor.g - diffuseColor.r), white = smoothstep(.55, .75, min(diffuseColor.r, diffuseColor.b));
        float sand = (1. - green) * (1. - white);
        float red = smoothstep(.06, .2, diffuseColor.r - diffuseColor.b);
        vec3 rock = mix(vec3(.30,.285,.27), vec3(.56,.25,.13), red);
        float strata = mix(cfN(vWP.xz * .11 + vWP.y * vec2(.05, .09)) * .55 + cfN(vWP.xz * .43 + vWP.y * vec2(.31, .17)) * .45, cfN(vec2(vWP.y * .55 + big * 2., big * 3.)) * .6 + cfN(vec2(vWP.y * 2.1, mid)) * .4, red);
        rock *= .62 + strata * .75;
        float cliff = smoothstep(.17, .4, slope + (mid - .5) * .16 * midK);
        diffuseColor.rgb *= .8 + big * .42;
        diffuseColor.rgb *= 1. + (mid - .5) * .3 * midK * (1. - white * .7) + (fine - .5) * (.55 * green + .22 * sand + .08) * nearK;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.42, 1.16, .66), green * smoothstep(.52, .8, big) * .5);
        float ripple = sin((vWP.x * .5 + vWP.z * 1.6 + cfN(vWP.xz * .4) * 5.) * 2.2);
        diffuseColor.rgb *= 1. + ripple * .05 * sand * nearK;
        float pebble = smoothstep(.74, .8, cfN(vWP.xz * 11.)) * smoothstep(.45, .7, mid) * (1. - smoothstep(12., 45., d)) * sand;
        diffuseColor.rgb = mix(diffuseColor.rgb, rock * .85, pebble * .6);
        diffuseColor.rgb = mix(diffuseColor.rgb, rock, cliff);`);
  };
  return m;
}

function asphalt(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#4b4c4f';
  g.fillRect(0, 0, 256, 512);
  for (const x of [52, 92, 164, 204]) { const q = g.createLinearGradient(x - 16, 0, x + 16, 0); q.addColorStop(0, 'rgba(25,25,28,0)'); q.addColorStop(0.5, 'rgba(25,25,28,.28)'); q.addColorStop(1, 'rgba(25,25,28,0)'); g.fillStyle = q; g.fillRect(x - 16, 0, 32, 512); }
  g.fillStyle = '#e3e1d6';
  g.fillRect(12, 0, 5, 512); g.fillRect(239, 0, 5, 512);
  g.fillStyle = '#d9a92c';
  g.fillRect(126, 0, 5, 260);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** A band of ground following a road, `a` to `b` metres either side of its middle. */
function ribbon(path: RoadPt[], a: number, ya: number, b: number, yb: number): THREE.BufferGeometry {
  const v: number[] = [], uv: number[] = [], idx: number[] = [];
  let run = 0;
  path.forEach((p, i) => {
    const q = path[Math.max(0, i - 1)], n = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(n.x - q.x, n.z - q.z) || 1, sx = (n.z - q.z) / l, sz = -(n.x - q.x) / l;
    if (i) run += Math.hypot(p.x - path[i - 1].x, p.z - path[i - 1].z);
    v.push(p.x + sx * a, p.y + ya, p.z + sz * a, p.x + sx * b, p.y + yb, p.z + sz * b);
    uv.push(0, run / 16, 1, run / 16);
    if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

interface Folk { spec: FarPerson; h: Human; yaw: number }
interface Look { wall: string; trim: string; roof?: string; style?: 'flat' | 'gable' | 'snow'; stone?: string; doorAt?: number; porch?: boolean; awning?: string; name?: [string, string, string, string]; floors?: number; shop?: boolean }

/** Highways, a desert town, a mountain village and an airfield, all north of the city. */
export class Outlands {
  readonly root = new THREE.Group();
  readonly people: Folk[] = [];
  private grid = new Float32Array((NX + 1) * (NZ + 1));
  private far: { o: THREE.Object3D; x: number; z: number; r: number; see: number }[] = [];
  private lit: THREE.BufferGeometry[] = [];
  private glow = new THREE.MeshStandardMaterial({ color: '#1a2128', roughness: 0.12, metalness: 0.4, emissive: '#ffc27a', emissiveIntensity: 0 });
  private cars: { path: RoadPt[]; len: number; s: number; dir: 1 | -1; v: number; top: number; x: number; z: number; ry: number; color: string; held?: number }[] = [];
  private fleet!: CarFleet;
  private paints: THREE.Color[] = [];
  private dish!: THREE.Object3D;
  private sock!: THREE.Object3D;
  private pumpjacks: THREE.Object3D[] = [];
  private time = 0;
  /** Another pilot's aeroplane, left with the key in it. */
  readonly stray = { x: 486, z: -2352, yaw: Math.PI, g: new THREE.Group(), taken: false };

  constructor(private host: OutlandsHost) {
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
      const x = X0 + i * CELL, z = LAND_Z - j * CELL, l = levelled(x, z);
      this.grid[j * (NX + 1) + i] = landHeight(x, z) - (l.road < 13 && z < LAND_Z - 5 ? (FLATS.some((f) => x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1) ? 0.05 : 0.22) : 0);
    }
    host.solids.landZ = LAND_Z;
    host.solids.land = (x, z) => this.ground(x, z);
    host.scene.add(this.root);
    this.terrain();
    this.roads();
    this.airfield();
    this.halfway();
    this.greywater();
    this.mesa();
    this.moor();
    this.plants();
    this.traffic();
    for (const spec of FAR_PEOPLE) {
      const h = buildHuman(spec.idx, false, { jacket: spec.jacket, pants: spec.pants, hat: spec.hat }), y = host.solids.floorAt(spec.x, spec.z, 0.2) ?? 0;
      h.group.position.set(spec.x, y, spec.z);
      h.group.rotation.y = spec.yaw;
      this.root.add(h.group);
      host.solids.cyl(spec.x, spec.z, 0.3, y, y + 1.75);
      this.people.push({ spec, h, yaw: spec.yaw });
    }
  }

  /** Exactly the surface that is drawn: road where there is road, otherwise the terrain mesh. */
  ground(x: number, z: number): number {
    const u = Math.max(0, Math.min(NX - 1e-4, (x - X0) / CELL)), w = Math.max(0, Math.min(NZ - 1e-4, (LAND_Z - z) / CELL)), i = Math.floor(u), j = Math.floor(w), a = u - i, b = w - j, k = j * (NX + 1) + i, G = this.grid;
    const p = G[k], q = G[k + 1], r = G[k + NX + 1], s = G[k + NX + 2];
    const y = a + b < 1 ? p + (q - p) * a + (r - p) * b : s + (r - s) * (1 - a) + (q - s) * (1 - b);
    const l = levelled(x, z);
    return l.road < 6.4 ? Math.max(y, l.y + 0.05) : y;
  }

  person(x: number, z: number): FarPerson | null { return this.people.find((p) => Math.hypot(p.spec.x - x, p.spec.z - z) < 2.9)?.spec ?? null; }
  pump(x: number, z: number): boolean { return FAR_PUMPS.some((p) => Math.hypot(p.x - x, p.z - z) < 6); }
  /** Everything too far away for contact shadows. */
  crew(): THREE.Object3D[] { return this.people.map((p) => p.h.group); }
  private kind(i: number): RideKind { return i % 3 === 1 ? 'suv' : 'sedan'; }
  near(x: number, z: number, r: number): { x: number; z: number; ry: number; color: string; kind: RideKind } | null {
    let best = -1;
    this.cars.forEach((c, i) => { const d = Math.hypot(c.x - x, c.z - z); if (d < r) { r = d; best = i; } });
    if (best < 0) return null;
    const c = this.cars[best];
    return { x: c.x, z: c.z, ry: c.ry, color: c.color, kind: this.kind(best) };
  }
  /** Somebody else's car, and they are not getting it back. */
  /** Every car close to a point, for anything that might hit one. */
  around(x: number, z: number, r: number, f: (c: { x: number; z: number; ry: number; v: number; stop: () => void }) => void): void {
    for (const c of this.cars) if (Math.abs(c.x - x) < r && Math.abs(c.z - z) < r) f({ x: c.x, z: c.z, ry: c.ry, v: c.v * c.top, stop: () => { c.held = 7; } });
  }
  take(x: number, z: number, r: number): { x: number; z: number; ry: number; color: string; kind: RideKind } | null {
    const out = this.near(x, z, r);
    if (!out) return null;
    const c = this.cars.find((q) => q.x === out.x && q.z === out.z)!;
    c.s = c.s > c.len / 2 ? 0 : c.len;
    c.x = c.z = 1e6;
    return out;
  }

  private put(o: THREE.Object3D, see = 900): void {
    const b = new THREE.Box3().setFromObject(o), s = b.getBoundingSphere(new THREE.Sphere());
    this.root.add(o);
    this.far.push({ o, x: s.center.x, z: s.center.z, r: s.radius, see });
  }
  private sign(t: [string, string, string, string], w: number, x: number, y: number, z: number, ry = 0): void {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.375), new THREE.MeshStandardMaterial({ map: createSignTexture(t[0], t[1], t[2], t[3], t[3]), roughness: 0.6 }));
    m.position.set(x, y, z);
    m.rotation.y = ry;
    this.put(m, 420);
  }

  // ------------------------------------------------------------------ Land
  private terrain(): void {
    const mat = landMaterial(), c = new THREE.Color(), C2 = col('#c98f58'), C3 = col('#b4623a');
    const grass = col('#46602f'), grass2 = col('#6d7440'), snow = col('#e9eef3'), moor = col('#76785f'), sand = C2;
    const N = NX + 1, at = (i: number, j: number): number => this.grid[Math.max(0, Math.min(NZ, j)) * N + Math.max(0, Math.min(NX, i))];
    for (let ti = 0; ti < NX / TILE; ti++) for (let tj = 0; tj * TILE < NZ; tj++) {
      const jm = Math.min(TILE, NZ - tj * TILE), v: number[] = [], n: number[] = [], cs: number[] = [], idx: number[] = [];
      for (let j = 0; j <= jm; j++) for (let i = 0; i <= TILE; i++) {
        const gi = ti * TILE + i, gj = tj * TILE + j, x = X0 + gi * CELL, z = LAND_Z - gj * CELL, y = at(gi, gj), k = climate(x, z), f = fbm(x / 60, z / 60);
        v.push(x, y, z);
        const nx = at(gi - 1, gj) - at(gi + 1, gj), nz = at(gi, gj + 1) - at(gi, gj - 1), l = Math.hypot(nx, CELL * 2, nz); // z falls as j grows
        n.push(nx / l, (CELL * 2) / l, nz / l);
        c.copy(grass).lerp(grass2, f);
        c.lerp(sand, k.desert);
        if (k.desert > 0.3) c.lerp(C3, k.desert * THREE.MathUtils.smoothstep(y + f * 14, 8, 34) * 0.8);
        c.lerp(moor, k.snow * 0.8);
        c.lerp(snow, THREE.MathUtils.smoothstep(k.snow, 0.35, 0.8) * THREE.MathUtils.smoothstep(y + f * 46, 2, 25));
        cs.push(c.r, c.g, c.b);
        if (i < TILE && j < jm) { const q = j * (TILE + 1) + i; idx.push(q, q + 1, q + TILE + 1, q + 1, q + TILE + 2, q + TILE + 1); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3));
      g.setIndex(idx);
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      this.put(m, 2600);
    }
  }

  private roads(): void {
    const tar = new THREE.MeshStandardMaterial({ map: asphalt(), roughness: 0.93, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    addAsphalt(tar, { manholes: false });
    const gravel = new THREE.MeshStandardMaterial({ color: '#8d7f6b', roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    const k = new Kit(this.host.solids);
    for (const r of ROADS) {
      for (let a = 0; a < r.path.length - 1; a += 24) { // in lengths, so what is out of sight is not drawn
        const part = r.path.slice(a, a + 25), h = r.w / 2, m = new THREE.Mesh(ribbon(part, -h, 0.05, h, 0.05), tar);
        m.receiveShadow = true;
        this.put(m, 1500);
        const s = new THREE.Mesh(mergeGeometries([ribbon(part, -h - 3.2, -0.34, -h + 0.05, 0.04), ribbon(part, h - 0.05, 0.04, h + 3.2, -0.34)])!, gravel);
        s.receiveShadow = true;
        this.put(s, 700);
      }
      if (r.id === 'air') continue;
      // Poles and wires on one side, reflector posts on both, rails where the road is up high
      let last: [number, number, number] | null = null;
      r.path.forEach((p, i) => {
        const q = r.path[Math.min(r.path.length - 1, i + 1)], o = r.path[Math.max(0, i - 1)], l = Math.hypot(q.x - o.x, q.z - o.z) || 1, sx = (q.z - o.z) / l, sz = -(q.x - o.x) / l, town = FLATS.some((f) => f.id !== 'halfway' && p.x > f.x0 && p.x < f.x1 && p.z > f.z0 && p.z < f.z1);
        if (town || p.z > LAND_Z - 20) { last = null; return; }
        if (i % 4 === 0) {
          const x = p.x + sx * (r.w / 2 + 7), z = p.z + sz * (r.w / 2 + 7), y = this.ground(x, z);
          k.cyl(0.11, 0.15, 8.4, x, y + 4.2, z, '#6b5138', { seg: 7 });
          k.box(2.2, 0.12, 0.12, x, y + 7.8, z, '#5a432e', { ry: Math.atan2(sx, sz) + Math.PI / 2, air: true });
          for (const s of [-0.95, 0, 0.95]) {
            const w: [number, number, number] = [x + sx * s, y + 7.95, z + sz * s];
            if (last && s === 0) { const a = last, mid: [number, number, number] = [(a[0] + w[0]) / 2, (a[1] + w[1]) / 2 - 0.7, (a[2] + w[2]) / 2]; for (const e of [-0.95, 0.95]) { const f = (t: [number, number, number]): [number, number, number] => [t[0] + sx * e, t[1], t[2] + sz * e]; k.rod(f(a), f(mid), 0.018, '#1c1d20', undefined, 3); k.rod(f(mid), f(w), 0.018, '#1c1d20', undefined, 3); } }
            if (s === 0) last = w;
          }
        }
        const drop = Math.abs(p.y - this.ground(p.x - sx * 26, p.z - sz * 26)) > 5;
        if (p.y > 4 && drop && i < r.path.length - 1) {
          for (const s of [-1, 1]) {
            const x = p.x + sx * s * (r.w / 2 + 0.9), z = p.z + sz * s * (r.w / 2 + 0.9), x2 = q.x + sx * s * (r.w / 2 + 0.9), z2 = q.z + sz * s * (r.w / 2 + 0.9), L = Math.hypot(x2 - x, z2 - z);
            k.cyl(0.06, 0.06, 0.9, x, p.y + 0.35, z, '#8d939c', { seg: 6, air: true });
            k.rod([x, p.y + 0.62, z], [x2, q.y + 0.62, z2], 0.085, '#c4cad1', undefined, 5);
            this.host.solids.box((x + x2) / 2, (z + z2) / 2, 0.3, L, Math.min(p.y, q.y) - 0.3, Math.max(p.y, q.y) + 0.8, Math.atan2(x2 - x, z2 - z));
          }
        } else if (i % 2 === 0) for (const s of [-1, 1]) { const x = p.x + sx * s * (r.w / 2 + 1.1), z = p.z + sz * s * (r.w / 2 + 1.1); k.box(0.1, 0.9, 0.05, x, p.y + 0.35, z, '#e9ebe6', { air: true }); k.box(0.11, 0.12, 0.06, x, p.y + 0.66, z, '#d0342c', { air: true }); }
      });
    }
    this.put(k.build(), 1400);
    const board = (t: [string, string, string, string], x: number, z: number, ry: number, w = 7): void => {
      const y = this.ground(x, z), b = new Kit(this.host.solids), c = Math.cos(ry), s = Math.sin(ry);
      for (const e of [-w * 0.36, w * 0.36]) b.cyl(0.09, 0.09, 4.6, x + c * e, y + 2.3, z - s * e, '#8d939c', { seg: 8 });
      this.put(b.build(), 600);
      this.sign(t, w, x + s * 0.12, y + 3.9, z + c * 0.12, ry);
    };
    board(['HIGHWAY 9', 'Airfield · Halfway · Red Mesa · Highmoor', '#14663f', '#f4f6f2'], -327, -2040, 0);
    board(['AIRFIELD', 'Next right', '#14663f', '#f4f6f2'], -331, -2165, 0, 5.5);
    board(['RED MESA', 'Left. 1.1 km of nothing first', '#14663f', '#f4f6f2'], -352, -2915, 0);
    board(['HIGHMOOR', 'Right, over the pass. Chains in winter', '#14663f', '#f4f6f2'], -322, -2915, 0);
    board(['COUNTY LINE', 'City police turn round here', '#e9e4d6', '#2b2f36'], -354, -2890, 0, 5.5);
    board(['AVERON', 'Pop. several million. Drive carefully', '#14663f', '#f4f6f2'], -349, -2090, Math.PI);
    board(['RED MESA', 'Pop. 212. Elevation: hot', '#7a3a22', '#f3e3c4'], -770, -3470, 0.9, 6);
    board(['HIGHMOOR', 'Pop. 340, and one very old goat', '#27455e', '#eef4f8'], 612, -3490, -0.9, 6);
  }

  /** Pines, cactus, scrub and boulders, in patches so far ones cost nothing. */
  private plants(): void {
    const tone = (g: THREE.BufferGeometry, lo: string, hi: string): THREE.BufferGeometry => {
      const q = g.index ? g.toNonIndexed() : g, p = q.getAttribute('position'), a = col(lo), b = col(hi), c = new Float32Array(p.count * 3);
      q.computeBoundingBox();
      const y0 = q.boundingBox!.min.y, y1 = q.boundingBox!.max.y, t = new THREE.Color();
      for (let i = 0; i < p.count; i++) { t.copy(a).lerp(b, (p.getY(i) - y0) / (y1 - y0 || 1)); c.set([t.r, t.g, t.b], i * 3); }
      q.setAttribute('color', new THREE.BufferAttribute(c, 3));
      q.deleteAttribute('uv');
      q.computeVertexNormals();
      return q;
    };
    const pine = (snowy: boolean): THREE.BufferGeometry => {
      const l: THREE.BufferGeometry[] = [tone(new THREE.CylinderGeometry(0.14, 0.26, 2.4, 6).translate(0, 1.2, 0), '#3f2f22', '#5b4632')];
      for (let k = 0; k < 6; k++) {
        const g = new THREE.ConeGeometry(2.15 - k * 0.33, 2.3 - k * 0.1, 14, 1, true), p = g.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) { const tip = (i % 15) % 2 === 0, f = (tip ? 1.1 : 0.62) * (0.9 + 0.2 * Math.sin((i % 14) * 2.7 + k)); p.setXYZ(i, p.getX(i) * f, p.getY(i) + (tip ? -0.22 : 0.35), p.getZ(i) * f); }
        g.rotateY(k * 0.8).translate(0, 2.3 + k * 1.18, 0);
        l.push(tone(g, snowy ? '#7e9490' : '#3d6b3f', snowy ? '#f2f6f8' : '#1f3d28'));
      }
      return mergeGeometries(l)!;
    };
    const cactus = (): THREE.BufferGeometry => {
      const l = [new THREE.CapsuleGeometry(0.28, 3.2, 4, 9).translate(0, 1.8, 0)];
      for (const [s, y, h] of [[1, 1.7, 1.2], [-1, 2.3, 0.8]]) l.push(new THREE.CapsuleGeometry(0.17, 0.5, 3, 8).rotateZ(Math.PI / 2).translate(s * 0.45, y, 0), new THREE.CapsuleGeometry(0.18, h, 3, 8).translate(s * 0.78, y + h / 2 + 0.05, 0));
      return mergeGeometries(l.map((g) => tone(g, '#3e5a34', '#6d8a4c')))!;
    };
    const rock = (a: string, b: string): THREE.BufferGeometry => {
      const g = new THREE.IcosahedronGeometry(1, 2), p = g.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = 0.7 + fbm(x * 1.4 + 9, z * 1.4 + y * 1.1 + 5) * 0.65; p.setXYZ(i, x * f, y * f * 0.72, z * f); }
      return tone(g, a, b);
    };
    const bush = (): THREE.BufferGeometry => {
      const l: THREE.BufferGeometry[] = [], r = seeded(17);
      for (let i = 0; i < 26; i++) { const a = r() * 6.28, h = 0.5 + r() * 0.6, g = new THREE.ConeGeometry(0.05, h, 3).translate(0, h / 2, 0).rotateZ(0.25 + r() * 0.8).rotateY(a); l.push(tone(g, '#6b5a38', '#a39a62')); }
      return mergeGeometries(l)!;
    };
    const kinds = { pine: pine(false), snowpine: pine(true), cactus: cactus(), red: rock('#6e3a24', '#b9683f'), grey: rock('#4a4b4c', '#8d9092'), bush: bush() };
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide });
    const patches = new Map<string, THREE.Matrix4[]>(), r = seeded(4242), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (let n = 0; n < 17000; n++) {
      const x = -1780 + r() * 3560, z = LAND_Z - 12 - r() * 2300, l = levelled(x, z), k = climate(x, z), roll = r(), wood = fbm(x / 150 + 20, z / 150);
      const yard = FLATS.some((f) => f.id !== 'airfield' && x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1); // back gardens and town edges
      if (Math.abs(x - GREYWATER.x) < GREYWATER.w / 2 + 26 && Math.abs(z - GREYWATER.z) < GREYWATER.d / 2 + 24) continue; // nothing to climb near the wall
      if (l.road < (yard ? 16 : 11) || (l.d < 12 && !yard) || STRIPS.some((q) => x > q.x0 - 60 && x < q.x1 + 60 && Math.abs(z - q.z) < 32) || (yard && (STRIPS.some((q) => Math.abs(z - q.park.z) < 34 && Math.abs(x - q.park.x) < 100) || this.host.solids.blocked(x, z, 0, 3.2)))) continue;
      const y = this.ground(x, z), steep = Math.abs(this.ground(x + 3, z) - this.ground(x - 3, z)) + Math.abs(this.ground(x, z + 3) - this.ground(x, z - 3));
      let kind: keyof typeof kinds, s = 0.8 + r() * 0.8;
      if (k.desert > 0.5) {
        kind = roll < 0.12 ? 'cactus' : roll < 0.3 ? 'red' : 'bush';
        if (roll > 0.72 || (steep > 3 && kind !== 'red')) continue;
        if (kind === 'red') s = 0.4 + r() ** 3 * 3.4;
      } else {
        if (roll < 0.05) { kind = 'grey'; s = 0.4 + r() ** 2 * 2; }
        else if ((yard ? roll > 0.35 : wood < 0.5) || steep > 9) continue;
        else kind = k.snow > 0.4 && y + r() * 20 > 32 ? 'snowpine' : 'pine';
        if (kind !== 'grey') s = 0.75 + r() * 0.85;
      }
      m.compose(new THREE.Vector3(x, y - 0.12 * s, z), q.setFromAxisAngle(up, r() * 6.28), new THREE.Vector3(s, s * (0.85 + r() * 0.35), s));
      const key = `${kind}|${Math.floor(x / 300)}|${Math.floor(z / 300)}`;
      (patches.get(key) ?? patches.set(key, []).get(key)!).push(m.clone());
      if (kind !== 'bush' && l.d < 160) this.host.solids.cyl(x, z, kind === 'pine' || kind === 'snowpine' ? 0.3 * s : kind === 'cactus' ? 0.4 * s : 0.85 * s, y - 1, y + (kind === 'red' || kind === 'grey' ? 0.6 * s : 4));
    }
    for (const [key, list] of patches) {
      const kind = key.split('|')[0] as keyof typeof kinds, im = new THREE.InstancedMesh(kinds[kind], mat, list.length);
      list.forEach((t, i) => im.setMatrixAt(i, t));
      im.castShadow = kind !== 'bush';
      im.computeBoundingSphere();
      const b = im.boundingSphere!;
      this.root.add(im);
      this.far.push({ o: im, x: b.center.x, z: b.center.z, r: b.radius, see: kind === 'bush' ? 160 : kind.includes('pine') ? 900 : 420 });
    }
  }

  // ------------------------------------------------------------------ Buildings
  /** A window set into a wall that faces +z or -z (or +x / -x). `on` ones light up at night. */
  private window(k: Kit, x: number, y: number, z: number, w: number, h: number, ax: 'x' | 'z', s: 1 | -1, trim: string, on: boolean, bars = true): void {
    const o = (a: number, b: number, d: number, W: number, H: number, D: number, hex: string): void => { if (ax === 'z') k.box(W, H, D, x + a, y + b, z + s * d, hex, { air: true }); else k.box(D, H, W, x + s * d, y + b, z + a, hex, { air: true }); };
    const g = ax === 'z' ? new THREE.BoxGeometry(w, h, 0.04).translate(x, y, z + s * 0.01) : new THREE.BoxGeometry(0.04, h, w).translate(x + s * 0.01, y, z);
    if (on) { g.deleteAttribute('uv'); this.lit.push(g.toNonIndexed()); } else k.add(g, '#101820', 'glass');
    for (const e of [-1, 1]) { o(e * (w / 2 + 0.05), 0, 0.04, 0.1, h + 0.2, 0.12, trim); o(0, e * (h / 2 + 0.05), 0.04, w + 0.2, 0.1, 0.12, trim); }
    o(0, -h / 2 - 0.13, 0.1, w + 0.3, 0.07, 0.24, trim);
    if (bars) { o(0, 0, 0.03, 0.05, h, 0.05, trim); if (h > 1.1) o(0, h * 0.12, 0.03, w, 0.05, 0.05, trim); }
  }

  /** A finished building: plinth, walls, windows on every side, a door that looks used, and a roof with things on it. */
  private building(x: number, z: number, w: number, d: number, face: 1 | -1, L: Look, y = 0): void {
    const k = new Kit(this.host.solids), r = seeded(Math.abs(Math.round(x * 13 + z * 7)) + 3), n = L.floors ?? 1, fh = 3.3, h = n * fh + (L.style === 'flat' || !L.style ? 0.7 : 0.1), fz = z + (face * d) / 2, door = L.doorAt ?? 0;
    k.finish = 'dull';
    k.box(w, h, d, x, y + h / 2, z, L.wall);
    k.box(w + 0.16, 0.5, d + 0.16, x, y + 0.25, z, L.stone ?? '#77716a', { air: true });
    for (const s of [-1, 1]) for (const t of [-1, 1]) k.box(0.22, h, 0.22, x + (s * w) / 2, y + h / 2, z + (t * d) / 2, L.trim, { air: true });
    if (n > 1) k.box(w + 0.1, 0.18, d + 0.1, x, y + fh + 0.1, z, L.trim, { air: true });
    // Front: a door and either shop glass or windows
    k.box(1.3, 2.3, 0.12, x + door, y + 1.2, fz + face * 0.03, L.trim, { air: true });
    k.box(1.02, 2.1, 0.1, x + door, y + 1.1, fz + face * 0.08, ['#5b2f22', '#2f4a43', '#3a3f4a', '#7a5a34'][Math.floor(r() * 4)], { air: true });
    this.window(k, x + door, y + 1.62, fz + face * 0.13, 0.6, 0.7, 'z', face, L.trim, r() < 0.6, false);
    k.ball(0.05, x + door + 0.38, y + 1.05, fz + face * 0.18, '#d8b45a');
    k.box(1.9, 0.16, 1.1, x + door, y + 0.08, fz + face * 0.55, '#8c857b');
    for (let f = 0; f < n; f++) {
      const cy = y + f * fh + 1.72, step = L.shop && f === 0 ? 3.2 : 2.5, cnt = Math.max(1, Math.floor((w - 0.8) / step));
      for (let i = 0; i < cnt; i++) {
        const wx = x + (i - (cnt - 1) / 2) * step;
        if (!(f === 0 && Math.abs(wx - x - door) < (L.shop ? 2.3 : 1.7))) this.window(k, wx, cy - (L.shop && f === 0 ? 0.1 : 0), fz, L.shop && f === 0 ? 2.5 : 1.15, L.shop && f === 0 ? 1.9 : 1.35, 'z', face, L.trim, r() < (L.shop ? 0.9 : 0.45), !(L.shop && f === 0));
        if (r() < 0.8) this.window(k, wx, cy, z - (face * d) / 2, 1.0, 1.15, 'z', -face as 1 | -1, L.trim, r() < 0.3);
      }
      const side = Math.max(1, Math.floor((d - 1) / 3));
      for (let i = 0; i < side; i++) for (const s of [-1, 1] as const) if (r() < 0.85) this.window(k, x + (s * w) / 2, cy, z + (i - (side - 1) / 2) * 3, 1.0, 1.2, 'x', s, L.trim, r() < 0.4);
    }
    k.rod([x + w / 2 - 0.3, y + 0.2, fz + face * 0.1], [x + w / 2 - 0.3, y + h, fz + face * 0.1], 0.055, '#8d939c'); // downpipe
    if (L.style === 'gable' || L.style === 'snow') {
      const rise = d * (L.style === 'snow' ? 0.62 : 0.36), a = d / 2, e = a + 0.9, drop = (rise / a) * 0.9, th = 0.16, roof = L.roof ?? '#5a4238';
      k.profile([[-a, y + h - 0.05], [0, y + h + rise - 0.05], [a, y + h - 0.05]], w - 0.02, L.wall, undefined, 0, x, z);
      const slab = (lo: number, hi: number, wide: number, hex: string): void => k.profile([[-e, y + h - drop + lo], [0, y + h + rise + lo], [e, y + h - drop + lo], [e, y + h - drop + hi], [0, y + h + rise + hi], [-e, y + h - drop + hi]], wide, hex, undefined, 0, x, z);
      slab(0, th, w + 1.4, roof);
      if (L.style === 'snow') slab(th, th + 0.34, w + 1.5, '#f1f5f8');
      for (const s of [-1, 1]) for (const t of [-1, 1]) k.rod([x + s * (w / 2 + 0.72), y + h - drop, z + t * e], [x + s * (w / 2 + 0.72), y + h + rise, z], 0.09, L.trim);
      this.window(k, x - w / 2, y + h + rise * 0.3, z, 0.9, 0.9, 'x', -1, L.trim, true);
      this.window(k, x + w / 2, y + h + rise * 0.3, z, 0.9, 0.9, 'x', 1, L.trim, r() < 0.5);
      k.box(0.8, rise * 0.75 + 1.1, 0.8, x + w * 0.28, y + h + rise * 0.55, z - face * d * 0.18, '#7b5647', { air: true });
      k.box(1, 0.14, 1, x + w * 0.28, y + h + rise * 0.93 + 0.6, z - face * d * 0.18, '#5c5650', { air: true });
    } else {
      for (const t of [-1, 1]) k.box(w + 0.3, 0.7, 0.28, x, y + h + 0.2, z + t * (d / 2), L.trim, { air: true });
      for (const t of [-1, 1]) k.box(0.28, 0.7, d + 0.3, x + t * (w / 2), y + h + 0.2, z, L.trim, { air: true });
      for (let i = 0; i < 1 + w / 9; i++) { const ax = x + (r() - 0.5) * (w - 3), az = z + (r() - 0.5) * (d - 3); k.box(1.3, 0.9, 1, ax, y + h + 0.45, az, '#c4c8ca', { air: true }); k.cyl(0.36, 0.36, 0.06, ax, y + h + 0.93, az, '#33363b', { air: true }); }
      k.cyl(0.12, 0.12, 1.4, x - w * 0.36, y + h + 0.7, z, '#8d939c', { air: true });
    }
    if (L.porch) {
      const pd = 2.6, py = y + 2.95;
      k.box(w, 0.16, pd, x, y + 0.08, fz + face * (pd / 2), '#85694a');
      k.box(w + 0.5, 0.12, pd + 0.5, x, py, fz + face * (pd / 2), L.roof ?? '#6e4a34', { rx: face * 0.12 });
      const c = Math.max(2, Math.round(w / 3.4));
      for (let i = 0; i <= c; i++) { const px = x - w / 2 + 0.2 + (i * (w - 0.4)) / c; k.box(0.16, 2.8, 0.16, px, y + 1.5, fz + face * (pd - 0.15), L.trim); if (i < c && Math.abs(px + (w / c) / 2 - x - door) > w / c / 2) { k.box(w / c, 0.07, 0.07, px + w / c / 2, y + 1.0, fz + face * (pd - 0.15), L.trim); k.box(w / c, 0.05, 0.05, px + w / c / 2, y + 0.55, fz + face * (pd - 0.15), L.trim, { air: true }); } }
    }
    if (L.awning) for (let i = 0; i < Math.floor(w / 0.6); i++) k.box(0.6, 0.05, 1.7, x - w / 2 + 0.3 + i * 0.6, y + 2.95, fz + face * 0.85, i % 2 ? '#f0ece0' : L.awning, { rx: face * 0.3, air: true });
    this.put(k.build(), 800);
    if (L.name) {
      const sw = Math.min(w * 0.72, 9), roofed = L.style === 'gable' || L.style === 'snow', sy = roofed ? y + Math.max(h - 0.3, 4.6) : y + h + 0.95, out = roofed ? 1.25 : 0.1;
      const b = new Kit(); b.finish = 'dull'; b.box(sw + 0.3, sw * 0.375 + 0.3, 0.16, x, sy, fz + face * out, L.trim); this.put(b.build(), 500);
      this.sign(L.name, sw, x, sy, fz + face * (out + 0.1), face > 0 ? 0 : Math.PI);
    }
    if (r() < 0.7) this.host.addLamp(x + door, y + 2.7, fz + face * 1.4, '#ffc98a', 16, 13);
  }

  private pumps(x: number, z: number, hex: string, name: string): void {
    const k = new Kit(this.host.solids);
    k.finish = 'dull';
    k.box(13, 0.55, 8, x, 5, z, '#eceeea', { air: true }); k.box(13.2, 0.3, 8.2, x, 4.9, z, hex, { air: true });
    for (const s of [-4.6, 4.6]) k.cyl(0.2, 0.2, 4.8, x + s, 2.4, z, '#c9ced6');
    k.box(11, 0.2, 1.5, x, 0.1, z, '#9b9d9c');
    for (const s of [-2, 2]) { k.box(0.9, 1.7, 0.55, x + s, 1.05, z, hex); k.box(0.7, 0.4, 0.58, x + s, 1.5, z, '#11161c', { air: true }); k.rod([x + s + 0.5, 1.2, z], [x + s + 0.62, 0.4, z + 0.1], 0.03, '#16181c'); }
    for (const s of [-3, 0, 3]) k.box(1.6, 0.06, 0.5, x + s, 4.7, z, '#fff3d8', { part: 'lamp' });
    this.put(k.build(), 700);
    this.sign([name, 'Fuel · Ice · Directions', hex, '#fff8ea'], 5, x, 5.9, z + 4.2);
    this.host.addLamp(x, 4.3, z, '#fff0d0', 34, 22);
  }

  /** Paved ground laid flat on the earth. */
  private pave(x0: number, x1: number, z0: number, z1: number, hex: string, y = 0.03): void {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 1, 1).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, y, (z0 + z1) / 2);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: hex, roughness: 0.94, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 - y * 60 }));
    m.receiveShadow = true;
    this.put(m, 1500);
  }

  private strips(): void {
    for (const s of STRIPS) {
      const main = s.id === 'averon', k = new Kit();
      this.pave(s.x0, s.x1, s.z - s.w / 2, s.z + s.w / 2, main ? '#46484c' : s.id === 'mesa' ? '#6d5c4e' : '#55585c', 0.04);
      this.pave(s.x0 - 26, s.x0, s.z - s.w / 2, s.z + s.w / 2, '#38393c', 0.035); this.pave(s.x1, s.x1 + 26, s.z - s.w / 2, s.z + s.w / 2, '#38393c', 0.035);
      const paint: THREE.BufferGeometry[] = [], bar = (x: number, z: number, w: number, d: number): void => { paint.push(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, 0.06, z)); };
      for (let x = s.x0 + 90; x < s.x1 - 90; x += 50) bar(x, s.z, 28, 0.7);
      for (const e of [-1, 1]) {
        bar((s.x0 + s.x1) / 2, s.z + e * (s.w / 2 - 1), s.x1 - s.x0, 0.5);
        const at = e < 0 ? s.x0 + 18 : s.x1 - 18;
        for (let i = -5; i <= 5; i++) if (i) bar(at, s.z + i * s.w * 0.08, 20, 1.3);
        for (const q of [-1, 1]) bar(e < 0 ? s.x0 + 190 : s.x1 - 190, s.z + q * s.w * 0.24, 34, 4);
        const c = document.createElement('canvas'); c.width = c.height = 128;
        const g = c.getContext('2d')!; g.fillStyle = '#f0f0ea'; g.font = '900 96px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.translate(64, 64); g.rotate(Math.PI); g.fillText(e < 0 ? '09' : '27', 0, 4); // right way up for whoever is landing
        const num = new THREE.Mesh(new THREE.PlaneGeometry(11, 13).rotateX(-Math.PI / 2).rotateY(e < 0 ? -Math.PI / 2 : Math.PI / 2), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(c), transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -12 }));
        num.position.set(e < 0 ? s.x0 + 44 : s.x1 - 44, 0.07, s.z);
        this.put(num, 700);
        for (let i = -6; i <= 6; i++) k.ball(0.2, e < 0 ? s.x0 - 1 : s.x1 + 1, 0.25, s.z + (i * s.w) / 13, '#5cff8a', 'lamp');
      }
      const pm = new THREE.Mesh(mergeGeometries(paint)!, new THREE.MeshStandardMaterial({ color: '#eeeee6', roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -9 }));
      pm.receiveShadow = true;
      this.put(pm, 1500);
      for (let x = s.x0; x <= s.x1; x += 40) for (const e of [-1, 1]) k.ball(0.16, x, 0.25, s.z + e * (s.w / 2 + 1.2), '#ffe9b0', 'lamp');
      this.put(k.build(false), 1800);
      // Apron and the taxiways to it
      const P = s.park;
      if (main) { this.pave(196, 640, -2402, -2310, '#8f9190'); for (const x of [90, 330, 1100]) this.pave(x - 9, x + 9, s.z + s.w / 2 - 1, x === 330 ? -2400 : -2380, '#6a6c6e', 0.032); this.pave(81, 1109, -2392, -2376, '#6a6c6e', 0.034); }
      else this.pave(P.x - 70, P.x + 70, s.z + s.w / 2 - 1, P.z + 22, s.id === 'mesa' ? '#8a7561' : '#808487');
    }
  }

  private airfield(): void {
    this.strips();
    this.pave(300, 560, -2290, -2229, '#5a5c5f', 0.034);
    this.pave(372, 478, -2292, -2282, '#a5a39a', 0.05);
    const S = this.host.solids, k = new Kit(S);
    // Terminal: a long glass hall under a curved roof
    const tx = 425, tz = -2305, W = 92, D = 26;
    k.finish = 'dull';
    k.box(W, 7.4, D - 1.4, tx, 3.7, tz, '#cfd3d2');
    for (const f of [1, -1] as const) {
      for (let i = 0; i < 22; i++) {
        const x = tx - W / 2 + 2.1 + i * 4.18;
        const g = new THREE.BoxGeometry(3.9, 5.6, 0.05).translate(x, 3.4, tz + f * (D / 2 - 0.66)); g.deleteAttribute('uv');
        if (i % 3) this.lit.push(g.toNonIndexed()); else k.add(g, '', 'glass');
        k.box(0.2, 6.6, 0.4, x - 2.09, 3.5, tz + f * (D / 2 - 0.55), '#eef0ef', { air: true });
        k.box(4.18, 0.12, 0.2, x, 2.7, tz + f * (D / 2 - 0.6), '#eef0ef', { air: true });
      }
      k.box(W, 0.7, 0.3, tx, 0.35, tz + f * (D / 2 - 0.55), '#7d8284', { air: true });
    }
    const roof: [number, number][] = [];
    for (let i = 0; i <= 10; i++) roof.push([-D / 2 - 5 + (i * (D + 10)) / 10, 7.2 + Math.sin((i / 10) * Math.PI) * 2.6]);
    for (let i = 10; i >= 0; i--) roof.push([-D / 2 - 5 + (i * (D + 10)) / 10, 7.75 + Math.sin((i / 10) * Math.PI) * 2.7]);
    k.profile(roof, W + 5, '#f2f3f1', undefined, 0, tx, tz);
    for (let i = 0; i < 9; i++) for (const f of [1, -1]) k.rod([tx - W / 2 + 6 + i * 10, 0, tz + f * (D / 2 + 3.6)], [tx - W / 2 + 6 + i * 10, 7.6, tz + f * (D / 2 + 3.6)], 0.16, '#d8dcdb');
    for (let i = 0; i < 9; i++) for (const f of [1, -1]) S.cyl(tx - W / 2 + 6 + i * 10, tz + f * (D / 2 + 3.6), 0.2, 0, 7);
    // Piet's desk, benches, trolleys
    k.box(3.4, 1.05, 0.7, 420, 0.53, -2286.4, '#1f7a68'); k.box(3.6, 0.08, 0.9, 420, 1.08, -2286.4, '#e8eae6', { air: true }); k.box(0.5, 0.36, 0.06, 421, 1.3, -2286.5, '#11161c', { air: true });
    for (const x of [392, 404, 440, 456]) { k.box(3, 0.1, 0.6, x, 0.48, -2288.6, '#8a6a48'); for (const s of [-1.2, 1.2]) k.box(0.1, 0.45, 0.5, x + s, 0.23, -2288.6, '#3a3d44'); }
    // Control tower
    const cx = 520, cz = -2292;
    k.cyl(2.7, 3.3, 24, cx, 12, cz, '#d5d8d6', { seg: 20 });
    for (let y = 4; y < 23; y += 3.4) k.cyl(2.95 - y * 0.012, 2.95 - y * 0.012, 0.16, cx, y, cz, '#a9aeac', { seg: 20, air: true });
    k.cyl(5.2, 3.4, 1.6, cx, 24.8, cz, '#c1c6c4', { seg: 12 });
    k.cyl(5.5, 4.7, 3.1, cx, 27.1, cz, '', { seg: 12, part: 'glass' });
    k.cyl(5.9, 5.9, 0.5, cx, 28.9, cz, '#eceeec', { seg: 12 });
    k.rod([cx, 29, cz], [cx, 35, cz], 0.09, '#c0342b');
    k.ball(0.35, cx, 35.1, cz, '#ff3a30', 'lamp');
    k.box(1.4, 2.3, 0.2, cx, 1.15, cz + 3.25, '#3a4a5a', { air: true });
    // Hangars: arched, open at the front
    for (const [hx, hex] of [[266, '#8fa3ad'], [205, '#b9b3a2']] as const) {
      const w = 46, d = 38, z0 = -2310, N = 12;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI, b = ((i + 1) / N) * Math.PI, y = (q: number): number => Math.sin(q) * 13.5, X = (q: number): number => hx - Math.cos(q) * (w / 2);
        const L = Math.hypot(X(b) - X(a), y(b) - y(a));
        k.box(L + 0.1, 0.3, d, (X(a) + X(b)) / 2, (y(a) + y(b)) / 2, z0 + d / 2, hex, { rz: Math.atan2(y(b) - y(a), X(b) - X(a)) });
        if (i % 2 === 0) k.box(L + 0.1, 0.35, 0.5, (X(a) + X(b)) / 2, (y(a) + y(b)) / 2 - 0.2, z0 + 0.3, '#5f6b72', { rz: Math.atan2(y(b) - y(a), X(b) - X(a)), air: true });
      }
      k.box(w - 1, 11, 0.4, hx, 5.5, z0 + d - 0.3, '#7d8b92');
      for (const s of [-1, 1]) S.box(hx + s * (w / 2 - 0.6), z0 + d / 2, 1.6, d, 0, 6);
      this.pave(hx - w / 2 + 0.5, hx + w / 2 - 0.5, z0, z0 + d, '#a4a6a3', 0.045);
      for (const s of [-12, 0, 12]) k.box(1.2, 0.08, 4, hx + s, 11.6 - Math.abs(s) * 0.12, z0 + 16, '#fff3d8', { part: 'lamp' });
      this.host.addLamp(hx, 9, z0 + 12, '#fff0d8', 60, 40);
      k.box(4.5, 1.1, 0.9, hx + 14, 0.55, z0 + 30, '#a8322c'); k.box(3, 0.9, 1.2, hx - 14, 0.45, z0 + 28, '#c9a227'); k.cyl(0.45, 0.45, 1.1, hx - 17, 0.55, z0 + 24, '#2b5d8a');
    }
    // Fuel truck, stairs, luggage carts, cones, fence
    k.finish = 'paint';
    k.box(2.3, 1.7, 2, 300, 1.35, -2326, '#d8b23a'); k.cyl(1.15, 1.15, 5.4, 300, 1.75, -2330.4, '#e9ebe8', { rx: Math.PI / 2, seg: 18 }); k.box(2.2, 0.4, 7.6, 300, 0.6, -2329.2, '#2b2f36');
    S.box(300, -2329, 2.4, 8, 0, 2.6);
    for (const z of [-2326, -2329.6, -2332]) for (const s of [-1, 1]) k.cyl(0.45, 0.45, 0.35, 300 + s * 1.05, 0.45, z, '#16181c', { rz: Math.PI / 2, air: true });
    for (let i = 0; i < 4; i++) { k.box(1.5, 0.12, 2.4, 556 + i * 3, 0.5, -2331, '#3f4a56'); k.box(1.3, 0.8, 1.9, 556 + i * 3, 1, -2331, ['#7a3a32', '#3a5a7a', '#6a6a44', '#8a5a7a'][i], { air: true }); }
    for (let x = 60; x < 1200; x += 6) if (x < 180 || x > 640) { k.rod([x, 0, -2262], [x, 2.2, -2262], 0.04, '#8d939c'); for (const y of [0.4, 1.2, 2.1]) k.rod([x, y, -2262], [x + 6, y, -2262], 0.015, '#aab0b6', undefined, 3); }
    S.box(120, -2262, 120, 0.2, 0, 2.2); S.box(920, -2262, 560, 0.2, 0, 2.2);
    this.put(k.build(), 1600);
    this.sign(['AVERON FIELD', 'Departures · Flying school · Coaches', '#1f3a4a', '#f3f1e6'], 14, 425, 5.6, -2289.0);
    this.sign(['HADDAD AVIATION', 'Learn to fly. Bring a jacket', '#26324a', '#f0c65a'], 9, 372, 5, -2318.4, Math.PI);
    this.sign(['REYES AIRCRAFT', 'Sales · Hire · Honest repairs', '#b8562a', '#fff3e0'], 9, 266, 11.4, -2310.4, Math.PI);
    for (const x of [380, 425, 470]) { this.host.addLamp(x, 6, -2288, '#ffe2b8', 40, 26); this.host.addLamp(x, 6, -2322, '#ffe2b8', 40, 28); }
    // Aircraft standing about
    const stand = (o: THREE.Object3D, x: number, y: number, z: number, ry: number, s: number, r: number): void => { o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s); this.put(o, 1500); S.box(x, z, r * 0.24, r * 2, 0, y + 1, ry); };
    stand(buildPlane('airliner').g, 440, 1.75 * 2.4, -2362, Math.PI, 2.4, 18);
    stand(buildPlane('airliner', '#f3f4f2', '#1f7a68').g, 560, 1.75 * 2.4, -2362, Math.PI, 2.4, 18);
    stand(buildPlane('heron', '#eceeea', '#c98a1e').g, 268, 1.6, -2288, Math.PI, 1, 6);
    stand(buildPlane('finch', '#e8d24a', '#23262c').g, 205, 1.25, -2290, Math.PI - 0.4, 1, 4);
    const st = this.stray;
    st.x = 236; st.z = -2352;
    st.g.add(buildPlane('finch', '#e9d9a8', '#3b5a3a').g);
    st.g.position.set(st.x, 1.25, st.z); st.g.rotation.y = st.yaw;
    this.put(st.g, 900);
    // Windsock and radar turn with the weather
    const sk = new Kit(); for (let i = 0; i < 5; i++) sk.cyl(0.5 - i * 0.06, 0.44 - i * 0.06, 0.8, 0, 0, 0.5 + i * 0.8, i % 2 ? '#f4f4f0' : '#e8622a', { rx: Math.PI / 2, seg: 10 });
    this.sock = sk.build(); this.sock.position.set(620, 7, -2412);
    const pole = new Kit(S); pole.cyl(0.08, 0.1, 7, 620, 3.5, -2412, '#d8dde3'); this.put(pole.build(), 700); this.put(this.sock, 900);
    const dk = new Kit(); dk.box(7, 1.6, 0.3, 0, 0, 0, '#d8dcda'); dk.box(5, 0.2, 1, 0, 0, 0.6, '#8d939c'); this.dish = dk.build(); this.dish.position.set(560, 12.4, -2280);
    const db = new Kit(S); db.cyl(0.5, 1.1, 11.4, 560, 5.7, -2280, '#c1c6c4'); this.put(db.build(), 900); this.put(this.dish, 1200);
  }

  private halfway(): void {
    this.pave(-420, -345, -2996, -2966, '#6b665f', 0.028); this.pave(-331, -262, -3000, -2934, '#6b665f', 0.028);
    this.pumps(-318, -2966, '#9c2f2f', 'HALFWAY');
    this.building(-309, -2990, 20, 13, 1, { wall: '#e4d8c2', trim: '#9c2f2f', shop: true, awning: '#9c2f2f', name: ['HALFWAY', 'Nobody stops here on purpose', '#9c2f2f', '#fff3e0'] });
    const k = new Kit(this.host.solids); k.finish = 'dull';
    k.box(2.4, 3.2, 2.4, -278, 1.6, -2984, '#a8a295'); k.box(5.5, 2.4, 2.3, -276, 1.6, -2950, '#dfe3e2'); // a caravan that is not going anywhere
    k.box(5.6, 0.5, 2.34, -276, 1.3, -2950, '#5b8a9a', { air: true }); for (const s of [-1.5, 1.5]) k.cyl(0.4, 0.4, 0.3, -276 + s, 0.4, -2948.8, '#16181c', { rx: Math.PI / 2 });
    this.put(k.build(), 600);
  }

  /** The prison, from the outside: which is how most people prefer it. */
  private greywater(): void {
    const { x, z, w, d } = GREYWATER, k = new Kit(this.host.solids), C = '#9a9d9c', E = x + w / 2, WALL = 7;
    k.finish = 'dull';
    this.pave(x - w / 2 - 6, E + 22, z - d / 2 - 6, z + d / 2 + 6, '#77766f', 0.03);
    // The wall, with a gate in the east side
    k.box(w, WALL, 1.1, x, WALL / 2, z - d / 2, C); k.box(w, WALL, 1.1, x, WALL / 2, z + d / 2, C); k.box(1.1, WALL, d, x - w / 2, WALL / 2, z, C);
    for (const s of [-1, 1]) k.box(1.1, WALL, d / 2 - 6, E, WALL / 2, z + s * (d / 4 + 3), C);
    for (const [cx, cz, a, b] of [[x, z - d / 2, w, 1.5], [x, z + d / 2, w, 1.5], [x - w / 2, z, 1.5, d]] as const) k.box(a, 0.4, b, cx, WALL + 0.2, cz, '#6d7071', { air: true });
    for (const s of [-1, 1]) for (let i = 0; i < 74; i++) k.ring(0.42, 0.018, x - w / 2 + 1 + i * 2.02, WALL + 0.75, z + (s * d) / 2, '#c3c8cb', 0, Math.PI / 2);
    // Gatehouse: two blocks, a steel gate, a lit window
    for (const s of [-1, 1]) k.box(7, 9, 6, E + 1, 4.5, z + s * 6.4, '#85888a'); k.box(7, 2.4, 7, E + 1, 7.8, z, '#85888a'); k.box(0.5, 6.4, 7, E - 0.4, 3.2, z, '#2f353c');
    for (let i = 0; i < 7; i++) k.box(0.14, 6.2, 0.16, E + 0, 3.2, z - 3 + i, '#454d56', { air: true }); k.box(0.1, 1.2, 1.8, E + 4.55, 2, z - 6.4, '#ffe2a8', { part: 'lamp', air: true });
    this.sign(['GREYWATER', 'LENGTH OF STAY VARIES', '#2b3138', '#e8e2cf'], 6.4, E + 4.56, 7.9, z, Math.PI / 2);
    // Four towers
    for (const a of [-1, 1]) for (const b of [-1, 1]) { const tx = x + (a * w) / 2, tz = z + (b * d) / 2; k.cyl(1.7, 2.1, 12, tx, 6, tz, '#8b8f90', { seg: 12 }); k.cyl(2.9, 2.6, 0.5, tx, 12.2, tz, '#5f6466', { seg: 12 }); k.cyl(2.4, 2.4, 1.6, tx, 13.6, tz, '', { seg: 12, part: 'glass' }); k.cyl(0.4, 3.1, 1.3, tx, 15.1, tz, '#3c4347', { seg: 12 }); k.ball(0.35, tx - a * 2, 12.9, tz - b * 2, '#fff3cf', 'lamp'); }
    // Three wings off a central hall
    k.box(26, 13, 26, x - 8, 6.5, z, '#a3a5a1'); k.cyl(2, 11, 4, x - 8, 15, z, '#4a5054', { seg: 8, ry: Math.PI / 8 });
    for (const [bx, bz, bw, bd] of [[x - 8, z - 34, 16, 42], [x - 8, z + 34, 16, 42], [x - 44, z, 46, 16]] as const) {
      k.box(bw, 11, bd, bx, 5.5, bz, '#94979a'); k.box(bw + 1, 0.6, bd + 1, bx, 11.3, bz, '#565b5e', { air: true });
      const long = bd > bw, n = 12; for (let i = 0; i < n; i++) for (const f of [2.6, 5.6, 8.6]) for (const s of [-1, 1]) { const t = -0.46 + (i / (n - 1)) * 0.92; if (long) k.box(0.08, 0.8, 1.3, bx + s * (bw / 2 + 0.03), f, bz + t * bd, (i * 7 + f * 3) % 5 < 2 ? '#ffd796' : '#1b2229', { part: 'lamp', air: true }); else k.box(1.3, 0.8, 0.08, bx + t * bw, f, bz + s * (bd / 2 + 0.03), (i * 5 + f * 3) % 5 < 2 ? '#ffd796' : '#1b2229', { part: 'lamp', air: true }); }
    }
    // A yard, a chimney over the laundry, and a van that is always warm
    this.pave(x + 14, E - 8, z + 12, z + 48, '#8d8a7e', 0.05); k.cyl(0.9, 1.3, 19, x + 8, 9.5, z - 46, '#7a5a4c', { seg: 14 });
    k.box(5.6, 2.3, 2.2, E - 18, 1.6, z - 12, '#e8e6df'); k.box(5.62, 0.4, 2.22, E - 18, 1.5, z - 12, '#2f4a7a', { air: true }); for (const a of [-1.8, 1.8]) for (const b of [-1, 1]) k.cyl(0.42, 0.42, 0.3, E - 18 + a, 0.44, z - 12 + b, '#17181a', { rx: Math.PI / 2 });
    // The bus shelter
    k.box(5, 0.16, 2, GREYWATER.gate.x + 4, 2.7, GREYWATER.gate.z + 9, '#39424b', { air: true }); k.box(5, 2.6, 0.12, GREYWATER.gate.x + 4, 1.4, GREYWATER.gate.z + 9.9, '#9fb3bd'); k.box(3.6, 0.1, 0.5, GREYWATER.gate.x + 4, 0.55, GREYWATER.gate.z + 9.5, '#7a5a3a');
    this.put(k.build(), 1500);
  }

  private mesa(): void {
    const adobe = ['#c98f62', '#d8b48a', '#b9774e', '#e0c8a0'], z0 = -3480;
    const N = z0 - 14.5, S = z0 + 14.5; // front walls each side of the street
    this.pave(-1330, -770, z0 - 11.6, z0 - 5.4, '#a08a70', 0.045); this.pave(-1330, -770, z0 + 5.4, z0 + 11.6, '#a08a70', 0.045);
    // People stand on the north walk facing the road, so those fronts face south
    this.building(-1012, N - 8, 24, 13, 1, { wall: '#e7d7c3', trim: '#2f7d7a', shop: true, awning: '#2f7d7a', name: ['DOT\'S DINER', 'Pie. Coffee. Opinions', '#2f7d7a', '#fff3e0'] });
    this.building(-893, N - 11, 44, 13, 1, { wall: '#d9b48c', trim: '#7a3a22', porch: true, roof: '#8a4a30', floors: 1, name: ['SANDMAN MOTEL', 'Vacancy. Always', '#7a3a22', '#ffd98a'] });
    this.building(-1072, N - 7, 18, 13, 1, { wall: '#b9774e', trim: '#4a3022', shop: true, porch: true, name: ['GENERAL STORE', 'If we do not have it, you do not need it', '#4a3022', '#f3e3c4'] });
    this.building(-958, N - 7, 15, 12, 1, { wall: '#c98f62', trim: '#5a3a28', floors: 2, porch: true, name: ['THE DRY WELL', 'Bar', '#3a2a22', '#ffb84a'] });
    this.building(-1160, N - 8, 16, 13, 1, { wall: adobe[1], trim: '#6e4a34', name: ['SHERIFF', 'Out to lunch', '#4a4236', '#e8d9b0'] });
    for (const [x, w, i] of [[-1225, 14, 0], [-1270, 13, 3], [-1312, 12, 2], [-830, 13, 1]] as const) this.building(x, N - 10, w, 11, 1, { wall: adobe[i], trim: '#6e4a34', porch: i % 2 === 0 });
    for (const [x, w, i, st] of [[-1290, 15, 1, 'gable'], [-1238, 13, 2, 'flat'], [-1190, 14, 3, 'flat'], [-1050, 17, 0, 'gable'], [-1000, 13, 1, 'flat'], [-945, 16, 2, 'gable'], [-890, 13, 3, 'flat'], [-835, 14, 0, 'flat']] as const) this.building(x, S + 9, w, 11, -1, { wall: adobe[i], trim: '#7a5a3e', style: st, roof: '#8a4a30', porch: i !== 1 });
    this.pave(-1136, -1100, z0 + 6, z0 + 26, '#8a7a68', 0.05);
    this.pumps(-1118, z0 + 15, '#2f7d7a', 'MESA GAS');
    const k = new Kit(this.host.solids); k.finish = 'dull';
    // Water tower
    const wx = -1110, wz = -3535;
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { k.rod([wx + a * 3.6, 0, wz + b * 3.6], [wx + a * 2.4, 14, wz + b * 2.4], 0.16, '#6b4a38'); this.host.solids.cyl(wx + a * 3.6, wz + b * 3.6, 0.25, 0, 4); }
    for (const y of [4, 9]) for (const [a, b, c, d] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) { const q = 3.6 - y * 0.086, w = 3.6 - (y + 4.5) * 0.086; k.rod([wx + a * q, y, wz + b * q], [wx + c * w, y + 4.5, wz + d * w], 0.06, '#7a5644'); }
    k.cyl(3.8, 3.8, 5.4, wx, 16.9, wz, '#8d5a40', { seg: 22 }); k.cyl(0.2, 4.2, 2, wx, 20.6, wz, '#5f3c2c', { seg: 22 }); for (const y of [15, 17, 19]) k.cyl(3.86, 3.86, 0.12, wx, y, wz, '#4a3228', { seg: 22, air: true });
    // Telegraph of small things: barrels, crates, a dead truck, a cattle fence, the strip hut
    for (const [x, z, h] of [[-1062, N + 1, 0], [-1060.6, N + 0.8, 0], [-969, N + 1.4, 1], [-1018, S - 1, 1], [-900, S - 0.6, 0]] as const) h ? k.box(1, 1, 1, x, 0.5, z, '#8a6a42') : k.cyl(0.42, 0.42, 1.1, x, 0.55, z, '#7a4a34');
    k.box(2, 0.8, 4.6, -1160, 1, -3436, '#7d6a4c'); k.box(1.9, 0.9, 1.7, -1160, 1.8, -3436.6, '#6b4c36'); for (const s of [-1, 1]) for (const z of [-3437.6, -3434.6]) k.cyl(0.42, 0.42, 0.3, -1160 + s, 0.42, z, '#1d1a18', { rz: Math.PI / 2 });
    k.box(11, 3.4, 7, -930, 1.7, -3600, '#b98a5e'); k.box(11.6, 0.3, 7.6, -930, 3.5, -3600, '#6b4a34'); k.box(1.2, 2.2, 0.1, -932, 1.1, -3603.6, '#3a2a22', { air: true });
    for (const s of [0, 1, 2]) { k.box(1.2, 1.2, 1.2, -1006 + s * 1.4, 0.6, -3603, '#7a6242'); } k.box(1.2, 1.2, 1.2, -1005.2, 1.8, -3603, '#8a7048');
    this.put(k.build(), 1100);
    // Nodding oil pumps
    for (const [x, z] of [[-1420, -3420], [-1455, -3480], [-700, -3560]]) {
      const y = this.ground(x, z), b = new Kit(this.host.solids), h = new Kit();
      for (const s of [-1, 1]) { b.rod([x + s * 0.9, y, z - 0.9], [x, y + 4.4, z], 0.11, '#3f4a4c'); b.rod([x + s * 0.9, y, z + 0.9], [x, y + 4.4, z], 0.11, '#3f4a4c'); }
      b.box(2, 1.6, 1.4, x, y + 0.8, z - 3, '#a8562a'); b.cyl(0.16, 0.16, 2, x, y + 1, z + 3.4, '#8d939c');
      h.box(0.4, 0.5, 7, 0, 0, 0, '#c98a2e'); h.box(0.5, 1.7, 0.8, 0, -0.2, 3.6, '#c98a2e'); h.box(1.1, 0.9, 1.1, 0, 0, -3.3, '#3f4a4c');
      const head = h.build(); head.position.set(x, y + 4.5, z); this.pumpjacks.push(head); this.put(b.build(), 800); this.put(head, 800);
    }
    for (let x = -1300; x < -780; x += 52) this.lampPost(x, z0 + 12);
  }

  private moor(): void {
    const z0 = -3500, N = z0 - 16, S = z0 + 16, wood = ['#7a5238', '#8a6242', '#5f4230', '#96704c'];
    this.pave(640, 1190, z0 - 11, z0 - 5.4, '#8c8f90', 0.045); this.pave(640, 1190, z0 + 5.4, z0 + 11, '#8c8f90', 0.045);
    this.building(884, N - 10, 34, 17, 1, { wall: '#7a5238', trim: '#e9e2d2', style: 'snow', stone: '#8d8a84', floors: 2, porch: true, roof: '#4a3a32', name: ['THE HOT KETTLE', 'Rooms · Soup · Socks dried', '#a8322c', '#fff3e0'] });
    this.building(832, N - 7, 18, 13, 1, { wall: '#5f4230', trim: '#d8cfba', style: 'snow', stone: '#8d8a84', shop: true, roof: '#4a3a32', name: ['SKI & ROPE', 'Hire', '#27455e', '#eef4f8'] });
    this.building(944, N - 7, 17, 13, 1, { wall: '#e4ded0', trim: '#5f4230', style: 'snow', stone: '#8d8a84', shop: true, floors: 2, roof: '#4a3a32', name: ['BAKERY', 'Open until it is gone', '#6e4a34', '#ffe2b0'] });
    this.building(1000, N - 8, 15, 13, 1, { wall: '#d8d2c4', trim: '#a8322c', style: 'snow', stone: '#8d8a84', name: ['CLINIC', 'Knock hard', '#a8322c', '#ffffff'] });
    for (const [x, i] of [[670, 0], [712, 3], [780, 1], [1052, 2], [1098, 0], [1146, 3]] as const) this.building(x, N - 9, 13 + i, 11, 1, { wall: wood[i], trim: '#e4dcc8', style: 'snow', stone: '#8d8a84', floors: 1 + (i % 2), porch: i > 1, roof: '#4a3a32' });
    for (const [x, i] of [[662, 2], [800, 0], [848, 3], [905, 1], [960, 2], [1014, 0], [1068, 1], [1124, 3]] as const) this.building(x, S + 9, 13 + (i % 3), 11, -1, { wall: wood[i], trim: '#e4dcc8', style: 'snow', stone: '#8d8a84', floors: 1 + ((i + 1) % 2), porch: i === 0, roof: '#4a3a32' });
    this.pumps(742, z0 + 15, '#27455e', 'SUMMIT');
    const k = new Kit(this.host.solids); k.finish = 'dull';
    // A small stone church with a snow-capped spire
    const cx = 740, cz = N - 14;
    k.box(9, 6.5, 16, cx, 3.25, cz, '#a9a7a0'); k.profile([[-8.4, 6.4], [8.4, 6.4], [8.4, 6.6], [-8.4, 6.6]], 10, '#4a3a32', undefined, 0, cx, cz);
    for (const s of [-1, 1]) k.box(6.4, 0.4, 17, cx + s * 2.4, 8.5, cz, '#eef3f6', { rz: -s * 0.72, air: true });
    k.box(4.4, 13, 4.4, cx, 6.5, cz + 9, '#9c9a93'); k.cyl(0.05, 3.3, 8, cx, 17, cz + 9, '#eef3f6', { seg: 4, ry: Math.PI / 4 }); k.rod([cx, 21, cz + 9], [cx, 22.6, cz + 9], 0.07, '#d8b45a'); k.rod([cx - 0.5, 22, cz + 9], [cx + 0.5, 22, cz + 9], 0.07, '#d8b45a');
    k.box(1.7, 2.8, 0.2, cx, 1.4, cz + 11.25, '#4a3022', { air: true }); k.ball(0.75, cx, 5.4, cz + 11.1, '', 'glass');
    // Log piles, sledges, snow heaps, the rescue hut by the strip
    for (const [x, z] of [[905, N + 1.2], [962, S - 1], [700, S - 0.4]]) for (let i = 0; i < 9; i++) k.cyl(0.17, 0.17, 2.4, x, 0.2 + Math.floor(i / 3) * 0.33, z + (i % 3) * 0.36 - 0.36, i % 2 ? '#8a6a48' : '#77583a', { rz: Math.PI / 2 });
    for (const [x, z, s] of [[815, S - 2, 1.4], [1034, N + 2, 1.8], [980, S - 1.5, 1.2], [690, N + 2.5, 1.6]]) k.ball(s, x, -0.15, z, '#f1f5f8', undefined, 0.55);
    k.box(10, 3.2, 7, 842, 1.6, -3606, '#a8322c'); k.box(10.8, 0.5, 8, 842, 3.5, -3606, '#f1f5f8'); k.box(1.2, 2.2, 0.1, 842, 1.1, -3609.6, '#f1ede2', { air: true }); k.box(1.6, 0.4, 0.12, 846, 2, -3609.6, '#ffffff', { air: true }); k.box(0.4, 1.6, 0.13, 846, 2, -3609.6, '#ffffff', { air: true });
    this.put(k.build(), 1100);
    // The chairlift climbs out of the village
    const lift = new Kit(this.host.solids); let was: [number, number, number] | null = null;
    for (let i = 0; i < 9; i++) {
      const x = 1000 + i * 40, z = -3430 + i * 34, y = this.ground(x, z) + 9;
      lift.cyl(0.25, 0.34, 9, x, y - 4.5, z, '#8d939c'); lift.box(0.3, 0.3, 5, x, y, z, '#5f6b72', { ry: 0.7, air: true });
      if (was) for (const s of [-1.6, 1.6]) { const a: [number, number, number] = [was[0] - s * 0.6, was[1], was[2] + s * 0.7], b: [number, number, number] = [x - s * 0.6, y, z + s * 0.7]; lift.rod(a, b, 0.03, '#1c1d20', undefined, 4); for (const t of [0.3, 0.8]) { const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; lift.rod([p[0], p[1], p[2]], [p[0], p[1] - 2, p[2]], 0.03, '#5f6b72', undefined, 4); lift.box(1.7, 0.1, 0.6, p[0], p[1] - 2.1, p[2], '#c0342b', { ry: 0.7, air: true }); lift.box(1.7, 0.7, 0.08, p[0] - 0.2, p[1] - 1.8, p[2] + 0.25, '#c0342b', { ry: 0.7, air: true }); } }
      was = [x, y, z];
    }
    this.put(lift.build(), 1200);
    for (let x = 670; x < 1180; x += 52) this.lampPost(x, z0 - 11.6);
  }

  private lampPost(x: number, z: number): void {
    const k = new Kit(this.host.solids);
    k.cyl(0.07, 0.12, 4.2, x, 2.1, z, '#23262c'); k.cyl(0.26, 0.16, 0.5, x, 4.4, z, '#ffe2b0', { part: 'lamp', seg: 6, air: true }); k.cyl(0.05, 0.34, 0.25, x, 4.75, z, '#23262c', { seg: 6, air: true });
    this.put(k.build(), 500);
    this.host.addLamp(x, 4.1, z, '#ffcf90', 26, 18);
  }

  private traffic(): void {
    const pal = ['#7d3a2c', '#dfe3e2', '#2f4a5e', '#8a7a4c', '#3f4a40', '#b9bcbf'], r = seeded(5);
    const routes = [['north', 'west'], ['north', 'east']].map((ids) => ids.flatMap((id, i) => ROADS.find((q) => q.id === id)!.path.slice(i ? 1 : 3)));
    for (let i = 0; i < 26; i++) {
      const path = routes[i % 2], len = path.length - 1;
      this.cars.push({ path, len, s: r() * len, dir: i % 4 < 2 ? 1 : -1, v: 1, top: 17 + r() * 8, x: 1e6, z: 1e6, ry: 0, color: pal[i % pal.length] });
    }
    this.fleet = new CarFleet(this.root, this.cars.length);
    this.paints = this.cars.map((c) => col(c.color));
    const panes = new THREE.Mesh(mergeGeometries(this.lit)!, this.glow);
    this.root.add(panes);
    this.far.push({ o: panes, x: 0, z: -3000, r: 1500, see: 900 });
    this.lit = [];
  }

  // ------------------------------------------------------------------ Every frame
  private dummy = new THREE.Object3D();
  update(dt: number, cam: THREE.Vector3, px: number, pz: number, night: number, gait: (h: Human, sw: number) => void): void {
    this.time += dt;
    const on = cam.z < -700 && cam.x < 1900;
    this.root.visible = on;
    if (!on) return;
    for (const f of this.far) f.o.visible = Math.hypot(f.x - cam.x, f.z - cam.z) - f.r < f.see;
    if (this.stray.taken) this.stray.g.visible = false;
    this.glow.emissiveIntensity = night * 1.5;
    this.fleet.lampMat.color.setScalar(0.55 + night * 5);
    this.dish.rotation.y += dt * 1.1;
    this.sock.rotation.set(0.18 + Math.sin(this.time * 2.1) * 0.06, 0.5 + Math.sin(this.time * 0.7) * 0.25, 0, 'YXZ');
    this.pumpjacks.forEach((p, i) => { p.rotation.x = Math.sin(this.time * 0.9 + i * 2) * 0.24; });
    for (const p of this.people) {
      const g = p.h.group, dx = px - p.spec.x, dz = pz - p.spec.z, d = Math.hypot(dx, dz);
      g.visible = Math.hypot(cam.x - p.spec.x, cam.z - p.spec.z) < 110;
      if (!g.visible) continue;
      const want = d < 6 ? Math.atan2(dx, dz) : p.yaw;
      g.rotation.y += Math.atan2(Math.sin(want - g.rotation.y), Math.cos(want - g.rotation.y)) * Math.min(1, dt * 4);
      gait(p.h, 0);
      const br = Math.sin(this.time * 1.6 + p.spec.idx) * 0.02;
      p.h.leftArm.rotation.x = -0.08 + br; p.h.rightArm.rotation.x = -0.06 - br;
      fist(p.h.leftArm, 0.35); fist(p.h.rightArm, 0.35);
    }
    const D = this.dummy;
    this.fleet.begin();
    this.cars.forEach((c, i) => {
      const n = Math.max(0, Math.min(c.len - 1, Math.floor(c.s))), a = c.path[n], b = c.path[n + 1], t = c.s - n, L = Math.hypot(b.x - a.x, b.z - a.z) || 1, ux = (b.x - a.x) / L, uz = (b.z - a.z) / L;
      const x = a.x + (b.x - a.x) * t - uz * c.dir * 2.7, z = a.z + (b.z - a.z) * t + ux * c.dir * 2.7;
      let gap = 60; // brake for you, and for the car in front
      const look = (ox: number, oz: number): void => { const ex = ox - x, ez = oz - z, f = (ex * ux + ez * uz) * c.dir, s = Math.abs(ex * uz - ez * ux); if (f > 0 && f < gap && s < 2.4) gap = f; };
      look(px, pz);
      for (const o of this.cars) if (o !== c && o.x < 1e5) look(o.x, o.z);
      if (c.held) c.held = Math.max(0, c.held - dt);
      const want = c.held ? 0 : gap > 30 ? 1 : Math.max(0, (gap - 7) / 23);
      c.v += Math.max((-13 / c.top) * dt,  Math.min(0.4 * dt, want - c.v));
      c.s += (c.dir * c.top * c.v * dt) / L;
      if (c.s > c.len) c.s = 0;
      if (c.s < 0) c.s = c.len - 1e-3;
      const far = Math.hypot(x - cam.x, z - cam.z) > 1100;
      c.x = far ? 1e6 : x; c.z = far ? 1e6 : z;
      c.ry = Math.atan2(ux * c.dir, uz * c.dir);
      D.position.set(x, far ? -200 : a.y + (b.y - a.y) * t + 0.06, z);
      D.rotation.set(-Math.atan2((b.y - a.y) * c.dir, L), c.ry, 0, 'YXZ');
      D.scale.setScalar(CAR_SCALE);
      D.updateMatrix();
      if (!far) this.fleet.add(this.kind(i) as 'sedan' | 'suv', D.matrix, this.paints[i], Math.hypot(x - cam.x, z - cam.z), 60 + i);
    });
    this.fleet.end();
  }
}
