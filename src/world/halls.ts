import * as THREE from 'three';
import { Kit } from './boats';
import { Solids } from './solids';
import type { InteriorDef, InteriorNpc, InteriorSpot, Person } from './interiors';
import type { Uniform } from './humans';

export type Mk = (idx: number, wear?: Uniform) => Person;
type Box = { minX: number; maxX: number; minZ: number; maxZ: number };

/** A big room built out of welded pieces, so a whole hall costs a handful of draw calls. */
export class Hall {
  readonly group = new THREE.Group();
  readonly k = new Kit();
  /** What the camera cannot see through, and what you cannot walk through. */
  readonly colliders: THREE.Box3[] = [];
  readonly hard: THREE.Box3[] = [];
  readonly npcs: InteriorNpc[] = [];
  readonly spots: InteriorSpot[] = [];
  readonly cast: Person[] = [];

  constructor(readonly o: THREE.Vector3, readonly W: number, readonly D: number, readonly H: number, private mk: Mk) {
    this.group.position.copy(o);
    this.group.visible = false;
    this.k.finish = 'dull';
  }
  solid(w: number, d: number, x: number, z: number, h = 5, seeThrough = h < 2.6): void {
    const b = (new THREE.Box3(new THREE.Vector3(this.o.x + x - w / 2, 0, this.o.z + z - d / 2), new THREE.Vector3(this.o.x + x + w / 2, h, this.o.z + z + d / 2)));
    this.hard.push(b);
    if (!seeThrough) this.colliders.push(b);
  }
  box(w: number, h: number, d: number, x: number, y: number, z: number, hex: string, solid = false): void {
    this.k.box(w, h, d, x, y, z, hex);
    if (solid) this.solid(w, d, x, z, y + h / 2);
  }
  shine(w: number, h: number, d: number, x: number, y: number, z: number, hex: string): void { this.k.box(w, h, d, x, y, z, hex, { part: 'lamp' }); }
  /** A wall along x or z with doorways cut in it, given as positions along the wall. */
  wall(ax: 'x' | 'z', at: number, from: number, to: number, hex: string, gaps: [number, number][] = [], h = this.H): void {
    let a = from;
    const put = (p: number, q: number, y0: number, y1: number, hard: boolean): void => {
      if (q - p < 0.02) return;
      const len = q - p, mid = (p + q) / 2;
      if (ax === 'x') this.box(len, y1 - y0, 0.3, mid, (y0 + y1) / 2, at, hex, hard); else this.box(0.3, y1 - y0, len, at, (y0 + y1) / 2, mid, hex, hard);
    };
    for (const [c, w] of [...gaps].sort((p, q) => p[0] - q[0])) { put(a, c - w / 2, 0, h, true); if (h > 2.9) { put(c - w / 2, c + w / 2, 2.7, h, false); this.beam(ax, at, c, w, h); } a = c + w / 2; }
    put(a, to, 0, h, true);
  }
  /** Over a doorway: you walk under it, but the camera must not hide inside it. */
  private beam(ax: 'x' | 'z', at: number, c: number, w: number, h: number): void {
    const [x, z, a, b] = ax === 'x' ? [c, at, w, 0.3] : [at, c, 0.3, w];
    this.colliders.push(new THREE.Box3(new THREE.Vector3(this.o.x + x - a / 2, 2.7, this.o.z + z - b / 2), new THREE.Vector3(this.o.x + x + a / 2, h, this.o.z + z + b / 2)));
  }
  shell(floor: string, wall: string, roof: string): void {
    const { W, D, H } = this;
    this.box(W, 0.1, D, 0, -0.05, 0, floor);
    this.box(W, 0.2, D, 0, H + 0.1, 0, roof);
    for (const s of [-1, 1]) { this.box(W, H, 0.3, 0, H / 2, s * (D / 2 + 0.15), wall, true); this.box(0.3, H, D, s * (W / 2 + 0.15), H / 2, 0, wall, true); }
  }
  light(x: number, y: number, z: number, hex: string, power: number, range: number): void {
    const l = new THREE.PointLight(hex, power * 1.9, range * 1.25, 1.4);
    l.position.set(x, y, z);
    this.group.add(l);
  }
  private pools: [x: number, z: number, hex: string, r: number, y: number][] = [];
  /** The patch of floor a lamp lights up, for lamps too far off to have a light of their own just now. */
  pool(x: number, z: number, hex: string, r = 7, y = 0.075): void { this.pools.push([x, z, hex, r, y]); }
  private shinePools(): void {
    if (!this.pools.length || typeof document === 'undefined') return;
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'); if (!g || !g.createRadialGradient) return;
    const f = g.createRadialGradient(64, 64, 2, 64, 64, 64); for (const [at, v] of [[0, 1], [0.25, 0.62], [0.55, 0.22], [0.8, 0.06], [1, 0]]) f.addColorStop(at, `rgba(255,255,255,${v})`);
    g.fillStyle = f; g.fillRect(0, 0, 128, 128);
    const n = this.pools.length, geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), n), M = new THREE.Matrix4(), C = new THREE.Color();
    this.pools.forEach(([x, z, hex, r, y], i) => { m.setMatrixAt(i, M.makeScale(r, 1, r).setPosition(x, y, z)); m.setColorAt(i, C.set(hex)); });
    m.frustumCulled = false; m.renderOrder = 2; m.name = 'pools'; this.group.add(m);
  }
  /** A hanging lamp you can see, with its light. */
  lamp(x: number, z: number, hex: string, power: number, range: number, y = this.H - 1.2): void {
    this.k.rod([x, this.H, z], [x, y + 0.2, z], 0.02, '#111');
    this.k.cyl(0.08, 0.34, 0.24, x, y + 0.12, z, '#1b1c20', { seg: 14 });
    this.k.ball(0.11, x, y - 0.03, z, hex, 'lamp');
    this.light(x, y - 0.4, z, hex, power, range);
  }
  /** Everything over a low room. You never see it, but the camera must not climb up into it. */
  lid(w: number, d: number, x: number, z: number, y: number): void { this.colliders.push(new THREE.Box3(new THREE.Vector3(this.o.x + x - w / 2, y, this.o.z + z - d / 2), new THREE.Vector3(this.o.x + x + w / 2, this.H, this.o.z + z + d / 2))); }
  /** The wall at the back of a row of cells, facing the door, with everything behind it closed off. Call it after `skin`. */
  backWall(w: number, h: number, x: number, z: number, hex: string): void {
    const d = this.D / 2 - z;
    this.box(w, h, d, x, h / 2, z + d / 2, hex, true);
    this.face?.(w, h, x, z - 0.004);
  }
  private face: ((w: number, h: number, x: number, z: number) => void) | null = null;
  bars(ax: 'x' | 'z', at: number, from: number, to: number, h = 2.7, hard = true, step = 0.24): void {
    const hex = '#30343b', n = Math.round((to - from) / step);
    for (let i = 0; i <= n; i++) { const p = from + (i / n) * (to - from); if (ax === 'x') this.k.cyl(0.022, 0.022, h, p, h / 2, at, hex, { seg: 5 }); else this.k.cyl(0.022, 0.022, h, at, h / 2, p, hex, { seg: 5 }); }
    for (const y of [0.12, h * 0.5, h - 0.05]) { if (ax === 'x') this.box(to - from, 0.05, 0.05, (from + to) / 2, y, at, hex); else this.box(0.05, 0.05, to - from, at, y, (from + to) / 2, hex); }
    if (hard) { if (ax === 'x') this.solid(to - from, 0.16, (from + to) / 2, at, h, true); else this.solid(0.16, to - from, at, (from + to) / 2, h, true); }
  }
  spot(id: string, label: string, x: number, z: number, r: number): void { this.spots.push({ id, label: `Press E — ${label}`, pos: new THREE.Vector3(this.o.x + x, 0, this.o.z + z), radius: r }); }

  sit(q: Person): void {
    for (const l of [q.leftLeg, q.rightLeg]) { l.rotation.x = -1.5; const b = l.userData.lower as THREE.Object3D | undefined; if (b) b.rotation.x = 1.5; }
    for (const a of [q.leftArm, q.rightArm]) { a.rotation.x = -0.45; const b = a.userData.lower as THREE.Object3D | undefined; if (b) b.rotation.x = -0.75; }
  }
  extra(idx: number, x: number, z: number, yaw: number, wear?: Uniform, seat = 0): Person {
    const p = this.mk(idx, wear);
    p.group.position.set(x, seat ? seat - 0.42 : 0.02, z);
    p.group.rotation.y = yaw;
    if (seat) this.sit(p); else this.solid(0.6, 0.6, x, z, 1.8);
    this.group.add(p.group);
    this.cast.push(p);
    return p;
  }
  /** Real surfaces over the outer walls and the floor: bricks and flagstones, or painted block and worn concrete. */
  skin(look: 'brick' | 'block', wall: string, floor: string): void {
    const make = (size: number, draw: (g: CanvasRenderingContext2D, rnd: () => number) => void): THREE.CanvasTexture => {
      const c = document.createElement('canvas'); c.width = c.height = size;
      let q = 7; draw(c.getContext('2d')!, () => ((q = (q * 16807) % 2147483647) / 2147483647));
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
    };
    const tone = (hex: string, k: number): string => `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`, brick = look === 'brick';
    const grime = (g: CanvasRenderingContext2D, rnd: () => number, n: number): void => { for (let i = 0; i < n; i++) { const x = rnd() * 512, y = rnd() * 512, a = 12 + rnd() * 60, e = g.createRadialGradient(x, y, 0, x, y, a); e.addColorStop(0, `rgba(12,9,8,${0.05 + rnd() * 0.1})`); e.addColorStop(1, 'rgba(12,9,8,0)'); g.fillStyle = e; g.fillRect(x - a, y - a, a * 2, a * 2); } };
    const wallT = make(512, (g, rnd) => {
      g.fillStyle = tone(wall, brick ? 0.62 : 0.86); g.fillRect(0, 0, 512, 512);
      const rows = brick ? 16 : 6, cols = brick ? 8 : 4, h = 512 / rows, w = 512 / cols, gap = brick ? 3 : 2;
      for (let j = 0; j < rows; j++) for (let i = -1; i < cols; i++) { g.fillStyle = tone(wall, (brick ? 0.82 : 0.96) + rnd() * (brick ? 0.36 : 0.07)); g.fillRect(i * w + (j % 2) * (w / 2) + gap / 2, j * h + gap / 2, w - gap, h - gap); }
      grime(g, rnd, brick ? 40 : 14);
    });
    const floorT = make(512, (g, rnd) => {
      g.fillStyle = tone(floor, brick ? 0.55 : 1); g.fillRect(0, 0, 512, 512);
      if (brick) for (let j = 0; j < 4; j++) { let x = -rnd() * 60; while (x < 512) { const w = 90 + rnd() * 90; g.fillStyle = tone(floor, 0.84 + rnd() * 0.3); g.fillRect(x + 2, j * 128 + 2, w - 4, 124); x += w; } }
      else { g.strokeStyle = tone(floor, 0.8); g.lineWidth = 3; g.strokeRect(0, 0, 512, 512); }
      for (let i = 0; i < 2600; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.06)'; g.fillRect(rnd() * 512, rnd() * 512, 2, 2); }
      grime(g, rnd, 26);
    });
    const { W, D, H } = this, add = (w: number, h: number, t: THREE.Texture, per: number, at: [number, number, number], rx: number, ry: number): void => {
      const g = new THREE.PlaneGeometry(w, h), uv = g.getAttribute('uv') as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / per, (uv.getY(i) * h) / per);
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: brick ? 1.4 : 0.5, roughness: 0.88 }));
      m.position.set(...at); m.rotation.set(rx, ry, 0); m.receiveShadow = true; this.group.add(m);
    };
    const p = brick ? 2.6 : 2.4;
    add(W, H, wallT, p, [0, H / 2, -D / 2 + 0.02], 0, 0); add(W, H, wallT, p, [0, H / 2, D / 2 - 0.02], 0, Math.PI);
    add(D, H, wallT, p, [-W / 2 + 0.02, H / 2, 0], 0, Math.PI / 2); add(D, H, wallT, p, [W / 2 - 0.02, H / 2, 0], 0, -Math.PI / 2);
    add(W, D, floorT, brick ? 5 : 4, [0, 0.008, 0], -Math.PI / 2, 0);
    this.face = (w, h, x, z) => add(w, h, wallT, p, [x, h / 2, z], 0, Math.PI);
  }
  /** A patch of open sky overhead. */
  sky(w: number, d: number, x: number, y: number, z: number): void {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d')!, q = g.createLinearGradient(0, 0, 0, 256);
    q.addColorStop(0, '#5d86ad'); q.addColorStop(1, '#93adc0'); g.fillStyle = q; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 26; i++) { const a = (i * 83) % 256, b = (i * 47) % 256, e = g.createRadialGradient(a, b, 0, a, b, 34); e.addColorStop(0, 'rgba(226,232,236,.34)'); e.addColorStop(1, 'rgba(226,232,236,0)'); g.fillStyle = e; g.fillRect(0, 0, 256, 256); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: t }));
    m.position.set(x, y, z); m.rotation.x = Math.PI / 2; this.group.add(m);
  }
  person(id: string, name: string, role: string, dialogue: string, x: number, z: number, yaw: number, idx: number, anim: InteriorNpc['anim'], chatter: string[], wear?: Uniform, live = false): void {
    const p = this.mk(idx, wear);
    p.group.position.set(x, 0.02, z);
    p.group.rotation.y = yaw;
    this.group.add(p.group);
    if (!live) this.solid(0.8, 0.8, x, z, 1.8);
    this.npcs.push({ live, id, name, role, dialogue, person: p, anim, phase: idx * 1.3, chatter, chatterAt: 5 + (idx % 11) * 1.9 });
  }
  text(lines: string[], w: number, h: number, x: number, y: number, z: number, ry: number, ink: string, paper: string, px = 64, glow = true): void {
    const c = document.createElement('canvas');
    c.width = 1024; c.height = Math.round((1024 * h) / w);
    const g = c.getContext('2d')!;
    g.fillStyle = paper; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    lines.forEach((t, i) => { g.font = `700 ${px}px "Barlow Condensed", "Arial Narrow", sans-serif`; g.fillText(t, 512, (c.height * (i + 0.5)) / lines.length, 990); });
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glow ? new THREE.MeshBasicMaterial({ map: t }) : new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }));
    m.position.set(x, y, z);
    m.rotation.y = ry;
    this.group.add(m);
  }
  done(id: string, kind: string, name: string, spawn: [number, number], exit: [number, number], hemi: number, music: InteriorDef['music']): InteriorDef {
    this.group.add(this.k.build(false));
    this.shinePools();
    const { o, W, D } = this, solids = new Solids();
    solids.box(o.x, o.z, W + 4, D + 4, -0.2, 0);
    for (const c of this.hard) solids.box((c.min.x + c.max.x) / 2, (c.min.z + c.max.z) / 2, c.max.x - c.min.x, c.max.z - c.min.z, 0, c.max.y);
    return {
      id, kind, name, group: this.group, origin: o, colliders: this.colliders, hard: this.hard, solids, npcs: this.npcs, spots: this.spots, cast: this.cast, hemi, music,
      bounds: { minX: o.x - W / 2 + 0.6, maxX: o.x + W / 2 - 0.6, minZ: o.z - D / 2 + 0.6, maxZ: o.z + D / 2 - 0.6 },
      spawn: new THREE.Vector3(o.x + spawn[0], 0.02, o.z + spawn[1]), exitPos: new THREE.Vector3(o.x + exit[0], 0.02, o.z + exit[1]),
    };
  }
}

