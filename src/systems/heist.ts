// Heists: the floor plans, the people, and everything that happens between the door and the getaway. No graphics in here.
import { HEIST_CELLS } from './services';
import type { Pt } from './crime';

export type HeistId = 'jeweller' | 'bank' | 'museum' | 'prison';
export type Approach = 'quiet' | 'loud';
export type NoteId = 'cams' | 'guards' | 'vault';

// ---------- Floor plans ----------
// One letter is one square metre. The street is at the top.
//   # wall   p pillar   c counter   x desk   . floor
//   E front doors   S side door   K keypad door   V vault door
//   B bunk   C cell door   s where you start   l the evidence shelf with your things on it
//   g display case   $ cash   o gold or a painting   j jewels   * the Sunstone
const PLANS: Record<HeistId, string[]> = {
  jeweller: [
    '##########EE##########',
    '#....................#',
    '#.g.g.g......g.g.g...#',
    '#....................#',
    '#....................#',
    '#.g.g.g......g.g.g...#',
    '#....................#',
    '#..cccccc..cccccc....#',
    '#....................#',
    '######KK###########..#',
    '#........#........#..#',
    '#........#........#..S',
    '#..$.....V...oo...#..S',
    '#..xx....V...jj...#..#',
    '#........#........#..#',
    '######################',
  ],
  bank: [
    '##############EE##############',
    '#............................#',
    '#..p......p........p......p..#',
    '#............................#',
    '#............................#',
    '#..p......p........p......p..#',
    '#............................#',
    '#..cccccccccc....cccccccccc..#',
    '#..$...$.....c..c.....$...$..#',
    '#............................#',
    '#######KK############KK#######',
    '#..........#........#........#',
    '#..xx..xx..#........#..xx....S',
    '#..........K........#........S',
    '#..........K........#........#',
    '#..xx..xx..#........K..xx....#',
    '#..........#........K........#',
    '#..........#........#........#',
    '##############VV##############',
    '########..............########',
    '########.$$..oo..oo.$.########',
    '########..............########',
    '########..j..$$..j....########',
    '##############################',
  ],
  museum: [
    '################EE################',
    '#................................#',
    '#..g....g..............g....g....#',
    '#................................#',
    '#................................#',
    '#..g....g..............g....g....#',
    '#................................#',
    '#............pp....pp............#',
    '####...####################...####',
    '#..........#..........#..........#',
    '#..o....o..#..p....p..#..g....g..#',
    '#..........#..........#..........#',
    '#..........K..........K..........#',
    '#..........K..........K..........#',
    '#..g....g..#..p....p..#..o....o..#',
    '#..........#..........#..........S',
    '#..........#..........#..........S',
    '##############......##############',
    '##############......##############',
    '##############......##############',
    '##############......##############',
    '################VV################',
    '##########..............##########',
    '##########..o..j.*.j..o.##########',
    '##########..............##########',
    '##################################',
  ],
  prison: [
    '##############EE##############',
    '#.........#........#.........#',
    '#.xx...xx.#........#..l...$..#',
    '#.........K........K.........#',
    '#.........K........K.........#',
    '#.xx...xx.#.cccccc.#..$...$..#',
    '#.........#........#.........#',
    '##########........############',
    '#............................#',
    '#............................#',
    '#..p......p........p......p..#',
    '#.....cccc...cccc...cccc.....#',
    '#............................#',
    '####CC####################KK##',
    '#......############..........#',
    '#......############..c....c..#',
    '#......############..c....c..S',
    '#.BB...############..........S',
    '#....s.############..c....c..#',
    '#......############..........#',
    '##############################',
  ],
};

export interface Rect { x: number; z: number; w: number; d: number }
export interface DoorSpec extends Rect { kind: 'keypad' | 'vault' | 'cell' }
export type LootKind = 'case' | 'cash' | 'gold' | 'art' | 'jewels' | 'star' | 'locker';
export interface LootSpec { kind: LootKind; x: number; z: number; units: number; value: number }
export interface Exit { id: 'front' | 'side'; x: number; z: number; /** Way into the building. */ nx: number; nz: number }
export interface CamSpec { x: number; z: number; yaw: number; sweep: number }
export interface LaserSpec { x0: number; x1: number; z: number; phase: number }

export interface Level {
  id: HeistId;
  w: number;
  d: number;
  walls: Rect[];
  pillars: Rect[];
  low: (Rect & { what: 'counter' | 'desk' | 'bunk' })[];
  doors: DoorSpec[];
  loot: LootSpec[];
  exits: Record<'front' | 'side', Exit>;
  /** Patrol rounds, one list per guard. */
  rounds: Pt[][];
  cams: CamSpec[];
  lasers: LaserSpec[];
  /** The box that switches the lasers and the weight sensor off. */
  power: Pt | null;
  notes: { id: NoteId; x: number; z: number; label: string; found: string }[];
  /** Where staff and customers stand while the place is open. */
  folk: { x: number; z: number; yaw: number; staff: boolean }[];
  /** Where you begin, if it is not at a door. */
  start: Pt | null;
}

export interface HeistDef {
  id: HeistId;
  name: string;
  what: string;
  brief: string;
  accent: string;
  rep: number;
  gain: number;
  gear: number;
  /** Seconds from the alarm to the first police through the front door. */
  police: number;
  /** How many officers come, in all. */
  cops: number;
  pins: number;
  /** Guard health, and how hard they hit. */
  tough: number;
  hits: number;
  drill: number;
  stars: number;
  worth: Partial<Record<LootKind, number>>;
}

export const HEISTS: HeistDef[] = [
  { id: 'jeweller', name: 'Halloran & Vale', what: 'Jewellers', accent: '#8fe3d4', rep: 6, gain: 14, gear: 300, police: 62, cops: 4, tough: 44, hits: 8, pins: 3, drill: 18, stars: 2,
    brief: 'Two guards, one camera, and a back room where they keep what is not in the window. A good first one.',
    worth: { case: 240, cash: 700, gold: 1400, jewels: 2300 } },
  { id: 'bank', name: 'First Averon Bank', what: 'Bank', accent: '#d6b465', rep: 30, gain: 28, gear: 2000, police: 72, cops: 7, tough: 56, hits: 10, pins: 4, drill: 28, stars: 3,
    brief: 'The vault opens onto the middle hall. Three guards, three cameras, and a front door the police know very well.',
    worth: { cash: 2400, gold: 5200, jewels: 6500 } },
  { id: 'museum', name: 'Meridian Museum', what: 'Museum', accent: '#ff9a7a', rep: 60, gain: 45, gear: 5000, police: 82, cops: 10, tough: 68, hits: 12, pins: 5, drill: 34, stars: 4,
    brief: 'The Sunstone, behind lasers, on a plinth that weighs it. Four guards. Nobody has ever got it as far as the door.',
    worth: { case: 2400, art: 7800, jewels: 9000, star: 26000 } },
];
/** Not a job anybody plans: the way out of the cells under police headquarters. */
export const PRISON: HeistDef = {
  id: 'prison', name: 'Police headquarters', what: 'Cells', accent: '#8fb6d9', rep: 0, gain: 0, gear: 0, police: 45, cops: 6, tough: 42, hits: 6, pins: 3, drill: 20, stars: 3,
  brief: 'One cell block, three guards, and a laundry with a door to the street.', worth: { cash: 900 },
};
export const heistDef = (id: HeistId): HeistDef => (id === 'prison' ? PRISON : HEISTS.find((h) => h.id === id)!);

