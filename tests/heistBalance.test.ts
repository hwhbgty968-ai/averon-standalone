import { describe, expect, it, vi } from 'vitest';
import { GameStore } from '../src/systems/gameStore';
import {
  CREW, HEISTS, HeistSim, blockedBy, newHeistSave, LEVELS, SITES, bagSize, bestHaul, crewCut, crosses, isOpen, isQuietTime, newPlan, payout, planOf,
  type Agent, type HeistId, type Me, type Plan,
} from '../src/systems/heist';
import { CITY_HALL, FUEL, METRO } from '../src/systems/services';

const seeded = (n: number) => () => ((n = (n * 16807) % 2147483647) / 2147483647);
const me = (x: number, z: number, o: Partial<Me> = {}): Me => ({ x, z, yaw: 0, moving: false, sprint: false, sneak: false, ...o });
const quiet = (id: HeistId, crew: Plan['crew'] = {}): Plan => ({ id, approach: 'quiet', crew });
const loud = (id: HeistId, crew: Plan['crew'] = {}): Plan => ({ id, approach: 'loud', crew });
const run = (s: HeistSim, sec: number, m: Me): void => { for (let t = 0; t < sec; t += 0.05) s.tick(0.05, m); };
const types = (s: HeistSim): string[] => s.events.map((e) => e.type);
const alone = (s: HeistSim): Agent => { s.agents.splice(1); return s.agents[0]; };
const put = (a: Agent, x: number, z: number, yaw: number): void => { Object.assign(a, { x, z, yaw, path: [], round: [{ x, z }], wp: 0, wait: 1e9 }); };

function play(plan: Plan, seed: number, aim: number): { out: boolean; haul: number; hp: number; time: number; bust: boolean } {
  const rnd = seeded(seed), s = new HeistSim(plan, rnd), e = s.level.exits[plan.approach === 'loud' ? 'front' : 'side'], m = me(e.x, e.z);
  let hp = 100, cool = 0, bust = false, path: { x: number; z: number }[] = [], think = 0;
  const dt = 0.05, v = s.doors.find((d) => d.kind === 'vault')!;
  let all: typeof s.loot | null = null; // what can be got at, worked out once the vault is open
  while (hp > 0 && !bust && s.time < 400) {
    s.tick(dt, m);
    for (const ev of s.events) { if (ev.type === 'hurt') hp -= ev.dmg; if (ev.type === 'bust') bust = true; }
    s.events.length = 0;
    cool -= dt;
    const foe = s.agents.filter((a) => a.role !== 'ally' && a.state !== 'down' && s.clear(m.x, m.z, a.x, a.z)).sort((a, b) => Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(b.x - m.x, b.z - m.z))[0];
    if (foe && cool <= 0) { cool = 0.42; if (rnd() < aim) s.hurt(foe, 17); }
    if (v.open) all ??= s.loot.filter((l) => { const r = s.route(m, l), q = r?.[r.length - 1]; return !!q && Math.hypot(q.x - l.x, q.z - l.z) < 1.7; }).sort((a, b) => b.value / b.units - a.value / a.units);
    const want = all?.find((l) => !l.taken && l.units <= s.room);
    const goal = !v.open && v.drill !== 'on' ? { x: v.x - (v.w < v.d ? 1.4 : 0), z: v.z - (v.w < v.d ? 0 : 1.4) } : v.open ? want ?? s.level.exits.side : null;
    if (!goal) { m.moving = false; continue; }
    if (v.open && !want && Math.hypot(m.x - goal.x, m.z - goal.z) < 1.5) return { out: true, haul: s.haul, hp, time: s.time, bust };
    const t = s.target(m), on = t && ((t.kind === 'door' && s.shut(t.door)) || (t.kind === 'loot' && t.loot === want && v.open));
    s.use(dt, m, !!on, false);
    if (on) { m.moving = false; continue; }
    if ((think -= dt) <= 0 || !path.length) { think = 0.6; path = s.route(m, goal) ?? []; }
    const p = path[0];
    m.moving = !!p;
    if (!p) continue;
    const d = Math.hypot(p.x - m.x, p.z - m.z), step = Math.min(d, 5.2 * dt);
    const nx = m.x + ((p.x - m.x) / (d || 1)) * step, nz = m.z + ((p.z - m.z) / (d || 1)) * step;
    if (s.doors.some((q) => s.shut(q) && Math.abs(nx - q.x) < q.w / 2 + 0.3 && Math.abs(nz - q.z) < q.d / 2 + 0.3)) { m.moving = false; s.use(dt, m, true, false); continue; }
    m.x = nx; m.z = nz;
    if (d < 0.1) path.shift();
  }
  return { out: false, haul: s.haul, hp, time: s.time, bust };
}
describe('balance', () => {
  it('loud jobs can be won, and are not free', () => {
    const table = HEISTS.map((h) => {
      const row = (crew: Plan['crew'], aim: number): { win: number; time: number; haul: number; hp: number } => {
        const r = Array.from({ length: 12 }, (_, i) => play(loud(h.id, crew), 77 + i * 131, aim)), w = r.filter((q) => q.out);
        const avg = (f: (q: (typeof r)[number]) => number): number => Math.round(w.reduce((n, q) => n + f(q), 0) / Math.max(1, w.length));
        return { win: w.length / r.length, time: avg((q) => q.time), haul: avg((q) => q.haul), hp: avg((q) => q.hp) };
      };
      return { id: h.id, slow: row({}, 0.3), solo: row({}, 0.5), crew: row({ hacker: 'pip', muscle: 'bricks', driver: 'skid' }, 0.5), best: row({ hacker: 'nan', muscle: 'grey', driver: 'vance' }, 0.65) };
    });
    for (const t of table) { expect(t.best.win, t.id).toBeGreaterThan(0.6); expect(t.best.win).toBeGreaterThanOrEqual(t.solo.win); }
    expect(table[0].solo.win).toBeGreaterThan(0.5);
    expect(table[2].slow.win, 'the museum should not be a walk in the park alone').toBeLessThan(0.7);
  });
});

/** A patient player: stays low, keeps out of sight, takes guards from behind, then does the locks. */
