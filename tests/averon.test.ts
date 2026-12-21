import { describe, expect, it } from 'vitest';
import { computeBuyTotal, computeMaxSharesForBudget, computeSellProceeds } from '../src/systems/catalogs';
import { GameStore } from '../src/systems/gameStore';

describe('AVERON Standalone Core Economy, Staffing & ASX', () => {
  it('starts a new player with $1,000 Cash, $0 Bank, and $1,000 Net Worth', () => {
    const store = new GameStore();
    store.resetSave();
    const m = store.getMetrics();
    expect(store.state.cash).toBe(1000);
    expect(store.state.bankBalance).toBe(0);
    expect(m.netWorth).toBe(1000);
    expect(m.rankName).toBe('Entrepreneur');
  });

  it('enforces manager-only businesses earn $0 revenue and lose money', () => {
    const store = new GameStore();
    store.resetSave();
    store.state.cash = 5000;
    expect(store.foundBusiness('corner_coffee_kiosk').success).toBe(true);
    expect(store.hireEmployee('manager').success).toBe(true);

    const m = store.getMetrics();
    const ev = m.businessEvals.corner_coffee_kiosk;
    expect(ev.operationalCount).toBe(0);
    expect(ev.grossRevenuePerSec).toBe(0);
    expect(ev.netProfitPerSec).toBeLessThan(0);

    // Cash must strictly move in exact agreement with negative ProfitPerSec
    const beforeCash = store.state.cash;
    store.tickEconomySecond();
    expect(store.state.cash).toBeLessThan(beforeCash);
  });

  it('generates positive profit when operational staff are assigned', () => {
    const store = new GameStore();
    store.resetSave();
    store.state.cash = 5000;
    store.foundBusiness('corner_coffee_kiosk');
    store.hireEmployee('cashier');
    store.hireEmployee('chef');

    const m = store.getMetrics();
    const ev = m.businessEvals.corner_coffee_kiosk;
    expect(ev.operationalCount).toBe(2);
    expect(ev.grossRevenuePerSec).toBeGreaterThan(0);
    expect(ev.netProfitPerSec).toBeGreaterThan(0);

    const beforeCash = store.state.cash;
    store.tickEconomySecond();
    expect(store.state.cash).toBeGreaterThan(beforeCash);
  });

  it('computes exact cent-rounded 0.5% fees and max shares for a custom $ budget with remainder', () => {
    const buy = computeBuyTotal(100, 10);
    expect(buy.fee).toBe(5);
    expect(buy.total).toBe(1005);

    const sell = computeSellProceeds(100, 10);
    expect(sell.fee).toBe(5);
    expect(sell.net).toBe(995);

    const bud = computeMaxSharesForBudget(100, 550);
    expect(bud.shares).toBe(5);
    expect(bud.fee).toBe(2.5);
    expect(bud.totalCost).toBe(502.5);
    expect(bud.remainder).toBe(47.5);
  });

  it('credits stock sale proceeds directly to Cash on Hand and updates Net Worth live on price rises', () => {
    const store = new GameStore();
    store.resetSave();
    store.stocks.BREW.price = 50;

    // Buy by $220 budget at $50 -> 4 shares ($201.00 incl $1.00 fee), remainder $19.00
    const res = store.buyStockByBudget('BREW', 220);
    expect(res.success).toBe(true);
    expect(res.remainder).toBe(19);
    expect(store.state.stockPortfolio.positions.BREW.shares).toBe(4);
    expect(store.state.cash).toBe(799);

    // Stock rises from $50 -> $75 => 4 shares = $300 => Net Worth = $799 + $300 = $1,099
    store.stocks.BREW.price = 75;
    expect(store.getMetrics().netWorth).toBe(1099);

    // Sell all 4 shares at $75 -> proceeds $298.50 credited directly to Cash on Hand!
    const sellRes = store.sellStock('BREW', 4);
    expect(sellRes.success).toBe(true);
    expect(store.state.cash).toBe(1097.5);
    expect(store.state.bankBalance).toBe(0);
    expect(store.getMetrics().netWorth).toBe(1098);
  });
});

