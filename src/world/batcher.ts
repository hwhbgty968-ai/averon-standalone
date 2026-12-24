import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const plain = (m: THREE.Material): m is THREE.MeshStandardMaterial | THREE.MeshBasicMaterial => {
  if (m.transparent || m.alphaTest > 0 || m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return false;
  if (m instanceof THREE.MeshBasicMaterial) return !m.map;
  if (m instanceof THREE.MeshPhysicalMaterial || !(m instanceof THREE.MeshStandardMaterial)) return false;
  return !m.map && !m.bumpMap && !m.normalMap && !m.roughnessMap && !m.metalnessMap && !m.emissiveMap && m.emissive.getHex() === 0;
};

/** Small things low enough to reach that were welded in, and where in the weld each one is, so one can be lifted out again. */
export interface Piece { src: THREE.Mesh; weld: THREE.Mesh; from: number; n: number }
export const PIECES: Piece[] = [];

/**
 * Welds scenery that never moves into a few big meshes. Thousands of small draw calls are what makes a browser city
 * stutter; the result looks identical because untextured colours are baked into the vertices.
 */
export function batchStatic(scene: THREE.Scene, skip: Set<THREE.Object3D>, keepMaterials: Set<THREE.Material>, tile = 170, only?: THREE.Object3D[]): { before: number; after: number } {
  const groups = new Map<string, { mat: THREE.Material; cast: boolean; receive: boolean; geos: THREE.BufferGeometry[]; src: THREE.Mesh[] }>();
  const baked = new Map<string, THREE.Material>();
  const box = new THREE.Box3();
  const mid = new THREE.Vector3();
  let before = 0;

  const visit = (o: THREE.Object3D): void => {
    if (skip.has(o) || !o.visible || o instanceof THREE.InstancedMesh || o instanceof THREE.Points || o instanceof THREE.Line) return;
    if (o instanceof THREE.Mesh && !Array.isArray(o.material) && o.renderOrder === 0 && o.geometry.getAttribute('position')) {
      const m = o as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      const src = m.material;
      const bake = plain(src) && !keepMaterials.has(src);
      let key = src.uuid;
      if (bake) {
        const s = src as THREE.MeshStandardMaterial;
        key = src instanceof THREE.MeshBasicMaterial ? `b${src.toneMapped}${src.side}${src.fog}` : `s${Math.round(s.roughness * 5)}_${Math.round(s.metalness * 5)}_${Math.round(s.envMapIntensity * 2)}_${s.side}_${s.flatShading}`;
      }
      box.setFromObject(m);
      box.getCenter(mid);
      const size = box.getSize(new THREE.Vector3());
      const far = Math.max(size.x, size.z) > tile * 1.5; // roads and ground planes stay on their own
      if (!far) {
        const g = m.geometry.clone();
        for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(n)) g.deleteAttribute(n);
        g.morphAttributes = {};
        const count = g.getAttribute('position').count;
        if (!g.getAttribute('normal')) g.computeVertexNormals();
        if (!g.index) g.setIndex([...Array(count).keys()]);
        g.applyMatrix4(m.matrixWorld);
        if (bake) {
          const c = (src as THREE.MeshStandardMaterial).color;
          const old = src.vertexColors ? g.getAttribute('color') : null;
          const a = new Float32Array(count * 3);
          for (let i = 0; i < count; i++) {
            a[i * 3] = c.r * (old ? old.getX(i) : 1);
            a[i * 3 + 1] = c.g * (old ? old.getY(i) : 1);
            a[i * 3 + 2] = c.b * (old ? old.getZ(i) : 1);
          }
          g.setAttribute('color', new THREE.BufferAttribute(a, 3));
          g.deleteAttribute('uv');
          if (!baked.has(key)) {
            const n = src.clone() as THREE.MeshStandardMaterial;
            n.color.set('#ffffff');
            n.vertexColors = true;
            baked.set(key, n);
          }
        } else {
          if (!src.vertexColors) g.deleteAttribute('color');
          if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
        }
        const id = `${key}|${m.castShadow}|${m.receiveShadow}|${Math.floor(mid.x / tile)}|${Math.floor(mid.z / tile)}`;
        let b = groups.get(id);
        if (!b) groups.set(id, (b = { mat: bake ? baked.get(key)! : src, cast: m.castShadow, receive: m.receiveShadow, geos: [], src: [] }));
        b.geos.push(g);
        b.src.push(m);
      }
      before++;
    }
    for (const c of [...o.children]) visit(c);
  };
  scene.updateMatrixWorld(true);
  for (const c of only ?? [...scene.children]) visit(c);

  let after = before;
  for (const b of groups.values()) {
    if (b.geos.length < 2) continue;
    const g = mergeGeometries(b.geos, false);
    if (!g) continue;
    const m = new THREE.Mesh(g, b.mat);
    m.castShadow = b.cast;
    m.receiveShadow = b.receive;
    m.matrixAutoUpdate = false;
    scene.add(m);
    let from = 0;
    b.src.forEach((src, i) => {
      const n = b.geos[i].index!.count;
      box.setFromObject(src);
      const s = box.getSize(new THREE.Vector3());
      if (Math.max(s.x, s.y, s.z) < 2.2 && box.min.y < 2.4 && box.min.y > -0.4 && !src.children.length) PIECES.push({ src, weld: m, from, n });
      from += n;
    });
    for (const s of b.src) {
      // Keep parents alive for anything still attached to them
      if (s.children.length) { s.geometry = new THREE.BufferGeometry(); s.layers.disableAll(); } else s.removeFromParent();
    }
    after -= b.src.length - 1;
  }
  return { before, after };
}
