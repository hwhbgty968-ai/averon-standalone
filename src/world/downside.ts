import * as THREE from 'three';
import { Kit } from './boats';
import { Hall, type Mk } from './halls';
import type { InteriorDef, Person } from './interiors';
import type { Uniform } from './humans';

export const DOWN = { W: 150, D: 104, H: 17 };
/** Down the long stair from the Undercroft, and out again by the river. */
export const STAIR: [number, number] = [0, -48.6];

const BRICK = ['#7d5145', '#6f4a42', '#84604c', '#5f4b4a', '#76594a'], WOOD = '#6d4a30', DARK = '#3b2a20', STONE = '#6f675f', IRON = '#2a2c31', WARM = '#ffc57a';

/** A lamp on a post, with its own pool of light. */
function post(h: Hall, x: number, z: number, hex = WARM, power = 17, k: Kit = h.k, lit = true): void {
  k.cyl(0.16, 0.2, 0.3, x, 0.15, z, IRON, { seg: 10 }); k.cyl(0.055, 0.075, 3.7, x, 2.1, z, IRON, { seg: 8 });
  k.box(0.42, 0.06, 0.42, x, 3.97, z, IRON); k.box(0.46, 0.08, 0.46, x, 4.46, z, IRON); k.ball(0.17, x, 4.2, z, hex, 'lamp', 1.2);
  for (const [a, b] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) k.box(0.03, 0.46, 0.03, x + a, 4.22, z + b, IRON);
  h.solid(0.4, 0.4, x, z, 4);
  if (lit) { h.light(x, 4, z, hex, power, 15); h.pool(x, z, hex, 8.5); }
}
/** Somewhere people live: two floors, a door, windows with somebody in. `face` is which way the door looks along z. */
function house(h: Hall, x: number, z: number, w: number, d: number, tall: number, hex: string, face: 1 | -1, seed: number): void {
  const f = z + (face * d) / 2, lit = (i: number): boolean => (seed * 7 + i * 5) % 4 !== 0;
  h.box(w, tall, d, x, tall / 2, z, hex, true);
  h.box(w + 0.5, 0.24, d + 0.5, x, tall + 0.12, z, '#40332e');
  h.box(w + 0.02, 0.22, 0.14, x, tall * 0.52, f + face * 0.07, '#54433b');
  h.box(1.16, 2.26, 0.14, x - w * 0.24, 1.13, f + face * 0.07, '#3a2a22'); h.box(0.94, 2.06, 0.1, x - w * 0.24, 1.03, f + face * 0.18, ['#2f5a52', '#7a3a34', '#3a4a6a', '#6a5a2a', '#4a3a5a'][seed % 5]);
  h.box(1.5, 0.12, 0.6, x - w * 0.24, 0.06, f + face * 0.42, STONE); h.k.ball(0.045, x - w * 0.24 + 0.34, 1.02, f + face * 0.255, '#c9a24a');
  const win = (wx: number, y: number, i: number): void => { h.box(1.24, 1.16, 0.1, wx, y, f + face * 0.05, '#2c211c'); if (lit(i)) h.shine(1, 0.92, 0.06, wx, y, f + face * 0.12, ['#ffcf86', '#ffb866', '#ffe0a8'][i % 3]); else h.box(1, 0.92, 0.06, wx, y, f + face * 0.12, '#1c2028'); h.box(0.05, 0.92, 0.05, wx, y, f + face * 0.17, '#2c211c'); h.box(1.36, 0.08, 0.24, wx, y - 0.62, f + face * 0.12, '#54433b'); };
  win(x + w * 0.2, 1.55, 0); for (let i = 0; i < 2; i++) win(x + (i - 0.5) * w * 0.48, tall * 0.76, i + 1);
  h.k.cyl(0.22, 0.26, 1.1, x + w * 0.3, tall + 0.78, z, '#4a3a34', { seg: 8 });
}
function stall(h: Hall, x: number, z: number, hex: string, goods: string[], light = false): void {
  h.box(4.4, 0.95, 1.2, x, 0.475, z, WOOD, true);
  for (const s of [-2.06, 2.06]) for (const q of [-0.72, 0.72]) h.box(0.1, 2.9, 0.1, x + s, 1.45, z + q, DARK);
  for (let i = 0; i < 8; i++) h.k.box(0.56, 0.05, 2, x - 1.96 + i * 0.56, 2.93, z, i % 2 ? hex : '#d9ccb0', { rx: 0.16 });
  goods.forEach((g, i) => { const t = 0.2 + (i % 3) * 0.09; h.k.box(0.42, t, 0.36, x - 1.75 + i * 0.58, 0.95 + t / 2, z - 0.16 + (i % 2) * 0.32, g, { ry: i * 0.4 }); });
  h.k.rod([x, 2.92, z], [x, 2.5, z], 0.012, '#1b1c20'); h.k.ball(0.1, x, 2.42, z, WARM, 'lamp');
  if (light) h.light(x, 2.7, z + 1.4, '#ffbf78', 15, 13);
}
function crate(h: Hall, x: number, z: number, s: number, hex = '#7a5a3a', y = 0, ry = 0): void { h.k.box(s, s, s, x, y + s / 2, z, hex, { ry }); h.k.box(s + 0.03, 0.07, s + 0.03, x, y + s * 0.82, z, DARK, { ry }); if (!y) h.solid(s * 1.1, s * 1.1, x, z, s); }
const barrel = (h: Hall, x: number, z: number, hex = '#5a4030'): void => { h.k.cyl(0.36, 0.33, 0.95, x, 0.475, z, hex, { seg: 14 }); for (const y of [0.2, 0.74]) h.k.ring(0.365, 0.02, x, y, z, '#8a8d92', Math.PI / 2); h.solid(0.7, 0.7, x, z, 0.95); };

