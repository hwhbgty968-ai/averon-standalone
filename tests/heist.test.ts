import { describe, expect, it, vi } from 'vitest';
import { GameStore } from '../src/systems/gameStore';
import { sneak } from './sneaker';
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

describe('heist floor plans', () => {
  for (const h of HEISTS) it(`${h.name}: everything can be reached`, () => {
    const rows = planOf(h.id), lv = LEVELS[h.id];
    expect(new Set(rows.map((r) => r.length)).size).toBe(1);
    expect(lv.w).toBeLessThan(38);
    const s = new HeistSim(quiet(h.id), seeded(3));
    const start = lv.exits.side;
    for (const r of lv.rounds) for (const p of r) expect(s.route(start, p), `patrol ${p.x},${p.z}`).toBeTruthy();
    for (const n of lv.notes) expect(s.route(lv.exits.front, n), n.id).toBeTruthy();
    if (lv.power) expect(s.route(start, lv.power)).toBeTruthy();
    const vault = s.doors.find((d) => d.kind === 'vault')!;
    const behind = lv.loot.filter((l) => !s.route(start, l) || (() => { const p = s.route(start, l)!; const e = p[p.length - 1]; return Math.hypot(e.x - l.x, e.z - l.z) > 1.7; })());
    expect(behind.length, 'the vault should keep something back').toBeGreaterThan(2);
    // open it, and all of it is there
    s.alarm = true;
    vault.done = 0.999; vault.jams = []; vault.drill = 'on';
    s.police = 1e9;
    for (const a of s.agents) a.state = 'down';
    s.tick(0.5, me(0, 0));
    expect(vault.open).toBe(true);
    for (const l of lv.loot) { const p = s.route(start, l)!; const e = p[p.length - 1]; expect(Math.hypot(e.x - l.x, e.z - l.z), l.kind).toBeLessThan(1.7); }
  });
  it('nobody can walk to the notes that matter without a public way in', () => {
    // A visitor only has the rooms with no keypad between them and the street
    for (const h of HEISTS) {
      const rows = planOf(h.id), W = rows[0].length, seen = new Set<string>(), q: [number, number][] = [[rows[0].indexOf('E'), 1]];
      while (q.length) { const [i, j] = q.pop()!; const c = rows[j]?.[i], k = `${i},${j}`; if (seen.has(k) || c === undefined || !'.'.includes(c)) continue; seen.add(k); q.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]); }
      for (const n of LEVELS[h.id].notes) expect(seen.has(`${n.x + W / 2 - 0.5},${n.z + rows.length / 2 - 0.5}`), `${h.id} ${n.id}`).toBe(true);
      for (const f of LEVELS[h.id].folk) expect(seen.has(`${f.x + W / 2 - 0.5},${f.z + rows.length / 2 - 0.5}`), `${h.id} folk ${f.x},${f.z}`).toBe(true);
    }
  });
  it('does not share a doorstep with anything else', () => {
    const taken = [CITY_HALL.cx, ...METRO.map((m) => m.x), ...FUEL.map((f) => f.x)];
    for (const s of Object.values(SITES)) for (const [i, x] of taken.entries()) if (Math.abs(x - s.front.x) < 1) expect([CITY_HALL.z1, ...METRO.map((m) => m.z), ...FUEL.map((f) => f.z)][i]).not.toBeCloseTo(s.front.z, 0);
    expect(new Set(HEISTS.map((h) => SITES[h.id].block)).size).toBe(3); // the cells are not a job, and sit under the police station
  });
  it('knows a line from a box', () => {
    const r = { x: 0, z: 0, w: 2, d: 2 };
    expect([crosses(-3, 0, 3, 0, r), crosses(-3, 2, 3, 2, r), crosses(-3, 0, -2, 0, r)]).toEqual([true, false, false]);
  });
});

