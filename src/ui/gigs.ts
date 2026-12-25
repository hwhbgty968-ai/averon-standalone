import type { ArchId, Cell } from '../systems/cityPlan';
import { kerb, pickCell, type Pt } from '../systems/crime';
import type { JobKind } from '../systems/deep';
import type { GameStore } from '../systems/gameStore';
import type { CityWorld } from '../world/cityWorld';
import type { Fighter, Step } from '../world/crimeWorld';
import type { Uniform } from '../world/humans';

export interface Gig { id: string; title: string; kind: JobKind; from?: string; to?: string; /** What there is to pick up. */ thing?: 'case' | 'crate' | 'soil'; who?: string; win: () => void; lose?: (why: string) => void }
const YARDS: ArchId[] = ['warehouses', 'containers', 'factory', 'power'], DOORS: ArchId[] = ['houses', 'apartments', 'hotel', 'church'], BUSY: ArchId[] = ['market', 'station', 'mall', 'library', 'museum'];
const between = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Work that somebody asks you for in person: what has to happen where, and who hears about it afterwards. */
export class Gigs {
  private ends = new Map<string, { win: () => void; lose?: (why: string) => void }>();
  private later: { t: number; f: () => void }[] = [];

  constructor(private st: GameStore, private world: CityWorld) {}

  get cr(): CityWorld['crime'] { return this.world.crime; }
  /** Why not now. */
  cannot(): string {
    const w = this.world, m = w.getMinimapState();
    return w.isJailed() ? 'Not from in here.' : this.st.job ? 'Finish your shift first.' : this.st.heistOn ? 'You have a heist on. One thing at a time.' : this.cr.mission ? 'Finish the job you are on first.' : this.cr.wanted.stars > 0 || w.hunters.on ? 'Not with people looking for you.' : m.afloat || m.flying ? 'Come back to dry land first.' : '';
  }
  run(id: string, title: string, steps: Step[], o: { time?: number; clean?: string; late?: string }, win: () => void, lose?: (why: string) => void): boolean {
    if (!this.cr.run(id, title, steps, o)) return false;
    this.ends.set(id, { win, lose });
    return true;
  }
  /** True if the job was one of ours. */
  over(id: string, ok: boolean, why: string): boolean {
    const e = this.ends.get(id);
    if (!e) return false;
    this.ends.delete(id);
    this.later = [];
    this.world.folk.drop('job');
    if (ok) e.win(); else { this.st.toast('It went wrong', why, 'error'); e.lose?.(why); }
    return true;
  }
  after(t: number, f: () => void): void { this.later.push({ t, f }); }
  /** Agreed indoors, done outdoors. */
  waiting: Gig | null = null;
  queue(g: Gig): void { this.waiting = g; }
  tick(dt: number): void {
    if (this.waiting && !this.world.getInteriorInfo() && !this.world.isBusy() && !this.st.heistOn && !this.cannot()) { const g = this.waiting; this.waiting = null; if (!this.build(g)) this.waiting = g; }
    for (const q of [...this.later]) if ((q.t -= dt) <= 0) { this.later.splice(this.later.indexOf(q), 1); q.f(); }
  }

  /** The other person stands about where a person like that would stand. */
  person(at: Pt, idx: number, mood: 'walk' | 'held', wear?: Uniform): Fighter { const f = this.cr.spawn('civ', at.x, at.z, mood, 90, idx, wear); f.goal = { path: [], done: () => {}, there: true, nag: 9 }; return f; }
  /** A walk of about a minute along the pavements, round the corner and on to the next block. Nobody cuts through a building. */
  stroll(a: Cell): Pt[] {
    const all = [...DOORS, ...BUSY, 'tower', 'twin', 'lake', 'clock', 'opera', 'school', 'campus'] as ArchId[], z = a.z1 + 1.9;
    const b = pickCell(all, { x: a.cx, z: a.cz }, 85, 125), to = { x: b.cx + (b.cx < a.cx ? 6 : -6), z: b.z1 + 1.9 };
    if (b === a) return [{ x: a.cx + 40, z }];
    const side = b.cx > a.cx + 5 || (Math.abs(b.cx - a.cx) <= 5 && a.cx < 0) ? a.x1 + 1.9 : a.x0 - 1.9;
    return Math.abs(to.z - z) < 4 ? [to] : [{ x: side, z }, { x: side, z: to.z }, to];
  }

