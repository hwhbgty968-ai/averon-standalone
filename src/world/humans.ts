import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Procedural, smooth human figures (no box limbs). Everything is lofted/sculpted from tapered rings and
 * ellipsoids, painted with vertex colours and merged into a handful of meshes per person
 * (body, 2 arms, 2 legs) so a whole crowd stays cheap. Units are metres; the figure faces +Z.
 */

export interface Human {
  group: THREE.Group;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
}

type Ring = [number, number, number, number?]; // y, rx, rz, zCentre

const SEG = 22;

function paint(g: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const c = new THREE.Color(hex);
  const n = g.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    a[i * 3] = c.r;
    a[i * 3 + 1] = c.g;
    a[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

function clean(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (g.getAttribute('uv')) g.deleteAttribute('uv');
  return g;
}

/** Smooth closed surface through elliptical rings, ordered top to bottom or bottom to top. */
function loft(rings: Ring[], color: string, x = 0, y = 0, z = 0): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const first = rings[0];
  const last = rings[rings.length - 1];
  // apex of first ring
  pos.push(x, y + first[0], z + (first[3] ?? 0));
  for (const [ry, rx, rz, zc = 0] of rings) {
    for (let j = 0; j < SEG; j++) {
      const a = (j / SEG) * Math.PI * 2;
      pos.push(x + Math.cos(a) * rx, y + ry, z + zc + Math.sin(a) * rz);
    }
  }
  const lastApex = pos.length / 3;
  pos.push(x, y + last[0], z + (last[3] ?? 0));
  const down = first[0] > last[0];
  const tri = (a: number, b: number, c: number): void => {
    if (down) idx.push(a, c, b);
    else idx.push(a, b, c);
  };
  for (let j = 0; j < SEG; j++) tri(0, 1 + j, 1 + ((j + 1) % SEG));
  for (let i = 0; i < rings.length - 1; i++) {
    const a0 = 1 + i * SEG;
    const b0 = 1 + (i + 1) * SEG;
    for (let j = 0; j < SEG; j++) {
      const j1 = (j + 1) % SEG;
      tri(a0 + j, b0 + j, a0 + j1);
      tri(a0 + j1, b0 + j, b0 + j1);
    }
  }
  const lb = 1 + (rings.length - 1) * SEG;
  for (let j = 0; j < SEG; j++) tri(lastApex, lb + ((j + 1) % SEG), lb + j);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return paint(g, color);
}

function ell(color: string, rx: number, ry: number, rz: number, x: number, y: number, z: number, rotX = 0, rotZ = 0): THREE.BufferGeometry {
  const g = clean(new THREE.SphereGeometry(1, 16, 12));
  g.scale(rx, ry, rz);
  if (rotX) g.rotateX(rotX);
  if (rotZ) g.rotateZ(rotZ);
  g.translate(x, y, z);
  return paint(g, color);
}

function shade(hex: string, k: number): string {
  const c = new THREE.Color(hex);
  c.multiplyScalar(k);
  return '#' + c.getHexString();
}

let sharedMat: THREE.MeshStandardMaterial | null = null;
function material(): THREE.MeshStandardMaterial {
  if (!sharedMat) sharedMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.0, envMapIntensity: 0.9 });
  return sharedMat;
}

function mesh(parts: THREE.BufferGeometry[], parent: THREE.Object3D): THREE.Mesh {
  const merged = mergeGeometries(parts.map((p) => clean(p)), false);
  for (const p of parts) p.dispose();
  const m = new THREE.Mesh(merged, material());
  m.castShadow = true;
  parent.add(m);
  return m;
}

function pivot(x: number, y: number, parent: THREE.Object3D): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BufferGeometry(), material());
  m.frustumCulled = false;
  m.position.set(x, y, 0);
  parent.add(m);
  return m;
}

function sub(parent: THREE.Mesh, y: number): THREE.Object3D {
  const o = new THREE.Object3D();
  o.position.y = y;
  parent.add(o);
  parent.userData.lower = o;
  return o;
}

const JACKETS = ['#27303d', '#a8343b', '#2f6b55', '#c19a5a', '#2f4f86', '#dfe4ea', '#5f3a7d', '#3b3f46', '#8a5a3a'];
const TROUSERS = ['#1d2330', '#c9b99a', '#17181c', '#6d6a5a', '#3c4a63', '#4b3f36', '#8b8f96', '#2e3a2c'];
const SKINS = ['#f0cdb2', '#e0b38f', '#c68e66', '#a8714d', '#7a4c32', '#5a3624'];
const HAIRS = ['#16120f', '#3a2618', '#8a6034', '#241c18', '#b88a52', '#58585c'];
const SHOES = ['#15171c', '#ececf0', '#5a3a26', '#1f3a5f'];

