import * as THREE from 'three';
import { Hall, type Mk } from './halls';
import type { InteriorDef } from './interiors';
import type { Uniform } from './humans';

export const NINTH = { W: 84, D: 60, H: 8.4 };
const PALE = '#8f949a', DEEP = '#4a4f57', FLOOR = '#5d6269', IRON = '#23262c', GREEN = '#7dffb0', AMBER = '#ffc56a', COLD = '#dfeaf5';
const SUIT: Uniform = { jacket: '#1b1d22', pants: '#15171b' }, GREY: Uniform = { jacket: '#555b64', pants: '#3a3f47' };

function screen(w: number, hgt: number, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void): THREE.MeshBasicMaterial {
  const c = document.createElement('canvas'); c.width = 1536; c.height = Math.round((1536 * hgt) / w);
  draw(c.getContext('2d')!, c.width, c.height);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return new THREE.MeshBasicMaterial({ map: t });
}

/** The ninth floor. The lift has eight buttons. */
export function buildNinth(id: string, name: string, o: THREE.Vector3, mk: Mk): InteriorDef {
  const { W, D, H } = NINTH, h = new Hall(o, W, D, H, mk);
  h.shell(FLOOR, PALE, '#33373d'); h.skin('block', '#8b9097', '#666b73');
  // Coffers across the ceiling, each with a strip of cold light in it
  for (const x of [-36, -24, -12, 0, 12, 24, 36]) h.box(0.5, 0.5, D, x, H - 0.25, 0, '#2c3036');
  for (const z of [-24, -12, 0, 12, 24]) for (const x of [-30, -18, -6, 6, 18, 30]) { if (z > 14 && Math.abs(x) < 18) continue; h.k.rod([x, H, z], [x, H - 0.7, z], 0.02, IRON); h.box(5, 0.12, 0.4, x, H - 0.74, z, IRON); h.shine(4.7, 0.05, 0.28, x, H - 0.82, z, COLD); }
  for (const x of [-30, -10, 10, 30]) for (const z of [-22, -6, 9, 22]) h.light(x, H - 1.6, z, COLD, 17, 18);

  // --- The lift, and the wall that tells you where you are not
  h.box(3.4, 3, 0.5, 0, 1.5, -29.7, IRON); for (const s of [-1, 1]) h.box(1.2, 2.5, 0.12, s * 0.62, 1.27, -29.4, '#9aa0a6'); h.box(4.2, 0.36, 0.7, 0, 3.18, -29.62, '#9aa0a6'); h.shine(0.5, 0.16, 0.06, 0, 3.18, -29.24, AMBER);
  for (const s of [-1, 1]) { h.box(0.8, 1, 0.8, s * 4.4, 0.5, -28.6, '#6a6f77', true); h.k.ball(0.6, s * 4.4, 1.4, -28.6, '#3f6a4a'); }
  h.box(16, 3.4, 0.6, 0, 1.7, -19.4, DEEP, true); h.text(['OFFICE OF WEIGHTS AND MEASURES', 'NOTHING HAPPENS HERE'], 13, 2.1, 0, 1.95, -19.72, Math.PI, '#e8eef4', '#30343a', 96, false);
  h.box(16.4, 0.16, 0.9, 0, 3.48, -19.4, '#9aa0a6');

  // --- The floor: rows of desks, all facing the map
  for (let r = 0; r < 4; r++) for (let i = 0; i < 5; i++) {
    const x = -12.4 + i * 6.2, z = -11.6 + r * 5.6;
    h.box(2.9, 0.08, 1.2, x, 0.78, z, '#8a7a62', true); for (const s of [-1.3, 1.3]) h.box(0.12, 0.74, 1, x + s, 0.37, z, IRON);
    h.box(0.86, 0.56, 0.1, x - 0.5, 1.2, z + 0.3, IRON); h.box(0.14, 0.1, 0.14, x - 0.5, 0.87, z + 0.3, IRON); h.shine(0.78, 0.48, 0.03, x - 0.5, 1.2, z + 0.235, (r + i) % 4 ? '#2f7d5a' : '#9a6a2a');
    h.box(0.56, 0.03, 0.2, x - 0.5, 0.835, z - 0.24, '#2c3036'); h.k.cyl(0.05, 0.11, 0.05, x + 1.05, 0.845, z + 0.3, '#2a4a3a', { seg: 12 }); h.k.rod([x + 1.05, 0.85, z + 0.3], [x + 1.05, 1.2, z + 0.3], 0.018, '#b8944a'); h.k.cyl(0.1, 0.2, 0.14, x + 1.05, 1.26, z + 0.3, '#2a6a4a', { seg: 14 }); h.k.ball(0.05, x + 1.05, 1.17, z + 0.3, AMBER, 'lamp');
    for (let q = 0; q < 3; q++) h.k.box(0.3, 0.04, 0.4, x + 0.35, 0.84 + q * 0.04, z - 0.1, ['#e6e0d0', '#c9b98a', '#dfe6ea'][(q + i) % 3], { ry: (q - 1) * 0.16 });
    h.box(0.5, 0.08, 0.5, x - 0.4, 0.48, z - 1.05, '#2c3036'); h.box(0.5, 0.6, 0.08, x - 0.4, 0.82, z - 1.31, '#2c3036'); h.k.cyl(0.04, 0.24, 0.44, x - 0.4, 0.22, z - 1.05, IRON, { seg: 8 });
  }
  // The map. It is the whole city, and it is watching the whole city
  h.box(30, 6.6, 0.6, 0, 3.6, 16.4, IRON, true); h.solid(30, 0.8, 0, 16.4, H, false); h.box(30, 0.3, 1.4, 0, 0.15, 16, DEEP);
  const map = new THREE.Mesh(new THREE.PlaneGeometry(28.6, 5.8), screen(28.6, 5.8, (g, w, k) => {
    g.fillStyle = '#04140f'; g.fillRect(0, 0, w, k); g.strokeStyle = 'rgba(80,220,150,.28)'; g.lineWidth = 1.5;
    for (let x = 0; x < w; x += 34) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, k); g.stroke(); } for (let y = 0; y < k; y += 30) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    let q = 11; const r = (): number => ((q = (q * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 520; i++) { g.fillStyle = `rgba(110,255,180,${0.12 + r() * 0.3})`; g.fillRect(Math.floor(r() * (w / 34)) * 34 + 4, Math.floor(r() * (k / 30)) * 30 + 4, 26 * (r() < 0.3 ? 0.5 : 1), 22); }
    for (let i = 0; i < 26; i++) { const x = r() * w, y = r() * k; g.fillStyle = i < 5 ? '#ff6a5a' : '#ffd27a'; g.beginPath(); g.arc(x, y, i < 5 ? 6 : 3.5, 0, 7); g.fill(); if (i < 5) { g.strokeStyle = 'rgba(255,106,90,.7)'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 20, 0, 7); g.stroke(); } }
    g.fillStyle = '#bfffe0'; g.font = '700 26px "Barlow Condensed", sans-serif'; g.fillText('AVERON  ·  ALL STREETS  ·  NOW', 26, 40); g.fillText('9,111 UNACCOUNTED FOR', w - 300, k - 22);
  }));
  map.position.set(0, 3.7, 16.08); map.rotation.y = Math.PI; h.group.add(map); h.light(0, 4, 12.4, GREEN, 26, 20); h.light(-10, 3, 12.6, GREEN, 12, 14); h.light(10, 3, 12.6, GREEN, 12, 14);
  h.box(5, 1, 1.3, 0, 0.5, 11.6, DEEP, true); h.box(5.3, 0.08, 1.6, 0, 1.04, 11.6, '#9aa0a6'); for (let i = 0; i < 9; i++) h.shine(0.12, 0.05, 0.12, -2 + i * 0.5, 1.105, 11.5, i % 3 ? GREEN : '#ff7a5a');

  // --- Records: everything anybody has ever thought about, on cards
  h.wall('z', -20.6, -29.8, 6.2, DEEP, [[-10, 3]], 4.2); h.wall('x', 6.2, -41.9, -20.45, DEEP, [], 4.2);
  for (let r = 0; r < 5; r++) { const z = -26 + r * 5.8; h.box(14, 3, 0.9, -34.4, 1.5, z, '#565c64', true); for (let y = 0; y < 5; y++) for (let i = 0; i < 14; i++) for (const s of [-1, 1]) { h.k.box(0.86, 0.46, 0.05, -40.9 + i, 0.42 + y * 0.56, z + s * 0.465, (i * 3 + y + r) % 9 ? '#7a828b' : '#3f6fa8'); h.k.box(0.24, 0.05, 0.05, -40.9 + i, 0.46 + y * 0.56, z + s * 0.51, '#d9c48a'); } }
  h.box(3.4, 1, 1.2, -23.6, 0.5, -5.6, '#7a6a52', true); h.box(0.7, 0.3, 0.5, -24.4, 1.15, -5.6, '#3f6fa8'); h.box(0.5, 0.18, 0.4, -22.8, 1.09, -5.6, '#e6e0d0'); h.text(['RECORDS'], 2.8, 0.62, -20.43, 3.52, -10, Math.PI / 2, '#e8eef4', '#2c3036', 170);
  h.light(-27, 3.6, -10, COLD, 12, 13);

  // --- Three rooms with one chair each
  for (let i = 0; i < 3; i++) {
    const x = -38 + i * 7; if (i) h.box(0.24, 3.4, 12, x - 3.5, 1.7, 23.9, DEEP, true); h.box(1.7, 0.08, 0.9, x, 0.76, 25, '#7d838b', true); h.k.cyl(0.07, 0.3, 0.72, x, 0.36, 25, IRON, { seg: 10 });
    h.box(0.52, 0.08, 0.52, x, 0.46, 26.7, '#3a3f47'); h.box(0.52, 0.7, 0.07, x, 0.85, 26.94, '#3a3f47'); for (const q of [-0.2, 0.2]) for (const v of [-0.2, 0.2]) h.box(0.05, 0.42, 0.05, x + q, 0.21, 26.7 + v, IRON);
    h.k.rod([x, H, 25.4], [x, 2.86, 25.4], 0.015, IRON); h.k.cyl(0.08, 0.34, 0.22, x, 2.78, 25.4, IRON, { seg: 14 }); h.k.ball(0.1, x, 2.66, 25.4, '#fff2d0', 'lamp'); h.light(x, 2.5, 25.4, '#fff2d0', 11, 7);
  }
  h.wall('x', 17.9, -41.9, -20.45, DEEP, [[-38, 1.6], [-31, 1.6], [-24, 1.6]], 3.4); h.wall('z', -20.6, 17.75, 29.9, DEEP, [], 3.4);

  // --- Doors: things that open other things, and the cage they live in
  h.wall('z', 20.6, -29.8, -6.2, DEEP, [[-16, 3]], 4.2); h.wall('x', -6.2, 20.45, 41.9, DEEP, [], 4.2); h.text(['DOORS'], 2.6, 0.62, 20.43, 3.52, -16, -Math.PI / 2, '#e8eef4', '#2c3036', 170);
  h.box(1.3, 1.05, 9, 28.6, 0.525, -17, '#6a6f77', true); h.box(1.6, 0.08, 9.3, 28.6, 1.09, -17, '#9aa0a6');
  h.box(0.24, 3.4, 18, 40.6, 1.7, -17.4, '#3a3f47'); for (let r = 0; r < 4; r++) for (let i = 0; i < 8; i++) { const z = -25 + i * 2.1, y = 0.8 + r * 0.72; h.k.box(0.1, 0.12, 1.3 - (i % 3) * 0.3, 40.42, y, z, IRON); h.k.box(0.08, 0.3, 0.12, 40.42, y - 0.19, z + 0.24, '#2c3036'); }
  h.bars('z', 34.6, -26, -8.6, 3, true, 0.3); for (let i = 0; i < 6; i++) h.k.box(0.5, 0.16, 0.36, 28.6, 1.21, -20.6 + i * 1.4, ['#2c3036', '#7a5a3a', '#2c3036', '#565c64', '#2a4a3a', '#2c3036'][i]);
  h.light(31, 3.6, -17, COLD, 14, 13);

  // --- The garage: one car, and it is always this car
  h.box(20, 0.06, 26, 31.4, 0.045, 12.6, '#3d4148'); for (const x of [25.4, 31.4, 37.4]) h.box(0.14, 0.02, 9, x + 3, 0.085, 12.4, '#d9c48a');
  h.box(0.3, 4.2, 9, 41.7, 2.1, 12.4, '#565c64'); for (let i = 0; i < 9; i++) h.box(0.1, 0.06, 8.8, 41.52, 0.42 + i * 0.44, 12.4, '#3a3f47');
  { const x = 31.4, z = 12.4, B = '#0b0c0f'; h.k.finish = 'paint'; h.box(4.9, 0.55, 1.96, x, 0.62, z, B); h.k.finish = 'dull';
    h.box(2.5, 0.52, 1.72, x - 0.2, 1.15, z, '#14171d'); h.box(2.1, 0.06, 1.6, x - 0.2, 1.44, z, B); for (const a of [-1.55, 1.55]) for (const b of [-0.9, 0.9]) { h.k.cyl(0.36, 0.36, 0.26, x + a, 0.43, z + b, '#15161a', { rx: Math.PI / 2, seg: 20 }); h.k.cyl(0.2, 0.2, 0.28, x + a, 0.43, z + b, '#7d838b', { rx: Math.PI / 2, seg: 12 }); } for (const b of [-0.7, 0.7]) h.shine(0.06, 0.12, 0.36, x + 2.46, 0.68, z + b, '#f4f8ff'); h.solid(5.2, 2.3, x, z, 1.5); }
  h.light(31, 5, 12, COLD, 16, 16);

  // --- Behind the map: an office, a very good chair, and nobody in it
  h.wall('x', 29.9, -15, 15, DEEP, [], H); h.wall('z', -15, 16.75, 29.7, DEEP, [[19.4, 2.4]], H); h.wall('z', 15, 16.75, 29.7, DEEP, [[19.4, 2.4]], H);
  h.box(16, 0.05, 9, 0, 0.034, 24, '#4a1f28'); h.box(5.4, 0.12, 2, 0, 0.86, 25, '#4a2c1c', true); for (const s of [-1, 1]) h.box(1.1, 0.8, 1.7, s * 1.9, 0.4, 25, '#3f2517');
  h.box(1.1, 0.16, 1.1, 0, 0.6, 27.3, '#1c1a1c'); h.box(1.1, 1.7, 0.2, 0, 1.4, 27.8, '#1c1a1c'); for (const s of [-1, 1]) h.box(0.16, 0.4, 1, s * 0.58, 0.84, 27.3, '#1c1a1c'); h.k.cyl(0.08, 0.44, 0.52, 0, 0.26, 27.3, IRON, { seg: 12 }); h.solid(1.3, 1.3, 0, 27.4, 1.6);
  h.box(5, 0.9, 0.12, 0, 4.6, 29.68, '#2c3036'); h.text(['NUMBER ONE IS OUT'], 4.8, 0.74, 0, 4.6, 29.6, Math.PI, '#d9c48a', '#2c3036', 112, false);
  h.k.cyl(0.1, 0.24, 0.06, -1.9, 0.95, 25.2, '#b8944a', { seg: 14 }); h.k.rod([-1.9, 0.96, 25.2], [-1.9, 1.4, 25.2], 0.02, '#b8944a'); h.k.cyl(0.14, 0.28, 0.2, -1.9, 1.46, 25.2, '#2a6a4a', { seg: 16 }); h.k.ball(0.06, -1.9, 1.35, 25.2, AMBER, 'lamp'); h.light(-1.9, 1.6, 24.8, AMBER, 9, 8); h.light(4, 5, 23.6, '#ffe6c0', 13, 13);
  h.k.box(0.34, 0.03, 0.24, 0.4, 0.935, 24.7, '#e6e0d0', { ry: 0.2 }); h.k.cyl(0.07, 0.05, 0.12, 1.1, 0.98, 24.9, '#f2efe6', { seg: 12 });

  // --- People who do not work here
  h.person('gs_thorne', 'Thorne', 'Nothing in particular', 'gs_thorne', 5.4, 12.4, Math.PI, 43, 'idle', ['You are four minutes early. I have written it down.', 'If anybody asks, you came about the scales.', 'I used to know a joke.'], GREY, false);
  h.person('gs_finch', 'Aldous Finch', 'Records', 'gs_records', -23.6, -7.2, 0, 38, 'sway', ['Nine thousand blue envelopes. NINE thousand.', 'I sleep here. It is quieter than home. Home is also here.', 'Put it back where you found it. Then put it where it goes.'], { jacket: '#6a5a44', pants: '#3a342c', coat: true, age: 0.8 });
  h.person('gs_brandt', 'Ilse Brandt', 'Doors', 'gs_doors', 30.6, -17, -Math.PI / 2, 47, 'idle', ['Sign for it. Not your name. Any name.', 'It is not a gun. It is a very small conversation.', 'I have a dentist appointment.'], SUIT);
  h.person('gs_reed', 'Reed', 'Listening', 'gs_listen', -5.6, 9.2, 0.3, 20, 'idle', ['Shh. They are nearly at the good bit.', 'Everybody says the weather is fine. That is how I know.'], SUIT);
  h.person('gs_dunne', 'Mrs Dunne', 'Tea', 'gs_tea', 14.6, -20.4, -0.9, 53, 'sway', ['Two sugars. I know you take two. It is in the file.', 'Forty years. I have clearance above everybody here.'], { jacket: '#7a8a9a', pants: '#3a4048', age: 1 });
  h.box(1.5, 0.08, 0.7, 13.2, 0.92, -21.4, '#9aa0a6', true); h.box(1.5, 0.06, 0.7, 13.2, 0.4, -21.4, '#9aa0a6'); for (const a of [-0.7, 0.7]) for (const b of [-0.3, 0.3]) h.box(0.05, 0.92, 0.05, 13.2 + a, 0.46, -21.4 + b, IRON); h.k.cyl(0.18, 0.2, 0.42, 12.8, 1.17, -21.4, '#b9bec4', { seg: 14 }); for (let i = 0; i < 4; i++) h.k.cyl(0.055, 0.04, 0.08, 13.2 + i * 0.16, 1, -21.5 + (i % 2) * 0.2, '#f2efe6', { seg: 10 });
  const at: [number, number, number, number, number][] = [[4, -12.8, -12.62, 0, 0.5], [10, -0.4, -12.62, 0, 0.5], [16, 5.8, -12.62, 0, 0.5], [22, -6.6, -7.02, 0, 0.5], [28, 12, -7.02, 0, 0.5], [34, -12.8, -1.42, 0, 0.5], [40, 5.8, -1.42, 0, 0.5], [46, -0.4, 4.18, 0, 0.5], [52, 12, 4.18, 0, 0.5]];
  for (const [i, x, z, ry, seat] of at) h.extra(i, x, z, ry, i % 3 ? SUIT : GREY, seat);
  for (const [i, x, z, ry] of [[1, 17.6, -2, -1.2], [7, -17.4, 2.4, 1.1], [13, 1.8, -24, 0.6], [19, 24, 4, 0.4], [25, -30, -17.6, 1.6]] as const) h.extra(i, x, z, ry, i % 2 ? SUIT : GREY);
  h.spot('gs_lift', 'The lift', 0, -28, 2); h.spot('gs_map', 'Look for yourself on the map', 0, 10, 2.2); h.spot('gs_chair', 'Look at the chair', 0, 22.4, 2.6); h.spot('gs_garage', 'The black car', 31.4, 9.8, 2.6); h.spot('gs_room', 'Look into the room', -31, 16.4, 2); h.spot('gs_stacks', 'Read something', -28.4, -13, 2.2);
  return h.done(id, 'ninth', name, [0, -26], [0, -27.8], 1.1, 'calm');
}
