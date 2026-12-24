import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { fakeCanvas, flicker, floating, pieces, type Piece } from './rooms';
import { CITY_CELLS, type ArchId } from '../src/systems/cityPlan';

fakeCanvas();
const { buildBlock } = await import('../src/world/megacity');
const kinds = [...new Set(CITY_CELLS.map((c) => c.arch))] as ArchId[];
const say = (p: { hex: string; name: string; box: THREE.Box3 }, c: { cx: number; cz: number }): string => {
  const s = p.box.getSize(new THREE.Vector3()), m = p.box.getCenter(new THREE.Vector3());
  return `${p.name} #${p.hex} ${s.toArray().map((n) => n.toFixed(1)).join('x')} at ${(m.x - c.cx).toFixed(1)},${m.y.toFixed(1)},${(m.z - c.cz).toFixed(1)}`;
};

/** Can any of the shared patch be seen, or is it underground or covered by something else? */
const seen = (f: ReturnType<typeof flicker>[number], all: Piece[]): boolean => {
  const [side, k] = f.at.split(' ') as ['min' | 'max', 'x' | 'y' | 'z'], o = f.a.box.clone().intersect(f.b.box), p = new THREE.Vector3();
  if (side === 'min' && k === 'y') return false;
  const solid = all.filter((q) => q.tris > 11.5 && q.tris < 12.5 && q.name !== 'water');
  for (let i = 0; i < 25; i++) {
    const t = { x: 0, y: 0, z: 0 }, [u, w] = (['x', 'y', 'z'] as const).filter((q) => q !== k);
    t[u] = ((i % 5) + 0.5) / 5; t[w] = (Math.floor(i / 5) + 0.5) / 5;
    p.set(o.min.x + (o.max.x - o.min.x) * t.x, o.min.y + (o.max.y - o.min.y) * t.y, o.min.z + (o.max.z - o.min.z) * t.z);
    p[k] = o[side][k] + (side === 'max' ? 0.01 : -0.01);
    if (!solid.some((q) => q.box.containsPoint(p))) return true;
  }
  return false;
};

describe('city blocks', () => {
  for (const arch of kinds) it(`${arch}: nothing hangs in the air and nothing flickers`, () => {
    for (const cell of CITY_CELLS.filter((c) => c.arch === arch).slice(0, 2)) {
      const all = pieces(buildBlock(cell), new Set());
      expect(floating(all).filter((f) => f.gap > 0.12).map((f) => `${f.gap.toFixed(2)}m off: ${say(f.bits[0], cell)}`)).toEqual([]);
      expect(flicker(all, 0.3).filter((f) => seen(f, all)).map((f) => `${f.area.toFixed(1)} ${f.at}: ${say(f.a, cell)} / ${say(f.b, cell)}`)).toEqual([]);
    }
  });
});