/** Downside. Forty streets, some say; you will only ever be shown these. */
export function buildDownside(id: string, name: string, o: THREE.Vector3, mk: Mk): InteriorDef {
  const { W, D, H } = DOWN, h = new Hall(o, W, D, H, mk);
  h.shell('#5e564f', '#5a443d', '#241f20');
  h.skin('brick', '#74574b', '#7d736a');
  // The roof: iron ribs, and the great brick piers that hold the harbour up
  for (const x of [-56, -28, 28, 56]) for (const z of [-46.5, 5.6]) { if (z > 0 && Math.abs(x) === 28) continue; h.box(2.4, H, 2.4, x, H / 2, z + (z > 0 ? -1.6 : 0), '#6a4a41', true); h.box(3, 0.7, 3, x, 0.35, z + (z > 0 ? -1.6 : 0), STONE); }
  for (let i = 0; i < 9; i++) { const z = -46.5 + i * 11.4; h.k.box(W - 1, 0.7, 0.5, 0, H - 0.36, z, '#33302f'); }
  // Streets: worn stone laid over the flags, with a kerb each side
  h.box(9, 0.05, 88, 0, 0.034, -7.4, '#867b70'); for (const s of [-1, 1]) for (const [a, b] of [[-51, -7], [7, 36.4]]) h.box(0.3, 0.14, b - a, s * 4.7, 0.07, (a + b) / 2, STONE);
  for (const s of [-1, 1]) h.box(69, 0.05, 9, s * 39.1, 0.034, 0, '#7f756b');
  h.k.cyl(11.5, 11.5, 0.05, 0, 0.085, 0, '#8c8176', { seg: 48 });
  for (const [x, z] of [[-6.4, -40], [6.4, -31], [-6.4, -21], [6.4, -12], [-22, -5.6], [-44, 5.7], [-66, -5.6], [22, 5.7], [46, -5.6], [66, 5.7], [-6.4, 12], [6.4, 22], [-6.4, 33]] as const) post(h, x, z);

  // --- The square: a station clock that stopped in the Flood
  h.k.cyl(2.6, 2.9, 0.5, 0, 0.36, 0, STONE, { seg: 24 }); h.k.cyl(0.75, 1.1, 5.2, 0, 3.2, 0, '#4b4a4c', { seg: 12 }); h.solid(4.6, 4.6, 0, 0, 6);
  h.box(2.7, 2.7, 1.5, 0, 7.1, 0, '#3f3d3f'); h.box(3.1, 0.3, 1.9, 0, 8.6, 0, IRON); h.k.cyl(0.02, 0.9, 1.3, 0, 9.4, 0, IRON, { seg: 4, ry: Math.PI / 4 });
  const extras: Record<string, THREE.Object3D[]> = {}, more = (key: string, make: (k: Kit) => void): Kit => { const k = new Kit(); k.finish = 'dull'; make(k); const g = k.build(false); g.visible = false; h.group.add(g); (extras[key] ??= []).push(g); return k; };
  const hands: THREE.Mesh[] = [];
  more('clock', (k) => { for (const x of [-1.42, 1.42]) for (const z of [-0.82, 0.82]) { k.box(0.1, 0.5, 0.1, x, 8.98, z, IRON); k.ball(0.17, x, 9.36, z, WARM, 'lamp'); } });
  for (const s of [-1, 1]) {
    const dial = new THREE.Mesh(new THREE.CircleGeometry(1.15, 40), new THREE.MeshStandardMaterial({ color: '#d9cfb8', emissive: '#3a3020', roughness: 0.6 }));
    dial.position.set(0, 7.1, s * 0.77); dial.rotation.y = s > 0 ? 0 : Math.PI; dial.name = 'dial'; h.group.add(dial);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; h.k.box(0.07, 0.22, 0.05, Math.sin(a) * 0.98, 7.1 + Math.cos(a) * 0.98, s * 0.79, '#2a2320', { rz: -a }); }
    for (const [len, wide] of [[0.62, 0.09], [0.92, 0.055]]) { const g = new THREE.BoxGeometry(wide, len, 0.03).translate(0, len / 2 - 0.08, 0), m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#1c1714' })); m.position.set(0, 7.1, s * (0.84 + wide * 0.2)); m.rotation.y = s > 0 ? 0 : Math.PI; m.rotation.z = len < 0.7 ? -2.1 : 1.32; h.group.add(m); hands.push(m); }
  }
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.52; h.k.box(2.2, 0.12, 0.6, Math.cos(a) * 5.6, 0.5, Math.sin(a) * 5.6, WOOD, { ry: -a + Math.PI / 2 }); for (const q of [-0.8, 0.8]) h.k.box(0.16, 0.36, 0.5, Math.cos(a) * 5.6 - Math.sin(a) * q, 0.28, Math.sin(a) * 5.6 + Math.cos(a) * q, IRON, { ry: -a + Math.PI / 2 }); h.solid(1.5, 1.5, Math.cos(a) * 5.6, Math.sin(a) * 5.6, 0.6); }
  h.light(0, 10.5, 4, '#ffd9a0', 30, 26);

  market(h); glasshouse(h); rows(h, more); velvet(h); ears(h); river(h, more);

  // --- The long stair, up to the Undercroft
  h.box(7, 4.6, 0.5, 0, 2.3, -51.6, '#2b2322'); h.shine(3, 0.12, 0.1, 0, 3.6, -51.28, WARM);
  for (let i = 0; i < 7; i++) h.box(4.4, 0.24 + i * 0.24, 0.3, 0, 0.12 + i * 0.12, -49.6 - i * 0.29, i % 2 ? '#6b625a' : '#756b62'); h.solid(4.6, 2, 0, -50.4, 3);
  h.box(7, 1.9, 0.24, 0, 5.62, -51.86, '#1f1614'); h.text(['DOWNSIDE', 'POPULATION: ENOUGH'], 6.4, 1.5, 0, 5.6, -51.72, 0, '#f0d9b0', '#2b1d1a', 150);
  h.light(0, 3.4, -47.6, '#ff9a5a', 14, 12);
  h.spot('ds_up', 'Back up the long stair', 0, STAIR[1] + 0.6, 2.4);

  people(h);
  const walkers = strollers(h);
  const def = h.done(id, 'downside', name, [0, -45.6], [0, -47.6], 1.5, 'calm');
  def.extras = extras;
  let water: THREE.Object3D | undefined; h.group.traverse((q) => { if (q.name === 'river') water = q; });
  def.tick = (dt, t, hour) => {
    walkers(dt);
    if (water) ((water as THREE.Mesh).material as THREE.MeshStandardMaterial).map!.offset.set(t * 0.012, Math.sin(t * 0.3) * 0.01);
    if (extras.clock?.[0].visible) { const hrs = hour % 12; hands.forEach((m, i) => { m.rotation.z = -(i % 2 ? (hrs % 1) * Math.PI * 2 : (hrs / 12) * Math.PI * 2); }); }
  };
  return def;
}

