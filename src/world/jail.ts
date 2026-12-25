import * as THREE from 'three';
import { playSfx } from '../systems/audio';
import { being, swings, type Being } from '../systems/people';
import { minds, zoneAt, type Slot, type Zone } from '../systems/prison';
import { Blood, COMBO, FORCE, IMPACT, MOVE_SEC, fall, guard, reel, strike, unwind, type Move, choose, getUp, restAt } from './fight';
import { GUARD_WEAR, INMATE, WINGS } from './halls';
import { buildHuman, fist, type Human } from './humans';
import type { InteriorDef, InteriorNpc } from './interiors';

export interface JailHost {
  def: InteriorDef;
  /** Where you are, measured from the middle of the prison. */
  player: () => { x: number; z: number; yaw: number; blocking: boolean };
  /** Puts you somewhere, for when somebody has you by the arm. */
  place: (x: number, z: number, yaw: number, walking: boolean) => void;
  gait: (h: Human, swing: number) => void;
  say: (who: string, text: string) => void;
  shake: (k: number) => void;
  strength: () => number;
  hidePlayer: (h: boolean) => void;
  /** A fixed camera, or null to give it back. */
  watch: (at: [number, number, number] | null, look?: [number, number, number]) => void;
}
interface Pt { x: number; z: number }
type Doing = 'idle' | 'walk' | 'down' | 'fight';
type Act = 'stand' | 'wait' | 'chat' | 'press' | 'pushup' | 'bag' | 'hoop' | 'mop' | 'patrol' | 'watch';
export interface Agent {
  id: string; name: string; kind: 'guard' | 'inmate'; b: Being; h: Human; npc?: InteriorNpc;
  x: number; z: number; yaw: number; hp: number; full: number;
  path: Pt[]; run: boolean; doing: Doing; act: Act; face: number; foe: Agent | 'you' | null;
  blow: { move: Move; t: number; done: boolean; flip: boolean } | null; hurt: { move: Move; t: number; side: number } | null;
  cover: number; atk: number; t: number; up: number; phase: number; stuck: number; sayIn: number; vx: number; vz: number; rest: number;
  /** Seconds they will chase you before losing interest. */
  keen: number;
}
/** What the guards are doing about you. */
export type Heat = 'calm' | 'warned' | 'hunted' | 'held' | 'led';
export type JailNews = 'dragged' | 'ignored' | 'obeyed' | 'hitInmate' | 'hitGuard' | 'beatInmate' | 'beatGuard' | 'ko' | 'loose' | 'riotOver' | 'broken';

const N: Record<string, [number, number]> = {
  cell: [-26, 16.4], bars: [-26, 13.4], wl: [-21.5, 12.4], wa: [-16, 12.6], wb: [-8, 12.6], wc: [0, 12.6], wd: [8, 12.2], l0: [-24, 6.6], l1: [-21.5, 6.3], l2: [-16, 6.6], l3: [-8, 6.3], l4: [0, 6.6], l5: [6.6, 6.3], l6: [12.4, 6.6],
  d1: [-21.5, 3], d2: [-8, 3], d3: [6.6, 3], w1: [-21.5, -4], w2: [-16, -4], w3: [-16.4, -10.6], w4: [-23.8, -9.4], wk: [-14.4, -1], c1: [-11.4, -0.9], c2: [-11.4, -6], c3: [-11.4, -12], c4: [-6.3, -12.2], c5: [-6.3, -4.8], c6: [-6.3, -0.9], c7: [-1.6, -0.9], c8: [-1.6, -4], g0: [0.4, -4], g1: [1.8, -4], ld: [-9, -13.4], l9: [-9, -15.2], lb: [-6.4, -14.6],
  g2: [5.3, 3], g3: [5.3, -2.6], g4: [9.2, 3], g5: [9.2, -2.6], g6: [13.3, 3], yd: [7.5, -5.4], y1: [7.5, -7.4], y2: [3.4, -12], y3: [11.8, -12], y4: [7.6, -17], y5: [3.6, -15.8], y6: [12, -16.6],
  gate: [13.4, 1.6], o1: [16.8, 1.6], o2: [19.6, -1.6], desk: [22, -2.4], o3: [25.6, 1], o4: [21, 7.3], mx: [22.4, 13.2],
};
const E: [string, string][] = ([
  'cell bars', 'bars wl', 'bars l0', 'wl wa', 'wa wb', 'wb wc', 'wc wd', 'wl l1', 'wa l2', 'wb l3', 'wc l4', 'wd l5', 'wd l6', 'l0 l1', 'l1 l2', 'l2 l3', 'l3 l4', 'l4 l5', 'l5 l6', 'l1 d1', 'l3 d2', 'l5 d3', 'd1 w1', 'w1 w2', 'w2 w3', 'w1 w4', 'w2 wk', 'wk c1', 'd2 c6', 'd2 c1', 'c1 c2', 'c2 c3', 'c3 c4', 'c4 c5', 'c5 c6', 'c1 c6', 'c6 c7', 'c7 c8', 'c8 g0', 'g0 g1', 'g1 g3', 'g1 yd', 'c3 ld', 'c4 ld', 'ld l9', 'ld lb', 'd3 g2', 'd3 g4', 'g2 g3', 'g4 g5', 'g4 g6', 'g3 g5', 'g3 yd', 'g5 yd', 'g6 gate', 'yd y1', 'y1 y2', 'y1 y3', 'y2 y5', 'y3 y6', 'y5 y4', 'y4 y6', 'gate o1', 'o1 o2', 'o2 desk', 'o1 o3', 'desk o3', 'o3 o4', 'o4 mx',
] as const).map((s) => s.split(' ') as [string, string]);
const LINKS = new Map<string, string[]>();
for (const [a, b] of E) { LINKS.set(a, [...(LINKS.get(a) ?? []), b]); LINKS.set(b, [...(LINKS.get(b) ?? []), a]); }

