import * as THREE from 'three';

export interface Person {
  group: THREE.Group;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
}

export interface InteriorNpc {
  id: string;
  name: string;
  role: string;
  dialogue: string; // key into dialogue.ts
  person: Person;
  anim: 'bartender' | 'idle' | 'sway' | 'play';
  phase: number;
  chatter: string[];
  chatterAt: number;
}

export interface InteriorSpot {
  id: string; // 'exit' | 'order' | 'jukebox' | 'pool' | 'darts' | 'bunk' ...
  label: string;
  pos: THREE.Vector3;
  radius: number;
}

export interface InteriorDef {
  id: string;
  name: string;
  kind: string;
  group: THREE.Group;
  origin: THREE.Vector3;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  cell?: { minX: number; maxX: number; minZ: number; maxZ: number };
  spawn: THREE.Vector3;
  exitPos: THREE.Vector3;
  colliders: THREE.Box3[];
  npcs: InteriorNpc[];
  spots: InteriorSpot[];
  hemi: number;
  music: 'pub' | 'calm' | null;
}

type MkPerson = (idx: number) => Person;

const W = 22; // room width (x)
const D = 16; // room depth (z)
const H = 5.2;

export function buildInterior(
  id: string,
  kind: string,
  name: string,
  accent: string,
  origin: THREE.Vector3,
  mk: MkPerson,
  sign: THREE.Texture | null,
  level = 0,
  tier = ''
): InteriorDef {
  const group = new THREE.Group();
  group.position.copy(origin);
  group.visible = false;
  const colliders: THREE.Box3[] = [];
  const npcs: InteriorNpc[] = [];
  const spots: InteriorSpot[] = [];
  const accentC = new THREE.Color(accent);

  const std = (color: string, rough = 0.7, metal = 0.05, emissive?: string, ei = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive: emissive ?? '#000000', emissiveIntensity: ei });

  const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, collide = false): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = false;
    group.add(m);
    if (collide) colliders.push(new THREE.Box3(new THREE.Vector3(origin.x + x - w / 2, 0, origin.z + z - d / 2), new THREE.Vector3(origin.x + x + w / 2, h + y, origin.z + z + d / 2)));
    return m;
  };
  const cyl = (rt: number, rb: number, h: number, mat: THREE.Material, x: number, y: number, z: number, seg = 12): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };
  const light = (x: number, y: number, z: number, color: string, intensity: number, dist: number): void => {
    const l = new THREE.PointLight(color, intensity * 1.9, dist * 1.25, 1.4);
    l.position.set(x, y, z);
    group.add(l);
  };
  const person = (pid: string, pname: string, role: string, dialogue: string, x: number, z: number, yaw: number, idx: number, anim: InteriorNpc['anim'], chatter: string[], tint?: string): void => {
    const p = mk(idx);
    p.group.position.set(x, 0.02, z);
    p.group.rotation.y = yaw;
    if (tint) {
      const apron = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 0.05), std(tint, 0.6));
      apron.position.set(0, 1.3, 0.22);
      p.group.add(apron);
    }
    group.add(p.group);
    colliders.push(new THREE.Box3(new THREE.Vector3(origin.x + x - 0.4, 0, origin.z + z - 0.4), new THREE.Vector3(origin.x + x + 0.4, 2.4, origin.z + z + 0.4)));
    npcs.push({ id: pid, name: pname, role, dialogue, person: p, anim, phase: idx * 1.3, chatter, chatterAt: 4 + idx * 1.7 });
  };
  const spot = (sid: string, label: string, x: number, z: number, r: number): void => {
    spots.push({ id: sid, label, pos: new THREE.Vector3(origin.x + x, 0, origin.z + z), radius: r });
  };

  // ----- Shell: floor, walls, ceiling, door -----
  const wood = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    for (let i = 0; i < 8; i++) {
      const v = 70 + ((i * 37) % 30);
      g.fillStyle = `rgb(${v + 28},${v - 6},${v - 28})`;
      g.fillRect(0, i * 32, 256, 31);
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.fillRect(0, i * 32 + 30, 256, 2);
      g.fillRect(((i * 91) % 220) + 8, i * 32, 2, 31);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(W / 6, D / 6);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const floorColor = kind === 'jail' ? '#6b6e74' : kind === 'clinic' ? '#cfd6dd' : kind === 'store' ? '#d8d4c8' : undefined;
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    floorColor ? std(floorColor, 0.45, 0.05) : new THREE.MeshStandardMaterial({ map: wood, roughness: 0.55, metalness: 0.08 })
  );
  floor.rotation.x = -Math.PI / 2;
  group.add(floor);
  const wallColor = kind === 'pub' ? '#7a3b2e' : kind === 'restaurant' ? '#8a5a3c' : kind === 'fastfood' ? '#c9892f' : kind === 'clinic' ? '#e6eef2' : kind === 'store' ? '#e9e5da' : kind === 'hotel' ? '#4b3a5a' : kind === 'home' ? '#d9d2c4' : '#8d939c';
  const wallMat = std(wallColor, 0.9);
  box(W + 0.8, H, 0.4, wallMat, 0, H / 2, D / 2 + 0.2); // back
  box(0.4, H, D, wallMat, -W / 2 - 0.2, H / 2, 0); // left
  box(0.4, H, D, wallMat, W / 2 + 0.2, H / 2, 0); // right
  // front wall with a doorway
  box(W / 2 - 1.4 + 0.4, H, 0.4, wallMat, -(W / 4 + 0.7) - 0.2, H / 2, -D / 2 - 0.2);
  box(W / 2 - 1.4 + 0.4, H, 0.4, wallMat, W / 4 + 0.7 + 0.2, H / 2, -D / 2 - 0.2);
  box(2.8, H - 3.2, 0.4, wallMat, 0, 3.2 + (H - 3.2) / 2, -D / 2 - 0.2);
  box(W + 0.8, 0.3, D + 0.8, std('#1c1410', 0.9), 0, H + 0.15, 0); // ceiling
  // glowing doorway (street light outside)
  box(2.6, 3.2, 0.1, new THREE.MeshBasicMaterial({ color: '#ffd9a0' }), 0, 1.6, -D / 2 - 0.45);
  // door frame
  for (const sx of [-1.45, 1.45]) box(0.18, 3.3, 0.5, std('#2a1a10', 0.5), sx, 1.65, -D / 2);
  box(3.1, 0.18, 0.5, std('#2a1a10', 0.5), 0, 3.3, -D / 2);
  // wainscot + skirting for warmth
  if (kind !== 'jail' && kind !== 'clinic' && kind !== 'store' && kind !== 'home') {
    const panel = std('#2d1a12', 0.6);
    box(W, 1.1, 0.12, panel, 0, 0.55, D / 2 - 0.06);
    box(0.12, 1.1, D, panel, -W / 2 + 0.06, 0.55, 0);
    box(0.12, 1.1, D, panel, W / 2 - 0.06, 0.55, 0);
  }
  // ceiling beams
  for (let i = -3; i <= 3; i++) box(0.3, 0.3, D, std('#241810', 0.8), i * 3.2, H - 0.15, 0);

  const table = (x: number, z: number, r = 0.8, chairs = 3, cloth?: string): void => {
    const top = std(cloth ?? '#6a4325', 0.5);
    cyl(r, r, 0.07, top, x, 1.0, z, 16);
    cyl(0.07, 0.12, 0.95, std('#2a1a10', 0.5), x, 0.5, z, 8);
    colliders.push(new THREE.Box3(new THREE.Vector3(origin.x + x - r, 0, origin.z + z - r), new THREE.Vector3(origin.x + x + r, 1.1, origin.z + z + r)));
    for (let i = 0; i < chairs; i++) {
      const a = (i / chairs) * Math.PI * 2 + 0.6;
      const cx = x + Math.cos(a) * (r + 0.55);
      const cz = z + Math.sin(a) * (r + 0.55);
      box(0.55, 0.07, 0.55, std('#4a2f1a', 0.6), cx, 0.62, cz);
      box(0.55, 0.55, 0.06, std('#4a2f1a', 0.6), cx + Math.cos(a) * 0.25, 0.95, cz + Math.sin(a) * 0.25);
      for (const [lx, lz] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]]) box(0.06, 0.6, 0.06, std('#2a1a10'), cx + lx, 0.3, cz + lz);
    }
  };
  const counter = (w: number, x: number, z: number, col = '#3a2416', topCol = '#8a6a3a'): void => {
    box(w, 1.05, 1.1, std(col, 0.5), x, 0.52, z, true);
    box(w + 0.3, 0.12, 1.4, std(topCol, 0.25, 0.5), x, 1.1, z);
  };
  const plant = (x: number, z: number): void => {
    cyl(0.35, 0.28, 0.5, std('#7a4a2a'), x, 0.25, z);
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), std('#2f7a3a', 0.8));
    l.position.set(x, 1.0, z);
    group.add(l);
  };
  const lamp = (x: number, z: number, col = '#ffcf8a', y = H - 1.1): void => {
    cyl(0.02, 0.02, 1.0, std('#111111'), x, H - 0.5, z, 6);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.4, 14, 1, true), std('#1a1a1a', 0.5, 0.4));
    shade.position.set(x, y + 0.1, z);
    group.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), new THREE.MeshBasicMaterial({ color: col }));
    bulb.position.set(x, y - 0.05, z);
    group.add(bulb);
  };
  const shelfBottles = (y: number, n: number, z: number, x0: number, span: number): void => {
    const cols = ['#2e7d32', '#8d6e00', '#a02323', '#2457a5', '#6a1b9a', '#d6a300', '#1b5e5e'];
    const inst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.08, 0.42, 8), new THREE.MeshStandardMaterial({ roughness: 0.2, metalness: 0.2 }), n);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      m4.makeTranslation(x0 + (i / (n - 1)) * span, y + 0.25, z);
      inst.setMatrixAt(i, m4);
      inst.setColorAt(i, new THREE.Color(cols[i % cols.length]));
    }
    inst.instanceColor!.needsUpdate = true;
    group.add(inst);
    box(span + 0.6, 0.06, 0.4, std('#2a1a10'), x0 + span / 2, y, z);
  };
  const neon = (text: string, x: number, y: number, z: number, w = 5, rotY = Math.PI): void => {
    if (!sign) return;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.32), new THREE.MeshBasicMaterial({ map: sign, toneMapped: false }));
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    group.add(m);
    void text;
  };

  const exitSpot = (): void => spot('exit', 'Press E — Leave', 0, -D / 2 + 1.4, 2.4);

  // ----- Per-kind furnishing -----
  let music: InteriorDef['music'] = null;
  let hemi = 0.55;

  if (kind === 'pub') {
    music = 'pub';
    hemi = 0.5;
    // bar
    counter(15, 0, 5.4);
    for (let i = -3; i <= 3; i++) {
      cyl(0.28, 0.22, 0.08, std('#a02323', 0.5), i * 1.9, 0.78, 4.2);
      cyl(0.04, 0.04, 0.74, std('#222222', 0.4, 0.6), i * 1.9, 0.37, 4.2, 6);
    }
    for (let i = -2; i <= 2; i++) cyl(0.05, 0.05, 0.4, std('#c0c0c8', 0.2, 0.9), i * 1.2, 1.4, 5.3, 8);
    box(15, 2.6, 0.15, std('#3b2a22', 0.3, 0.6), 0, 2.3, D / 2 - 0.1); // mirror back
    shelfBottles(1.6, 18, D / 2 - 0.5, -6.4, 12.8);
    shelfBottles(2.35, 18, D / 2 - 0.5, -6.4, 12.8);
    shelfBottles(3.1, 18, D / 2 - 0.5, -6.4, 12.8);
    neon(name, 0, 4.2, D / 2 - 0.2, 5.2);
    // tables
    table(-6, -3, 0.8, 3);
    table(6, -3.5, 0.8, 3);
    table(-6.5, 1, 0.8, 3);
    table(3, -0.5, 0.7, 2);
    // booths
    for (const bz of [1.5, 4.6]) {
      box(1.0, 0.5, 2.4, std('#7a1f1f', 0.7), -W / 2 + 0.9, 0.3, bz, true);
      box(0.25, 1.1, 2.4, std('#7a1f1f', 0.7), -W / 2 + 0.4, 0.85, bz);
    }
    // pool table
    box(4.4, 0.18, 2.4, std('#1e6b3a', 0.9), 6.8, 1.0, 3.2, true);
    box(4.8, 0.22, 2.8, std('#3a2416', 0.4), 6.8, 0.88, 3.2);
    for (const [lx, lz] of [[-2.0, -1.0], [2.0, -1.0], [-2.0, 1.0], [2.0, 1.0]]) box(0.25, 0.85, 0.25, std('#2a1a10'), 6.8 + lx, 0.43, 3.2 + lz);
    const ballCols = ['#e11d48', '#facc15', '#2563eb', '#16a34a', '#f97316', '#111111', '#ffffff'];
    ballCols.forEach((c, i) => {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), std(c, 0.2, 0.2));
      b.position.set(7.8 + (i % 3) * 0.2, 1.18, 3.0 + Math.floor(i / 3) * 0.2 - 0.2);
      group.add(b);
    });
    lamp(6.8, 3.2, '#9affb0');
    // dartboard
    const board = cyl(0.55, 0.55, 0.08, std('#111111'), W / 2 - 0.25, 2.0, -3, 20);
    board.rotation.z = Math.PI / 2;
    const bull = cyl(0.12, 0.12, 0.1, std('#e11d48', 0.4, 0, '#e11d48', 0.6), W / 2 - 0.22, 2.0, -3, 12);
    bull.rotation.z = Math.PI / 2;
    // jukebox
    box(1.2, 2.0, 0.8, std('#2a2a3a', 0.4, 0.5), -9.6, 1.0, -4.8, true);
    box(1.0, 1.2, 0.05, new THREE.MeshBasicMaterial({ color: accentC }), -9.6, 1.3, -4.38);
    // frames + lamps + lights
    for (let i = 0; i < 4; i++) box(0.9, 0.7, 0.06, std(['#c2410c', '#1d4ed8', '#a16207', '#047857'][i], 0.6), -8 + i * 3.4, 3.1, -D / 2 + 0.2);
    lamp(-6, -3);
    lamp(6, -3.5);
    lamp(0, 0.5);
    lamp(-6.5, 1);
    light(-6, 3.6, -3, '#ffb866', 14, 12);
    light(6, 3.6, -3.5, '#ffb866', 14, 12);
    light(0, 3.6, 4, '#ffa860', 16, 12);
    light(6.8, 3.2, 3.2, '#9affb0', 8, 8);
    // people
    person('bartender', 'Marco', 'Bartender', 'bartender', 0, 6.7, Math.PI, 11, 'bartender', ['What can I get you?', 'Same again, Tom?', 'Last orders soon!', 'Mind the carpet, it just got cleaned.'], '#a02323');
    person('tom', 'Old Tom', 'Regular', 'tom', -3.8, 3.0, Math.PI, 12, 'sway', ['Back in my day a pint was a quid.', 'Nobody asked me, but...', 'Cheers!']);
    person('mia', 'Mia', 'Student', 'mia', -6, -1.8, 0, 13, 'idle', ['Exams are killing me.', 'Is the quiz tonight?', 'I could murder a burger.']);
    person('dave', 'Dave', 'Pool shark', 'dave', 5.4, 1.4, 0, 14, 'play', ['Eight ball, corner pocket.', 'Rack em up!', 'Nice shot, Priya.']);
    person('priya', 'Priya', 'Pool player', 'priya', 8.4, 4.8, Math.PI, 15, 'play', ['Your break, Dave.', 'Ha! Missed.', 'Who is buying the next round?']);
    person('bouncer', 'Big Ken', 'Bouncer', 'bouncer', 2.6, -6.4, 0, 16, 'idle', ['Behave in here.', 'ID if you look under 30.', 'Evening.']);
    spot('bar', 'Press E — Order at the bar', 0, 3.2, 3.6);
    spot('jukebox', 'Press E — Jukebox', -8.4, -4.6, 1.8);
    spot('pool', 'Press E — Play pool', 6.8, 1.0, 2.4);
    spot('darts', 'Press E — Play darts', W / 2 - 1.8, -3, 1.8);
    spot('sit', 'Press E — Sit in the booth', -W / 2 + 2.4, 3, 2.0);
  } else if (kind === 'restaurant') {
    music = 'calm';
    hemi = 0.35;
    for (const [tx, tz] of [[-6, -3], [0, -3], [6, -3], [-6, 1.5], [0, 1.5], [6, 1.5]]) {
      table(tx, tz, 0.75, 2, '#f1ece0');
      cyl(0.04, 0.04, 0.2, std('#ffd9a0', 0.4, 0, '#ffb060', 1.6), tx, 1.17, tz, 6);
      lamp(tx, tz, '#ffd29a');
    }
    counter(10, 0, 6.2, '#3a2416', '#d6c8a0');
    box(10, 2.0, 0.2, std('#9aa0a8', 0.3, 0.8), 0, 2.1, D / 2 - 0.2); // kitchen pass
    for (const x of [-3.5, -1.2, 1.2, 3.5]) cyl(0.35, 0.3, 0.5, std('#c0c0c8', 0.25, 0.9), x, 1.35, 6.2);
    neon(name, 0, 4.2, D / 2 - 0.2, 5.2);
    box(1.2, 1.2, 0.8, std('#3a2416', 0.5), -8.5, 0.6, -5, true); // host stand
    plant(-10, -6);
    plant(10, -6);
    plant(10, 6);
    light(-4, 3.8, -1, '#ffd9a0', 16, 13);
    light(4, 3.8, -1, '#ffd9a0', 16, 13);
    light(0, 3.8, 5, '#ffcf8a', 12, 10);
    person('host', 'Giulia', 'Host', 'host', -7.2, -5.2, Math.PI / 2, 21, 'idle', ['Table for one?', 'Buongiorno!', 'Pizza is on the specials board.'], '#8c1d2f');
    person('chef', 'Chef Luca', 'Chef', 'chef', 1.5, 7.3, Math.PI, 22, 'bartender', ['The pasta is fresh today!', 'Order up!', 'More garlic!'], '#f5f5f5');
    person('diner', 'Mr. Okafor', 'Diner', 'diner', -6, -1.4, 0, 23, 'idle', ['The steak is wonderful.', 'Try the tiramisu.']);
    spot('order', 'Press E — Order food', 0, 4.4, 3.6);
  } else if (kind === 'fastfood') {
    music = 'calm';
    hemi = 0.55;
    counter(12, 0, 5.8, '#a02323', '#f1f1f1');
    for (let i = 0; i < 4; i++) box(2.4, 1.3, 0.08, new THREE.MeshBasicMaterial({ color: ['#facc15', '#f97316', '#ef4444', '#facc15'][i] }), -4.5 + i * 3, 3.2, D / 2 - 0.15);
    neon(name, 0, 4.4, D / 2 - 0.2, 4.8);
    for (const [tx, tz] of [[-7, -3], [-3, -3], [3, -3], [7, -3], [-7, 1], [7, 1]]) {
      box(1.4, 0.07, 1.4, std('#f1f1f1', 0.4), tx, 1.0, tz, true);
      cyl(0.08, 0.08, 1.0, std('#555555'), tx, 0.5, tz, 6);
      for (const sx of [-1, 1]) cyl(0.25, 0.25, 0.06, std('#ef4444', 0.5), tx + sx * 0.9, 0.7, tz, 10);
    }
    light(-4, 3.8, 0, '#fff1d0', 16, 13);
    light(4, 3.8, 0, '#fff1d0', 16, 13);
    person('cashier', 'Jess', 'Cashier', 'cashier', 0, 7.0, Math.PI, 31, 'bartender', ['Welcome to Burger Barn!', 'Meal deal?', 'Would you like fries with that?'], '#a02323');
    person('kid', 'Little Sam', 'Kid', 'kid', -6.5, -1.8, 0, 32, 'sway', ['I want chips!', 'Look, a dinosaur nugget.']);
    spot('order', 'Press E — Order at the counter', 0, 4.0, 3.6);
  } else if (kind === 'store') {
    hemi = 0.7;
    for (const x of [-6, -2, 2]) {
      box(3.2, 1.8, 0.7, std('#c8c4b8', 0.6), x, 0.9, -1, true);
      for (let i = 0; i < 6; i++) box(0.4, 0.4, 0.4, std(['#ef4444', '#3b82f6', '#facc15', '#22c55e', '#f97316', '#a855f7'][(i + Math.abs(x)) % 6]), x - 1.2 + i * 0.5, 2.0, -1);
      box(3.2, 1.8, 0.7, std('#c8c4b8', 0.6), x, 0.9, 2.5, true);
    }
    box(W - 2, 2.6, 0.9, std('#9fb4c4', 0.15, 0.4), 0, 1.3, D / 2 - 0.6, true); // fridges
    counter(5, 7, -4.5, '#4b5563', '#d1d5db');
    neon(name, 0, 4.2, D / 2 - 0.2, 4.6);
    light(-3, 3.8, 0, '#ffffff', 22, 14);
    light(5, 3.8, -3, '#ffffff', 18, 12);
    person('cashier', 'Ahmed', 'Cashier', 'cashier', 8.8, -4.6, -Math.PI / 2, 41, 'idle', ['Open all hours!', 'Need a bag?', 'Energy drinks are on offer.'], '#16a34a');
    person('shopper', 'Linda', 'Shopper', 'shopper', -2, 0.8, Math.PI / 2, 42, 'sway', ['Where do they keep the oat milk?', 'Hm, so many cereals.']);
    spot('order', 'Press E — Shop', 5.8, -3.2, 3.2);
  } else if (kind === 'clinic') {
    music = 'calm';
    hemi = 0.7;
    counter(6, -5, -3.5, '#8aa0b2', '#f1f5f9');
    for (let i = 0; i < 5; i++) box(0.9, 0.5, 0.7, std('#2563eb', 0.6), 3 + i * 1.1, 0.35, -5.5, true);
    box(2.2, 0.8, 1.0, std('#f1f5f9', 0.5), 7.5, 0.5, 4.5, true); // exam bed
    box(0.5, 0.2, 0.9, std('#cbd5e1', 0.5), 6.6, 1.0, 4.5);
    box(0.08, 0.5, 0.5, new THREE.MeshBasicMaterial({ color: '#ef4444' }), W / 2 - 0.1, 3.4, 0);
    box(0.08, 0.5, 0.15, new THREE.MeshBasicMaterial({ color: '#ef4444' }), W / 2 - 0.1, 3.4, 0);
    neon(name, 0, 4.2, D / 2 - 0.2, 4.8);
    plant(-10, 6);
    light(-3, 3.8, 0, '#ffffff', 24, 14);
    light(6, 3.8, 3, '#e8f4ff', 18, 12);
    person('receptionist', 'Nurse Kaur', 'Receptionist', 'receptionist', -5, -2.2, 0, 51, 'idle', ['Take a seat, the doctor is nearly ready.', 'Drink plenty of water.'], '#2563eb');
    person('doctor', 'Dr. Reyes', 'Doctor', 'doctor', 6.0, 4.4, Math.PI / 2, 52, 'idle', ['Burning the candle at both ends?', 'Sleep, food and water: boring but it works.'], '#f5f5f5');
    spot('order', 'Press E — See the clinic', -2.4, -1.6, 3.6);
  } else if (kind === 'hotel') {
    music = 'calm';
    hemi = 0.4;
    box(10, 0.04, 6, std('#7a1f3a', 0.9), 0, 0.03, 0); // rug
    counter(8, 0, 5.6, '#2a1a30', '#d6b66a');
    for (const [sx, sz] of [[-6, -2], [6, -2]]) {
      box(2.6, 0.5, 1.0, std('#5b2c6f', 0.7), sx, 0.3, sz, true);
      box(2.6, 0.9, 0.25, std('#5b2c6f', 0.7), sx, 0.75, sz + 0.55);
    }
    box(2.6, 3.0, 0.3, std('#9aa0a8', 0.2, 0.8), 8.0, 1.5, D / 2 - 0.2); // elevator
    box(0.9, 2.8, 0.05, new THREE.MeshBasicMaterial({ color: '#cbd5e1' }), 7.4, 1.5, D / 2 - 0.4);
    box(0.9, 2.8, 0.05, new THREE.MeshBasicMaterial({ color: '#cbd5e1' }), 8.6, 1.5, D / 2 - 0.4);
    neon(name, 0, 4.3, D / 2 - 0.2, 5.0);
    plant(-10, -6);
    plant(10, -6);
    // chandelier
    const ch = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), new THREE.MeshBasicMaterial({ color: '#ffe9b0' }));
    ch.position.set(0, H - 1.2, 0);
    group.add(ch);
    light(0, H - 1.4, 0, '#ffe2a0', 26, 16);
    light(0, 3.4, 5, '#ffd080', 14, 10);
    person('concierge', 'Henri', 'Concierge', 'concierge', 0, 6.9, Math.PI, 61, 'bartender', ['Welcome to the Grand.', 'Your suite is ready, sir.', 'Breakfast is until ten.'], '#2a1a30');
    spot('order', 'Press E — Reception', 0, 4.0, 3.6);
  } else if (kind === 'home') {
    music = 'calm';
    hemi = 0.62;
    const rich = /Villa|Estate|House/.test(tier);
    const glass = new THREE.MeshBasicMaterial({ color: '#a9d4f0' });
    // windows on the back wall
    for (const wx of [-6.5, 0, 6.5]) {
      box(3.2, 2.2, 0.1, glass, wx, 2.5, D / 2 - 0.05);
      box(3.4, 0.12, 0.2, std('#f1ece0'), wx, 1.35, D / 2 - 0.1);
    }
    // kitchen along the back-left
    counter(8.4, -6.4, 6.3, '#e8e4dc', '#4a4a4a');
    box(1.3, 2.3, 1.2, std('#f4f4f4', 0.3, 0.3), -11.0 + 1.0, 1.15, 6.2, true); // fridge
    box(0.06, 0.8, 0.06, std('#999999'), -9.65, 1.3, 5.55);
    spot('fridge', 'Press E — Open the fridge (free meal)', -9.8, 4.9, 2.2);
    box(2.2, 0.1, 0.9, new THREE.MeshBasicMaterial({ color: '#2a2f38' }), -6.4, 1.2, 6.3); // hob
    // dining set
    table(-5.5, 1.8, 1.15, 4, '#cdb88f');
    // living area: rug, sofa, coffee table, TV
    box(9.5, 0.04, 6.4, std(level >= 3 ? '#7a1f3a' : '#3a4a6a', 0.9), 6, 0.03, 0.8);
    box(4.6, 0.55, 1.5, std('#6a7aa0', 0.8), 6, 0.3, 0.9, true);
    box(4.6, 0.95, 0.35, std('#5a6a90', 0.8), 6, 0.78, 0.15);
    box(0.4, 0.8, 1.5, std('#5a6a90', 0.8), 3.9, 0.4, 0.9);
    box(0.4, 0.8, 1.5, std('#5a6a90', 0.8), 8.1, 0.4, 0.9);
    box(2.2, 0.4, 1.0, std('#5a4330', 0.5), 6, 0.2, 3.1, true);
    box(5.0, 2.6, 0.18, std('#111111', 0.3), 6, 2.1, D / 2 - 0.15);
    box(4.6, 2.2, 0.05, new THREE.MeshBasicMaterial({ color: '#2a4a7a' }), 6, 2.1, D / 2 - 0.27);
    box(5.4, 0.5, 0.5, std('#4a3a2a', 0.6), 6, 0.45, D / 2 - 0.4, true);
    spot('sofa', 'Press E — Relax on the sofa', 6, -0.7, 2.4);
    // bedroom corner
    box(2.6, 0.55, 3.6, std('#e8e4f0', 0.8), -9, 0.3, -2.4, true);
    box(0.25, 1.4, 3.8, std('#6a4a2a', 0.6), -10.4, 0.7, -2.4);
    box(0.9, 0.2, 0.7, std('#ffffff', 0.9), -9.7, 0.7, -3.2);
    box(0.9, 0.2, 0.7, std('#ffffff', 0.9), -9.7, 0.7, -1.6);
    box(0.7, 0.6, 0.7, std('#5a4330', 0.6), -10.2, 0.3, -4.5);
    box(3.0, 3.2, 0.9, std('#7a5a3a', 0.6), -9, 1.6, -7.0, true); // wardrobe
    spot('bed', 'Press E — Sleep in your bed', -7.3, -2.4, 2.2);
    plant(10, -6);
    plant(-10.4, 4.0);
    lamp(-4, 0.4);
    lamp(6, 3.0);
    light(-4, 3.9, 1, '#ffe8c0', 18, 14);
    light(6, 3.9, 2.5, '#ffe2b0', 20, 14);
    light(-8, 3.5, 5, '#fff0d0', 12, 10);
    if (rich || level >= 1) {
      const art = ['#c0392b', '#2471a3', '#d4ac0d', '#1e8449'];
      for (let i = 0; i < 3; i++) {
        box(1.6, 1.2, 0.08, std('#2a1a10', 0.5), -4 + i * 3.4, 3.3, D / 2 - 0.1);
        box(1.35, 0.95, 0.06, std(art[(i + level) % 4], 0.7), -4 + i * 3.4, 3.3, D / 2 - 0.16);
      }
      plant(10.2, 3.0);
    }
    if (level >= 2) {
      // bar + bookshelf
      counter(5, 8.6, -6.1, '#2a1a10', '#b08a4a');
      for (let i = 0; i < 3; i++) cyl(0.26, 0.2, 0.08, std('#a02323', 0.5), 6.9 + i * 1.7, 0.82, -5.0);
      box(0.4, 3.4, 5.4, std('#4a3320', 0.7), W / 2 - 0.4, 1.8, 2.6, true);
      const books = ['#c0392b', '#2471a3', '#d4ac0d', '#1e8449', '#8e44ad', '#e67e22'];
      for (let i = 0; i < 18; i++) box(0.3, 0.5, 0.18, std(books[i % 6], 0.8), W / 2 - 0.7, 0.9 + (i % 4) * 0.7, 0.2 + (i % 9) * 0.55);
    }
    if (level >= 3 || /Estate/.test(tier)) {
      // grand piano + fireplace + chandelier
      box(2.6, 0.9, 1.8, std('#0d0d0d', 0.25, 0.3), 1.6, 0.9, 4.4, true);
      box(2.6, 0.1, 1.8, std('#0d0d0d', 0.25, 0.3), 1.6, 1.4, 4.4);
      for (const lx of [-0.9, 0.9]) cyl(0.06, 0.06, 0.9, std('#0d0d0d'), 1.6 + lx, 0.45, 5.1, 6);
      box(3.4, 2.6, 0.7, std('#cfc7b8', 0.7), 0.6, 1.3, -D / 2 + 0.6, false);
      box(2.2, 1.2, 0.2, new THREE.MeshBasicMaterial({ color: '#ff7a1a' }), 0.6, 0.9, -D / 2 + 0.98);
      light(0.6, 1.2, -6.2, '#ff8a3a', 10, 8);
      const ch = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 10), new THREE.MeshBasicMaterial({ color: '#ffe9b0' }));
      ch.position.set(0, H - 1.0, 0);
      group.add(ch);
      light(0, H - 1.2, 0, '#ffe2a0', 22, 16);
    }
    spot('deal', 'Press E — Homes: buy, rent or move in', 0, -2.0, 1.6);
  } else {
    // jail / police station
    hemi = 0.55;
    box(W, 1.2, 0.3, std('#374151', 0.6), 0, 0.6, -1.5, true); // dividing wall to cells
    counter(6, -5, -5, '#374151', '#9ca3af');
    box(0.08, 0.6, 0.5, new THREE.MeshBasicMaterial({ color: '#2563eb' }), W / 2 - 0.1, 3.6, -3);
    neon(name, 0, 4.1, -D / 2 + 0.2, 4.8, 0);
    // three cells along the back
    const bars = std('#2b2f36', 0.4, 0.8);
    for (let c = 0; c < 3; c++) {
      const cx = -7.2 + c * 7.2;
      for (let i = 0; i <= 12; i++) box(0.06, 3.4, 0.06, bars, cx - 3 + i * 0.5, 1.7, 3.0);
      box(6.2, 0.08, 0.08, bars, cx, 3.4, 3.0);
      box(0.08, 3.4, 4.6, std('#4b5563', 0.8), cx - 3.1, 1.7, 5.3);
      box(2.0, 0.5, 0.9, std('#9ca3af', 0.7), cx - 2.0, 0.55, 6.9, true); // bunk
      box(2.0, 0.12, 0.9, std('#6b7280', 0.9), cx - 2.0, 1.4, 6.9);
      box(0.6, 0.6, 0.5, std('#e5e7eb', 0.4), cx + 2.2, 0.3, 7.4, true); // toilet
    }
    box(W, 0.1, 0.1, bars, 0, 3.4, 3.0);
    light(-4, 3.9, -4, '#dbeafe', 20, 13);
    light(4, 3.9, 5, '#cfe0ff', 22, 14);
    light(-7.2, 3.9, 5.6, '#e2e8f0', 14, 9);
    person('sergeant', 'Sgt. Brooks', 'Desk Sergeant', 'sergeant', -5, -6.2, 0, 71, 'idle', ['Keep it civil.', 'Fines are paid at the desk.', 'Drive sober, folks.'], '#1e3a8a');
    person('guard', 'Officer Hale', 'Prison Guard', 'guard', 0, 1.0, Math.PI, 72, 'idle', ['Quiet in there.', 'Lights out soon.', 'Behave and you will be out soon.'], '#1e3a8a');
    spot('desk', 'Press E — Desk Sergeant', -3.4, -3.6, 3.0);
    spot('bunk', 'Press E — Lie on the bunk', -9.0, 5.8, 2.4);
  }

  exitSpot();

  const mg = 0.7;
  const bounds = { minX: origin.x - W / 2 + mg, maxX: origin.x + W / 2 - mg, minZ: origin.z - D / 2 + 0.4, maxZ: origin.z + D / 2 - mg };
  const def: InteriorDef = {
    id,
    name,
    kind,
    group,
    origin,
    bounds,
    spawn: new THREE.Vector3(origin.x, 0.02, origin.z - D / 2 + 1.6),
    exitPos: new THREE.Vector3(origin.x, 0.02, origin.z - D / 2 + 0.5),
    colliders,
    npcs,
    spots,
    hemi,
    music,
  };
  if (kind === 'jail') def.cell = { minX: origin.x - 9.8, maxX: origin.x - 4.6, minZ: origin.z + 3.4, maxZ: origin.z + 7.3 };
  return def;
}