/** The Night Market: three rows of things that belong to somebody else. */
function market(h: Hall): void {
  const cloth = ['#8a2f3a', '#2f5a6a', '#3a6a4a', '#6a5a2a', '#5a3a6a', '#8a5a2a'], pile = ['#c9a227', '#d8dde3', '#8a5a2a', '#e9e4cf', '#6a7a3a', '#b5722c', '#3b4048', '#8a2f3a'];
  let n = 0;
  for (const z of [-41, -31, -21]) for (let i = 0; i < 7; i++) { const x = -68 + i * 8.4; if (z === -21 && i === 6) continue; stall(h, x, z, cloth[n % 6], Array.from({ length: 7 }, (_, q) => pile[(n * 3 + q) % 8]), n % 3 === 1); n++; }
  // Tully's: a tram, with the side cut out of it
  h.box(8.6, 0.5, 2.8, -16, 0.45, -19.4, IRON, true); h.box(8.6, 0.9, 0.16, -16, 1.15, -18.1, '#8a2f3a', true); h.box(8.6, 2.6, 0.16, -16, 2, -20.72, '#8a2f3a', true); for (const s of [-4.2, 4.2]) h.box(0.2, 2.6, 2.46, -16 + s, 2, -19.41, '#8a2f3a', true);
  h.box(9, 0.24, 3.1, -16, 3.42, -19.4, '#d9ccb0'); for (const x of [-19.6, -17.6, -14.4, -12.4]) h.box(0.12, 1.7, 0.12, x, 2.45, -18.1, '#d9ccb0');
  for (const x of [-18.8, -13.2]) for (const z of [-18.5, -20.3]) h.k.cyl(0.4, 0.4, 0.2, x, 0.4, z + (z > -19 ? 0.52 : -0.52), '#1b1c20', { rx: Math.PI / 2, seg: 18 });
  for (let i = 0; i < 12; i++) h.k.box(0.3, 0.34 + (i % 3) * 0.1, 0.26, -19.8 + i * 0.66, 0.87 + (i % 3) * 0.05, -20.4, pile[i % 8]);
  h.box(5.4, 0.8, 0.12, -16, 3.94, -18, '#2a1a16'); h.text(['TULLY BRASS: LOST AND FOUND'], 5.2, 0.62, -16, 3.94, -17.92, 0, '#ffd27a', '#3a1418', 92);
  h.light(-16, 2.8, -17, '#ffbf78', 18, 13);
  h.box(12, 1.5, 0.2, -40, 7.4, -46.6, '#2a1a16'); for (const x of [-45.4, -34.6]) h.box(0.2, 8.1, 0.2, x, 4.05, -46.8, IRON, true); h.text(['THE NIGHT MARKET'], 11.6, 1.2, -40, 7.4, -46.48, 0, '#ffb347', '#3a1418', 130);
  for (const [x, z] of [[-60, -26], [-44, -36], [-28, -26], [-50, -14], [-34, -15]] as const) { h.light(x, 5, z, '#ffb56a', 15, 16); h.pool(x, z, '#ffb56a', 9); }
  for (let r = 0; r < 2; r++) for (let i = 0; i < 24; i++) { const x = -66 + i * 2.3, z = -36 + r * 10, y = 4.6 - Math.abs(Math.sin(i * 0.45)) * 0.5, y2 = 4.6 - Math.abs(Math.sin((i + 1) * 0.45)) * 0.5; h.k.rod([x, y, z], [x + 2.3, y2, z], 0.014, '#1b1c20', undefined, 4); h.k.ball(0.07, x, y - 0.06, z, i % 3 ? '#ffcf7a' : '#ff8a5a', 'lamp'); if (i % 6 === 0) h.k.cyl(0.05, 0.07, y, x, y / 2, z, DARK, { seg: 6 }); }
  h.k.cyl(0.05, 0.07, 4.4, -66 + 24 * 2.3, 2.2, -36, DARK, { seg: 6 }); h.k.cyl(0.05, 0.07, 4.4, -66 + 24 * 2.3, 2.2, -26, DARK, { seg: 6 });
  for (const [x, z] of [[-71, -47], [-69.6, -47.2], [-72, -13], [-9, -46], [-10.2, -46.6]] as const) crate(h, x, z, 1.05); for (const [x, z] of [[-70.6, -45.6], [-9.4, -44.4], [-24, -47.6], [-25, -47.4]] as const) barrel(h, x, z);
}

