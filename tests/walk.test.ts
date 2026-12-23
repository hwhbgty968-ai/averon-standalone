import { describe, expect, it } from 'vitest';
import { Solids } from '../src/world/solids';

describe('walking round things', () => {
  it('goes round a building, never through it', () => {
    const s = new Solids();
    s.box(20, 0, 10, 12, 0, 20);
    s.box(35, 3, 2, 2, 0, 0.9);
    const way = s.walk(0, 0, 45, 2);
    expect(way.length).toBeGreaterThan(2);
    for (let i = 1; i < way.length; i++) for (let t = 0; t <= 1; t += 0.02) {
      const a = way[i - 1], b = way[i];
      expect(s.blocked(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, 0.32, 0.25)).toBe(false);
    }
    expect(Math.hypot(way[way.length - 1].x - 45, way[way.length - 1].z - 2)).toBeLessThan(1);
  });
  it('walks straight when nothing is in the way', () => expect(new Solids().walk(0, 0, 60, 0).length).toBe(2));
});
