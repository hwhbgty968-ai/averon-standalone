export type QualityPreset = 'High' | 'Med' | 'Low';
export type PricingTier = 'value' | 'standard' | 'premium';
export type ToastKind = 'success' | 'info' | 'warning' | 'error';

export interface ToastMessage {
  id: number;
  title: string;
  message: string;
  kind: ToastKind;
}

export interface RoleSlotDef {
  roleId: string;
  required: boolean;
  minCount: number;
  maxCount: number;
  capacityProvided: number; // sales/min at Lv.1
}

export interface BusinessDef {
  id: string;
  name: string;
  industry: string;
  description: string;
  foundCost: number;
  baseValuation: number;
  maxLevel: number;
  upgradeCostBase: number;
  upgradeCostMult: number;
  revPerLevelMult: number;
  unitPrice: number;
  cogsRate: number;
  baseDemandPerMin: number;
  rentPerMin: number;
  utilitiesPerMin: number;
  maintenancePerMin: number;
  roleSlots: RoleSlotDef[];
}

export interface EmployeeRoleDef {
  id: string;
  title: string;
  description: string;
  hireCost: number;
  salaryPerSec: number;
  satisfactionBonus: number;
  maxSkill: number;
  trainCostBase: number;
}

export interface StockDef {
  ticker: string;
  name: string;
  sector: string;
  description: string;
  basePrice: number;
  minPrice: number;
  maxPrice: number;
  volatility: number;
  riskLabel: 'Low' | 'Moderate' | 'High';
  dividendYieldPct: number;
  baseRevenueM: number;
  baseProfitM: number;
  baseDebtM: number;
  managementRating: number;
  linkedEventIds: string[];
}

export interface StockRuntime {
  ticker: string;
  price: number;
  openPrice: number;
  prevPrice: number;
  history: number[];
  volume: number;
  orderPressure: number;
  lastRevenueM: number;
  lastProfitM: number;
  lastEarningsText: string;
}

export interface HousingDef {
  id: string;
  name: string;
  tier: string;
  description: string;
  rentPerCycle: number;
  buyPrice: number;
  canBuy: boolean;
  valuation: number;
}

export interface CareerDef {
  id: string;
  title: string;
  sector: string;
  ranks: { name: string; payPerShift: number; shiftsNeeded: number }[];
}

export interface SideHustleDef {
  id: string;
  title: string;
  description: string;
  basePay: number;
  cooldownSec: number;
}

export interface NpcDef {
  id: string;
  name: string;
  occupation: string;
  personality: string;
  bio: string;
  accentHex: string;
}

export interface WorldEventDef {
  id: string;
  name: string;
  description: string;
  multiplier: number;
  marketShift: number;
  durationSec: number;
}

export interface OwnedBusiness {
  id: string;
  level: number;
  totalEarned: number;
  supplyPct: number;
  reputation: number;
  pricingTier: PricingTier;
  staffMorale: number;
  autoRestock: boolean;
  co?: import('./company').Company;
}

export interface HiredEmployee {
  uid: string;
  name: string;
  roleId: string;
  skillLevel: number;
  businessId: string | null;
  unpaidCycles: number;
}

export interface StockPosition {
  shares: number;
  avgCost: number;
  lastBoughtAt: number;
}

export interface LimitOrder {
  id: string;
  ticker: string;
  side: 'buy' | 'sell';
  shares: number;
  targetPrice: number;
  createdAt: number;
}

export interface TextMsg {
  from: 'me' | 'them';
  text: string;
  at: number; // epoch ms
}

export interface PendingWork {
  kind: 'repair' | 'reno' | 'cab';
  contact: string;
  endsAt: number; // epoch ms
  homeId?: string;
  level?: number;
  x?: number;
  z?: number;
}