export const INMATE: Uniform = { jacket: '#c8642a', pants: '#b85a24' }, GUARD_WEAR: Uniform = { jacket: '#1f2f4f', pants: '#161d2c', hat: '#111827', stripe: '#c8d2e0' };
export const PRISON = { W: 58, D: 40 };
/** Parts of the prison, relative to the middle of it. */
export const WINGS: Record<'cell' | 'max' | 'wing' | 'all', Box> = {
  cell: { minX: -27.6, maxX: -24.9, minZ: 15.4, maxZ: 19.2 },
  max: { minX: 17.2, maxX: 28.2, minZ: 9.2, maxZ: 19.2 },
  wing: { minX: -28.4, maxX: 14.2, minZ: 5.2, maxZ: 19.4 },
  all: { minX: -28.4, maxX: 14.2, minZ: -19.4, maxZ: 19.4 },
};

/** Greywater Prison: a cell block, a workshop, a laundry, a canteen, a gym, a yard, and a door nobody likes. */
export function buildPrison(id: string, name: string, o: THREE.Vector3, mk: Mk): InteriorDef {
  const { W, D } = PRISON, h = new Hall(o, W, D, 6.4, mk), GREY = '#8d9196', PALE = '#a9b0b0', DARK = '#4b5057';
  h.shell('#7b8083', GREY, '#6c7276');
  h.skin('block', '#9a9f9f', '#83888a');
  // --- Cell block along the back: ten cells, two floors, and a landing
  const cells = 10, cw = 4.2, x0 = -28;
  for (let i = 0; i <= cells; i++) { const x = x0 + i * cw; h.box(0.22, 6.2, 4.2, x, 3.1, 17.3, PALE, true); }
  h.backWall(W, 6.4, 0, 19.44, GREY);
  h.lid(cells * cw, 6, x0 + (cells * cw) / 2, 17, 2.94);
  // What the bars go up into, on both floors
  h.box(cells * cw, 0.24, 0.16, x0 + (cells * cw) / 2, 2.82, 15.15, DARK); h.box(cells * cw, 0.5, 0.16, x0 + (cells * cw) / 2, 6.15, 15.15, DARK); h.box(cells * cw, 0.06, 0.06, x0 + (cells * cw) / 2, 3.19, 15.15, DARK);
  h.box(cells * cw, 0.22, 5.6, x0 + (cells * cw) / 2, 3.05, 16.9, '#7c8187');
  for (let i = 0; i < cells; i++) {
    const x = x0 + (i + 0.5) * cw, mine = i === 0;
    for (const f of [0, 3.16]) {
      if (f) for (let b = 0; b <= 12; b++) h.k.cyl(0.02, 0.02, 2.74, x - 2 + (b / 12) * 4, f + 1.37, 15.15, '#30343b', { seg: 5 });
      h.box(1.9, 0.14, 0.85, x - 0.9, f + 0.55, 19.01, '#5b6168'); h.box(1.86, 0.16, 0.8, x - 0.9, f + 0.7, 19.01, i % 2 ? '#c9c3b2' : '#b3bcc4');
      h.box(1.9, 0.14, 0.85, x - 0.9, f + 1.65, 19.01, '#5b6168'); h.box(1.86, 0.16, 0.8, x - 0.9, f + 1.8, 19.01, '#8f979e');
      h.box(0.5, 0.42, 0.55, x + 1.5, f + 0.21, 19.1, '#d5d8da'); h.box(0.5, 0.42, 0.14, x + 1.5, f + 0.63, 19.37, '#d5d8da');
      h.shine(1, 0.5, 0.03, x + 0.2, f + 2.35, 19.44, '#bcd3e6');
    }
    h.solid(1.9, 0.85, x - 0.9, 19.01, 0.8);
    h.bars('x', 15.15, x - 2, mine ? x - 0.7 : x + 2);
    if (mine) { h.bars('x', 15.15, x + 0.75, x + 2); h.k.box(0.05, 2.7, 1.3, x + 0.78, 1.35, 14.55, '#30343b'); }
  }
  for (const y of [3.95]) h.k.rod([x0, y, 14.2], [x0 + cells * cw, y, 14.2], 0.03, '#d0b13a');
  for (let i = 0; i <= 28; i++) h.k.rod([x0 + i * 1.5, 3.16, 14.2], [x0 + i * 1.5, 3.95, 14.2], 0.018, '#8a7a2c');
  for (let i = 0; i < 12; i++) h.box(1.3, 0.09, 0.34, 11.8, 0.26 + i * 0.26, 10.2 + i * 0.36, '#5b6168');
  for (const s of [-0.66, 0.66]) h.k.box(0.06, 0.3, 5.1, 11.8 + s, 1.62, 12.18, DARK, { rx: -Math.atan2(0.26, 0.36), air: true }); // what the treads are bolted to
  h.solid(1.3, 4.2, 11.8, 12.2, 3);
  // Wing floor: tables bolted down, a card game, a phone
  for (const [x, z] of [[-20, 9.6], [-12, 9.6], [-4, 9.6]] as const) {
    h.k.cyl(0.85, 0.85, 0.07, x, 0.8, z, '#9aa0a5', { seg: 18 }); h.k.cyl(0.08, 0.12, 0.8, x, 0.4, z, DARK); h.solid(1.5, 1.5, x, z, 0.9);
    for (let q = 0; q < 4; q++) h.k.cyl(0.22, 0.22, 0.06, x + Math.cos(q * 1.57) * 1.35, 0.48, z + Math.sin(q * 1.57) * 1.35, '#7c8187', { seg: 12 }), h.k.cyl(0.05, 0.08, 0.46, x + Math.cos(q * 1.57) * 1.35, 0.23, z + Math.sin(q * 1.57) * 1.35, DARK, { seg: 8 });
  }
  h.box(0.12, 1.1, 0.12, -27.85, 0.55, 8, DARK, true); h.box(0.5, 0.9, 0.2, -28.2 + 0.35, 1.5, 8, '#20242b'); h.box(0.1, 0.34, 0.12, -27.7, 1.55, 8, '#0c0d10');
  for (const x of [-22, -10, 2]) { h.shine(3.2, 0.06, 0.3, x, 6.37, 10, '#eef4ff'); h.light(x, 5.2, 10, '#dfe9f7', 17, 15); }
  h.light(-26, 2.3, 17.2, '#ffe9c4', 7, 6);
  h.text(['B WING', 'QUIET AFTER LOCK-UP'], 5, 1.5, -10, 4.9, 4.86, 0, '#e8e2cf', '#39424b', 150, false);
  // --- The wall across the middle, with ways to everything else
  h.wall('x', 4.7, -29, 14.6, GREY, [[-21.5, 2.6], [-8, 2.6], [6.6, 2.6]]);
  for (const x of [-21.5, -8, 6.6]) h.box(2.7, 0.3, 0.42, x, 2.75, 4.7, '#c9a227');
  // --- Workshop (left, front): plate presses and a bench
  h.wall('z', -14.4, -20, 4.7, PALE, [[-1, 2.4]]);
  for (const [x, z] of [[-25.6, -2.4], [-25.6, -7], [-25.6, -11.6]] as const) {
    h.box(1.7, 1, 1.4, x, 0.5, z, '#3f6b57', true); h.box(0.3, 1.5, 1.16, x - 0.68, 1.7, z, '#35594a'); h.box(1.5, 0.35, 1.2, x - 0.05, 2.3, z, '#3f6b57'); h.k.cyl(0.16, 0.16, 0.7, x + 0.2, 1.75, z, '#c9cdd2'); h.box(0.7, 0.03, 0.36, x + 0.2, 1.03, z, '#e9e4cf');
  }
  h.box(5.4, 0.12, 1.2, -19.6, 0.95, -8, '#8a6a45', true); for (const x of [-22, -17.2]) h.box(0.12, 0.9, 1, x, 0.45, -8, '#54575c');
  for (let i = 0; i < 9; i++) h.box(0.52, 0.02 + i * 0, 0.12, -21.8 + i * 0.52, 1.03, -8 + (i % 3) * 0.25 - 0.25, i % 2 ? '#e9e4cf' : '#ffd45a');
  h.box(3.4, 2, 0.2, -21.5, 2, -19.88, '#4a4f55'); for (let i = 0; i < 8; i++) h.box(0.07, 0.5, 0.06, -22.9 + i * 0.4, 2.2, -19.76, '#c9cdd2');
  h.lamp(-21.5, -5, '#ffe2ad', 17, 13); h.lamp(-21.5, -14, '#ffe2ad', 14, 11);
  h.text(['WORKSHOP', 'EVERY PLATE STRAIGHT'], 4, 1.2, -14.57, 3.9, -8, -Math.PI / 2, '#2b2f33', '#d8c777', 150, false);
  // --- Laundry behind the workshop wall, with a floor that sounds hollow
  h.wall('x', -13.4, -14.4, -3.2, PALE, [[-9, 2.4]]);
  for (let i = 0; i < 4; i++) { const x = -13.1 + i * 2.1; h.box(1.7, 1.9, 1.3, x, 0.95, -18.9, '#d9dcde', true); h.k.cyl(0.55, 0.55, 0.06, x, 1.05, -18.22, '#23282e', { rx: Math.PI / 2, seg: 20 }); h.k.cyl(0.42, 0.42, 0.08, x, 1.05, -18.2, '#5a7486', { rx: Math.PI / 2, seg: 20 }); }
  h.box(1.4, 0.9, 1, -5, 0.45, -16, '#b9bfc3', true); h.box(1.3, 0.3, 0.9, -5, 1, -16, '#e4e7e8');
  h.box(1.5, 0.015, 1.2, -8.9, 0.012, -17.2, '#5a5e63');
  h.lamp(-8.8, -16.4, '#ffd9a0', 13, 10);
  // --- Canteen (middle, front)
  h.wall('z', -3.2, -20, -13.4, PALE);
  h.box(0.9, 1, 7, -13.4, 0.5, -8.6, '#a2a8ad', true); h.box(1.1, 0.06, 7.2, -13.4, 1.03, -8.6, '#d6dadd');
  for (let i = 0; i < 4; i++) h.k.cyl(0.36, 0.3, 0.3, -13.4, 1.16, -11 + i * 1.6, '#b7bcc0', { seg: 16 });
  for (const z of [-3, -6.6, -10.2]) for (const x of [-8.6, -4]) { h.box(3.2, 0.09, 0.95, x, 0.82, z, '#b7a27c', true); for (const s of [-1, 1]) h.box(3.2, 0.07, 0.34, x, 0.48, z + s * 0.85, '#8b7a5c'); for (const q of [-1.2, 1.2]) h.box(0.1, 0.8, 1.9, x + q, 0.4, z, DARK); }
  h.shine(3.2, 0.06, 0.3, -6.5, 6.37, -4.5, '#fff3dc'); h.light(-7, 5, -4.6, '#fff0d2', 18, 14); h.light(-7, 5, -10.6, '#fff0d2', 13, 11);
  // --- Gym and yard (right, front). The yard is open to the sky, or painted to look like it
  h.wall('z', 0.4, -20, 4.7, GREY, [[-4, 2.6]]);
  h.box(14, 0.03, 9.4, 7.6, 0.02, -0.2, '#4a5a52');
  for (const [x, z] of [[3.4, 1.4], [7.2, 1.4], [11, 1.4]] as const) {
    h.box(0.5, 0.51, 1.7, x, 0.255, z, '#2a2d33', true); for (const s of [-0.62, 0.62]) h.box(0.09, 1.3, 0.09, x + s, 0.65, z + 0.6, '#9aa0a5'); h.k.rod([x - 1.05, 1.25, z + 0.6], [x + 1.05, 1.25, z + 0.6], 0.025, '#d3d7da');
    for (const s of [-0.95, 0.95]) h.k.cyl(0.3, 0.3, 0.12, x + s, 1.25, z + 0.6, '#17191d', { rz: Math.PI / 2, seg: 18 });
  }
  for (let i = 0; i < 6; i++) { h.k.cyl(0.13, 0.13, 0.12, 13, 0.56, -2.6 + i * 0.5, '#17191d', { seg: 12 }); h.k.cyl(0.13, 0.13, 0.12, 13.4, 0.56, -2.6 + i * 0.5, '#17191d', { seg: 12 }); } h.box(0.8, 0.5, 3.2, 13.2, 0.25, -1.4, '#54575c', true);
  h.k.rod([12, 6.4, -3], [12, 2.98, -3], 0.02, '#8a8d92'); h.k.cyl(0.24, 0.24, 1.2, 12, 2.4, -3, '#7a2a22', { seg: 14 });
  h.lamp(7, 0, '#fff0d8', 18, 13);
  h.wall('x', -5.4, 0.4, 14.6, GREY, [[7.5, 3.4]]);
  h.box(14, 0.03, 14, 7.6, 0.025, -12.5, '#6d6a60'); h.sky(14, 14, 7.6, 6.3, -12.6);
  h.k.ring(1.7, 0.04, 7.6, 0.06, -12.4, '#e9e4cf', Math.PI / 2); h.box(13, 0.01, 0.08, 7.6, 0.05, -12.4, '#e9e4cf');
  h.k.cyl(0.07, 0.07, 3.4, 7.6, 1.7, -19.3, '#9aa0a5'); h.box(1.7, 1.1, 0.08, 7.6, 3.4, -19.1, '#e4e2da'); h.box(0.12, 0.12, 0.2, 7.6, 3.3, -19.22, '#9aa0a5'); h.k.ring(0.24, 0.02, 7.6, 3.05, -18.8, '#d9541e', Math.PI / 2);
  for (let i = 0; i < 24; i++) h.k.ring(0.2, 0.012, 1 + i * 0.58, 5.9, -19.78, '#b9bec3', 0, Math.PI / 2);
  h.box(1.8, 0.45, 0.5, 2.2, 0.23, -17.5, '#83817a', true); h.box(1.8, 0.45, 0.5, 2.2, 0.23, -9.5, '#83817a', true);
  h.light(4.5, 5, -12, '#dcecff', 20, 15); h.light(11, 5, -13, '#dcecff', 16, 13);
  // --- Maximum security (far right): three doors, no windows
  h.wall('z', 14.8, -20, 20, '#5d6268', [[1.6, 1.9]]);
  h.solid(0.36, 2, 14.8, 1.6, 2.7, false);
  { const door = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.75, 2.1), new THREE.MeshStandardMaterial({ color: '#9a3b2a', roughness: 0.6 })); door.position.set(14.54, 1.375, 1.6); door.castShadow = door.receiveShadow = true; h.group.add(door); h.group.userData.door = door; }
  h.text(['THE BLOCK', 'SEGREGATION'], 1.7, 0.8, 14.63, 3.2, 1.6, -Math.PI / 2, '#ffffff', '#9a3b2a', 170, false);
  h.wall('x', 8.6, 14.8, 29, '#5d6268', [[21, 0.01]]);
  for (const x of [16.8, 28.6]) h.box(0.3, 6.4, 11, x, 3.2, 14.3, '#575c62', true);
  h.box(2, 0.3, 0.9, 27.2, 0.45, 18.98, '#6b7178', true); h.box(1.9, 0.12, 0.8, 27.2, 0.66, 18.98, '#8f979e'); h.box(0.5, 0.42, 0.55, 18, 0.21, 19, '#c4c8cb'); h.solid(0.6, 0.6, 18, 19, 0.5);
  h.box(1.5, 0.08, 0.7, 22.5, 0.78, 19.08, '#6b7178', true); h.k.cyl(0.2, 0.2, 0.48, 22.5, 0.24, 17.9, '#6b7178');
  h.box(0.06, 0.02, 5, 20, 0.01, 13, '#c9a227'); h.bars('z', 20.6, 8.8, 12.4, 6.2); h.bars('x', 12.4, 14.9 + 2, 20.6, 6.2, true); h.box(2.6, 0.08, 1.3, 25.4, 3.6, 8.9, '#4a4f55'); h.box(1, 2.3, 0.12, 25, 1.15, 8.84, '#9a3b2a'); h.box(0.5, 0.14, 0.05, 25, 1.7, 8.92, '#15171a'); h.shine(3, 0.06, 0.3, 24.5, 6.37, 16.5, '#eef4ff'); h.light(24.5, 4.6, 17, '#dbe6f2', 12, 10); h.shine(0.5, 0.06, 0.5, 22.7, 6.37, 13.5, '#e9f0ff'); h.light(22.7, 4.6, 13.8, '#d5e2f5', 15, 12);
  for (let i = 0; i < 31; i++) h.box(0.02, 0.22, 0.02, 24 + (i % 10) * 0.09 + Math.floor(i / 10) * 1.1, 1.6 + (i % 3) * 0.01, 19.42, '#d9d6cc'); // somebody counted
  // Behind the wall: the guards' corridor, and the gate
  h.light(21.5, 4.4, -8, '#cfdcf0', 11, 12);
  h.box(6, 1.1, 1, 22, 0.55, -4, '#3b4553', true); h.shine(1.2, 0.7, 0.05, 21, 1.44, -4.1, '#7fb0d8'); h.shine(1.2, 0.7, 0.05, 23, 1.44, -4.1, '#7fb0d8');

  // --- People
  h.person('hale', 'Officer Hale', 'Wing officer', 'soul_hale', 9, 8.4, -1.4, 72, 'idle', ['Walk, do not run.', 'Shirts in. It is not a beach.', 'I can hear you thinking about it.'], GUARD_WEAR, true);
  h.person('tomasz', 'Tomasz', 'Drove a car', 'soul_tomasz', -13.6, 9.6, Math.PI / 2, 24, 'idle', ['The horse goes round corners.', 'My mother writes. She thinks I am at sea.'], INMATE);
  h.person('bishop', 'Bishop', 'Has his own tea', 'soul_bishop', -21.6, 9.6, Math.PI / 2, 40, 'idle', ['The tea is better than the company.', 'Everything is a matter of terms.'], { jacket: '#c8642a', pants: '#2a2c33' });
  h.person('fenn', 'Old Fenn', 'Does the floors', 'soul_fenn', -7.4, -16.2, 2.4, 52, 'sway', ['Mind the wet.', 'You learn a floor.', 'Listen. No? Give it time.'], { jacket: '#8a8f7a', pants: '#5b5f50' });
  h.person('foreman', 'The foreman', 'Workshop', 'jail_foreman', -23.2, -7, -1.2, 58, 'idle', ['Straight. It is the one thing I ask.', 'That one is a rhombus.'], { jacket: '#4a5560', pants: '#2b3036' });
  h.person('cookie', 'Dessert', 'Canteen', 'jail_cook', -12.3 - 2.0 + 0.2, -8.6, Math.PI / 2, 34, 'idle', ['Next!', 'There is no dessert. That is just my name.'], { jacket: '#e8e6de', pants: '#b85a24' });
  h.person('coach', 'Mrs Ola', 'Runs the gym', 'jail_coach', 9.2, -1.2, 0.3, 45, 'idle', ['Knees. Knees! Thank you.', 'I have had presidents crying on that bench.'], { jacket: '#2f6a57', pants: '#1f2a28' });
  for (const [i, x, z, ry] of [[16, -4, 11.0, Math.PI], [28, -2.65, 9.6, -Math.PI / 2], [36, -12, 8.25, 0], [48, -20, 10.95, Math.PI]] as const) h.extra(i, x, z, ry, INMATE, 0.5);
  for (const [i, x, z, ry] of [[12, -8.6, -3.85, 0], [30, -4.6, -5.75, Math.PI], [46, -9.2, -7.45, 0]] as const) h.extra(i, x, z, ry, INMATE, 0.5);
  h.extra(66, 22, -5.2, 0, GUARD_WEAR); // whoever is on the desk. Everybody else walks about: see jail.ts

  h.spot('bunk', 'Lie down', -26.8, 17.9, 1.9);
  h.spot('max_bunk', 'Lie down', 26, 17.7, 2.2);
  h.spot('jail_work', 'Press plates', -23.9, -2.4, 1.9); h.spot('jail_work', 'Press plates', -23.9, -11.6, 1.9);
  h.spot('jail_wash', 'Load the washing', -9, -17.2, 1.8);
  h.spot('jail_eat', 'Take a tray', -12.2, -9.4, 1.7);
  h.spot('jail_gym', 'Bench press', 3.4, 0, 1.5); h.spot('jail_gym', 'Bench press', 7.2, 0, 1.5); h.spot('jail_gym', 'Bench press', 11, 0, 1.4);
  h.spot('jail_cards', 'Sit in on the cards', -4, 7.7, 1.5);
  h.spot('jail_yard', 'Shoot hoops', 7.6, -15.6, 2.2);
  h.spot('jail_plan', 'Think about leaving', -27.2, 8, 1.8);
  h.spot('max_plan', 'Think about leaving', 19, 14, 2);
  return h.done(id, 'prison', name, [-26, 16.2], [-26, 16.2], 1, null);
}