const UNITS: Record<LootKind, number> = { case: 1, cash: 2, gold: 3, art: 3, jewels: 1, star: 2, locker: 2 };
export const LOOT_NAME: Record<LootKind, string> = { case: 'the display case', cash: 'the cash', gold: 'gold bars', art: 'the painting', jewels: 'the jewels', star: 'the Sunstone', locker: 'your things' };

/** Grid square (i across, j back from the street) to metres from the middle of the room. */
const spot = (rows: string[], i: number, j: number): Pt => ({ x: i - rows[0].length / 2 + 0.5, z: j - rows.length / 2 + 0.5 });

/** Join squares with the same letter into as few boxes as possible. */
function boxes(rows: string[], want: (c: string) => boolean): Rect[] {
  const W = rows[0].length, D = rows.length, used = rows.map(() => new Array<boolean>(W).fill(false)), out: Rect[] = [];
  const ok = (i: number, j: number): boolean => i < W && j < D && !used[j][i] && want(rows[j][i]);
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
    if (!ok(i, j)) continue;
    let w = 1, d = 1;
    while (ok(i + w, j)) w++;
    grow: while (true) { for (let q = 0; q < w; q++) if (!ok(i + q, j + d)) break grow; d++; }
    for (let b = 0; b < d; b++) for (let a = 0; a < w; a++) used[j + b][i + a] = true;
    out.push({ x: i - W / 2 + w / 2, z: j - D / 2 + d / 2, w, d });
  }
  return out;
}

const EXTRA: Record<HeistId, { rounds: [number, number][][]; cams: [number, number, number, number][]; lasers: number[]; power: [number, number] | null; notes: [NoteId, number, number, string, string][]; folk: [number, number, number, boolean][] }> = {
  jeweller: {
    rounds: [
      [[3, 3], [18, 3], [18, 6], [3, 6]],
      [[2, 8], [16, 8], [7, 10], [4, 14], [7, 10]],
    ],
    cams: [[17, 8, -1.75, 0.45]],
    lasers: [],
    power: null,
    notes: [
      ['cams', 15, 6, 'Look at the camera', 'One camera, over the counter. It turns away towards the wall for a few seconds each time.'],
      ['guards', 4, 4, 'Watch the guards', 'Two of them. One walks the shop floor. The other goes round behind the counter and into the office.'],
      ['vault', 9, 6, 'Read the maker\'s plate', 'An old Brandt lock. Three pins. You could open that with your eyes shut.'],
    ],
    folk: [[5, 8, 3.14, true], [14, 8, 3.14, true], [6, 3, 0.4, false], [15, 4, 2.6, false]],
  },
  bank: {
    rounds: [
      [[2, 4], [15, 6], [27, 4], [15, 2]],
      [[5, 9], [7, 12], [9, 14], [15, 14], [9, 14], [7, 12]],
      [[27, 9], [22, 12], [23, 17], [18, 16], [16, 12], [18, 16], [23, 17], [22, 12]],
    ],
    cams: [[1, 9, 1.35, 0.4], [12, 11, 0.7, 0.45], [28, 9, -1.35, 0.4]],
    lasers: [],
    power: null,
    notes: [
      ['cams', 6, 6, 'Look at the cameras', 'Three. One at each end of the counter, one in the hall that watches the vault door.'],
      ['guards', 15, 4, 'Watch the guards', 'One on the floor. Two behind the counter, and both of them end up in the hall by the vault.'],
      ['vault', 23, 6, 'Ask about a deposit box', '"It is a Brandt Nine, sir. Four pins. The strongest in the city." Thank you very much.'],
    ],
    folk: [[6, 8, 3.14, true], [10, 8, 3.14, true], [20, 8, 3.14, true], [24, 8, 3.14, true], [7, 5, 0.2, false], [21, 5, -0.2, false], [13, 3, 1.4, false]],
  },
  museum: {
    rounds: [
      [[4, 4], [16, 6], [29, 4], [16, 3]],
      [[5, 9], [2, 12], [5, 16], [9, 12]],
      [[13, 9], [20, 9], [20, 15], [16, 16], [13, 15]],
      [[28, 9], [31, 12], [28, 13], [24, 12]],
    ],
    cams: [[12, 9, 0.75, 0.4], [21, 16, -2.3, 0.4], [10, 9, -0.75, 0.45]],
    lasers: [17, 18.5, 20],
    power: [1, 15],
    notes: [
      ['cams', 16, 6, 'Look at the cameras', 'Three. Two in the middle room, one in the west gallery. None on the side door. Somebody forgot.'],
      ['guards', 28, 11, 'Watch the guards', 'Four. One to a room, and they never leave it.'],
      ['vault', 2, 14, 'Look at the grey box on the wall', 'It says LASERS AND PLINTH in very small letters. If that box is off, nothing knows the stone has gone.'],
    ],
    folk: [[16, 5, 3.14, true], [4, 3, 1.4, false], [24, 4, 0.3, false], [7, 11, 2.8, false], [27, 12, 3, false]],
  },
  prison: {
    rounds: [
      [[3, 9], [25, 9], [25, 12], [3, 12]],
      [[14, 3], [5, 3], [5, 6], [14, 6], [17, 3]],
      [[24, 14], [20, 14], [20, 19], [24, 19], [23, 17]],
    ],
    cams: [[14, 8, 0, 1.25]], // swings right across the block, so there is always a side it is not looking at
    lasers: [], power: null, notes: [], folk: [],
  },
};