export interface LifeState {
  /** Days since you arrived in the city. */
  day?: number;
  /** What people you have met think of you, by who they are. */
  people?: Record<number, { f: number; met: number; day: number; grudge?: boolean; you?: string; k?: string }>;
  slapped?: boolean;
  /** People who have asked you round: who, what they look like, which street, and how grand it is. */
  pals?: { s: number; i: number; at: string; lv: number; ate?: number }[];
  hunger: number; // 0-100 (100 = full)
  energy: number; // 0-100
  health: number; // 0-100
  mood: number; // 0-100
  tipsy: number; // 0-100 (>=100 = blackout)
  hangoverSec: number;
  impoundSec: number; // hero car impounded for this long
  licensePoints: number; // 3 points = impound
  junkCount: number; // recent fast-food meals
  policeCooldownSec: number;
  totalFines: number;
  totalSpentVenues: number;
  drinksTotal: number;
  mealsTotal: number;
  blackouts: number;
  jailSec?: number; // time left on a prison sentence
  civics?: import('./civics').Civics;
  fuel?: number; // your GT's tank, 0-100
  tank?: number; // 1 once it has been filled for the bigger tank
  noBail?: boolean; // sentenced for a killing
  fledStop?: boolean; // drove away from a traffic stop: plate is known
  crime?: import('./crime').CrimeSave;
  bonds?: import('./bonds').BondSave; // what people think of you
  prison?: import('./prison').PrisonSave; // the sentence you are serving
  strength?: number; // 0-100, from the gym
  arrests?: number;
  carHealth?: number; // 0-100, default 100
  /** Dents and dirt on your own car. */
  /** What it says on your own number plate. */
  plate?: string;
  carWear?: { knocks: [number, number, number][]; dirt: number };
  insured?: boolean; // AVERON Mutual cover
  lawsuit?: { amount: number; reason: string; sec: number; lawyer: boolean };
  crashes?: number;
  lawyerUsed?: boolean;
  shiftTimes?: number[]; // timestamps of recent completed career shifts
  hustleTimes?: number[]; // timestamps of recent completed gigs
  taxOwed?: number;
  homeUpgrades?: Record<string, number>;
  texts?: Record<string, TextMsg[]>;
  textUnread?: Record<string, number>;
  textState?: Record<string, { await: string; [k: string]: string | number }>;
  pendingWork?: PendingWork[]; // company tax accrued, paid every tax day
  taxClock?: number; // seconds until the next tax day
  bizInsured?: boolean; // business insurance
  taxPaidTotal?: number;
  lastIncident?: string;
  port?: import('./port').PortSave;
  story?: import('./stories').StorySave;
  board?: import('./company').Board;
  shady?: import('./shady').ShadySave;
  fly?: import('./outlands').FlySave;
  heist?: import('./heist').HeistSave;
  bag?: import('./inventory').BagSave;
  law?: import('./custody').LawSave;
  roads?: import('./roads').RoadSave;
}

export interface VenueItem {
  id: string;
  name: string;
  desc: string;
  price: number;
  hunger?: number;
  energy?: number;
  health?: number;
  mood?: number;
  tipsy?: number;
  hangoverCureSec?: number;
  junk?: boolean;
  sleep?: 'nap' | 'night';
  alcohol?: boolean;
}

export interface VenueDef {
  id: string;
  name: string;
  kind: 'pub' | 'restaurant' | 'fastfood' | 'store' | 'clinic' | 'hotel';
  tagline: string;
  accent: string;
  items: VenueItem[];
}

export interface PlayerState {
  schemaVersion: number;
  life?: LifeState;
  cash: number;
  bankBalance: number;
  lifetimeEarnings: number;
  businesses: Record<string, OwnedBusiness>;
  employees: HiredEmployee[];
  housing: {
    currentHomeId: string;
    ownedHomes: Record<string, boolean>;
    lastHardshipGrantAt: number;
  };
  activeCareerId: string | null;
  careerProgress: Record<string, { rankIndex: number; shiftsCompleted: number }>;
  hustleCooldowns: Record<string, number>;
  relationships: Record<string, { affinity: number; stage: 'Acquaintance' | 'Friend' | 'Close Friend' | 'Dating' | 'Spouse'; interactions: number }>;
  stockPortfolio: {
    positions: Record<string, StockPosition>;
    limitOrders: LimitOrder[];
    realizedPnL: number;
    totalDividendsEarned: number;
  };
  newsFeed: { category: string; headline: string; summary: string; timestamp: number }[];
}

export interface BusinessEvalResult {
  assignedTotal: number;
  operationalCount: number;
  activeManagers: number;
  managerBonusActive: boolean;
  missingRequiredRoles: string[];
  demandPerMin: number;
  operatingCapacityPerMin: number;
  salesPerMin: number;
  supplyBurnPerMin: number;
  grossRevenuePerSec: number;
  cogsPerSec: number;
  overheadPerSec: number;
  wagesPerSec: number;
  taxPerSec: number;
  contractPerSec: number;
  loanPerSec: number;
  investorPerSec: number;
  totalExpensesPerSec: number;
  netProfitPerSec: number;
}

export interface EconomyMetrics {
  revenuePerSec: number;
  expensePerSec: number;
  payrollPerSec: number;
  profitPerSec: number;
  businessValuation: number;
  assetValuation: number;
  stockPortfolioValue: number;
  netWorth: number;
  rankName: string;
  nextRankName: string | null;
  nextRankMinNetWorth: number | null;
  customerSatisfaction: number;
  businessEvals: Record<string, BusinessEvalResult>;
}