/** Blackmere, relative to the middle of it: your cell, the row, and everywhere an hour outside lets you go. */
export const BLACK: Record<'cell' | 'hall' | 'row' | 'rowHall', Box> = {
  cell: { minX: -7.7, maxX: -3.3, minZ: 4.1, maxZ: 10.5 },
  hall: { minX: -21.2, maxX: 13.2, minZ: -12.2, maxZ: 10.5 },
  row: { minX: 15.2, maxX: 20.6, minZ: 4.1, maxZ: 10.5 },
  rowHall: { minX: -21.2, maxX: 21, minZ: -12.2, maxZ: 10.5 },
};
/** Maximum security: one corridor, five cells, a cage with a sky in it, and a red line across the floor. */
export function buildBlackmere(id: string, name: string, o: THREE.Vector3, mk: Mk): InteriorDef {
  const h = new Hall(o, 44, 26, 7, mk), PALE = '#b4bdc2', STEEL = '#59636c', DARK = '#2c3238', RED = '#8e2f26';
  h.shell('#87929a', '#8b959c', '#6a747b');
  h.skin('block', '#a7b1b6', '#7d868b');
  const doors: Record<string, THREE.Group> = {};
  const slide = (key: string, x: number, z: number): void => {
    const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: '#39424a', roughness: 0.42, metalness: 0.65 });
    for (let i = 0; i <= 6; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 3.06, 6), m); b.position.set(-0.7 + i * 0.233, 1.55, 0); g.add(b); }
    for (const y of [0.12, 1.1, 1.36, 3.02]) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.06), m); b.position.set(0, y, 0); g.add(b); }
    g.traverse((q) => { q.castShadow = true; }); g.position.set(x, 0, z); g.userData.shut = x; h.group.add(g); doors[key] = g;
  };
  const cell = (cx: number, mine: '' | 'cell' | 'row', w = 4.9): void => {
    h.box(1.95, 0.42, 0.95, cx - w / 2 + 1.15, 0.21, 10.28, '#79838a'); h.box(1.85, 0.13, 0.86, cx - w / 2 + 1.15, 0.5, 10.28, '#aeb6ab'); h.box(0.42, 0.1, 0.66, cx - w / 2 + 0.44, 0.6, 10.28, '#dedacb'); h.solid(1.95, 0.95, cx - w / 2 + 1.15, 10.28, 0.6);
    h.box(0.5, 0.42, 0.55, cx + w / 2 - 0.5, 0.21, 10.42, '#ccd2d5'); h.box(0.5, 0.56, 0.14, cx + w / 2 - 0.5, 0.69, 10.69, '#ccd2d5');
    h.box(w > 5 ? 1.35 : 1.15, 0.07, 0.55, cx + w / 2 - (w > 5 ? 0.5 : 0.62), 0.76, 7.4, '#79838a'); h.k.cyl(0.17, 0.17, 0.46, cx + w / 2 - 0.9, 0.23, 6.8, '#79838a');
    h.shine(0.95, 0.16, 0.03, cx, 3, 10.72, '#cfe0ea'); h.box(1.05, 0.26, 0.02, cx, 3, 10.75, DARK); // a window for people who like the idea of windows
    if (!mine) { h.bars('x', 3.4, cx - w / 2, cx + w / 2, 3.1); h.box(w, 0.4, 0.2, cx, 3.3, 3.4, STEEL); return; }
    h.bars('x', 3.4, cx - w / 2, cx + 0.3, 3.1); h.bars('x', 3.4, cx + 1.85, cx + w / 2, 3.1); h.box(w, 0.4, 0.2, cx, 3.3, 3.4, STEEL); slide(mine, cx + 1.08, 3.3);
  };
  for (let i = 0; i <= 5; i++) h.box(0.4, 3.6, 7.5, -19.05 + i * 5.4 - 0.05, 1.8, 7.1, PALE, true);
  h.backWall(27.3, 3.59, -5.5, 10.76, '#8b959c'); h.backWall(6.9, 3.59, 17.9, 10.76, '#8b959c');
  h.lid(27.4, 9.6, -5.5, 8.15, 3.6); h.lid(7.4, 9.6, 17.9, 8.15, 3.6);
  h.shine(1.1, 0.05, 0.16, -5.5, 3.57, 7, '#dcebf5'); h.light(-5.5, 3.1, 7, '#cfe0f0', 7, 8); // yours never goes off either
  for (let i = 0; i < 5; i++) cell(-16.3 + i * 5.4, i === 2 ? 'cell' : '');
  h.box(27.4, 0.3, 7.6, -5.5, 3.75, 7.1, '#6c767d'); h.box(27.4, 3, 0.3, -5.5, 5.4, 3.5, '#8b959c');
  h.box(0.5, 0.3, 0.05, -7.86, 0.42, 7.6, DARK); for (let i = 0; i < 4; i++) h.box(0.02, 0.24, 0.07, -8.04 + i * 0.12, 0.42, 7.6, '#8f999f');
  for (let i = 0; i < 26; i++) h.k.box(0.018, 0.2, 0.015, -4.6 + (i % 9) * 0.08 + Math.floor(i / 9) * 0.02, 1.7 - Math.floor(i / 9) * 0.32, 10.752, '#5a646b');
  // The corridor: a yellow line to walk on, numbers, and lights that never go off
  h.box(34, 0.012, 0.1, -4, 0.012, 1.7, '#d8b23c'); h.box(34, 0.012, 0.1, -4, 0.012, -1.7, '#d8b23c');
  for (const x of [-17, -9, -1, 7]) { h.shine(3.4, 0.06, 0.34, x, 6.97, 0, '#f1f7ff'); h.light(x, 5.2, 0, '#dfeaf6', 19, 14); }
  for (let i = 0; i < 5; i++) h.text([String(101 + i)], 0.7, 0.4, -16.3 + i * 5.4, 3.31, 3.27, Math.PI, '#e9eef1', '#39424a', 260, false);
  h.text(['BLACKMERE', 'NO TALKING. NO WHISTLING. NO EXCEPTIONS.'], 7.6, 1.6, -5.5, 5.3, 3.32, Math.PI, '#e9eef1', '#2f383f', 88, false);
  // The cage: an hour a day, and a rectangle of weather
  h.bars('z', -8.9, -12.4, -3.4, 4.2); h.bars('x', -3.4, -21, -15.9, 4.2); h.bars('x', -3.4, -14, -8.9, 4.2); h.box(1.9, 0.14, 0.16, -14.95, 2.7, -3.4, STEEL);
  h.box(12, 0.02, 9, -15, 0.02, -8, '#6f736d'); h.sky(12, 9, -15, 6.96, -8); for (let i = 0; i < 9; i++) h.k.rod([-22, 4.2, -12 + i * 1.07], [-8.9, 4.2, -12 + i * 1.07], 0.02, '#4a545c');
  h.k.rod([-19.4, 2.35, -10.4], [-16.6, 2.35, -10.4], 0.032, '#c7ced2'); for (const x of [-19.4, -16.6]) h.k.cyl(0.05, 0.05, 2.4, x, 1.2, -10.4, STEEL);
  h.light(-15, 5.4, -8, '#dbeaff', 20, 13);
  // The booth: a telephone, a sheet of glass, and a chair nobody has ever been comfortable in
  h.wall('z', -7.2, -13, -3.4, PALE); h.wall('z', 1.6, -13, -3.4, PALE); h.wall('x', -3.4, -7.2, 1.6, PALE, [[-2.8, 2.2]]);
  h.box(8.6, 1, 0.5, -2.8, 0.5, -9, STEEL, true); h.box(8.6, 0.06, 0.8, -2.8, 1.03, -8.9, '#9aa4aa');
  { const g = new THREE.Mesh(new THREE.BoxGeometry(8.6, 1.9, 0.05), new THREE.MeshStandardMaterial({ color: '#a9c4d0', transparent: true, opacity: 0.2, roughness: 0.08, metalness: 0.3 })); g.position.set(-2.8, 2, -9.05); h.group.add(g); }
  h.solid(8.6, 0.3, -2.8, -9.05, 3); for (const x of [-4.6, -1]) { h.box(0.12, 0.42, 0.14, x, 1.27, -8.7, '#14171a'); h.k.cyl(0.2, 0.2, 0.48, x, 0.24, -7.7, '#79838a'); }
  h.light(-2.8, 4.6, -7, '#fff0d6', 14, 10);
  // The trolley, and the chair where somebody watches all of it
  h.box(1.7, 1, 0.8, 7.4, 0.5, -11.6, '#49535b', true); for (let i = 0; i < 3; i++) h.shine(0.42, 0.3, 0.04, 6.9 + i * 0.48, 1.14, -11.6, '#7fb0d8'); h.light(7.6, 4.4, -8.4, '#cfdcf0', 13, 11);
  h.box(0.9, 1, 0.55, 4.6, 0.5, -3.1, '#9aa4aa', true); for (let i = 0; i < 3; i++) h.k.cyl(0.13, 0.13, 0.05, 4.35 + i * 0.26, 1.03, -3.1, '#d9d4c6');
  // The red line, and what is past it
  h.wall('z', 13.8, -13, 13, '#6b5a57', [[0, 2.3]]); h.box(0.5, 0.35, 2.5, 13.8, 2.85, 0, RED); h.box(0.35, 0.014, 6.4, 13, 0.014, 0, '#b8332a');
  h.text(['ROW'], 1.8, 0.7, 13.64, 3.5, 0, -Math.PI / 2, '#ffffff', RED, 420, false);
  h.box(0.4, 3.6, 7.5, 14.4, 1.8, 7.1, '#a39b97', true); h.box(0.4, 3.6, 7.5, 21.4, 1.8, 7.1, '#a39b97', true); cell(17.9, 'row', 6.4); h.box(7.6, 0.3, 7.6, 17.9, 3.75, 7.1, '#6f6764'); h.box(7.6, 3, 0.3, 17.9, 5.4, 3.5, '#8f8784');
  h.box(0.5, 0.3, 0.05, 14.66, 0.42, 8.4, DARK); h.light(17.9, 3.1, 6.8, '#ffe2b8', 12, 8); h.light(18, 5, -1.6, '#ffe6c8', 15, 11);
  h.box(0.16, 2.5, 1.3, 21.75, 1.25, 0, '#e6e2d6'); h.box(0.1, 2.7, 1.55, 21.82, 1.35, 0, '#a69f92'); h.k.ball(0.05, 21.6, 1.15, 0.45, '#c9a227'); h.box(0.12, 0.44, 0.26, 21.92, 1.6, -1.7, RED); h.box(0.1, 0.3, 0.09, 21.84, 1.6, -1.7, '#1a1c1f'); // a plain door, and a telephone
  h.box(1.5, 0.5, 0.5, 18, 0.25, -3.6, '#6b5a4a', true); h.box(8, 7, 0.3, 17.9, 3.5, -4.4, '#8f8784', true);
  h.group.userData.doors = doors;

  h.person('voss', 'Voss', 'Next door', 'black_voss', -10.4, 5, 2.6, 38, 'idle', ['Psst.', 'What day is it? No, do not tell me.', 'I can hear the sea. There is no sea.'], INMATE);
  h.person('quill', 'Quill', 'Cell 104', 'black_quill', -0.6, 5.4, Math.PI, 50, 'sway', ['Two thousand and six. Two thousand and seven.', 'They changed the soap.'], INMATE);
  h.person('lamb', 'Mr Lamb', 'Nineteen years on the row', 'black_lamb', 15.7, -2.4, 1.2, 52, 'idle', ['Morning. If it is.', 'I water that crack. There is a dandelion in it.', 'You get used to the lights.'], { jacket: '#d9d4c6', pants: '#8c867a' });
  h.spot('black_bunk', 'Sleep until the next bell', -6.7, 9, 1.5); h.spot('black_vent', 'Talk through the vent', -7.4, 7.2, 1.25); h.spot('black_desk', 'Sit at the desk', -4, 6.6, 1.3); h.spot('black_eat', 'The tray in the slot', -5.5, 4.4, 1.2);
  h.spot('black_bar', 'Pull-ups', -18, -9.8, 1.8); h.spot('black_glass', 'Pick up the telephone', -2.8, -7.6, 2.2);
  h.spot('row_bunk', 'Sleep until the next bell', 16.2, 9, 1.6); h.spot('row_desk', 'Sit at the desk', 20.2, 6.8, 1.5); h.spot('row_vent', 'Talk to Mr Lamb', 16.2, 4.6, 1.5); h.spot('black_eat', 'The tray in the slot', 18.3, 4.4, 1.2);
  return h.done(id, 'prison', name, [-5.5, 7], [-5.5, 7], 1.05, null);
}