/** Where people go when the bell rings: x, z, facing, doing. */
const DAYS: Record<Slot, [number, number, number, Act][]> = {
  roll: [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => [-21.7 + i * 4.2 - (i > 7 ? 2.4 : 0), 13.1, Math.PI, 'wait']),
  work: [[-21.4, -6.9, Math.PI, 'press'], [-19.4, -6.9, Math.PI, 'press'], [-17.6, -9.2, 0, 'press'], [-23.9, -11.6, -1.57, 'press'], [-11, -17.2, Math.PI, 'press'], [-7, -17.4, Math.PI, 'press'], [-3, 6.6, 1.2, 'mop'], [3, 9, -2, 'mop'], [-20.6, -9.2, 0, 'press']],
  meal: [[-11.9, -7.4, Math.PI, 'wait'], [-11.9, -6.3, Math.PI, 'wait'], [-11.9, -5.2, Math.PI, 'wait'], [-11.9, -4.1, Math.PI, 'wait'], [-1.9, -7, -1.57, 'chat'], [-1.9, -8.4, -1.2, 'chat'], [-6.3, -8.3, 0.4, 'chat'], [-6.3, -1.5, 3, 'chat'], [-1.7, -11.6, -0.6, 'chat']],
  yard: [[3, -14, 1.2, 'pushup'], [4.6, -15, 1.2, 'pushup'], [12, -2.1, Math.PI, 'bag'], [6.6, -16.4, 3, 'hoop'], [9, -16, 3.4, 'hoop'], [2.2, -8, 1.4, 'chat'], [3.6, -7.8, -1.7, 'chat'], [11.8, -9.4, -2.4, 'chat'], [10.6, -10.4, 0.7, 'chat']],
  free: [[-18.4, 8.4, -0.9, 'chat'], [-17.4, 9.4, -1.9, 'chat'], [-9.8, 10.6, -2, 'chat'], [2.4, 11, 2, 'chat'], [3.6, 10, -1.1, 'chat'], [-1.6, 11.4, -2.2, 'watch'], [-24.6, 10.4, 1.5, 'stand'], [8, 9, -1, 'pushup'], [-6.4, 11.6, 2.5, 'watch']],
  lock: [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => [-21.7 + i * 4.2 + 0.6, 16.6, Math.PI + (i % 3) - 1, i % 3 === 1 ? 'pushup' : 'stand']),
};
const POSTS: Record<string, [string, string][]> = { day: [['wl', 'wd'], ['l1', 'w2'], ['c1', 'c4'], ['y1', 'y4'], ['l5', 'g5']], night: [['wl', 'wd'], ['l1', 'l6'], ['wd', 'wa'], ['c1', 'c4'], ['g2', 'g5']] };

const WARN: Record<string, string[]> = {
  lock: ['You. Cell. Now.', 'Lights are out. So are you, apparently. Back in your cell.', 'That is a very nice walk. Now walk it backwards, to your cell.'],
  roll: ['On the line. You are making the numbers wrong.', 'Roll call. Stand where I can count you.'],
  office: ['Not that way. Nobody goes that way.', 'You are not staff. I have seen staff.'],
  work: ['Work. Through there.', 'The presses are missing you.', 'You planning on doing any work today?'],
};
const THANKS = ['Thank you. See? Easy.', 'Good. Stay there.', 'There we go.'], SHRUG = ['Suit yourself. It goes in the book.', 'Fine. Not my sentence.'], GRAB = ['Right. Come here.', 'Hands. HANDS.', 'We tried it the nice way.'];
const EGG = ['Go on! Have it!', 'Hit \'em!', 'My money is on the new one!', 'FIGHT!', 'Keep your hands up!', 'Ooh, that is going to swell.'];
const AFTER = ['And stay in there.', 'Think about it. Out loud, if you like.', 'I have got all night. You have got longer.'];
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const any = <T,>(l: readonly T[]): T => l[Math.floor(Math.random() * l.length)];
const low = (m: THREE.Object3D, r: number): void => { const l = m.userData.lower as THREE.Object3D | undefined; if (l) l.rotation.x = r; };

/**
 * Greywater with the people in it alive. Inmates keep to the timetable because it is easier than not to; guards walk their
 * rounds, see what is in front of them, ask once, and then come and get you. Nothing here moves you by magic: if you end up
 * somewhere else, somebody took you there.
 */
export class JailWorld {
  readonly folk: Agent[] = [];
  heat: Heat = 'calm';
  /** Seconds before a warning turns into something else. */
  warnLeft = 0;
  riot = 0;
  /** Whoever you are talking to. They stand still for it. */
  chat: Agent | null = null;
  slot: Slot = 'roll';
  blood: Blood;
  on: (n: JailNews, a?: Agent) => void = () => {};
  onHurt: (dmg: number, by: string, yaw?: number) => void = () => {};
  onFloor: (move: Move, yaw: number) => void = () => {};
  private seenOut = 0;
  private nagged = '';
  private chief: Agent | null = null;
  private grip = 0;
  private mine: { move: Move; t: number; sec: number; f: Agent | null; done: boolean } | null = null;
  private myHurt: { move: Move; t: number; side: number } | null = null;
  private combo = 0;
  private comboT = 0;
  private cd = 0;
  private lastPunch = 9;
  private time = 0;
  private brawlIn = 25;
  private lead: { path: Pt[]; by: Agent; rough: boolean; speed: number; said: number; lines: string[]; t: number; done: () => void; len: number; gone: number } | null = null;
  private show: { t: number; by: Agent; step: number; done: () => void; cut?: boolean } | null = null;
  private door: THREE.Object3D | null;
  private doorK = 0;
  private eggCd = 0;
  /** What you left in your bunk. */
  private dummy = new THREE.Group();

