import type { Uniform } from './humans';
import * as THREE from 'three';
import { Solids } from './solids';

export interface Person {
  group: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  body?: THREE.Object3D;
  head?: THREE.Object3D;
}

export interface InteriorNpc {
  /** Not here today. */
  away?: boolean;
  id: string;
  name: string;
  role: string;
  dialogue: string; // key into dialogue.ts
  person: Person;
  anim: 'bartender' | 'idle' | 'sway' | 'play';
  phase: number;
  chatter: string[];
  chatterAt: number;
  /** Floating overhead nameplate sprite (highlighted with a gold star when active for a lore quest). */
  badge?: THREE.Sprite;
  /** Moved by something else: only the talking is done here. */
  live?: boolean;
  badgeQuest?: boolean;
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
  /** Big halls list what you can bump into themselves. */
  hard?: THREE.Box3[];
  /** Per-room tight collision and walkable surface lookup (isolated from outdoor world). */
  solids: Solids;
  npcs: InteriorNpc[];
  spots: InteriorSpot[];
  hemi: number;
  music: 'pub' | 'calm' | null;
  /** People with a part to play (jurors). */
  cast: Person[];
  /** Whatever moves in here without being told to. */
  tick?: (dt: number, t: number, hour: number) => void;
  /** Things that are only there once somebody has paid for them. */
  extras?: Record<string, THREE.Object3D[]>;
}

type MkPerson = (idx: number, wear?: Uniform) => Person;

const W = 22; // room width (x): -11 .. +11
const D = 16; // room depth (z): -8 .. +8
const H = 5.2;

function makeCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeatX !== 1 || repeatY !== 1) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
  }
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeNameBadgeTexture(name: string, role: string, quest: boolean): THREE.CanvasTexture | null {
  return makeCanvasTex(384, 96, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const r = 22;
    ctx.beginPath();
    ctx.moveTo(r + 6, 8);
    ctx.lineTo(w - r - 6, 8);
    ctx.quadraticCurveTo(w - 6, 8, w - 6, r + 8);
    ctx.lineTo(w - 6, h - r - 8);
    ctx.quadraticCurveTo(w - 6, h - 8, w - r - 6, h - 8);
    ctx.lineTo(r + 6, h - 8);
    ctx.quadraticCurveTo(6, h - 8, 6, h - r - 8);
    ctx.lineTo(6, r + 8);
    ctx.quadraticCurveTo(6, 8, r + 6, 8);
    ctx.closePath();
    ctx.fillStyle = quest ? 'rgba(28, 22, 8, 0.92)' : 'rgba(10, 18, 34, 0.84)';
    ctx.fill();
    ctx.lineWidth = quest ? 4 : 2.5;
    ctx.strokeStyle = quest ? '#fbbf24' : 'rgba(56, 189, 248, 0.72)';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = quest ? '#fde68a' : '#f8fafc';
    ctx.font = 'bold 31px system-ui, -apple-system, sans-serif';
    ctx.fillText(quest ? `★ ${name}` : name, w / 2, 36);
    ctx.fillStyle = quest ? '#fbbf24' : '#94a3b8';
    ctx.font = '600 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(quest ? `LORE QUEST · ${role.toUpperCase()}` : role.toUpperCase(), w / 2, 68);
  });
}

function makeBadgeSprite(name: string, role: string, quest = false): THREE.Sprite | undefined {
  const tex = makeNameBadgeTexture(name, role, quest);
  if (!tex) return undefined;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: true });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(2.05, 0.52, 1);
  sp.position.set(0, 2.22, 0);
  sp.userData.solid = false;
  return sp;
}

/** Update floating NPC badges inside an interior so the active lore quest target stands out immediately. */
export function refreshInteriorBadges(def: InteriorDef, questWho: string | null): void {
  for (const n of def.npcs) {
    const want = !!questWho && n.dialogue === questWho;
    if (n.badgeQuest === want) continue;
    n.badgeQuest = want;
    if (!n.badge) continue;
    const tex = makeNameBadgeTexture(n.name, n.role, want);
    if (!tex) continue;
    const mat = n.badge.material as THREE.SpriteMaterial;
    mat.map?.dispose();
    mat.map = tex;
    mat.needsUpdate = true;
    n.badge.scale.set(want ? 2.4 : 2.05, want ? 0.6 : 0.52, 1);
  }
}