export const BELOW = { W: 64, D: 46 };
/** Where each way out leaves the Undercroft, relative to the middle. */
export const GATES: Record<string, [number, number]> = { steel: [0, -21.6], cellar: [-30.6, -10], metro: [30.6, -10], port: [30.6, 12], grate: [-30.6, 12] };

/** The Undercroft: a drowned metro hall with ninety years of people in it. */
export function buildUndercroft(id: string, name: string, o: THREE.Vector3, mk: Mk): InteriorDef {
  const { W, D } = BELOW, H = 8.6, h = new Hall(o, W, D, H, mk), BRICK = '#8a5d4c', STONE = '#7a7168', WOOD = '#6d4a30', RED = '#ff3048';
  h.shell('#6e655c', '#85594a', '#4a3d37');
  h.skin('brick', '#9a6450', '#8a7f72');
  // Vaults: two rows of brick pillars and ribs across the roof
  for (const x of [-22, -11, 11, 22]) for (const z of [-13, -2, 9]) {
    h.box(1.5, H, 1.5, x, H / 2, z, BRICK, true); h.box(1.9, 0.5, 1.9, x, 0.25, z, STONE); h.box(2.1, 0.4, 2.1, x, 5.6, z, STONE);
  }
  for (const z of [-13, -2, 9]) for (let i = 0; i < 12; i++) { const a = (i / 11) * Math.PI, r = 4.96; for (const cx of [-16.5, 16.5]) h.k.box(1.5, 0.5, 1.3, cx + Math.cos(a) * r, 5.7 + Math.sin(a) * 2.5, z, '#7a5548', { rz: a + Math.PI / 2, air: true }); }
  for (const z of [-13, -2, 9]) for (let i = 0; i < 16; i++) { const a = (i / 15) * Math.PI; h.k.box(2, 0.55, 1.4, Math.cos(a) * 10.4, 5.7 + Math.sin(a) * 2.6, z, '#7a5548', { rz: a + Math.PI / 2, air: true }); }
  // The old line through the middle: rails, sleepers, and the flagstones people laid over them
  for (let i = 0; i < 26; i++) h.box(3, 0.03, 0.4, 0, 0.02, -21 + i * 1.7, '#3a2f28');
  for (const x of [-0.75, 0.75]) h.box(0.09, 0.07, D - 1, x, 0.05, 0, '#82858a');
  // --- The kitchen: a pot the size of a car, never cold
  h.k.cyl(2, 1.6, 1.9, 0, 1.25, 1.6, '#2b2a2c', { seg: 28 }); h.k.ring(2, 0.09, 0, 2.2, 1.6, '#55524f', Math.PI / 2); h.k.cyl(1.9, 1.9, 0.04, 0, 2.08, 1.6, '#b5722c', { seg: 28 });
  for (let i = 0; i < 9; i++) h.k.box(0.34, 0.26, 0.34, Math.cos(i * 0.7) * 2.1, 0.14, 1.6 + Math.sin(i * 0.7) * 2.1, STONE, { ry: i }); h.k.cyl(1.4, 1.5, 0.2, 0, 0.14, 1.6, '#ff8a2c', { part: 'lamp', seg: 20 });
  h.solid(4.4, 4.4, 0, 1.6, 2.2); h.light(0, 3.4, 1.6, '#ffa450', 26, 16); h.light(0, 1, -1.6, '#ff7a2a', 8, 7);
  h.k.rod([2.2, 0.2, 3.2], [1, 3.1, 2.2], 0.05, WOOD); h.k.ball(0.18, 1, 3.1, 2.2, '#8a8d92');
  h.box(5, 0.12, 1.1, 0, 0.98, 5.6, WOOD, true); for (const x of [-2.2, 2.2]) h.box(0.14, 0.95, 0.9, x, 0.47, 5.6, '#4a3120'); for (let i = 0; i < 12; i++) h.k.cyl(0.17, 0.1, 0.13, -2 + (i % 6) * 0.78, 1.11, 5.4 + Math.floor(i / 6) * 0.4, ['#d9d0bd', '#8fa5b0', '#b56a4a'][i % 3], { seg: 12 });
  // --- The Long Table, on the platform at the far end
  h.box(26, 0.3, 7.4, 0, 0.15, 18.8, STONE, true); for (const s of [0.1, 0.2]) h.box(26, s, 0.4, 0, s / 2, 14.1 + s * 4, '#6b645d');
  h.box(15, 0.16, 1.9, 0, 1.22, 18.6, '#503220', true); for (const x of [-6.6, -2.2, 2.2, 6.6]) h.box(0.3, 0.9, 1.4, x, 0.75, 18.6, '#3a2416');
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { const x = -6.8 + i * 1.7, z = 18.6 + s * 1.5; h.box(0.56, 0.08, 0.52, x, 0.8, z, '#5b3a25'); h.box(0.56, 0.9, 0.07, x, 1.2, z + s * 0.26, i === 4 && s > 0 ? '#8a2433' : '#5b3a25'); for (const q of [-0.22, 0.22]) h.box(0.06, 0.5, 0.4, x + q, 0.55, z, '#3a2416'); }
  for (let i = 0; i < 5; i++) { const x = -6 + i * 3; h.k.cyl(0.04, 0.05, 0.26, x, 1.43, 18.6, '#e9e0c8'); h.k.ball(0.05, x, 1.62, 18.6, '#ffc25a', 'lamp', 1.7); }
  h.box(11.2, 2.2, 0.2, 0, 5.2, 22.9, '#2a1a16'); h.text(['WE DO NOT FORGET', 'WHO SHUT THE DOOR'], 11, 2, 0, 5.2, 22.79, Math.PI, '#e8cfa0', '#3b2622', 84);
  h.light(-4.4, 4, 17.6, '#ffcf8a', 15, 11); h.light(4.4, 4, 17.6, '#ffcf8a', 15, 11);
  // --- The wall of names
  h.box(0.5, 4.6, 12, -31.725, 2.7, 1, '#2d2a2b');
  {
    const c = document.createElement('canvas'); c.width = 2048; c.height = 760; const g = c.getContext('2d')!; g.fillStyle = '#262325'; g.fillRect(0, 0, 2048, 760); g.fillStyle = '#cbbfa4'; g.font = '19px Georgia, serif';
    const A = ['Ada', 'Bram', 'Cora', 'Dov', 'Edie', 'Femke', 'Gil', 'Hana', 'Isak', 'June', 'Karim', 'Lotte', 'Moss', 'Nell', 'Omar', 'Pia', 'Rafe', 'Sana', 'Tove', 'Uri', 'Vera', 'Wim', 'Yara', 'Zeb'], B = ['Marsh', 'Okoro', 'Lind', 'Pell', 'Quay', 'Sato', 'Finch', 'Duarte', 'Holm', 'Nair', 'Byrne', 'Kovac', 'Reyes', 'Tull', 'Amsel', 'Croft', 'Weir'];
    for (let i = 0; i < 480; i++) g.fillText(`${A[(i * 7) % 24]} ${B[(i * 5 + Math.floor(i / 24)) % 17]}`, 14 + Math.floor(i / 34) * 145, 30 + (i % 34) * 21.6);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 4.3), new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 })); m.position.set(-31.45, 2.7, 1); m.rotation.y = Math.PI / 2; h.group.add(m);
  }
  for (let i = 0; i < 14; i++) { const z = -4.4 + i * 0.83; h.k.cyl(0.04, 0.05, 0.12 + (i % 4) * 0.05, -30.9, 0.06 + (i % 4) * 0.025, z, '#e9e0c8'); h.k.ball(0.035, -30.9, 0.17 + (i % 4) * 0.05, z, '#ffc25a', 'lamp', 1.7); }
  h.light(-29, 2.6, 1, '#ffb868', 14, 10);
  // --- Market: stalls along the left, front
  const stall = (x: number, z: number, hex: string, goods: string[]): void => {
    h.box(4.6, 0.95, 1.2, x, 0.48, z, WOOD, true); for (const s of [-2.2, 2.2]) { h.box(0.12, 2.8, 0.12, x + s, 1.4, z + 0.5, '#4a3120'); h.box(0.12, 2.8, 0.12, x + s, 1.4, z - 0.6, '#4a3120'); }
    for (let i = 0; i < 8; i++) h.k.box(0.6, 0.05, 1.8, x - 2.1 + i * 0.6, 2.86, z, i % 2 ? hex : '#d9ccb0', { rx: 0.18, air: true });
    goods.forEach((g, i) => { h.k.box(0.4, 0.2 + (i % 3) * 0.08, 0.34, x - 1.9 + i * 0.55, 1.08, z - 0.15 + (i % 2) * 0.3, g, { ry: i * 0.7, air: true }); });
    h.k.rod([x, 2.86, z], [x, 2.46, z], 0.012, '#1b1c20'); h.k.ball(0.1, x, 2.4, z, '#ffcf8a', 'lamp');
  };
  stall(-17, -18.6, '#8a2f3a', ['#3b4048', '#20242b', '#565b63', '#2b2e35', '#3b4048', '#8d8f94', '#20242b']);
  stall(-24.5, -18.6, '#2f5a6a', ['#c9a227', '#d8dde3', '#8a5a2a', '#e9e4cf', '#c9a227', '#6a7a3a', '#b5722c']);
  stall(17, -18.6, '#3a6a4a', ['#b5402c', '#d98a2c', '#6a9a3a', '#e0c23a', '#b5402c', '#7a4a8a', '#d98a2c']);
  stall(24.5, -18.6, '#6a5a2a', ['#6a3a2a', '#2f4a6a', '#7a6a4a', '#8a2f3a', '#4a5a3a', '#6a3a2a', '#cbbf9d']);
  h.light(-20.5, 3.2, -16.4, '#ffbf78', 17, 12); h.light(20.5, 3.2, -16.4, '#ffbf78', 17, 12);
  // --- Fight pit: a sunken-looking ring of benches and rope
  h.k.cyl(4.6, 4.6, 0.06, 20.5, 0.04, 2.6, '#8f7a58', { seg: 40 });
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, x = 20.5 + Math.cos(a) * 4.7, z = 2.6 + Math.sin(a) * 4.7; if (i === 6) continue; h.k.cyl(0.08, 0.1, 1.2, x, 0.6, z, WOOD); const b = ((i + 1) / 12) * Math.PI * 2; if (i !== 5) for (const y of [0.6, 1.05]) h.k.rod([x, y, z], [20.5 + Math.cos(b) * 4.7, y, 2.6 + Math.sin(b) * 4.7], 0.03, '#c9b48a'); }
  for (let i = 0; i < 8; i++) { const a = -1.9 + i * 0.54; h.k.box(2.2, 0.4, 0.5, 20.5 + Math.cos(a) * 6.1, 0.2, 2.6 + Math.sin(a) * 6.1, '#5b3a25', { ry: -a + Math.PI / 2 }); }
  h.solid(0.4, 8, 26.8, 2.6, 0.6); h.lamp(20.5, 2.6, '#fff0cf', 26, 12, 4.6);
  h.box(0.18, 1.15, 3.75, 31.91, 4.6, 2.6, '#1c0c0f'); h.text(['THE PIT'], 3.6, 1, 31.81, 4.6, 2.6, -Math.PI / 2, '#ffd27a', '#3a1418', 260);
  // --- Infirmary, right at the back
  for (const z of [13, 16.4, 19.8]) { h.box(2.1, 0.5, 0.95, 29.8, 0.35, z, '#cfd6d8', true); for (const q of [-0.92, 0.92]) h.box(0.07, 0.12, 0.8, 29.8 + q, 0.06, z, '#7d8a86'); h.box(2, 0.14, 0.9, 29.8, 0.66, z, '#eef0ea'); h.box(0.5, 0.14, 0.7, 30.6, 0.78, z, '#ffffff'); h.k.rod([28.5, 0, z + 0.8], [28.5, 2.4, z + 0.8], 0.02, '#9aa0a5'); }
  h.k.box(0.03, 2.2, 7.6, 27.6, 1.5, 16.6, '#dfe6e2', { air: true }); h.k.rod([27.6, 2.6, 12.7], [27.6, 2.6, 20.5], 0.025, '#9aa0a5'); for (const z of [12.7, 20.5]) h.k.rod([27.6, 0, z], [27.6, 2.6, z], 0.025, '#9aa0a5'); h.box(2.6, 2.2, 0.5, 23.6, 1.1, 22.4, '#7d8a86', true); for (let i = 0; i < 14; i++) h.k.cyl(0.07, 0.07, 0.24, 22.6 + (i % 7) * 0.32, 1.1 + Math.floor(i / 7) * 0.62, 22.08, ['#4a8a6a', '#8a6a2f', '#dfe6e2'][i % 3]);
  h.light(26, 3.4, 17.4, '#dff2ea', 16, 11);
  // --- Quill's desk and the ledgers
  h.box(6, 3.6, 0.5, -24, 1.8, 22.4, '#3a2416', true); for (let r = 0; r < 5; r++) for (let i = 0; i < 22; i++) h.k.box(0.2, 0.42 + ((i * 7 + r) % 4) * 0.04, 0.3, -26.8 + i * 0.265, 0.5 + r * 0.66, 22.1, ['#5a2430', '#2a3f4a', '#6a5a2a', '#2f4a33', '#4a3a5a'][(i * 3 + r) % 5], { air: true });
  h.box(3, 0.1, 1.3, -24, 0.95, 18.6, '#503220', true); for (const x of [-25.3, -22.7]) h.box(0.1, 0.9, 1.1, x, 0.45, 18.6, '#3a2416'); h.box(0.7, 0.06, 0.5, -24, 1.03, 18.6, '#e9e0c8'); h.k.cyl(0.03, 0.09, 0.26, -22.9, 1.13, 18.6, '#8a6a2f', { seg: 10 }); h.k.ball(0.12, -22.9, 1.35, 18.6, '#ffd48a', 'lamp');
  h.light(-24, 3, 18.4, '#ffd08a', 14, 10);
  // --- Homes: hammocks, washing lines, a door that is only a curtain
  for (let i = 0; i < 5; i++) { const x = -27 + i * 2.6; h.k.box(2, 0.06, 0.8, x, 1.1, -7.4, ['#7a4a3a', '#4a6a7a', '#7a6a3a', '#5a4a6a', '#3a6a55'][i], { air: true }); h.k.rod([x - 1, 1.1, -7.4], [x - 1.3, 2.4, -7.4], 0.015, '#c9b48a'); h.k.rod([x + 1, 1.1, -7.4], [x + 1.3, 2.4, -7.4], 0.015, '#c9b48a'); }
  for (const x of [-28.3, -25.7, -23.1, -20.5, -17.9, -15.3]) h.k.cyl(0.05, 0.07, 2.5, x, 1.25, -7.4, '#4a3120', { seg: 8 });
  h.k.rod([-22, 4.96, -13], [-11, 4.96, -13], 0.012, '#c9b48a'); for (let i = 0; i < 9; i++) h.k.box(0.7, 0.9, 0.02, -21 + i * 1.15, 4.5, -13, ['#c9c3b2', '#8a3a3a', '#4a6a8a', '#d9b45a'][i % 4], { air: true });
  // Strings of lamps from pillar to pillar
  for (const z of [-13, -2, 9]) for (const [a, b] of [[-22, -11], [-11, 11], [11, 22]] as const) for (let i = 0; i < 10; i++) {
    const at = (n: number): [number, number, number] => [a + ((b - a) * n) / 10, 5.05 - Math.sin((n / 10) * Math.PI) * 0.8, z];
    h.k.rod(at(i), at(i + 1), 0.012, '#1b1c20', undefined, 4);
    if (i) { const [x, y] = at(i); h.k.ball(0.055, x, y - 0.05, z, i % 3 ? '#ffcf7a' : '#ff8a5a', 'lamp'); }
  }
  for (const [x, z] of [[-5, -14], [5, -14], [-16.5, -8], [16.5, -8], [-16.5, 5], [-16, 14], [16, 14], [-6, -5.5], [6, -5.5], [9, 8], [-9, 8]] as const) h.light(x, 4.6, z, '#ffc98c', 13, 13);
  // --- The ways out, each with its lamp
  const NAME: Record<string, string> = { steel: 'HARBOUR SIDE', cellar: 'THE LION', metro: 'PLATFORM NOUGHT', port: 'PUMP HOUSE', grate: 'ROPEWALK' };
  for (const [k, [x, z]] of Object.entries(GATES)) {
    const side = Math.abs(x) > 20, s = side ? Math.sign(x) : Math.sign(z), ex = side ? x + s * 1.3 : x, ez = side ? z : z + s * 1.3;
    if (side) { h.box(0.24, 2.9, 2.4, ex - s * 0.08, 1.45, ez, '#23252b'); h.shine(0.1, 0.24, 0.24, ex - s * 0.24, 3.3, ez, RED); } else { h.box(2.4, 2.9, 0.24, ex, 1.45, ez - s * 0.08, '#23252b'); h.shine(0.24, 0.24, 0.1, ex, 3.3, ez - s * 0.24, RED); }
    if (side) { h.box(0.42, 0.56, 2.66, ex - s * 0.08, 3.85, ez, '#1c1412'); h.box(0.3, 0.08, 0.08, ex - s * 0.05, 3.3, ez, '#1c1412'); } else { h.box(2.66, 0.56, 0.42, ex, 3.85, ez - s * 0.08, '#1c1412'); h.box(0.08, 0.08, 0.3, ex, 3.3, ez - s * 0.05, '#1c1412'); }
    h.text([NAME[k]], 2.6, 0.5, side ? ex - s * 0.3 : ex, 3.85, side ? ez : ez - s * 0.3, side ? -s * Math.PI / 2 : 0, '#f0d9b0', '#241a18', 110);
    h.light(side ? ex - s * 1.4 : ex, 3, side ? ez : ez - s * 1.4, RED, 2.6, 5);
    h.spot(`gate_${k}`, k === 'steel' ? 'Leave by the steel door' : `The way to ${NAME[k].toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())}`, x, z, 2.2);
  }

  // --- The long stair, down to the rest of it
  h.box(3.3, 3.5, 0.3, 17, 1.75, 22.78, '#0d0b0b'); for (const s of [-1, 1]) h.box(0.5, 3.9, 0.7, 17 + s * 1.9, 1.95, 22.6, STONE, true); h.box(4.3, 0.5, 0.74, 17, 4.15, 22.6, STONE);
  for (let i = 0; i < 4; i++) h.box(3.3, 0.05, 0.3, 17, 0.045 + i * 0.05, 21.35 + i * 0.33, i % 2 ? '#5f574f' : '#6b625a');
  h.box(3.4, 0.62, 0.16, 17, 4.78, 22.88, '#241a18'); h.text(['THE LONG STAIR'], 3.2, 0.5, 17, 4.78, 22.78, Math.PI, '#ffcf8a', '#241a18', 120); h.shine(0.24, 0.24, 0.1, 17, 3.62, 22.58, RED); h.light(17, 3, 20.8, '#ff9a5a', 9, 9);
  h.spot('ds_down', 'The long stair, down', 17, 20.6, 2.1);

  // --- People who live and work here
  h.person('silas', 'Silas', 'Arms', 'uw_arms', -17, -20.2, 0, 44, 'idle', ['Everything here works. I checked.', 'Armour first. Heroes run out of blood.']);
  h.person('marlow', 'Old Marlow', 'Fence', 'uw_fence', -24.5, -20.2, 0, 57, 'sway', ['Dirty in, clean out.', 'I do not ask, you do not tell.']);
  h.person('kane', 'Kane', 'Runs the crew', 'uw_crew', 14.6, 4.4, 1.2, 38, 'sway', ['My people are quiet. That costs extra.', 'Two rounds. No biting. We had to add that.']);
  h.person('vesper', 'Vesper', 'Finds doors', 'uw_vesper', 5.2, 16.2, Math.PI, 31, 'idle', ['You were never here, understood?', 'Umbrellas are by the door.', 'Sit. You make the room nervous.']);
  h.person('cook', 'The Cook', 'The pot', 'uw_cook', 0, 6.9, Math.PI, 59, 'sway', ['It needs salt. It always needs salt.', 'Eat. Then talk.', 'Somebody stir that.'], { jacket: '#7a6a55', pants: '#4a4038' });
  h.person('quill', 'Quill', 'Keeps the names', 'uw_quill', -24, 20, Math.PI, 47, 'idle', ['Nine thousand, one hundred and eleven.', 'Do not touch the wet ones.'], { jacket: '#3a4a4a', pants: '#2a2c2f' });
  h.person('sorrel', 'Dr. Sorrel', 'Infirmary', 'uw_doctor', 25.2, 15, -2.2, 41, 'idle', ['Next. No, you are bleeding. You are next.', 'I was struck off. It hurt less than it sounds.'], { jacket: '#dfe6e2', pants: '#3a4a4a' });
  h.person('barkeep2', 'Juno', 'Tea and worse', 'uw_bar', 17, -20.2, 0, 53, 'bartender', ['On the house tonight.', 'Detectives drink next door, funny enough.']);
  const crowd: [number, number, number, number, number][] = [[11, -3.2, -2.2, 0.6, 0], [18, 3.4, -1.8, -0.8, 0], [25, -5.4, 18.6 - 1.5, 0, 0.82], [32, -3.4, 18.6 + 1.5, Math.PI, 0.82], [4, 1.7, 18.6 + 1.5, Math.PI, 0.82], [39, 5.1, 18.6 - 1.5, 0, 0.82], [8, -13.8, -16.2, 2.6, 0], [21, -21, -15.8, 3.4, 0], [35, 21, -15.8, 3, 0], [42, 25.4, -16, 3.3, 0], [2, 14.6, -4, 0.6, 0], [13, -8, -6.6, 1.2, 0], [51, -15.4, 13.6, 2, 0], [26, 8.6, 11.4, -2.4, 0], [56, 22.6, -3.4, 0.1, 0.44], [17, 19, -3.4, 0.2, 0.44], [23, 7.4, -9, 0.4, 0]];
  for (const [i, x, z, ry, seat] of crowd) h.extra(i, x, z, ry, undefined, seat);
  // Two people in the pit, mid-argument
  const a = h.extra(20, 19.6, 2.6, Math.PI / 2), b = h.extra(34, 21.5, 2.6, -Math.PI / 2);
  for (const p of [a, b]) for (const m of [p.leftArm, p.rightArm]) { m.rotation.x = -1.2; const e = m.userData.lower as THREE.Object3D | undefined; if (e) e.rotation.x = -1.5; }

  h.spot('pit', 'Fight a round', 15, 2, 1.9);
  h.spot('pot', 'The pot', 0, -1.6, 2.1);
  h.spot('names', 'Read the wall', -29.8, 1, 2.6);
  h.spot('table', 'The Long Table', 0, 15.6, 2.4);
  h.spot('ward', 'Ask to be looked at', 27, 13, 1.8);
  return h.done(id, 'underworld', name, [0, -19.6], [0, -21.6], 1.15, 'calm');
}
