import { SEASON_DAYS, dateWord, dayOf, seasonOf, yearOf } from '../systems/seasons';
import { condition } from '../systems/roads';
import { playSfx } from '../systems/audio';
import {
  CANDIDATES, DECISIONS, DEPOSIT, DISTRICTS, FARES, LEVERS, QUESTIONS, TAX_RATES, VOTERS, budget, giveMomentum, judgeAnswer, poll, presidentName, rally, runners,
  type DistrictId, type Lever, type Policy, type Question,
} from '../systems/civics';
import type { GameStore } from '../systems/gameStore';
import { METRO, cityHallDoor } from '../systems/services';
import type { CityWorld } from '../world/cityWorld';
import type { SceneNode } from './justiceFlow';

export interface CivicHost { showScene: (n: SceneNode | null) => void; busy: () => boolean; close: () => void; redraw: () => void }
type Tab = 'city' | 'election' | 'office';

const clock = (s: number): string => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
const pct = (n: number): string => `${Math.round(n * 100)}%`;

/** City panel, polling station, rallies, the TV debate, results night and the president's desk. */
export class CivicUI {
  tab: Tab = 'city';
  private rallied = new Map<DistrictId, number>();
  private decided = -1;
  active = false;

  constructor(private ui: CivicHost, private store: GameStore, private world: CityWorld) {}

  private get c() { return this.store.civics; }
  private say(speaker: string, text: string, choices: SceneNode['choices'], html = ''): void { this.ui.showScene({ speaker, text, choices, html }); }
  private atHall(): boolean { return this.world.getInteriorInfo()?.kind === 'cityhall'; }

  // ---------- Panel ----------
  render(body: HTMLElement): void {
    const c = this.c;
    const card = (html: string, btns: [string, () => void, boolean?, string?][] = []): void => {
      const d = document.createElement('div');
      d.className = 'card card-row';
      d.innerHTML = `<div style="flex:1;min-width:240px">${html}</div>`;
      for (const [l, on, off, cls] of btns) {
        const b = document.createElement('button');
        b.className = cls ?? 'btn';
        b.textContent = l;
        b.disabled = !!off;
        b.onclick = () => { on(); this.ui.redraw(); };
        d.appendChild(b);
      }
      body.appendChild(d);
    };
    const t = (a: string, b: string, k = ''): string => `<div class="uw-t">${a}</div><div class="uw-b">${b}</div>${k ? `<div class="uw-k">${k}</div>` : ''}`;
    const nav = document.createElement('div');
    nav.className = 'uw-nav';
    const tabs: [Tab, string][] = [['city', 'The city'], ['election', 'Election'], ...(c.president === 'you' ? [['office', 'Your presidency'] as [Tab, string]] : [])];
    if (!tabs.some(([k]) => k === this.tab)) this.tab = 'city';
    for (const [k, l] of tabs) { const b = document.createElement('button'); b.className = k === this.tab ? 'on' : ''; b.textContent = l; b.onclick = () => { this.tab = k; this.ui.redraw(); }; nav.appendChild(b); }
    body.appendChild(nav);
    const bar = (l: string, v: number): string => `<div class="cv"><span>${l}</span><i><b style="width:${Math.round(v)}%;background:${v > 60 ? '#5ad18a' : v > 35 ? '#ffb347' : '#ff5a4a'}"></b></i><em>${Math.round(v)}</em></div>`;

    if (this.tab === 'city') {
      card(`${t(`President: ${presidentName(c.president)}`, c.phase === 'term' ? `Term ${c.term}. Next campaign in ${clock(c.t)}.` : c.phase === 'campaign' ? `Election ${c.term}: polls open in ${clock(c.t)}.` : `Voting now. Polls close in ${clock(c.t)}.`)}${bar('Approval', c.approval)}${bar('Economy', c.economy)}${bar('Safety', c.safety)}${bar('Public mood', c.mood)}`);
      { const d = this.store.life.day ?? 0, s = seasonOf(d), left = SEASON_DAYS - dayOf(d), f = s.feast;
        card(`${t(`${dateWord(d)}, year ${yearOf(d)}`, `<b>The good:</b> ${s.up}<br><b>The bad:</b> ${s.down}`, left ? `${f.name} is ${left === 1 ? 'tomorrow' : `in ${left} days`}. ${f.text}` : `Today is ${f.name}. ${f.text}`)}`); }
      card(t('Your household bills', c.bills > 0 ? `$${c.bills.toLocaleString()} owing for power, water and council charge.` : 'All paid. The next one comes at midnight.'), [['Pay', () => this.store.payBills(), c.bills <= 0, 'btn gold']]);
      { const r = this.store.roads, told = r.holes.filter((h) => h.told >= 0).length, out = r.sites.filter(Boolean).length;
        card(`${bar('Roads', condition(r))}${t('The state of the roads', `${r.holes.length} potholes, ${told} booked in for repair. ${out ? `${out} ${out === 1 ? 'crew is' : 'crews are'} out now.` : 'No crews out just now.'}`, `Report one by standing next to it. You have reported ${r.reported}. More spending on transport means more crews.`)}`); }
      card(t('Law of the land', (Object.keys(LEVERS) as Lever[]).map((k) => `${LEVERS[k].label}: <b>${LEVERS[k].steps[c.policy[k]]}</b>`).join(' · '), 'These change with every president.'));
      for (const n of this.store.state.newsFeed.slice(0, 6)) card(t(n.headline, n.summary, ''));
    } else if (this.tab === 'election') this.renderElection(card, t);
    else this.renderOffice(card, t);
  }