/** The Glasshouse: made-up flowers under violet light. */
function glasshouse(h: Hall): void {
  const F = '#3b4a44', V = '#a35cff';
  // A frame of iron and glass, open to the street
  for (const x of [24, 36, 48, 60, 72.6]) { for (const z of [-47.6, -12.4]) h.box(0.24, 6.4, 0.24, x, 3.2, z, F, true); h.box(0.2, 0.24, 35.4, x, 6.52, -30, F); }
  for (const z of [-47.52, -36, -24, -12.4]) h.box(48.8, 0.2, 0.2, 48.3, 6.74, z, F);
  h.k.box(48.4, 0.03, 35, 48.3, 6.9, -30, '#9fd6c4', { part: 'glass' });
  h.box(48.6, 1, 0.24, 48.3, 0.5, -48.2, '#51453e', true); h.box(0.24, 1, 35, 73.4, 0.5, -30, '#51453e', true); h.box(40, 1, 0.24, 52.6, 0.5, -11.8, '#51453e', true);
  // Beds. Orange, blue, and one row of white that nobody stands near for long
  const KIND: [string, string][] = [['#ff8a3c', '#ff9d4a'], ['#5aa8ff', '#78bcff'], ['#ff8a3c', '#ff9d4a'], ['#5aa8ff', '#78bcff'], ['#f2f0ff', '#e6e0ff']];
  KIND.forEach(([hex, glow], r) => {
    const z = -43.4 + r * 6.6;
    for (const x of [35, 57]) {
      h.box(18, 0.7, 1.9, x, 0.35, z, '#4a3626', true); h.box(17.7, 0.06, 1.6, x, 0.73, z, '#241a14');
      for (let i = 0; i < 24; i++) { const px = x - 8.5 + i * 0.74, t = 0.5 + ((i * 7 + r * 3) % 5) * 0.09, pz = z + ((i % 3) - 1) * 0.44; h.k.cyl(0.02, 0.03, t, px, 0.76 + t / 2, pz, '#3f6a4a', { seg: 5 }); h.k.ball(0.13, px, 0.8 + t, pz, i % 4 ? hex : glow, i % 4 ? undefined : 'lamp', 1.25); if (i % 2) h.k.box(0.34, 0.02, 0.12, px + 0.08, 0.76 + t * 0.55, pz, '#4f8a5a', { ry: i, rz: 0.4 }); }
      for (const q of [-6, 0, 6]) { h.k.rod([x + q, 6.89, z], [x + q, 3.34, z], 0.012, '#1b1c20'); h.k.box(3.4, 0.1, 0.34, x + q, 3.3, z, IRON); h.k.box(3.2, 0.05, 0.24, x + q, 3.23, z, V, { part: 'lamp' }); }
      if (r % 2 === 0) { h.light(x, 3, z, V, 22, 15); h.pool(x, z, V, 7); }
    }
  });
  // The still, and the table where it all becomes a case
  for (let i = 0; i < 3; i++) { const z = -43 + i * 5.2; h.k.cyl(1.15, 1.25, 2.4, 16, 1.5, z, '#b5722c', { seg: 22 }); h.k.cyl(0.3, 1.15, 0.8, 16, 3.1, z, '#c4803a', { seg: 22 }); h.k.cyl(1.35, 1.4, 0.3, 16, 0.15, z, IRON, { seg: 22 }); h.k.rod([16, 3.4, z], [16, 4.3, z], 0.09, '#c4803a'); h.k.rod([16, 4.26, z], [19.4, 3.2, z], 0.07, '#c4803a'); h.k.cyl(0.42, 0.42, 3.2, 19.4, 1.6, z, '#8a6a4a', { seg: 14 }); h.solid(2.7, 2.7, 16, z, 3); h.solid(0.9, 0.9, 19.4, z, 3); }
  h.box(7.4, 0.12, 1.7, 15.6, 0.98, -25.4, WOOD, true); for (const x of [12.4, 18.8]) h.box(0.16, 0.92, 1.4, x, 0.46, -25.4, DARK);
  for (let i = 0; i < 9; i++) h.k.box(0.52, 0.26, 0.4, 12.6 + (i % 5) * 1.3, 1.17 + (i > 4 ? 0.26 : 0), -25.6 + (i > 4 ? 0 : (i % 2) * 0.1), ['#ff9d4a', '#5aa8ff', '#e6e0ff'][i % 3]);
  h.light(16, 4.6, -36, '#ffb27a', 16, 15); h.light(15, 3.2, -22.6, '#e6b0ff', 15, 11);
  h.box(9, 1.2, 0.2, 14.2, 5.5, -11.3, '#231a2c'); for (const x of [10.4, 18]) h.box(0.2, 5.1, 0.2, x, 2.55, -11.34, IRON, true); h.text(['THE GLASSHOUSE'], 8.7, 1, 14.2, 5.5, -11.18, 0, '#d9a8ff', '#2c1a3a', 150);
  crate(h, 10.6, -46.6, 1.1); crate(h, 11.9, -46.8, 1.1); crate(h, 11.2, -46.7, 0.9, '#8a6a4a', 1.1, 0.3); barrel(h, 21.6, -46.8); barrel(h, 22.5, -46.2);
}

/** Where people live: doors, washing, a school. */
function rows(h: Hall, more: (key: string, make: (k: Kit) => void) => Kit): void {
  let n = 0;
  for (const [z, face] of [[13.4, -1], [23, 1], [33.6, -1]] as const) for (let i = 0; i < 6; i++) { const x = -69 + i * 8.6; if (z === 13.4 && i > 4) continue; house(h, x, z, 7.2, 5.6, 5.2 + ((n * 3) % 4) * 0.55, BRICK[n % 5], face, n); n++; }
  // Washing across the lane, tied to the houses on both sides
  for (let i = 0; i < 4; i++) { const x = [-67.5, -52, -43, -35][i]; h.k.rod([x, 4.4, 25.82], [x, 4.4, 30.78], 0.014, '#c9b48a'); for (let q = 0; q < 4; q++) h.k.box(0.03, 0.8, 0.72, x, 3.99, 26.6 + q * 1.08, ['#c9c3b2', '#8a3a3a', '#4a6a8a', '#d9b45a', '#6a8a5a'][(i + q) % 5]); }
  // The school: a floor, three walls, a blackboard, and for the moment no roof
  h.box(13, 0.12, 9.4, -17, 0.075, 13, '#7a6248'); h.box(13, 3.2, 0.24, -17, 1.6, 17.6, '#8a7a5a', true); for (const s of [-1, 1]) h.box(0.24, 3.2, 9.2, -17 + s * 6.4, 1.6, 12.88, '#8a7a5a', true);
  h.box(6, 1.9, 0.1, -17, 1.75, 17.42, '#54381f'); h.text(['TODAY: RAIN', 'WHERE IT COMES FROM', 'WHERE IT GOES'], 5.7, 1.6, -17, 1.75, 17.35, Math.PI, '#e9f0e2', '#1f3a30', 96, false);
  for (let r = 0; r < 2; r++) for (let i = 0; i < 3; i++) { const x = -20.4 + i * 3.4, z = 11 + r * 2.7; h.box(1.7, 0.08, 0.7, x, 0.74, z, '#8a6a44'); for (const q of [-0.7, 0.7]) h.box(0.08, 0.57, 0.5, x + q, 0.42, z, DARK); h.solid(1.7, 0.7, x, z, 0.8); }
  h.light(-17, 3, 13, '#ffe0a8', 13, 12);
  more('school', (k) => { k.finish = 'dull'; k.box(13.6, 0.18, 5.4, -17, 4.15, 10.6, '#7a3a34', { rx: -0.32 }); k.box(13.6, 0.18, 5.4, -17, 4.15, 15.5, '#8a4238', { rx: 0.32 }); for (const s of [-1, 1]) k.box(0.2, 1.75, 0.2, -17 + s * 6.4, 4.06, 13.04, WOOD); k.cyl(0.24, 0.32, 0.42, -17, 5.26, 13.04, '#c9a24a', { seg: 12 }); });
  more('lamps', (k) => { for (const [x, z] of [[-70, 28.4], [-52.8, 28.4], [-35.6, 28.4], [-27, 28.4]]) { k.cyl(0.055, 0.075, 3.7, x, 1.86, z, IRON, { seg: 8 }); k.box(0.46, 0.08, 0.46, x, 4.12, z, IRON); k.ball(0.2, x, 3.86, z, '#ffe2a0', 'lamp', 1.2); } });
  for (const x of [-61, -36]) { h.light(x, 4.4, 28.4, '#c98a5a', 9, 14); h.pool(x, 28.4, '#a86a3a', 8); }
  for (const x of [-66, -44, -30]) { h.light(x, 4.2, 8.4, '#ffb87a', 11, 14); h.pool(x, 8.4, '#ffb87a', 8); }
  h.k.ring(0.5, 0.05, -31, 0.52, 28.3, '#8a3a3a'); h.k.box(0.9, 0.3, 0.5, -24.4, 0.16, 20.2, '#4a6a8a'); h.k.cyl(0.5, 0.42, 0.6, -57.5, 0.3, 18.6, '#8a8d92', { seg: 14 }); h.solid(1, 1, -57.5, 18.6, 0.6);
}

