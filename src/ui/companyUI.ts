import { playSfx } from '../systems/audio';
import { BUSINESSES, EMPLOYEE_ROLES, OWN_IDEAS, defOf } from '../systems/catalogs';
import {
  FORMS, GUESTS, LOAN_SEC, TITLES, TRUST_NEEDED, fitoutSec, offerFor, openMeeting, plain, siteOf, speak, startCosts,
  type Deal, type LegalForm, type Meeting, type MeetingKind, type MeetingState, type Plan,
} from '../systems/company';
import { forecast, getBusinessValuation, getUpgradeCost } from '../systems/economy';
import type { GameStore } from '../systems/gameStore';
import type { BusinessDef, BusinessEvalResult, OwnedBusiness, PricingTier } from '../systems/types';
import type { CityWorld } from '../world/cityWorld';
import { DISTRICT_NAME, type District } from '../systems/cityPlan';
import { blockMap } from './blockMap';
import type { SceneNode } from './justiceFlow';

export interface CompanyHost {
  showScene: (n: SceneNode | null) => void;
  busy: () => boolean;
  close: () => void;
  redraw: () => void;
  open: (tab: 'Businesses' | 'Employees') => void;
  readonly showing: string | null;
}
type Btn = [label: string, on: () => void, cls?: string, off?: boolean];

