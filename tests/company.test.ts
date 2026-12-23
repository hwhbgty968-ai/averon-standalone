import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BUSINESSES } from '../src/systems/catalogs';
import { GUESTS, SITES, TRUST_NEEDED, fitoutSec, newBoard, nextKind, offerFor, openMeeting, roundsFor, speak, startCosts, type Facts, type MeetingKind, type Plan } from '../src/systems/company';
import { forecast } from '../src/systems/economy';
import { GameStore } from '../src/systems/gameStore';

const KIOSK = 'corner_coffee_kiosk', kiosk = BUSINESSES.find((b) => b.id === KIOSK)!;
const KINDS = Object.keys(GUESTS) as MeetingKind[];
const plan = (p: Partial<Plan> = {}): Plan => ({ name: 'Night Owl', form: 'ltd', site: 'high', loan: 0, rate: 0, invest: 0, share: 0, ...p });
const facts = (f: Partial<Facts> = {}): Facts => ({ name: 'Night Owl', form: 'ltd', margin: 0.2, profit: 2, sales: 10, rep: 60, morale: 70, supply: 80, staffed: true, spare: 0.3, cash: 900, need: 1000, others: 0, record: 0, level: 1, loan: 0, ...f });
const shop = (cash = 20_000): GameStore => { const s = new GameStore(); s.resetSave(); s.state.cash = cash; return s; };
const run = (s: GameStore, sec: number): void => { for (let i = 0; i < sec; i++) s.tickEconomySecond(); };
const best = (kind: MeetingKind, f: Facts, good: boolean) => {
  const m = openMeeting(kind, f);
  while (m.rounds[m.at]) { const a = m.rounds[m.at].answers, pick = [...a].sort((x, y) => (good ? y.score - x.score : x.score - y.score))[0]; speak(m, a.indexOf(pick)); }
  return m;
};
const opened = (p: Partial<Plan> = {}): GameStore => { const s = shop(); s.startCompany(KIOSK, plan(p)); s.hireTeam(KIOSK); run(s, fitoutSec(kiosk) + 12); return s; };

beforeEach(() => { vi.restoreAllMocks(); });

