import { playSfx } from '../systems/audio';
import type { GameStore } from '../systems/gameStore';
import { BOATS, FERRY_FARE, FISH, FishingGame, ROD_PRICE, RUNS, isNight, waterAt } from '../systems/port';
import { BIOS, CHAPTERS, ENDING_TEXT, ORIGINS, STEPS, currentStep, storiesHeard, type Ending } from '../systems/stories';
import type { CityWorld } from '../world/cityWorld';
import type { SceneNode } from './justiceFlow';

export interface PortHostUI {
  showScene: (n: SceneNode | null) => void;
  busy: () => boolean;
  close: () => void;
  redraw: () => void;
  open: (tab: 'Port' | 'Journal') => void;
}
type Btn = [label: string, on: () => void, off?: boolean, cls?: string];
const t = (a: string, b: string, k = ''): string => `<div class="uw-t">${a}</div><div class="uw-b">${b}</div>${k ? `<div class="uw-k">${k}</div>` : ''}`;
const money = (n: number): string => `$${n.toLocaleString()}`;
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Port panel, fishing, sea work, the journal and the story scenes. */
export class PortUI {
  tab: 'boats' | 'work' | 'market' = 'boats';
  private page: 'story' | 'people' = 'story';
  private game = new FishingGame();
  private hud: HTMLElement;
  private goal: HTMLElement;
  private wasF = false;
  private shownMs = 0;
  private near = false;
  private boatKind: string | null = null;

  constructor(private ui: PortHostUI, private store: GameStore, private world: CityWorld, layer: HTMLElement) {
    this.hud = document.createElement('div');
    this.hud.className = 'fish-hud';
    this.goal = document.createElement('div');
    this.goal.className = 'goal-hud interactive';
    this.goal.onclick = () => this.ui.open('Journal');
    layer.append(this.hud, this.goal);
    world.port.onCrate = () => store.foundCrate();
    world.onFerry = (where) => store.toast('Sol', where === 'island' ? 'Gull Island. Mind the step. I will be here when you want to go back.' : 'Home again. Watch the gap.', 'info');
    world.onBoatBump = (v) => { if (v > 7) store.toast('Scraped the paint', 'Slow down near the quay. Boats have no brakes.', 'warning'); };
    this.syncBoat();
    this.syncStory();
  }

  private card(body: HTMLElement, html: string, btns: Btn[] = []): void {
    const d = document.createElement('div');
    d.className = 'card card-row';
    d.innerHTML = `<div style="flex:1;min-width:230px">${html}</div>`;
    for (const [label, on, off, cls] of btns) {
      const b = document.createElement('button');
      b.className = cls ?? 'btn';
      b.textContent = label;
      b.disabled = !!off;
      b.onclick = () => { on(); this.ui.redraw(); };
      d.appendChild(b);
    }
    body.appendChild(d);
  }

  private nav<T extends string>(body: HTMLElement, tabs: [T, string][], cur: T, pick: (k: T) => void): void {
    const n = document.createElement('div');
    n.className = 'uw-nav';
    for (const [k, l] of tabs) {
      const b = document.createElement('button');
      b.className = k === cur ? 'on' : '';
      b.textContent = l;
      b.onclick = () => { pick(k); this.ui.redraw(); };
      n.appendChild(b);
    }
    body.appendChild(n);
  }

  private go(x: number, z: number, label: string): void { this.world.setGps({ x, z, label }); this.ui.close(); }

  private syncBoat(): void {
    const want = this.store.myBoat;
    if (want === this.boatKind || this.world.port.mode === 'helm') return;
    this.boatKind = want;
    this.world.port.bring(want);
  }