/** The Velvet: red carpet, green tables, and a very polite doorman. */
function velvet(h: Hall): void {
  const R = '#5a1626', G = '#c9a24a', X = 45, Z = 21.6;
  h.box(36, 0.12, 25, X, 0.075, Z, R); h.wall('x', Z - 12.4, X - 18, X + 18, '#4a1a24', [[X, 6]], 6.4); h.wall('x', Z + 12.4, X - 18, X + 18, '#4a1a24', [], 6.4); h.wall('z', X - 18, Z - 12.25, Z + 12.25, '#4a1a24', [], 6.4); h.wall('z', X + 18, Z - 12.25, Z + 12.25, '#4a1a24', [], 6.4);
  h.box(36.9, 0.3, 0.5, X, 6.55, Z - 12.4, G); h.box(36.9, 0.3, 0.5, X, 6.55, Z + 12.4, G);
  for (const s of [-1, 1]) { h.k.cyl(0.42, 0.5, 5.6, X + s * 3.9, 2.8, Z - 13.1, '#e6dcc6', { seg: 18 }); h.box(1.3, 0.36, 1.1, X + s * 3.9, 5.78, Z - 13.1, G); h.solid(1, 1, X + s * 3.9, Z - 13.1, 5); }
  h.box(9.6, 1.5, 0.3, X, 7.4, Z - 12.9, '#1c0a10'); for (const s of [-1, 1]) h.box(0.2, 0.8, 0.2, X + s * 4, 6.34, Z - 12.9, G); h.text(['THE VELVET'], 9.2, 1.25, X, 7.4, Z - 13.07, Math.PI, '#ff7a92', '#2c0a14', 190);
  // Tables
  for (const [x, z] of [[36, 18], [36, 26], [54, 18], [54, 26]] as const) {
    h.k.cyl(1.75, 1.75, 0.1, x, 0.93, z, '#1f6a4a', { seg: 32 }); h.k.ring(1.75, 0.08, x, 0.95, z, '#4a2616', Math.PI / 2); h.k.cyl(0.26, 0.6, 0.76, x, 0.51, z, '#4a2616', { seg: 14 }); h.solid(3, 3, x, z, 1);
    for (let i = 0; i < 6; i++) { const a = i * 1.04; h.k.box(0.16, 0.012, 0.24, x + Math.cos(a) * 0.95, 0.987, z + Math.sin(a) * 0.95, '#f2efe6', { ry: a }); if (i % 2) h.k.cyl(0.07, 0.07, 0.1, x + Math.cos(a + 0.4) * 1.2, 1.03, z + Math.sin(a + 0.4) * 1.2, ['#c22a3a', '#2a4ac2', '#c9a24a'][i % 3], { seg: 12 }); }
    h.k.rod([x, 17, z], [x, 3.8, z], 0.016, '#1b1c20'); h.k.cyl(0.14, 0.62, 0.36, x, 3.7, z, G, { seg: 18 }); h.k.ball(0.14, x, 3.56, z, '#ffe0a8', 'lamp'); h.light(x, 3.2, z, '#ffd9a0', 17, 10);
  }
  // The high table, on a step, and a stage with nobody on it until nine
  h.box(9, 0.24, 6, X, 0.25, Z + 8.6, '#3a0f1a', true); h.k.cyl(2.2, 2.2, 0.12, X, 1.3, Z + 8.6, '#1a4a5a', { seg: 36 }); h.k.ring(2.2, 0.1, X, 1.32, Z + 8.6, G, Math.PI / 2); h.k.cyl(0.4, 0.8, 0.88, X, 0.81, Z + 8.6, '#2a1016', { seg: 16 }); h.light(X, 4, Z + 7.6, '#ff9aa8', 17, 12);
  // The bar
  h.box(1.1, 1.1, 10, X + 15, 0.685, Z, '#3a1a12', true); h.box(1.4, 0.08, 10.4, X + 15, 1.275, Z, G); h.box(0.4, 3.4, 10, X + 17.6, 1.835, Z, '#2a120e'); for (let r = 0; r < 3; r++) { h.box(0.5, 0.05, 9.6, X + 17.2, 1.2 + r * 0.8, Z, '#5a3a26'); for (let i = 0; i < 16; i++) h.k.cyl(0.05, 0.075, 0.36, X + 17.2, 1.405 + r * 0.8, Z - 4.5 + i * 0.6, ['#3a7a4a', '#a35a2a', '#c9b45a', '#6a2a3a'][(i + r) % 4], { seg: 8 }); }
  h.light(X + 13, 3.4, Z, '#ffb27a', 14, 11);
  h.box(3.4, 1.3, 1.4, X - 15.8, 0.785, Z + 5, '#3a1a12', true); h.bars('z', X - 14.02, Z + 4.3, Z + 5.7, 2.5, false, 0.2); h.box(0.9, 0.8, 0.5, X - 16.6, 1.835, Z + 5, '#5a5d64'); h.light(X - 13, 3, Z + 5, '#ffd27a', 11, 9);
}