describe('starting a company', () => {
  it('charges for the builders, the deposit and the paperwork, less what was borrowed', () => {
    const c = startCosts(kiosk, 'ltd', 'high');
    expect(c.total).toBe(c.fitout + c.deposit + c.legal);
    const s = shop();
    expect(s.startCompany(KIOSK, plan({ loan: 400, rate: 0.1 })).success).toBe(true);
    expect(s.state.cash).toBe(20_000 - c.total + 400);
    expect(s.state.businesses[KIOSK].co!.loan).toBe(440);
    expect(s.bizName(KIOSK)).toBe('Night Owl');
  });
  it('never leaves a new player with a shop and no way to staff it, if they borrow enough', () => {
    const s = shop(1000), c = startCosts(kiosk, 'ltd', 'high'), loan = Math.round((c.total + c.team) * 0.8);
    s.startCompany(KIOSK, plan({ loan, rate: 0.22 }));
    expect(s.state.cash).toBe(1000 - c.total + loan);
    expect(s.teamCost(KIOSK)).toBe(c.team);
    s.hireTeam(KIOSK);
    expect(s.missingRoles(KIOSK)).toEqual([]);
    // and even the worst rate can be paid out of a normal minute
    expect(forecast(kiosk, 'ltd', 'high', { payPerSec: s.state.businesses[KIOSK].co!.payPerSec, share: 0 }).netProfitPerSec).toBeGreaterThan(0);
  });
  it('keeps code out of company names', () => {
    const s = shop();
    s.startCompany(KIOSK, plan({ name: '<b onclick="x">Owl</b>' }));
    expect(s.bizName(KIOSK)).not.toMatch(/[<>"&]/);
  });
  it('says no without the money, and will not sell shares in a sole trader', () => {
    const s = shop(100);
    expect(s.startCompany(KIOSK, plan()).success).toBe(false);
    expect(s.state.cash).toBe(100);
    expect(shop().startCompany(KIOSK, plan({ form: 'sole', invest: 100, share: 0.2 })).success).toBe(false);
  });
  it('sells nothing until the builders, the team and the inspector are done', () => {
    const s = shop();
    s.startCompany(KIOSK, plan());
    run(s, fitoutSec(kiosk) + 30);
    expect(s.state.businesses[KIOSK].co!.stage).toBe('staffing');
    expect(s.getMetrics().businessEvals[KIOSK].grossRevenuePerSec).toBe(0);
    s.hireTeam(KIOSK);
    expect(s.getMetrics().profitPerSec).toBe(0); // nobody is paid, and no rent is due, before the doors open
    expect(s.missingRoles(KIOSK)).toEqual([]);
    run(s, 10);
    expect(s.state.businesses[KIOSK].co!.stage).toBe('open');
    expect(s.getMetrics().businessEvals[KIOSK].grossRevenuePerSec).toBeGreaterThan(0);
  });
  it('makes every business worth opening on every street, on its smallest team', () => {
    for (const d of BUSINESSES) for (const site of Object.keys(SITES) as (keyof typeof SITES)[]) expect(forecast(d, 'ltd', site).netProfitPerSec, `${d.id} ${site}`).toBeGreaterThan(0);
  });
  it('pays the bank down to nothing, then stops', () => {
    const s = opened({ loan: 300, rate: 0.1 }), co = s.state.businesses[KIOSK].co!;
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const before = co.loan;
    run(s, 60);
    expect(co.loan).toBeCloseTo(before - co.payPerSec * 60, 0);
    co.loan = 0.2;
    run(s, 2);
    expect(co.loan).toBe(0);
    expect(s.getMetrics().businessEvals[KIOSK].loanPerSec).toBe(0);
  });
  it('gives the investor a share of profit and never of a loss', () => {
    const s = opened({ share: 0.3 }), ev = s.getMetrics().businessEvals[KIOSK];
    if (ev.netProfitPerSec > 0) expect(ev.investorPerSec / (ev.investorPerSec + ev.netProfitPerSec)).toBeCloseTo(0.3, 1);
    s.state.businesses[KIOSK].supplyPct = 0;
    const bad = s.getMetrics().businessEvals[KIOSK];
    expect(bad.netProfitPerSec).toBeLessThan(0);
    expect(bad.investorPerSec).toBe(0);
  });
});

describe('meetings', () => {
  it('has three rounds with a good and a bad answer, whatever the figures', () => {
    for (const k of KINDS) for (const f of [facts(), facts({ margin: -0.1, profit: -1, morale: 30, rep: 80, spare: 0, loan: 200, others: 2, cash: 50, supply: 10 })]) {
      const r = roundsFor(k, f);
      expect(r).toHaveLength(3);
      for (const q of r) {
        const n = q.answers.map((a) => a.score);
        expect(q.answers).toHaveLength(3);
        expect(Math.max(...n), `${k}: ${q.ask}`).toBeGreaterThan(5);
        expect(Math.min(...n), `${k}: ${q.ask}`).toBeLessThan(5);
      }
    }
  });
  it('good answers win a better deal than bad ones', () => {
    for (const k of KINDS) {
      const hi = best(k, facts(), true), lo = best(k, facts(), false);
      expect(hi.trust, k).toBeGreaterThan(TRUST_NEEDED);
      expect(lo.trust, k).toBeLessThan(TRUST_NEEDED);
      expect(offerFor(hi, kiosk, null, 0.6).deal.type, k).not.toBe('none');
    }
    expect(offerFor(best('loan', facts(), false), kiosk, null, 0.4).deal.type).toBe('none');
  });
  it('fills the diary by itself, and people mind if you do not turn up', () => {
    const s = opened();
    run(s, 200);
    expect(s.board.diary.length).toBeGreaterThan(0);
    run(s, 300);
    expect(s.board.missed).toBeGreaterThan(0);
  });
  it('carries out what was agreed', () => {
    const s = opened(), biz = s.state.businesses[KIOSK], ev = () => s.getMetrics().businessEvals[KIOSK];
    const stock = ev().cogsPerSec, rent = ev().overheadPerSec;
    s.settle(KIOSK, { type: 'goods', factor: 0.85 });
    expect(ev().cogsPerSec).toBeLessThan(stock);
    s.settle(KIOSK, { type: 'rent', factor: 0.85 });
    expect(ev().overheadPerSec).toBeLessThan(rent);
    const sales = ev().grossRevenuePerSec;
    s.settle(KIOSK, { type: 'contract', perSec: 2, sec: 20, who: 'City Events' });
    expect(ev().grossRevenuePerSec).toBeCloseTo(sales + 2, 1);
    run(s, 25);
    expect(biz.co!.contracts).toHaveLength(0);
    biz.staffMorale = 50;
    s.settle(KIOSK, { type: 'morale', gain: 12, bonus: 50 });
    expect(biz.staffMorale).toBe(62);
    s.life.taxOwed = 100;
    s.settle(KIOSK, { type: 'tax', cut: 0.4 });
    expect(s.life.taxOwed).toBeCloseTo(60);
  });
  it('a sale pays off the bank first and takes the staff with it', () => {
    const s = opened({ loan: 300, rate: 0 }), owed = s.state.businesses[KIOSK].co!.loan, cash = s.state.cash;
    s.settle(KIOSK, { type: 'sale', price: 1000 });
    expect(s.state.businesses[KIOSK]).toBeUndefined();
    expect(s.state.employees).toHaveLength(0);
    expect(s.state.cash).toBeCloseTo(cash + Math.round(1000 - owed), 0);
  });
  it('still works for businesses from older saves', () => {
    const s = shop();
    s.foundBusiness(KIOSK); s.hireTeam(KIOSK);
    delete s.life.board;
    expect(s.board).toEqual(newBoard());
    const was = s.getMetrics().businessEvals[KIOSK];
    expect(was.grossRevenuePerSec).toBeGreaterThan(0);
    expect(KINDS).toContain(nextKind(s.state.businesses[KIOSK], was, null, 0.99));
    s.settle(KIOSK, { type: 'goods', factor: 0.9 });
    expect(s.state.businesses[KIOSK].co!.stage).toBe('open');
  });
});
