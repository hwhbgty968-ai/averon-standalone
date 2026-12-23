import { playSfx } from '../systems/audio';
import { STEPS, CRIMES, kerb, pickCell } from '../systems/crime';
import type { GameStore } from '../systems/gameStore';
import {
  CREW, HEISTS, LEVELS, OPENS, SHUTS, SITES, bagSize, bestHaul, blockedBy, crewCut, crewOf, heistDef, isOpen, isQuietTime, member, newPlan, payout,
  type CrewRole, type HeistEvent, type HeistId, type HeistSim, type Me, type NoteId, type Plan,
} from '../systems/heist';
import type { CityWorld } from '../world/cityWorld';
import type { MissionHud } from '../world/crimeWorld';
import type { SceneNode } from './justiceFlow';

interface Host { showScene: (n: SceneNode | null) => void; busy: () => boolean; closePanels: () => boolean; openHeists: () => void; flashHurt: (k: number) => void }
const money = (n: number): string => `$${Math.round(n).toLocaleString()}`;
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const ROLE: Record<CrewRole, string> = { hacker: 'Hacker', muscle: 'Muscle', driver: 'Driver' };
const C = { ink: '#07222a', line: '#efe3cb', coral: '#ff6b5e', peach: '#ffb36b', aqua: '#36d3cc', soft: 'rgba(239,227,203,.09)' };

/** The floor plan, drawn like a blueprint. Used on the planning board and as the map during the job. */
function drawPlan(g: CanvasRenderingContext2D, id: HeistId, k: number, notes: NoteId[], sim: HeistSim | null): void {
  const l = LEVELS[id], X = (x: number): number => (x + l.w / 2) * k, Z = (z: number): number => (z + l.d / 2) * k;
  g.strokeStyle = C.soft; g.lineWidth = 1;
  g.beginPath();
  for (let i = 0; i <= l.w; i += 2) { g.moveTo(i * k, 0); g.lineTo(i * k, l.d * k); }
  for (let j = 0; j <= l.d; j += 2) { g.moveTo(0, j * k); g.lineTo(l.w * k, j * k); }
  g.stroke();
  const fill = (r: { x: number; z: number; w: number; d: number }, c: string, pad = 0): void => { g.fillStyle = c; g.fillRect(X(r.x - r.w / 2) + pad, Z(r.z - r.d / 2) + pad, r.w * k - pad * 2, r.d * k - pad * 2); };
  for (const r of l.walls) fill(r, C.line);
  for (const r of l.pillars) fill(r, C.line, k * 0.2);
  for (const r of l.low) fill(r, 'rgba(239,227,203,.32)', k * 0.12);
  l.doors.forEach((d, i) => { if (!sim?.doors[i].open) fill(d, d.kind === 'vault' ? C.peach : C.coral, k * 0.16); });
  l.loot.forEach((q, i) => { if (!sim?.loot[i].taken) { g.fillStyle = q.kind === 'star' ? '#ff9a3c' : C.peach; g.beginPath(); g.arc(X(q.x), Z(q.z), k * (q.kind === 'star' ? 0.5 : 0.28), 0, 7); g.fill(); } });
  for (const e of Object.values(l.exits)) { g.fillStyle = C.aqua; const x = X(e.x - e.nx * 1.3), z = Z(e.z - e.nz * 1.3); g.fillRect(x - k * (e.nz ? 1 : 0.4), z - k * (e.nz ? 0.4 : 1), k * (e.nz ? 2 : 0.8), k * (e.nz ? 0.8 : 2)); }
  if (l.lasers.length && (!sim || sim.power) && notes.includes('vault')) { g.strokeStyle = '#ff4a3a'; g.lineWidth = 1.5; for (const q of l.lasers) { g.beginPath(); g.moveTo(X(q.x0), Z(q.z)); g.lineTo(X(q.x1), Z(q.z)); g.stroke(); } }
  if (l.power && notes.includes('vault') && (!sim || sim.power)) { g.fillStyle = '#ffe27a'; g.fillRect(X(l.power.x) - k * 0.45, Z(l.power.z) - k * 0.45, k * 0.9, k * 0.9); }
  const wedge = (x: number, z: number, yaw: number, len: number, cone: number, c: string): void => { // yaw 0 faces +z, which is down the page
    g.fillStyle = c; g.beginPath(); g.moveTo(X(x), Z(z)); g.arc(X(x), Z(z), len * k, Math.PI / 2 - yaw - cone, Math.PI / 2 - yaw + cone); g.closePath(); g.fill();
  };
  if (notes.includes('cams')) l.cams.forEach((c, i) => { const s = sim?.cams[i]; if (s?.blind) return; wedge(c.x, c.z, s?.now ?? c.yaw, 5, 0.42, 'rgba(255,107,94,.28)'); g.fillStyle = C.coral; g.beginPath(); g.arc(X(c.x), Z(c.z), k * 0.3, 0, 7); g.fill(); });
  if (!sim && notes.includes('guards')) {
    g.setLineDash([3, 4]); g.strokeStyle = C.coral; g.lineWidth = 1.6;
    for (const r of l.rounds) { g.beginPath(); r.forEach((p, i) => (i ? g.lineTo(X(p.x), Z(p.z)) : g.moveTo(X(p.x), Z(p.z)))); g.closePath(); g.stroke(); }
    g.setLineDash([]);
  }
  if (!sim) return;
  for (const a of sim.agents) {
    if (a.role === 'guard' && !notes.includes('guards') && !sim.alarm) continue;
    if (a.state === 'down') { g.strokeStyle = 'rgba(255,107,94,.6)'; g.lineWidth = 1.5; const x = X(a.x), z = Z(a.z), q = k * 0.35; g.beginPath(); g.moveTo(x - q, z - q); g.lineTo(x + q, z + q); g.moveTo(x + q, z - q); g.lineTo(x - q, z + q); g.stroke(); continue; }
    if (a.role === 'guard' && !sim.alarm) wedge(a.x, a.z, a.yaw, 4, 0.6, 'rgba(255,179,107,.3)');
    g.fillStyle = a.role === 'cop' ? '#5a94ff' : a.role === 'ally' ? '#8fe0b0' : C.coral;
    g.beginPath(); g.arc(X(a.x), Z(a.z), k * 0.5, 0, 7); g.fill();
  }
}

