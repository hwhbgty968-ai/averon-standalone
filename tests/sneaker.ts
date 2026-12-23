import { HeistSim, crosses, type Me, type Plan } from '../src/systems/heist';

export const seeded = (n: number) => () => ((n = (n * 16807) % 2147483647) / 2147483647);
const me = (x: number, z: number, o: Partial<Me> = {}): Me => ({ x, z, yaw: 0, moving: false, sprint: false, sneak: false, ...o });

export function sneak(plan: Plan, seed: number, wait = 0): { out: boolean; ghost: boolean; haul: number; time: number; why: string } {
  const s = new HeistSim(plan, seeded(seed)), lv = s.level, e = lv.exits.side, at0 = lv.start ?? e, m = me(at0.x, at0.z, { sneak: true }), dt = 0.05, C = 0.5;
  const W = Math.round(lv.w / C), H = Math.round(lv.d / C), none = { x: 1e4, z: 1e4, w: 0, d: 0, open: plan.id === 'prison' } as (typeof s.doors)[number], v = s.doors.find((d) => d.kind === 'vault') ?? none;
  let why = '';
  const solid = (): boolean[] => {
    const r = [...lv.walls, ...lv.pillars, ...lv.low, ...lv.loot.map((l) => ({ x: l.x, z: l.z, w: 0.9, d: 0.9 })), ...(v.open ? [] : [v])];
    return Array.from({ length: W * H }, (_, i) => { const x = ((i % W) + 0.5) * C - lv.w / 2, z = (Math.floor(i / W) + 0.5) * C - lv.d / 2; return r.some((q) => Math.abs(x - q.x) < q.w / 2 + 0.24 && Math.abs(z - q.z) < q.d / 2 + 0.24); });
  };
  let wall = solid(), open = false, field: number[] = [], think = 0, step = 0, all: typeof s.loot = [];
  const cell = (x: number, z: number): number => Math.floor((x + lv.w / 2) / C) + Math.floor((z + lv.d / 2) / C) * W;
  const spread = (to: { x: number; z: number }, r: number): number[] => {
    const f = new Array<number>(W * H).fill(1e6), q: number[] = [];
    for (let i = 0; i < W * H; i++) if (!wall[i]) { const d = Math.hypot(((i % W) + 0.5) * C - lv.w / 2 - to.x, (Math.floor(i / W) + 0.5) * C - lv.d / 2 - to.z); if (d < r) { f[i] = d * 0.5; q.push(i); } }
    for (let n = 0; n < q.length; n++) for (const d of [1, -1, W, -W]) { const j = q[n] + d; if (j >= 0 && j < W * H && !wall[j] && f[j] > f[q[n]] + 1) { f[j] = f[q[n]] + 1; q.push(j); } }
    return f;
  };
  const seen = (x: number, z: number): number => {
    let n = 0;
    for (const a of s.agents) if (a.state !== 'down') { const dx = x - a.x, dz = z - a.z, d = Math.hypot(dx, dz), off = Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - a.yaw), Math.cos(Math.atan2(dx, dz) - a.yaw))); if (d < 10.5 && (off < 0.8 || d < 0.6) && s.clear(a.x, a.z, x, z, true)) n += 40 + (11 - d) * 6; }
    for (const c of s.cams) if (!c.blind) { const dx = x - c.x, dz = z - c.z, off = Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - c.now), Math.cos(Math.atan2(dx, dz) - c.now))); if (Math.hypot(dx, dz) < 9 && off < 0.6 && s.clear(c.x, c.z, x, z, true)) n += 30; }
    return n;
  };
  while (s.time < 300) {
    s.tick(dt, m);
    for (const ev of s.events) if (ev.type === 'alarm') why = ev.why;
    s.events.length = 0;
    if (s.alarm) return { out: false, ghost: false, haul: s.haul, time: s.time, why };
    if (v.open !== open) { open = v.open; wall = solid(); think = 0; all = s.loot.filter((l) => l.kind !== 'case' && l.kind !== 'art' && (plan.id !== 'prison' || l.kind === 'locker')).sort((a, b) => b.value / b.units - a.value / a.units); }
    if (s.time < wait) continue; // listening at the door first
    if (s.canTakeDown(m)) { s.punch(m, false); think = 0; continue; }
    const skip = plan.id === 'prison' && s.card; // getting out needs one keycard, not three knocked-out guards
    const g = skip ? undefined : s.agents.filter((a) => a.state !== 'down' && (plan.id !== 'prison' || a.id === 0)).sort((a, b) => Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(b.x - m.x, b.z - m.z))[0];
    const want = v.open && plan.id !== 'prison' ? all.find((l) => !l.taken && l.units <= s.room) : undefined;
    const goal = g ? { x: g.x - Math.sin(g.yaw), z: g.z - Math.cos(g.yaw) } : s.power ? lv.power! : !v.open ? v : want ?? e;
    if (!g && goal === e && Math.hypot(m.x - e.x, m.z - e.z) < 1.6) return { out: true, ghost: true, haul: s.loot.some((l) => l.kind === 'locker' && l.taken) ? 1 : s.haul, time: s.time, why };
    const t = g ? null : s.target(m), at = t && (t.kind === 'power' || (t.kind === 'door' && t.door === v) || (t.kind === 'loot' && t.loot === want));
    if (at) {
      const p = s.pick, hit = !!p && Math.abs(p.pos - p.at) < p.width * 0.35;
      m.moving = false;
      s.use(dt, m, p ? hit : true, p ? hit : t.kind === 'door');
      continue;
    }
    if ((think -= dt) <= 0) { think = 0.3; field = spread(goal, g ? 0.8 : 1.3); }
    const here = cell(m.x, m.z), mid = (c: number): { x: number; z: number } => ({ x: ((c % W) + 0.5) * C - lv.w / 2, z: (Math.floor(c / W) + 0.5) * C - lv.d / 2 });
    if (!step || Math.hypot(mid(step).x - m.x, mid(step).z - m.z) < 0.08) {
      let best = seen(m.x, m.z) + field[here];
      step = 0;
      for (const d of [1, -1, W, -W]) { const c = here + d; if (wall[c] !== false) continue; const score = seen(mid(c).x, mid(c).z) + field[c]; if (score < best) { best = score; step = c; } }
    }
    m.moving = step > 0;
    if (step) m.yaw = Math.atan2(mid(step).x - m.x, mid(step).z - m.z);
    if (!m.moving) continue;
    const nx = m.x + Math.sin(m.yaw) * 2.6 * dt, nz = m.z + Math.cos(m.yaw) * 2.6 * dt;
    const shut = s.doors.find((q) => s.shut(q) && Math.abs(nx - q.x) < q.w / 2 + 0.3 && Math.abs(nz - q.z) < q.d / 2 + 0.3);
    if (shut) { // the corner map shows where the guards are: do not open a door in front of one
      const facing = (a: { x: number; z: number; yaw: number; state: string }): boolean => { const dx = shut.x - a.x, dz = shut.z - a.z, off = Math.atan2(dx, dz) - a.yaw; return a.state !== 'down' && Math.hypot(dx, dz) < 9 && Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < 1.1 && !lv.walls.some((r) => crosses(a.x, a.z, shut.x, shut.z, r)); };
      m.moving = false;
      const round = s.agents[0], passed = shut.kind !== 'cell' || (Math.abs(round.yaw - Math.PI / 2) < 0.6 && round.x > shut.x + 1.5 && round.x < shut.x + 9); // let the guard go by, then follow
      if (plan.id !== 'prison' || (passed && !s.agents.some(facing))) s.use(dt, m, true, false);
      continue;
    }
    m.x = nx; m.z = nz;
  }
  return { out: false, ghost: true, haul: s.haul, time: s.time, why: 'time' };
}
