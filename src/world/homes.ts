import * as THREE from 'three';
import { addAsphalt } from './asphalt';
import { LeafCards, seeded } from './foliage';
import { HOME_SITES, type HomeSite } from '../systems/places';
import { HOUSING } from '../systems/catalogs';
import { createHomeWindowTextures, createSkyscraperFacadeTextures } from './textures';

const M = (color: string, rough = 0.85, metal = 0): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });

interface HomeRec {
  site: HomeSite;
  group: THREE.Group;
  extras: THREE.Group;
  sign: { ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture };
}

/** The two residential districts: Willow Heights (north) and Coral Bay (south, by the water). */
export class HomesDistrict {
  private homes: HomeRec[] = [];
  private glass = new THREE.MeshStandardMaterial({ ...createHomeWindowTextures(), roughness: 0.12, metalness: 0.15, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.0 });
  private railing = new THREE.MeshStandardMaterial({ color: '#a9c4cf', roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.38 });
  private trim = M('#f3f0e8', 0.6);
  private darkTrim = M('#2b2f36', 0.5, 0.3);
  public zones: { pos: THREE.Vector3; id: string; name: string }[] = [];

  constructor(
    private scene: THREE.Scene,
    private windowMats: THREE.MeshStandardMaterial[],
    private colliders: THREE.Box3[],
    private blockRects: { x: number; z: number; w: number; d: number }[]
  ) {
    this.windowMats.push(this.glass);
  }