describe('quiet work', () => {
  it('a guard needs to see you for a moment, then calls it in', () => {
    const s = new HeistSim(quiet('jeweller'), seeded(5)), g = alone(s);
    s.cams.length = 0;
    put(g, 0, -4, 0);
    run(s, 0.3, me(0, 1));
    expect(s.alarm).toBe(false);
    expect(g.sus).toBeGreaterThan(0);
    run(s, 1.5, me(0, 1));
    expect(g.state).toBe('call');
    run(s, 3.2, me(0, 1));
    expect(s.alarm).toBe(true);
  });
  it('you can stop the call', () => {
    const s = new HeistSim(quiet('jeweller'), seeded(5)), g = alone(s);
    s.cams.length = 0;
    put(g, 0, -4, 0);
    for (let i = 0; i < 100 && g.state !== 'call'; i++) s.tick(0.05, me(0, -2.5));
    expect(g.state).toBe('call');
    for (let i = 0; i < 4; i++) { s.punch(me(0, -2.5), false); s.tick(0.05, me(0, -2.5)); }
    expect(g.state).toBe('down');
    run(s, 5, me(0, -2.5));
    expect(s.alarm).toBe(false);
    expect(s.card).toBe(true);
  });
  it('a counter hides you only when you crouch, and a wall always does', () => {
    const s = new HeistSim(quiet('jeweller'), seeded(1));
    const c = s.level.low.find((l) => l.what === 'counter')!;
    expect(s.clear(c.x, c.z - 3, c.x, c.z + 1.2)).toBe(true);
    expect(s.clear(c.x, c.z - 3, c.x, c.z + 1.2, true)).toBe(false);
    expect(s.clear(0, 0, 0, 5)).toBe(false);
  });
  it('takes a guard down from behind, never from the front', () => {
    const s = new HeistSim(quiet('jeweller'), seeded(2)), g = alone(s);
    put(g, 0, -4, 0);
    expect(s.canTakeDown(me(0, -2.6))).toBeNull();
    expect(s.canTakeDown(me(0, -5.4))).toBe(g);
    s.punch(me(0, -5.4, { sneak: true }), false);
    expect([g.state, s.card, s.alarm]).toEqual(['down', true, false]);
  });
  it('sprinting is heard, sneaking is not', () => {
    for (const [o, heard] of [[{ moving: true, sprint: true }, true], [{ moving: true, sneak: true }, false]] as const) {
      const s = new HeistSim(quiet('jeweller'), seeded(2)), g = alone(s);
      s.cams.length = 0;
      put(g, 0, -4, 0);
      s.tick(0.05, me(0, -7, o));
      expect(g.state === 'check').toBe(heard);
    }
  });
  it('a body on the floor raises the alarm if somebody finds it', () => {
    const s = new HeistSim(quiet('jeweller'), seeded(2));
    s.cams.length = 0;
    const [a, b] = s.agents;
    put(a, 0, -4, 0); put(b, 0, 0, 0);
    b.state = 'down';
    run(s, 4, me(9, 6, { sneak: true }));
    expect(s.alarm).toBe(true);
  });
  it('blinds the cameras for as long as the hacker is worth', () => {
    const at = (crew: Plan['crew'], sec: number): boolean => { const s = new HeistSim(quiet('bank', crew), seeded(4)); s.agents.length = 0; const c = s.cams[1]; run(s, sec, me(c.x + 2, c.z + 2.4)); return s.alarm; };
    expect(at({}, 12)).toBe(true);
    expect(at({ hacker: 'pip' }, 50)).toBe(false);
    expect(at({ hacker: 'pip' }, 80)).toBe(true);
    expect(at({ hacker: 'nan' }, 200)).toBe(false);
  });
  it('picks a vault lock pin by pin', () => {
    const s = new HeistSim(quiet('jeweller'), seeded(8)), v = s.doors.find((d) => d.kind === 'vault')!;
    s.agents.length = 0; s.cams.length = 0;
    const m = me(v.x - 1.4, v.z, { sneak: true });
    s.use(0.016, m, true, true);
    let n = 0;
    while (!v.open && n++ < 5000) { s.tick(0.016, m); const p = s.pick; s.use(0.016, m, false, !!p && Math.abs(p.pos - p.at) < p.width * 0.4); }
    expect(v.open).toBe(true);
    expect(types(s).filter((t) => t === 'pin').length).toBe(3);
  });
  it('the Sunstone tells on you unless the power is off', () => {
    for (const off of [false, true]) {
      const s = new HeistSim(quiet('museum'), seeded(9)), star = s.loot.find((l) => l.kind === 'star')!;
      s.agents.length = 0; s.cams.length = 0;
      s.doors.find((d) => d.kind === 'vault')!.open = true;
      if (off) { const p = s.level.power!; for (let i = 0; i < 80; i++) s.use(0.05, me(p.x, p.z), true, i === 0); expect(s.power).toBe(false); }
      for (let i = 0; i < 60; i++) s.use(0.05, me(star.x, star.z - 1.1), true, i === 0);
      expect(star.taken).toBe(true);
      run(s, 25, me(star.x, star.z - 1.1, { sneak: true }));
      expect(s.alarm).toBe(!off);
    }
  });
  it('lasers blink, and catch you when they are on', () => {
    const s = new HeistSim(quiet('museum'), seeded(9)), l = s.level.lasers[0];
    s.agents.length = 0; s.cams.length = 0;
    for (let i = 0; i < 100 && s.laserOn(0); i++) s.tick(0.05, me(0, 0));
    s.tick(0.05, me(0, l.z, { sneak: true }));
    expect(s.alarm).toBe(false);
    run(s, 3, me(0, l.z, { sneak: true }));
    expect(s.alarm).toBe(true);
  });
});