  // ---------- Port panel ----------
  render(body: HTMLElement): void {
    const st = this.store, p = st.port, at = this.world.playerAt();
    const there = at.z > 155 && at.z < 240 && at.x > 40 && at.x < 262;
    this.nav(body, [['boats', 'Boats'], ['work', 'Work'], ['market', 'Fish market']], this.tab, (k) => { this.tab = k; });
    if (!there) this.card(body, t('You are not at the port', 'Boats, work and the market are on the waterfront, south of the towers.'), [['Set GPS', () => this.go(80, 171.5, 'Marina and boat hire')]]);
    if (this.tab === 'boats') {
      const out = this.world.port.mode === 'helm';
      if (st.myBoat) {
        const b = BOATS.find((q) => q.id === st.myBoat)!;
        this.card(body, t(`${b.name}${p.hired ? ` · hire, ${clock(p.hireSec)} left` : ''}`, 'Walk to the end of the wooden pontoon and press E beside the boat to take the helm. W and S for throttle, A and D to steer, Shift for full speed.'), [['Bring it round', () => { this.world.port.bring(b.id); st.toast('Wren', 'She is back at the end of the pontoon.', 'success'); }, out || !there]]);
      }
      for (const b of BOATS) {
        const own = !!p.boats[b.id], btns: Btn[] = own
          ? [[p.active === b.id && !p.hired ? 'In the water' : 'Use this one', () => { st.useOwnBoat(b.id); this.syncBoat(); }, out || !there || (p.active === b.id && !p.hired)]]
          : [[`Hire (${money(st.hirePrice(b.id))})`, () => { if (st.hireBoat(b.id)) { this.boatKind = null; this.syncBoat(); } }, out || !there], [`Buy (${money(b.price)})`, () => { if (st.buyBoat(b.id)) this.syncBoat(); }, out || !there, 'btn gold']];
        this.card(body, t(`${b.name}${own ? ' · yours' : ''}`, b.blurb, `${b.knots} knots · room for ${b.hold} fish`), btns);
      }
    } else if (this.tab === 'work') {
      if (st.job) this.card(body, t(`On a job: ${st.job.title}`, 'Finish it, or walk away for no pay.'), [['Abandon', () => st.abandonJob(), false, 'btn danger']]);
      const cove = this.world.port.person(at.x, at.z, 8)?.spec.id === 'kestrel';
      for (const r of RUNS) {
        const late = r.night && !isNight(st.clockTime);
        this.card(body, t(`${r.name} · ${r.who}`, r.blurb, `${r.dirty ? `${money(r.pay)} in dirty cash` : `${money(r.pay)} before tax`} · ${clock(r.time)} · ${r.boat ? 'needs a boat' : 'on foot'}${r.night ? ' · 20:00 to 05:00 only' : ''}`),
          [[late ? 'After dark' : 'Take it', () => { if (st.startPortRun(r.id)) this.ui.close(); }, !!st.job || !!late || !(there || cove || this.world.port.mode === 'helm')]]);
      }
      this.card(body, t('Out at sea', `Wooden crates drift between the islands. Sail over one to haul it in. Found so far: ${p.crates}. Port runs finished: ${p.runs}.`));
    } else {
      const n = st.fishCount();
      if (!p.rod) this.card(body, t('Fishing rod', 'Needed to fish. Use it at the end of any pier, or from a stopped boat.'), [[`Buy (${money(ROD_PRICE)})`, () => st.buyRod(), !there]]);
      this.card(body, t(`Your cool box: ${n} of ${st.holdSize()}`, n ? Object.entries(p.hold).map(([id, kg]) => `${FISH.find((f) => f.id === id)?.name ?? id} ${kg} kg`).join(' · ') : 'Empty. Stand at the end of a pier and press F.'), [
        [`Sell it all (${money(Math.round(st.catchWorth()))})`, () => st.sellCatch(), !n || !there, 'btn gold'], ['Have one cooked', () => st.eatCatch(), !n || !there || st.life.hunger > 90]]);
      for (const f of FISH) {
        const best = p.best[f.id];
        this.card(body, t(best ? f.name : 'Not caught yet', best ? `Your heaviest: ${best} kg` : `Found ${f.where.map((w) => ({ pier: 'off the piers', bay: 'in the bay', deep: 'in deep water', wreck: 'around the wreck' })[w]).join(', ')}${f.night ? ', at night' : ''}.`, `$${f.price} a kilo`));
      }
    }
  }

  // ---------- Journal ----------
  renderJournal(body: HTMLElement): void {
    const s = this.store.story, o = this.store.originInfo(), step = currentStep(s);
    this.nav(body, [['story', 'Your story'], ['people', `People (${storiesHeard(s)}/${Object.keys(BIOS).length * 3})`]], this.page, (k) => { this.page = k; });
    if (this.page === 'people') {
      for (const [key, b] of Object.entries(BIOS)) {
        const n = s.heard[key] ?? 0;
        this.card(body, `${t(`${n ? b.name : b.role}`, `${b.where} · ${n} of 3 parts heard${n === 0 ? '. Talk to them to hear their story.' : ''}`)}${b.parts.slice(0, n).map((q) => `<p class="tale">${q}</p>`).join('')}`);
      }
      return;
    }
    if (!o) { this.card(body, t('Your story has not begun', 'Who were you before all this?'), [['Begin', () => this.askOrigin()]]); return; }
    this.card(body, t(o.name, o.past, `<span style="color:#8fe0b0">${o.perk}</span>`));
    if (step) this.card(body, t(`Chapter ${step.chapter + 1}: ${CHAPTERS[step.chapter]}`, `<b>${step.goal}.</b> ${step.hint}`), [['Set GPS', () => this.go(step.at.x, step.at.z, step.goal), false, 'btn gold']]);
    if (s.ending) this.card(body, t('What you decided', ENDING_TEXT[s.ending]));
    const done = STEPS.slice(0, s.step).filter((q) => q.recap);
    if (done.length) this.card(body, `<div class="uw-t">So far</div>${done.map((q) => `<p class="tale">${q.recap}</p>`).join('')}`);
    if (s.items.length) this.card(body, t('Things you carry', s.items.join(' · ')));
  }