describe('AVERON city life: venues & consequences', () => {
  const fresh = () => {
    const s = new GameStore();
    s.resetSave();
    s.state.cash = 5000;
    s.state.life = undefined;
    return s;
  };

  it('buying food raises hunger and costs money', () => {
    const s = fresh();
    s.life.hunger = 30;
    const r = s.buyVenueItem('bella_cucina', 'pizza');
    expect(r.success).toBe(true);
    expect(s.life.hunger).toBeGreaterThan(30);
    expect(s.state.cash).toBeLessThan(5000);
  });

  it('drinks raise tipsy, and the bartender cuts you off at high tipsiness', () => {
    const s = fresh();
    s.buyVenueItem('gilded_lion', 'whisky');
    expect(s.life.tipsy).toBeGreaterThan(0);
    s.life.tipsy = 90;
    const cash = s.state.cash;
    expect(s.buyVenueItem('gilded_lion', 'whisky').success).toBe(false);
    expect(s.state.cash).toBe(cash);
  });

  it('being drunk and hungry lowers the income multiplier', () => {
    const s = fresh();
    const good = s.getWellbeingMultiplier();
    s.life.tipsy = 60;
    s.life.hunger = 5;
    expect(s.getWellbeingMultiplier()).toBeLessThan(good);
  });

  it('blackout costs cash and health', () => {
    const s = fresh();
    s.life.tipsy = 120;
    const before = s.state.cash;
    const ev = s.tickLife({ driving: false, speedKmh: 0 });
    expect(ev.some((e) => e.type === 'blackout')).toBe(true);
    expect(s.state.cash).toBeLessThan(before);
    expect(s.life.health).toBeLessThan(100);
  });

  it('drink driving triggers a police stop; complying three times impounds the car', () => {
    const s = fresh();
    let stops = 0;
    for (let i = 0; i < 4000 && stops < 1; i++) {
      s.life.policeCooldownSec = 0;
      s.life.tipsy = 80;
      if (s.tickLife({ driving: true, speedKmh: 30 }).some((e) => e.type === 'police_stop')) stops++;
    }
    expect(stops).toBe(1);
    s.life.licensePoints = 0;
    for (let i = 0; i < 3; i++) s.policeComply();
    expect(s.life.impoundSec).toBeGreaterThan(0);
    expect(s.life.totalFines).toBeGreaterThan(0);
  });

  it('a drunk driver who complies is arrested and can pay bail', () => {
    const s = fresh();
    s.life.tipsy = 90;
    expect(s.policeComply().arrested).toBe(true);
    s.arrest('drink driving');
    expect(s.life.jailSec).toBeGreaterThan(0);
    expect(s.life.arrests).toBe(1);
    const cash = s.state.cash;
    expect(s.payBail()).toBe(true);
    expect(s.life.jailSec).toBe(0);
    expect(s.state.cash).toBeLessThan(cash);
  });

  it('escaping a chase costs a fine and points; sentences count down to release', () => {
    const s = fresh();
    s.startWanted();
    expect(s.life.wantedSec).toBe(30);
    s.escapeChase();
    expect(s.life.licensePoints).toBe(2);
    s.arrest('chase');
    s.life.jailSec = 2;
    expect(s.tickLife({ driving: false, speedKmh: 0 }).some((e) => e.type === 'released')).toBe(false);
    expect(s.tickLife({ driving: false, speedKmh: 0 }).some((e) => e.type === 'released')).toBe(true);
  });

  it('social actions cost money and are refused when too drunk', () => {
    const s = fresh();
    expect(s.socialAction({ cost: 60, mood: 14, tipsy: 8, label: 'Round' })).toBe(true);
    expect(s.state.cash).toBe(4940);
    s.life.tipsy = 90;
    expect(s.socialAction({ cost: 60, tipsy: 8, label: 'Round' })).toBe(false);
    expect(s.state.cash).toBe(4940);
  });

  it('crashes damage the car and hurt you, bumps do not', () => {
    const s = fresh();
    expect(s.applyImpact(15).severity).toBe('none');
    expect(s.getCarHealth()).toBe(100);
    const r = s.applyImpact(90);
    expect(r.severity).not.toBe('none');
    expect(s.getCarHealth()).toBeLessThan(70);
    expect(s.life.health).toBeLessThan(100);
    expect(s.life.crashes).toBe(1);
  });

  it('repairs cost money and insurance cuts the bill; wrecks need a rebuild', () => {
    const s = fresh();
    s.life.carHealth = 50;
    const full = s.getRepairCost();
    s.life.insured = true;
    expect(s.getRepairCost()).toBeLessThan(full);
    const before = s.state.cash;
    expect(s.repairCar()).toBe(true);
    expect(s.getCarHealth()).toBe(100);
    expect(s.state.cash).toBeLessThan(before);
    s.life.carHealth = 0;
    expect(s.isCarWrecked()).toBe(true);
  });

  it('paramedics heal, lawyers settle lawsuits, ignored lawsuits end in a court judgement', () => {
    const s = fresh();
    s.life.health = 20;
    s.medicalTreatment('first_aid');
    expect(s.life.health).toBe(35);
    expect(s.medicalTreatment('hospital')).toBe(true);
    expect(s.life.health).toBeGreaterThanOrEqual(75);
    s.life.lawsuit = { amount: 1000, reason: 'test', sec: 150, lawyer: false };
    expect(s.hireLawyerForSuit()).toBe(true);
    expect(s.life.lawsuit).toBeUndefined();
    s.life.lawsuit = { amount: 1000, reason: 'test', sec: 2, lawyer: false };
    const cash = s.state.cash;
    s.tickLife({ driving: false, speedKmh: 0 });
    const ev = s.tickLife({ driving: false, speedKmh: 0 });
    expect(ev.some((e) => e.type === 'lawsuit_judgement')).toBe(true);
    expect(s.state.cash).toBeLessThan(cash);
  });

  it('a lawyer halves a prison sentence', () => {
    const s = fresh();
    s.arrest('test');
    const before = s.life.jailSec ?? 0;
    expect(s.lawyerForArrest()).toBe(true);
    expect(s.life.jailSec).toBe(Math.ceil(before / 2));
  });
});