function build(id: HeistId): Level {
  const rows = PLANS[id], x = EXTRA[id], def = heistDef(id), loot: LootSpec[] = [];
  const at = ([i, j]: number[]): Pt => spot(rows, i, j);
  const kinds: Record<string, LootKind> = { g: 'case', $: 'cash', o: id === 'museum' ? 'art' : 'gold', j: 'jewels', '*': 'star', l: 'locker' };
  rows.forEach((r, j) => [...r].forEach((c, i) => { const k = kinds[c]; if (k) loot.push({ kind: k, ...spot(rows, i, j), units: UNITS[k], value: def.worth[k] ?? 0 }); }));
  const s0 = rows.findIndex((r) => r.includes('s'));
  const E = boxes(rows, (c) => c === 'E')[0], S = boxes(rows, (c) => c === 'S')[0];
  return {
    id, w: rows[0].length, d: rows.length, loot,
    walls: boxes(rows, (c) => c === '#' || c === 'E' || c === 'S'),
    pillars: boxes(rows, (c) => c === 'p'),
    low: [...boxes(rows, (c) => c === 'c').map((r) => ({ ...r, what: 'counter' as const })), ...boxes(rows, (c) => c === 'x').map((r) => ({ ...r, what: 'desk' as const })), ...boxes(rows, (c) => c === 'B').map((r) => ({ ...r, what: 'bunk' as const }))],
    doors: [...boxes(rows, (c) => c === 'K').map((r) => ({ ...r, kind: 'keypad' as const })), ...boxes(rows, (c) => c === 'V').map((r) => ({ ...r, kind: 'vault' as const })), ...boxes(rows, (c) => c === 'C').map((r) => ({ ...r, kind: 'cell' as const }))],
    exits: { front: { id: 'front', x: E.x, z: E.z + 1.3, nx: 0, nz: 1 }, side: { id: 'side', x: S.x - 1.3, z: S.z, nx: -1, nz: 0 } },
    rounds: x.rounds.map((r) => r.map(at)),
    cams: x.cams.map(([i, j, yaw, sweep]) => ({ ...at([i, j]), yaw, sweep })),
    lasers: x.lasers.map((j, n) => ({ x0: -3, x1: 3, z: j - rows.length / 2 + 0.5, phase: n * 1.05 })),
    power: x.power && at(x.power),
    notes: x.notes.map(([nid, i, j, label, found]) => ({ id: nid, ...at([i, j]), label, found })),
    folk: x.folk.map(([i, j, yaw, staff]) => ({ ...at([i, j]), yaw, staff })),
    start: s0 < 0 ? null : spot(rows, rows[s0].indexOf('s'), s0),
  };
}
export const LEVELS: Record<HeistId, Level> = { jeweller: build('jeweller'), bank: build('bank'), museum: build('museum'), prison: build('prison') };
export const planOf = (id: HeistId): string[] => PLANS[id];

// ---------- Outside ----------
export interface Site { id: HeistId; block: string; front: Pt; side: Pt; car: Pt }
/** The cells come out at the police station, wherever the city put it: filled in by the world. */
const STATION: Site = { id: 'prison', block: 'Police headquarters', front: { x: 35, z: 26 }, side: { x: 35, z: 26 }, car: { x: 44, z: 30 } };
export const SITES: Record<HeistId, Site> = { prison: STATION, ...Object.fromEntries(HEISTS.map((h, i) => {
  const c = HEIST_CELLS[i], z = c.z1 + 1.2;
  return [h.id, { id: h.id, block: c.name, front: { x: c.cx, z }, side: { x: c.cx + 13, z }, car: { x: c.cx + 19, z: c.z1 + 3.9 } }];
})) } as Record<HeistId, Site>;

export const OPENS = 8;
export const SHUTS = 20;
export const isOpen = (hour: number): boolean => hour >= OPENS && hour < SHUTS;
/** Quiet work needs an empty building. */
export const isQuietTime = (hour: number): boolean => hour >= 21 || hour < 5;

// ---------- The crew ----------
export type CrewRole = 'hacker' | 'muscle' | 'driver';
export interface CrewDef { id: string; role: CrewRole; name: string; cut: number; rep: number; good: boolean; blurb: string; does: string }
export const CREW: CrewDef[] = [
  { id: 'pip', role: 'hacker', name: 'Pip Adeyemi', cut: 0.1, rep: 0, good: false, blurb: 'Nineteen. Types with two fingers, very fast.', does: 'Cameras go blind for your first 60 seconds. Opens keypads in 4 seconds.' },
  { id: 'nan', role: 'hacker', name: 'Nan Sorrel', cut: 0.17, rep: 25, good: true, blurb: 'Seventy-one. Wrote half the alarms in this city.', does: 'Cameras stay blind all night. Opens keypads in 2 seconds. Police take 25 seconds longer.' },
  { id: 'bricks', role: 'muscle', name: 'Bricks Malone', cut: 0.1, rep: 0, good: false, blurb: 'Used to do doors. Now he does doors.', does: 'Comes in when it gets loud and fights beside you.' },
  { id: 'grey', role: 'muscle', name: 'Ansel Grey', cut: 0.16, rep: 25, good: true, blurb: 'Will not say where he learned it.', does: 'Comes in when it gets loud. Rarely misses.' },
  { id: 'skid', role: 'driver', name: 'Skid Moreno', cut: 0.08, rep: 0, good: false, blurb: 'Lost his licence twice. Found it once.', does: 'Leaves a fast car by the side door.' },
  { id: 'vance', role: 'driver', name: 'Lady Vance', cut: 0.14, rep: 25, good: true, blurb: 'Rally champion, briefly a duchess.', does: 'A fast car by the side door, and one star fewer when you come out.' },
];
export interface Plan { id: HeistId; approach: Approach; crew: Partial<Record<CrewRole, string>> }
export const newPlan = (id: HeistId): Plan => ({ id, approach: 'loud', crew: {} });
export const member = (p: Plan, r: CrewRole): CrewDef | null => CREW.find((c) => c.id === p.crew[r]) ?? null;
export const crewOf = (p: Plan): CrewDef[] => (['hacker', 'muscle', 'driver'] as const).map((r) => member(p, r)).filter((c): c is CrewDef => !!c);
export const crewCut = (p: Plan): number => crewOf(p).reduce((n, c) => n + c.cut, 0);
/** Two hands, and another pair for everyone you bring. */
export const bagSize = (p: Plan): number => 8 + crewOf(p).length * 3;
/** Out without anybody knowing: nothing is reported, so the goods sell for more. */
export const GHOST_BONUS = 0.15;
export function payout(p: Plan, haul: number, ghost: boolean): { net: number; cut: number; bonus: number } {
  const bonus = ghost ? Math.round(haul * GHOST_BONUS) : 0, cut = Math.round((haul + bonus) * crewCut(p));
  return { net: haul + bonus - cut, cut, bonus };
}

/** The best that fits in the bags. */
export function bestHaul(p: Plan): number {
  const n = bagSize(p), best = new Array<number>(n + 1).fill(0);
  for (const l of LEVELS[p.id].loot) for (let k = n; k >= l.units; k--) best[k] = Math.max(best[k], best[k - l.units] + l.value);
  return best[n];
}

/** Bags in the car, on the way to the lock-up. */
export interface HotGoods { id: HeistId; net: number; cut: number; bonus: number; ghost: boolean; drop: { x: number; z: number; label: string } }
export interface HeistSave { notes: Partial<Record<HeistId, NoteId[]>>; cool: Partial<Record<HeistId, number>>; done: Partial<Record<HeistId, number>>; best: Partial<Record<HeistId, number>>; ghosts: number; told: HeistId[]; hot?: HotGoods }
export const newHeistSave = (): HeistSave => ({ notes: {}, cool: {}, done: {}, best: {}, ghosts: 0, told: [] });
/** Why you cannot start this job right now, or null. */
export function blockedBy(p: Plan, s: HeistSave, now: { rep: number; armed: boolean; stars: number; busy: string | null }): string | null {
  const h = heistDef(p.id);
  if (now.rep < h.rep) return `Nobody will sell you the plans until you have ${h.rep} respect.`;
  if (s.hot) return 'You still have bags to drop off from the last one.';
  if ((s.cool[p.id] ?? 0) > 0) return `Still closed for repairs. Try again in ${Math.ceil(s.cool[p.id]! / 60)} min.`;
  if (now.busy) return now.busy;
  if (now.stars > 0) return 'Lose the police first.';
  if (p.approach === 'loud' && !now.armed && !p.crew.muscle) return 'Loud needs a gun, or somebody on the crew who has one.';
  return null;
}
/** Seconds a place stays shut after you have been. */
export const COOL = 600;