  // ---------- Story scenes ----------
  /** Choose who you were. Shown once, the first time you play. */
  askOrigin(): void {
    const list = (): void => this.ui.showScene({
      speaker: 'Before Averon knew your name',
      text: 'Nineteen years ago the ferry Marigold went down in calm water, off Gull Island. Your mother, Jo Carrow, was her engineer. You were six. What happened to you after that?',
      choices: ORIGINS.map((o) => ({ label: `${o.name}. ${o.line}`, pick: () => this.ui.showScene({
        speaker: o.name, text: o.past, html: `<div class="uw-b" style="color:#8fe0b0;margin-top:8px">${o.perk}</div>`,
        choices: [{ label: 'That was me.', pick: () => {
          this.store.chooseOrigin(o.id);
          this.ui.showScene(null);
          this.syncStory();
          this.store.toast('Your journal', 'Someone left an umbrella with your name on it at The Gilded Lion. Press J to open your journal.', 'success');
        } }, { label: 'No. Something else.', pick: list }],
      }) })),
    });
    list();
  }

  /** Play the current step of the main story. */
  playStep(): void {
    const s = this.store.story, step = currentStep(s);
    if (!step || !s.origin) return;
    const origin = s.origin;
    let end: Ending | undefined;
    const finish = (): void => {
      this.ui.showScene(null);
      this.store.advanceStory(end);
      this.syncStory();
      this.syncBoat();
      const next = currentStep(this.store.story);
      if (next) { this.store.toast(next.chapter !== step.chapter ? `Chapter ${next.chapter + 1}: ${CHAPTERS[next.chapter]}` : 'Journal updated', next.goal, 'success'); playSfx('bell'); }
    };
    const show = (i: number): void => {
      const line = step.lines[i];
      if (!line) return finish();
      const say = line.say ?? [{ label: 'Go on.' }];
      this.ui.showScene({
        speaker: line.who, text: typeof line.text === 'function' ? line.text(origin) : line.text,
        choices: say.map((c) => ({ label: c.label, pick: () => {
          if ('end' in c && c.end) end = c.end;
          const reply = 'reply' in c ? c.reply : undefined;
          if (reply) this.ui.showScene({ speaker: line.who, text: reply, choices: [{ label: 'Continue', pick: () => show(i + 1) }] });
          else show(i + 1);
        } })),
      });
    };
    show(0);
  }

  /** Put the next goal on the map and in the corner. */
  syncStory(): void {
    const s = this.store.story, step = currentStep(s);
    this.world.storySpot = step && !step.who ? { x: step.at.x, z: step.at.z, r: step.at.r ?? 5, label: step.act ?? step.goal } : null;
    this.world.setActiveStory(step?.who ?? null, step?.goal ?? null);
    this.world.port.joHere = s.step >= STEPS.length - 1 && !!s.origin;
    this.goal.style.display = step ? 'block' : 'none';
    if (step) this.goal.innerHTML = `<small>${CHAPTERS[step.chapter]}</small>${step.goal}`;
  }

  // ---------- Prompts and conversations ----------
  /** Handles a harbour prompt. Returns false when it is not one of ours. */
  interact(id: string, target?: string): boolean {
    if (id === 'story') { this.playStep(); return true; }
    if (id === 'boat') {
      if (this.game.active) this.stopFishing();
      const r = this.world.useBoat();
      if (r === 'on') this.store.toast('At the helm', 'W and S for throttle, A and D to steer, Shift for full speed. Stop and press F to fish. E to step off.', 'info');
      this.syncBoat();
      return true;
    }
    if (id === 'port_spot') {
      if (target === 'hire') { this.tab = 'boats'; this.ui.open('Port'); } else this.ferry(target === 'ferryback' ? 'island' : 'city');
      return true;
    }
    if (id === 'port_fish') { this.startFishing(); return true; }
    return false;
  }

  /** Choices inside conversations that lead to the port. */
  choice(action: string): boolean {
    if (action === 'port_work' || action === 'port_market' || action === 'port_boats') {
      this.tab = action.slice(5) as typeof this.tab;
      this.ui.close();
      this.ui.open('Port');
      return true;
    }
    if (action === 'ferry') { this.ui.close(); this.ferry('city'); return true; }
    if (action === 'story') { this.playStep(); return true; }
    return false;
  }

