import { describe, expect, it } from 'vitest';
import { LIMIT, ON_DUTY, OTHER, POSTS, hear, limitAt, plateOf, postsOn, speeding, vanity } from '../src/systems/speed';
import { being } from '../src/systems/people';
import { WORLD_BOUNDS } from '../src/systems/cityPlan';

describe('plates and speeding', () => {
  it('every car keeps its plate, and few share one', () => {
    expect(plateOf(7)).toBe(plateOf(7));
    expect(plateOf(7)).toMatch(/^[A-Z]{3} \d{3}$/);
    expect(new Set(Array.from({ length: 500 }, (_, i) => plateOf(i))).size).toBeGreaterThan(495);
    expect(vanity('  big   boss!! ')).toBe('BIG BOSS');
    expect(vanity('x')).toBeNull();
    expect(vanity('far too long for a plate')).toBeNull();
  });
  it('a little over is ignored, a lot over costs more', () => {
    expect(speeding(88, 80)).toBeNull();
    const a = speeding(100, 80)!, b = speeding(170, 80)!;
    expect(a.points).toBe(0);
    expect(b.fine).toBeGreaterThan(a.fine);
    expect(b.points).toBe(2);
    expect(limitAt(0, 0)).toBe(LIMIT.boulevard);
    expect(limitAt(300, -600)).toBe(LIMIT.street);
    expect(limitAt(0, WORLD_BOUNDS.minZ - 500)).toBe(LIMIT.country);
  });
  it('posts change from day to day and stay on the map', () => {
    const a = postsOn(1).map((p) => p.id), b = postsOn(2).map((p) => p.id);
    expect(a.length).toBe(ON_DUTY);
    expect(a).not.toEqual(b);
    expect(postsOn(1).map((p) => p.id)).toEqual(a);
    for (const p of POSTS) { expect(p.x).toBeGreaterThan(WORLD_BOUNDS.minX); expect(p.x).toBeLessThan(WORLD_BOUNDS.maxX); expect(p.z).toBeGreaterThan(WORLD_BOUNDS.minZ); }
  });
  it('who stops you matters as much as what you did', () => {
    const o = OTHER.light, all = Array.from({ length: 400 }, (_, i) => being(i)), saint = all.find((b) => b.t.honest > 80)!, crook = all.find((b) => b.t.honest < 35)!;
    expect(hear(saint, o, 'bribe', false).out).toBe('arrest');
    expect(hear(crook, o, 'bribe', false).out).toBe('warning');
    expect(hear(saint, o, 'sob', true, () => 0).fine).toBeGreaterThan(o.fine);
    for (const b of all.slice(0, 40)) for (const p of ['fair', 'doubt', 'sob', 'bribe', 'lie'] as const) expect(hear(b, o, p, false).text.length).toBeGreaterThan(10);
  });
});