// ---------- Geometry ----------
/** How far along the line from a to b (0 to 1) this box begins, or null if it is not in the way. */
export function entry(ax: number, az: number, bx: number, bz: number, r: Rect, pad = 0): number | null {
  let lo = 0, hi = 1;
  for (const [o, d, c, h] of [[ax, bx - ax, r.x, r.w / 2 + pad], [az, bz - az, r.z, r.d / 2 + pad]]) {
    if (Math.abs(d) < 1e-9) { if (Math.abs(o - c) >= h) return null; continue; }
    const p = (c - h - o) / d, q = (c + h - o) / d;
    lo = Math.max(lo, Math.min(p, q));
    hi = Math.min(hi, Math.max(p, q));
  }
  return lo < hi ? lo : null;
}
/** Does the line from a to b cross this box? */
export const crosses = (ax: number, az: number, bx: number, bz: number, r: Rect, pad = 0): boolean => entry(ax, az, bx, bz, r, pad) !== null;
const inside = (x: number, z: number, r: Rect, pad = 0): boolean => Math.abs(x - r.x) < r.w / 2 + pad && Math.abs(z - r.z) < r.d / 2 + pad;
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** Distance from a point to the edge of a box. */
const gap = (x: number, z: number, r: Rect): number => Math.hypot(Math.max(0, Math.abs(x - r.x) - r.w / 2), Math.max(0, Math.abs(z - r.z) - r.d / 2));

/** Where people can walk, on a half-metre grid. */
class Nav {
  private w: number;
  private h: number;
  private shut: Uint8Array;
  constructor(private lv: Level, solid: Rect[]) {
    this.w = lv.w * 2;
    this.h = lv.d * 2;
    this.shut = new Uint8Array(this.w * this.h);
    for (let k = 0; k < this.shut.length; k++) { const p = this.at(k); if (solid.some((r) => inside(p.x, p.z, r, 0.24))) this.shut[k] = 1; }
  }
  private at(k: number): Pt { return { x: (k % this.w) / 2 - this.lv.w / 2 + 0.25, z: Math.floor(k / this.w) / 2 - this.lv.d / 2 + 0.25 }; }
  private cell(p: Pt): number {
    const ci = Math.floor((p.x + this.lv.w / 2) * 2), cj = Math.floor((p.z + this.lv.d / 2) * 2);
    for (let q = 0; q < 8; q++) {
      let best = -1, bd = 1e9;
      for (let j = -q; j <= q; j++) for (let i = -q; i <= q; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== q || ci + i < 0 || ci + i >= this.w || cj + j < 0 || cj + j >= this.h) continue;
        const k = (cj + j) * this.w + ci + i;
        if (this.shut[k]) continue;
        const a = this.at(k), d = Math.hypot(a.x - p.x, a.z - p.z);
        if (d < bd) { bd = d; best = k; }
      }
      if (best >= 0) return best;
    }
    return -1;
  }
  /** Corners to walk through to get from a to b, or null if there is no way. */
  path(a: Pt, b: Pt): Pt[] | null {
    const s = this.cell(a), e = this.cell(b);
    if (s < 0 || e < 0) return null;
    const from = new Int32Array(this.shut.length).fill(-1), queue = [s];
    from[s] = s;
    for (let n = 0; n < queue.length && from[e] < 0; n++) {
      const k = queue[n], i = k % this.w, j = Math.floor(k / this.w);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const ni = i + di, nj = j + dj, m = nj * this.w + ni;
        if (ni < 0 || ni >= this.w || nj < 0 || nj >= this.h || this.shut[m] || from[m] >= 0) continue;
        if (di && dj && (this.shut[j * this.w + ni] || this.shut[nj * this.w + i])) continue;
        from[m] = k;
        queue.push(m);
      }
    }
    if (from[e] < 0) return null;
    const cells = [e];
    while (cells[cells.length - 1] !== s) cells.push(from[cells[cells.length - 1]]);
    cells.reverse();
    const pts = cells.map((k) => this.at(k)), out: Pt[] = [];
    for (let i = 0; i < pts.length - 1;) { // pull the string tight
      let n = pts.length - 1;
      while (n > i + 1 && !this.open(pts[i], pts[n])) n--;
      out.push(pts[n]);
      i = n;
    }
    return out.length ? out : [pts[0]];
  }
  private open(a: Pt, b: Pt): boolean {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.2);
    for (let t = 1; t < n; t++) {
      const x = a.x + ((b.x - a.x) * t) / n, z = a.z + ((b.z - a.z) * t) / n;
      if (this.shut[Math.floor((z + this.lv.d / 2) * 2) * this.w + Math.floor((x + this.lv.w / 2) * 2)]) return false;
    }
    return true;
  }
}

// ---------- The job itself ----------
export type AgentRole = 'guard' | 'cop' | 'ally';
export type AgentState = 'patrol' | 'look' | 'check' | 'call' | 'fight' | 'down';
export interface Agent {
  id: number; role: AgentRole; state: AgentState;
  x: number; z: number; yaw: number; hp: number;
  /** 0 to 1: how sure they are that somebody is there. */
  sus: number;
  speed: number; t: number; call: number; atk: number; stagger: number; swing: number; grab: number;
  round: Pt[]; wp: number; wait: number; path: Pt[]; goal: Pt | null; rethink: number;
}
export interface Door extends DoorSpec { id: number; open: boolean; /** Held open by a guard walking through. */ ajar: boolean; drill: 'none' | 'on' | 'jammed'; done: number; jams: number[]; pinsDone: number }
export interface Loot extends LootSpec { id: number; taken: boolean }
export interface Cam extends CamSpec { id: number; now: number; sus: number; blind: boolean }
/** What the player is doing this frame. Positions are metres from the middle of the room. */
export interface Me { x: number; z: number; yaw: number; moving: boolean; sprint: boolean; sneak: boolean }
export type HeistEvent =
  | { type: 'alarm'; why: string } | { type: 'police' } | { type: 'breach' } | { type: 'bust' }
  | { type: 'shot'; from: Agent; tx: number; tz: number; hit: boolean } | { type: 'hurt'; dmg: number; by: string }
  | { type: 'say'; who: string; text: string } | { type: 'loot'; loot: Loot } | { type: 'full' } | { type: 'door'; door: Door }
  | { type: 'pin'; ok: boolean } | { type: 'jam' } | { type: 'drill' } | { type: 'power' } | { type: 'card' } | { type: 'glass' } | { type: 'beep' } | { type: 'down'; agent: Agent };