/** Planning, looking round, the job itself and the run to the lock-up. */
export class HeistUI {
  private plan: Plan = newPlan('jeweller');
  /** Agreed and on: the next stop is the door. */
  private job: Plan | null = null;
  private el: HTMLElement;
  private key = '';
  private sec = 0;
  private marked = '';
  private confirmOff = false;
  /** Set by the game: what happens when the job was getting out of a cell. */
  cells: { out: (by: 'front' | 'side', sim: HeistSim) => void; caught: () => void } | null = null;

  constructor(private ui: Host, private store: GameStore, private world: CityWorld, layer: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'heist-hud';
    layer.append(this.el);
    world.heist.onEvent = (e) => this.event(e);
    world.heist.onNote = (n) => this.noted(n);
    this.plan.approach = 'quiet';
  }

  get active(): boolean { return !!this.job || !!this.store.heist.hot || this.world.heist.mode !== null; }
  private notes(id: HeistId): NoteId[] { return this.store.heist.notes[id] ?? []; }
  private get armed(): boolean { return Object.keys(this.store.crime.guns).length > 0; }
  private why(p: Plan): string | null {
    const c = this.world.crime;
    return blockedBy(p, this.store.heist, { rep: this.store.crime.rep, armed: this.armed, stars: c.wanted.stars, busy: this.store.job ? 'Finish your shift first.' : c.mission ? 'You are already on a job for Vesper.' : null });
  }