/** The Whisperers: a wall with the whole city on it, and thread. */
function ears(h: Hall): void {
  const X = 15.4, Z = 18.8;
  h.box(13, 0.12, 16, X, 0.075, Z, '#3f3a2f'); h.wall('x', Z - 7.9, X - 6.4, X + 6.4, '#4a4436', [[X - 1, 2.6]], 5); h.wall('x', Z + 7.9, X - 6.4, X + 6.4, '#4a4436', [], 5); h.wall('z', X - 6.4, Z - 7.75, Z + 7.75, '#4a4436', [], 5); h.wall('z', X + 6.4, Z - 7.75, Z + 7.75, '#4a4436', [], 5); h.box(13.4, 0.2, 16.4, X, 5.1, Z, '#2c281f'); h.lid(13.4, 16.4, X, Z, 5);
  const c = document.createElement('canvas'); c.width = 1024; c.height = 460; const g = c.getContext('2d')!; g.fillStyle = '#cbb98e'; g.fillRect(0, 0, 1024, 460);
  g.strokeStyle = 'rgba(70,52,30,.55)'; g.lineWidth = 2; for (let i = 0; i < 22; i++) { g.beginPath(); g.moveTo(i * 48 + 10, 0); g.lineTo(i * 48 + 4, 460); g.stroke(); } for (let i = 0; i < 11; i++) { g.beginPath(); g.moveTo(0, i * 44 + 8); g.lineTo(1024, i * 44 + 4); g.stroke(); } g.fillStyle = 'rgba(60,100,130,.5)'; g.fillRect(0, 410, 1024, 50);
  const P: [number, number, string][] = [[240, 120, 'POLICE'], [520, 80, 'CITY HALL'], [760, 150, 'COURTHOUSE'], [360, 300, 'THE HERALD'], [820, 390, 'CUSTOMS'], [610, 260, '?']]; g.font = '700 26px "Barlow Condensed", sans-serif'; g.textAlign = 'center';
  g.strokeStyle = '#a32a2a'; g.lineWidth = 3; for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) if ((i + j) % 2) { g.beginPath(); g.moveTo(P[i][0], P[i][1]); g.lineTo(P[j][0], P[j][1]); g.stroke(); }
  for (const [x, y, t] of P) { g.fillStyle = '#f4efe0'; g.fillRect(x - 62, y - 18, 124, 36); g.fillStyle = '#2a1c14'; g.fillText(t, x, y + 9); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 3.5), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 })); h.box(9, 3.9, 0.1, X, 2.45, Z + 7.7, '#4a3120'); m.position.set(X, 2.45, Z + 7.64); m.rotation.y = Math.PI; h.group.add(m);
  h.box(4.6, 0.1, 1.5, X, 0.95, Z + 1.6, WOOD, true); for (const s of [-2, 2]) h.box(0.12, 0.77, 1.3, X + s, 0.515, Z + 1.6, DARK);
  for (let i = 0; i < 5; i++) { h.k.box(0.3, 0.22, 0.2, X - 1.8 + i * 0.9, 1.11, Z + 1.7, ['#1b1c20', '#8a2f3a', '#1b1c20', '#d9d0bd', '#2a4a3a'][i]); h.k.cyl(0.035, 0.035, 0.26, X - 1.8 + i * 0.9, 1.25, Z + 1.7, '#1b1c20', { rz: Math.PI / 2, seg: 8 }); }
  for (let i = 0; i < 2; i++) h.box(1.9, 2.4, 0.5, X + 2.6 + i * 2.2, 1.335, Z - 7.44, i ? '#4d5a52' : '#46524b', true);
  h.lamp(X, Z + 2, '#ffe0a8', 18, 12, 3.7); h.box(4.4, 0.7, 0.12, X - 1, 4.2, Z - 8.12, '#1f1c14'); h.text(['UMBRELLA REPAIRS'], 4.2, 0.55, X - 1, 4.2, Z - 8.19, Math.PI, '#ffd27a', '#2a2618', 120);
}