export type Target = { kind: 'door'; door: Door } | { kind: 'loot'; loot: Loot } | { kind: 'power' };

/** How long an officer needs to get the cuffs on. */
export const HOLD_SEC = 2.2;
export const GUARD_SEES = 10;
export const GUARD_CONE = 0.62;
export const CAM_SEES = 8.5;
export const CAM_CONE = 0.42;
const CALL_SEC = 2.8;
const REACH = 1.75;

export class HeistSim {
  readonly level: Level;
  readonly def: HeistDef;
  readonly agents: Agent[] = [];
  readonly doors: Door[];
  readonly loot: Loot[];
  readonly cams: Cam[];
  readonly bag: number;
  events: HeistEvent[] = [];
  time = 0;
  alarm = false;
  /** Seconds until the police come through the door. Only counts once the alarm is up. */
  police: number;
  breached = false;
  card = false;
  power: boolean;
  taken = 0;
  haul = 0;
  /** Progress on whatever F is being held for. */
  hold = 0;
  private holdKey = '';
  /** The lock you are working on: where the needle is, and where it has to be. */
  pick: { door: Door; pos: number; dir: number; at: number; width: number } | null = null;
  private copsLeft: number;
  private copT = 0;
  private trap = 0;
  private blindFor: number;
  private nav: Nav;
  private ids = 0;
  private beepT = 0;
  shotCop = false;
  /** Whoever is backing you up, once it gets loud. */
  private allyIn = -1;

  constructor(readonly plan: Plan, private rnd: () => number = Math.random, readonly notes: NoteId[] = ['cams', 'guards', 'vault']) {
    this.level = LEVELS[plan.id];
    this.def = heistDef(plan.id);
    this.bag = bagSize(plan);
    const hacker = member(plan, 'hacker');
    this.police = this.def.police + (hacker?.good ? 25 : 0);
    this.blindFor = hacker ? (hacker.good ? Infinity : 60) : 0;
    this.copsLeft = this.def.cops;
    this.power = this.level.lasers.length > 0;
    this.doors = this.level.doors.map((d, id) => ({ ...d, id, open: false, ajar: false, drill: 'none', done: 0, jams: d.kind === 'vault' ? [0.3 + rnd() * 0.15, ...(plan.id === 'jeweller' ? [] : [0.65 + rnd() * 0.2])] : [], pinsDone: 0 }));
    this.loot = this.level.loot.map((l, id) => ({ ...l, id, taken: false, value: Math.round((l.value * (0.88 + rnd() * 0.24)) / 10) * 10 }));
    this.cams = this.level.cams.map((c, id) => ({ ...c, id, now: c.yaw, sus: 0, blind: false }));
    this.nav = this.map();
    for (const r of this.level.rounds) this.add('guard', r[0].x, r[0].z, r);
    if (plan.id === 'prison' && plan.approach === 'loud') this.doors.filter((d) => d.kind === 'cell').forEach((d) => { d.open = true; });
    if (plan.approach === 'loud') this.raise(plan.id === 'prison' ? 'Somebody has driven a van through the front door.' : 'You came in the front with a gun.');
  }

  private add(role: AgentRole, x: number, z: number, round: Pt[] = []): Agent {
    const a: Agent = { id: this.ids++, role, state: role === 'guard' ? 'patrol' : 'fight', x, z, yaw: 0, hp: role === 'cop' ? 56 : this.def.tough, sus: 0, speed: 0, t: 0, call: 0, atk: 1.2 + this.rnd(), stagger: 0, swing: 0, grab: 0, round, wp: 1, wait: 0, path: [], goal: null, rethink: 0 };
    this.agents.push(a);
    return a;
  }

  /** Guards have cards, so keypad doors never stop them. A shut vault stops everybody. */
  private map(): Nav {
    const lv = this.level;
    return new Nav(lv, [...lv.walls, ...lv.pillars, ...lv.low, ...lv.loot.map((l) => ({ x: l.x, z: l.z, w: 1, d: 1 })), ...this.doors.filter((d) => d.kind === 'vault' && !d.open)]);
  }

  /** The way from one place to another, walking round things. Null if a wall or a shut vault is in the way. */
  route(a: Pt, b: Pt): Pt[] | null { return this.nav.path(a, b); }

  // ---------- Seeing and hearing ----------
  shut(d: Door): boolean { return !d.open && !d.ajar; }
  /** Nothing solid between two points. Low things only hide somebody who is crouching. */
  clear(ax: number, az: number, bx: number, bz: number, crouch = false): boolean {
    const hit = (r: Rect): boolean => crosses(ax, az, bx, bz, r);
    if (this.level.walls.some(hit) || this.level.pillars.some(hit) || this.doors.some((d) => this.shut(d) && hit(d))) return false;
    return !crouch || !(this.level.low.some(hit) || this.level.loot.some((l) => crosses(ax, az, bx, bz, { x: l.x, z: l.z, w: 0.9, d: 0.9 })));
  }
  /** How far you can see from here in one direction before a wall, for drawing what guards and cameras can see. */
  sight(x: number, z: number, yaw: number, range: number): number {
    const bx = x + Math.sin(yaw) * range, bz = z + Math.cos(yaw) * range;
    let t = 1;
    for (const l of [this.level.walls, this.level.pillars, this.doors.filter((d) => this.shut(d))]) for (const r of l) t = Math.min(t, entry(x, z, bx, bz, r) ?? 1);
    return t * range;
  }
  private inView(x: number, z: number, yaw: number, range: number, cone: number, px: number, pz: number, crouch: boolean): number {
    const dx = px - x, dz = pz - z, d = Math.hypot(dx, dz);
    if (d > range || (d > 0.5 && Math.abs(wrap(Math.atan2(dx, dz) - yaw)) > cone) || !this.clear(x, z, px, pz, crouch)) return Infinity;
    return d;
  }

  /** A sound: anyone who hears it goes to look. */
  noise(x: number, z: number, r: number): void {
    if (this.alarm) return;
    for (const a of this.agents) {
      if (a.role !== 'guard' || a.state === 'down' || a.state === 'call') continue;
      const d = Math.hypot(a.x - x, a.z - z);
      if (d > r || (d > r * 0.6 && !this.clear(a.x, a.z, x, z))) continue; // walls muffle
      if (a.state !== 'check') this.events.push({ type: 'say', who: 'Guard', text: ['Hello?', 'What was that?', 'Is somebody there?'][a.id % 3] });
      this.send(a, { x, z });
    }
  }
  private send(a: Agent, p: Pt): void { a.state = 'check'; a.t = 0; a.goal = p; a.path = this.nav.path(a, p) ?? []; }