function makeStoreSignTex(title: string, sub: string, bg: string, accent: string): THREE.CanvasTexture | null {
  return makeCanvasTex(512, 128, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, w, 12);
    ctx.fillRect(0, h - 8, w, 8);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 40px system-ui, -apple-system, sans-serif';
    ctx.fillText(title, w / 2, 54);
    ctx.fillStyle = accent;
    ctx.font = '700 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(sub, w / 2, 96);
  });
}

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
  const solids = new Solids();
  const npcs: InteriorNpc[] = [];
  const spots: InteriorSpot[] = [];
  const accentC = new THREE.Color(accent);

  const std = (color: string, rough = 0.7, metal = 0.05, emissive?: string, ei = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive: emissive ?? '#000000', emissiveIntensity: ei });

  const registerBoxSolid = (w: number, h: number, d: number, x: number, y: number, z: number): void => {
    const y0 = Math.max(0, y - h / 2);
    const y1 = y + h / 2;
    colliders.push(
      new THREE.Box3(
        new THREE.Vector3(origin.x + x - w / 2, y0, origin.z + z - d / 2),
        new THREE.Vector3(origin.x + x + w / 2, y1, origin.z + z + d / 2)
      )
    );
    solids.box(origin.x + x, origin.z + z, w, d, y0, y1);
  };

  const registerCylSolid = (r: number, h: number, x: number, y: number, z: number): void => {
    const y0 = Math.max(0, y - h / 2);
    const y1 = y + h / 2;
    colliders.push(
      new THREE.Box3(
        new THREE.Vector3(origin.x + x - r, y0, origin.z + z - r),
        new THREE.Vector3(origin.x + x + r, y1, origin.z + z + r)
      )
    );
    solids.cyl(origin.x + x, origin.z + z, r, y0, y1);
  };

  const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, collide = false): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = false;
    m.userData.solid = collide;
    group.add(m);
    if (collide) registerBoxSolid(w, h, d, x, y, z);
    return m;
  };

  const cyl = (rt: number, rb: number, h: number, mat: THREE.Material, x: number, y: number, z: number, seg = 12, collide = false): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
    m.position.set(x, y, z);
    m.userData.solid = collide;
    group.add(m);
    if (collide) registerCylSolid(Math.max(rt, rb), h, x, y, z);
    return m;
  };

  const light = (x: number, y: number, z: number, color: string, intensity: number, dist: number): void => {
    const l = new THREE.PointLight(color, intensity * 1.9, dist * 1.25, 1.4);
    l.position.set(x, y, z);
    group.add(l);
  };

  const person = (
    pid: string,
    pname: string,
    role: string,
    dialogue: string,
    x: number,
    z: number,
    yaw: number,
    idx: number,
    anim: InteriorNpc['anim'],
    chatter: string[],
    tint?: string
  ): void => {
    const p = mk(idx);
    p.group.position.set(x, 0.02, z);
    p.group.rotation.y = yaw;
    if (tint) {
      const apron = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.5, 0.02), std(tint, 0.6));
      apron.position.set(0, 0.98, 0.135);
      p.group.add(apron);
    }
    const badge = makeBadgeSprite(pname, role, false);
    if (badge) p.group.add(badge);
    group.add(p.group);
    registerCylSolid(0.36, 1.9, x, 0.95, z);
    npcs.push({ id: pid, name: pname, role, dialogue, person: p, anim, phase: idx * 1.3, chatter, chatterAt: 4 + idx * 1.7, badge, badgeQuest: false });
  };

  const spot = (sid: string, label: string, x: number, z: number, r: number): void => {
    spots.push({ id: sid, label, pos: new THREE.Vector3(origin.x + x, 0, origin.z + z), radius: r });
  };

  // ----- Shell: floor, walls, ceiling, door -----
  const wood = makeCanvasTex(256, 256, (g) => {
    for (let i = 0; i < 8; i++) {
      const v = 70 + ((i * 37) % 30);
      g.fillStyle = `rgb(${v + 28},${v - 6},${v - 28})`;
      g.fillRect(0, i * 32, 256, 31);
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.fillRect(0, i * 32 + 30, 256, 2);
      g.fillRect(((i * 91) % 220) + 8, i * 32, 2, 31);
    }
  }, W / 6, D / 6);

  const retailTile = kind === 'store' || kind === 'clinic' || kind === 'fastfood'
    ? makeCanvasTex(256, 256, (g) => {
        const baseA = kind === 'clinic' ? '#dce5ec' : kind === 'fastfood' ? '#e7dfd3' : '#e8e4da';
        const baseB = kind === 'clinic' ? '#d1dce6' : kind === 'fastfood' ? '#dcd2c4' : '#ded9cd';
        g.fillStyle = baseA;
        g.fillRect(0, 0, 256, 256);
        g.fillStyle = baseB;
        g.fillRect(0, 0, 128, 128);
        g.fillRect(128, 128, 128, 128);
        // Subtle terrazzo speckles for modern retail realism
        for (let i = 0; i < 90; i++) {
          const sx = (i * 73) % 256;
          const sy = (i * 131) % 256;
          g.fillStyle = i % 3 === 0 ? 'rgba(90,98,108,0.12)' : 'rgba(255,255,255,0.28)';
          g.fillRect(sx, sy, 3, 3);
        }
        g.strokeStyle = 'rgba(100, 110, 122, 0.25)';
        g.lineWidth = 3;
        g.strokeRect(1.5, 1.5, 125, 125);
        g.strokeRect(129.5, 1.5, 125, 125);
        g.strokeRect(1.5, 129.5, 125, 125);
        g.strokeRect(129.5, 129.5, 125, 125);
      }, W / 2.2, D / 2.2)
    : null;

  const jailTile = kind === 'jail'
    ? makeCanvasTex(256, 256, (g) => {
        g.fillStyle = '#686e78';
        g.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 140; i++) {
          g.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.07)';
          g.fillRect((i * 59) % 252, (i * 97) % 252, 6, 4);
        }
        g.strokeStyle = 'rgba(30, 35, 44, 0.26)';
        g.lineWidth = 2;
        g.strokeRect(1, 1, 126, 126);
        g.strokeRect(129, 1, 126, 126);
        g.strokeRect(1, 129, 126, 126);
        g.strokeRect(129, 129, 126, 126);
      }, W / 2.5, D / 2.5)
    : null;

  const floorColor =
    kind === 'cityhall' ? '#d9d3c6' :
    kind === 'debate' ? '#171a24' :
    kind === 'interview' ? '#4a4f55' :
    kind === 'boardroom' ? '#4d5560' :
    undefined;

  const floorMat = retailTile
    ? new THREE.MeshStandardMaterial({ map: retailTile, roughness: 0.28, metalness: 0.05 })
    : jailTile
      ? new THREE.MeshStandardMaterial({ map: jailTile, roughness: 0.62, metalness: 0.06 })
      : floorColor
        ? std(floorColor, 0.45, 0.05)
        : wood
          ? new THREE.MeshStandardMaterial({ map: wood, roughness: 0.55, metalness: 0.08 })
          : std('#6e4c32', 0.6);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.userData.solid = false;
  group.add(floor);

  const wallColor =
    kind === 'pub' ? '#7a3b2e' :
    kind === 'restaurant' ? '#8a5a3c' :
    kind === 'fastfood' ? '#d9a452' :
    kind === 'clinic' ? '#edf3f7' :
    kind === 'store' ? '#f3f1ea' :
    kind === 'hotel' ? '#4b3a5a' :
    kind === 'home' ? '#dfd8ca' :
    kind === 'court' ? '#cdbfa4' :
    kind === 'cityhall' ? '#ddd6c6' :
    kind === 'debate' ? '#10131f' :
    kind === 'interview' ? '#59636b' :
    kind === 'boardroom' ? '#c9c6bf' :
    '#9aa2ad';

  const wallMat = std(wallColor, 0.88);
  box(W + 0.8, H, 0.4, wallMat, 0, H / 2, D / 2 + 0.2, true); // back
  box(0.4, H, D, wallMat, -W / 2 - 0.2, H / 2, 0, true); // left
  box(0.4, H, D, wallMat, W / 2 + 0.2, H / 2, 0, true); // right
  // front wall with a doorway
  box(W / 2 - 1.4 + 0.4, H, 0.4, wallMat, -(W / 4 + 0.7) - 0.2, H / 2, -D / 2 - 0.2, true);
  box(W / 2 - 1.4 + 0.4, H, 0.4, wallMat, W / 4 + 0.7 + 0.2, H / 2, -D / 2 - 0.2, true);
  box(2.8, H - 3.2, 0.4, wallMat, 0, 3.2 + (H - 3.2) / 2, -D / 2 - 0.2);

  const brightCeiling = kind === 'store' || kind === 'clinic' || kind === 'jail' || kind === 'cityhall' || kind === 'fastfood';
  box(W + 0.8, 0.3, D + 0.8, std(brightCeiling ? '#dfe4ea' : '#1c1410', 0.88), 0, H + 0.15, 0);

  // glowing doorway (street light outside) + interior frame + EXIT sign
  box(2.6, 3.2, 0.1, new THREE.MeshBasicMaterial({ color: '#ffd9a0' }), 0, 1.6, -D / 2 - 0.45);
  const frameCol = brightCeiling ? '#334155' : '#2a1a10';
  for (const sx of [-1.45, 1.45]) box(0.18, 3.3, 0.5, std(frameCol, 0.5), sx, 1.65, -D / 2);
  box(3.1, 0.18, 0.5, std(frameCol, 0.5), 0, 3.3, -D / 2);
  if (!['court', 'interview', 'debate'].includes(kind)) {
    box(0.92, 0.28, 0.1, std('#1e293b', 0.4), 0, 3.58, -D / 2 + 0.08);
    box(0.76, 0.16, 0.05, new THREE.MeshBasicMaterial({ color: '#22c55e' }), 0, 3.58, -D / 2 + 0.14);
  }

  // Wainscot / baseboard skirting for architectural finish
  if (kind === 'store' || kind === 'clinic' || kind === 'jail') {
    const skirt = std(kind === 'jail' ? '#374151' : kind === 'clinic' ? '#94a3b8' : '#26303d', 0.55);
    box(W, 0.18, 0.06, skirt, 0, 0.09, D / 2 - 0.03);
    box(0.06, 0.18, D, skirt, -W / 2 + 0.03, 0.09, 0);
    box(0.06, 0.18, D, skirt, W / 2 - 0.03, 0.09, 0);
  } else if (kind !== 'home') {
    const panel = std('#2d1a12', 0.6);
    box(W, 1.1, 0.12, panel, 0, 0.55, D / 2 - 0.06);
    box(0.12, 1.1, D, panel, -W / 2 + 0.06, 0.55, 0);
    box(0.12, 1.1, D, panel, W / 2 - 0.06, 0.55, 0);
  }

  // Ceiling treatment tailored per venue (clean LED troffers for retail/clinic/precinct, timber beams for warm venues)
  if (kind === 'store' || kind === 'clinic' || kind === 'jail' || kind === 'fastfood') {
    const trofferCol = kind === 'jail' ? '#dbeafe' : '#ffffff';
    for (const lx of [-6.5, 0, 6.5]) {
      for (const lz of [-3.6, 2.8]) {
        box(2.4, 0.08, 0.95, std('#94a3b8', 0.4, 0.4), lx, H - 0.04, lz);
        box(2.15, 0.05, 0.72, new THREE.MeshBasicMaterial({ color: trofferCol }), lx, H - 0.07, lz);
      }
    }
  } else {
    for (let i = -3; i <= 3; i++) box(0.3, 0.3, D, std('#241810', 0.8), i * 3.2, H - 0.15, 0);
  }

  // Properly oriented round tables + chairs (every chair rotated around the table with solid colliders!)
  const table = (x: number, z: number, r = 0.8, chairs = 3, cloth?: string): void => {
    const top = std(cloth ?? '#6a4325', 0.48);
    cyl(r, r, 0.07, top, x, 1.0, z, 18);
    cyl(0.07, 0.12, 0.94, std('#2a1a10', 0.5), x, 0.49, z, 8);
    cyl(0.36, 0.38, 0.04, std('#221810', 0.5, 0.3), x, 0.02, z, 14);
    registerCylSolid(r, 1.04, x, 0.52, z);

    const chairWood = std('#4a2f1a', 0.58);
    const legWood = std('#2a1a10', 0.55);
    for (let i = 0; i < chairs; i++) {
      const a = (i / chairs) * Math.PI * 2 + 0.6;
      const cx = x + Math.cos(a) * (r + 0.58);
      const cz = z + Math.sin(a) * (r + 0.58);
      const cg = new THREE.Group();
      cg.position.set(cx, 0, cz);
      // Face inward toward table center so backrest sits cleanly on the outer side (-Z local)
      cg.rotation.y = Math.atan2(x - cx, z - cz);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.07, 0.54), chairWood);
      seat.position.set(0, 0.58, 0);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.56, 0.06), chairWood);
      back.position.set(0, 0.88, -0.24);
      cg.add(seat, back);
      for (const [lx, lz] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.58, 0.055), legWood);
        leg.position.set(lx, 0.29, lz);
        cg.add(leg);
      }
      group.add(cg);
      registerCylSolid(0.34, 1.16, cx, 0.58, cz);
    }
  };

  const counter = (w: number, x: number, z: number, col = '#3a2416', topCol = '#8a6a3a', d = 1.1): void => {
    box(w, 1.05, d, std(col, 0.5), x, 0.525, z, true);
    box(w + 0.24, 0.12, d + 0.24, std(topCol, 0.25, 0.45), x, 1.11, z, true);
    box(w + 0.04, 0.1, d + 0.04, std('#1f1a16', 0.7), x, 0.05, z);
  };

  const plant = (x: number, z: number): void => {
    cyl(0.35, 0.28, 0.52, std('#7a4a2a', 0.72), x, 0.26, z, 12, true);
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), std('#2f7a3a', 0.8));
    l.position.set(x, 0.98, z);
    group.add(l);
    const l2 = new THREE.Mesh(new THREE.SphereGeometry(0.38, 8, 6), std('#3b8f48', 0.8));
    l2.position.set(x + 0.15, 1.28, z - 0.1);
    group.add(l2);
    registerCylSolid(0.42, 1.35, x, 0.68, z);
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
    box(span + 0.6, 0.06, 0.5, std('#2a1a10'), x0 + span / 2, y, z + 0.06);
  };

  const neon = (text: string, x: number, y: number, z: number, w = 5, rotY = Math.PI): void => {
    if (!sign) return;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.32), new THREE.MeshBasicMaterial({ map: sign, toneMapped: false }));
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    group.add(m);
    box(w + 0.14, w * 0.32 + 0.14, 0.19, std('#0b0f18', 0.5), x, y, z + (rotY ? 0.1 : -0.1)); // the case it is mounted in
    void text;
  };

  const exitSpot = (): void => spot('exit', 'Press E — Leave', 0, -D / 2 + 1.4, 2.4);

  /** Fold someone into a chair. */
  const sit = (q: Person): void => {
    for (const l of [q.leftLeg, q.rightLeg]) { l.rotation.x = -1.5; const k = l.userData.lower as THREE.Object3D | undefined; if (k) k.rotation.x = 1.5; }
    for (const a of [q.leftArm, q.rightArm]) { a.rotation.x = -0.45; const e = a.userData.lower as THREE.Object3D | undefined; if (e) e.rotation.x = -0.75; }
  };
  const cast: Person[] = [];

  // ----- Per-kind furnishing -----
  let music: InteriorDef['music'] = null;
  let hemi = 0.55;

  if (kind === 'pub') {
    music = 'pub';
    hemi = 0.54;
    // Main mahogany bar + brass footrail
    counter(14.6, 0, 5.4, '#3a2214', '#9c7138', 1.1);
    const brass = std('#d4a84f', 0.22, 0.85);
    box(14.4, 0.06, 0.06, brass, 0, 0.22, 4.72);
    for (let i = 0; i < 6; i++) box(0.05, 0.05, 0.16, brass, -7 + i * 2.8, 0.22, 4.79);
    // Bar stools — center gap at x = 0 stays open so players walk straight up to Marco!
    for (const sx of [-5.7, -3.8, -1.9, 1.9, 3.8, 5.7]) {
      cyl(0.28, 0.24, 0.09, std('#a02323', 0.45), sx, 0.78, 4.15, 12);
      cyl(0.045, 0.055, 0.74, std('#222222', 0.4, 0.6), sx, 0.37, 4.15, 8);
      cyl(0.24, 0.26, 0.04, std('#222222', 0.4, 0.6), sx, 0.02, 4.15, 10);
      registerCylSolid(0.3, 0.84, sx, 0.42, 4.15);
    }
    // Draft beer tap towers positioned to either side of Marco (never blocking his face!)
    for (const tx of [-2.6, -1.45, 1.45, 2.6]) {
      cyl(0.05, 0.06, 0.42, brass, tx, 1.38, 5.25, 8);
      box(0.06, 0.16, 0.04, std('#1f1a16', 0.4), tx, 1.62, 5.18);
    }
    // Warm mirror back-bar + lit liquor shelves
    box(14.6, 2.8, 0.15, std('#3b2a22', 0.25, 0.65), 0, 2.35, D / 2 - 0.1);
    box(14.0, 0.06, 0.06, new THREE.MeshBasicMaterial({ color: '#ffcf86' }), 0, 1.54, D / 2 - 0.2);
    box(14.0, 0.06, 0.06, new THREE.MeshBasicMaterial({ color: '#ffcf86' }), 0, 2.29, D / 2 - 0.2);
    shelfBottles(1.6, 18, D / 2 - 0.48, -6.2, 12.4);
    shelfBottles(2.35, 18, D / 2 - 0.48, -6.2, 12.4);
    shelfBottles(3.1, 18, D / 2 - 0.48, -6.2, 12.4);
    // Lore detail: the unclaimed vintage umbrella leaning right behind the bar beside Marco!
    const umb = cyl(0.035, 0.055, 1.02, std('#111827', 0.4, 0.3), 1.05, 0.54, 7.1, 8);
    umb.rotation.z = -0.18;
    cyl(0.03, 0.03, 0.18, brass, 1.15, 1.05, 7.1, 8);

    neon(name, 0, 4.2, D / 2 - 0.2, 5.2);
    // Tables with properly rotated chairs & warm table lanterns
    for (const [tx, tz, tr, tc] of [[-6, -3.2, 0.8, 3], [6, -3.5, 0.8, 3], [-6.5, 1.0, 0.8, 3], [2.4, -0.6, 0.7, 2]] as const) {
      table(tx, tz, tr, tc);
      cyl(0.045, 0.045, 0.16, std('#ffd9a0', 0.3, 0, '#ffae52', 1.4), tx, 1.12, tz, 8);
    }
    // Tufted red leather booths
    for (const bz of [1.5, 4.6]) {
      box(1.1, 0.52, 2.4, std('#7a1f1f', 0.65), -W / 2 + 0.9, 0.26, bz, true);
      box(0.28, 1.12, 2.36, std('#6a1919', 0.65), -W / 2 + 0.38, 0.6, bz, true);
    }
    // Pool table (full outer frame collider!)
    box(4.8, 0.22, 2.8, std('#3a2416', 0.4), 6.8, 0.88, 3.2, true);
    box(4.4, 0.18, 2.4, std('#1e6b3a', 0.9), 6.8, 1.0, 3.2);
    registerBoxSolid(4.8, 1.08, 2.8, 6.8, 0.54, 3.2);
    for (const [lx, lz] of [[-2.05, -1.05], [2.05, -1.05], [-2.05, 1.05], [2.05, 1.05]]) box(0.24, 0.84, 0.24, std('#2a1a10'), 6.8 + lx, 0.42, 3.2 + lz);
    const ballCols = ['#e11d48', '#facc15', '#2563eb', '#16a34a', '#f97316', '#111111', '#ffffff'];
    ballCols.forEach((c, i) => {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), std(c, 0.2, 0.2));
      b.position.set(7.8 + (i % 3) * 0.2, 1.18, 3.0 + Math.floor(i / 3) * 0.2 - 0.2);
      group.add(b);
    });
    lamp(6.8, 3.2, '#9affb0');
    // Dartboard + wooden cabinet surround
    box(0.12, 1.4, 1.4, std('#2a1a10', 0.5), W / 2 - 0.06, 2.0, -3);
    const board = cyl(0.55, 0.55, 0.08, std('#111111'), W / 2 - 0.16, 2.0, -3, 20);
    board.rotation.z = Math.PI / 2;
    const bull = cyl(0.12, 0.12, 0.1, std('#e11d48', 0.4, 0, '#e11d48', 0.6), W / 2 - 0.17, 2.0, -3, 12);
    bull.rotation.z = Math.PI / 2;
    // Jukebox with glowing front
    box(1.25, 2.0, 0.85, std('#2a2a3a', 0.35, 0.5), -9.6, 1.0, -4.8, true);
    box(1.0, 1.2, 0.05, new THREE.MeshBasicMaterial({ color: accentC }), -9.6, 1.3, -4.35);
    // Framed pub artwork + lamps + lights
    for (let i = 0; i < 4; i++) {
      box(1.02, 0.82, 0.06, std('#2a1a10', 0.5), -8 + i * 3.4, 3.1, -D / 2 + 0.03);
      box(0.84, 0.64, 0.07, std(['#c2410c', '#1d4ed8', '#a16207', '#047857'][i], 0.6), -8 + i * 3.4, 3.1, -D / 2 + 0.05);
    }
    lamp(-6, -3.2);
    lamp(6, -3.5);
    lamp(0, 4.9, '#ffdca4');
    lamp(-6.5, 1);
    light(-6, 3.6, -3, '#ffb866', 14, 12);
    light(6, 3.6, -3.5, '#ffb866', 14, 12);
    light(0, 3.5, 5.2, '#ffbe78', 22, 13); // bright warm highlight directly on Marco behind the bar
    light(6.8, 3.2, 3.2, '#9affb0', 8, 8);
    // People — Marco stands right at z = 6.28 behind the bar, clearly visible & within 1.9m across the counter!
    person('bartender', 'Marco', 'Bartender', 'bartender', 0, 6.28, Math.PI, 11, 'bartender', ['What can I get you?', 'Someone left a fancy umbrella here...', 'Same again, Tom?', 'Last orders soon!'], '#8c1d28');
    person('tom', 'Old Tom', 'Regular', 'tom', -3.8, 2.7, Math.PI, 12, 'sway', ['Back in my day a pint was a quid.', 'Nobody asked me, but...', 'Cheers!']);
    person('mia', 'Mia', 'Student', 'mia', -6, -1.6, 0, 13, 'idle', ['Exams are killing me.', 'Is the quiz tonight?', 'I could murder a burger.']);
    person('dave', 'Dave', 'Pool shark', 'dave', 5.2, 1.1, 0, 14, 'play', ['Eight ball, corner pocket.', 'Rack em up!', 'Nice shot, Priya.']);
    person('priya', 'Priya', 'Pool player', 'priya', 8.4, 4.95, Math.PI, 15, 'play', ['Your break, Dave.', 'Ha! Missed.', 'Who is buying the next round?']);
    person('bouncer', 'Big Ken', 'Bouncer', 'bouncer', 2.8, -6.3, 0, 16, 'idle', ['Behave in here.', 'ID if you look under 30.', 'Evening.']);
    spot('bar', 'Press E — Order at the bar', 3.6, 3.6, 2.4);
    spot('hatch', 'Press E — Lift the hatch', -6.6, 6.2, 1.8);
    spot('jukebox', 'Press E — Jukebox', -8.4, -4.6, 1.8);
    spot('pool', 'Press E — Play pool', 6.8, 0.9, 2.4);
    spot('darts', 'Press E — Play darts', W / 2 - 1.8, -3, 1.8);
    spot('sit', 'Press E — Sit in the booth', -W / 2 + 2.4, 3, 2.0);
  } else if (kind === 'restaurant') {
    music = 'calm';
    hemi = 0.42;
    for (const [tx, tz] of [[-6, -3], [0, -3], [6, -3], [-6, 1.5], [0, 1.5], [6, 1.5]]) {
      table(tx, tz, 0.75, 2, '#f1ece0');
      cyl(0.04, 0.04, 0.2, std('#ffd9a0', 0.4, 0, '#ffb060', 1.6), tx, 1.13, tz, 6);
      lamp(tx, tz, '#ffd29a');
    }
    counter(10, 0, 6.0, '#3a2416', '#d6c8a0');
    box(10, 2.0, 0.2, std('#9aa0a8', 0.3, 0.8), 0, 2.1, D / 2 - 0.2); // kitchen pass
    for (const x of [-3.5, -1.2, 1.2, 3.5]) cyl(0.32, 0.28, 0.48, std('#c0c0c8', 0.25, 0.9), x, 1.38, 6.0);
    neon(name, 0, 4.2, D / 2 - 0.2, 5.2);
    box(1.2, 1.2, 0.8, std('#3a2416', 0.5), -8.5, 0.6, -5, true); // host stand
    plant(-10, -6);
    plant(10, -6);
    plant(10, 6);
    light(-4, 3.8, -1, '#ffd9a0', 16, 13);
    light(4, 3.8, -1, '#ffd9a0', 16, 13);
    light(0, 3.8, 5, '#ffcf8a', 16, 11);
    person('host', 'Giulia', 'Host', 'host', -7.2, -5.2, Math.PI / 2, 21, 'idle', ['Table for one?', 'Buongiorno!', 'Pizza is on the specials board.'], '#8c1d2f');
    person('chef', 'Chef Luca', 'Chef', 'chef', 1.2, 6.95, Math.PI, 22, 'bartender', ['The pasta is fresh today!', 'Order up!', 'More garlic!'], '#f5f5f5');
    person('diner', 'Mr. Okafor', 'Diner', 'diner', -6, -1.3, 0, 23, 'idle', ['The steak is wonderful.', 'Try the tiramisu.']);
    spot('order', 'Press E — Order food', -2.6, 4.4, 2.6);
  } else if (kind === 'fastfood') {
    music = 'calm';
    hemi = 0.62;
    counter(12, 0, 5.6, '#a02323', '#f1f1f1');
    for (let i = 0; i < 4; i++) {
      const mbTex = makeStoreSignTex(
        ['BURGERS $12', 'MEAL DEALS $17', 'HOT FRIES $5', 'SHAKES $7'][i],
        ['FLAME GRILLED', 'BURGER · FRIES · DRINK', 'CRISPY & SALTED', 'VANILLA · CHOC · BERRY'][i],
        '#18181b',
        ['#facc15', '#f97316', '#ef4444', '#facc15'][i]
      );
      const mat = mbTex ? new THREE.MeshBasicMaterial({ map: mbTex, toneMapped: false }) : new THREE.MeshBasicMaterial({ color: ['#facc15', '#f97316', '#ef4444', '#facc15'][i] });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2.45, 1.25), mat);
      box(2.55, 1.35, 0.12, std('#1b1c20', 0.5), -4.5 + i * 3, 3.25, D / 2 - 0.06);
      m.position.set(-4.5 + i * 3, 3.25, D / 2 - 0.13);
      m.rotation.y = Math.PI;
      group.add(m);
    }
    neon(name, 0, 4.4, D / 2 - 0.2, 4.8);
    for (const [tx, tz] of [[-7, -3], [-3, -3], [3, -3], [7, -3], [-7, 1], [7, 1]]) {
      box(1.4, 0.08, 1.4, std('#f8fafc', 0.35), tx, 0.98, tz);
      cyl(0.08, 0.14, 0.96, std('#555555', 0.4, 0.6), tx, 0.48, tz, 8);
      registerBoxSolid(1.44, 1.04, 1.44, tx, 0.52, tz);
      for (const sx of [-1, 1]) {
        cyl(0.25, 0.24, 0.07, std('#ef4444', 0.45), tx + sx * 0.95, 0.66, tz, 10);
        cyl(0.045, 0.06, 0.64, std('#334155', 0.4, 0.6), tx + sx * 0.95, 0.32, tz, 6);
        registerCylSolid(0.28, 0.72, tx + sx * 0.95, 0.36, tz);
      }
    }
    // Condiment & tray bin near door
    box(1.1, 1.1, 0.7, std('#991b1b', 0.5), 9.6, 0.55, -5.8, true);
    light(-4, 3.8, 0, '#fff4dc', 18, 13);
    light(4, 3.8, 0, '#fff4dc', 18, 13);
    light(0, 3.8, 5, '#fff4dc', 14, 11);
    person('cashier', 'Jess', 'Cashier', 'cashier', 0, 6.55, Math.PI, 31, 'bartender', ['Welcome to Burger Barn!', 'Meal deal?', 'Would you like fries with that?'], '#a02323');
    person('kid', 'Little Sam', 'Kid', 'kid', -6.5, -1.6, 0, 32, 'sway', ['I want chips!', 'Look, a dinosaur nugget.']);
    spot('order', 'Press E — Order at the counter', -3.2, 4.1, 2.6);
  } else if (kind === 'store') {
    // ================= UPGRADED PREMIUM 24/7 MART INTERIOR =================
    hemi = 0.78;
    const steel = std('#475569', 0.35, 0.65);
    const darkTrim = std('#1e293b', 0.5, 0.35);
    const shelfMat = std('#e2e8f0', 0.45, 0.15);
    const greenBrand = std('#16a34a', 0.45, 0.1);
    const amberStrip = new THREE.MeshBasicMaterial({ color: '#facc15' });
    const greenStrip = new THREE.MeshBasicMaterial({ color: '#22c55e' });

    // Store branding perimeter stripe along upper walls
    box(W, 0.24, 0.05, greenBrand, 0, 3.85, D / 2 - 0.03);
    box(0.05, 0.24, D, greenBrand, -W / 2 + 0.03, 3.85, 0);
    box(0.05, 0.24, D, greenBrand, W / 2 - 0.03, 3.85, 0);
    box(W, 0.08, 0.06, amberStrip, 0, 3.68, D / 2 - 0.03);
    box(0.06, 0.08, D, amberStrip, -W / 2 + 0.03, 3.68, 0);
    box(0.06, 0.08, D, amberStrip, W / 2 - 0.03, 3.68, 0);

    // Ribbed dark welcome mat inside the entrance (flat, non-blocking)
    box(3.0, 0.02, 1.5, std('#1f2937', 0.95), 0, 0.012, -6.9);

    // 1. THREE FULL MULTI-TIER DOUBLE-SIDED GONDOLA SHELVING AISLES (x = -6.8, -2.4, +2.0; z = -2.2..+3.8)
    const gondolaXs = [-6.8, -2.4, 2.0];
    const aisleNames: [string, string][] = [
      ['AISLE 1 · SNACKS', 'CHIPS · CEREAL · TREATS'],
      ['AISLE 2 · DRINKS', 'ENERGY · COFFEE · SODA'],
      ['AISLE 3 · ESSENTIALS', 'GROCERIES · REMEDIES'],
    ];
    const productBoxes: { x: number; y: number; z: number; sx: number; sy: number; sz: number; col: string }[] = [];
    const productCans: { x: number; y: number; z: number; sy: number; col: string }[] = [];
    const boxPalette = ['#ef4444', '#f59e0b', '#3b82f6', '#22c55e', '#f97316', '#8b5cf6', '#ec4899', '#14b8a6', '#eab308', '#e11d48'];
    const canPalette = ['#0ea5e9', '#ef4444', '#22c55e', '#facc15', '#a855f7', '#fb923c', '#f8fafc', '#10b981'];

    gondolaXs.forEach((gx, idx) => {
      const gz = 0.8;
      const gLen = 5.8;
      // Full tight solid collider for the whole gondola + front endcap
      registerBoxSolid(1.22, 2.05, gLen + 0.5, gx, 1.025, gz - 0.15);
      // Base kick-plinth + center perforated backing panel + top cap
      box(1.16, 0.22, gLen, darkTrim, gx, 0.11, gz);
      box(0.1, 1.85, gLen, std('#cbd5e1', 0.55, 0.2), gx, 1.05, gz);
      box(1.18, 0.07, gLen + 0.08, darkTrim, gx, 1.98, gz);
      // End uprights
      for (const ez of [gz - gLen / 2, gz + gLen / 2]) box(1.18, 1.98, 0.08, steel, gx, 0.99, ez);

      // 4 shelf tiers on BOTH sides with bright price-tag strips
      const shelfYs = [0.32, 0.74, 1.16, 1.58];
      for (let ti = 0; ti < shelfYs.length; ti++) {
        const sy = shelfYs[ti];
        box(1.14, 0.05, gLen - 0.06, shelfMat, gx, sy, gz);
        for (const side of [-1, 1]) {
          box(0.03, 0.055, gLen - 0.1, ti % 2 === 0 ? greenStrip : amberStrip, gx + side * 0.58, sy, gz);
          // Pack varied retail boxes & bottles/cans along every shelf!
          const slots = 11;
          for (let s = 0; s < slots; s++) {
            const pz = gz - gLen / 2 + 0.35 + s * ((gLen - 0.7) / (slots - 1));
            const px = gx + side * 0.32;
            const hash = idx * 41 + ti * 17 + s * 7 + (side > 0 ? 3 : 0);
            if ((ti + idx) % 2 === 0) {
              const bh = 0.22 + (hash % 3) * 0.06;
              const bw = 0.18 + (hash % 2) * 0.06;
              const bd = 0.26 + ((hash + 1) % 3) * 0.05;
              productBoxes.push({ x: px, y: sy + 0.025 + bh / 2, z: pz, sx: bw, sy: bh, sz: bd, col: boxPalette[hash % boxPalette.length] });
            } else {
              const ch = 0.2 + (hash % 3) * 0.055;
              productCans.push({ x: px, y: sy + 0.025 + ch / 2, z: pz, sy: ch, col: canPalette[hash % canPalette.length] });
            }
          }
        }
      }

      // Promotional front Endcap display + crisp promo sign
      const endZ = gz - gLen / 2 - 0.28;
      box(1.16, 1.25, 0.48, darkTrim, gx, 0.625, endZ);
      box(1.18, 0.06, 0.5, greenBrand, gx, 1.28, endZ);
      for (let k = 0; k < 3; k++) {
        productBoxes.push({ x: gx - 0.34 + k * 0.34, y: 1.46, z: endZ, sx: 0.26, sy: 0.3, sz: 0.28, col: boxPalette[(idx * 3 + k) % boxPalette.length] });
      }
      const promoTex = makeStoreSignTex(['FRESH DEALS', '2 FOR $8', 'ENERGY BOOST'][idx], ['24/7 MART VALUE', 'COLD DRINKS & SNACKS', 'OPEN ALL HOURS'][idx], '#0f172a', ['#22c55e', '#facc15', '#38bdf8'][idx]);
      if (promoTex) {
        const pm = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.36), new THREE.MeshBasicMaterial({ map: promoTex, toneMapped: false }));
        box(1.16, 0.42, 0.14, darkTrim, gx, 1.82, endZ - 0.16);
        pm.position.set(gx, 1.82, endZ - 0.24);
        pm.rotation.y = Math.PI;
        group.add(pm);
      }

      // Overhead hanging Aisle Sign (suspended cleanly at y = 3.55, non-solid)
      const [atitle, asub] = aisleNames[idx];
      const aisleTex = makeStoreSignTex(atitle, asub, '#0f172a', '#22c55e');
      for (const rx of [-0.65, 0.65]) cyl(0.015, 0.015, H - 3.85, steel, gx + rx, (H + 3.85) / 2, gz - 0.8, 6);
      box(1.85, 0.48, 0.08, darkTrim, gx, 3.62, gz - 0.8);
      if (aisleTex) {
        for (const sgn of [-1, 1]) {
          const sm = new THREE.Mesh(new THREE.PlaneGeometry(1.78, 0.44), new THREE.MeshBasicMaterial({ map: aisleTex, toneMapped: false }));
          sm.position.set(gx, 3.62, gz - 0.8 + sgn * 0.045);
          if (sgn < 0) sm.rotation.y = Math.PI;
          group.add(sm);
        }
      }
    });

    // 2. ILLUMINATED GLASS-DOOR BEVERAGE & FRESH-FOOD COOLERS ALONG THE BACK WALL
    const coolerW = 16.8;
    const coolerZ = D / 2 - 0.58;
    registerBoxSolid(coolerW, 2.75, 1.15, -0.4, 1.375, coolerZ);
    box(coolerW, 2.75, 0.98, std('#1f2937', 0.4, 0.55), -0.4, 1.375, coolerZ);
    // Glowing chilled white interior backplane
    box(coolerW - 0.5, 2.1, 0.06, new THREE.MeshBasicMaterial({ color: '#dff4ff' }), -0.4, 1.35, coolerZ + 0.36);
    // 4 interior chilled shelves packed with drinks!
    for (const cy of [0.52, 0.96, 1.4, 1.84]) {
      box(coolerW - 0.6, 0.04, 0.55, std('#cbd5e1', 0.3, 0.6), -0.4, cy, coolerZ + 0.06);
      for (let i = 0; i < 24; i++) {
        const cx = -8.3 + i * 0.68;
        productCans.push({ x: cx, y: cy + 0.14, z: coolerZ + 0.02, sy: 0.24, col: canPalette[(i + Math.round(cy * 10)) % canPalette.length] });
      }
    }
    // 6 Framed Glass Cooler Doors with chrome handles + cool LED header
    const coolerGlass = new THREE.MeshStandardMaterial({ color: '#bae6fd', transparent: true, opacity: 0.24, roughness: 0.08, metalness: 0.25 });
    for (let d = 0; d < 6; d++) {
      const dx = -7.3 + d * 2.74;
      box(2.58, 2.12, 0.04, coolerGlass, dx, 1.35, coolerZ - 0.48);
      for (const fx of [-1.31, 1.31]) box(0.08, 2.18, 0.08, steel, dx + fx, 1.35, coolerZ - 0.48);
      for (const fy of [0.28, 2.42]) box(2.68, 0.08, 0.08, steel, dx, fy, coolerZ - 0.48);
      // Chrome vertical door handle
      box(0.05, 0.65, 0.09, std('#e2e8f0', 0.15, 0.9), dx + 1.05, 1.32, coolerZ - 0.55);
    }
    const coolerSign = makeStoreSignTex('COLD DRINKS · FRESH GRAB & GO', 'ENERGY · SANDWICHES · WATER · JUICES', '#0b2538', '#38bdf8');
    if (coolerSign) {
      const cs = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 0.85), new THREE.MeshBasicMaterial({ map: coolerSign, toneMapped: false }));
      cs.position.set(-0.4, 3.05, D / 2 - 0.16);
      cs.rotation.y = Math.PI;
      group.add(cs);
    }

    // Batch all shelf boxes & bottles into 2 super-fast InstancedMeshes!
    if (productBoxes.length) {
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.48, metalness: 0.05 }), productBoxes.length);
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      productBoxes.forEach((b, i) => {
        m4.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(b.sx, b.sy, b.sz));
        im.setMatrixAt(i, m4);
        im.setColorAt(i, new THREE.Color(b.col));
      });
      im.instanceColor!.needsUpdate = true;
      im.userData.solid = false;
      group.add(im);
    }
    if (productCans.length) {
      const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.055, 0.058, 1, 8), new THREE.MeshStandardMaterial({ roughness: 0.22, metalness: 0.35 }), productCans.length);
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      productCans.forEach((c, i) => {
        m4.compose(new THREE.Vector3(c.x, c.y, c.z), q, new THREE.Vector3(1, c.sy, 1));
        im.setMatrixAt(i, m4);
        im.setColorAt(i, new THREE.Color(c.col));
      });
      im.instanceColor!.needsUpdate = true;
      im.userData.solid = false;
      group.add(im);
    }

    // 3. FRESH COFFEE & BAKERY BAR (Left Wall x = -10.35, z = 0.8)
    box(1.1, 1.0, 5.2, std('#5c3d28', 0.6), -10.35, 0.5, 0.8, true);
    box(1.22, 0.08, 5.3, std('#f1ece1', 0.3), -10.35, 1.04, 0.8, true);
    // Espresso machine + glowing indicator
    box(0.58, 0.55, 0.82, std('#cbd5e1', 0.2, 0.82), -10.35, 1.35, 2.0);
    box(0.12, 0.14, 0.72, std('#1e293b', 0.3), -10.02, 1.52, 2.0);
    box(0.04, 0.06, 0.16, greenStrip, -9.98, 1.56, 2.0);
    // Coffee cup stacks
    for (const cz of [0.95, 1.2]) cyl(0.065, 0.05, 0.38, std('#f8fafc', 0.5), -10.2, 1.27, cz, 10);
    // Glass Pastry Case with warm golden baked goods inside
    box(0.68, 0.56, 1.5, new THREE.MeshStandardMaterial({ color: '#fff7ed', transparent: true, opacity: 0.35, roughness: 0.1 }), -10.3, 1.36, -0.4);
    box(0.62, 0.04, 1.4, std('#d4a84f', 0.4, 0.4), -10.3, 1.12, -0.4);
    box(0.62, 0.04, 1.4, std('#d4a84f', 0.4, 0.4), -10.3, 1.38, -0.4);
    for (let k = 0; k < 5; k++) {
      cyl(0.09, 0.11, 0.09, std('#c97a2b', 0.75), -10.25, 1.19, -0.9 + k * 0.25, 8);
      cyl(0.08, 0.09, 0.09, std('#92400e', 0.75), -10.25, 1.45, -0.88 + k * 0.24, 8);
    }
    const coffeeSign = makeStoreSignTex('FRESH COFFEE & BAKERY', 'ESPRESSO $5 · SANDWICHES $8', '#291c14', '#f59e0b');
    if (coffeeSign) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.85), new THREE.MeshBasicMaterial({ map: coffeeSign, toneMapped: false }));
      m.position.set(-W / 2 + 0.03, 2.75, 0.8);
      m.rotation.y = Math.PI / 2;
      group.add(m);
    }

    // 4. ATM + SHOPPING BASKETS + ENTRY PLANT (Front Left)
    box(0.85, 2.05, 0.8, std('#1e3a8a', 0.4, 0.4), -10.2, 1.025, -5.6, true);
    box(0.06, 0.52, 0.56, new THREE.MeshBasicMaterial({ color: '#38bdf8' }), -9.75, 1.36, -5.6);
    box(0.18, 0.1, 0.5, std('#cbd5e1', 0.3, 0.6), -9.7, 0.96, -5.6);
    // Stack of bright green shopping baskets near doorway
    for (let b = 0; b < 5; b++) box(0.56, 0.14, 0.42, greenBrand, -3.2, 0.1 + b * 0.11, -7.1);
    registerBoxSolid(0.62, 0.68, 0.48, -3.2, 0.34, -7.1);
    plant(-4.3, -7.1);

    // 5. MODERN CHECKOUT COUNTER & POS REGISTER (x = 7.4, z = -3.8) — AHMED STANDS BEHIND IT CLEARLY!
    box(1.15, 1.0, 4.6, darkTrim, 7.4, 0.5, -3.8, true);
    box(1.3, 0.09, 4.74, std('#e2e8f0', 0.25, 0.25), 7.4, 1.045, -3.8, true);
    box(0.04, 0.08, 4.5, greenStrip, 6.81, 0.85, -3.8);
    // Conveyor belt + POS touchscreen + barcode scanner + impulse rack
    box(0.55, 0.03, 2.1, std('#0f172a', 0.85), 7.25, 1.105, -2.85);
    box(0.32, 0.38, 0.46, darkTrim, 7.55, 1.28, -4.35);
    box(0.04, 0.3, 0.38, new THREE.MeshBasicMaterial({ color: '#38bdf8' }), 7.72, 1.3, -4.35);
    box(0.28, 0.05, 0.32, std('#94a3b8', 0.2, 0.8), 7.22, 1.105, -4.35); // scanner plate
    box(0.26, 0.68, 1.4, std('#334155', 0.5), 6.66, 0.36, -4.85, true); // impulse snacks rack
    // Rear cigarette-free essentials/snacks wall unit behind Ahmed (against x = +11)
    box(0.75, 2.2, 4.6, darkTrim, 10.55, 1.1, -3.8, true);
    for (const ry of [0.7, 1.2, 1.7]) box(0.6, 0.05, 4.4, shelfMat, 10.42, ry, -3.8);

    neon(name, 0, 4.45, D / 2 - 0.16, 4.8);
    light(-4, 3.9, 0.5, '#ffffff', 24, 15);
    light(4.5, 3.9, -2.5, '#ffffff', 22, 14);
    light(0, 3.7, 4.8, '#e6f6ff', 18, 13);

    // Ahmed cleanly positioned BEHIND the checkout counter (x = 9.0, z = -3.8, clear of both counters!)
    person('cashier', 'Ahmed', 'Cashier', 'cashier', 9.0, -3.8, -Math.PI / 2, 41, 'idle', ['Open all hours!', 'Need a bag?', 'Fresh coffee is on the left!', 'Energy drinks are on offer.'], '#16a34a');
    // Linda cleanly browsing Aisle 1 (wide open 3.2m corridor at x = -4.6, z = 0.8!)
    person('shopper', 'Linda', 'Shopper', 'shopper', -4.6, 0.8, Math.PI / 2, 42, 'sway', ['Where do they keep the oat milk?', 'Hm, so many cereals.', 'Love how clean this store looks now!']);
    spot('order', 'Press E — Checkout & Shop', 5.8, -3.8, 2.5);
  } else if (kind === 'clinic') {
    music = 'calm';
    hemi = 0.74;
    counter(6, -5, -3.5, '#64748b', '#f1f5f9');
    // Waiting chairs with real backrests & solid colliders
    for (let i = 0; i < 5; i++) {
      const cx = 3 + i * 1.15;
      box(0.88, 0.45, 0.68, std('#2563eb', 0.55), cx, 0.28, -5.5, true);
      box(0.7, 0.06, 0.5, std('#334155', 0.5), cx, 0.03, -5.5);
      box(0.88, 0.55, 0.12, std('#1d4ed8', 0.55), cx, 0.72, -5.82, true);
    }
    // Examination bed with legs + pillow + medical cabinet
    box(2.2, 0.32, 1.0, std('#f8fafc', 0.45), 7.5, 0.68, 4.5, true);
    for (const [lx, lz] of [[-0.95, -0.4], [0.95, -0.4], [-0.95, 0.4], [0.95, 0.4]]) box(0.08, 0.52, 0.08, std('#94a3b8', 0.3, 0.7), 7.5 + lx, 0.26, 4.5 + lz);
    registerBoxSolid(2.24, 0.88, 1.04, 7.5, 0.44, 4.5);
    box(0.5, 0.16, 0.86, std('#cbd5e1', 0.5), 6.65, 0.92, 4.5);
    box(1.4, 1.6, 0.65, std('#e2e8f0', 0.4), 9.6, 0.8, 6.8, true); // supply cabinet
    // Properly proportioned Red Cross on right wall (fixed from plain red square!)
    box(0.08, 0.92, 0.26, new THREE.MeshBasicMaterial({ color: '#ef4444' }), W / 2 - 0.04, 3.3, 0);
    box(0.08, 0.26, 0.92, new THREE.MeshBasicMaterial({ color: '#ef4444' }), W / 2 - 0.04, 3.3, 0);
    neon(name, 0, 4.2, D / 2 - 0.2, 4.8);
    plant(-10, 6);
    light(-3, 3.8, 0, '#ffffff', 24, 14);
    light(6, 3.8, 3, '#e8f4ff', 18, 12);
    person('receptionist', 'Nurse Kaur', 'Receptionist', 'receptionist', -5, -2.35, 0, 51, 'idle', ['Take a seat, the doctor is nearly ready.', 'Drink plenty of water.'], '#2563eb');
    person('doctor', 'Dr. Reyes', 'Doctor', 'doctor', 5.8, 4.4, Math.PI / 2, 52, 'idle', ['Burning the candle at both ends?', 'Sleep, food and water: boring but it works.'], '#f5f5f5');
    spot('order', 'Press E — See the clinic', -2.4, -1.6, 3.0);
  } else if (kind === 'hotel') {
    music = 'calm';
    hemi = 0.48;
    box(10, 0.04, 6, std('#7a1f3a', 0.9), 0, 0.02, 0); // rug
    counter(8, 0, 5.5, '#2a1a30', '#d6b66a');
    for (const [sx, sz] of [[-6, -2], [6, -2]]) {
      box(2.6, 0.5, 1.0, std('#5b2c6f', 0.7), sx, 0.25, sz, true);
      box(2.56, 0.9, 0.25, std('#4a205c', 0.7), sx, 0.55, sz + 0.55, true);
    }
    box(2.6, 3.0, 0.3, std('#9aa0a8', 0.2, 0.8), 8.0, 1.5, D / 2 - 0.2, true); // elevator
    box(0.9, 2.8, 0.05, new THREE.MeshBasicMaterial({ color: '#cbd5e1' }), 7.4, 1.5, D / 2 - 0.38);
    box(0.9, 2.8, 0.05, new THREE.MeshBasicMaterial({ color: '#cbd5e1' }), 8.6, 1.5, D / 2 - 0.38);
    neon(name, 0, 4.3, D / 2 - 0.2, 5.0);
    plant(-10, -6);
    plant(10, -6);
    const ch = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), new THREE.MeshBasicMaterial({ color: '#ffe9b0' }));
    ch.position.set(0, H - 1.2, 0);
    cyl(0.025, 0.025, 0.8, std('#c9a552', 0.3, 0.8), 0, H - 0.4, 0, 6);
    group.add(ch);
    light(0, H - 1.4, 0, '#ffe2a0', 26, 16);
    light(0, 3.4, 5, '#ffd080', 16, 11);
    person('concierge', 'Henri', 'Concierge', 'concierge', 0, 6.45, Math.PI, 61, 'bartender', ['Welcome to the Grand.', 'Your suite is ready.', 'Breakfast is until ten.'], '#2a1a30');
    spot('order', 'Press E — Reception', -2.6, 4.0, 2.4);
  } else if (kind === 'home') {
    music = 'calm';
    hemi = 0.64;
    const guest = /^Guest\|([^|]*)\|(\d+)\|(\d+)/.exec(tier), rich = /Villa|Estate|House/.test(tier);
    const glass = new THREE.MeshBasicMaterial({ color: '#a9d4f0' });
    for (const wx of [-6.5, 0, 6.5]) {
      box(3.2, 2.2, 0.1, glass, wx, 2.5, D / 2 - 0.05);
      box(3.4, 0.12, 0.2, std('#f1ece0'), wx, 1.35, D / 2 - 0.1);
    }
    counter(8.4, -6.4, 6.3, '#e8e4dc', '#4a4a4a');
    box(1.3, 2.3, 1.2, std('#f4f4f4', 0.3, 0.3), -10.0, 1.15, 6.2, true); // fridge
    box(0.06, 0.8, 0.06, std('#999999'), -9.65, 1.3, 5.55);
    spot('fridge', guest ? 'Press E — Help yourself from the fridge' : 'Press E — Open the fridge (free meal)', -9.6, 4.7, 2.2);
    box(2.2, 0.1, 0.9, new THREE.MeshBasicMaterial({ color: '#2a2f38' }), -6.4, 1.2, 6.3);
    table(-5.5, 1.8, 1.15, 4, '#cdb88f');
    // Living area: rug, sofa, coffee table, TV (ALL solid except flat rug!)
    box(9.5, 0.04, 6.4, std(level >= 3 ? '#7a1f3a' : '#3a4a6a', 0.9), 6, 0.02, 0.8);
    box(4.4, 0.55, 1.44, std('#6a7aa0', 0.8), 6, 0.28, 0.9, true);
    box(4.5, 0.95, 0.35, std('#5a6a90', 0.8), 6, 0.65, 0.17, true);
    box(0.4, 0.8, 1.5, std('#5a6a90', 0.8), 3.9, 0.4, 0.9, true);
    box(0.4, 0.8, 1.5, std('#5a6a90', 0.8), 8.1, 0.4, 0.9, true);
    box(2.2, 0.42, 1.0, std('#5a4330', 0.5), 6, 0.21, 3.1, true);
    box(5.0, 2.6, 0.18, std('#111111', 0.3), 6, 2.1, D / 2 - 0.15);
    box(4.6, 2.2, 0.05, new THREE.MeshBasicMaterial({ color: '#2a4a7a' }), 6, 2.1, D / 2 - 0.27);
    box(5.4, 0.55, 0.55, std('#4a3a2a', 0.6), 6, 0.28, D / 2 - 0.4, true);
    spot('sofa', 'Press E — Relax on the sofa', 6, -0.7, 2.4);
    // Bedroom corner (bed, headboard, nightstand, wardrobe — all solid!)
    box(2.6, 0.55, 3.6, std('#e8e4f0', 0.8), -9, 0.28, -2.4, true);
    box(0.25, 1.4, 3.8, std('#6a4a2a', 0.6), -10.4, 0.7, -2.4, true);
    box(0.9, 0.2, 0.7, std('#ffffff', 0.9), -9.7, 0.66, -3.2);
    box(0.9, 0.2, 0.7, std('#ffffff', 0.9), -9.7, 0.66, -1.6);
    box(0.7, 0.6, 0.7, std('#5a4330', 0.6), -10.2, 0.3, -4.7, true);
    box(3.0, 3.2, 0.9, std('#7a5a3a', 0.6), -9, 1.6, -7.0, true);
    if (!guest) spot('bed', 'Press E — Sleep in your bed', -7.0, -2.4, 2.2);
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
        box(1.6, 1.2, 0.08, std('#2a1a10', 0.5), [-9.55, -3.25, 2.55][i], 3.1, D / 2 - 0.04);
        box(1.35, 0.95, 0.06, std(art[(i + level) % 4], 0.7), [-9.55, -3.25, 2.55][i], 3.1, D / 2 - 0.08);
      }
      plant(10.2, 3.0);
    }
    if (level >= 2) {
      counter(5, 8.2, -6.1, '#2a1a10', '#b08a4a');
      for (let i = 0; i < 3; i++) {
        cyl(0.26, 0.2, 0.08, std('#a02323', 0.5), 6.5 + i * 1.7, 0.82, -4.85, 10);
        cyl(0.04, 0.04, 0.78, std('#1f2937'), 6.5 + i * 1.7, 0.39, -4.85, 6);
        registerCylSolid(0.28, 0.86, 6.5 + i * 1.7, 0.43, -4.85);
      }
      box(0.5, 3.4, 5.4, std('#4a3320', 0.7), W / 2 - 0.35, 1.7, 2.6, true);
      const books = ['#c0392b', '#2471a3', '#d4ac0d', '#1e8449', '#8e44ad', '#e67e22'];
      for (let i = 0; i < 18; i++) box(0.3, 0.5, 0.18, std(books[i % 6], 0.8), W / 2 - 0.65, 0.9 + (i % 4) * 0.7, 0.2 + (i % 9) * 0.55);
    }
    if (level >= 3 || /Estate/.test(tier)) {
      box(2.6, 0.9, 1.8, std('#0d0d0d', 0.25, 0.3), 1.6, 0.9, 4.4, true);
      box(2.6, 0.1, 1.8, std('#0d0d0d', 0.25, 0.3), 1.6, 1.4, 4.4);
      registerBoxSolid(2.6, 1.45, 1.8, 1.6, 0.725, 4.4);
      for (const lx of [-0.9, 0.9]) cyl(0.06, 0.06, 0.9, std('#0d0d0d'), 1.6 + lx, 0.45, 5.1, 6);
      // Fireplace placed cleanly along front-right wall away from the entrance doorway, solid!
      box(3.0, 2.6, 0.7, std('#cfc7b8', 0.7), 3.6, 1.3, -D / 2 + 0.45, true);
      box(2.0, 1.2, 0.18, new THREE.MeshBasicMaterial({ color: '#ff7a1a' }), 3.6, 0.85, -D / 2 + 0.82);
      light(3.6, 1.2, -6.2, '#ff8a3a', 10, 8);
      const ch = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 10), new THREE.MeshBasicMaterial({ color: '#ffe9b0' }));
      ch.position.set(0, H - 1.0, 0);
      cyl(0.025, 0.025, 0.6, std('#c9a552', 0.3, 0.8), 0, H - 0.3, 0, 6);
      group.add(ch);
      light(0, H - 1.2, 0, '#ffe2a0', 22, 16);
    }
    if (guest) person(`pal_${guest[3]}`, guest[1], 'At home', `pal_${guest[3]}`, 1.6, -0.6, Math.PI, Number(guest[2]), 'idle', ['Sit anywhere. Not there.', 'Do you take sugar?', 'Ignore the washing.']);
    else spot('deal', 'Press E — Homes: buy, rent or move in', 0, -2.0, 1.6);
  } else if (kind === 'cityhall') {
    music = 'calm';
    hemi = 0.8;
    const marble = std('#e6e1d5', 0.25, 0.05);
    const oak = std('#6a4527', 0.45);
    const navy = std('#1d2c44', 0.7);
    const gold = std('#c9a552', 0.3, 0.8);
    neon(name, 0, 4.05, D / 2 - 0.2, 6);
    for (const x of [-8.6, -3.6, 3.6, 8.6]) {
      cyl(0.36, 0.4, H, marble, x, H / 2, -1.8, 20);
      cyl(0.52, 0.52, 0.2, marble, x, 0.1, -1.8, 20);
      cyl(0.52, 0.52, 0.24, marble, x, H - 0.12, -1.8, 20);
      registerCylSolid(0.46, H, x, H / 2, -1.8);
    }
    box(2.4, 0.03, 12, std('#7a2430', 0.95), 0, 0.015, -1.2);
    counter(5, 0, 3.4, '#5a3a20', '#e6e1d5');
    person('ch_clerk', 'Imani', 'City clerk', 'ch_clerk', 0, 4.45, Math.PI, 41, 'idle', ['Bills on the left, ballots on the left. Everything is on the left.', 'Do you have a form for that?', 'The president is in a meeting.']);
    for (let i = 0; i < 3; i++) {
      const bx = -9.4 + i * 1.7;
      box(0.06, 1.9, 1.0, navy, bx - 0.75, 0.95, 5.6, true);
      box(1.5, 0.06, 0.6, oak, bx, 1.02, 5.7, true);
      box(1.5, 1.9, 0.06, navy, bx, 0.95, 6.08, true);
      if (i === 2) box(0.06, 1.9, 1.0, navy, bx + 0.75, 0.95, 5.6, true);
    }
    box(0.62, 0.75, 0.5, std('#dfe6ea', 0.2), -7.6, 1.2, 2.6, true);
    box(0.7, 0.8, 0.6, oak, -7.6, 0.4, 2.6, true);
    box(0.3, 0.02, 0.05, std('#111'), -7.6, 1.585, 2.6);
    spot('ballot', 'Press E — Polling station', -7.6, 1.5, 2.3);
    box(0.12, 1.0, 5.5, oak, 5.2, 0.5, 5.15, true); // flush to back wall (z = 2.4 .. 8.0)
    box(3.2, 0.95, 1.2, oak, 8.2, 0.48, 4.6, true);
    box(3.4, 0.07, 1.35, std('#3b2513', 0.3), 8.2, 0.98, 4.6);
    box(0.8, 1.3, 0.7, std('#3a1620', 0.5), 8.2, 0.65, 6.2, true);
    for (const x of [6.4, 10]) { cyl(0.035, 0.035, 3, gold, x, 1.5, 7.2, 8); box(0.8, 1.3, 0.05, x < 8 ? navy : std('#7a2430', 0.8), x + 0.42, 2.2, 7.2); }
    cyl(0.62, 0.62, 0.06, gold, 8.2, 3.3, D / 2 - 0.03, 26).rotation.x = Math.PI / 2;
    box(0.5, 0.36, 0.03, std('#14181e', 0.3), 7.5, 1.22, 4.5);
    spot('office', "Press E — The president's desk", 8.0, 2.9, 2.0);
    for (const x of [-9.8, 9.8]) plant(x, -6.4);
    for (const x of [-7, 7]) box(2.6, 0.48, 0.7, std('#33405a', 0.8), x, 0.24, -5.4, true);
    light(0, 4.2, 2.6, '#fff0d4', 17, 12);
    light(-7.6, 3.9, 3.6, '#fff2dc', 14, 9);
    light(8.2, 3.7, 4.2, '#ffe2b4', 14, 9);
    light(0, 4.2, -5, '#fff0d4', 13, 11);
  } else if (kind === 'debate') {
    hemi = 0.42;
    const floorM = std('#141a2c', 0.25, 0.3);
    box(17, 0.4, 5.6, floorM, 0, 0.2, 4.4, true);
    box(17.1, 0.06, 0.06, new THREE.MeshBasicMaterial({ color: '#ff7f8f' }), 0, 0.36, 1.57);
    for (let i = 0; i < 7; i++) box(2.1, 4.02, 0.12, std(i % 2 ? '#1a2546' : '#223063', 0.5), -7.2 + i * 2.4, 2.4, 7.5);
    box(16.6, 0.12, 0.44, floorM, 0, 4.2, 7.78); // the panels hang from this
    neon(name, 0, 3.5, 7.38, 8);
    [-6.2, -3.1, 0, 3.1, 6.2].forEach((x, i) => {
      const c = ['#2f8f9d', '#d99a2b', '#ff7f8f', '#a63d4a', '#5b8f3e'][i];
      box(0.95, 1.0, 0.55, std('#e8e6e0', 0.4), x, 0.9, 3.5, true);
      box(1.05, 0.06, 0.65, std('#23283a', 0.3), x, 1.43, 3.5);
      box(0.97, 0.12, 0.57, new THREE.MeshBasicMaterial({ color: c }), x, 0.52, 3.5);
      cyl(0.012, 0.012, 0.22, std('#111'), x + 0.2, 1.56, 3.35, 6);
      if (i !== 2) { const q = mk([31, 52, 0, 38, 45][i], { jacket: ['#28505a', '#2c2f38', '', '#3a2026', '#31452a'][i], pants: '#1c1d22' }); q.group.position.set(x, 0.4, 4.15); q.group.rotation.y = Math.PI; group.add(q.group); cast.push(q); }
    });
    for (let r = 0; r < 3; r++) for (let i = 0; i < 9; i++) { const q = mk(5 + r * 9 + i * 3); q.group.position.set(-6.4 + i * 1.6 + (r % 2) * 0.5, -0.4, -2.2 - r * 1.5); sit(q); group.add(q.group); box(0.5, 0.06, 0.5, std('#2b2f3c'), -6.4 + i * 1.6 + (r % 2) * 0.5, 0.46, -2.2 - r * 1.5); box(0.08, 0.43, 0.4, std('#1c1f29'), -6.4 + i * 1.6 + (r % 2) * 0.5, 0.215, -2.2 - r * 1.5); }
    light(0, 4.4, 2.2, '#fff1dc', 22, 11);
    light(-6, 4.2, 2.4, '#dfe8ff', 15, 9);
    light(6, 4.2, 2.4, '#dfe8ff', 15, 9);
    light(0, 3.6, -4, '#7f93ff', 8, 10);
  } else if (kind === 'interview') {
    hemi = 0.24;
    const wall = std('#525c64', 0.95);
    box(0.2, H, 7.6, wall, -3.4, H / 2, 0.4, true);
    box(0.2, H, 7.6, wall, 3.4, H / 2, 0.4, true);
    box(7.0, H, 0.2, wall, 0, H / 2, 4.1, true);
    box(7.0, H, 0.2, wall, 0, H / 2, -3.3, true);
    box(0.05, 1.3, 3.2, std('#0b1014', 0.05, 0.9), 3.27, 1.8, 0.6);
    box(0.06, 1.42, 3.34, std('#1b2126', 0.5, 0.4), 3.29, 1.8, 0.6);
    box(1.9, 0.07, 1.0, std('#8b929a', 0.35, 0.7), 0, 0.78, 0.65, true);
    for (const [x, z] of [[-0.85, 0.25], [0.85, 0.25], [-0.85, 1.05], [0.85, 1.05]]) cyl(0.03, 0.03, 0.76, std('#555c63', 0.4, 0.8), x, 0.38, z, 6);
    for (const z of [-0.55, 1.95]) {
      box(0.5, 0.06, 0.5, std('#2f353b', 0.6), 0, 0.46, z); box(0.5, 0.64, 0.05, std('#2f353b', 0.6), 0, 0.78, z + (z > 0 ? 0.26 : -0.26));
      for (const [lx, lz] of [[-0.21, -0.21], [0.21, -0.21], [-0.21, 0.21], [0.21, 0.21]]) box(0.03, 0.44, 0.03, std('#555c63', 0.4, 0.8), lx, 0.22, z + lz);
    }
    box(0.3, 0.02, 0.42, std('#d9c49a', 0.9), 0.35, 0.83, 0.95);
    box(0.16, 0.05, 0.22, std('#1a1a1a', 0.4), -0.5, 0.84, 0.75);
    box(0.02, 0.02, 0.02, new THREE.MeshBasicMaterial({ color: '#ff2020' }), -0.5, 0.875, 0.7);
    cyl(0.06, 0.34, 0.24, std('#20262b', 0.4, 0.5), 0, 2.75, 0.65, 16);
    cyl(0.015, 0.015, H - 2.8, std('#111'), 0, (H + 2.8) / 2, 0.65, 5);
    cyl(0.1, 0.1, 0.05, new THREE.MeshBasicMaterial({ color: '#fff3d6' }), 0, 2.63, 0.65, 12);
    light(0, 2.45, 0.65, '#ffe6bd', 13, 6);
    light(-2.4, 3.6, -2.2, '#7fa2c4', 4, 7);
    const det = mk(62, { jacket: '#5a4c3c', pants: '#2b2723', suit: true });
    det.group.name = 'asks';
    det.group.position.set(0, -0.4, 1.95);
    det.group.rotation.y = Math.PI;
    sit(det);
    group.add(det.group);
  } else if (kind === 'boardroom') {
    hemi = 0.55;
    const plaster = std('#d8d4cb', 0.95), walnut = std('#5a3822', 0.35, 0.05), steel = std('#2a2e33', 0.35, 0.8), leather = std('#23262b', 0.55, 0.05);
    for (const sx of [-1, 1]) box(0.2, H, 9.6, plaster, sx * 6, H / 2, 0.8, true);
    box(12, H, 0.2, plaster, 0, H / 2, -4, true);
    for (let i = 0; i < 14; i++) box(0.8, 3.6, 0.05, i % 2 ? walnut : std('#51321e', 0.4), -5.45 + i * 0.84, 1.8, -3.87);
    // Glass wall over the city: one view for the day and one for the evening
    const view = (night: boolean): THREE.CanvasTexture => {
      const c = document.createElement('canvas');
      c.width = 1536; c.height = 512;
      const g = c.getContext('2d')!, sky = g.createLinearGradient(0, 0, 0, 512);
      (night ? ['#0a1030', '#2c2350', '#b0586a'] : ['#6fa9de', '#b3d3ec', '#efe3cf']).forEach((q, i) => sky.addColorStop(i / 2, q));
      g.fillStyle = sky;
      g.fillRect(0, 0, 1536, 512);
      let seed = 7;
      const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let row = 0; row < 3; row++) for (let x = -30; x < 1536;) {
        const bw = 46 + rnd() * 74, bh = (150 + rnd() * 190) * (1 - row * 0.2), top = 512 - bh, far = 2 - row;
        g.fillStyle = night ? ['#0d1226', '#151a35', '#262a4c'][far] : ['#5d7288', '#7f95aa', '#a7b8c7'][far];
        g.fillRect(x, top, bw, bh);
        for (let wy = top + 8; wy < 508; wy += 11) for (let wx = x + 5; wx < x + bw - 6; wx += 9) {
          if (night ? rnd() < 0.36 : rnd() < 0.8) { g.fillStyle = night ? `rgba(255,${190 + Math.floor(rnd() * 50)},120,${0.35 + rnd() * 0.6})` : `rgba(225,238,248,${0.12 + rnd() * 0.2})`; g.fillRect(wx, wy, 5, 6); }
        }
        x += bw + 3 + rnd() * 8;
      }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      return t;
    };
    for (const night of [false, true]) {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(12, 4), new THREE.MeshBasicMaterial({ map: view(night), toneMapped: false }));
      pane.position.set(0, 2.55, 5.6);
      pane.rotation.y = Math.PI;
      pane.name = night ? 'view:night' : 'view:day';
      group.add(pane);
    }
    for (let i = 0; i <= 6; i++) box(0.07, 4.1, 0.12, steel, -6 + i * 2, 2.5, 5.5);
    for (const y of [0.5, 4.55]) box(12, 0.09, 0.14, steel, 0, y, 5.5);
    box(12, 0.5, 0.3, walnut, 0, 0.25, 5.5);
    // The table: a long top with rounded ends on two steel feet
    const top = new THREE.Shape();
    top.moveTo(-1.9, -0.62); top.lineTo(1.9, -0.62); top.absarc(1.9, 0, 0.62, -Math.PI / 2, Math.PI / 2, false); top.lineTo(-1.9, 0.62); top.absarc(-1.9, 0, 0.62, Math.PI / 2, Math.PI * 1.5, false);
    const slab = new THREE.Mesh(new THREE.ExtrudeGeometry(top, { depth: 0.045, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 18 }), std('#6b4329', 0.22, 0.05));
    slab.rotation.x = -Math.PI / 2;
    slab.position.set(0, 0.735, 0.68);
    group.add(slab);
    for (const x of [-1.4, 1.4]) { box(0.12, 0.7, 0.5, steel, x, 0.37, 0.68); box(0.5, 0.03, 0.85, steel, x, 0.02, 0.68); }
    // Chairs, papers, laptops and water
    const chair = (x: number, z: number, back: number): void => {
      box(0.52, 0.08, 0.5, leather, x, 0.45, z);
      box(0.5, 0.72, 0.07, leather, x, 0.82, z + back * 0.27);
      cyl(0.03, 0.03, 0.4, steel, x, 0.22, z, 8);
      for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2, leg = box(0.3, 0.03, 0.045, steel, x + Math.cos(a) * 0.15, 0.035, z + Math.sin(a) * 0.15); leg.rotation.y = -a; }
    };
    for (const x of [-1.5, 0, 1.5]) { chair(x, -0.55, -1); chair(x, 1.95, 1); }
    const paper = std('#f3f0e8', 0.9), glass = new THREE.MeshStandardMaterial({ color: '#cfe4ee', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35 });
    for (const [x, z, a] of [[0.05, 0.36, 0.05], [0.0, 1.05, -0.06], [-1.5, 1.05, 0.04], [1.45, 1.02, 0.1], [-1.45, 0.36, -0.08]]) { const p = box(0.22, 0.008, 0.3, paper, x, 0.805, z); p.rotation.y = a; const pen = box(0.012, 0.012, 0.15, steel, x + 0.16, 0.808, z); pen.rotation.y = a + 0.3; }
    for (const [x, z] of [[-0.42, 0.45], [0.42, 1.0], [-1.1, 1.08], [1.1, 1.0]]) cyl(0.032, 0.028, 0.11, glass, x, 0.856, z, 12);
    cyl(0.055, 0.07, 0.24, glass, 0.75, 0.92, 0.68, 14);
    box(0.34, 0.012, 0.24, steel, 1.5, 0.808, 1.12); { const lid = box(0.34, 0.22, 0.01, steel, 1.5, 0.915, 0.98); lid.rotation.x = -0.25; }
    // A screen with the numbers on it, and a sideboard
    const chart = document.createElement('canvas');
    chart.width = 512; chart.height = 288;
    { const g = chart.getContext('2d')!; g.fillStyle = '#10161f'; g.fillRect(0, 0, 512, 288); g.fillStyle = '#e8edf2'; g.font = '700 24px sans-serif'; g.fillText('This quarter', 28, 44); [70, 92, 84, 120, 138, 131, 168].forEach((v, i) => { g.fillStyle = i === 6 ? '#ff8f6b' : '#4f86b5'; g.fillRect(32 + i * 66, 256 - v, 44, v); }); }
    const map = new THREE.CanvasTexture(chart);
    map.colorSpace = THREE.SRGBColorSpace;
    const tv = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.24), new THREE.MeshBasicMaterial({ map, toneMapped: false }));
    tv.position.set(-5.84, 1.9, 1.2);
    tv.rotation.y = Math.PI / 2;
    group.add(tv);
    box(0.05, 1.34, 2.3, steel, -5.88, 1.9, 1.2);
    box(0.5, 0.75, 2.4, walnut, 5.6, 0.38, 1.4);
    plant(5.2, 4.5); plant(-5.2, 4.5);
    for (const x of [-1.3, 1.3]) { cyl(0.012, 0.012, H - 2.75, steel, x, (H + 2.75) / 2, 0.68, 5); box(1.7, 0.06, 0.12, steel, x, 2.72, 0.68); box(1.62, 0.02, 0.08, new THREE.MeshBasicMaterial({ color: '#fff0d6' }), x, 2.685, 0.68); }
    light(-1.2, 2.6, 0.6, '#ffe9cc', 7, 7);
    light(1.2, 2.6, 0.6, '#ffe9cc', 7, 7);
    light(0, 3.6, 4.2, '#cfe0f2', 9, 9);
    light(0, 3.4, -2.6, '#ffe3bd', 6, 7);
    // Seats 0 to 7 are the people you might be meeting (only one shows at a time), then two colleagues of theirs
    const at = (idx: number, x: number, jacket: string, suit = true): void => { const q = mk(idx, { jacket, pants: suit ? jacket : '#1e2026', suit }); q.group.position.set(x, -0.4, 1.95); q.group.rotation.y = Math.PI + x * 0.12; sit(q); group.add(q.group); cast.push(q); };
    ([[45, '#26334d'], [19, '#5a2438'], [38, '#4c4a3a'], [47, '#2f4f55'], [24, '#55606b', false], [42, '#4a3c2c'], [55, '#33363d'], [44, '#17191f']] as [number, string, boolean?][]).forEach(([idx, jacket, suit]) => at(idx, 0, jacket, suit));
    at(56, -1.5, '#2b2f38');
    at(29, 1.5, '#3b4252');
  } else if (kind === 'court') {
    hemi = 0.72;
    const oak = std('#6d4526', 0.45);
    const oakD = std('#4a2d18', 0.45);
    const brass = std('#c9a24a', 0.3, 0.8);
    for (let i = 0; i < 9; i++) box(2.2, 3.2, 0.12, i % 2 ? oak : oakD, -9.7 + i * 2.42, 1.6, D / 2 - 0.15);
    box(7, 1.9, 1.5, oakD, 0, 0.95, 5.6, true);
    box(7.3, 0.12, 1.8, oak, 0, 1.95, 5.6);
    cyl(0.95, 0.95, 0.1, brass, 0, 3.95, D / 2 - 0.25, 28).rotation.x = Math.PI / 2;
    cyl(0.7, 0.7, 0.12, std('#1f3352', 0.5), 0, 3.95, D / 2 - 0.27, 28).rotation.x = Math.PI / 2;
    for (const sx of [-4.4, 4.4]) { cyl(0.04, 0.04, 3.4, brass, sx, 1.7, 6.9, 8); box(0.9, 1.5, 0.05, std(sx < 0 ? '#1f3352' : '#7a2430', 0.8), sx + 0.45, 2.6, 6.9); }
    box(0.4, 0.05, 0.12, oakD, 0.9, 2.05, 5.3);
    // The witness box: a step up, three sides to hold on to, and nowhere to look but at everybody
    box(1.9, 0.2, 1.7, oakD, -5.6, 0.1, 4.9, true);
    box(1.9, 0.95, 0.1, oak, -5.6, 0.6, 4.07, true);
    for (const sx of [-0.9, 0.9]) box(0.1, 0.95, 1.6, oakD, -5.6 + sx, 0.6, 4.9, true);
    box(2.0, 0.07, 0.24, oakD, -5.6, 1.1, 4.1);
    for (const sx of [-0.9, 0.9]) box(0.2, 0.07, 1.6, oakD, -5.6 + sx, 1.1, 4.9);
    cyl(0.012, 0.012, 0.3, brass, -4.98, 1.27, 4.1, 6); cyl(0.03, 0.03, 0.07, std('#15161a', 0.5), -4.98, 1.44, 4.1, 8);
    for (const [x, y] of [[7.6, 0.35], [9.1, 0.8]]) box(1.5, y, 8, oakD, x, y / 2, 1.2, true);
    box(0.14, 1.0, 8.2, oak, 6.7, 0.5, 1.2, true);
    for (const x of [-3, 2.6]) {
      box(2.8, 0.1, 1.0, oak, x, 0.85, 0.9);
      box(2.6, 0.8, 0.08, oakD, x, 0.42, 1.3);
      registerBoxSolid(2.8, 0.9, 1.0, x, 0.45, 0.9);
      box(0.4, 0.03, 0.3, std('#efe9da'), x - 0.5, 0.92, 0.85);
    }
    for (const [x, w] of [[-6.2, 8], [5.8, 8.6]]) box(w, 0.95, 0.12, oak, x, 0.48, -2.3, true);
    for (const z of [-3.7, -5.2]) for (const x of [-5.8, 5.4]) {
      box(7, 0.1, 0.6, oak, x, 0.5, z);
      box(7, 0.74, 0.1, oakD, x, 0.83, z - 0.32);
      for (const e of [-3.38, 0, 3.38]) box(0.1, 0.5, 0.6, oakD, x + e, 0.25, z);
      registerBoxSolid(7, 1.1, 0.7, x, 0.55, z - 0.05);
    }
    for (const x of [-10.8, 10.8]) for (const z of [-4, 0, 4]) box(0.06, 2.3, 1.5, new THREE.MeshBasicMaterial({ color: '#dfeaf2' }), x * 1.0165, 2.7, z), box(0.04, 2.46, 1.66, oakD, x * 1.0165, 2.7, z);
    light(0, 4.3, 3.4, '#fff0d2', 20, 12);
    light(7.4, 4.1, 1.2, '#ffe9c4', 15, 9);
    light(-3, 4.2, 0.2, '#ffeccb', 15, 10);
    light(0, 4.2, -4.6, '#ffe6bf', 10, 10);
    const put = (idx: number, x: number, y: number, z: number, yaw: number, seated: boolean, wear?: Uniform): Person => {
      const q = mk(idx, wear);
      q.group.position.set(x, y - (seated ? 0.42 : 0), z);
      q.group.rotation.y = yaw;
      if (seated) sit(q);
      group.add(q.group);
      return q;
    };
    put(33, 0, 1.36, 6.6, Math.PI, true, { jacket: '#101014', pants: '#101014' });
    put(51, 2.6, 0.02, -0.1, 0.1, false, { jacket: '#1d2a45', pants: '#1a2338', suit: true });
    put(41, -4.1, 0.02, -0.1, 0, false, { jacket: '#4a2230', pants: '#1d1b22', suit: true });
    put(72, -10.0, 0.02, 1.5, Math.PI / 2, false, { jacket: '#1b2a4a', pants: '#151c2c', hat: '#111827', stripe: '#c8d2e0' });
    for (let i = 0; i < 12; i++) cast.push(put(61 + i * 5, i < 6 ? 7.5 : 9.0, i < 6 ? 0.36 : 0.81, -2.1 + (i % 6) * 1.32, -Math.PI / 2, true));
    for (let i = 0; i < 9; i++) put(15 + i * 7, -8.4 + (i % 5) * 1.5 + (i > 4 ? 11.6 : 0), 0.04, i % 2 ? -3.7 : -5.2, 0, true);
  } else {
    // ================= JAIL / POLICE STATION (SEALED WALLS, ZERO INVISIBLE WALLS, SOLID PROPS) =================
    hemi = 0.62;
    const concreteDiv = std('#475569', 0.82, 0.08);
    const steelDark = std('#1e293b', 0.38, 0.78);
    const steelLight = std('#cbd5e1', 0.25, 0.85);
    const glassSec = new THREE.MeshStandardMaterial({ color: '#93c5fd', transparent: true, opacity: 0.24, roughness: 0.08, metalness: 0.3 });

    // Precinct booking partition at z = -1.5 with an OPEN 2.8m security gate at x = +3.6 .. +6.4 so visitors can walk through cleanly!
    box(14.6, 1.25, 0.28, std('#334155', 0.65), -3.7, 0.625, -1.5, true);
    box(14.6, 1.35, 0.08, glassSec, -3.7, 1.92, -1.5);
    box(14.6, 0.1, 0.22, steelDark, -3.7, 2.64, -1.5);
    box(4.6, 1.25, 0.28, std('#334155', 0.65), 8.7, 0.625, -1.5, true);
    box(4.6, 1.35, 0.08, glassSec, 8.7, 1.92, -1.5);
    box(4.6, 0.1, 0.22, steelDark, 8.7, 2.64, -1.5);
    // Gate frame posts & header across x = 3.6 .. 6.4
    for (const gx of [3.6, 6.4]) box(0.18, 2.7, 0.32, steelDark, gx, 1.35, -1.5, true);
    box(3.0, 0.24, 0.32, steelDark, 5.0, 2.64, -1.5);

    // Booking desk + monitor + waiting bench
    counter(6.2, -5.0, -5.0, '#273142', '#94a3b8');
    box(0.55, 0.38, 0.08, steelDark, -4.1, 1.36, -5.0);
    box(0.48, 0.3, 0.04, new THREE.MeshBasicMaterial({ color: '#38bdf8' }), -4.1, 1.36, -5.05);
    box(2.8, 0.48, 0.72, std('#334155', 0.7), 7.2, 0.24, -5.6, true); // lobby waiting bench
    box(0.08, 0.65, 0.55, new THREE.MeshBasicMaterial({ color: '#2563eb' }), W / 2 - 0.04, 3.55, -3);
    neon(name, 0, 4.1, -D / 2 + 0.2, 4.8, 0);

    // THREE FULLY SEALED HOLDING CELLS ALONG BACK WALL (z = 3.0 .. 8.0, full width -11 .. +11)
    // Cell 0: -11.0 .. -3.66 | Cell 1: -3.66 .. +3.66 | Cell 2: +3.66 .. +11.0
    // 1) Solid FULL-HEIGHT (H = 5.2), FULL-DEPTH (z = 2.9 .. 8.1) dividing walls sealed flush to back wall & ceiling!
    for (const dx of [-3.66, 3.66]) {
      box(0.24, H, 5.2, concreteDiv, dx, H / 2, 5.5, true);
      box(0.3, 0.16, 5.2, steelDark, dx, 0.08, 5.5);
    }

    // 2) Full-width concrete bulkhead above the bars (y = 3.4 .. H = 5.2) + continuous solid bar collider!
    box(W, H - 3.4, 0.28, concreteDiv, 0, 3.4 + (H - 3.4) / 2, 3.0, true);
    box(W, 0.14, 0.26, steelDark, 0, 3.4, 3.0);
    box(W, 0.12, 0.24, steelDark, 0, 0.06, 3.0);
    box(W, 0.08, 0.14, steelDark, 0, 1.2, 3.0);
    box(W, 0.08, 0.14, steelDark, 0, 2.35, 3.0);
    // Solid continuous bar collider at z = 3.0 so nobody can ever walk or jump through cell bars!
    registerBoxSolid(W, H, 0.26, 0, H / 2, 3.0);

    const cellCenters = [-7.33, 0, 7.33];
    cellCenters.forEach((cx, ci) => {
      // Heavy vertical bars across each cell (spacing 0.42m)
      for (let bx = cx - 3.35; bx <= cx + 3.35; bx += 0.42) {
        cyl(0.036, 0.036, 3.4, steelDark, bx, 1.7, 3.0, 8);
      }
      // Cell number plate above the bars
      const cTex = makeStoreSignTex(`CELL 0${ci + 1}`, 'AVERON PRECINCT', '#0f172a', '#38bdf8');
      if (cTex) {
        const cm = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.36), new THREE.MeshBasicMaterial({ map: cTex, toneMapped: false }));
        cm.position.set(cx, 3.85, 2.84);
        cm.rotation.y = Math.PI;
        group.add(cm);
      }

      // Sculpted steel prison bunk bed (posts touching floor, mattresses, pillows, ladder — full solid collider!)
      const bx = cx - 2.15;
      const bz = 6.95;
      registerBoxSolid(2.15, 2.1, 1.02, bx, 1.05, bz);
      for (const [px, pz] of [[-1.02, -0.46], [1.02, -0.46], [-1.02, 0.46], [1.02, 0.46]]) {
        box(0.08, 2.1, 0.08, steelDark, bx + px, 1.05, bz + pz);
      }
      // Lower & upper bunks with mattress + folded blanket + pillow
      for (const by of [0.46, 1.48]) {
        box(2.04, 0.08, 0.92, steelDark, bx, by, bz);
        box(1.94, 0.16, 0.84, std('#cbd5e1', 0.85), bx, by + 0.12, bz);
        box(0.45, 0.1, 0.65, std('#f8fafc', 0.9), bx - 0.68, by + 0.22, bz);
        box(0.85, 0.17, 0.85, std('#475569', 0.9), bx + 0.42, by + 0.13, bz);
      }
      // Side bunk ladder rungs
      for (const ry of [0.4, 0.78, 1.16]) box(0.05, 0.05, 0.4, steelLight, bx + 1.03, ry, bz - 0.2);

      // Sculpted stainless-steel prison toilet + integrated basin combo flush against back wall (replaces plain white cube!)
      const tx = cx + 2.3;
      const tz = 7.45;
      registerBoxSolid(0.72, 1.3, 0.82, tx, 0.65, tz + 0.08);
      // Back stainless plumbing tower flush to z = 8.0
      box(0.58, 1.22, 0.26, steelLight, tx, 0.61, 7.85);
      // Integrated sink basin + chrome faucet
      box(0.54, 0.16, 0.32, std('#94a3b8', 0.25, 0.8), tx, 0.98, 7.62);
      cyl(0.025, 0.025, 0.16, steelLight, tx, 1.15, 7.72, 8);
      // Sculpted toilet base + tapered bowl + seat rim
      cyl(0.22, 0.26, 0.42, steelLight, tx, 0.21, 7.38, 14);
      cyl(0.25, 0.2, 0.14, std('#e2e8f0', 0.25, 0.65), tx, 0.46, 7.38, 14);
      cyl(0.18, 0.18, 0.02, std('#334155', 0.3, 0.6), tx, 0.535, 7.38, 12);
      // Polished stainless steel wall mirror above sink
      box(0.42, 0.56, 0.03, std('#e2e8f0', 0.06, 0.95), tx, 1.66, 7.96);

      // Bolted steel cell bench against the right dividing wall
      box(0.46, 0.46, 1.35, std('#475569', 0.55, 0.45), cx + 3.2, 0.23, 4.9, true);
    });

    light(-4, 3.9, -4, '#dbeafe', 20, 13);
    light(4, 3.9, 5, '#cfe0ff', 20, 14);
    light(-7.3, 3.9, 5.5, '#e2e8f0', 18, 10);
    light(0, 3.9, 1.2, '#dbeafe', 14, 11);

    person('sergeant', 'Sgt. Brooks', 'Desk Sergeant', 'sergeant', -5.0, -6.15, 0, 71, 'idle', ['Keep it civil.', 'Fines are paid at the desk.', 'Drive sober, folks.'], '#1e3a8a');
    // Right outside the holding cell, where people can talk to him through the bars
    person('guard', 'Officer Dunn', 'Custody officer', 'guard', -6.6, 1.75, 0, 13, 'idle', ['Quiet in there.', 'The van to Greywater goes at six.', 'Mind the step.'], '#1e3a8a');
    spot('desk', 'Press E — Desk Sergeant', -3.4, -3.6, 2.8);
  }

  if (!['court', 'interview', 'debate', 'boardroom'].includes(kind)) exitSpot();

  const mg = 0.55;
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
    solids,
    npcs,
    spots,
    hemi,
    music,
    cast,
  };
  // Exact physical interior of Cell 0: x ∈ [-11.0, -3.78], z ∈ [3.12, 8.0] — ZERO invisible wall!
  if (kind === 'jail') {
    def.cell = {
      minX: origin.x - 10.65,
      maxX: origin.x - 4.05,
      minZ: origin.z + 3.45,
      maxZ: origin.z + 7.65,
    };
  }
  return def;
}
