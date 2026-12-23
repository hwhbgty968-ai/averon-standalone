import { tradeAt } from './seasons';
import { HOME_UPGRADES } from './places';
import { defOf, typeOf, EMPLOYEE_ROLES, HOUSING, RANKS, roundCent } from './catalogs';
import { siteOf, type LegalForm, type SiteId } from './company';
import type {
  BusinessDef,
  BusinessEvalResult,
  EconomyMetrics,
  HiredEmployee,
  OwnedBusiness,
  PlayerState,
} from './types';

export const CORPORATE_TAX_RATE = 0.16;
export const MANAGER_EFFICIENCY_BONUS = 0.12;
export const MIN_OPERATIONAL_FOR_MANAGER = 2;

export function getEffectiveSalary(roleId: string, skillLevel: number): number {
  const def = EMPLOYEE_ROLES.find((r) => r.id === roleId);
  if (!def) return 0;
  return roundCent(def.salaryPerSec * (1 + (skillLevel - 1) * 0.25));
}

export function getUpgradeCost(def: BusinessDef, level: number): number {
  return Math.round(def.upgradeCostBase * Math.pow(def.upgradeCostMult, level - 1));
}

export function getBusinessValuation(def: BusinessDef, level: number): number {
  return Math.round(def.baseValuation * Math.pow(1.42, level - 1));
}

export function getTimeOfDayFactor(clockTime: number): number {
  const t = ((clockTime % 24) + 24) % 24;
  if (t >= 11 && t <= 14) return 1.15;
  if (t >= 17 && t <= 21) return 1.12;
  if (t >= 7 && t < 11) return 0.96;
  if (t > 14 && t < 17) return 0.94;
  return 0.72;
}