  raise(why: string): void {
    if (this.alarm) return;
    this.alarm = true;
    this.pick = null;
    this.allyIn = member(this.plan, 'muscle') ? (this.plan.approach === 'loud' ? 0 : 5) : -1;
    for (const a of this.agents) if (a.role === 'guard' && a.state !== 'down') { a.state = 'fight'; a.sus = 1; a.atk = 1.3 + this.rnd() * 1.4; a.path = []; a.rethink = 0; }
    this.events.push({ type: 'alarm', why });
  }

  /** Stars you walk out with. */
  stars(by: 'front' | 'side'): number {
    if (!this.alarm) return 0;
    const n = this.def.stars + (this.breached && by === 'front' ? 1 : 0) + (this.shotCop ? 1 : 0) - (member(this.plan, 'driver')?.good ? 1 : 0);
    return Math.max(1, Math.min(5, n));
  }

  // ---------- Hands ----------
  get room(): number { return this.bag - this.taken; }

  target(me: Me): Target | null {
    let best: Target | null = null, bd = REACH;
    const see = (d: number, t: Target): void => { if (d < bd) { bd = d; best = t; } };
    for (const l of this.loot) if (!l.taken && !this.wallBetween(me, l)) see(Math.max(0, gap(me.x, me.z, { x: l.x, z: l.z, w: 0.9, d: 0.9 })), { kind: 'loot', loot: l });
    for (const d of this.doors) if (this.shut(d)) see(gap(me.x, me.z, d), { kind: 'door', door: d });
    const p = this.level.power;
    if (p && this.power) see(Math.hypot(p.x - me.x, p.z - me.z) - 0.4, { kind: 'power' });
    return best;
  }
  /** The way out you are standing at. Separate from what F does, so nothing next to the door can hide it. */
  exitAt(me: Me): Exit | null {
    return [this.level.exits.front, this.level.exits.side].find((e) => Math.hypot(e.x - me.x, e.z - me.z) < 1.9) ?? null;
  }
  private wallBetween(me: Me, l: Loot): boolean {
    return this.level.walls.some((r) => crosses(me.x, me.z, l.x, l.z, r)) || this.doors.some((d) => this.shut(d) && crosses(me.x, me.z, l.x, l.z, d));
  }

  /** Seconds F has to be held, and what it is called. Zero seconds means a single press. */
  work(t: Target): { sec: number; label: string } {
    if (t.kind === 'power') return { sec: 3, label: 'Switch off lasers and plinth' };
    if (t.kind === 'loot') {
      if (t.loot.kind === 'locker') return { sec: 1.6, label: 'Take back your things' };
      const l = t.loot, n = `${LOOT_NAME[l.kind]}, $${l.value.toLocaleString()} (${l.units} ${l.units > 1 ? 'spaces' : 'space'})`;
      if (l.units > this.room) return { sec: 0, label: `No room for ${n}` };
      return { sec: l.kind === 'case' ? (this.alarm ? 0.6 : 2.2) : l.kind === 'star' ? 2 : 1.1, label: `${l.kind === 'case' ? (this.alarm ? 'Smash' : 'Cut open') : 'Take'} ${n}` };
    }
    const d = t.door;
    if (d.kind === 'cell') return { sec: 1.4, label: 'Open the cell door' };
    if (d.kind === 'keypad') {
      const h = member(this.plan, 'hacker');
      if (this.card) return { sec: 0.3, label: 'Swipe the keycard' };
      if (h) return { sec: h.good ? 2 : 4, label: `${h.name.split(' ')[0]} is opening it` };
      return { sec: this.alarm ? 3 : 6, label: this.alarm ? 'Force the door' : 'Force the door (noisy). A guard has a card' };
    }
    if (d.drill === 'on') return { sec: 0, label: `Drilling, ${Math.round(d.done * 100)}%` };
    if (d.drill === 'jammed') return { sec: 1.6, label: 'Free the drill' };
    if (this.alarm) return { sec: 1.6, label: 'Set up the drill' };
    return { sec: 0, label: 'Pick the lock' };
  }

  /** F, every frame. `pressed` is true only on the frame it goes down. */
  use(dt: number, me: Me, down: boolean, pressed: boolean): void {
    const t = this.target(me);
    if (this.pick && (t?.kind !== 'door' || t.door !== this.pick.door || this.alarm)) this.pick = null;
    if (!t) { this.hold = 0; this.holdKey = ''; return; }
    const key = t.kind === 'power' ? 'p' : t.kind === 'loot' ? `l${t.loot.id}` : `d${t.door.id}${t.door.drill}`;
    if (key !== this.holdKey) { this.holdKey = key; this.hold = 0; }
    if (t.kind === 'door' && t.door.kind === 'vault' && !this.alarm) { if (pressed) this.tryPin(t.door); return; }
    if (t.kind === 'door' && t.door.drill === 'on') return;
    if (t.kind === 'loot' && t.loot.units > this.room) { if (pressed) this.events.push({ type: 'full' }); return; }
    if (!down) { this.hold = Math.max(0, this.hold - dt * 2); return; }
    const was = this.hold;
    this.hold += dt / Math.max(0.05, this.work(t).sec);
    if (t.kind === 'door' && t.door.kind === 'keypad' && !this.card && !member(this.plan, 'hacker') && Math.floor(was * 3) !== Math.floor(this.hold * 3)) this.noise(me.x, me.z, 7);
    if (this.hold < 1) return;
    this.hold = 0;
    this.holdKey = '';
    if (t.kind === 'power') { this.power = false; this.events.push({ type: 'power' }); return; }
    if (t.kind === 'loot') return this.grab(t.loot);
    if (t.door.kind !== 'vault') return this.openDoor(t.door);
    t.door.drill = 'on';
    this.events.push({ type: 'drill' });
  }

  private grab(l: Loot): void {
    l.taken = true;
    this.taken += l.units;
    this.haul += l.value;
    if (l.kind === 'case' && this.alarm) this.events.push({ type: 'glass' });
    if (l.kind === 'star' && this.power && !this.alarm) {
      this.trap = 20;
      this.events.push({ type: 'say', who: 'The plinth', text: 'Click. Something under the floor noticed. You have about twenty seconds.' });
    }
    this.events.push({ type: 'loot', loot: l });
  }

  private openDoor(d: Door): void {
    d.open = true;
    if (d.kind === 'vault') this.nav = this.map();
    this.events.push({ type: 'door', door: d });
  }

  private newPin(d: Door): void {
    const width = Math.max(0.11, (this.notes.includes('vault') ? 0.24 : 0.18) - d.pinsDone * 0.022);
    this.pick = { door: d, pos: 0, dir: 1, at: width / 2 + 0.08 + this.rnd() * (0.84 - width), width };
  }
  private tryPin(d: Door): void {
    if (!this.pick) return this.newPin(d);
    const p = this.pick, ok = Math.abs(p.pos - p.at) <= p.width / 2;
    this.events.push({ type: 'pin', ok });
    if (!ok) { d.pinsDone = Math.max(0, d.pinsDone - 1); this.noise(d.x, d.z - 1, 6); return this.newPin(d); }
    d.pinsDone++;
    if (d.pinsDone < this.def.pins) return this.newPin(d);
    this.pick = null;
    this.openDoor(d);
  }