describe('loud work', () => {
  it('police arrive when they said they would, and only so many', () => {
    const s = new HeistSim(loud('jeweller'), seeded(3));
    expect(s.alarm).toBe(true);
    for (const a of s.agents) a.state = 'down';
    const far = me(6, 6);
    run(s, 61, far);
    expect(s.breached).toBe(false);
    run(s, 2, far);
    expect(s.breached).toBe(true);
    for (let i = 0; i < 3000; i++) { s.tick(0.05, far); for (const a of s.agents) if (a.role === 'cop') a.state = 'down'; }
    expect(s.agents.filter((a) => a.role === 'cop').length).toBe(4);
  });
  it('an officer in arm\'s reach arrests you', () => {
    const s = new HeistSim(loud('jeweller'), seeded(3));
    for (const a of s.agents) a.state = 'down';
    s.police = 0.01;
    const m = me(0, -4);
    for (let t = 0; t < 30 && !types(s).includes('bust'); t += 0.05) s.tick(0.05, m);
    expect(types(s)).toContain('bust');
  });
  it('the drill jams, and stops until you free it', () => {
    const s = new HeistSim(loud('bank'), seeded(6)), v = s.doors.find((d) => d.kind === 'vault')!, m = me(v.x, v.z - 1.3);
    for (const a of s.agents) a.state = 'down';
    s.police = 1e9;
    for (let i = 0; i < 40; i++) s.use(0.05, m, true, i === 0);
    expect(v.drill).toBe('on');
    run(s, 60, m);
    expect(v.drill).toBe('jammed');
    for (let t = 0; t < 120 && !v.open; t += 0.05) { s.tick(0.05, m); s.use(0.05, m, true, false); }
    expect(v.open).toBe(true);
    expect(types(s).filter((t) => t === 'jam').length).toBe(2);
  });
  it('gives stars for the noise you made', () => {
    const a = new HeistSim(quiet('bank'), seeded(1));
    expect(a.stars('side')).toBe(0);
    const b = new HeistSim(loud('bank'), seeded(1)), c = new HeistSim(loud('bank', { driver: 'vance' }), seeded(1));
    expect([b.stars('side'), c.stars('side')]).toEqual([3, 2]);
    b.breached = true;
    expect([b.stars('side'), b.stars('front')]).toEqual([3, 4]);
  });
});

describe('the way out', () => {
  it('is offered at both doors, whatever is standing next to them', () => {
    for (const h of HEISTS) for (const by of ['front', 'side'] as const) {
      const s = new HeistSim(quiet(h.id), seeded(1)), e = s.level.exits[by];
      for (let r = 0; r < 1.8; r += 0.3) expect(s.exitAt(me(e.x + e.nx * r, e.z + e.nz * r))?.id, `${h.id} ${by} ${r}`).toBe(by);
      expect(s.exitAt(me(e.x + e.nx * 3, e.z + e.nz * 3))).toBeNull();
    }
  });
  it('gives you time to shake off an officer', () => {
    const s = new HeistSim(loud('bank'), seeded(1)), m = me(0, -8);
    s.agents.length = 0; s.police = 0;
    for (let t = 0; t < 30 && s.held < 0.5; t += 0.05) s.tick(0.05, m);
    expect(s.held).toBeGreaterThan(0.45);
    expect(types(s)).not.toContain('bust');
    for (const a of s.agents) s.hurt(a, 5);
    expect(s.held).toBe(0);
  });
});

