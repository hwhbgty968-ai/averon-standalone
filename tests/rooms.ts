import * as THREE from 'three';

/** One welded piece of a room: a box, a post, a mug. */
export interface Piece { box: THREE.Box3; hex: string; tris: number; name: string }

/** A canvas that draws nothing, so rooms with painted signs and walls can be built without a browser. */
export function fakeCanvas(): void {
  const nothing: unknown = new Proxy(function () { /* draws nothing */ }, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'data' ? new Uint8ClampedArray(4) : nothing), apply: () => nothing, set: () => true });
  (globalThis as unknown as { document: unknown }).document = { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => nothing, addEventListener: () => {} }) };
}

/** Take a finished room apart again into the separate pieces it was welded from. People and floating labels are left out. */
export function pieces(group: THREE.Object3D, skip: Set<THREE.Object3D>): Piece[] {
  const out: Piece[] = [];
  group.updateMatrixWorld(true);
  const home = group.matrixWorld.clone().invert(), m = new THREE.Matrix4(), v = new THREE.Vector3(), c = new THREE.Color();
  const walk = (o: THREE.Object3D): void => {
    if (skip.has(o) || o instanceof THREE.Sprite || !o.visible && o !== group) return;
    if (o instanceof THREE.Mesh && !(o instanceof THREE.SkinnedMesh)) {
      const g = o.geometry as THREE.BufferGeometry, p = g.getAttribute('position'), col = g.getAttribute('color'), idx = g.index, n = idx ? idx.count : p.count;
      const own = (Array.isArray(o.material) ? o.material[0] : o.material) as THREE.MeshStandardMaterial;
      const copies = o instanceof THREE.InstancedMesh ? o.count : 1;
      for (let k = 0; k < copies; k++) {
        m.multiplyMatrices(home, o.matrixWorld);
        if (o instanceof THREE.InstancedMesh) { const i = new THREE.Matrix4(); o.getMatrixAt(k, i); m.multiply(i); }
        const up: number[] = [], seen = new Map<string, number>(), at: number[] = [], pos: THREE.Vector3[] = [];
        const find = (a: number): number => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
        for (let i = 0; i < n; i++) {
          const q = idx ? idx.getX(i) : i;
          v.fromBufferAttribute(p, q).applyMatrix4(m);
          const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}${col ? `,${col.getX(q).toFixed(2)},${col.getY(q).toFixed(2)},${col.getZ(q).toFixed(2)}` : ''}`;
          let id = seen.get(key);
          if (id === undefined) { id = up.length; up.push(id); seen.set(key, id); pos.push(v.clone()); }
          at.push(id);
        }
        // Twelve triangles on eight corners is a box: keep it apart from a neighbour that shares a corner with it
        const boxed = new Map<number, number>();
        for (let i = 0; i + 35 < n;) { const s = new Set(at.slice(i, i + 36)); if (s.size === 8) { for (let j = i; j < i + 36; j++) boxed.set(j, i); i += 36; } else i += 3; }
        for (let i = 0; i + 2 < n; i += 3) if (!boxed.has(i)) { up[find(at[i + 1])] = find(at[i]); up[find(at[i + 2])] = find(at[i]); }
        const made = new Map<number, Piece>();
        for (let i = 0; i < n; i++) {
          const r = boxed.has(i) ? -1 - boxed.get(i)! : find(at[i]);
          let q = made.get(r);
          if (!q) { if (col) c.setRGB(col.getX(idx ? idx.getX(i) : i), col.getY(idx ? idx.getX(i) : i), col.getZ(idx ? idx.getX(i) : i)); else c.copy(own.color ?? c.set('#fff')); q = { box: new THREE.Box3(), hex: c.getHexString(), tris: 0, name: `${o.name || own.type}` }; made.set(r, q); }
          q.box.expandByPoint(pos[at[i]]); q.tris += 1 / 3;
        }
        out.push(...made.values());
      }
    }
    for (const ch of o.children) walk(ch);
  };
  walk(group);
  return out;
}

/** Groups of pieces that touch nothing which touches the floor or the ceiling: things hanging in mid-air. */
export function floating(all: Piece[], slack = 0.03): { bits: Piece[]; gap: number }[] {
  const up = all.map((_, i) => i), find = (a: number): number => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  const fat = all.map((p) => p.box.clone().expandByScalar(slack / 2)), order = all.map((_, i) => i).sort((a, b) => fat[a].min.x - fat[b].min.x);
  for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length && fat[order[j]].min.x <= fat[order[i]].max.x; j++) if (fat[order[i]].intersectsBox(fat[order[j]])) up[find(order[j])] = find(order[i]);
  let big = 0, root = 0; // the floor is the widest thing there is
  all.forEach((p, i) => { const s = p.box.getSize(new THREE.Vector3()), a = s.x * s.z; if (a > big) { big = a; root = i; } });
  const loose = new Map<number, Piece[]>();
  all.forEach((p, i) => { const r = find(i); if (r !== find(root)) loose.set(r, [...(loose.get(r) ?? []), p]); });
  const held = all.filter((_, i) => find(i) === find(root));
  const off = (a: THREE.Box3, b: THREE.Box3): number => Math.hypot(...(['x', 'y', 'z'] as const).map((k) => Math.max(0, a.min[k] - b.max[k], b.min[k] - a.max[k])));
  return [...loose.values()].map((bits) => ({ bits, gap: Math.min(...bits.flatMap((q) => held.map((h) => off(q.box, h.box)))) })).sort((a, b) => b.gap - a.gap);
}

/** Two different colours painted on exactly the same surface: they flicker as you move. */
export function flicker(all: Piece[], least = 0.02): { a: Piece; b: Piece; at: string; area: number }[] {
  const out: { a: Piece; b: Piece; at: string; area: number }[] = [], solid = all.filter((p) => p.tris > 11.5 && p.tris < 12.5), ax = ['x', 'y', 'z'] as const;
  for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) {
    const a = solid[i], b = solid[j];
    if (a.hex === b.hex || !a.box.intersectsBox(b.box)) continue;
    for (const k of ax) for (const side of ['min', 'max'] as const) {
      if (Math.abs(a.box[side][k] - b.box[side][k]) > 0.0008) continue;
      const [u, w] = ax.filter((q) => q !== k), area = Math.max(0, Math.min(a.box.max[u], b.box.max[u]) - Math.max(a.box.min[u], b.box.min[u])) * Math.max(0, Math.min(a.box.max[w], b.box.max[w]) - Math.max(a.box.min[w], b.box.min[w]));
      if (area > least && !(k === 'y' && side === 'min' && a.box.min.y < 0.02)) out.push({ a, b, at: `${side} ${k}`, area });
    }
  }
  return out.sort((p, q) => q.area - p.area);
}