  // ---------- Fighting ----------
  /** Behind them, close, and they have not noticed. */
  canTakeDown(me: Me): Agent | null {
    let best: Agent | null = null, bd = 1.9;
    for (const a of this.agents) {
      if (a.role !== 'guard' || a.state === 'down' || a.state === 'fight') continue;
      const dx = me.x - a.x, dz = me.z - a.z, d = Math.hypot(dx, dz);
      if (d < bd && Math.abs(wrap(Math.atan2(dx, dz) - a.yaw)) > 1.7 && this.clear(me.x, me.z, a.x, a.z)) { bd = d; best = a; }
    }
    return best;
  }

  /** Q or a click with empty hands. Returns who was hit. */
  punch(me: Me, heavy: boolean): Agent | null {
    const quiet = this.canTakeDown(me);
    if (quiet) { this.drop(quiet); return quiet; }
    let best: Agent | null = null, bd = 1.9;
    for (const a of this.agents) if (a.role !== 'ally' && a.state !== 'down') {
      const d = Math.hypot(a.x - me.x, a.z - me.z);
      if (d < bd && this.clear(me.x, me.z, a.x, a.z)) { bd = d; best = a; }
    }
    if (best) this.hurt(best, heavy ? 22 : 13);
    return best;
  }

  /** An officer has hold of you: 0 to 1, and 1 is arrested. Hurting them makes them let go. */
  get held(): number { return Math.max(0, ...this.agents.map((a) => (a.role === 'cop' && a.state !== 'down' ? a.grab / HOLD_SEC : 0))); }

  /** Damage to somebody. Guards who are hit know exactly where you are. */
  hurt(a: Agent, dmg: number): void {
    if (a.state === 'down' || a.role === 'ally') return;
    a.hp -= dmg;
    a.stagger = 0.5;
    a.grab = 0;
    a.atk = Math.max(a.atk, 0.7);
    if (a.role === 'cop') this.shotCop = true;
    if (a.hp <= 0) return this.drop(a);
    if (a.state !== 'fight' && a.state !== 'call') { a.state = 'call'; a.call = CALL_SEC; a.sus = 1; }
  }
  private drop(a: Agent): void {
    a.state = 'down';
    a.t = 0;
    a.speed = 0;
    this.events.push({ type: 'down', agent: a });
    if (a.role === 'guard' && !this.card) { this.card = true; this.events.push({ type: 'card' }); }
  }

  /** A shot was fired by the player. */
  gunshot(me: Me, quiet: boolean): void {
    if (this.alarm) return;
    if (!quiet) return this.raise('Somebody heard the shot.');
    this.noise(me.x, me.z, 9);
  }

  // ---------- Every frame ----------
  laserOn(i: number): boolean { return this.power && !this.alarm && (this.time + this.level.lasers[i].phase) % 3.4 < 2; }

  tick(dt: number, me: Me): void {
    this.time += dt;
    for (const d of this.doors) d.ajar = !d.open && d.kind === 'keypad' && this.agents.some((a) => a.state !== 'down' && gap(a.x, a.z, d) < 1.1);
    if (this.pick) { const p = this.pick; p.pos += p.dir * dt * (0.75 + p.door.pinsDone * 0.12); if (p.pos > 1) { p.pos = 1; p.dir = -1; } else if (p.pos < 0) { p.pos = 0; p.dir = 1; } }
    if (!this.alarm) this.watch(dt, me);
    if (this.trap > 0 && !this.alarm) { this.trap -= dt; if (this.trap <= 0) this.raise('The plinth knows the stone is gone.'); }
    this.stepDrill(dt);
    if (this.alarm) this.stepPolice(dt);
    if (this.allyIn >= 0 && this.alarm) {
      this.allyIn -= dt;
      if (this.allyIn < 0) {
        const m = member(this.plan, 'muscle')!, e = this.level.exits[this.plan.approach === 'loud' ? 'front' : 'side'];
        this.add('ally', e.x + (e.nz ? 1.2 : 0), e.z + (e.nx ? 1.2 : 0));
        this.events.push({ type: 'say', who: m.name, text: this.plan.approach === 'loud' ? 'Everybody down! This will be quick.' : 'So much for quiet. Coming in.' });
      }
    }
    for (const a of this.agents) this.step(a, dt, me);
  }

  /** Cameras, lasers and footsteps. */
  private watch(dt: number, me: Me): void {
    const t = this.time;
    for (const c of this.cams) {
      c.blind = t < this.blindFor;
      c.now = c.yaw + Math.sin(t * 0.55 + c.id * 2) * c.sweep;
      const seen = !c.blind && this.inView(c.x, c.z, c.now, CAM_SEES, CAM_CONE, me.x, me.z, me.sneak) < Infinity;
      c.sus = Math.max(0, Math.min(1, c.sus + (seen ? dt / 1.5 : -dt * 0.5)));
      if (seen && (this.beepT -= dt) <= 0) { this.beepT = 0.4; this.events.push({ type: 'beep' }); }
      if (c.sus >= 1) return this.raise('A camera got a good look at you.');
    }
    this.level.lasers.forEach((l, i) => { if (this.laserOn(i) && Math.abs(me.z - l.z) < 0.3 && me.x > l.x0 && me.x < l.x1) this.raise('You walked through a laser.'); });
    if (me.moving && !me.sneak) this.noise(me.x, me.z, me.sprint ? 8 : 2.6);
  }

  private stepDrill(dt: number): void {
    for (const d of this.doors) {
      if (d.drill !== 'on') continue;
      d.done += dt / (this.def.drill * (this.notes.includes('vault') ? 0.75 : 1));
      if (d.jams.length && d.done >= d.jams[0]) { d.jams.shift(); d.drill = 'jammed'; this.events.push({ type: 'jam' }); }
      else if (d.done >= 1) { d.drill = 'none'; this.openDoor(d); }
    }
  }

  private stepPolice(dt: number): void {
    const was = this.police;
    this.police = Math.max(0, this.police - dt);
    if (was > 20 && this.police <= 20) this.events.push({ type: 'police' });
    if (this.police > 0) return;
    if (!this.breached) { this.breached = true; this.events.push({ type: 'breach' }); }
    this.copT -= dt;
    if (this.copT > 0 || this.copsLeft <= 0 || this.agents.filter((a) => a.role === 'cop' && a.state !== 'down').length >= 3) return;
    this.copT = 5;
    this.copsLeft--;
    const e = this.level.exits.front;
    this.add('cop', e.x + (this.rnd() - 0.5) * 1.2, e.z);
  }