const usd = (n: number): string => `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
const min = (perSec: number): string => `${usd(perSec * 60)}`;
const clock = (s: number): string => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
const safe = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const roleName = (id: string): string => (EMPLOYEE_ROLES.find((r) => r.id === id)?.title ?? id).toLowerCase();

/** Your companies: the diary, the books, the business plan for a new one, and every meeting. */
export class CompanyUI {
  /** A business plan being written. It only becomes real when it is signed. */
  private plan: (Plan & { def: BusinessDef }) | null = null;
  private inMeeting = false;

  constructor(private ui: CompanyHost, private store: GameStore, private world: CityWorld) {}

  /** Once a second: countdowns move without rebuilding the panel under your hands. */
  tick(): void {
    if (this.ui.showing !== 'Businesses') return;
    const stage = Object.values(this.store.state.businesses).map((b) => b.co?.stage ?? '').join() + this.store.board.diary.map((m) => m.id).join();
    if (stage !== this.drawn && !['co-name', 'co-trade'].includes(document.activeElement?.id ?? '')) { this.ui.redraw(); return; }
    document.querySelectorAll<HTMLElement>('[data-diary]').forEach((el) => { const m = this.store.board.diary.find((q) => q.id === Number(el.dataset.diary)); if (m) el.textContent = clock(m.left); });
    document.querySelectorAll<HTMLElement>('[data-fit]').forEach((el) => { el.textContent = clock(this.store.state.businesses[el.dataset.fit!]?.co?.left ?? 0); });
    const evals = this.store.getMetrics().businessEvals;
    document.querySelectorAll<HTMLElement>('[data-books]').forEach((el) => { const id = el.dataset.books!, b = this.store.state.businesses[id]; if (b && evals[id]) el.innerHTML = this.books(b, evals[id]); });
  }
  private drawn = '';

  private el(html: string, btns: Btn[] = [], cls = 'card'): HTMLElement {
    const d = document.createElement('div');
    d.className = cls;
    d.innerHTML = html;
    if (btns.length) {
      const row = document.createElement('div');
      row.className = 'co-act';
      for (const [label, on, c, off] of btns) {
        const b = document.createElement('button');
        b.className = `btn ${c ?? 'dark'}`;
        b.textContent = label;
        b.disabled = !!off;
        b.onclick = () => { on(); this.ui.redraw(); };
        row.appendChild(b);
      }
      d.appendChild(row);
    }
    return d;
  }

  render(body: HTMLElement): void {
    const st = this.store;
    this.drawn = Object.values(st.state.businesses).map((b) => b.co?.stage ?? '').join() + st.board.diary.map((m) => m.id).join();
    if (this.plan) return this.renderPlan(body, this.plan);
    const owned = Object.values(st.state.businesses).filter((b) => defOf(b.id)), evals = st.getMetrics().businessEvals;
    if (owned.length) {
      body.append(this.el('<h3 class="co-h">Diary</h3>', [], ''));
      if (!st.board.diary.length) body.append(this.el('<div class="uw-b">No meetings booked. People will ring when they want something, or you can ask for a meeting yourself.</div>'));
      for (const m of st.board.diary) this.renderInvite(body, m);
      body.append(this.el('<h3 class="co-h">What you own</h3>', [], ''));
      for (const b of owned) this.renderOwned(body, defOf(b.id)!, b, evals[b.id]);
    }
    body.append(this.el(`<h3 class="co-h">${owned.length ? 'Open something new' : 'Open your first business'}</h3><div class="uw-b">Pick what it is. You choose the name, the block and the money. Open as many as you like, even two of the same.</div>`, [], ''));
    const grid = document.createElement('div');
    grid.className = 'co-pick co-types';
    const draft = (d: BusinessDef, own = false): void => { this.plan = { def: d, name: '', form: 'ltd', site: '', loan: 0, rate: 0, invest: 0, share: 0, ...(own ? { trade: '' } : {}) }; this.ui.redraw(); document.querySelector('.panel-body')?.scrollTo(0, 0); };
    for (const d of [...BUSINESSES].sort((a, b) => a.foundCost - b.foundCost)) {
      const n = owned.filter((b) => defOf(b.id) === d).length, b = document.createElement('button');
      b.innerHTML = `<b>${d.name}${n ? ` <i>(you have ${n})</i>` : ''}</b><span>${d.description}</span><em>from ${usd(startCosts(d, 'sole', 'side').total + startCosts(d, 'sole', 'side').team)}</em>`;
      b.onclick = () => draft(d);
      grid.append(b);
    }
    const mine = document.createElement('button');
    mine.innerHTML = '<b>Something else</b><span>A dog hotel, a cheese shop, a school for ghosts. You say what it is.</span><em>from $2,000</em>';
    mine.onclick = () => draft(OWN_IDEAS[0], true);
    grid.append(mine);
    body.append(grid);
  }

  // ---------- The diary ----------
  private renderInvite(body: HTMLElement, m: Meeting): void {
    const g = GUESTS[m.kind], mgr = this.store.state.employees.some((e) => e.businessId === m.biz && e.roleId === 'manager'), cost = this.store.prepCost(m);
    body.append(this.el(
      `<div class="co-top"><div><div class="uw-t">${TITLES[m.kind]}: ${safe(this.store.bizName(m.biz))}</div><div class="uw-b">${g.name} · ${g.role}</div>${m.prep ? `<div class="uw-b co-tip">${g.cares}</div>` : ''}</div><div class="co-num" data-diary="${m.id}">${clock(m.left)}</div></div>`,
      [
        ['Go to the meeting', () => this.attend(m), 'gold'],
        ...(m.prep ? [] : [[`Prepare (${usd(cost)})`, () => this.store.prepareFor(m)] as Btn]),
        ...(mgr && m.kind !== 'buyout' ? [['Send your manager', () => this.delegate(m)] as Btn] : []),
      ]));
  }

  // ---------- A business you own ----------
  private books(b: OwnedBusiness, ev: BusinessEvalResult): string {
    const row = (n: string, v: number, sign = -1): string => (Math.abs(v) < 0.005 ? '' : `<span>${n}</span><b>${sign < 0 ? '-' : ''}${min(v)}</b>`);
    return `${row('Sales', ev.grossRevenuePerSec - ev.contractPerSec, 1)}${row('Contracts', ev.contractPerSec, 1)}${row('Stock', ev.cogsPerSec)}${row('Rent and bills', ev.overheadPerSec)}${row('Wages', ev.wagesPerSec)}${row('Tax', ev.taxPerSec)}${row('Loan', ev.loanPerSec)}${row('Investor', ev.investorPerSec)}<span class="sum">Profit a minute</span><b class="sum ${ev.netProfitPerSec < 0 ? 'bad' : 'ok'}">${min(ev.netProfitPerSec)}</b>`
      + `<span class="co-bars">${([['Reputation', b.reputation], ['Morale', b.staffMorale], ['Stock', b.supplyPct]] as const).map(([n, v]) => `<i><em>${n} ${Math.round(v)}%</em><u><s style="width:${v}%;background:${v < 30 ? '#ff6a5a' : v < 55 ? '#ffb347' : '#5ad18a'}"></s></u></i>`).join('')}</span>`;
  }

  private renderOwned(body: HTMLElement, d: BusinessDef, b: OwnedBusiness, ev: BusinessEvalResult): void {
    const st = this.store, co = b.co, stage = co?.stage ?? 'open', miss = st.missingRoles(b.id), team = st.teamCost(b.id);
    const about = co ? `${safe(co.trade || d.name)} · ${FORMS[co.form].name} · ${siteOf(co.site).name}${DISTRICT_NAME[siteOf(co.site).area as District] ? `, ${DISTRICT_NAME[siteOf(co.site).area as District]}` : ''}${co.share ? ` · ${Math.round(co.share * 100)}% belongs to Marsh Capital` : ''}` : d.name;
    const need = miss.map((q) => `${q.count} ${roleName(q.roleId)}${q.count > 1 ? 's' : ''}`).join(', ');
    const hire: Btn[] = miss.length ? [[`Hire the team (${usd(team)})`, () => st.hireTeam(b.id), 'emerald']] : [];
    if (stage !== 'open') {
      body.append(this.el(`<div class="co-top"><div><div class="uw-t">${safe(st.bizName(b.id))}</div><div class="uw-b">${about}</div></div><div class="co-num">${stage === 'fitout' ? `<span data-fit="${b.id}">${clock(co!.left)}</span>` : 'Nearly open'}</div></div>
        <ol class="co-steps"><li class="done">Registered</li><li class="${stage === 'fitout' ? 'now' : 'done'}">Builders</li><li class="${miss.length ? (stage === 'staffing' ? 'now' : '') : 'done'}">Team</li><li class="${stage === 'staffing' && !miss.length ? 'now' : ''}">Inspection</li><li>Open</li></ol>
        <div class="uw-b">${miss.length ? `Still to hire: ${need}.` : stage === 'fitout' ? 'Your team is ready. Waiting for the builders.' : 'The inspector is looking round.'}</div>`, hire));
      return;
    }
    const contracts = (co?.contracts ?? []).map((c) => `${c.who}, ${min(c.perSec)} a minute, ${clock(c.left)} left`).join('. ');
    const card = this.el(`<div class="co-top"><div><div class="uw-t">${safe(st.bizName(b.id))} <span class="co-lv">Level ${b.level}</span></div><div class="uw-b">${about}</div></div></div>
      <div class="co-books" data-books="${b.id}">${this.books(b, ev)}</div>
      ${miss.length ? `<div class="uw-k">Short of staff: ${need}.</div>` : ''}${contracts ? `<div class="uw-b">Contract: ${contracts}.</div>` : ''}${co?.loan ? `<div class="uw-b">Still owed to the bank: ${usd(co.loan)}.</div>` : ''}`, [
      ...hire,
      [b.level >= d.maxLevel ? 'Fully expanded' : `Expand (${usd(getUpgradeCost(d, b.level))})`, () => st.upgradeBusiness(b.id), 'dark', b.level >= d.maxLevel],
      ['Restock', () => st.restockBusiness(b.id), 'dark', b.supplyPct > 99],
      [`Auto-restock: ${b.autoRestock ? 'on' : 'off'}`, () => st.toggleAutoRestock(b.id)],
    ]);
    const pick = <T extends string>(label: string, opts: [T | '', string][], on: (v: T) => void, val: T | '' = ''): void => {
      const s = document.createElement('select');
      s.className = 'text-input';
      s.setAttribute('aria-label', label);
      for (const [v, n] of opts) { const o = document.createElement('option'); o.value = v; o.textContent = n; o.selected = v === val; s.appendChild(o); }
      s.onchange = () => { if (s.value) on(s.value as T); };
      card.querySelector('.co-act')!.appendChild(s);
    };
    pick<PricingTier>('Prices', [['value', 'Prices: low'], ['standard', 'Prices: normal'], ['premium', 'Prices: high']], (v) => st.setBusinessPricing(b.id, v), b.pricingTier);
    pick<MeetingKind>('Ask for a meeting', [['', 'Ask for a meeting...'], ['team', 'With your staff'], ['supplier', 'With the supplier'], ['client', 'With a client'], ['landlord', 'With the landlord'], ['review', 'With your accountant']], (v) => st.askForMeeting(b.id, v));
    body.append(card);
  }

  // ---------- The business plan ----------
  private renderPlan(body: HTMLElement, p: Plan & { def: BusinessDef }): void {
    const st = this.store, d = p.def, own = p.trade !== undefined, c = startCosts(d, p.form, p.site || 'side'), got = p.loan + p.invest, whole = c.total + c.team, today = Math.max(0, c.total - got), mine = Math.max(0, whole - got), have = st.state.cash + st.state.bankBalance;
    const owe = (p.loan * (1 + p.rate)) / LOAN_SEC, f = forecast(d, p.form, p.site || 'side', { payPerSec: owe, share: p.share });
    const field = (id: string, value: string, hint: string, on: (v: string) => void): HTMLInputElement => {
      const q = document.createElement('input');
      q.id = id; q.className = 'text-input'; q.maxLength = 28; q.value = value; q.placeholder = hint; q.autocomplete = 'off';
      q.oninput = () => { on(q.value); go(); };
      q.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') q.blur(); };
      return q;
    };
    const go = (): void => { const b = body.querySelector<HTMLButtonElement>('[data-sign]'); if (b) { const w = this.lacks(p); b.disabled = !!w || have < today; b.textContent = w || (today ? `Sign and start (${usd(today)} today)` : 'Sign and start'); } };
    const head = this.el(own ? '<div class="uw-t">Your own idea</div><label class="co-l" for="co-trade">What is it?</label>' : `<div class="uw-t">${d.name}</div><div class="uw-b">${d.description}</div>`);
    if (own) head.append(field('co-trade', p.trade ?? '', 'Dog hotel, cheese shop, anything', (v) => { p.trade = v; }));
    head.append(this.el('<label class="co-l" for="co-name">What will you call it?</label>', [], ''));
    const name = field('co-name', p.name, 'The name over the door', (v) => { p.name = v; });
    head.append(name);
    body.append(head);
    const choices = <K extends string>(title: string, list: [K, string, string, string][], cur: K, on: (k: K) => void): void => {
      const box = this.el(`<div class="co-l">${title}</div>`), row = document.createElement('div');
      row.className = 'co-pick';
      for (const [k, n, blurb, price] of list) {
        const b = document.createElement('button');
        b.className = k === cur ? 'on' : '';
        b.setAttribute('aria-pressed', String(k === cur));
        b.innerHTML = `<b>${n}</b><span>${blurb}</span><em>${price}</em>`;
        b.onclick = () => { on(k); this.dropFunding(p); this.ui.redraw(); };
        row.append(b);
      }
      box.append(row);
      body.append(box);
    };
    choices<LegalForm>('What kind of company?', (Object.keys(FORMS) as LegalForm[]).map((k) => [k, FORMS[k].name, FORMS[k].blurb, `${usd(startCosts(d, k, p.site).legal)} to register`]), p.form, (k) => { p.form = k; });
    if (own) choices<string>('What does it work like?', OWN_IDEAS.map((q) => [q.id, q.name, q.description, `${usd(q.foundCost)} to build`]), d.id, (k) => { p.def = OWN_IDEAS.find((q) => q.id === k)!; });
    // Where: any block in the city
    const place = p.site ? siteOf(p.site, d.id) : null, worth = (id: string): number => { const q = siteOf(id, d.id); return Math.max(0, Math.min(1, (q.demand - 0.75) / 0.65)); };
    const where = this.el(`<div class="co-l">Where?</div>${place ? `<div class="uw-t">${place.name}, ${DISTRICT_NAME[place.area as District]}</div><div class="uw-b">${place.blurb}</div>
      <div class="co-books">${`<span>Customers</span><b>${place.demand >= 1 ? '+' : ''}${Math.round((place.demand - 1) * 100)}%</b><span>Rent a minute</span><b>${usd(d.rentPerMin * place.rent)}</b><span>Deposit</span><b>${usd(c.deposit)}</b>`}</div>` : '<div class="uw-b">Click any block. Brighter blocks bring more customers for this kind of business.</div>'}`);
    where.append(blockMap({ picked: p.site, taken: st.takenBlocks(), you: this.world.playerAt(), suits: (q) => worth(q.id), on: (q) => { p.site = q.id; this.dropFunding(p); this.ui.redraw(); } }));
    body.append(where);
    const staff = d.roleSlots.filter((q) => q.required).map((q) => `${q.minCount} ${roleName(q.roleId)}${q.minCount > 1 ? 's' : ''}`).join(', ');
    const line = (n: string, v: string, cls = ''): string => `<span class="${cls}">${n}</span><b class="${cls}">${v}</b>`;
    const refused = (k: MeetingKind): number => Math.ceil(st.board.refused[k] ?? 0);
    body.append(this.el(`<div class="co-two"><div><div class="co-l">What it costs to open</div><div class="co-books">${line('Builders and equipment', usd(c.fitout))}${line('Deposit', usd(c.deposit))}${line('Registration', usd(c.legal))}${line('Hiring your first team', usd(c.team))}${p.loan ? line(`Bank loan at ${Math.round(p.rate * 100)}%`, `-${usd(p.loan)}`) : ''}${p.invest ? line(`Marsh Capital for ${Math.round(p.share * 100)}%`, `-${usd(p.invest)}`) : ''}${line('From your own pocket', usd(mine), `sum ${have < mine ? 'bad' : ''}`)}</div><div class="uw-b">You have ${usd(have)}. ${today ? `${usd(today)} is due when you sign.` : 'Their money covers everything due when you sign.'} The team is ${staff}, and you pay them when you hire them.${have >= today && have < mine ? ' You can sign now, but you could not afford the team yet.' : ''}</div></div>
      <div><div class="co-l">A normal minute, if it goes to plan</div><div class="co-books">${line('Sales', min(f.grossRevenuePerSec))}${line('Stock', `-${min(f.cogsPerSec)}`)}${line('Rent and bills', `-${min(f.overheadPerSec)}`)}${line('Wages', `-${min(f.wagesPerSec)}`)}${line('Tax', `-${min(f.taxPerSec)}`)}${owe ? line('Loan', `-${min(f.loanPerSec)}`) : ''}${p.share ? line('Investor', `-${min(f.investorPerSec)}`) : ''}${line('Profit', min(f.netProfitPerSec), `sum ${f.netProfitPerSec < 0 ? 'bad' : 'ok'}`)}</div><div class="uw-b">The builders need about ${fitoutSec(d)} seconds before you can open.${f.demandPerMin > f.operatingCapacityPerMin ? ' More people will turn up here than the smallest team can serve, so hire extra when you can.' : ''}</div></div></div>`, [
      ['Sign', () => { const w = this.lacks(p); if (w) { st.toast('Not yet', w, 'warning'); return; } if (st.startCompany(d.id, p).success) { this.plan = null; playSfx('coin'); document.querySelector('.panel-body')?.scrollTo(0, 0); } }, 'emerald sign', have < today],
      ...(p.loan || p.invest ? [['Start again without their money', () => this.dropFunding(p)] as Btn] : [
        [refused('loan') ? `Bank: try again in ${refused('loan')}s` : 'Meet the bank', () => this.fund('loan', p), 'gold', refused('loan') > 0] as Btn,
        [p.form !== 'ltd' ? 'Investors need a limited company' : refused('investor') ? `Investor: try again in ${refused('investor')}s` : 'Meet an investor', () => this.fund('investor', p), 'gold', p.form !== 'ltd' || refused('investor') > 0] as Btn,
      ]),
      ['Back', () => { this.plan = null; }],
    ]));
    body.querySelector('.btn.sign')?.setAttribute('data-sign', '');
    go();
  }
  /** What is still missing from the plan. */
  private lacks(p: Plan): string {
    return p.trade !== undefined && !plain(p.trade) ? 'Say what it is first' : !plain(p.name) ? 'Give it a name first' : !p.site ? 'Pick a block first' : '';
  }
  /** An offer was for one particular plan. Change the plan and it no longer stands. */
  private dropFunding(p: Plan): void {
    if (p.loan || p.invest) this.store.toast('Offer withdrawn', 'They agreed to the old plan, not this one.', 'info');
    p.loan = p.rate = p.invest = p.share = 0;
  }

  // ---------- Meetings ----------
  private free(): boolean {
    const w = this.world;
    if (w.crime.wanted.stars > 0) this.store.toast('Not now', 'You cannot bring half the police force to a meeting.', 'warning');
    else if (w.isBusy() || w.isJailed() || w.crime.mission || this.store.job || w.getMinimapState().flying || w.getMinimapState().afloat) this.store.toast('Not now', 'Finish what you are doing first.', 'warning');
    else return true;
    return false;
  }

  /** Bank or investor, before the company exists. */
  private fund(kind: 'loan' | 'investor', p: Plan & { def: BusinessDef }): void {
    const w = this.lacks(p);
    if (w) { this.store.toast('They will ask', `${w}. Nobody lends money to a blank page.`, 'warning'); return; }
    if (!this.free()) return;
    const c = startCosts(p.def, p.form, p.site), total = c.total + c.team, m = openMeeting(kind, this.store.meetingFacts(null, total, p.name.trim() || p.def.name));
    this.enter(m, () => {
      const g = GUESTS[kind], asks = kind === 'loan' ? [0.4, 0.6, 0.8] : [0.3, 0.5, 0.7];
      this.say(g.name, `${kind === 'loan' ? 'Come in, sit down. I have your plan here.' : 'You have ten minutes. I have been told I look bored, so do not read anything into it.'} It says ${usd(total)}. How much of that do you want from me?`, asks.map((a) => ({
        label: `${usd(total * a)}. ${['A little help.', 'About half, near enough.', 'Most of it.'][asks.indexOf(a)]}`, pick: () => this.round(m, () => this.close(m, p.def, null, a, (deal) => {
          if (deal.type === 'loan') { p.loan = deal.amount; p.rate = deal.rate; }
          if (deal.type === 'invest') { p.invest = deal.amount; p.share = deal.share; }
        }, null)),
      })), m);
    });
  }

  /** Something in the diary. */
  private attend(inv: Meeting): void {
    const def = defOf(inv.biz), biz = this.store.state.businesses[inv.biz];
    if (!def || !biz || !this.free()) return;
    const m = openMeeting(inv.kind, this.store.meetingFacts(inv.biz), inv.prep);
    this.store.board.diary = this.store.board.diary.filter((q) => q.id !== inv.id); // it cannot run out while you are sitting in it
    this.enter(m, () => this.round(m, () => this.close(m, def, biz, 0, (deal) => this.store.settle(inv.biz, deal), inv)));
  }

  /** A manager gets you an ordinary result, without you in the room. */
  private delegate(inv: Meeting): void {
    const def = defOf(inv.biz), biz = this.store.state.businesses[inv.biz];
    if (!def || !biz) return;
    const m = openMeeting(inv.kind, this.store.meetingFacts(inv.biz), inv.prep);
    m.trust = Math.round(44 + Math.random() * 18 + (inv.prep ? 6 : 0));
    const o = offerFor(m, def, biz);
    this.store.meetingOver(inv, inv.kind, o.deal.type !== 'none');
    if (o.deal.type === 'none') this.store.toast('Your manager is back', 'No deal this time. They were polite about it.', 'info');
    else this.store.settle(inv.biz, o.deal);
  }

  private enter(m: MeetingState, then: () => void): void {
    this.inMeeting = true;
    this.ui.close();
    playSfx('click');
    this.world.enterStage('boardroom', TITLES[m.kind].toUpperCase(), () => {
      this.world.boardGuest(GUESTS[m.kind].seat, this.store.clockTime);
      then();
    });
  }
  get active(): boolean { return this.inMeeting; }

  private say(speaker: string, text: string, choices: SceneNode['choices'], m: MeetingState): void {
    const t = m.trust;
    this.ui.showScene({ speaker, text, choices, html: `<div class="jm"><span>${GUESTS[m.kind].name.split(' ')[0]}</span><i><b style="width:${t}%;background:${t >= 65 ? '#5ad18a' : t >= TRUST_NEEDED ? '#ffb347' : '#ff5a4a'}"></b></i><span>${t >= 65 ? 'On your side' : t >= TRUST_NEEDED ? 'Listening' : 'Not convinced'}</span></div>` });
  }

  private round(m: MeetingState, done: () => void): void {
    const q = m.rounds[m.at], g = GUESTS[m.kind];
    if (!q) return done();
    this.world.stageShot(m.at === 1 ? 'table' : 'guest');
    this.say(g.name, q.ask, q.answers.map((a, i) => ({ label: a.label, pick: () => {
      const r = speak(m, i);
      this.world.stageShot(r.score > 5 ? 'guest' : 'you');
      playSfx(r.score > 5 ? 'bell' : 'click');
      this.say(g.name, r.reply, [{ label: 'Go on.', pick: () => this.round(m, done) }], m);
    } })), m);
  }

  private close(m: MeetingState, def: BusinessDef, biz: OwnedBusiness | null, ask: number, take: (d: Deal) => void, inv: Meeting | null): void {
    const g = GUESTS[m.kind], o = offerFor(m, def, biz, ask, getBusinessValuation(def, biz?.level ?? 1)), none = o.deal.type === 'none';
    const leave = (agreed: boolean): void => {
      this.ui.showScene(null);
      this.store.meetingOver(inv, m.kind, agreed);
      if (agreed) { take(o.deal); playSfx('coin'); }
      this.world.endStage(true, () => { this.inMeeting = false; if (!inv) { this.ui.open('Businesses'); document.querySelector('.co-two')?.scrollIntoView({ block: 'center' }); } });
    };
    this.world.stageShot('wide');
    const forced = o.deal.type === 'rent' && o.deal.factor > 1;
    this.say(g.name, `${o.says}${o.terms ? ` ${o.terms}` : ''}`, none ? [{ label: o.yes, pick: () => leave(false) }] : [
      { label: o.yes, pick: () => leave(true) },
      ...(forced ? [] : [{ label: m.kind === 'team' ? 'Not this week.' : m.kind === 'buyout' ? 'It is not for sale after all.' : 'No, thank you.', pick: () => leave(false) }]),
    ], m);
  }
}