  /** Six shapes of work, used by the houses below and by the office upstairs. */
  build(g: Gig): boolean {
    const cr = this.cr, w = this.world, p = w.playerAt(), steps: Step[] = [], o: { time?: number; clean?: string; late?: string } = {};
    if (g.kind === 'fetch') {
      const a = pickCell(['warehouses', 'containers', 'golf', 'factory', 'station', 'greenhouse'], p, 160, 620), b = pickCell([...BUSY, 'harbor', 'church'], { x: a.cx, z: a.cz }, 260, 760), ka = kerb(a), kb = kerb(b);
      steps.push({ kind: 'goto', ...ka, label: `${g.from ?? 'Collect it'}, ${a.name}`, onStart: () => w.folk.leave('job', g.thing ?? 'crate', ka.x, ka.z - 3.5, 'Pick it up'), onDone: () => {
        w.folk.drop('job'); cr.allow(110 + between(ka, kb) / 4.5);
        if (Math.random() < 0.55) { this.st.toast('Company', 'Somebody else had their eye on it.', 'warning'); for (let i = 0; i < 2; i++) cr.spawn('thug', ka.x + (i ? 7 : -7), ka.z - 3, 'fight', 40); }
      } }, { kind: 'goto', ...kb, label: `${g.to ?? 'Take it to them'}, ${b.name}` });
      o.late = 'Too slow. They stopped waiting.';
    } else if (g.kind === 'watch') {
      const a = pickCell(DOORS, p, 140, 560), door = { x: a.cx, z: a.z1 + 1.6 }, k = kerb(a);
      steps.push({ kind: 'goto', x: k.x + 26, z: k.z, label: `Find somewhere to stand, ${a.name}` }, { kind: 'watch', ...door, near: 8, far: 30, sec: 38, label: 'Watch the door', hint: 'Stand still, and keep looking', onStart: () => this.after(24, () => { const f = this.person({ x: door.x, z: door.z + 0.6 }, 22, 'walk', { jacket: '#3a4a5a', pants: '#24282e' }); cr.walk(f, this.stroll(a), () => { f.mood = 'stroll'; f.t = 0; }, 1.7); w.say('The door', 'It opens, about a hand\'s width, and then the rest of the way.'); }) });
    } else if (g.kind === 'tail') {
      const a = pickCell(BUSY, p, 120, 480), k = { x: a.cx + 7, z: kerb(a).z - 3.5 }; let f: Fighter | null = null;
      const t: Step = { kind: 'tail', ...k, near: 7, far: 55, label: `Follow ${g.who ?? 'them'}`, who: null };
      steps.push({ kind: 'goto', x: k.x - 17, z: k.z, label: `Wait near ${a.name}`, onDone: () => { f = this.person(k, 24, 'walk', { jacket: '#4a3a5a', pants: '#24262c', hat: '#2a2430' }); t.who = f; cr.walk(f, this.stroll(a), () => { const q = f!; cr.next(); q.mood = 'stroll'; q.t = 0; }, 2); } }, t);
    } else if (g.kind === 'raid') {
      const a = pickCell(YARDS, p, 180, 640), k = kerb(a), at = { x: a.cx, z: a.z1 + 1.4 }, n = 4;
      steps.push({ kind: 'goto', x: k.x + 30, z: k.z, label: `Find them, ${a.name}`, onDone: () => { for (let i = 0; i < n; i++) { const f = cr.spawn('thug', at.x + (i - 1.5) * 3, at.z + (i % 2 ? 2 : 0.2), 'idle', 40); if (i % 2) cr.arm(f); } this.st.toast('There they are', 'Four of them. Two have guns.', 'warning'); } },
        { kind: 'fight', ...at, label: 'End the meeting' }, { kind: 'lose', ...at, label: 'Be somewhere else' });
    } else if (g.kind === 'guard') {
      const a = pickCell(['hotel', 'apartments', 'houses'], p, 140, 520), b = pickCell(['station', 'church', 'library', 'houses'], { x: a.cx, z: a.cz }, 300, 760), k = kerb(a);
      let f: Fighter | null = null;
      steps.push({ kind: 'goto', ...k, label: `Collect ${g.who ?? 'your guest'}, ${a.name}`, onStart: () => { f = cr.spawn('hostage', a.cx, a.z1 + 2.2, 'held', 120, 8, { jacket: '#5a5f68', pants: '#2c2f36' }); }, onDone: () => { if (f) { f.mood = 'follow'; f.t = 0; } w.say(g.who ?? 'Your guest', 'Is it far? Everybody says it is not far.'); this.after(16, () => { if (cr.mission) cr.ambush(); }); } },
        { kind: 'goto', ...kerb(b), label: `Get them to ${b.name}`, hint: 'Keep them close' });
    } else if (g.kind === 'plant') {
      const spots = [pickCell(BUSY, p, 90, 360)]; for (let i = 0; i < 2; i++) { const l = spots[spots.length - 1]; spots.push(pickCell([...BUSY, 'lake', 'hotel'], { x: l.cx, z: l.cz }, 110, 380)); }
      ['Hold F: under the bench', 'Hold F: inside the bin', 'Hold F: behind the poster'].forEach((label, i) => { const k = kerb(spots[i]); steps.push({ kind: 'goto', ...k, label: `${['First', 'Second', 'Last'][i]} one, ${spots[i].name}` }, { kind: 'free', x: k.x, z: k.z - 3, label }); });
      o.clean = 'Blue lights all over it. They will search the place now.';
    } else {
      const at = [pickCell([...DOORS, ...BUSY], p, 160, 460)]; for (let i = 0; i < 2; i++) { const l = at[at.length - 1]; at.push(pickCell([...DOORS, ...YARDS], { x: l.cx, z: l.cz }, 180, 520)); }
      let far = between(p, kerb(at[0])); at.forEach((c, i) => { if (i) far += between(kerb(at[i - 1]), kerb(c)); steps.push({ kind: 'drive', ...kerb(c), label: `${['First', 'Second', 'Third'][i]} door, ${c.name}`, onDone: () => w.say('A window', ['A lamp goes out.', 'The curtain moves, and a lamp goes out.', 'Somebody waves, which they should not have done. The lamp goes out.'][i]) }); });
      o.time = 90 + far / 7; o.clean = 'You brought company. Every lamp in the street stays on.'; o.late = 'It got light. Nobody does this in the light.';
    }
    return this.run(g.id, g.title, steps, o, g.win, g.lose);
  }
}