  private step(a: Agent, dt: number, me: Me): void {
    a.t += dt;
    a.stagger = Math.max(0, a.stagger - dt);
    a.swing = Math.max(0, a.swing - dt);
    a.speed = 0;
    if (a.state === 'down') return;
    if (a.role === 'ally') return this.stepAlly(a, dt, me);
    if (a.state === 'fight') return this.stepFight(a, dt, me);

    // ---- Has not raised the alarm yet ----
    const d = this.inView(a.x, a.z, a.yaw, GUARD_SEES, GUARD_CONE, me.x, me.z, me.sneak);
    if (a.state !== 'call') {
      for (const b of this.agents) if (b.state === 'down' && b.role === 'guard' && this.inView(a.x, a.z, a.yaw, 8, GUARD_CONE, b.x, b.z, false) < Infinity) {
        this.shout(a, 'Man down! Get me the police!');
        return;
      }
      if (d < Infinity) {
        a.sus = Math.min(1, a.sus + (dt / (0.45 + (d / GUARD_SEES) * 1.5)) * (me.sneak ? 0.7 : me.sprint ? 1.4 : 1));
        if (a.sus >= 1) return this.shout(a, ['Hey! Stay where you are!', 'You! Do not move!', 'Control, I have somebody!'][a.id % 3]);
        if (a.sus > 0.3 && a.state !== 'look') { a.state = 'look'; a.goal = { x: me.x, z: me.z }; a.t = 0; }
      } else a.sus = Math.max(0, a.sus - dt * 0.3);
    }
    if (a.state === 'call') {
      this.turn(a, Math.atan2(me.x - a.x, me.z - a.z), dt);
      if (a.stagger > 0) return;
      a.call -= dt;
      if (a.call <= 0) this.raise('A guard called it in.');
      return;
    }
    if (a.state === 'look') { // stops and stares at where they think they saw something
      if (d < Infinity) { a.goal = { x: me.x, z: me.z }; a.t = 0; }
      this.turn(a, Math.atan2(a.goal!.x - a.x, a.goal!.z - a.z), dt);
      if (a.t > 0.9) this.send(a, a.goal!);
      return;
    }
    if (a.state === 'check') {
      if (a.path.length) { a.t = 0; return this.walk(a, 2.6, dt); }
      a.yaw += Math.sin(a.t * 1.7) * dt * 1.6;
      if (a.t > 3.6) { a.state = 'patrol'; a.path = []; a.wait = 0; }
      return;
    }
    if (a.wait > 0) { a.wait -= dt; return; }
    if (a.path.length) { this.walk(a, 1.55, dt); if (!a.path.length) { a.wait = 0.7 + this.rnd() * 1.2; a.wp = (a.wp + 1) % a.round.length; } return; }
    a.path = this.nav.path(a, a.round[a.wp]) ?? [];
    if (!a.path.length) a.wp = (a.wp + 1) % a.round.length;
  }

  private shout(a: Agent, text: string): void {
    a.state = 'call';
    a.call = CALL_SEC;
    a.sus = 1;
    this.events.push({ type: 'say', who: 'Guard', text });
  }

  private turn(a: Agent, want: number, dt: number): void { a.yaw = wrap(a.yaw + wrap(want - a.yaw) * Math.min(1, dt * 7)); }

  private walk(a: Agent, v: number, dt: number): void {
    const p = a.path[0], dx = p.x - a.x, dz = p.z - a.z, d = Math.hypot(dx, dz), s = v * dt;
    if (d <= s + 0.04) { a.x = p.x; a.z = p.z; a.path.shift(); a.speed = v; return; }
    this.turn(a, Math.atan2(dx, dz), dt);
    a.x += (dx / d) * s;
    a.z += (dz / d) * s;
    a.speed = v;
  }

  private go(a: Agent, to: Pt, v: number, dt: number): void {
    a.rethink -= dt;
    if (a.rethink <= 0 || !a.path.length) { a.rethink = 0.5; a.path = this.nav.path(a, to) ?? []; }
    if (a.path.length) this.walk(a, v, dt);
  }

  private stepFight(a: Agent, dt: number, me: Me): void {
    if (a.stagger > 0) return;
    const dx = me.x - a.x, dz = me.z - a.z, d = Math.hypot(dx, dz), see = this.clear(a.x, a.z, me.x, me.z), cop = a.role === 'cop';
    if (cop) { // officers want to take you alive
      a.grab = d < 1.6 && see ? a.grab + dt : Math.max(0, a.grab - dt * 1.5);
      if (a.grab > HOLD_SEC) { this.events.push({ type: 'bust' }); a.grab = -5; return; }
    }
    if (!see || d > (cop ? 5 : 11)) this.go(a, me, cop ? 4.4 : 3.6, dt);
    else { a.path = []; a.rethink = 0; if (cop && d > 1.2) this.go(a, me, 2.4, dt); }
    if (!see) return;
    this.turn(a, Math.atan2(dx, dz), dt * 1.4);
    if (d < 1.6 && cop) return;
    a.atk -= dt;
    if (a.atk > 0) return;
    a.atk = 1.1 + this.rnd() * 1.1;
    a.swing = 0.25;
    const pal = this.agents.find((q) => q.role === 'ally');
    if (pal && this.rnd() < 0.4) { this.events.push({ type: 'shot', from: a, tx: pal.x + this.rnd() - 0.5, tz: pal.z + this.rnd() - 0.5, hit: false }); return; }
    const covered = me.sneak && !this.clear(a.x, a.z, me.x, me.z, true);
    const hit = !covered && this.rnd() < Math.max(0.12, 0.58 - d * 0.02 - (me.moving ? 0.14 : 0));
    this.events.push({ type: 'shot', from: a, tx: me.x + (hit ? 0 : this.rnd() * 2 - 1), tz: me.z + (hit ? 0 : this.rnd() * 2 - 1), hit });
    if (hit) this.events.push({ type: 'hurt', dmg: cop ? 8 : this.def.hits, by: cop ? 'a rubber round' : 'a guard' });
  }

  private stepAlly(a: Agent, dt: number, me: Me): void {
    const good = member(this.plan, 'muscle')?.good;
    let foe: Agent | null = null, bd = 15;
    for (const q of this.agents) if (q.role !== 'ally' && q.state !== 'down') { const d = Math.hypot(q.x - a.x, q.z - a.z); if (d < bd && this.clear(a.x, a.z, q.x, q.z)) { bd = d; foe = q; } }
    a.atk -= dt;
    if (foe) {
      this.turn(a, Math.atan2(foe.x - a.x, foe.z - a.z), dt);
      if (a.atk <= 0) {
        a.atk = 1 + this.rnd() * 0.6;
        a.swing = 0.25;
        const hit = this.rnd() < (good ? 0.72 : 0.5);
        this.events.push({ type: 'shot', from: a, tx: foe.x, tz: foe.z, hit });
        if (hit) { const cops = this.shotCop; this.hurt(foe, good ? 18 : 14); this.shotCop = cops; }
      }
    }
    const d = Math.hypot(me.x - a.x, me.z - a.z);
    if (d > (foe ? 7 : 2.6)) this.go(a, me, Math.min(7, 2.5 + d * 0.8), dt);
    else a.path = [];
  }
}