describe('the money', () => {
  it('crew take their cut and carry more', () => {
    const solo = loud('bank'), full = loud('bank', { hacker: 'nan', muscle: 'grey', driver: 'vance' });
    expect([bagSize(solo), bagSize(full)]).toEqual([8, 17]);
    expect(crewCut(full)).toBeCloseTo(0.47);
    expect(payout(solo, 10000, false)).toEqual({ net: 10000, cut: 0, bonus: 0 });
    expect(payout(solo, 10000, true).net).toBe(11500);
    const p = payout(full, 10000, false);
    expect(p.net + p.cut).toBe(10000);
    for (const c of CREW) expect(c.cut).toBeLessThan(0.2);
  });
  it('a crew is worth having', () => {
    for (const h of HEISTS) for (const c of ['pip', 'bricks', 'skid'] as const) {
      const role = CREW.find((q) => q.id === c)!.role, p = loud(h.id, { [role]: c });
      expect(payout(p, bestHaul(p), false).net, `${h.id} ${c}`).toBeGreaterThan(bestHaul(newPlan(h.id)));
    }
    expect(bestHaul(newPlan('jeweller'))).toBeLessThan(bestHaul(newPlan('bank')));
    expect(bestHaul(newPlan('bank'))).toBeLessThan(bestHaul(newPlan('museum')));
  });
  it('keeps its hours', () => {
    expect([isOpen(12), isOpen(20), isOpen(3)]).toEqual([true, false, false]);
    expect([isQuietTime(12), isQuietTime(23), isQuietTime(2)]).toEqual([false, true, true]);
  });
});

/** A simple player: shoots what it sees, drills, bags the best of the vault, and leaves by the side. */
describe('sneaking', () => {
  for (const h of HEISTS) it(`${h.name} can be done without anybody ever knowing`, () => {
    const r = Array.from({ length: 6 }, (_, i) => sneak(quiet(h.id, { hacker: 'pip' }), 31 + i * 97)), won = r.filter((q) => q.out);
    expect(won.length).toBeGreaterThan(2);
    for (const q of won) expect(q.haul).toBeGreaterThan(0);
  });
});

describe('getting home', () => {
  const hot = { id: 'bank' as const, net: 20000, cut: 5000, bonus: 0, ghost: false, drop: { x: 1, z: 2, label: 'the lock-up' } };
  const fresh = (): GameStore => { const s = new GameStore(); s.resetSave(); s.story.origin = 'dock'; return s; };
  it('keeps the bags through closing the game, and pays once', () => {
    const disk = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => disk.set(k, v), removeItem: (k: string) => disk.delete(k) });
    try {
      fresh().heistOut(hot, 'bank');
      const s = new GameStore(), rep = s.crime.rep, dirty = s.crime.dirty;
      expect(s.heist.hot).toEqual(hot);
      expect(s.heistDone()?.got).toBe(20000);
      expect(s.crime.dirty - dirty).toBe(20000);
      expect(s.crime.rep).toBeGreaterThan(rep);
      expect([s.heist.done.bank, s.heist.best.bank]).toEqual([1, 20000]);
      expect(s.heistDone()).toBeNull();
      expect(new GameStore().heist.hot).toBeUndefined();
    } finally { vi.unstubAllGlobals(); }
  });
  it('loses the bags to the police, and the place stays shut for a while', () => {
    const s = fresh(), dirty = s.crime.dirty;
    s.heistOut(hot, 'bank');
    s.heistLost();
    expect(s.heist.hot).toBeUndefined();
    expect(s.crime.dirty).toBe(dirty);
    const now = { rep: 99, armed: true, stars: 0, busy: null };
    expect(blockedBy(loud('bank'), s.heist, now)).toMatch(/repairs/);
    for (let i = 0; i < 601; i++) s.tickHeist();
    expect(blockedBy(loud('bank'), s.heist, now)).toBeNull();
  });
  it('says why you cannot start', () => {
    const n = newHeistSave(), now = { rep: 99, armed: false, stars: 0, busy: null };
    expect(blockedBy(loud('jeweller'), n, now)).toMatch(/gun/);
    expect(blockedBy(loud('jeweller', { muscle: 'bricks' }), n, now)).toBeNull();
    expect(blockedBy(quiet('jeweller'), n, now)).toBeNull();
    expect(blockedBy(quiet('museum'), n, { ...now, rep: 10 })).toMatch(/60 respect/);
    expect(blockedBy(quiet('bank'), n, { ...now, stars: 2 })).toMatch(/police/);
    expect(blockedBy(quiet('bank'), { ...n, hot }, now)).toMatch(/bags/);
  });
});