export function evaluateBusiness(
  def: BusinessDef,
  biz: OwnedBusiness,
  allEmployees: HiredEmployee[],
  opts: { clockTime: number; marketIndex: number; eventMult: number; playerSat: number; assignedWagesPerSec: number }
): BusinessEvalResult {
  const roleCounts: Record<string, number> = {};
  const roleSkillSum: Record<string, number> = {};
  let assignedTotal = 0;
  let operationalCount = 0;
  let managerCount = 0;

  for (const emp of allEmployees) {
    if (emp.businessId === biz.id) {
      assignedTotal += 1;
      roleCounts[emp.roleId] = (roleCounts[emp.roleId] ?? 0) + 1;
      roleSkillSum[emp.roleId] = (roleSkillSum[emp.roleId] ?? 0) + emp.skillLevel;
      if (emp.roleId === 'manager') managerCount += 1;
      else operationalCount += 1;
    }
  }

  const moraleFactor = 0.65 + (Math.max(0, Math.min(100, biz.staffMorale)) / 100) * 0.35;
  const missingRequired: string[] = [];
  let cleanerMissing = false;
  let stockRoleMissing = false;
  let missingCoreCount = 0;
  let rawCapacityPerMin = 0;

  for (const slot of def.roleSlots) {
    const have = roleCounts[slot.roleId] ?? 0;
    const effective = have; // unlimited staff: every hire adds capacity
    if (effective > 0) {
      const avgSkill = (roleSkillSum[slot.roleId] ?? have) / have;
      const skillMult = 1 + (avgSkill - 1) * 0.15;
      rawCapacityPerMin += effective * slot.capacityProvided * skillMult * moraleFactor;
    }
    if (slot.required && have < slot.minCount) {
      missingRequired.push(slot.roleId);
      if (slot.roleId === 'cleaner') cleanerMissing = true;
      else if (slot.roleId === 'assistant' || slot.roleId === 'delivery_worker') {
        stockRoleMissing = true;
        missingCoreCount += 1;
      } else {
        missingCoreCount += 1;
      }
    }
  }

  // Strict Prompt 4 rule: 0 operational staff => 0 capacity (Managers NEVER fill operational slots!)
  let capacityPenalty = 1.0;
  if (operationalCount === 0) {
    rawCapacityPerMin = 0;
    capacityPenalty = 0;
  } else if (missingCoreCount > 0) {
    capacityPenalty = Math.max(0.08, Math.pow(0.22, missingCoreCount));
  }
  if (stockRoleMissing && operationalCount > 0) capacityPenalty *= 0.65;

  const activeManagers = Math.min(1, managerCount);
  const managerBonusActive = activeManagers >= 1 && operationalCount >= MIN_OPERATIONAL_FOR_MANAGER;
  const managerMult = managerBonusActive ? 1 + MANAGER_EFFICIENCY_BONUS : operationalCount >= 4 ? 0.9 : 1.0;

  const supplyAvail = biz.supplyPct <= 0 ? 0 : biz.supplyPct < 15 ? biz.supplyPct / 15 : 1.0;
  const facilityScale = 1 + (biz.level - 1) * 0.18;
  const operatingCapacityPerMin = rawCapacityPerMin * capacityPenalty * managerMult * facilityScale * supplyAvail;

  let priceMult = 1.0;
  let tierDemandMult = 1.0;
  if (biz.pricingTier === 'value') {
    priceMult = 0.88;
    tierDemandMult = 1.18;
  } else if (biz.pricingTier === 'premium') {
    priceMult = 1.20;
    tierDemandMult = biz.reputation >= 65 ? 0.90 : 0.65;
  }

  const effectiveSat = Math.max(0, Math.min(100, opts.playerSat - (cleanerMissing ? 22 : 0)));
  const repFactor = 0.55 + (Math.max(0, Math.min(100, biz.reputation)) / 100) * 0.70;
  const satFactor = 0.65 + (effectiveSat / 100) * 0.55;
  const todFactor = getTimeOfDayFactor(opts.clockTime);
  const demandScale = Math.pow(def.revPerLevelMult, biz.level - 1);
  const co = biz.co, site = co ? siteOf(co.site, def.id) : null, open = !co || co.stage === 'open';
  const demandPerMin =
    (open ? 1 : 0) *
    (site?.demand ?? 1) *
    def.baseDemandPerMin *
    demandScale *
    repFactor *
    satFactor *
    tierDemandMult *
    todFactor *
    opts.marketIndex *
    opts.eventMult;

  const salesPerMin = Math.min(demandPerMin, operatingCapacityPerMin);
  const unitPrice = def.unitPrice * priceMult;
  // Contract work only pays while there is a full team to do it
  const contractPerSec = open && missingCoreCount === 0 && operationalCount > 0 ? (co?.contracts ?? []).reduce((a, c) => a + c.perSec, 0) : 0;
  const grossRevPerSec = (salesPerMin * unitPrice) / 60 + contractPerSec;
  const cogsPerSec = ((salesPerMin * def.unitPrice) / 60 + contractPerSec) * def.cogsRate * (co?.goods ?? 1);

  const salesRatio = salesPerMin / Math.max(1, def.baseDemandPerMin * demandScale);
  const supplyBurnPerMin = Math.min(18, Math.max(0, salesRatio * 5.2 * (stockRoleMissing ? 1.4 : 1.0)));

  const levelOverhead = 1 + (biz.level - 1) * 0.22;
  const overheadPerSec = (open ? 1 : 0) * ((def.rentPerMin * (site?.rent ?? 1) * (co?.rent ?? 1) + def.utilitiesPerMin + def.maintenancePerMin) * levelOverhead) / 60;
  const wagesPerSec = opts.assignedWagesPerSec;

  const preTax = grossRevPerSec - (cogsPerSec + overheadPerSec + wagesPerSec);
  const taxPerSec = preTax > 0 ? preTax * CORPORATE_TAX_RATE : 0;
  const loanPerSec = co && open && co.loan > 0 ? co.payPerSec : 0;
  const investorPerSec = Math.max(0, preTax - taxPerSec - loanPerSec) * (co?.share ?? 0);
  const totalExpensesPerSec = cogsPerSec + overheadPerSec + wagesPerSec + taxPerSec + loanPerSec + investorPerSec;
  const netProfitPerSec = grossRevPerSec - totalExpensesPerSec;

  return {
    assignedTotal,
    operationalCount,
    activeManagers,
    managerBonusActive,
    missingRequiredRoles: missingRequired,
    demandPerMin: roundCent(demandPerMin),
    operatingCapacityPerMin: roundCent(operatingCapacityPerMin),
    salesPerMin: roundCent(salesPerMin),
    supplyBurnPerMin: roundCent(supplyBurnPerMin),
    grossRevenuePerSec: roundCent(grossRevPerSec),
    cogsPerSec: roundCent(cogsPerSec),
    overheadPerSec: roundCent(overheadPerSec),
    wagesPerSec: roundCent(wagesPerSec),
    taxPerSec: roundCent(taxPerSec),
    contractPerSec: roundCent(contractPerSec),
    loanPerSec: roundCent(loanPerSec),
    investorPerSec: roundCent(investorPerSec),
    totalExpensesPerSec: roundCent(totalExpensesPerSec),
    netProfitPerSec: roundCent(netProfitPerSec),
  };
}

/** A normal day with the smallest team that can open, for the business plan. */
export function forecast(def: BusinessDef, form: LegalForm, site: SiteId, finance = { payPerSec: 0, share: 0 }): BusinessEvalResult {
  const team: HiredEmployee[] = def.roleSlots.filter((q) => q.required).flatMap((q) => Array.from({ length: q.minCount }, (_, i) => ({ uid: `${q.roleId}${i}`, name: '', roleId: q.roleId, skillLevel: 1, businessId: def.id, unpaidCycles: 0 })));
  const biz: OwnedBusiness = {
    id: def.id, level: 1, totalEarned: 0, supplyPct: 100, reputation: 60, pricingTier: 'standard', staffMorale: 80, autoRestock: false,
    co: { name: '', form, site, stage: 'open', left: 0, loan: finance.payPerSec > 0 ? 1 : 0, payPerSec: finance.payPerSec, share: finance.share, goods: 1, rent: 1, contracts: [] },
  };
  return evaluateBusiness(def, biz, team, { clockTime: 9, marketIndex: 1, eventMult: 1, playerSat: 60, assignedWagesPerSec: team.reduce((a, e) => a + getEffectiveSalary(e.roleId, 1), 0) });
}