  private ferry(from: 'city' | 'island'): void {
    if (this.world.crime.wanted.stars > 0) return this.store.toast('Sol', 'Not with half the police force behind you, friend.', 'warning');
    const onAccount = from === 'city' && currentStep(this.store.story)?.id === 'bram'; // Captain Varga is paying
    if (from === 'city' && !onAccount && !this.store.payFerry()) return;
    this.store.toast('All aboard', `${from === 'island' ? 'The way back is free.' : onAccount ? 'On the Captain\'s account.' : `-$${FERRY_FARE}.`} Drag to look around, or press E to skip the crossing.`, 'info');
    this.world.takeFerry(from);
  }

  // ---------- Fishing ----------
  private canFish(): boolean {
    const w = this.world, at = w.playerAt(), m = w.port.mode;
    if (m === 'helm') return Math.abs(w.port.mine?.v ?? 9) < 1.4 && at.z > 262;
    return m === 'ashore' && !!w.port.spot(at.x, at.z)?.id.startsWith('fish');
  }

  private startFishing(): void {
    if (this.game.active) return;
    if (!this.store.port.rod) return this.store.toast('Fishing', 'You need a rod. Rosa sells them under the red roof at the port.', 'warning');
    if (this.store.fishCount() >= this.store.holdSize()) return this.store.toast('No room', 'Your cool box is full. Sell your catch at Rosa\'s market.', 'warning');
    const at = this.world.playerAt();
    this.game.cast(waterAt(at.x, at.z, this.world.port.mode === 'helm'), this.store.clockTime, this.store.myBoat === 'trawler' && this.world.port.mode === 'helm' ? 0.6 : 1);
    this.world.setFishing(true);
    playSfx('reel');
  }

  private stopFishing(): void {
    this.game.stop();
    this.world.setFishing(false);
    this.hud.style.display = 'none';
  }

  private drawFishing(): void {
    const g = this.game, bite = g.phase === 'bite';
    this.hud.style.display = 'block';
    this.hud.className = `fish-hud${bite ? ' bite' : ''}`;
    const text = g.phase === 'waiting' ? 'Waiting for a bite. Do not touch F yet.' : bite ? 'Now! Press F!' : g.tension > 0.85 ? 'Let go! The line is about to snap' : g.tension < 0.3 ? 'Hold F to reel in' : 'Good. Keep the line in the green';
    this.hud.innerHTML = `<b>${text}</b>${g.phase === 'reeling' ? `<div class="fish-line"><i></i><em style="left:${Math.min(100, g.tension * 100)}%"></em></div><div class="fish-near"><i style="width:${Math.min(100, g.gained * 100)}%"></i></div>` : ''}<small>Move or press E to pack up</small>`;
  }

  // ---------- Every frame ----------
  tick(dt: number): void {
    const w = this.world, f = w.isKeyDown('KeyF'), press = f && !this.wasF, m = w.port.mode;
    this.wasF = f;
    if (this.game.active) {
      if (this.ui.busy() || !this.canFish() || ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'].some((k) => w.isKeyDown(k))) return this.stopFishing();
      const was = this.game.phase, now = this.game.tick(dt, f);
      if (now === 'bite' && was === 'waiting') playSfx('bell');
      w.port.setDip(now === 'waiting' ? 0 : now === 'bite' ? 1 : 0.45 + this.game.tension * 0.4);
      if (now === 'landed') { const { fish, kg } = this.game; this.stopFishing(); if (fish) this.store.landFish(fish, kg); }
      else if (now === 'lost') { this.stopFishing(); this.store.toast('It got away', this.game.why, 'warning'); }
      else this.drawFishing();
    } else if (press && !this.ui.busy() && !w.isBusy() && !this.jobHere() && this.canFish()) this.startFishing();

    const run = this.store.job;
    if (run?.id === 'port_night' && run.legIdx > 0 && m === 'helm') {
      const at = w.playerAt(), d = w.port.launchDist(at.x, at.z);
      if (d < 55) { this.store.caughtAtSea(); playSfx('siren'); this.near = false; }
      else if (d < 130 && !this.near) { this.near = true; this.store.toast('Patrol launch close by', 'Turn away and put some water between you.', 'warning'); }
      else if (d > 170) this.near = false;
    }
    this.shownMs += dt;
    if (this.shownMs >= 1) {
      this.shownMs = 0;
      this.store.tickPort(m === 'helm', m === 'helm' && this.store.myBoat === 'sail' && Math.abs(w.port.mine?.v ?? 0) > 2);
      this.syncBoat();
    }
  }

  private jobHere(): boolean {
    const leg = this.store.currentLeg(), at = this.world.playerAt();
    return !!leg && leg.hold > 0 && Math.hypot(leg.x - at.x, leg.z - at.z) < 3.4;
  }
}
