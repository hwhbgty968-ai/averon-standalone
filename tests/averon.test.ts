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
