import type * as THREE from 'three';
import { playSfx } from '../systems/audio';
import { being, type Being } from '../systems/people';
import { GUARD_WEAR } from './halls';
import { buildHuman, type Human } from './humans';
import type { JailHost } from './jail';

interface Pt { x: number; z: number }
export interface Warder { id: string; name: string; b: Being; h: Human; x: number; z: number; yaw: number; phase: number; dir: number; pause: number; say: number }
const LINES = ['Step back from the bars.', 'Eyes front.', 'That is not whistling I can hear.', 'Count is good.', 'Nobody has ever left by the window. There is no window.'];
const turn = (a: number, b: number, k: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

/** Two people in uniform, one corridor, and all the time in the world. */
export class Blackmere {
  readonly guards: Warder[] = [];
  private going: { path: Pt[]; by: Warder; lines: string[]; said: number; gone: number; len: number; t: number; done: () => void } | null = null;
  private doors: Record<string, THREE.Group>;
  /** They stop and stand still for whoever they are talking to. */
  chat: Warder | null = null;

  constructor(private host: JailHost) {
    this.doors = host.def.group.userData.doors as Record<string, THREE.Group>;
    for (const [i, idx] of [14, 74].entries()) {
      const b = being(9010 + i), h = buildHuman(idx, false, GUARD_WEAR);
      host.def.group.add(h.group);
      this.guards.push({ id: `warder${i}`, name: `Officer ${b.name.split(' ')[1]}`, b, h, x: i ? 9 : -14, z: i ? -0.8 : 0.9, yaw: 0, phase: i * 2, dir: i ? -1 : 1, pause: i * 3, say: 8 + i * 9 });
    }
  }
  get leads(): boolean { return !!this.going; }
  near(r = 1.9): Warder | null { const p = this.host.player(); return this.guards.find((g) => Math.hypot(g.x - p.x, g.z - p.z) < r) ?? null; }
  gap(): number { const p = this.host.player(); return Math.min(...this.guards.map((g) => Math.hypot(g.x - p.x, g.z - p.z))); }

  /** Walk with them. */
  lead(path: Pt[], lines: string[], done: () => void): void {
    const p = this.host.player(), by = [...this.guards].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    let len = 0, a: Pt = p; for (const q of path) { len += Math.hypot(q.x - a.x, q.z - a.z); a = q; }
    this.chat = null;
    this.going = { path: [...path], by, lines, said: 0, gone: 0, len, t: 0, done };
  }
  skip(): void {
    const l = this.going;
    if (!l) return;
    const e = l.path[l.path.length - 1];
    if (e) { this.host.place(e.x, e.z, this.host.player().yaw, false); l.by.x = e.x + 1; l.by.z = e.z - 0.4; }
    this.going = null; l.done();
  }
  private step(dt: number): void {
    const l = this.going!, p = this.host.player(), n = l.path[0], g = l.by;
    l.t += dt;
    if (l.said < l.lines.length && l.gone >= (l.said * l.len) / l.lines.length) this.host.say(g.name, l.lines[l.said++]);
    if (!n) { this.going = null; l.done(); return; }
    const yaw = Math.atan2(n.x - p.x, n.z - p.z), d = Math.hypot(n.x - p.x, n.z - p.z), gx = p.x + Math.cos(yaw) * 0.72, gz = p.z - Math.sin(yaw) * 0.72, gd = Math.hypot(gx - g.x, gz - g.z);
    if (gd > 2.2 && l.t < 7) { const w = Math.atan2(gx - g.x, gz - g.z), s = Math.min(gd, 4.2 * dt); g.x += Math.sin(w) * s; g.z += Math.cos(w) * s; g.yaw = turn(g.yaw, w, Math.min(1, dt * 8)); g.phase += s * 2.4; this.host.place(p.x, p.z, Math.atan2(g.x - p.x, g.z - p.z), false); return; }
    const s = Math.min(d, 2.3 * dt), k = Math.min(1, dt * 6);
    g.x += (gx - g.x) * k; g.z += (gz - g.z) * k; g.yaw = turn(g.yaw, yaw, k); g.phase += s * 2.4;
    l.gone += s;
    this.host.place(p.x + Math.sin(yaw) * s, p.z + Math.cos(yaw) * s, yaw, true);
    if (d < 0.14) l.path.shift();
  }

  /** `cell` and `row` say which doors are open; `far` lets them walk the row as well. */
  update(dt: number, open: { cell: boolean; row: boolean }): void {
    for (const k of ['cell', 'row'] as const) { const g = this.doors[k], to = (g.userData.shut as number) - (open[k] ? 1.42 : 0); g.position.x += Math.max(-dt * 1.5, Math.min(dt * 1.5, to - g.position.x)); }
    if (this.going) this.step(dt);
    for (const g of this.guards) {
      const led = this.going?.by === g, p = this.host.player();
      let walk = 0;
      if (!led) {
        if (this.chat === g) g.yaw = turn(g.yaw, Math.atan2(p.x - g.x, p.z - g.z), Math.min(1, dt * 7));
        else if ((g.pause -= dt) <= 0) {
          const near = Math.abs(p.x - g.x) < 1 && Math.abs(p.z - g.z) < 0.9, home = this.guards.indexOf(g) ? -0.8 : 0.9;
          if (!near) { g.x += g.dir * 1.15 * dt; g.z += Math.max(-dt, Math.min(dt, home - g.z)); g.phase += 1.15 * dt * 2.4; walk = 1; }
          g.yaw = turn(g.yaw, g.dir > 0 ? Math.PI / 2 : -Math.PI / 2, Math.min(1, dt * 5));
          if ((g.x > 12 && g.dir > 0) || (g.x < -19 && g.dir < 0)) { g.dir *= -1; g.pause = 4; }
        }
        if ((g.say -= dt) <= 0) { g.say = 26 + Math.random() * 30; if (!this.going && Math.hypot(p.x - g.x, p.z - g.z) < 6) this.host.say(g.name, LINES[Math.floor(Math.random() * LINES.length)]); }
      } else walk = 1;
      g.h.group.position.set(g.x, 0.02, g.z); g.h.group.rotation.y = g.yaw;
      this.host.gait(g.h, walk ? Math.sin(g.phase) * 0.45 : 0);
    }
  }
  clang(): void { playSfx('clang'); }
}