export function computeMetrics(
  state: PlayerState,
  stockPortfolioValue: number,
  clockTime: number,
  marketIndex: number,
  eventMult: number,
  custom = 1
): EconomyMetrics {
  let payrollPerSec = 0;
  let unassignedPayroll = 0;
  let empSat = 0;
  const wagesByBiz: Record<string, number> = {};

  for (const emp of state.employees) {
    // Nobody is paid until the doors open
    const waiting = (state.businesses[emp.businessId ?? '']?.co?.stage ?? 'open') !== 'open';
    const sal = waiting ? 0 : getEffectiveSalary(emp.roleId, emp.skillLevel);
    payrollPerSec += sal;
    if (emp.businessId && state.businesses[emp.businessId]) {
      wagesByBiz[emp.businessId] = (wagesByBiz[emp.businessId] ?? 0) + sal;
      const role = EMPLOYEE_ROLES.find((r) => r.id === emp.roleId);
      if (role) empSat += role.satisfactionBonus;
    } else {
      unassignedPayroll += sal;
    }
  }

  const customerSatisfaction = Math.max(0, Math.min(100, Math.round(52 + Math.min(35, empSat))));

  let revenuePerSec = 0;
  let expensePerSec = 0;
  let businessValuation = 0;
  const businessEvals: Record<string, BusinessEvalResult> = {};

  // Two of the same thing in one district share the same customers
  const crowd: Record<string, number> = {};
  const patch = (id: string, biz: OwnedBusiness): string => `${typeOf(id)}|${biz.co ? siteOf(biz.co.site).area : ''}`;
  for (const [id, biz] of Object.entries(state.businesses)) if (biz.co) crowd[patch(id, biz)] = (crowd[patch(id, biz)] ?? 0) + 1;

  for (const [id, biz] of Object.entries(state.businesses)) {
    const def = defOf(id);
    if (!def) continue;
    const ev = evaluateBusiness(def, biz, state.employees, {
      clockTime,
      marketIndex,
      eventMult: eventMult * custom * tradeAt(state.life?.day ?? 0, def.industry) * Math.pow(0.88, Math.max(0, (crowd[patch(id, biz)] ?? 1) - 1)),
      playerSat: customerSatisfaction,
      assignedWagesPerSec: wagesByBiz[id] ?? 0,
    });
    businessEvals[id] = ev;
    revenuePerSec += ev.grossRevenuePerSec;
    expensePerSec += ev.totalExpensesPerSec;
    businessValuation += getBusinessValuation(def, biz.level) - Math.round(biz.co?.loan ?? 0);
  }

  expensePerSec += unassignedPayroll;
  const profitPerSec = roundCent(revenuePerSec - expensePerSec);

  let assetValuation = 0;
  for (const [homeId, owned] of Object.entries(state.housing.ownedHomes)) {
    if (!owned) continue;
    const hDef = HOUSING.find((h) => h.id === homeId);
    if (hDef) {
      assetValuation += hDef.valuation;
      const lvl = state.life?.homeUpgrades?.[homeId] ?? 0;
      for (let i = 0; i < lvl; i++) assetValuation += Math.round(hDef.valuation * HOME_UPGRADES[i].pct * 0.7);
    }
  }

  // Exact calculated Net Worth: Cash + Bank + Live Stock Portfolio + Business Valuations + Owned Homes
  const netWorth = Math.round(state.cash + state.bankBalance + stockPortfolioValue + businessValuation + assetValuation - (state.life?.taxOwed ?? 0));

  let currentRank = RANKS[0];
  let nextRank: (typeof RANKS)[number] | null = null;
  for (let i = 0; i < RANKS.length; i++) {
    if (netWorth >= RANKS[i].minNetWorth) {
      currentRank = RANKS[i];
      nextRank = RANKS[i + 1] ?? null;
    }
  }

  return {
    revenuePerSec: roundCent(revenuePerSec),
    expensePerSec: roundCent(expensePerSec),
    payrollPerSec: roundCent(payrollPerSec),
    profitPerSec,
    businessValuation,
    assetValuation,
    stockPortfolioValue: roundCent(stockPortfolioValue),
    netWorth,
    rankName: currentRank.name,
    nextRankName: nextRank ? nextRank.name : null,
    nextRankMinNetWorth: nextRank ? nextRank.minNetWorth : null,
    customerSatisfaction,
    businessEvals,
  };
}

export function formatCurrency(amount: number): string {
  if (!Number.isFinite(amount)) return '$0';
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 10_000) return `${sign}$${(abs / 1e3).toFixed(2)}K`;
  return `${sign}$${Math.round(abs).toLocaleString('en-US')}`;
}

export function formatRate(rate: number): string {
  const sign = rate >= 0 ? '+' : '-';
  const abs = Math.abs(rate);
  if (abs < 1000) {
    return `${sign}$${abs.toFixed(1)}/s`;
  }
  return `${sign}$${(abs / 1000).toFixed(2)}K/s`;
}