/** The river. It is not on any map, and Captain Osk would like to keep it that way. */
function river(h: Hall, more: (key: string, make: (k: Kit) => void) => Kit): void {
  h.box(150, 0.5, 0.8, 0, 0.25, 39.8, STONE); for (const [a, b] of [[-75, -7], [9, 75]]) h.solid(b - a, 0.8, (a + b) / 2, 39.8, 1.4, true); h.solid(150, 12, 0, 46.4, 1.4, true);
  for (let i = 0; i < 26; i++) if (Math.abs(-72 + i * 5.8) > 9) { const x = -72 + i * 5.8; h.k.cyl(0.09, 0.11, 0.9, x, 0.95, 39.8, IRON, { seg: 8 }); if (i < 25 && Math.abs(x + 5.8) > 9) h.k.rod([x, 1.25, 39.8], [x + 5.8, 1.25, 39.8], 0.03, '#4a4d54'); }
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!; g.fillStyle = '#0d2a30'; g.fillRect(0, 0, 256, 256); let q = 5; const r = (): number => ((q = (q * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 260; i++) { const x = r() * 256, y = r() * 256, w = 10 + r() * 46; g.strokeStyle = r() < 0.3 ? 'rgba(255,190,110,.2)' : 'rgba(110,190,200,.17)'; g.lineWidth = 1 + r() * 1.6; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y + (r() - 0.5) * 7, x + w, y); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(16, 1.5); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(149.4, 11.6), new THREE.MeshStandardMaterial({ map: t, roughness: 0.16, metalness: 0.35, emissive: '#06181b' })); m.rotation.x = -Math.PI / 2; m.position.set(0, 0.05, 46.1); m.name = 'river'; h.group.add(m);
  // Osk's landing: planks at the water, until somebody pays for better
  h.box(16, 0.16, 3.4, 1, 0.42, 42, '#5b4634'); for (const x of [-6, 1, 8]) for (const z of [40.7, 43.3]) h.k.cyl(0.14, 0.16, 1.1, x, 0.57, z, DARK, { seg: 8 });
  more('dock', (k) => { k.finish = 'dull'; k.box(24, 0.3, 5.4, 1, 0.68, 43.4, '#7a6248'); for (const x of [-10, -3, 5, 12]) { k.cyl(0.2, 0.22, 2.4, x, 1.2, 46.3, DARK, { seg: 10 }); k.ball(0.16, x, 2.5, 46.3, WARM, 'lamp'); } k.box(0.4, 4.6, 0.4, 11, 3.13, 43, '#b5722c'); k.box(5.6, 0.34, 0.34, 8.6, 5.6, 43, '#b5722c'); k.rod([6.4, 5.45, 43], [6.4, 2.4, 43], 0.025, '#1b1c20'); k.box(1.1, 1.1, 1.1, 6.4, 1.9, 43, '#7a5a3a'); });
  for (const [x, z, hex, s] of [[-22, 46, '#2f4a4a', 1], [22, 46.4, '#5a2f2a', -1], [52, 45.8, '#3a4a2f', 1]] as const) { h.k.box(8, 0.88, 2.4, x, 0.46, z, hex); for (const e of [-1, 1]) h.k.cyl(1.2, 1.2, 0.86, x + e * 4, 0.45, z, hex, { seg: 20 }); h.k.box(7.4, 0.06, 1.9, x, 0.94, z, '#8a6a44'); h.k.box(2.4, 1.5, 1.8, x - s * 1.8, 1.7, z, '#c9b48a'); h.k.box(2.7, 0.12, 2.1, x - s * 1.8, 2.51, z, hex); h.k.rod([x + s * 3.4, 0.9, z], [x + s * 3.4, 2.6, z], 0.03, DARK); h.k.ball(0.13, x + s * 3.4, 2.66, z, WARM, 'lamp'); h.k.box(1.1, 0.9, 1.1, x + s * 1, 1.42, z, '#7a5a3a'); h.light(x + s * 3.4, 2.4, z, WARM, 9, 11); }
  h.light(1, 3.6, 38, '#9ad8e0', 13, 14); for (const x of [-30, -14, 1, 16, 34, 52]) h.pool(x, 37.6, '#5a98a4', 8); h.box(7, 0.9, 0.16, 1, 4.1, 38.6, '#16262a'); for (const s of [-3.2, 3.2]) h.box(0.16, 4.4, 0.16, 1 + s, 2.2, 38.76, DARK, true); h.text(['NO RIVER HERE'], 6.7, 0.74, 1, 4.1, 38.5, Math.PI, '#9ad8e0', '#12262a', 130);
  for (const [x, z] of [[-9, 37.6], [-10.3, 37.4], [11.4, 37.4]] as const) crate(h, x, z, 1.1); crate(h, -9.6, 37.5, 0.9, '#8a6a4a', 1.1, 0.4); barrel(h, 12.8, 37.6);
}

const APRON: Uniform = { jacket: '#5a4a7a', pants: '#3a3448', age: 0.95 }, OIL: Uniform = { jacket: '#1f4a5a', pants: '#1b2a30', hat: '#16242a', age: 0.8 }, RED: Uniform = { jacket: '#7a1428', pants: '#241018', suit: true, age: 0.7 };
function people(h: Hall): void {
  h.person('ds_fennel', 'Mother Fennel', 'The Gardeners', 'ds_gardeners', 15.6, -27.4, 0, 53, 'idle', ['Talk to them quietly, dear. They hear everything.', 'I have never touched it. I have seen what it does to the bees.', 'Mind the white ones.'], APRON);
  h.person('ds_osk', 'Captain Osk', 'The Ferrymen', 'ds_ferry', 4.6, 36.2, Math.PI, 38, 'sway', ['High water at four. Low water at whenever I say.', 'There is no river. Mind you do not fall in it.', 'Knots. It is all knots.'], OIL);
  h.person('ds_lark', 'Lark', 'The Whisperers', 'ds_whisper', 15.4, 22.6, Math.PI, 31, 'idle', ['Go on. I am only knitting.', 'Somebody said your name in a lift this morning.', 'A secret is just a thing with one ear too many.'], { jacket: '#6a6a4a', pants: '#3a3a2f', coat: true, age: 1 });
  h.person('ds_countess', 'The Countess', 'The Velvet', 'ds_velvet', 45, 16, Math.PI, 47, 'idle', ['Darling. You came down all those stairs.', 'The house never loses. It occasionally lends.', 'Smile. You are standing in the good light.'], RED);
  h.person('ds_tully', 'Tully Brass', 'The Night Market', 'ds_market', -16, -16.6, 0, 26, 'sway', ['Lost something? Give me a day.', 'It is not stolen. It is early.', 'Everything has been somebody\'s. That is what makes it a THING.'], { jacket: '#8a5a1f', pants: '#3a2c1c', hat: '#3a2c1c', coat: true, age: 0.4 });
  h.person('ds_wick', 'Wick', 'A friend', 'ds_wick', -3.4, -43.4, 0.6, 50, 'idle', ['You came down. I said you would. I may have bet on it.', 'Mind the third step. It is not there.', 'Excuse me. Sorry. After you.'], { jacket: '#6b4a2c', pants: '#3a3026', hat: '#4a3524', coat: true, age: 1 });
  h.person('ds_teacher', 'Miss Ode', 'The school', 'ds_teacher', -17, 15.8, Math.PI, 41, 'sway', ['Who can tell me where rain goes? Anybody? Look UP, Pim.', 'We are doing fractions. Everything down here is a fraction.'], { jacket: '#4a6a7a', pants: '#2c3a44' });
  h.person('ds_teller', 'The cashier', 'Clean money', 'ds_wash', 29.2, 28.8, -Math.PI / 2 + Math.PI, 20, 'idle', ['Notes face up, please.', 'We do not say washed. We say rested.'], { jacket: '#1c1c22', pants: '#17171c' });
  h.person('ds_dealer', 'Dealer', 'Twenty-one', 'ds_cards', 36, 20.6, Math.PI, 8, 'idle', ['Cards are coming.', 'The house stands on seventeen.'], { jacket: '#241018', pants: '#17171c' });
  h.person('ds_bar', 'Ansel', 'The bar', 'ds_bar', 61.4, 21.6, -Math.PI / 2, 14, 'bartender', ['Tonight\'s special is what we have.', 'It is non-alcoholic if you do not ask.'], { jacket: '#e6dcc6', pants: '#241018' });
  h.spot('ds_trade', 'The packing table', 15.6, -23.6, 2.2); h.spot('ds_map', 'Look at the wall', 15.4, 25, 2); h.spot('ds_high', 'The high table', 45, 25.4, 2.2); h.spot('ds_clock', 'The clock', 0, 3.9, 1.9); h.spot('ds_boat', 'The night boat', -2.6, 38.2, 1.8); h.spot('ds_board', 'The notice board', -7.4, -7.6, 1.8);
  h.box(2.4, 1.5, 0.12, -7.6, 1.75, -8.6, '#5b4634'); for (const s of [-1, 1]) h.box(0.12, 2.5, 0.12, -7.6 + s * 1.1, 1.25, -8.72, DARK, true); for (let i = 0; i < 8; i++) h.k.box(0.42, 0.5, 0.02, -8.5 + (i % 4) * 0.6, 1.45 + Math.floor(i / 4) * 0.6, -8.53, ['#e9e0c8', '#d9ccb0', '#e6e0d0', '#cfe0d8'][i % 4], { rz: (i % 3 - 1) * 0.08 });
  const crowd: [number, number, number, number, number][] = [
    [3, -59, -37.6, 0.4, 0], [9, -42.6, -38.4, 2.8, 0], [15, -33, -28.4, -0.5, 0], [21, -50.6, -27.4, 1.7, 0], [27, -25.6, -37.8, 0.2, 0], [33, -61.4, -18, -2.6, 0], [39, -34.6, -17.6, 0.7, 0], [45, -18.6, -29, 2.1, 0],
    [51, 40.6, -39.8, 1.2, 0], [57, 27.6, -20.6, -0.4, 0], [2, 62.6, -33.6, 2.2, 0], [6, -20.4, 9.9, 0, 0], [12, -13.6, 9.7, 0.2, 0], [18, -17.2, 12.6, 0, 0],
    [24, -52, 27.6, 1.3, 0], [30, -50.4, 28.2, -1.8, 0], [36, -39, 8.2, 0.3, 0], [42, 34.2, 18.4, 1.4, 0], [48, 38, 27.4, -1.9, 0], [54, 53.8, 15.8, 0.1, 0], [1, 56.2, 26.6, -1.5, 0], [7, 52.2, 28, 0.9, 0], [13, 58.6, 23.4, 1.5, 0], [19, 58.6, 19.4, 1.6, 0],
    [25, 12.4, -30.4, 1.4, 0], [31, -5.6, 36.6, 0.5, 0], [37, 8.6, 35.8, -0.7, 0],
  ];
  for (const [i, x, z, ry] of crowd) h.extra(i, x, z, ry);
}
/** People on their way somewhere. They go round, but the walk is long enough that you would have to be counting. */
function strollers(h: Hall): (dt: number) => void {
  const LOOPS: [number, number][][] = [
    [[-3, -40], [-3, -6.8], [-9, -3], [-70, -3], [-70, 3], [-9, 3], [-2.6, 7.4], [-2.6, 34], [2.8, 34], [2.8, 7.4], [6.8, -2.8], [2.8, -7.4], [2.8, -40]],
    [[9, 3], [70, 3], [70, -3], [9, -3]], [[-72, -36], [-14, -36], [-14, -26], [-72, -26]], [[-73, 28.2], [-22, 28.2], [-22, 19.4], [-7.6, 19.4], [-7.6, 8], [-73, 8]],
  ];
  const who: { p: Person; path: [number, number][]; i: number; t: number; v: number }[] = [];
  const add = (n: number, loop: number, i: number, v: number): void => { const p = h.extra(n, 0, 900, 0), path = v > 0 ? LOOPS[loop] : [...LOOPS[loop]].reverse(); h.hard.pop(); p.group.position.set(path[i][0], 0.06, path[i][1]); who.push({ p, path, i, t: n, v: Math.abs(v) }); };
  add(4, 0, 0, 1.25); add(10, 0, 5, 1.1); add(16, 0, 9, -1.3); add(22, 1, 0, 1.2); add(28, 1, 2, -1.05); add(34, 2, 0, 1); add(40, 2, 2, 0.9); add(46, 2, 1, -1.1); add(52, 3, 0, 1.15); add(58, 3, 3, -1); add(5, 0, 11, 1.2); add(11, 3, 5, 0.9);
  return (dt) => {
    for (const q of who) {
      const g = q.p.group.position, [tx, tz] = q.path[(q.i + 1) % q.path.length], dx = tx - g.x, dz = tz - g.z, d = Math.hypot(dx, dz);
      if (d < 0.2) { q.i = (q.i + 1) % q.path.length; continue; }
      g.x += (dx / d) * q.v * dt; g.z += (dz / d) * q.v * dt; q.t += dt * q.v * 4.4;
      const want = Math.atan2(dx, dz), r = q.p.group.rotation; r.y += Math.atan2(Math.sin(want - r.y), Math.cos(want - r.y)) * Math.min(1, dt * 5);
      const s = Math.sin(q.t) * 0.5, knee = (l: THREE.Object3D, v: number): void => { const b = l.userData.lower as THREE.Object3D | undefined; if (b) b.rotation.x = v; };
      q.p.leftLeg.rotation.x = s; q.p.rightLeg.rotation.x = -s; q.p.leftArm.rotation.x = -s * 0.8; q.p.rightArm.rotation.x = s * 0.8; knee(q.p.leftLeg, Math.max(0, -s) * 0.9 + 0.05); knee(q.p.rightLeg, Math.max(0, s) * 0.9 + 0.05);
    }
  };
}