  private box(g: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y + h / 2, z);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  }

  private gable(g: THREE.Object3D, w: number, d: number, rh: number, x: number, y: number, z: number, mat: THREE.Material): void {
    const shape = new THREE.Shape();
    shape.moveTo(-d / 2 - 0.6, 0);
    shape.lineTo(d / 2 + 0.6, 0);
    shape.lineTo(0, rh);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: w + 1.2, bevelEnabled: false });
    geo.translate(0, 0, -(w + 1.2) / 2);
    const m = new THREE.Mesh(geo, mat);
    m.rotation.y = Math.PI / 2;
    m.position.set(x, y, z);
    m.castShadow = true;
    g.add(m);
  }

  /**
   * A real window: glass set back inside a frame, glazing bars and a sill. `y` is its bottom edge and `z` the wall face.
   * Wide panes look into a living room, small ones each get their own curtains, blinds or dark room.
   */
  private window(g: THREE.Object3D, w: number, h: number, x: number, y: number, z: number, wide = false, shutters?: THREE.Material): void {
    const pane = new THREE.PlaneGeometry(w, h);
    const uv = pane.getAttribute('uv') as THREE.BufferAttribute;
    const cell = Math.abs(Math.round(x * 7.3 + y * 5.1 + w * 3)) % 4;
    for (let i = 0; i < uv.count; i++) {
      if (wide) uv.setXY(i, 0.004 + uv.getX(i) * 0.992, 0.004 + uv.getY(i) * 0.49);
      else uv.setXY(i, (cell + 0.01 + uv.getX(i) * 0.98) / 4, 0.504 + uv.getY(i) * 0.492);
    }
    const glass = new THREE.Mesh(pane, this.glass);
    glass.position.set(x, y + h / 2, z + 0.03);
    glass.receiveShadow = true;
    g.add(glass);
    const m = wide ? this.darkTrim : this.trim;
    const f = 0.12;
    this.box(g, w + f * 2, f, 0.16, x, y + h, z + 0.08, m);
    this.box(g, w + f * 2, f, 0.16, x, y - f, z + 0.08, m);
    for (const s of [-1, 1]) this.box(g, f, h, 0.16, x + s * (w + f) / 2, y, z + 0.08, m);
    if (wide) {
      const n = Math.max(2, Math.round(w / 2.4));
      for (let i = 1; i < n; i++) this.box(g, 0.08, h, 0.1, x - w / 2 + (w / n) * i, y, z + 0.06, m);
      return;
    }
    this.box(g, 0.06, h, 0.07, x, y, z + 0.06, m);
    this.box(g, w, 0.06, 0.07, x, y + h * 0.62, z + 0.06, m);
    this.box(g, w + 0.5, 0.1, 0.32, x, y - f - 0.1, z + 0.14, m); // sill
    if (shutters) for (const s of [-1, 1]) this.box(g, 0.42, h + 0.16, 0.08, x + s * (w / 2 + f + 0.24), y - 0.08, z + 0.05, shutters);
  }

  private windowsFront(g: THREE.Object3D, w: number, d: number, floors: number, fh: number, cols: number, skipGround = false, shutters?: THREE.Material): void {
    const gw = Math.min(1.7, (w - 2) / cols - 0.7);
    for (let f = skipGround ? 1 : 0; f < floors; f++) {
      for (let c = 0; c < cols; c++) {
        const x = -w / 2 + (w / cols) * (c + 0.5);
        if (f === 0 && Math.abs(x) < 1.6) continue; // door
        this.window(g, gw, 1.5, x, f * fh + 1.1, d / 2, false, shutters);
      }
    }
  }

  private tree(g: THREE.Object3D, x: number, z: number, s = 1): void {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * s, 0.26 * s, 2.4 * s, 8), M('#5a4330', 0.9));
    trunk.position.set(x, 1.2 * s, z);
    g.add(trunk);
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.35 * s, 1), M('#2f6230', 0.95));
    crown.position.set(x, 3.4 * s, z);
    crown.scale.y = 0.9;
    crown.castShadow = true;
    const leaves = new LeafCards();
    leaves.clump(new THREE.Vector3(x, 3.4 * s, z), 1.7 * s, 46, 1.15 * s, new THREE.Color('#4c8a43'), new THREE.Vector3(x, 2.8 * s, z), seeded(x * 7 + z + 300));
    g.add(leaves.mesh());
    g.add(crown);
  }

  private palm(g: THREE.Object3D, x: number, z: number): void {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 5, 7), M('#8b6b43', 0.9));
    trunk.position.set(x, 2.5, z);
    trunk.rotation.z = 0.08;
    g.add(trunk);
    for (let i = 0; i < 7; i++) {
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.35, 3.2, 4), M('#2f7d3a', 0.9));
      const a = (i / 7) * Math.PI * 2;
      frond.position.set(x + Math.cos(a) * 1.2, 5.1, z + Math.sin(a) * 1.2);
      frond.rotation.set(Math.sin(a) * 1.15, 0, -Math.cos(a) * 1.15);
      g.add(frond);
    }
  }

  private makeSign(site: HomeSite): { ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture } {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    void site;
    return { ctx, tex };
  }

  private drawSign(rec: HomeRec, line2: string, color: string): void {
    const def = HOUSING.find((h) => h.id === rec.site.id);
    const { ctx, tex } = rec.sign;
    ctx.fillStyle = '#10182a';
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 256, 10);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    const name = (def?.name ?? rec.site.id).toUpperCase();
    const words = name.split(' ');
    const mid = Math.ceil(words.length / 2);
    ctx.fillText(words.slice(0, mid).join(' '), 128, 46);
    ctx.fillText(words.slice(mid).join(' '), 128, 74);
    ctx.fillStyle = color;
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(line2, 128, 108);
    tex.needsUpdate = true;
  }

  public build(): void {
    // Streets
    const asphalt = M('#4a4b4e', 0.95);
    addAsphalt(asphalt);
    const north = new THREE.Mesh(new THREE.PlaneGeometry(380, 8), asphalt);
    north.rotation.x = -Math.PI / 2;
    north.position.set(-40, 0.06, -262);
    this.scene.add(north);
    const south = new THREE.Mesh(new THREE.PlaneGeometry(150, 7), asphalt);
    south.rotation.x = -Math.PI / 2;
    south.position.set(25, 0.06, 169);
    this.scene.add(south);
    for (const [cx, cz, len] of [[-40, -262, 380], [25, 169, 150]] as const) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.2), M('#e5e7eb', 0.9));
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(cx, 0.07, cz);
      this.scene.add(dash);
    }
    const nameN = this.streetSign('WILLOW HEIGHTS DRIVE');
    nameN.position.set(-127, 2.4, -264.5);
    this.scene.add(nameN);
    const nameS = this.streetSign('CORAL BAY PROMENADE');
    nameS.position.set(-30, 2.4, 165.5);
    this.scene.add(nameS);

    for (const site of HOME_SITES) this.buildOne(site);
  }

  /** A road name on a board, readable from both sides, on two posts. */
  private streetSign(text: string): THREE.Group {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#0b5a3a';
    ctx.fillRect(0, 0, 512, 64);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, 256, 44);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const out = new THREE.Group(), steel = M('#5b6470', 0.5, 0.5), face = new THREE.MeshBasicMaterial({ map: tex });
    const board = new THREE.Mesh(new THREE.BoxGeometry(6.06, 0.81, 0.06), steel);
    out.add(board);
    for (const s of [1, -1]) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(6, 0.75), face);
      f.position.z = s * 0.035; f.rotation.y = s > 0 ? 0 : Math.PI;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.9, 8), steel);
      post.position.set(s * 2.6, -0.98, -0.0); post.castShadow = true;
      out.add(f, post);
    }
    return out;
  }

  private buildOne(site: HomeSite): void {
    const g = new THREE.Group();
    g.position.set(site.x, 0, site.z);
    this.scene.add(g);
    const fh = site.style === 'block' ? 3.2 : 3.4;
    const wallMat = M(site.wall, 0.8);
    const roofMat = M(site.roof, 0.7);

    // Lawn / plot
    const plotW = site.w + 16;
    const plotD = site.d + 20;
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(plotW, plotD), M(site.style === 'beach' ? '#d8c9a0' : '#4d7a3c', 1));
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.set(0, 0.04, 3);
    lawn.receiveShadow = true;
    g.add(lawn);
    // Path to the street
    const path = new THREE.Mesh(new THREE.PlaneGeometry(2.2, site.d / 2 + 11), M('#b8b4a8', 0.9));
    path.rotation.x = -Math.PI / 2;
    path.position.set(0, 0.07, site.d / 2 + (site.d / 2 + 11) / 2 - 2);
    g.add(path);

    let height = site.floors * fh;
    if (site.style === 'block') {
      const { map, emissiveMap } = createSkyscraperFacadeTextures(site.x * 3 + 5, site.wall, Math.max(3, Math.round(site.w / 3)), site.floors * 2);
      const facade = new THREE.MeshStandardMaterial({ map, emissiveMap, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0, roughness: 0.35, metalness: 0.3 });
      this.windowMats.push(facade);
      this.box(g, site.w, height, site.d, 0, 0, 0, facade);
      this.box(g, site.w + 0.6, 0.7, site.d + 0.6, 0, height, 0, roofMat);
      this.box(g, 3.5, 2.2, 3, -site.w / 4, height + 0.7, 0, M('#6b7280', 0.7));
      this.box(g, 4, 0.3, 2.2, 0, 3.6, site.d / 2 + 1.1, roofMat); // canopy
      this.box(g, 2.2, 3, 0.12, 0, 0, site.d / 2 + 0.04, M('#1f2937', 0.4, 0.4));
    } else if (site.style === 'townhouse') {
      this.box(g, site.w, height, site.d, 0, 0, 0, wallMat);
      this.gable(g, site.w, site.d, 3, 0, height, 0, roofMat);
      this.box(g, 1.2, 3, 1.2, site.w / 3, height + 0.8, -2, M('#7a3b2e', 0.9)); // chimney
      this.windowsFront(g, site.w, site.d, site.floors, fh, 3, false, M('#2f4538', 0.7));
      this.box(g, 1.7, 2.6, 0.14, 0, 0, site.d / 2 + 0.05, M('#2b3a55', 0.5));
      this.box(g, 3, 0.2, 2, 0, 3, site.d / 2 + 1, roofMat);
      for (let i = 0; i < 2; i++) this.box(g, 3.2 - i * 0.6, 0.25, 1.4 + i * 0.5, 0, i * 0.22, site.d / 2 + 1.2 + (1 - i) * 0.3, M('#b8b4a8', 0.9));
    } else if (site.style === 'house') {
      this.box(g, site.w - 5, height, site.d, -2.5, 0, 0, wallMat);
      this.gable(g, site.w - 5, site.d, 3.4, -2.5, height, 0, roofMat);
      this.box(g, 5, 3.4, site.d - 2, site.w / 2 - 2.5, 0, 0.5, wallMat); // garage
      this.gable(g, 5, site.d - 2, 1.6, site.w / 2 - 2.5, 3.4, 0.5, roofMat);
      this.box(g, 4, 2.6, 0.12, site.w / 2 - 2.5, 0, site.d / 2 - 0.45, M('#9aa3b2', 0.5, 0.3));
      this.box(g, 1.4, 3, 1.4, -6, height + 0.6, -2, M('#7a3b2e', 0.9));
      const g2 = new THREE.Group();
      g2.position.x = -2.5;
      g.add(g2);
      this.windowsFront(g2, site.w - 5, site.d, site.floors, fh, 3, false, M('#3d5a78', 0.7));
      this.box(g, 1.7, 2.6, 0.14, -2.5, 0, site.d / 2 + 0.05, M('#27456b', 0.5));
      this.box(g, 5, 0.25, 2.4, -2.5, 3, site.d / 2 + 1.2, roofMat); // porch roof
      for (const px of [-4.8, -0.2]) this.box(g, 0.25, 3, 0.25, px, 0, site.d / 2 + 2.2, M('#f1f5f9', 0.6));
      this.box(g, 5, 0.3, 2.6, -2.5, 0, site.d / 2 + 1.3, M('#b8b4a8', 0.9));
    } else if (site.style === 'villa') {
      const POD = 0.3;
      this.box(g, site.w + 6, 0.3, site.d + 6, 0, 0, 0, M('#c9c4ba', 0.9)); // podium
      this.box(g, site.w, fh, site.d, 0, POD, 0, wallMat);
      this.box(g, site.w * 0.62, fh, site.d * 0.8, -site.w * 0.12, POD + fh, -1, wallMat);
      this.box(g, site.w + 1.2, 0.35, site.d + 1.2, 0, POD + fh - 0.05, 0, roofMat);
      this.box(g, site.w * 0.62 + 1.2, 0.35, site.d * 0.8 + 1.2, -site.w * 0.12, POD + fh * 2, -1, roofMat);
      this.window(g, site.w - 4, fh - 1, 0, 0.6, site.d / 2, true);
      this.window(g, site.w * 0.62 - 3, fh - 1, -site.w * 0.12, POD + fh + 0.45, site.d * 0.4 - 1, true);
      this.box(g, site.w + 4, 0.15, 3.2, 0, POD + fh + 0.05, site.d / 2 + 1.6, M('#d6d3cd', 0.8)); // balcony slab
      this.box(g, site.w + 4, 0.9, 0.08, 0, POD + fh + 0.2, site.d / 2 + 3.1, this.railing).castShadow = false;
      for (let i = 0; i < 2; i++) this.box(g, site.w * 0.4, 0.1, 3 - i * 0.6, 0, i * 0.1, site.d / 2 + 2.4, M('#b9b4a8', 0.9)); // steps
      height = POD + fh * 2;
      this.box(g, 2.2, 2.7, 0.14, 0, POD, site.d / 2 + 0.07, M('#3b2f2a', 0.5));
    } else if (site.style === 'beach') {
      this.box(g, site.w, fh, site.d, 0, 0.5, 0, wallMat);
      this.box(g, site.w * 0.55, fh - 0.2, site.d * 0.75, site.w * 0.12, 0.5 + fh, -1, wallMat);
      this.box(g, site.w + 1.4, 0.3, site.d + 1.4, 0, 0.5 + fh, 0, roofMat);
      this.box(g, site.w * 0.55 + 1.2, 0.3, site.d * 0.75 + 1.2, site.w * 0.12, 0.5 + fh * 2 - 0.2, -1, roofMat);
      this.window(g, site.w - 4, fh - 0.9, 0, 0.8, site.d / 2, true);
      this.window(g, site.w * 0.55 - 3, fh - 1.2, site.w * 0.12, 0.5 + fh + 0.5, site.d * 0.375 - 1, true);
      this.box(g, site.w + 2, 0.25, 6, 0, 0.3, site.d / 2 + 3, M('#a98457', 0.9)); // deck
      this.box(g, 2.2, 2.6, 0.14, -site.w / 2 + 3, 0.5, site.d / 2 + 0.07, M('#3a4a5e', 0.5));
      const umb = new THREE.Mesh(new THREE.ConeGeometry(1.6, 0.8, 10), M('#f97316', 0.8));
      umb.position.set(7, 3, site.d / 2 + 4);
      g.add(umb);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6), M('#e5e7eb'));
      pole.position.set(7, 1.6, site.d / 2 + 4);
      g.add(pole);
      this.palm(g, -site.w / 2 - 3, 5);
      this.palm(g, site.w / 2 + 3, 7);
      height = 0.5 + fh * 2;
    } else {
      // Estate: main hall plus two wings, columns, pediment
      const hall = site.w * 0.46;
      this.box(g, hall, height, site.d, 0, 0, 0, wallMat);
      this.gable(g, hall, site.d, 5, 0, height, 0, roofMat);
      for (const sx of [-1, 1]) {
        const wx = sx * (hall / 2 + site.w * 0.2);
        this.box(g, site.w * 0.4, fh * 2, site.d - 4, wx, 0, -1, wallMat);
        this.gable(g, site.w * 0.4, site.d - 4, 3.2, wx, fh * 2, -1, roofMat);
        const wg = new THREE.Group();
        wg.position.x = wx;
        g.add(wg);
        this.windowsFront(wg, site.w * 0.4, site.d - 6, 2, fh, 3, false, M('#4a5b4c', 0.7));
      }
      const g3 = new THREE.Group();
      g.add(g3);
      this.windowsFront(g3, hall, site.d, 3, fh, 5, false);
      for (let i = 0; i < 6; i++) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, fh * 2.2, 12), M('#f5f1e6', 0.6));
        col.position.set(-hall / 2 + 2 + i * ((hall - 4) / 5), fh * 1.1, site.d / 2 + 2);
        g.add(col);
      }
      this.box(g, hall, 0.5, 4.6, 0, fh * 2.2, site.d / 2 + 1.6, M('#f5f1e6', 0.7));
      this.box(g, 3, 3.6, 0.2, 0, 0, site.d / 2 + 0.1, M('#3b2a22', 0.5));
      for (let i = 0; i < 3; i++) this.box(g, 9 - i * 0.7, 0.08, 4 - i * 0.4, 0, i * 0.08, site.d / 2 + 3.0, M('#cfc9ba', 0.9));
      // Fountain
      const basin = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.8, 0.7, 20), M('#cbd5e1', 0.6));
      basin.position.set(0, 0.35, site.d / 2 + 11);
      g.add(basin);
      const water = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.72, 20), new THREE.MeshStandardMaterial({ color: '#4fa8d8', roughness: 0.1, metalness: 0.3 }));
      water.position.set(0, 0.36, site.d / 2 + 11);
      g.add(water);
      const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.35, 2, 10), M('#e2e8f0', 0.5));
      spout.position.set(0, 1.5, site.d / 2 + 11);
      g.add(spout);
      this.tree(g, -site.w / 2 - 2, site.d / 2 + 0.6, 1.2);
      this.tree(g, site.w / 2 + 2, site.d / 2 + 0.6, 1.2);
    }

    // Letterbox sign
    const sign = this.makeSign(site);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3), new THREE.MeshBasicMaterial({ map: sign.tex, side: THREE.DoubleSide }));
    const sx = Math.min(site.w / 2 + 2, 9);
    board.position.set(sx, 1.55, site.d / 2 + 9);
    g.add(board);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 6), M('#6b7280'));
    post.position.set(sx, 0.8, site.d / 2 + 9);
    g.add(post);

    if (site.style !== 'beach' && site.style !== 'estate' && site.style !== 'block') {
      this.tree(g, -site.w / 2 - 3, site.d / 2 + 2, 0.9);
    }

    const extras = new THREE.Group();
    g.add(extras);
    const rec: HomeRec = { site, group: g, extras, sign };
    this.homes.push(rec);
    this.drawSign(rec, 'FOR SALE', '#f5b942');

    // Physical footprint + minimap + door prompt
    this.colliders.push(new THREE.Box3(new THREE.Vector3(site.x - site.w / 2, 0, site.z - site.d / 2), new THREE.Vector3(site.x + site.w / 2, Math.max(4, height), site.z + site.d / 2)));
    this.blockRects.push({ x: site.x, z: site.z, w: site.w, d: site.d });
    const def = HOUSING.find((h) => h.id === site.id);
    this.zones.push({ pos: new THREE.Vector3(site.x, 0, site.z + site.d / 2 + 5), id: site.id, name: def?.name ?? site.id });
  }

  /** Rebuild the extras (garden, extension, pool...) for each home to match its renovation level. */
  /** Parts that change with renovations, so they must not be welded into the scenery. */
  public get changing(): THREE.Object3D[] {
    return this.homes.map((h) => h.extras);
  }

  public setUpgrades(levels: Record<string, number>): void {
    for (const h of this.homes) {
      const lvl = levels[h.site.id] ?? 0;
      const key = `${lvl}`;
      if ((h.extras.userData.key as string | undefined) === key) continue;
      h.extras.userData.key = key;
      while (h.extras.children.length) {
        const c = h.extras.children.pop()!;
        c.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.geometry) m.geometry.dispose();
        });
      }
      this.buildExtras(h, lvl);
    }
  }

  private buildExtras(h: HomeRec, lvl: number): void {
    const { site, extras: e } = h;
    const fh = site.style === 'block' ? 3.2 : 3.4;
    const frontZ = site.d / 2;
    if (lvl >= 1) {
      const hedge = M('#2f6b2f', 0.95);
      const hw = site.w / 2 + 6;
      this.box(e, hw - 3, 0.9, 0.7, -(hw / 2 + 1.5), 0, frontZ + 8, hedge);
      this.box(e, hw - 3, 0.9, 0.7, hw / 2 + 1.5, 0, frontZ + 8, hedge);
      for (const sx of [-1, 1]) this.box(e, 0.7, 0.9, 9, sx * (hw + 0.2), 0, frontZ + 3.5, hedge);
      const colors = ['#ef4444', '#f59e0b', '#ec4899', '#a855f7', '#fde047'];
      for (let i = 0; i < 12; i++) {
        const f = new THREE.Mesh(new THREE.SphereGeometry(0.2, 6, 6), M(colors[i % colors.length], 0.7));
        f.position.set(-3.2 - (i % 4) * 0.5 + (i > 5 ? 6.4 + (i % 4) * 1 : 0), 0.3, frontZ + 3 + Math.floor(i / 4) * 0.45);
        e.add(f);
      }
      for (const lx of [-2.6, 2.6]) {
        const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.6, 6), M('#334155'));
        lamp.position.set(lx, 1.3, frontZ + 6);
        e.add(lamp);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshBasicMaterial({ color: '#ffe3a1' }));
        bulb.position.set(lx, 2.7, frontZ + 6);
        e.add(bulb);
      }
      this.tree(e, site.w / 2 + 3.5, frontZ + 4, 1);
    }
    if (lvl >= 2) {
      const ext = M(site.wall, 0.8);
      const extW = 6;
      const eh = fh;
      const ex = site.w / 2 + extW / 2 - 0.2;
      this.box(e, extW, eh, site.d * 0.7, ex, 0, -site.d * 0.1, ext);
      this.box(e, extW + 0.8, 0.3, site.d * 0.7 + 0.8, ex, eh, -site.d * 0.1, M(site.roof, 0.7));
      this.window(e, extW - 1.6, 1.8, ex, 0.8, site.d * 0.25, true);
      // Solar panels
      const total = site.style === 'villa' ? 1.1 + fh * 2 : site.style === 'beach' ? 0.5 + fh * 2 : site.floors * fh;
      const panelMat = M('#14284b', 0.3, 0.6);
      const cols = Math.max(2, Math.floor(site.w / 4));
      for (let i = 0; i < cols; i++) {
        const p = this.box(e, 2.4, 0.08, 1.5, -site.w / 2 + 2.6 + i * 3.2, 0, 0, panelMat);
        p.position.y = total + (site.style === 'townhouse' || site.style === 'house' ? 2.2 : 0.9);
        p.position.z = -1 + (site.style === 'townhouse' || site.style === 'house' ? 0.5 : 0);
        p.rotation.x = -0.45;
      }
      // Driveway
      const drive = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 14), M('#5b616c', 0.95));
      drive.rotation.x = -Math.PI / 2;
      drive.position.set(-site.w / 2 - 1.6, 0.075, frontZ + 7);
      e.add(drive);
    }
    if (lvl >= 3) {
      // Pool
      const px = site.w / 2 + 6;
      const edge = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.12, 5.6), M('#e5e7eb', 0.6));
      edge.position.set(px, 0.1, frontZ + 3.5);
      e.add(edge);
      const water = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.14, 4.8), new THREE.MeshStandardMaterial({ color: '#31b6e8', roughness: 0.05, metalness: 0.2, emissive: new THREE.Color('#0b7aa8'), emissiveIntensity: 0.6 }));
      water.position.set(px, 0.13, frontZ + 3.5);
      e.add(water);
      // Gate pillars + fence
      const stone = M('#d8d2c4', 0.8);
      for (const gx of [-1.8, 1.8]) {
        this.box(e, 0.8, 2.4, 0.8, gx, 0, frontZ + 12, stone);
        const globe = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 10), new THREE.MeshBasicMaterial({ color: '#fff1c4' }));
        globe.position.set(gx, 2.75, frontZ + 12);
        e.add(globe);
      }
      this.box(e, 1.0, 0.1, 0.1, -3.4, 1.6, frontZ + 12, M('#111827', 0.4, 0.6));
      this.box(e, 1.0, 0.1, 0.1, 3.4, 1.6, frontZ + 12, M('#111827', 0.4, 0.6));
      // Statue
      this.box(e, 1.1, 1.2, 1.1, -site.w / 2 - 4, 0, frontZ + 4, stone);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 1.5, 10), M('#e8e4da', 0.5));
      body.position.set(-site.w / 2 - 4, 1.95, frontZ + 4);
      e.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), M('#e8e4da', 0.5));
      head.position.set(-site.w / 2 - 4, 2.95, frontZ + 4);
      e.add(head);
    }
  }

  /** Update the roadside sign: who lives where, and what is for sale. */
  public setStatus(currentId: string, owned: Record<string, boolean>, levels: Record<string, number>): void {
    for (const h of this.homes) {
      const lvl = levels[h.site.id] ?? 0;
      const stars = lvl > 0 ? ` ${'*'.repeat(lvl)}` : '';
      if (h.site.id === currentId) this.drawSign(h, `YOUR HOME${stars}`, '#34d399');
      else if (owned[h.site.id]) this.drawSign(h, `OWNED${stars}`, '#38bdf8');
      else {
        const def = HOUSING.find((x) => x.id === h.site.id);
        this.drawSign(h, `FOR SALE $${Math.round((def?.buyPrice ?? 0) / 1000)}k`, '#f5b942');
      }
    }
  }
}