  constructor(private host: JailHost) {
    this.blood = new Blood(() => 0.015);
    host.def.group.add(this.blood.root);
    {
      const mat = (c: string): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 }), put = (g: THREE.BufferGeometry, c: string, x: number, y: number, z: number, s: [number, number, number]): void => { const m = new THREE.Mesh(g, mat(c)); m.position.set(x, y, z); m.scale.set(...s); m.castShadow = m.receiveShadow = true; this.dummy.add(m); };
      const ball = new THREE.SphereGeometry(1, 20, 14);
      put(ball, '#6f7f8c', 0.28, 0.02, 0, [0.62, 0.17, 0.3]); put(ball, '#6f7f8c', 0.62, 0.02, 0.05, [0.3, 0.13, 0.22]); put(ball, '#e9e4d6', -0.52, 0.06, 0, [0.21, 0.13, 0.17]);
      put(new THREE.CylinderGeometry(0.11, 0.13, 0.12, 18), '#c8642a', -0.6, 0.2, 0, [1, 1, 1]); put(new THREE.CylinderGeometry(0.2, 0.2, 0.015, 20), '#c8642a', -0.6, 0.15, 0, [1, 1, 1]);
      this.dummy.position.set(-26.8, 0.8, 18.9); this.dummy.visible = false;
      host.def.group.add(this.dummy);
    }
    this.door = (host.def.group.userData.door as THREE.Object3D | undefined) ?? null;
    const add = (kind: Agent['kind'], idx: number, seed: number, x: number, z: number, npc?: InteriorNpc): Agent => {
      const h: Human = npc ? npc.person : buildHuman(idx, false, kind === 'guard' ? GUARD_WEAR : INMATE), b = being(seed);
      if (!npc) host.def.group.add(h.group);
      const a: Agent = { id: npc?.id ?? `${kind}${this.folk.length}`, name: npc?.name ?? (kind === 'guard' ? `Officer ${b.name.split(' ')[1]}` : b.first), kind, b, h, npc, x, z, yaw: 0, hp: 0, full: kind === 'guard' ? 80 : 42 + b.t.nerve * 0.3, path: [], run: false, doing: 'idle', act: 'stand', face: 0, foe: null, blow: null, hurt: null, cover: 0, atk: 1, t: 0, up: 0, phase: idx * 1.7, stuck: 0, sayIn: 6 + (idx % 9) * 3, vx: 0, vz: 0, rest: 2 + (idx % 5), keen: 0 };
      a.hp = a.full;
      this.folk.push(a);
      return a;
    };
    const hale = host.def.npcs.find((n) => n.id === 'hale');
    if (hale) add('guard', 72, 9001, 9, 8.4, hale);
    for (const [idx, seed, x, z] of [[14, 9002, -16, 6.6], [70, 9003, -11.4, -6], [74, 9004, 1.8, -4], [32, 9005, 12.4, 6.6]] as const) add('guard', idx, seed, x, z);
    for (const [i, idx] of [10, 54, 22, 6, 26, 44, 38, 50, 2].entries()) { const s = DAYS.free[i], a = add('inmate', idx, 7000 + i * 13, s[0], s[1]); if (i === 8) { a.id = 'magpie'; a.name = 'Magpie'; } }
  }

  get inmates(): Agent[] { return this.folk.filter((a) => a.kind === 'inmate'); }
  get guards(): Agent[] { return this.folk.filter((a) => a.kind === 'guard'); }
  /** Somebody has you, or you are watching something: your feet are not your own. */
  get leads(): boolean { return !!this.lead || !!this.show; }
  get zone(): Zone { const p = this.host.player(); return zoneAt(p.x, p.z); }
  get swinging(): boolean { return !!this.mine; }
  /** Guards who would rather take hold of you than hit you. */
  private grabby(a: Agent): boolean { return a.kind === 'guard' && a.foe === 'you' && this.lastPunch > 2.4; }
  get fighting(): boolean { return this.folk.some((a) => a.foe === 'you' && a.doing === 'fight' && !this.grabby(a)); }

  // ---------------------------------------------------------------- Getting about

  private open(ax: number, az: number, bx: number, bz: number): boolean {
    const o = this.host.def.origin, d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.35);
    for (let i = 1; i < n; i++) if (this.host.def.solids.blocked(o.x + ax + ((bx - ax) * i) / n, o.z + az + ((bz - az) * i) / n, 0.26, 0.3, 1.7, 0.4)) return false;
    return true;
  }
  /** Round the furniture, through the doors. `any` ignores what is in the way, for people with keys. */
  route(from: Pt, to: Pt): Pt[] {
    if (this.open(from.x, from.z, to.x, to.z)) return [to];
    const near = (p: Pt): string => { let best = 'wb', bd = 1e9; for (const [k, [x, z]] of Object.entries(N)) { let d = Math.hypot(x - p.x, z - p.z); if (d > bd) continue; if (d > 0.6 && !this.open(p.x, p.z, x, z)) d += 30; if (d < bd) { bd = d; best = k; } } return best; };
    const a = near(from), b = near(to), dist = new Map<string, number>([[a, 0]]), prev = new Map<string, string>(), todo = new Set(Object.keys(N));
    while (todo.size) {
      let u = '', ud = Infinity;
      for (const k of todo) { const d = dist.get(k) ?? Infinity; if (d < ud) { ud = d; u = k; } }
      if (!u || u === b) break;
      todo.delete(u);
      for (const v of LINKS.get(u) ?? []) { const d = ud + Math.hypot(N[u][0] - N[v][0], N[u][1] - N[v][1]); if (d < (dist.get(v) ?? Infinity)) { dist.set(v, d); prev.set(v, u); } }
    }
    const out: Pt[] = [to];
    for (let k: string | undefined = b; k; k = k === a ? undefined : prev.get(k)) out.unshift({ x: N[k][0], z: N[k][1] });
    // Do not walk back to the first corner if you can already see the second
    while (out.length > 2 && this.open(from.x, from.z, out[1].x, out[1].z)) out.shift();
    return out;
  }
  private go(a: Agent, x: number, z: number, act: Act, face: number, run = false): void { a.path = this.route(a, { x, z }); a.act = act; a.face = face; a.run = run; if (a.doing !== 'down') a.doing = 'walk'; }

  /** The bell. Everybody sighs and moves. */
  bell(slot: Slot, now = false): void {
    this.slot = slot;
    this.nagged = '';
    this.inmates.forEach((a, i) => {
      const [x, z, face, act] = DAYS[slot][i % DAYS[slot].length];
      if (a.doing === 'down' || a.doing === 'fight') return;
      if (now || (slot === 'lock' && Math.hypot(a.x - x, a.z - z) < 4)) { a.x = x; a.z = z; a.yaw = a.face = face; a.act = act; a.path = []; a.doing = 'idle'; }
      else if (slot === 'lock' || (this.wasLock && slot === 'roll')) { // through a door that only opens for them
        const f = slot === 'lock' ? { x: x - 0.6, z: 13.6 } : { x, z };
        if (slot === 'roll') { a.x = x; a.z = 14.6; }
        this.go(a, f.x, f.z, act, face);
        if (slot === 'lock') a.path.push({ x, z });
      } else this.go(a, x, z, act, face);
    });
    this.wasLock = slot === 'lock';
    this.guards.forEach((g, i) => { if (g.doing !== 'fight' && g.doing !== 'down' && this.chief !== g) { const [k] = POSTS[slot === 'lock' ? 'night' : 'day'][i % 5]; this.go(g, ...N[k], 'patrol', 0); } });
  }
  private wasLock = false;

  // ---------------------------------------------------------------- Being taken places

  /** Somebody walks up to you, and then the two of you walk there. */
  escort(to: string, o: { rough?: boolean; lines?: string[]; by?: Agent; from?: Pt; then: () => void }): Agent {
    const p = o.from ?? this.host.player(), by = o.by ?? this.nearestGuard(p) ?? this.guards[0], path = this.route(p, { x: N[to][0], z: N[to][1] });
    let len = 0, a: Pt = p; for (const q of path) { len += Math.hypot(q.x - a.x, q.z - a.z); a = q; }
    if (by.doing === 'down') { by.doing = 'idle'; by.hp = by.full; }
    by.foe = null; by.blow = null; by.doing = 'idle'; by.path = [];
    this.heat = 'led'; this.mine = null; this.warnLeft = 0;
    this.lead = { path, by, rough: !!o.rough, speed: o.rough ? 3.6 : 3, said: 0, lines: o.lines ?? [], t: 0, done: o.then, len, gone: 0 };
    return by;
  }
  /** Get it over with. */
  skip(): void {
    const l = this.lead;
    if (this.show) { const d = this.show.done; this.show = null; this.dummy.visible = false; this.host.watch(null); this.host.hidePlayer(false); d(); return; }
    if (!l) return;
    const e = l.path[l.path.length - 1];
    if (e) { this.host.place(e.x, e.z, this.host.player().yaw, false); l.by.x = e.x + 1; l.by.z = e.z; }
    this.lead = null; this.heat = 'calm'; l.done();
  }
  private stepLead(dt: number): void {
    const l = this.lead!, p = this.host.player();
    l.t += dt;
    const next = l.path[0], each = l.lines.length ? l.len / l.lines.length : 1e9;
    if (l.said < l.lines.length && l.gone >= l.said * each) this.host.say(l.by.name, l.lines[l.said++]);
    if (!next) { this.lead = null; this.heat = 'calm'; l.done(); return; }
    const dx = next.x - p.x, dz = next.z - p.z, d = Math.hypot(dx, dz), s = Math.min(d, l.speed * dt), yaw = Math.atan2(dx, dz), side = l.rough ? 0.42 : 0.75;
    // They are at your elbow, half a step in front, or half a step behind if you need encouraging
    const back = l.rough ? -0.35 : 0.45, gx = p.x + Math.cos(yaw) * side + Math.sin(yaw) * back, gz = p.z - Math.sin(yaw) * side + Math.cos(yaw) * back, k = Math.min(1, dt * 5);
    const wait = Math.hypot(l.by.x - gx, l.by.z - gz) > 2.4 && l.t < 6;
    if (wait) { const w = this.walkTo(l.by, gx, gz, 4.4, dt); void w; this.host.place(p.x, p.z, Math.atan2(l.by.x - p.x, l.by.z - p.z), false); }
    else {
      l.by.x += (gx - l.by.x) * k; l.by.z += (gz - l.by.z) * k; l.by.yaw += wrap(yaw - l.by.yaw) * k; l.by.phase += l.speed * dt * 2;
      l.gone += s;
      this.host.place(p.x + (d > 1e-4 ? (dx / d) * s : 0), p.z + (d > 1e-4 ? (dz / d) * s : 0), yaw, true);
      if (d < 0.12) l.path.shift();
    }
  }
  /** Held by the arms, if they are being rough about it. */
  get rough(): boolean { return !!this.lead?.rough || this.heat === 'held'; }

  /** An empty bunk, seen for the first time by somebody who has to explain it. */
  surprise(done: () => void): void {
    const by = this.guards[1] ?? this.guards[0];
    this.host.hidePlayer(true);
    this.slot = 'lock'; this.bell('lock', true);
    this.guards.forEach((g, i) => { g.foe = null; g.blow = null; g.doing = 'idle'; g.path = []; if (g !== by) { g.x = 9 - i * 1.5; g.z = 11.4; } });
    by.x = -15; by.z = 12.8; by.path = [{ x: -26, z: 13.7 }]; by.doing = 'walk'; by.run = false; by.act = 'watch'; by.face = 0;
    this.dummy.visible = true;
    this.host.watch([-25.5, 1.75, 16.9], [-27, 0.85, 18.95]);
    this.show = { t: 0, by, step: 0, done };
  }
  private stepShow(dt: number): void {
    const s = this.show!, g = s.by, at = (n: number, f: () => void): void => { if (s.step === n) { s.step++; f(); } };
    s.t += dt;
    if (!g.path.length) s.t = Math.max(s.t, 5);
    if (s.t > 1) at(0, () => this.host.say(g.name, 'Bunk one. Lights out, sunshine.'));
    if (s.t > 3.4 && !s.cut) { s.cut = true; this.host.watch([-26.7, 1.75, 18.6], [-25.85, 1.32, 13]); }
    if (s.t > 5.6) at(1, () => this.host.say(g.name, '...Sunshine?'));
    if (s.t > 7.4) at(2, () => { playSfx('siren'); this.host.say(g.name, 'It is a PILLOW. It is a pillow with a HAT on! BUNK ONE IS EMPTY!'); this.guards.filter((q) => q !== g).forEach((q, i) => this.go(q, [-27.3, -24.9, -26.9, -25.3][i % 4], 11.9 - (i > 1 ? 1.4 : 0), 'watch', 0, true)); });
    if (s.t > 9.6) at(3, () => this.host.say(any(this.inmates).name, 'They never! They NEVER! Go on, my child!'));
    if (s.t > 11.2) at(4, () => this.host.say(g.name, 'One short! Tell the gate! Tell EVERYONE!'));
    if (s.t > 13.2) this.skip();
  }

  // ---------------------------------------------------------------- Trouble

  private nearestGuard(p: Pt, r = 1e9): Agent | null { let b: Agent | null = null; for (const g of this.guards) if (g.doing !== 'down') { const d = Math.hypot(g.x - p.x, g.z - p.z); if (d < r) { r = d; b = g; } } return b; }
  near(r = 2.1): Agent | null { const p = this.host.player(); let b: Agent | null = null; for (const a of this.folk) if (a.doing !== 'down' && !a.npc) { const d = Math.hypot(a.x - p.x, a.z - p.z); if (d < r && !(this.slot === 'lock' && a.kind === 'inmate' && a.z > 15)) { r = d; b = a; } } return b; }

  /** Swing at whoever is in front of you. Returns the way to face. */
  /** Something you threw has come down here. */
  clobber(x: number, z: number, dmg: number, yaw: number): boolean {
    const f = this.folk.find((a) => a.doing !== 'down' && Math.hypot(a.x - x, a.z - z) < 0.75);
    if (!f) return false;
    this.land(f, Math.max(1, dmg), 1.2, yaw, dmg > 15 ? 'hook' : 'cross', 'you');
    return true;
  }
  swing(move: Move): void { const sec = MOVE_SEC[move]; this.cd = sec; this.mine = { move, t: 0, sec, f: null, done: false }; }
  get kicking(): boolean { return this.mine?.move === 'kick'; }
  punch(kick = false): number | null {
    if (this.leads || this.cd > 0) return null;
    if (this.heat === 'held') return null;
    const p = this.host.player();
    if (!kick) this.combo = this.comboT > 0 ? (this.combo + 1) % COMBO.length : 0;
    const move: Move = kick ? 'kick' : COMBO[this.combo], sec = MOVE_SEC[move];
    let f: Agent | null = null, r = 2.3;
    for (const a of this.folk) if (a.doing !== 'down') { const d = Math.hypot(a.x - p.x, a.z - p.z) + (a.foe === 'you' ? -0.4 : 0) + (Math.abs(wrap(Math.atan2(a.x - p.x, a.z - p.z) - p.yaw)) > 1.5 ? 0.9 : 0); if (d < r) { r = d; f = a; } }
    this.mine = { move, t: 0, sec, f, done: false };
    this.comboT = sec + 0.8; this.cd = sec * 0.86 + (move === 'hook' || move === 'upper' || kick ? 0.3 : 0); this.lastPunch = 0;
    playSfx('whoosh');
    return f ? Math.atan2(f.x - p.x, f.z - p.z) : p.yaw;
  }
  /** They have hold of you. True if you got loose. */
  struggle(ok: boolean): boolean {
    if (this.heat !== 'held') return false;
    playSfx(ok ? 'whoosh' : 'step'); this.host.shake(0.04);
    if (!ok) { this.grip += 0.35; return false; }
    this.heat = 'hunted'; this.grip = 0; this.warnLeft = 0;
    const g = this.chief; if (g) { const p = this.host.player(), y = Math.atan2(g.x - p.x, g.z - p.z); g.vx = Math.sin(y) * 6; g.vz = Math.cos(y) * 6; g.hurt = { move: 'shove', t: 0, side: 1 }; g.rest = 1.3; }
    this.on('loose');
    return true;
  }
  /** So many of them, whoever is nearest. */
  pickOn(n: number): void { const p = this.host.player(); this.inmates.filter((a) => a.doing !== 'down').sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)).slice(0, n).forEach((a, i) => { if (Math.hypot(a.x - p.x, a.z - p.z) > 6 && this.riot <= 0) { a.run = true; } this.provoke(a); a.atk = 0.8 + i * 0.7; a.keen = 8; }); }
  /** Say the wrong thing to somebody. */
  provoke(a: Agent): void { a.foe = 'you'; a.doing = 'fight'; a.path = []; a.atk = 0.8; this.egg(); }
  calm(): void { for (const a of this.folk) if (a.foe === 'you') { a.foe = null; if (a.doing === 'fight') a.doing = 'idle'; } this.heat = 'calm'; this.warnLeft = 0; this.chief = null; this.grip = 0; }
  startRiot(sec = 55): void {
    this.riot = sec; this.heat = 'calm'; this.chief = null;
    playSfx('siren');
    const gs = this.guards;
    this.inmates.forEach((a, i) => { if (a.doing !== 'down') { a.foe = gs[i % gs.length]; a.doing = 'fight'; a.path = []; } });
    gs.forEach((g, i) => { g.foe = this.inmates[i % 9]; g.doing = 'fight'; g.path = []; });
    this.host.say(any(this.inmates).name, 'NOW! NOW NOW NOW!');
  }
  /** A door they are all too busy to watch. */
  get slipAway(): boolean { const p = this.host.player(); return this.riot > 0 && Math.hypot(p.x - 13.4, p.z - 1.6) < 1.9; }
  private egg(): void { if (this.eggCd > 0) return; this.eggCd = 4; const p = this.host.player(), l = this.inmates.filter((a) => a.doing !== 'down' && a.foe !== 'you' && Math.hypot(a.x - p.x, a.z - p.z) < 14); if (l.length) { const a = any(l); this.host.say(a.name, any(EGG)); } }

  private land(f: Agent, dmg: number, push: number, yaw: number, move: Move, by: Agent | 'you'): void {
    if (f.doing === 'fight' && move !== 'hook' && move !== 'upper' && move !== 'kick' && Math.random() < (f.kind === 'guard' ? 0.36 : 0.22)) { f.cover = 0.5; f.hp -= dmg * 0.2; f.atk = Math.min(f.atk, 0.3); playSfx('step'); return; }
    const side = Math.random() < 0.5 ? 1 : -1;
    f.hp -= dmg; f.hurt = { move, t: 0, side }; f.vx += Math.sin(yaw) * push; f.vz += Math.cos(yaw) * push; f.atk = Math.max(f.atk, move === 'jab' ? 0.12 : 0.45);
    if (move !== 'jab') f.blow = null;
    playSfx('punch');
    if (move !== 'jab' && move !== 'kick') this.blood.spray(f.x, 1.52, f.z, yaw + side * 0.4, dmg / 40);
    if (f.hp < f.full * 0.8 && move !== 'kick') this.blood.face(f.h, f.hp <= 0 ? 3 : f.hp < f.full * 0.45 ? 2 : 1);
    if (f.hp <= 0) { f.doing = 'down'; f.t = 0; f.up = 0; f.vx *= 0.35; f.vz *= 0.35; { const o = this.host.def.origin; choose(f.h, move, yaw, f.yaw, f.x, f.z, (x, z) => !this.host.def.solids.blocked(o.x + x, o.z + z, 0.28, 0.3, 1.2, 0.4)); } f.path = []; f.foe = null; f.blow = null; this.blood.spot(f.x + Math.sin(yaw) * 0.8, f.z + Math.cos(yaw) * 0.8, 0.015, 0.26); }
    if (by === 'you') {
      this.egg();
      if (f.kind === 'guard') { this.on('hitGuard', f); if (f.hp <= 0) this.on('beatGuard', f); this.hunt(); if (f.hp > 0) this.provoke(f); }
      else {
        this.on(f.hp <= 0 ? 'beatInmate' : 'hitInmate', f);
        if (f.hp > 0 && f.foe !== 'you' && !this.riot) { if (swings(f.b, -20) || f.hp < f.full * 0.7) this.provoke(f); else { this.go(f, f.x + Math.sin(yaw) * 5, f.z + Math.cos(yaw) * 5, 'watch', yaw + Math.PI, true); this.host.say(f.name, 'What was that FOR?'); } }
      }
    }
  }
  /** No more asking. */
  hunt(): void { if (this.heat === 'led' || this.riot) return; this.heat = 'hunted'; this.warnLeft = 0; }

  // ---------------------------------------------------------------- Every frame

  /** `slot` is what the bell last said; `locked` means your own door is shut. */
  update(dt: number, slot: Slot, locked: boolean, max: boolean): void {
    this.time += dt;
    if (slot !== this.slot) this.bell(slot);
    this.cd = Math.max(0, this.cd - dt); this.comboT = Math.max(0, this.comboT - dt); this.lastPunch += dt; this.eggCd = Math.max(0, this.eggCd - dt);
    if (this.myHurt && (this.myHurt.t += dt) > 0.5) this.myHurt = null;
    const p = this.host.player();
    // Your fist
    const m = this.mine;
    if (m) {
      m.t += dt;
      if (!m.done && m.t >= m.sec * IMPACT[m.move]) { m.done = true; const f = m.f, q = FORCE[m.move]; if (f && f.doing !== 'down' && Math.hypot(f.x - p.x, f.z - p.z) < q.reach + 0.35) { this.host.shake(0.012 + q.dmg * 0.002); this.land(f, q.dmg * (1 + Math.min(100, this.host.strength()) * 0.006), q.push, Math.atan2(f.x - p.x, f.z - p.z), m.move, 'you'); } }
      if (m.t >= m.sec) this.mine = null;
    }
    if (this.show) this.stepShow(dt);
    else if (this.lead) this.stepLead(dt);
    else if (!max) this.watchYou(dt, p, locked);
    if (this.riot > 0) {
      this.riot -= dt;
      for (const a of this.folk) if (a.doing !== 'down' && !a.foe) { const l = (a.kind === 'guard' ? this.inmates : this.guards).filter((q) => q.doing !== 'down'); if (l.length) { a.foe = l.sort((x, y) => Math.hypot(x.x - a.x, x.z - a.z) - Math.hypot(y.x - a.x, y.z - a.z))[0]; a.doing = 'fight'; } }
      if (this.riot <= 0) { this.riot = 0; for (const a of this.folk) { a.foe = null; if (a.doing === 'fight') a.doing = 'idle'; } this.bell(slot); this.on('riotOver'); }
    } else this.squabble(dt);
    for (const a of this.folk) this.step(a, dt, p);
    this.blood.update(dt);
    // The red door knows who has keys
    if (this.door) { const open = this.riot > 0 || (this.lead && [p.x, this.lead.by.x].some((x) => Math.abs(x - 14.8) < 4)) || this.folk.some((a) => Math.hypot(a.x - 14.8, a.z - 1.6) < 1.8); this.doorK += ((open ? 1 : 0) - this.doorK) * Math.min(1, dt * 4); this.door.position.z = 1.6 + this.doorK * 1.95; }
  }

  private watchYou(dt: number, p: { x: number; z: number; blocking: boolean }, locked: boolean): void {
    if (this.riot > 0) { this.heat = 'calm'; return; }
    const zone = zoneAt(p.x, p.z), much = locked ? 'no' : minds(this.slot, zone);
    if (this.heat === 'held') {
      const g = this.chief;
      if (!g || g.doing === 'down') { this.heat = 'hunted'; return; }
      this.grip += dt;
      if (this.grip > 1.5) { this.grip = 0; this.host.say(g.name, any(GRAB)); this.on('dragged', g); }
      return;
    }
    if (this.heat === 'hunted') {
      const g = this.nearestGuard(p);
      if (!g) { if (this.guards.every((q) => q.doing === 'down')) this.heat = 'calm'; return; }
      for (const q of this.guards) if (q.doing !== 'down' && Math.hypot(q.x - p.x, q.z - p.z) < (this.lastPunch < 6 ? 60 : 22)) { q.foe = 'you'; if (q.doing !== 'fight') { q.doing = 'fight'; q.atk = 0.8; } }
      // They would rather hold you than hit you, unless you are hitting them
      if (this.lastPunch > 2.4 && Math.hypot(g.x - p.x, g.z - p.z) < 1.15 && g.rest <= 0) { this.heat = 'held'; this.chief = g; this.grip = 0; for (const q of this.guards) { q.foe = null; q.blow = null; if (q.doing === 'fight') q.doing = 'idle'; } playSfx('rack'); }
      return;
    }
    const g = this.guards.find((q) => q.doing !== 'down' && q.doing !== 'fight' && this.sees(q, p));
    if (this.heat === 'warned') {
      const c = this.chief;
      this.warnLeft -= dt;
      if (much === 'no') { if (c) { this.host.say(c.name, any(THANKS)); this.patrol(c); } this.heat = 'calm'; this.chief = null; this.on('obeyed'); return; }
      if (c && c.doing !== 'down') { const d = Math.hypot(c.x - p.x, c.z - p.z); if (d > 2.6) { if (c.doing !== 'walk' || c.stuck > 0.5 || (this.time * 2 | 0) !== ((this.time - dt) * 2 | 0)) this.go(c, p.x, p.z, 'watch', 0); } else { c.path = []; c.doing = 'idle'; c.act = 'watch'; c.face = Math.atan2(p.x - c.x, p.z - c.z); } }
      if (this.warnLeft <= 0) {
        if (much === 'nag') { if (c) { this.host.say(c.name, any(SHRUG)); this.patrol(c); } this.nagged = this.slot; this.heat = 'calm'; this.chief = null; this.on('ignored'); }
        else { if (c) this.host.say(c.name, 'Right then.'); this.hunt(); }
      }
      return;
    }
    if (much === 'no' || !g || (much === 'nag' && this.nagged === this.slot)) { this.seenOut = Math.max(0, this.seenOut - dt); return; }
    this.seenOut += dt;
    if (this.seenOut < 0.9) return;
    this.seenOut = 0; this.heat = 'warned'; this.chief = g; this.warnLeft = much === 'nag' ? 10 : this.slot === 'roll' ? 5 : 7;
    this.host.say(g.name, any(WARN[zone === 'office' ? 'office' : this.slot] ?? WARN.office));
    playSfx('whoosh');
  }
  private sees(g: Agent, p: Pt): boolean {
    const dx = p.x - g.x, dz = p.z - g.z, d = Math.hypot(dx, dz);
    return d < 3 || (d < 15 && Math.abs(wrap(Math.atan2(dx, dz) - g.yaw)) < 1.05 && this.open(g.x, g.z, p.x, p.z));
  }
  private patrol(g: Agent): void { const i = this.guards.indexOf(g), [a, b] = POSTS[this.slot === 'lock' ? 'night' : 'day'][i % 5], q = Math.hypot(g.x - N[a][0], g.z - N[a][1]) < 1.5 ? b : a; this.go(g, ...N[q], 'patrol', 0); }

  /** Nine people who did not choose each other. */
  private squabble(dt: number): void {
    if (this.slot === 'lock' || this.slot === 'roll' || this.leads || (this.brawlIn -= dt) > 0) return;
    this.brawlIn = 40 + Math.random() * 45;
    const l = this.inmates.filter((a) => a.doing === 'idle' && a.act !== 'press');
    for (const a of l) { const b = l.find((q) => q !== a && Math.hypot(q.x - a.x, q.z - a.z) < 3.2); if (!b || a.b.t.temper + b.b.t.temper < 90) continue; a.foe = b; b.foe = a; a.doing = b.doing = 'fight'; a.atk = 0.4; this.host.say(a.name, any(['You what? You WHAT?', 'That was MY pudding.', 'Say it to my face. This is my face.', 'You looked at my letter.'])); break; }
  }

  private walkTo(a: Agent, x: number, z: number, v: number, dt: number): boolean {
    const dx = x - a.x, dz = z - a.z, d = Math.hypot(dx, dz);
    if (d < 0.12) return true;
    const s = Math.min(d, v * dt), yaw = Math.atan2(dx, dz);
    a.x += (dx / d) * s; a.z += (dz / d) * s; a.yaw += wrap(yaw - a.yaw) * Math.min(1, dt * 8); a.phase += v * dt * 1.9;
    return d - s < 0.12;
  }

  private step(a: Agent, dt: number, p: { x: number; z: number; blocking: boolean }): void {
    const h = a.h, g = h.group;
    a.t += dt; a.rest = Math.max(0, a.rest - dt); a.cover = Math.max(0, a.cover - dt);
    if (a.hurt && (a.hurt.t += dt) > 0.5) a.hurt = null;
    let speed = 0;
    unwind(h);
    if (a.doing === 'down') {
      g.rotation.x = 0;
      if (a.up > 0 || a.t > (a.kind === 'guard' ? 14 : 18)) { if (!a.up) { const q = restAt(h, a.x, a.z, a.yaw); a.x = q.x; a.z = q.z; } a.up += dt / 1.9; getUp(h, a.up); if (a.up >= 1) { a.up = 0; a.hp = a.full * 0.6; a.doing = 'idle'; g.rotation.x = 0; if (a.kind === 'guard') this.patrol(a); else { const [x, z, f, act] = DAYS[this.slot][this.inmates.indexOf(a) % 9]; this.go(a, x, z, act, f); } } }
      else fall(h, a.t, a.full);
      g.position.set(a.x, 0, a.z);
      return;
    }
    const led = this.lead?.by === a;
    if (this.chat === a && a.doing !== 'fight') a.yaw += wrap(Math.atan2(p.x - a.x, p.z - a.z) - a.yaw) * Math.min(1, dt * 8);
    else if (led) speed = this.lead!.speed;
    else if (this.heat === 'held' && this.chief === a) { const y = Math.atan2(p.x - a.x, p.z - a.z); a.yaw += wrap(y - a.yaw) * Math.min(1, dt * 9); }
    else if (a.doing === 'fight') {
      const f = a.foe, t = f === 'you' ? p : f;
      if (!t || (f !== 'you' && (f as Agent).doing === 'down')) { a.foe = null; a.doing = 'idle'; if (a.kind === 'guard' && !this.riot) this.patrol(a); }
      else {
        const dx = t.x - a.x, dz = t.z - a.z, d = Math.hypot(dx, dz), want = Math.atan2(dx, dz);
        a.yaw += wrap(want - a.yaw) * Math.min(1, dt * 9);
        // An honest scrap between two people gets broken up; one that has gone cold is over
        a.keen -= dt;
        if (f === 'you' && a.kind === 'inmate' && d > 7 && a.keen <= 0) { a.foe = null; a.doing = 'idle'; }
        if (d > (this.grabby(a) ? 0.85 : 1.35) && !a.hurt && !a.blow) {
          if (d > 3 && !this.open(a.x, a.z, t.x, t.z)) { if (!a.path.length || (this.time * 2 | 0) !== ((this.time - dt) * 2 | 0)) a.path = this.route(a, t); const n = a.path[0]; speed = 5; if (n && this.walkTo(a, n.x, n.z, speed, dt)) a.path.shift(); }
          else { speed = d > 3 ? 5 : 2.4; const nx = a.x + Math.sin(want) * speed * dt, nz = a.z + Math.cos(want) * speed * dt, o = this.host.def.origin; if (!this.host.def.solids.blocked(o.x + nx, o.z + nz, 0.28, 0.3, 1.7, 0.4)) { a.x = nx; a.z = nz; } a.phase += speed * dt * 1.9; }
        }
        a.atk -= dt;
        const waits = f === 'you' && this.folk.filter((q) => q !== a && q.foe === 'you' && q.blow).length > 1, holds = this.grabby(a);
        if (d < 1.6 && a.atk <= 0 && !a.blow && !a.cover && !waits && !holds) { const r = Math.random(); a.blow = { move: r < 0.42 ? 'jab' : r < 0.72 ? 'cross' : r < 0.92 ? 'hook' : 'upper', t: 0, done: false, flip: Math.random() < 0.25 }; a.atk = 1 + Math.random(); playSfx('whoosh'); }
        const b = a.blow;
        if (b) {
          const sec = MOVE_SEC[b.move] * 1.35;
          b.t += dt;
          if (!b.done && b.t >= sec * IMPACT[b.move]) {
            b.done = true;
            const q = FORCE[b.move];
            if (d < q.reach) {
              if (f === 'you') { const full = q.dmg * (a.kind === 'guard' ? 0.62 : 0.5); playSfx('punch'); this.myHurt = { move: p.blocking ? 'jab' : b.move, t: 0, side: Math.random() < 0.5 ? 1 : -1 }; if (!p.blocking && b.move !== 'jab') this.blood.spray(p.x, 1.5, p.z, a.yaw, 0.2); this.onHurt(p.blocking ? full * 0.2 : full, a.name, a.yaw); if (!p.blocking && b.move !== 'jab' && Math.random() < (b.move === 'cross' ? 0.06 : 0.24)) this.onFloor(b.move, a.yaw); }
              else this.land(f as Agent, q.dmg * 0.8, q.push, a.yaw, b.move, a);
            }
          }
          if (b.t >= sec) a.blow = null;
        }
        // Break it up
        if (a.kind === 'inmate' && a.t > 4 && !this.riot) for (const o of this.guards) if (o.doing !== 'fight' && o.doing !== 'down' && this.lead?.by !== o && this.chief !== o && Math.hypot(o.x - a.x, o.z - a.z) < 18) {
          if (Math.hypot(o.x - a.x, o.z - a.z) > 2.2) { if (o.act !== 'watch' || !o.path.length) this.go(o, a.x, a.z, 'watch', 0, true); }
          else { this.host.say(o.name, 'Break it up! BREAK IT UP!'); playSfx('whoosh'); const f2 = a.foe; a.foe = null; a.doing = 'idle'; a.rest = 3; if (f2 && f2 !== 'you') { f2.foe = null; f2.doing = 'idle'; } this.on('broken', f2 === 'you' ? o : undefined); if (f2 === 'you' && this.lastPunch < 1.2) this.hunt(); this.patrol(o); }
          break;
        }
      }
    } else if (a.path.length) {
      speed = a.run ? 5 : a.kind === 'guard' ? 1.7 : 2.7;
      const n = a.path[0], ox = a.x, oz = a.z;
      if (this.walkTo(a, n.x, n.z, speed, dt)) { a.path.shift(); if (!a.path.length) { a.doing = 'idle'; a.run = false; a.rest = 3 + Math.random() * 4; } }
      // Two people, one doorway
      for (const q of this.folk) if (q !== a && q.doing !== 'down') { const dx = a.x - q.x, dz = a.z - q.z, d = Math.hypot(dx, dz); if (d < 0.55 && d > 0.01) { a.x += (dx / d) * dt * 1.2 - (dz / d) * dt * 0.8; a.z += (dz / d) * dt * 1.2 + (dx / d) * dt * 0.8; } }
      a.stuck = Math.hypot(a.x - ox, a.z - oz) < speed * dt * 0.3 ? a.stuck + dt : 0;
    } else {
      a.doing = 'idle';
      if (a.kind === 'guard' && a.act === 'patrol' && a.rest <= 0 && this.chief !== a) this.patrol(a);
      const close = Math.hypot(p.x - a.x, p.z - a.z) < 2.6 && ['stand', 'chat', 'watch', 'patrol', 'wait'].includes(a.act) && !(this.slot === 'lock' && a.kind === 'inmate');
      a.yaw += wrap((close ? Math.atan2(p.x - a.x, p.z - a.z) : a.face) - a.yaw) * Math.min(1, dt * 4);
    }
    a.x += a.vx * dt; a.z += a.vz * dt; a.vx *= Math.pow(0.02, dt); a.vz *= Math.pow(0.02, dt);
    g.position.set(a.x, 0.02, a.z);
    g.rotation.set(0, a.yaw, 0);
    this.host.gait(h, speed > 0.2 ? Math.sin(a.phase) * Math.min(0.8, 0.28 + speed * 0.08) : 0);
    const t = this.time + a.phase;
    if (a.blow) strike(h, a.blow.move, a.blow.t / (MOVE_SEC[a.blow.move] * 1.35), t, a.blow.flip);
    else if (a.cover > 0) guard(h, t, true);
    else if (this.grabby(a)) { const k = Math.max(0, 1 - Math.hypot(p.x - a.x, p.z - a.z) / 4); for (const [m, s] of [[h.leftArm, 1], [h.rightArm, -1]] as const) { m.rotation.x = -0.35 - k * 0.85; m.rotation.y = 0.3 * s; low(m, -0.7 + k * 0.4); fist(m, 0.15); } }
    else if (a.doing === 'fight' && speed < 3) guard(h, t);
    else if (led || (this.heat === 'held' && this.chief === a)) { const k = this.rough ? 1 : 0.55; h.leftArm.rotation.x = -0.85 * k; low(h.leftArm, -0.75); h.leftArm.rotation.y = 0.35; if (this.rough) { h.rightArm.rotation.x = -1.05; low(h.rightArm, -0.6); fist(h.rightArm, 0.8); } fist(h.leftArm, 0.8); }
    else if (speed < 0.2) this.idle(a, t);
    if (this.show?.by === a && this.show.step === 2) { h.head!.rotation.y = Math.sin(t * 9) * 0.35; if (h.body) h.body.rotation.x = 0.16; }
    if (this.show && this.show.step >= 3 && a.kind === 'guard') { for (const [m, s] of [[h.leftArm, 1], [h.rightArm, -1]] as const) { m.rotation.x = -2.5; m.rotation.y = 0.5 * s; low(m, -1.9); } h.head!.rotation.y = Math.sin(t * 6) * 0.5; }
    if (a.hurt) reel(h, a.hurt.move, a.hurt.t / 0.5, a.hurt.side);
    // Muttering
    if ((a.sayIn -= dt) <= 0) { a.sayIn = 22 + Math.random() * 30; if (!this.leads && this.heat === 'calm' && Math.hypot(p.x - a.x, p.z - a.z) < 6) this.host.say(a.name, any(a.kind === 'guard' ? ['Keep it moving.', 'I am counting you.', 'Shift ends at six. Not that I am counting that.'] : MUTTER[this.slot])); }
  }

  private idle(a: Agent, t: number): void {
    const h = a.h, w = Math.sin(t * 1.3) * 0.04;
    if (a.act === 'pushup') {
      const k = (Math.sin(t * 2.6) + 1) / 2;
      h.group.rotation.set(1.42, a.yaw, 0, 'YXZ'); h.group.position.y = 0.2 + k * 0.17 - 0.06;
      for (const m of [h.leftArm, h.rightArm]) { m.rotation.x = -1.45 + (1 - k) * 0.75; low(m, -(1 - k) * 1.5); }
      h.leftLeg.rotation.x = h.rightLeg.rotation.x = 0; return;
    }
    if (h.group.rotation.order !== 'XYZ') h.group.rotation.order = 'XYZ';
    if (a.act === 'press') { const k = Math.max(0, Math.sin(t * 1.9)); h.rightArm.rotation.x = -1.7 + k * 0.9; low(h.rightArm, -0.7); h.leftArm.rotation.x = -0.8; low(h.leftArm, -0.8); if (h.body) h.body.rotation.x = 0.06 + k * 0.1; }
    else if (a.act === 'bag') { const c = t % 1.7, m: Move = c < 0.45 ? 'jab' : c < 0.95 ? 'cross' : 'hook', s = c < 0.45 ? c / 0.34 : c < 0.95 ? (c - 0.45) / 0.46 : (c - 0.95) / 0.56; if (s <= 1) strike(h, m, s, t); else guard(h, t); }
    else if (a.act === 'hoop') { const k = Math.max(0, Math.sin(t * 1.5)); for (const m of [h.leftArm, h.rightArm]) { m.rotation.x = -1.2 - k * 1.5; low(m, -1.3 + k * 1.1); } }
    else if (a.act === 'mop') { h.leftArm.rotation.x = -0.75 + Math.sin(t * 2.2) * 0.3; h.rightArm.rotation.x = -0.95 + Math.sin(t * 2.2) * 0.3; low(h.leftArm, -0.6); low(h.rightArm, -0.9); if (h.body) h.body.rotation.y = Math.sin(t * 2.2) * 0.2; }
    else if (a.act === 'chat') { h.rightArm.rotation.x = -0.35 + Math.sin(t * 2.1) * 0.25; low(h.rightArm, -1 + Math.sin(t * 3.1) * 0.35); h.leftArm.rotation.x = w; low(h.leftArm, -0.3); if (h.head) h.head.rotation.x = Math.sin(t * 2.4) * 0.06; }
    else if (a.kind === 'guard' || a.act === 'watch') { h.leftArm.rotation.x = h.rightArm.rotation.x = 0.35; low(h.leftArm, -0.9); low(h.rightArm, -0.9); h.leftArm.rotation.z = 0.25; h.rightArm.rotation.z = -0.25; } // hands behind the back
    else { h.leftArm.rotation.x = w; h.rightArm.rotation.x = -w; low(h.leftArm, -0.25); low(h.rightArm, -0.25); if (h.head) h.head.rotation.y = Math.sin(t * 0.7) * 0.25; }
  }

  /** Your own body in here. */
  pose(h: Human, t: number): boolean {
    const b = this.host.player().blocking;
    if (this.rough) { // arms up your back
      for (const [m, s] of [[h.leftArm, 1], [h.rightArm, -1]] as const) { m.rotation.x = 0.55; m.rotation.z = 0.3 * s; low(m, -1.25); }
      if (h.body) h.body.rotation.x = 0.16; if (h.head) h.head.rotation.x = 0.2;
      return true;
    }
    if (this.mine) strike(h, this.mine.move, this.mine.t / this.mine.sec, t); else if (b) guard(h, t, true); else if (this.comboT > 0 || this.fighting) guard(h, t); else if (!this.myHurt) return false;
    if (this.myHurt) reel(h, this.myHurt.move, this.myHurt.t / 0.5, this.myHurt.side);
    return true;
  }
  /** People you would have to walk round. */
  contact(x: number, z: number): Pt | null {
    let ox = 0, oz = 0;
    if (this.leads) return null;
    for (const a of this.folk) if (a.doing !== 'down') { const dx = x - a.x, dz = z - a.z, d = Math.hypot(dx, dz); if (d < 0.6 && d > 1e-3) { ox += (dx / d) * (0.6 - d); oz += (dz / d) * (0.6 - d); } }
    return ox || oz ? { x: ox, z: oz } : null;
  }
  after(): string { return any(AFTER); }
  static readonly WINGS = WINGS;
}
const MUTTER: Record<Slot, string[]> = {
  roll: ['Here. Obviously.', 'Every day the same number. You would think they would write it down.'], work: ['My press sticks. I have named it.', 'Straight, he says. I am not straight. The plate is not straight.'], meal: ['What is it today? Do not tell me.', 'I had this yesterday. I mean this exact one.'],
  yard: ['Sun. I remember him.', 'Forty more. Then forty more.', 'Watch the shoulder!'], free: ['Your deal.', 'I am writing to my sister. How do you spell "innocent"?', 'Nine more Christmases. Eight, if I am good. So nine.'], lock: ['Night, wing.', 'Who is crying? It is me. I am crying.', 'Somebody sing something.'],
};