  // ---------- The planning board ----------
  board(body: HTMLElement): void {
    const st = this.store, s = st.heist, p = this.job ?? this.plan, h = heistDef(p.id), lv = LEVELS[p.id], notes = this.notes(p.id), rep = st.crime.rep, locked = rep < h.rep;
    const again = (): void => this.ui.openHeists();
    const root = document.createElement('div');
    root.className = 'hb';
    body.append(root);
    const make = (cls: string, html = '', parent: HTMLElement = root, tag = 'div'): HTMLElement => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; parent.append(e); return e; };
    const button = (parent: HTMLElement, cls: string, html: string, on: () => void, off = false): HTMLButtonElement => { const b = make(cls, html, parent, 'button') as HTMLButtonElement; b.disabled = off; b.onclick = () => { playSfx('click'); on(); }; return b; };

    const pick = make('hb-places');
    for (const q of HEISTS) {
      const lock = rep < q.rep, done = s.done[q.id] ?? 0;
      button(pick, q.id === p.id ? 'on' : '', `<b>${q.name}</b><span>${lock ? `Needs ${q.rep} respect` : done ? `Done ${done === 1 ? 'once' : `${done} times`}, best ${money(s.best[q.id] ?? 0)}` : q.what}</span>`, () => { this.plan = { ...this.plan, id: q.id }; again(); }, !!this.job);
    }

    const top = make('hb-top'), sheet = make('hb-plan', '', top), cv = document.createElement('canvas'), k = 340 / lv.w;
    cv.width = lv.w * k * 2; cv.height = lv.d * k * 2; cv.style.aspectRatio = `${lv.w} / ${lv.d}`;
    sheet.append(cv);
    const g = cv.getContext('2d')!;
    g.scale(2, 2);
    drawPlan(g, p.id, k, notes, null);
    make('hb-key', `<i style="--c:${C.aqua}">Ways out</i><i style="--c:${C.coral}">Keypad</i><i style="--c:${C.peach}">Vault and goods</i>`, sheet);

    const side = make('hb-side', `<p>${h.brief}</p>`, top);
    const seen = make('hb-notes', '', side);
    for (const n of lv.notes) make(notes.includes(n.id) ? 'got' : '', notes.includes(n.id) ? n.found : `${{ cams: 'Cameras', guards: 'Guards', vault: lv.power ? 'Lasers and lock' : 'The lock' }[n.id]}: not known yet`, seen);
    if (notes.length < 3 && !this.job) {
      make('hb-tip', `Go and look. The front is open ${OPENS}:00 to ${SHUTS}:00. What you find goes on this plan, and on your map during the job.`, side);
      button(side, 'btn dark', 'Set GPS to have a look', () => { const f = SITES[p.id].front; this.world.setGps({ x: f.x, z: f.z + 2.4, label: h.name }); this.ui.closePanels(); });
    }

    const how = make('hb-how');
    for (const [a, name, text] of [['quiet', 'Quiet', 'In by the side door after 21:00. Nobody sees you, nobody calls anybody.'], ['loud', 'Loud', `In by the front, any time. Alarm at once, police about ${Math.round(h.police / 5) * 5} seconds later.`]] as const) {
      button(how, p.approach === a ? 'on' : '', `<b>${name}</b><span>${text}</span>`, () => { this.plan = { ...this.plan, approach: a }; again(); }, !!this.job);
    }

    const crew = make('hb-crew');
    for (const r of ['hacker', 'muscle', 'driver'] as const) {
      const col = make('', `<h4>${ROLE[r]}</h4>`, crew);
      for (const c of CREW.filter((q) => q.role === r)) {
        const on = p.crew[r] === c.id, no = rep < c.rep;
        button(col, on ? 'on' : '', `<b>${c.name}<em>${Math.round(c.cut * 100)}%</em></b><span>${no ? `Works with people who have ${c.rep} respect.` : on ? c.does : c.blurb}</span>`, () => { this.plan = { ...this.plan, crew: { ...this.plan.crew, [r]: on ? undefined : c.id } }; again(); }, no || !!this.job);
      }
    }