  private renderElection(card: (h: string, b?: [string, () => void, boolean?, string?][]) => void, t: (a: string, b: string, k?: string) => string): void {
    const c = this.c;
    const hall = (): void => { const d = cityHallDoor(); this.world.setGps({ x: d.x, z: d.z + 2, label: 'City Hall' }); this.ui.close(); };
    if (c.phase === 'term') {
      card(t(`${presidentName(c.president)} ${c.president === 'you' ? 'are' : 'is'} in office`, `The next campaign starts in ${clock(c.t)}.`));
      if (c.last) {
        const total = Object.values(c.last.votes).reduce((a, b) => a + b, 0);
        card(`${t(`Last result (election ${c.last.term})`, `Won by ${c.last.margin.toLocaleString()} votes.`)}${this.bars(Object.fromEntries(Object.entries(c.last.votes).map(([k, v]) => [k, v / total])), true)}`);
      }
      return;
    }
    const p = poll(c, this.store.record);
    if (c.phase === 'vote') card(t(c.voted ? 'You have voted' : 'Polls are open', c.voted ? `For ${c.voted === 'you' ? 'yourself' : presidentName(c.voted)}. Results when the clock runs out.` : 'Go to City Hall and use the polling station inside.', `Closes in ${clock(c.t)}`), c.voted ? [] : [['Set GPS', hall]]);
    card(`${t('Latest poll', `${c.phase === 'campaign' ? `Voting starts in ${clock(c.t)}. ` : ''}Polls are never exactly right.`)}${this.bars(p)}`);
    if (!c.running && c.phase === 'campaign') card(t('Run for president yourself', `A $${DEPOSIT.toLocaleString()} deposit puts you on the ballot. Each arrest costs you votes${this.store.record > 0.15 ? ', and yours are already public' : ''}.`), [['Stand for election', () => { this.store.runForPresident(); }, false, 'btn gold']]);
    if (c.running) {
      this.levers(card, t, c.plan, c.phase === 'campaign');
      if (c.phase === 'campaign') {
        card(t('TV adverts', 'Your face on every screen. Helps a little everywhere.'), [['Buy ($2,000)', () => this.store.buyAds()]]);
        for (const d of DISTRICTS) {
          const cool = (this.rallied.get(d) ?? 0) - Date.now();
          card(t(`Rally: ${VOTERS[d].name}`, `${VOTERS[d].size.toLocaleString()} voters who want ${VOTERS[d].wants}.`), [[cool > 0 ? `Rested in ${Math.ceil(cool / 1000)}s` : 'Hold a rally', () => this.rally(d), cool > 0]]);
        }
      }
    } else for (const k of CANDIDATES) {
      card(`${t(`<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${k.color};margin-right:7px"></span>${k.name}, ${k.party}`, k.bio, (Object.keys(LEVERS) as Lever[]).map((q) => `${LEVERS[q].label}: ${LEVERS[q].steps[k.plan[q]]}`).join(' · '))}`, c.phase === 'campaign' ? [['Donate $1,000', () => this.store.donate(k.id)]] : []);
    }
  }

  private bars(p: Record<string, number>, final = false): string {
    const list = Object.entries(p).sort((a, b) => b[1] - a[1]);
    return list.map(([id, v]) => { const r = [...CANDIDATES, { id: 'you', name: 'You', color: '#ff7f8f' }].find((q) => q.id === id)!; return `<div class="cv"><span>${r.name}</span><i><b style="width:${pct(v)};background:${r.color}"></b></i><em>${final ? (v * 100).toFixed(1) + '%' : pct(v)}</em></div>`; }).join('');
  }

  private levers(card: (h: string, b?: [string, () => void, boolean?, string?][]) => void, t: (a: string, b: string, k?: string) => string, p: Policy, on: boolean): void {
    const b = budget(p);
    card(t(this.c.phase === 'term' ? 'Policy' : 'Your platform', `Budget balance: <b style="color:${b < 0 ? '#ff8d7a' : '#5ad18a'}">${b > 0 ? '+' : ''}${b}</b>. ${b < 0 ? 'Promises nobody is paying for. Voters and the economy both notice.' : 'It adds up.'}`));
    for (const k of Object.keys(LEVERS) as Lever[]) card(t(`${LEVERS[k].label}: ${LEVERS[k].steps[p[k]]}`, LEVERS[k].note), [['Less', () => this.store.setLever(k, p[k] - 1), !on || p[k] <= 0, 'btn dark'], ['More', () => this.store.setLever(k, p[k] + 1), !on || p[k] >= 4, 'btn dark']]);
  }

  private renderOffice(card: (h: string, b?: [string, () => void, boolean?, string?][]) => void, t: (a: string, b: string, k?: string) => string): void {
    const c = this.c;
    if (!this.atHall()) {
      card(t('The president\'s desk is at City Hall', 'Go in to sign laws and deal with the day\'s crisis.'), [['Set GPS', () => { const d = cityHallDoor(); this.world.setGps({ x: d.x, z: d.z + 2, label: 'City Hall' }); this.ui.close(); }]]);
      return;
    }
    const wait = c.changedAt < 1;
    card(t('Sign a law', wait ? 'You have signed one today. Parliament sits again after midnight.' : 'One change a day.'));
    this.levers(card, t, c.policy, !wait);
    card(t('Red folder', this.decided === c.days ? 'Nothing else is on fire today.' : 'Something needs a decision from you.'), [['Open it', () => this.redFolder(), this.decided === c.days, 'btn gold']]);
  }

  // ---------- Scenes ----------
  private redFolder(): void {
    const c = this.c;
    this.decided = c.days;
    const d = DECISIONS[(c.days * 5 + c.term) % DECISIONS.length];
    this.say('Chief of staff', d.text, d.options.map((o, i) => ({ label: `${o.label}.`, pick: () => {
      const s = this.store.decide(d, i);
      this.say('Chief of staff', s, [{ label: 'Next.', pick: () => this.ui.showScene(null) }]);
    } })));
  }

  private rally(d: DistrictId): void {
    this.rallied.set(d, Date.now() + 60000);
    const mine = QUESTIONS.slice().sort((a, b) => VOTERS[d].care[b.lever] - VOTERS[d].care[a.lever]);
    const q = mine[Math.random() < 0.6 ? 0 : 1];
    playSfx('cheer');
    this.question(`Voter in ${VOTERS[d].name}`, q, d, (v) => {
      rally(this.c, d, 0.08 + v);
      this.store.save();
      this.say(`Rally in ${VOTERS[d].name}`, v > 0.18 ? 'The square roars. People are filming it.' : v > 0 ? 'Polite applause, and a few handshakes on the way out.' : 'Somebody boos. Then several people boo.', [{ label: 'Thank you, goodnight.', pick: () => this.ui.showScene(null) }]);
      playSfx(v > 0 ? 'cheer' : 'error');
    });
  }

  private question(who: string, q: Question, d: DistrictId, then: (v: number) => void): void {
    this.say(who, q.ask, ([0, 1, 2] as const).map((i) => ({ label: q.good[i], pick: () => then(judgeAnswer(this.c, d, q, i)) })), `<div class="jm-tag">Your platform on this: ${LEVERS[q.lever].steps[this.c.plan[q.lever]]}. ${VOTERS[d].name} wants ${VOTERS[d].wants}.</div>`);
  }

  /** Live on TV against the other four. */
  debate(): void {
    this.active = true;
    this.ui.showScene(null);
    this.world.enterStage('debate', 'THE GREAT DEBATE', () => {
      const ds = [...DISTRICTS].sort(() => Math.random() - 0.5).slice(0, 3);
      const qs = [...QUESTIONS].sort(() => Math.random() - 0.5).slice(0, 3);
      let total = 0;
      const next = (i: number): void => {
        if (i >= 3) {
          giveMomentum(this.c, 'you', total * 0.7);
          this.store.save();
          this.world.stageShot('wide');
          playSfx('cheer');
          this.say('Moderator', total > 0.5 ? 'And that is our time. The snap poll has a clear winner tonight, and it is the outsider in the middle.' : total > 0.1 ? 'That is our time. A solid night for the independent.' : 'That is our time. The independent may want to check what they promised last week.', [{ label: 'Shake hands and leave.', pick: () => { this.active = false; this.ui.showScene(null); this.world.endStage(true); } }]);
          return;
        }
        this.world.stageShot('you');
        this.question(`From the audience, ${VOTERS[ds[i]].name}`, qs[i], ds[i], (v) => {
          total += v;
          this.world.stageShot(v > 0.1 ? 'audience' : 'rivals');
          const rival = CANDIDATES[(i + this.c.term) % CANDIDATES.length];
          this.say(v > 0.1 ? 'The hall' : rival.name, v > 0.18 ? 'Applause breaks out before you finish the sentence.' : v > 0.1 ? 'Nods along the front row.' : `"With respect, that is not what your own leaflet says."`, [{ label: 'Continue', pick: () => next(i + 1) }]);
          if (v > 0.1) playSfx('cheer');
        });
      };
      this.world.stageShot('wide');
      this.say('Moderator', 'Good evening, AVERON. Five candidates, three questions, one microphone. Our independent goes first.', [{ label: 'Good evening.', pick: () => next(0) }]);
    });
  }

  ballot(): void {
    const c = this.c;
    if (c.phase !== 'vote') return this.store.toast('Polling station', c.phase === 'campaign' ? `Closed. Polls open in ${clock(c.t)}.` : 'Closed until the next election.', 'info');
    if (c.voted) return this.store.toast('Polling station', 'You have already voted. Democracy is strict about that.', 'info');
    this.say('Ballot paper', 'Mark one box. Fold it. Nobody will ever know.', [
      ...runners(c).map((r) => ({ label: `${r.name}, ${r.party}`, pick: () => { this.store.vote(r.id); this.ui.showScene(null); } })),
      { label: 'Come back later.', pick: () => this.ui.showScene(null) },
    ]);
  }

  /** Results come in one district at a time. */
  results(): void {
    const r = this.c.last;
    if (!r) return;
    const total = Object.values(r.votes).reduce((a, b) => a + b, 0);
    const shares = Object.fromEntries(Object.entries(r.votes).map(([k, v]) => [k, v / total]));
    let n = 0;
    const row = (): string => `<div class="dist">${DISTRICTS.map((d, i) => { const w = runners({ ...this.c, running: true }).find((q) => q.id === r.districts[d])!; return `<span style="background:${i < n ? w.color : 'rgba(255,255,255,.1)'}">${VOTERS[d].name}${i < n ? `<b>${w.name}</b>` : ''}</span>`; }).join('')}</div>`;
    const step = (): void => {
      if (n < DISTRICTS.length) {
        n++;
        playSfx('click');
        this.say('Results night', 'The districts are calling in.', [], row());
        window.setTimeout(step, 750);
        return;
      }
      playSfx('cheer');
      this.world.services.celebrate(45);
      this.say('Results night', r.winner === 'you' ? `It is official. You are the president of AVERON, by ${r.margin.toLocaleString()} votes. Your desk is waiting at City Hall.` : `${presidentName(r.winner)} wins by ${r.margin.toLocaleString()} votes. Business tax moves to ${Math.round(TAX_RATES[this.c.policy.tax] * 100)}%.`, [{ label: 'Look up. They are starting the fireworks.', pick: () => this.ui.showScene(null) }], row() + this.bars(shares, true));
    };
    step();
  }

  // ---------- Metro ----------
  renderMetro(body: HTMLElement): void {
    const at = this.world.metroStop();
    const fare = FARES[this.c.policy.transit];
    const head = document.createElement('div');
    head.className = 'uw-b';
    head.textContent = `You are at ${at?.name ?? 'street level'}. A ride costs ${fare ? `$${fare}` : 'nothing, thanks to the president'}.`;
    body.appendChild(head);
    const ms = this.world.getMinimapState();
    for (const m of METRO) {
      if (m.id === at?.id) continue;
      const d = document.createElement('div');
      d.className = 'card card-row';
      d.innerHTML = `<div><div class="uw-t">${m.name}</div><div class="uw-b">${(Math.hypot(m.x - ms.playerX, m.z - ms.playerZ) / 1000).toFixed(1)} km</div></div>`;
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = 'Ride';
      b.disabled = !at || this.world.crime.wanted.stars > 0;
      b.onclick = () => {
        if (fare && !this.store.payFor(fare, 'Metro')) return;
        this.ui.close();
        playSfx('bell');
        this.world.rideMetro(m);
      };
      d.appendChild(b);
      body.appendChild(d);
    }
  }
}