export interface Uniform {
  jacket: string;
  pants: string;
  hat?: string;
  stripe?: string;
}

export function buildHuman(idx: number, isPlayer: boolean, uniform?: Uniform): Human {
  const outer = new THREE.Group();
  const root = new THREE.Group();
  const widthVar = 0.96 + (idx % 4) * 0.025;
  root.scale.set(1.36 * widthVar, 1.36, 1.36);
  outer.add(root);

  const fem = !isPlayer && idx % 2 === 1;
  const jacketC = uniform?.jacket ?? (isPlayer ? '#1f3d66' : JACKETS[idx % JACKETS.length]);
  const pantsC = uniform?.pants ?? TROUSERS[(idx * 3 + 1) % TROUSERS.length];
  const skinC = SKINS[(idx * 5 + (idx >> 2)) % SKINS.length];
  const hairC = HAIRS[(idx * 7 + 2) % HAIRS.length];
  const shoeC = SHOES[idx % SHOES.length];
  const shortSleeve = !uniform && !isPlayer && idx % 3 === 0;
  const jacketStyle = !shortSleeve;
  const lipC = shade(skinC, 0.78);
  const skinShadow = shade(skinC, 0.9);

  const sh = fem ? 0.92 : 1; // shoulder / chest width factor
  const hp = fem ? 1.07 : 1;
  const ws = fem ? 0.93 : 1;

  // ---------------- body (torso, hips, neck, head, hair, extras) ----------------
  const body: THREE.BufferGeometry[] = [];

  // pelvis in trousers
  body.push(loft([[0.86, 0.1 * hp, 0.07], [0.9, 0.155 * hp, 0.1], [0.98, 0.172 * hp, 0.11], [1.06, 0.16 * hp, 0.104]], pantsC));
  // torso (clothing shell), slightly rounded, narrower waist, chest, sloped shoulders
  const t = jacketStyle ? 1.03 : 1.0;
  const hemY = jacketStyle ? 0.96 : 1.0;
  body.push(
    loft(
      [
        [hemY, 0.172 * hp * t, 0.112 * t],
        [1.06, 0.168 * hp * t, 0.11 * t],
        [1.14, 0.148 * ws * t, 0.1 * t],
        [1.27, 0.158 * sh * t, 0.108 * t, 0.004],
        [1.38, 0.176 * sh * t, 0.114 * t, 0.008],
        [1.45, 0.188 * sh * t, 0.1 * t],
        [1.49, 0.14 * sh * t, 0.082 * t],
        [1.52, 0.07, 0.064],
      ],
      jacketC
    )
  );
  if (fem) body.push(ell(jacketC, 0.062, 0.05, 0.03, -0.06, 1.34, 0.093), ell(jacketC, 0.062, 0.05, 0.03, 0.06, 1.34, 0.093));
  // belt
  if (jacketStyle ? idx % 4 !== 0 : true) body.push(loft([[1.065, 0.17 * hp * t + 0.004, 0.112 * t + 0.004], [1.095, 0.17 * hp * t + 0.004, 0.112 * t + 0.004]], '#16181c'));
  // collar / neckline
  body.push(loft([[1.5, 0.082, 0.07], [1.535, 0.068, 0.058]], isPlayer ? '#f0b940' : shade(jacketC, 1.1)));
  // neck
  body.push(loft([[1.5, 0.048, 0.05, 0.005], [1.56, 0.044, 0.046, 0.01], [1.6, 0.046, 0.05, 0.015]], skinShadow));

  // head: smooth skull with a defined jaw and chin
  const R = 0.108;
  const hg = clean(new THREE.SphereGeometry(1, 34, 24));
  hg.deleteAttribute('normal');
  const head = mergeVertices(hg, 1e-4);
  const hp3 = head.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < hp3.count; i++) {
    v.fromBufferAttribute(hp3, i);
    let { x, y, z } = v;
    y *= 1.14;
    x *= 0.84;
    if (y < 0) {
      const tt = Math.min(1, -y / 1.14);
      x *= 1 - 0.3 * Math.pow(tt, 1.5);
      z *= 1 - 0.1 * tt;
      if (tt > 0.75 && z > 0) z += 0.05 * (tt - 0.75);
    }
    if (y > 0.1 && y < 0.4 && z > 0.4) z *= 1.03; // brow
    hp3.setXYZ(i, x * R, y * R + 1.665, z * R * 0.98);
  }
  head.computeVertexNormals();
  body.push(paint(head, skinC));

  // face
  const eyeY = 1.675;
  for (const sx of [-1, 1]) {
    body.push(ell('#f4f1ec', 0.018, 0.011, 0.01, sx * 0.037, eyeY, 0.098));
    body.push(ell(idx % 3 === 0 ? '#3b6a8a' : '#2a1b12', 0.0105, 0.0105, 0.008, sx * 0.037, eyeY, 0.105));
    body.push(ell(shade(hairC, 0.85), 0.022, 0.0045, 0.008, sx * 0.037, eyeY + 0.026, 0.098, 0, sx * -0.12));
    body.push(ell(skinShadow, 0.011, 0.02, 0.01, sx * 0.093, 1.655, -0.006)); // ears
  }
  body.push(ell(skinShadow, 0.014, 0.022, 0.016, 0, 1.652, 0.104, -0.35)); // nose bridge+tip
  body.push(ell(skinShadow, 0.016, 0.012, 0.013, 0, 1.636, 0.113));
  body.push(ell(lipC, 0.026, 0.006, 0.008, 0, 1.606, 0.098));
  body.push(ell(shade(lipC, 1.1), 0.022, 0.006, 0.008, 0, 1.594, 0.097));

  // hair & headwear
  const hairStyle = isPlayer ? 0 : fem ? [1, 2, 3, 1, 5][(idx >> 1) % 5] : [0, 4, 0, 0, 6][(idx >> 1) % 5];
  const cap = (scale: number, theta: number, tilt: number, col: string, yOff = 0): THREE.BufferGeometry => {
    const g = clean(new THREE.SphereGeometry(1, 30, 18, 0, Math.PI * 2, 0, theta));
    g.scale(R * 1.06 * 0.84 * scale, R * 1.12 * scale, R * 1.08 * scale);
    g.rotateX(tilt);
    g.translate(0, 1.672 + yOff, -0.01);
    return paint(g, col);
  };
  if (hairStyle === 0) body.push(cap(1.02, 1.95, -0.42, hairC));
  if (hairStyle === 4) body.push(cap(1.0, 1.7, -0.35, shade(hairC, 1.3))); // buzz cut
  if (hairStyle === 1) {
    body.push(cap(1.03, 1.95, -0.42, hairC));
    body.push(loft([[1.66, 0.1, 0.04, -0.075], [1.56, 0.105, 0.05, -0.085], [1.44, 0.098, 0.05, -0.085], [1.36, 0.07, 0.04, -0.075]], hairC));
  }
  if (hairStyle === 2) {
    body.push(cap(1.03, 1.95, -0.42, hairC));
    body.push(ell(hairC, 0.05, 0.05, 0.05, 0, 1.76, -0.085));
  }
  if (hairStyle === 3) {
    body.push(cap(1.03, 1.95, -0.42, hairC));
    body.push(loft([[1.7, 0.028, 0.028, -0.115], [1.6, 0.034, 0.034, -0.14], [1.5, 0.03, 0.03, -0.145], [1.42, 0.01, 0.01, -0.14]], hairC));
  }
  if (hairStyle === 5) {
    body.push(cap(1.06, 1.95, -0.42, hairC));
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2;
      body.push(ell(hairC, 0.048, 0.048, 0.048, Math.cos(a) * 0.085, 1.745 + (k % 2) * 0.012, Math.sin(a) * 0.085 - 0.012));
    }
    body.push(ell(hairC, 0.06, 0.05, 0.06, 0, 1.79, -0.01));
  }
  if (hairStyle === 6) {
    body.push(cap(1.03, 1.95, -0.42, hairC));
    body.push(ell(shade(hairC, 0.9), 0.1, 0.03, 0.03, 0, 1.73, 0.085)); // quiff
  }
  // glasses
  if (!isPlayer && idx % 5 === 0) {
    for (const sx of [-1, 1]) body.push(ell('#0e1218', 0.03, 0.019, 0.006, sx * 0.039, eyeY, 0.113));
    body.push(ell('#0e1218', 0.012, 0.003, 0.004, 0, eyeY + 0.004, 0.115));
  } else if (!isPlayer && idx % 7 === 3) {
    for (const sx of [-1, 1]) {
      const r = clean(new THREE.TorusGeometry(0.027, 0.0028, 8, 18));
      r.translate(sx * 0.039, eyeY, 0.114);
      body.push(paint(r, '#2a2d33'));
    }
    body.push(ell('#2a2d33', 0.012, 0.003, 0.004, 0, eyeY + 0.006, 0.115));
  }
  // accessories
  const k = isPlayer ? -1 : idx % 6;
  if (k === 1) body.push(ell(['#c2410c', '#1d4ed8', '#15803d'][idx % 3], 0.13, 0.19, 0.07, 0, 1.28, -0.14)); // backpack
  if (k === 2) {
    const capM = ['#b91c1c', '#0f766e', '#1e293b'][idx % 3];
    const c = clean(new THREE.SphereGeometry(1, 26, 14, 0, Math.PI * 2, 0, 1.55));
    c.scale(R * 1.1 * 0.86, R * 1.1, R * 1.1);
    c.rotateX(-0.2);
    c.translate(0, 1.68, -0.01);
    body.push(paint(c, capM));
    body.push(ell(capM, 0.085, 0.006, 0.07, 0, 1.688, 0.11, 0.05));
  }
  if (uniform?.hat) {
    const hc = clean(new THREE.SphereGeometry(1, 26, 14, 0, Math.PI * 2, 0, 1.75));
    hc.scale(R * 1.14 * 0.88, R * 1.12, R * 1.14);
    hc.rotateX(-0.15);
    hc.translate(0, 1.685, -0.005);
    body.push(paint(hc, uniform.hat));
    body.push(ell(uniform.hat, 0.1, 0.007, 0.075, 0, 1.688, 0.1, 0.06));
  }
  if (uniform?.stripe) {
    body.push(loft([[1.2, 0.152 * 1.05, 0.102 * 1.05], [1.245, 0.152 * 1.05, 0.102 * 1.05]], uniform.stripe));
    body.push(loft([[1.34, 0.172 * 1.05, 0.112 * 1.05], [1.385, 0.172 * 1.05, 0.112 * 1.05]], uniform.stripe));
  }
  const bodyMesh = mesh(body, root);

  // ---------------- arms ----------------
  const mkArm = (side: number): THREE.Mesh => {
    const arm = pivot(side * (0.2 * sh + 0.012), 1.44, root);
    const sleeve = jacketC;
    const upper: THREE.BufferGeometry[] = [
      ell(sleeve, 0.056, 0.06, 0.056, 0, -0.01, 0), // deltoid cap
      loft([[0, 0.06, 0.058], [-0.08, 0.063, 0.061], [-0.18, 0.054, 0.052], [-0.3, 0.045, 0.045]], shortSleeve ? skinC : sleeve),
      ell(shortSleeve ? skinC : sleeve, 0.048, 0.048, 0.048, 0, -0.3, 0),
    ];
    if (shortSleeve) upper.push(loft([[0, 0.066, 0.064], [-0.075, 0.069, 0.067], [-0.13, 0.062, 0.06]], sleeve));
    mesh(upper, arm);
    const el = sub(arm, -0.3);
    const fore: THREE.BufferGeometry[] = [loft([[0, 0.045, 0.045], [-0.07, 0.046, 0.044], [-0.18, 0.036, 0.034], [-0.265, 0.029, 0.029]], skinC)];
    if (!shortSleeve) fore.push(loft([[0, 0.05, 0.05], [-0.07, 0.05, 0.048], [-0.2, 0.04, 0.038]], sleeve));
    // hand + thumb
    fore.push(ell(skinC, 0.03, 0.052, 0.015, 0, -0.315, 0.004));
    fore.push(ell(skinC, 0.011, 0.028, 0.012, side * -0.03, -0.29, 0.012, 0, side * 0.35));
    mesh(fore, el);
    return arm;
  };
  const leftArm = mkArm(-1);
  const rightArm = mkArm(1);
  if (k === 4) {
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.06), new THREE.MeshStandardMaterial({ color: '#7c2d12', roughness: 0.6 }));
    bag.position.set(0, -0.36, 0);
    (rightArm.userData.lower as THREE.Object3D).add(bag);
  }

  // ---------------- legs ----------------
  const mkLeg = (side: number): THREE.Mesh => {
    const leg = pivot(side * 0.085 * hp, 0.93, root);
    mesh(
      [
        loft([[0.02, 0.096 * hp, 0.096], [-0.12, 0.09 * hp, 0.09], [-0.3, 0.074, 0.074], [-0.47, 0.058, 0.058]], pantsC),
        ell(pantsC, 0.06, 0.06, 0.06, 0, -0.47, 0),
      ],
      leg
    );
    const kn = sub(leg, -0.47);
    mesh(
      [
        loft([[0, 0.058, 0.058], [-0.1, 0.061, 0.06, -0.005], [-0.25, 0.046, 0.046], [-0.38, 0.039, 0.039]], pantsC),
        ell(shoeC, 0.046, 0.042, 0.115, 0, -0.405, 0.04), // shoe
        ell(shade(shoeC, 0.45), 0.048, 0.013, 0.12, 0, -0.446, 0.042), // sole
      ],
      kn
    );
    return leg;
  };
  const leftLeg = mkLeg(-1);
  const rightLeg = mkLeg(1);

  void bodyMesh;
  return { group: outer, leftArm, rightArm, leftLeg, rightLeg };
}