    const best = bestHaul(p), pay = payout(p, best, p.approach === 'quiet'), foot = make('hb-foot');
    make('hb-sum', `<div><span>Bags hold</span><b>${bagSize(p)} spaces</b></div><div><span>Best haul</span><b>about ${money(best)}</b></div><div><span>Crew take</span><b>${Math.round(crewCut(p) * 100)}%</b></div><div><span>You keep</span><b class="big">up to ${money(pay.net)}</b><small>dirty${pay.bonus ? ', if nobody ever knows' : ''}</small></div>`, foot);
    const act = make('hb-go', '', foot);
    if (this.job) {
      make('hb-tip', `On. Go to the ${p.approach === 'quiet' ? 'side door after 21:00' : 'front door'}.`, act);
      button(act, 'btn danger', 'Call it off', () => { this.callOff('Called off. Nobody got paid, nobody got hurt.'); again(); });
    } else {
      const no = this.why(p);
      if (no) make('hb-tip', no, act);
      else make('hb-tip', `Tools and plans cost ${money(h.gear)}, paid at the door.`, act);
      button(act, 'btn gold', locked ? 'Not yet' : 'Start this job', () => this.accept(p), !!no);
    }
  }

  private accept(p: Plan): void {
    const no = this.why(p);
    if (no) return this.store.toast('Not now', no, 'warning');
    this.job = { ...p, crew: { ...p.crew } };
    const h = heistDef(p.id), names = crewOf(p).map((c) => c.name.split(' ')[0]);
    this.store.toast(h.name, `${p.approach === 'quiet' ? 'Side door, after 21:00.' : 'Front door, whenever you like.'}${names.length ? ` ${names.join(' and ')} will be there.` : ' You are on your own.'}`, 'info');
    this.ui.closePanels();
  }

  private callOff(why: string): void { this.job = null; this.store.toast('Heist', why, 'info'); }

  // ---------- At the door ----------
  interact(id: string, target = ''): boolean {
    if (id === 'heist') {
      const [what, arg] = target.split(':');
      if (what === 'note') this.world.heist.note(arg as NoteId);
      else this.leave(arg as 'front' | 'side');
      return true;
    }
    if (id !== 'heist_door') return false;
    const [place, door] = target.split(':') as [HeistId, 'front' | 'side'], h = heistDef(place), hour = this.store.clockTime, j = this.job;
    if (this.world.crime.wanted.stars > 0) { this.store.toast(h.name, 'Not with the police right behind you.', 'warning'); return true; }
    if (j?.id === place) {
      if (door !== (j.approach === 'quiet' ? 'side' : 'front')) { this.store.toast(h.name, j.approach === 'quiet' ? 'Not this one. The staff door, further along to the right.' : 'Loud means the front door. Further along to the left.', 'info'); return true; }
      if (j.approach === 'quiet' && !isQuietTime(hour)) {
        const wait = ((21.5 - hour + 24) % 24) * 60;
        this.ui.showScene({ speaker: h.name, text: 'There are still people in there. It will be empty after nine.', choices: [
          { label: 'Wait until dark.', pick: () => { this.ui.showScene(null); this.store.passTime(wait); this.store.toast('21:30', 'The last light goes off. Time to go.', 'info'); } },
          { label: 'Come back later.', pick: () => this.ui.showScene(null) },
        ] });
        return true;
      }
      this.goIn(j);
      return true;
    }
    if (door === 'side') { this.store.toast('Staff only', 'Locked. There is a keypad, and a camera that does not seem to be plugged in.', 'info'); return true; }
    if ((this.store.heist.cool[place] ?? 0) > 0) { this.store.toast(h.name, 'Closed for repairs. There is tape across the door.', 'info'); return true; }
    if (!isOpen(hour)) { this.store.toast(h.name, `Closed. Open ${OPENS}:00 to ${SHUTS}:00.`, 'info'); return true; }
    playSfx('door');
    this.world.enterHeist(place, 'case', null, { open: true, night: false, found: [...this.notes(place)] }, () => {
      if (this.notes(place).length < 3) this.store.toast(h.name, 'Have a look round. Anything worth knowing has a gold marker over it.', 'info');
    });
    return true;
  }

  private goIn(j: Plan): void {
    const h = heistDef(j.id), no = this.why(j);
    if (no) return this.store.toast('Not now', no, 'warning');
    if (!this.store.payDirty(h.gear)) return;
    const night = isQuietTime(this.store.clockTime), driver = member(j, 'driver');
    if (driver) { const c = SITES[j.id].car; this.world.parkGetaway(c.x, c.z, `${driver.name.split(' ')[0]}'s car`); }
    this.world.enterHeist(j.id, 'job', j, { open: isOpen(this.store.clockTime), night, found: [...this.notes(j.id)] }, () => {
      this.confirmOff = false;
      if (j.approach === 'quiet') this.store.toast('Inside', 'Stay out of the light on the floor: that is where they can see. Z to stand up or crouch, Q from behind to knock somebody out.', 'info');
    });
  }

  private noted(n: NoteId): void {
    const id = this.world.heist.sim!.plan.id, l = LEVELS[id].notes.find((q) => q.id === n)!;
    this.store.learnNote(id, n);
    const left = 3 - this.notes(id).length;
    this.store.toast(left ? `Noted. ${left} more to find` : 'You have seen enough', l.found, 'success');
  }

  // ---------- On the job ----------
  private event(e: HeistEvent): void {
    const st = this.store, w = this.world, sim = w.heist.sim;
    if (w.heist.mode !== 'job' || !sim) return;
    if (e.type === 'alarm') { st.toast('Alarm!', `${e.why} Police in about ${Math.round(sim.police)} seconds.`, 'error'); }
    else if (e.type === 'police') { playSfx('siren'); st.toast('Sirens', 'Twenty seconds. Use the side door if you can.', 'warning'); }
    else if (e.type === 'breach') st.toast('Police!', 'They are coming in through the front.', 'error');
    else if (e.type === 'say') w.say(e.who, e.text);
    else if (e.type === 'full') st.toast('Bags full', 'Something would have to stay behind, and it is not going to be you.', 'warning');
    else if (e.type === 'card') st.toast('Keycard', 'It was on their belt. Every keypad in the building will open for it.', 'success');
    else if (e.type === 'jam') st.toast('The drill has jammed', 'Hold F at the door to free it.', 'warning');
    else if (e.type === 'power') st.toast('Lights out', 'The lasers are off, and the plinth has stopped counting.', 'success');
    else if (e.type === 'door' && e.door.kind === 'vault') st.toast('Open', 'Would you look at that.', 'success');
    else if (e.type === 'hurt') {
      this.ui.flashHurt(Math.min(0.7, 0.15 + e.dmg * 0.05));
      w.addShake(0.03 + e.dmg * 0.012);
      if (st.takeHit(e.dmg, true)) this.nabbed();
    } else if (e.type === 'bust') this.nabbed();
  }

  /** Down, or held down. Either way you wake up in a cell. */
  private nabbed(): void {
    const c = this.world.crime, h = heistDef(this.world.heist.sim!.plan.id);
    if (h.id === 'prison') return this.cells?.caught();
    this.store.heistOut(null, h.id);
    c.onCrime({ kind: 'robbery', witnesses: 3, cop: true, gun: false, car: false });
    c.clearHeat();
    this.world.heist.end();
    this.store.toast(h.name, 'It did not go to plan.', 'error');
    c.onBusted(h.stars);
  }

  /** Arrested, here or on the way home. */
  caught(): void { this.job = null; this.store.heistLost(); }

  private leave(by: 'front' | 'side'): void {
    const w = this.world, sim = w.heist.sim;
    if (!sim) return;
    const id = sim.plan.id, h = heistDef(id);
    if (id === 'prison') return this.cells?.out(by, sim);
    if (w.heist.mode === 'case') return w.leaveHeist(id, 'front', () => {});
    if (!sim.haul && !this.confirmOff) { this.confirmOff = true; this.store.toast('Empty hands', 'Leave with nothing? Press E again if you mean it.', 'warning'); return; }
    const stars = sim.stars(by), ghost = !sim.alarm, pay = payout(sim.plan, sim.haul, ghost), site = SITES[id];
    let hot = null;
    if (sim.haul) {
      const cell = pickCell(['warehouses', 'containers', 'factory', 'power', 'houses', 'apartments'], site.front, 380, 900), k = kerb(cell);
      hot = { id, ...pay, ghost, drop: { x: k.x, z: k.z, label: cell.name } };
    }
    w.leaveHeist(id, by, () => {
      this.job = null;
      if (hot || stars) this.store.heistOut(hot, id);
      if (stars) {
        const c = w.crime;
        c.wanted.heat = STEPS[stars - 1] + 1 - CRIMES.robbery.heat; // so that the report lands on exactly this many stars
        c.commit('robbery', true);
      }
      if (!hot) return this.store.toast('Out', 'Nothing to show for it. There will be other nights.', 'info');
      const d = member(sim.plan, 'driver');
      this.store.toast(ghost ? 'Nobody saw a thing' : 'Out!', `${ghost ? 'No alarm, so the goods are worth more.' : 'Lose the police, then get the bags off the street.'}${d ? ` ${d.name.split(' ')[0]} left you a car, to the right.` : ''}`, ghost ? 'success' : 'warning');
    });
  }

  // ---------- Getting home ----------
  /** The card in the corner while you are on the street. */
  hud(): MissionHud | null {
    const w = this.world, hot = this.store.heist.hot;
    if (w.heist.mode) return null;
    const p = w.playerAt(), at = hot ? hot.drop : this.job ? SITES[this.job.id][this.job.approach === 'quiet' ? 'side' : 'front'] : null;
    if (!at) return null;
    const dx = at.x - p.x, dz = at.z - p.z, base = { dx, dz, time: 0, hold: 0 };
    if (hot) return w.crime.wanted.stars ? { ...base, title: heistDef(hot.id).name, label: 'Lose the police', dist: 0, hint: `${money(hot.net)} in the bags` } : { ...base, title: heistDef(hot.id).name, label: `Drop the bags at ${hot.drop.label}`, dist: Math.hypot(dx, dz), hint: `${money(hot.net)} dirty` };
    return { ...base, title: heistDef(this.job!.id).name, label: this.job!.approach === 'quiet' ? 'Go to the side door' : 'Go to the front door', dist: Math.hypot(dx, dz), hint: this.job!.approach === 'quiet' && !isQuietTime(this.store.clockTime) ? 'Empty after 21:00' : 'Press E at the door' };
  }

  private marker(): void {
    const w = this.world, hot = this.store.heist.hot;
    const at = w.heist.mode ? null : hot ? (w.crime.wanted.stars ? null : hot.drop) : this.job ? { ...SITES[this.job.id][this.job.approach === 'quiet' ? 'side' : 'front'], label: heistDef(this.job.id).name } : null;
    const key = at ? `${at.x},${at.z}` : '';
    if (key === this.marked) return;
    this.marked = key;
    w.setObjective(at && { x: at.x, z: at.z + (hot ? 0 : 1.4), label: at.label });
  }

  tick(dt: number): void {
    const st = this.store, w = this.world, hot = st.heist.hot;
    st.heistOn = this.active;
    document.body.classList.toggle('on-heist', w.heist.mode === 'job');
    this.sec += dt;
    if (this.sec >= 1) {
      this.sec = 0;
      st.tickHeist();
      const next = HEISTS.find((h) => st.crime.rep >= h.rep && !st.heist.told.includes(h.id));
      if (next && st.crime.contact && !this.active && !this.ui.busy() && !w.isBusy()) {
        st.heist.told.push(next.id);
        st.save();
        st.toast('A message from Vesper', `"I have the plans for ${next.name}. Interested?" Press U, then Heists.`, 'success');
      }
    }
    if ((st.life.jailSec ?? 0) > 0 && this.active && !w.heist.mode) this.caught();
    if (hot && !w.heist.mode && !w.isBusy() && !w.crime.wanted.stars) {
      const p = w.playerAt(), ms = w.getMinimapState();
      if (Math.hypot(hot.drop.x - p.x, hot.drop.z - p.z) < 8 && ms.speedKmh < 30 && !w.getInteriorInfo()) this.split();
    }
    this.marker();
    this.draw();
  }

  private split(): void {
    const hot = this.store.heistDone();
    if (!hot) return;
    const h = heistDef(hot.id), row = (a: string, b: string): string => `<div><span>${a}</span><b>${b}</b></div>`;
    this.world.haltCar(false);
    this.ui.showScene({
      speaker: h.name, text: hot.ghost ? 'Nobody has noticed yet. By the time they do, this will be somebody else\'s.' : 'The door comes down behind you. Everybody breathes out.',
      html: `<div class="hb-sum split">${row('The goods', money(hot.net + hot.cut - hot.bonus))}${hot.bonus ? row('Not reported stolen', `+${money(hot.bonus)}`) : ''}${hot.cut ? row('The crew', `-${money(hot.cut)}`) : ''}${hot.got > hot.net ? row('People you know', `+${money(hot.got - hot.net)}`) : ''}<div><span>Your share, dirty</span><b class="big">${money(hot.got)}</b></div></div>`,
      choices: [{ label: 'Good work, everybody.', pick: () => this.ui.showScene(null) }],
    });
  }

  // ---------- What you see during the job ----------
  /** The floor plan takes over the corner map while you are inside. */
  map(g: CanvasRenderingContext2D, size: number): boolean {
    const hw = this.world.heist, sim = hw.sim;
    if (!sim || !hw.mode) return false;
    const l = sim.level, k = Math.min((size - 12) / l.w, (size - 12) / l.d), me: Me = hw.where, ox = (size - l.w * k) / 2, oz = (size - l.d * k) / 2;
    g.fillStyle = C.ink;
    g.fillRect(0, 0, size, size);
    g.save();
    g.translate(ox, oz);
    drawPlan(g, sim.plan.id, k, this.notes(sim.plan.id), hw.mode === 'job' ? sim : null);
    g.translate((me.x + l.w / 2) * k, (me.z + l.d / 2) * k);
    g.rotate(-me.yaw + Math.PI);
    g.fillStyle = '#fff'; g.strokeStyle = C.ink; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(0, -6); g.lineTo(4.4, 4.6); g.lineTo(0, 2.4); g.lineTo(-4.4, 4.6); g.closePath(); g.fill(); g.stroke();
    g.restore();
    return true;
  }

  private goal(s: HeistSim): string {
    if (s.plan.id === 'prison') return !s.doors.find((d) => d.kind === 'cell')!.open ? 'Get out of the cell' : s.alarm ? 'Get out, any way you can' : s.loot.some((l) => l.kind === 'locker' && !l.taken) ? 'Reach the laundry. Your things are in evidence, top right' : 'Reach the laundry';
    const v = s.doors.find((d) => d.kind === 'vault')!, more = s.loot.some((l) => !l.taken && l.units <= s.room);
    if (!more || (s.breached && s.haul)) return 'Get out';
    if (v.open) return 'Fill the bags';
    if (v.drill === 'jammed') return 'Free the drill';
    if (v.drill === 'on') return `Drilling, ${Math.round(v.done * 100)}%`;
    return s.alarm ? 'Put the drill on the vault' : s.power ? 'Switch off the lasers, then the vault' : `Pick the vault lock${v.pinsDone ? `, ${v.pinsDone} of ${s.def.pins}` : ''}`;
  }

  private draw(): void {
    const hw = this.world.heist, s = hw.mode === 'job' && !this.ui.busy() && !this.world.isBusy() ? hw.sim : null;
    if (!s) { if (this.key !== '') { this.key = ''; this.el.innerHTML = ''; } return; }
    const me = hw.where, t = s.target(me), w = t ? s.work(t) : null, p = s.pick, foe = this.world.guns.gun ? null : s.canTakeDown(me);
    const sus = s.alarm ? 0 : Math.max(0, ...s.agents.filter((a) => a.role === 'guard' && a.state !== 'down').map((a) => (a.state === 'call' ? 1 : a.sus)), ...s.cams.map((c) => c.sus)), call = s.agents.some((a) => a.state === 'call');
    const held = s.held > 0.12 ? s.held : 0;
    const hint = held ? `They have got hold of you! ${this.world.guns.gun ? 'Shoot' : 'Q: hit them'}` : foe ? 'Q: knock out' : p ? '' : w ? (w.sec ? `Hold F: ${w.label}` : t!.kind === 'door' && t!.door.drill === 'none' ? `F: ${w.label}` : w.label) : '';
    const key = [this.goal(s), s.taken, s.haul, Math.ceil(s.police), s.alarm, s.breached, Math.round(sus * 25), call, hint, Math.round(s.hold * 30), Math.round(held * 30), p && [p.pos.toFixed(2), p.at, p.door.pinsDone].join(), hw.crouch, s.agents.filter((a) => a.state === 'down').length].join('|');
    if (key === this.key) return;
    this.key = key;
    this.el.innerHTML = `
      <div class="hh-card${s.alarm ? ' hot' : ''}"><b>${s.def.name}</b><p>${this.goal(s)}</p>
        ${s.plan.id === 'prison' ? `<span>${s.loot.some((l) => l.kind === 'locker' && l.taken) ? 'You have your things back' : 'Your things are still in evidence'}</span></div>` : `<div class="hh-bags">${Array.from({ length: s.bag }, (_, i) => `<i${i < s.taken ? ' class="on"' : ''}></i>`).join('')}</div><span>${s.haul ? `${money(s.haul)} in the bags` : 'Bags empty'}</span></div>`}
      ${s.alarm ? `<div class="hh-clock${s.breached ? ' in' : ''}">${s.breached ? 'Police inside' : `Police in ${clock(s.police)}`}</div>` : sus > 0.02 ? `<div class="hh-eye"><span>${call ? 'They are calling it in. Stop them!' : 'Somebody is looking'}</span><div><i style="width:${Math.round(sus * 100)}%"></i></div></div>` : ''}
      ${p ? `<div class="hh-lock"><div class="bar"><em style="left:${(p.at - p.width / 2) * 100}%;width:${p.width * 100}%"></em><i style="left:${p.pos * 100}%"></i></div><div class="pins">${Array.from({ length: s.def.pins }, (_, i) => `<i${i < p.door.pinsDone ? ' class="on"' : ''}></i>`).join('')}</div><span>F when the needle is in the gap</span></div>` : ''}
      ${hint ? `<div class="hh-hint${held ? ' held' : ''}">${hint}${held ? `<div class="job-bar"><i style="width:${Math.round(held * 100)}%"></i></div>` : s.hold > 0 ? `<div class="job-bar"><i style="width:${Math.round(s.hold * 100)}%"></i></div>` : ''}</div>` : ''}
      ${s.alarm || !s.agents.some((a) => a.role === 'guard' && a.state !== 'down') ? '' : `<div class="hh-low">${hw.crouch ? 'Crouching (Z)' : 'Standing, they can hear you (Z)'}</div>`}`;
  }
}
