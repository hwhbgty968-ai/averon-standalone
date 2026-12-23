import type {
  VenueDef,
  BusinessDef,
  CareerDef,
  EmployeeRoleDef,
  HousingDef,
  NpcDef,
  SideHustleDef,
  StockDef,
  WorldEventDef,
} from './types';

export const RANKS = [
  { id: 'entrepreneur', name: 'Entrepreneur', minNetWorth: 0 },
  { id: 'founder', name: 'City Founder', minNetWorth: 5_000 },
  { id: 'director', name: 'Managing Director', minNetWorth: 25_000 },
  { id: 'executive', name: 'Metro Executive', minNetWorth: 100_000 },
  { id: 'mogul', name: 'Business Mogul', minNetWorth: 500_000 },
  { id: 'magnate', name: 'AVERON Magnate', minNetWorth: 2_500_000 },
  { id: 'tycoon', name: 'Global Tycoon', minNetWorth: 10_000_000 },
];

/** A type of business in one line, for the ones that follow the usual curve. */
function quick(id: string, name: string, industry: string, description: string, cost: number, price: number, cogs: number, demand: number, rent: number, team: [string, number, number, number][]): BusinessDef {
  return {
    id, name, industry, description, foundCost: cost, baseValuation: Math.round(cost * 1.25), maxLevel: 10, upgradeCostBase: Math.round(cost * 0.6), upgradeCostMult: 1.77, revPerLevelMult: 1.25,
    unitPrice: price, cogsRate: cogs, baseDemandPerMin: demand, rentPerMin: rent, utilitiesPerMin: Math.round(rent * 0.35), maintenancePerMin: Math.round(rent * 0.25),
    roleSlots: team.map(([roleId, min, max, cap]) => ({ roleId, required: true, minCount: min, maxCount: max, capacityProvided: cap })),
  };
}

/** The kinds of business you can open. You name each one yourself, and can have as many as you like. */
export const BUSINESSES: BusinessDef[] = [
  {
    id: 'corner_coffee_kiosk',
    name: 'Coffee shop',
    industry: 'Retail & Cafe',
    description: 'Espresso, pastries and the same twelve regulars every morning.',
    foundCost: 750,
    baseValuation: 900,
    maxLevel: 10,
    upgradeCostBase: 650,
    upgradeCostMult: 1.75,
    revPerLevelMult: 1.24,
    unitPrice: 18,
    cogsRate: 0.34,
    baseDemandPerMin: 40,
    rentPerMin: 42,
    utilitiesPerMin: 18,
    maintenancePerMin: 12,
    roleSlots: [
      { roleId: 'cashier', required: true, minCount: 1, maxCount: 2, capacityProvided: 22 },
      { roleId: 'chef', required: true, minCount: 1, maxCount: 2, capacityProvided: 22 },
      { roleId: 'cleaner', required: false, minCount: 0, maxCount: 1, capacityProvided: 6 },
    ],
  },
  {
    id: 'neighborhood_minimart',
    name: 'Corner shop',
    industry: 'Retail',
    description: 'Milk, bread and everything people forgot.',
    foundCost: 3_600,
    baseValuation: 4_500,
    maxLevel: 10,
    upgradeCostBase: 2_400,
    upgradeCostMult: 1.75,
    revPerLevelMult: 1.25,
    unitPrice: 32,
    cogsRate: 0.42,
    baseDemandPerMin: 68,
    rentPerMin: 120,
    utilitiesPerMin: 55,
    maintenancePerMin: 35,
    roleSlots: [
      { roleId: 'cashier', required: true, minCount: 1, maxCount: 3, capacityProvided: 26 },
      { roleId: 'assistant', required: true, minCount: 1, maxCount: 2, capacityProvided: 24 },
      { roleId: 'cleaner', required: false, minCount: 0, maxCount: 1, capacityProvided: 10 },
      { roleId: 'security', required: false, minCount: 0, maxCount: 1, capacityProvided: 6 },
    ],
  },
  {
    id: 'averon_bistro',
    name: 'Restaurant',
    industry: 'Food & Restaurants',
    description: 'A dining room, a kitchen, and a chef with opinions.',
    foundCost: 11_500,
    baseValuation: 14_500,
    maxLevel: 10,
    upgradeCostBase: 6_500,
    upgradeCostMult: 1.78,
    revPerLevelMult: 1.26,
    unitPrice: 62,
    cogsRate: 0.36,
    baseDemandPerMin: 82,
    rentPerMin: 310,
    utilitiesPerMin: 140,
    maintenancePerMin: 95,
    roleSlots: [
      { roleId: 'chef', required: true, minCount: 2, maxCount: 4, capacityProvided: 25 },
      { roleId: 'cashier', required: true, minCount: 1, maxCount: 2, capacityProvided: 28 },
      { roleId: 'cleaner', required: true, minCount: 1, maxCount: 2, capacityProvided: 14 },
      { roleId: 'delivery_worker', required: false, minCount: 0, maxCount: 2, capacityProvided: 14 },
    ],
  },
  {
    id: 'tech_repair_studio',
    name: 'Tech studio',
    industry: 'Technology',
    description: 'Engineers who fix, build and invoice.',
    foundCost: 28_000,
    baseValuation: 36_000,
    maxLevel: 10,
    upgradeCostBase: 14_500,
    upgradeCostMult: 1.8,
    revPerLevelMult: 1.28,
    unitPrice: 135,
    cogsRate: 0.30,
    baseDemandPerMin: 72,
    rentPerMin: 640,
    utilitiesPerMin: 320,
    maintenancePerMin: 190,
    roleSlots: [
      { roleId: 'engineer', required: true, minCount: 2, maxCount: 4, capacityProvided: 26 },
      { roleId: 'assistant', required: true, minCount: 1, maxCount: 2, capacityProvided: 22 },
      { roleId: 'security', required: false, minCount: 0, maxCount: 2, capacityProvided: 10 },
    ],
  },
  {
    id: 'boutique_hotel',
    name: 'Hotel',
    industry: 'Hospitality',
    description: 'Rooms, a front desk, and guests at all hours.',
    foundCost: 75_000,
    baseValuation: 96_000,
    maxLevel: 10,
    upgradeCostBase: 36_000,
    upgradeCostMult: 1.82,
    revPerLevelMult: 1.28,
    unitPrice: 240,
    cogsRate: 0.28,
    baseDemandPerMin: 96,
    rentPerMin: 1_450,
    utilitiesPerMin: 720,
    maintenancePerMin: 480,
    roleSlots: [
      { roleId: 'assistant', required: true, minCount: 2, maxCount: 4, capacityProvided: 26 },
      { roleId: 'cleaner', required: true, minCount: 2, maxCount: 4, capacityProvided: 24 },
      { roleId: 'chef', required: true, minCount: 1, maxCount: 3, capacityProvided: 22 },
      { roleId: 'security', required: true, minCount: 1, maxCount: 2, capacityProvided: 16 },
    ],
  },
  {
    id: 'averon_logistics',
    name: 'Delivery company',
    industry: 'Transport & Warehouse',
    description: 'Vans, parcels and a very large map on the wall.',
    foundCost: 185_000,
    baseValuation: 240_000,
    maxLevel: 10,
    upgradeCostBase: 82_000,
    upgradeCostMult: 1.84,
    revPerLevelMult: 1.3,
    unitPrice: 360,
    cogsRate: 0.34,
    baseDemandPerMin: 120,
    rentPerMin: 2_800,
    utilitiesPerMin: 1_250,
    maintenancePerMin: 920,
    roleSlots: [
      { roleId: 'delivery_worker', required: true, minCount: 3, maxCount: 6, capacityProvided: 28 },
      { roleId: 'engineer', required: true, minCount: 1, maxCount: 3, capacityProvided: 24 },
      { roleId: 'assistant', required: true, minCount: 1, maxCount: 3, capacityProvided: 20 },
      { roleId: 'security', required: false, minCount: 0, maxCount: 2, capacityProvided: 14 },
    ],
  },
  quick('bakery', 'Bakery', 'Food & Restaurants', 'Up at four, sold out by noon.', 2_200, 24, 0.36, 58, 78, [['chef', 1, 2, 34], ['cashier', 1, 2, 34]]),
  quick('salon', 'Hair salon', 'Services', 'Cuts, colours and everybody\'s secrets.', 5_200, 48, 0.2, 40, 130, [['assistant', 2, 4, 17], ['cashier', 1, 1, 12]]),
  quick('garage', 'Car workshop', 'Services', 'Somebody has to look under the bonnet and breathe in sharply.', 9_000, 96, 0.38, 38, 240, [['engineer', 1, 3, 26], ['assistant', 1, 2, 20]]),
  quick('clothes', 'Clothes shop', 'Retail', 'Two rails, good lighting, kind mirrors.', 8_000, 58, 0.44, 62, 260, [['cashier', 1, 3, 30], ['assistant', 1, 3, 28]]),
  quick('gym', 'Gym', 'Leisure', 'Full in January. Paid for in January too.', 18_000, 64, 0.12, 60, 420, [['assistant', 2, 4, 26], ['cleaner', 1, 2, 12]]),
  quick('nightclub', 'Nightclub', 'Nightlife', 'Loud, dark and very good for the bar.', 42_000, 88, 0.3, 96, 900, [['cashier', 2, 4, 30], ['security', 2, 4, 22], ['cleaner', 1, 2, 10]]),
  quick('cinema', 'Cinema', 'Leisure', 'The film is free. The popcorn pays the rent.', 60_000, 72, 0.24, 130, 1_050, [['cashier', 2, 4, 42], ['assistant', 2, 4, 30], ['cleaner', 1, 2, 14]]),
  quick('builder', 'Construction firm', 'Industry', 'Cranes, concrete and a site office with one good kettle.', 130_000, 520, 0.46, 58, 1_500, [['engineer', 2, 5, 16], ['delivery_worker', 2, 5, 14], ['assistant', 1, 2, 8]]),
];
/** Businesses from before you could name them. */
export const OLD_NAMES: Record<string, string> = { corner_coffee_kiosk: 'Corner Coffee Kiosk', neighborhood_minimart: 'Metro Mini-Mart', averon_bistro: 'Skyline Bistro & Grill', tech_repair_studio: 'Quantum Tech Studio', boutique_hotel: 'Emerald Grand Hotel', averon_logistics: 'AVERON Express Logistics' };
/** What kind of business an id belongs to: the second hotel is 'boutique_hotel#2'. */
export const typeOf = (id: string): string => id.split('#')[0];
/** For anything not on the list: you say what it is, and pick which of these it works like. */
export const OWN_IDEAS: BusinessDef[] = [
  quick('own_stall', 'Small and simple', 'Your own idea', 'One room and one or two people. Cheap to try.', 1_800, 18, 0.34, 48, 60, [['cashier', 1, 2, 40]]),
  quick('own_service', 'A service', 'Your own idea', 'People come to you because you know how to do something.', 12_000, 110, 0.2, 36, 280, [['engineer', 1, 3, 24], ['assistant', 1, 2, 22]]),
  quick('own_venue', 'A place to go', 'Your own idea', 'Doors, lights, a till and somewhere to sit.', 34_000, 78, 0.28, 84, 760, [['cashier', 1, 3, 48], ['assistant', 2, 4, 30], ['cleaner', 1, 2, 12]]),
  quick('own_works', 'Something big', 'Your own idea', 'A yard, machines and a great many keys.', 110_000, 460, 0.42, 56, 1_300, [['engineer', 2, 5, 16], ['delivery_worker', 2, 5, 14], ['assistant', 1, 2, 8]]),
];
export const defOf = (id: string): BusinessDef | undefined => BUSINESSES.find((b) => b.id === typeOf(id)) ?? OWN_IDEAS.find((b) => b.id === typeOf(id));

export const EMPLOYEE_ROLES: EmployeeRoleDef[] = [
  { id: 'cashier', title: 'Cashier', description: 'Handles checkout & retail customer throughput.', hireCost: 300, salaryPerSec: 1.5, satisfactionBonus: 4, maxSkill: 5, trainCostBase: 250 },
  { id: 'assistant', title: 'Assistant', description: 'Supports stock, reception & daily operations.', hireCost: 250, salaryPerSec: 1.2, satisfactionBonus: 7, maxSkill: 5, trainCostBase: 200 },
  { id: 'cleaner', title: 'Cleaner', description: 'Keeps venues spotless & boosts customer satisfaction.', hireCost: 220, salaryPerSec: 1.0, satisfactionBonus: 14, maxSkill: 5, trainCostBase: 180 },
  { id: 'chef', title: 'Chef / Barista', description: 'Prepares coffee, pastries & gourmet dining orders.', hireCost: 650, salaryPerSec: 2.5, satisfactionBonus: 6, maxSkill: 5, trainCostBase: 450 },
  { id: 'delivery_worker', title: 'Delivery Worker', description: 'Dispatches citywide freight & express orders.', hireCost: 550, salaryPerSec: 2.0, satisfactionBonus: 3, maxSkill: 5, trainCostBase: 400 },
  { id: 'security', title: 'Security Officer', description: 'Protects upscale venues & maintains guest safety.', hireCost: 600, salaryPerSec: 2.2, satisfactionBonus: 8, maxSkill: 5, trainCostBase: 420 },
  { id: 'engineer', title: 'Systems Engineer', description: 'Runs tech studios, robotics & logistics hardware.', hireCost: 950, salaryPerSec: 3.4, satisfactionBonus: 5, maxSkill: 5, trainCostBase: 650 },
  { id: 'manager', title: 'Operations Manager', description: '+12% efficiency ONLY with >= 2 operational staff. Cannot work operational slots.', hireCost: 1_200, salaryPerSec: 3.8, satisfactionBonus: 6, maxSkill: 5, trainCostBase: 800 },
];

export const FIRST_NAMES = [
  'Alex', 'Jordan', 'Maya', 'Liam', 'Sophia', 'Ethan', 'Chloe', 'Noah',
  'Aria', 'Lucas', 'Zoe', 'Marcus', 'Elena', 'Devon', 'Nadia', 'Kai',
];

export const BROKERAGE_FEE_RATE = 0.005;
export const MAX_SHARES_PER_ORDER = 10_000;
export const MAX_SHARES_PER_POSITION = 250_000;

export const STOCKS: StockDef[] = [
  { ticker: 'AVRN', name: 'Averon Cloud Systems', sector: 'Technology', description: 'Enterprise cloud infrastructure & citywide digital backbone.', basePrice: 142, minPrice: 40, maxPrice: 600, volatility: 0.042, riskLabel: 'Moderate', dividendYieldPct: 0.25, baseRevenueM: 480, baseProfitM: 96, baseDebtM: 110, managementRating: 9, linkedEventIds: ['global_exhibition'] },
  { ticker: 'QBIT', name: 'Quantum Pulse Labs', sector: 'Technology', description: 'High-growth semiconductor & next-gen compute R&D.', basePrice: 88, minPrice: 18, maxPrice: 480, volatility: 0.062, riskLabel: 'High', dividendYieldPct: 0, baseRevenueM: 190, baseProfitM: 28, baseDebtM: 95, managementRating: 7, linkedEventIds: ['global_exhibition'] },
  { ticker: 'MKTZ', name: 'MetroMart Holdings', sector: 'Retail', description: 'Everyday retail supermarkets & logistics hubs across AVERON.', basePrice: 64, minPrice: 25, maxPrice: 220, volatility: 0.022, riskLabel: 'Low', dividendYieldPct: 0.75, baseRevenueM: 620, baseProfitM: 58, baseDebtM: 160, managementRating: 8, linkedEventIds: ['city_festival', 'customer_rush'] },
  { ticker: 'LUXE', name: 'Sovereign Luxury Group', sector: 'Retail', description: 'Designer fashion, watches & waterfront flagship boutiques.', basePrice: 215, minPrice: 65, maxPrice: 850, volatility: 0.048, riskLabel: 'Moderate', dividendYieldPct: 0.40, baseRevenueM: 310, baseProfitM: 74, baseDebtM: 80, managementRating: 8, linkedEventIds: ['tourism_boom'] },
  { ticker: 'DINE', name: 'Harborview Hospitality', sector: 'Hospitality', description: 'Boutique hotels, fine dining venues & event resorts.', basePrice: 76, minPrice: 24, maxPrice: 300, volatility: 0.036, riskLabel: 'Moderate', dividendYieldPct: 0.50, baseRevenueM: 280, baseProfitM: 42, baseDebtM: 140, managementRating: 8, linkedEventIds: ['tourism_boom', 'city_festival'] },
  { ticker: 'BREW', name: 'Solaris Coffee Co.', sector: 'Hospitality', description: 'Fast-growing artisan roasteries & commuter cafe kiosks.', basePrice: 34, minPrice: 12, maxPrice: 160, volatility: 0.038, riskLabel: 'Moderate', dividendYieldPct: 0.30, baseRevenueM: 145, baseProfitM: 22, baseDebtM: 45, managementRating: 7, linkedEventIds: ['customer_rush', 'tourism_boom'] },
  { ticker: 'VOLT', name: 'Helios Grid Energy', sector: 'Energy', description: 'Clean solar-grid utility powering AVERON districts with steady dividends.', basePrice: 52, minPrice: 22, maxPrice: 175, volatility: 0.018, riskLabel: 'Low', dividendYieldPct: 0.90, baseRevenueM: 540, baseProfitM: 82, baseDebtM: 210, managementRating: 9, linkedEventIds: ['global_exhibition'] },
  { ticker: 'FORG', name: 'Ironworks Industrial', sector: 'Industrial', description: 'Heavy manufacturing, robotics lines & construction materials.', basePrice: 94, minPrice: 30, maxPrice: 360, volatility: 0.034, riskLabel: 'Moderate', dividendYieldPct: 0.55, baseRevenueM: 430, baseProfitM: 61, baseDebtM: 175, managementRating: 8, linkedEventIds: ['global_exhibition', 'customer_rush'] },
  { ticker: 'BANK', name: 'Averon Central Financial', sector: 'Finance', description: 'Commercial banking, mortgages & corporate treasury services.', basePrice: 118, minPrice: 45, maxPrice: 380, volatility: 0.020, riskLabel: 'Low', dividendYieldPct: 0.85, baseRevenueM: 710, baseProfitM: 135, baseDebtM: 290, managementRating: 9, linkedEventIds: ['global_exhibition'] },
  { ticker: 'EST8', name: 'Skyline Properties REIT', sector: 'Finance', description: 'Real estate investment trust owning commercial plazas & lofts.', basePrice: 48, minPrice: 18, maxPrice: 190, volatility: 0.024, riskLabel: 'Low', dividendYieldPct: 1.00, baseRevenueM: 260, baseProfitM: 68, baseDebtM: 185, managementRating: 8, linkedEventIds: ['tourism_boom'] },
];

export const HOUSING: HousingDef[] = [
  { id: 'community_shelter', name: 'AVERON Community Shelter', tier: 'Shelter', description: 'Free transitional accommodation with $250 Hardship Recovery Grant if cash runs dry.', rentPerCycle: 0, buyPrice: 0, canBuy: false, valuation: 0 },
  { id: 'starter_apartment', name: 'Oakview Starter Apartment', tier: 'Apartment', description: 'Modern studio apartment overlooking Starter Boulevard.', rentPerCycle: 120, buyPrice: 2_400, canBuy: true, valuation: 2_400 },
  { id: 'midtown_loft', name: 'Midtown Executive Loft', tier: 'Loft', description: 'Bright open-plan loft near Commercial Avenue with skyline views.', rentPerCycle: 450, buyPrice: 9_500, canBuy: true, valuation: 9_500 },
  { id: 'willow_townhouse', name: 'Willow Heights Townhouse', tier: 'Townhouse', description: 'Brick townhouse with a small front garden on Willow Heights Drive.', rentPerCycle: 700, buyPrice: 16_000, canBuy: true, valuation: 16_000 },
  { id: 'waterfront_condo', name: 'Emerald Waterfront Condo', tier: 'Condo', description: 'Panoramic glass residence overlooking the Luxury Waterfront.', rentPerCycle: 1_200, buyPrice: 28_000, canBuy: true, valuation: 28_000 },
  { id: 'family_house', name: 'Maple Family House', tier: 'House', description: 'Detached family home with a garage, porch and a proper garden.', rentPerCycle: 1_700, buyPrice: 42_000, canBuy: true, valuation: 42_000 },
  { id: 'hillside_villa', name: 'AVERON Sovereign Villa', tier: 'Villa', description: 'Architectural hillside estate with private terrace & skyline panorama.', rentPerCycle: 3_200, buyPrice: 95_000, canBuy: true, valuation: 95_000 },
  { id: 'beach_villa', name: 'Coral Bay Beach Villa', tier: 'Villa', description: 'White modern villa with a sun deck, palms and room for a pool.', rentPerCycle: 5_200, buyPrice: 160_000, canBuy: true, valuation: 160_000 },
  { id: 'grand_estate', name: 'Ashworth Grand Estate', tier: 'Estate', description: 'A manor with columns, two wings, gates and grounds. The top address in AVERON. Old Mr Ashworth is selling, but keeps his rooms in the east wing.', rentPerCycle: 11_000, buyPrice: 450_000, canBuy: true, valuation: 450_000 },
];

export const CAREERS: CareerDef[] = [
  { id: 'retail_associate', title: 'Retail & Merchandising', sector: 'Retail', ranks: [
    { name: 'Store Associate', payPerShift: 85, shiftsNeeded: 0 },
    { name: 'Shift Lead', payPerShift: 130, shiftsNeeded: 3 },
    { name: 'Department Manager', payPerShift: 210, shiftsNeeded: 7 },
    { name: 'Store Director', payPerShift: 340, shiftsNeeded: 12 },
    { name: 'Regional VP', payPerShift: 520, shiftsNeeded: 18 },
  ]},
  { id: 'culinary_chef', title: 'Culinary & Hospitality', sector: 'Hospitality', ranks: [
    { name: 'Line Cook', payPerShift: 95, shiftsNeeded: 0 },
    { name: 'Pastry Specialist', payPerShift: 150, shiftsNeeded: 3 },
    { name: 'Sous Chef', payPerShift: 240, shiftsNeeded: 7 },
    { name: 'Head Chef', payPerShift: 380, shiftsNeeded: 12 },
    { name: 'Executive Restaurateur', payPerShift: 580, shiftsNeeded: 18 },
  ]},
  { id: 'software_dev', title: 'Software & Cloud Engineering', sector: 'Technology', ranks: [
    { name: 'Junior Developer', payPerShift: 125, shiftsNeeded: 0 },
    { name: 'Full-Stack Engineer', payPerShift: 210, shiftsNeeded: 3 },
    { name: 'Senior Architect', payPerShift: 340, shiftsNeeded: 7 },
    { name: 'Principal Engineer', payPerShift: 520, shiftsNeeded: 12 },
    { name: 'CTO Fellow', payPerShift: 780, shiftsNeeded: 18 },
  ]},
  { id: 'finance_analyst', title: 'Corporate Finance & ASX', sector: 'Finance', ranks: [
    { name: 'Junior Analyst', payPerShift: 120, shiftsNeeded: 0 },
    { name: 'Equity Associate', payPerShift: 205, shiftsNeeded: 3 },
    { name: 'Portfolio Manager', payPerShift: 350, shiftsNeeded: 7 },
    { name: 'Managing Director', payPerShift: 560, shiftsNeeded: 12 },
    { name: 'Chief Investment Officer', payPerShift: 840, shiftsNeeded: 18 },
  ]},
  { id: 'urban_architect', title: 'Architecture & Urban Design', sector: 'Real Estate', ranks: [
    { name: 'Drafting Assistant', payPerShift: 105, shiftsNeeded: 0 },
    { name: 'Project Designer', payPerShift: 175, shiftsNeeded: 3 },
    { name: 'Lead Architect', payPerShift: 290, shiftsNeeded: 7 },
    { name: 'Design Principal', payPerShift: 460, shiftsNeeded: 12 },
    { name: 'City Master Planner', payPerShift: 690, shiftsNeeded: 18 },
  ]},
  { id: 'logistics_ops', title: 'City Transit & Logistics', sector: 'Transport', ranks: [
    { name: 'Fleet Dispatcher', payPerShift: 95, shiftsNeeded: 0 },
    { name: 'Route Coordinator', payPerShift: 155, shiftsNeeded: 3 },
    { name: 'Hub Supervisor', payPerShift: 250, shiftsNeeded: 7 },
    { name: 'Operations Director', payPerShift: 390, shiftsNeeded: 12 },
    { name: 'Chief Supply Officer', payPerShift: 600, shiftsNeeded: 18 },
  ]},
];

export const SIDE_HUSTLES: SideHustleDef[] = [
  { id: 'express_delivery', title: 'Express Courier Run', description: 'Deliver urgent parcels across Central Plaza on foot.', basePay: 55, cooldownSec: 6 },
  { id: 'freelance_design', title: 'Freelance UI Sprint', description: 'Ship a quick storefront banner for a local AVERON shop.', basePay: 90, cooldownSec: 10 },
  { id: 'street_photography', title: 'Skyline Photo Commission', description: 'Capture golden-hour architectural shots for AVERON News.', basePay: 120, cooldownSec: 14 },
  { id: 'market_consulting', title: 'Small-Biz Audit', description: 'Advise a kiosk owner on staffing & supply margins.', basePay: 165, cooldownSec: 18 },
];

export const NPCS: NpcDef[] = [
  { id: 'maya_lin', name: 'Maya Lin', occupation: 'Urban Architect', personality: 'Visionary & warm', bio: 'Leads AVERON Central District urban design and loves evening walks by the fountain.', accentHex: '#38bdf8' },
  { id: 'marcus_vance', name: 'Marcus Vance', occupation: 'ASX Market Strategist', personality: 'Sharp & analytical', bio: 'Tracks AVERON Stock Exchange earnings reports from the Business Centre.', accentHex: '#f5b942' },
  { id: 'elena_rostova', name: 'Elena Rostova', occupation: 'Boutique Founder', personality: 'Ambitious & creative', bio: 'Runs flagship retail concepts in the Shopping District arcade.', accentHex: '#c084fc' },
  { id: 'devon_brooks', name: 'Devon Brooks', occupation: 'Head Roaster', personality: 'Friendly & grounded', bio: 'Supplies specialty beans to Starter Boulevard cafes and kiosks.', accentHex: '#10b981' },
  { id: 'sophia_chen', name: 'Sophia Chen', occupation: 'Venture Partner', personality: 'Strategic & composed', bio: 'Mentors first-time founders scaling from kiosks to hotels.', accentHex: '#60a5fa' },
  { id: 'liam_hart', name: 'Liam Hart', occupation: 'Fleet Engineer', personality: 'Practical & upbeat', bio: 'Maintains AVERON electric transit and flyover telemetry.', accentHex: '#f97316' },
];

export const WORLD_EVENTS: WorldEventDef[] = [
  { id: 'city_festival', name: 'City Music Festival', description: 'Festivals lift local foot traffic & retail sales (+18% demand).', multiplier: 1.18, marketShift: 0.05, durationSec: 90 },
  { id: 'global_exhibition', name: 'AVERON Tech Expo', description: 'Global innovators boost tech & finance sectors (+22% demand).', multiplier: 1.22, marketShift: 0.08, durationSec: 90 },
  { id: 'tourism_boom', name: 'Waterfront Tourism Boom', description: 'Visitors flock to cafes, hotels & boutiques (+16% demand).', multiplier: 1.16, marketShift: 0.04, durationSec: 90 },
  { id: 'customer_rush', name: 'Commuter Rush Hour', description: 'High street-level spending across Starter Boulevard (+14%).', multiplier: 1.14, marketShift: 0.02, durationSec: 75 },
  { id: 'market_cooldown', name: 'Regional Rate Tightening', description: 'Cautious consumers trim spending (-12% demand).', multiplier: 0.88, marketShift: -0.08, durationSec: 75 },
];

export function roundCent(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeBuyTotal(price: number, shares: number): { total: number; fee: number } {
  const gross = price * shares;
  const fee = roundCent(gross * BROKERAGE_FEE_RATE);
  const total = roundCent(gross + fee);
  return { total, fee };
}

export function computeSellProceeds(price: number, shares: number): { net: number; fee: number } {
  const gross = price * shares;
  const fee = roundCent(gross * BROKERAGE_FEE_RATE);
  const net = Math.max(0, roundCent(gross - fee));
  return { net, fee };
}

export function computeMaxSharesForBudget(price: number, budget: number): {
  shares: number;
  totalCost: number;
  fee: number;
  remainder: number;
} {
  if (price <= 0 || budget <= 0) {
    return { shares: 0, totalCost: 0, fee: 0, remainder: roundCent(Math.max(0, budget)) };
  }
  let shares = Math.min(MAX_SHARES_PER_ORDER, Math.max(0, Math.floor(budget / (price * (1 + BROKERAGE_FEE_RATE)))));
  while (shares < MAX_SHARES_PER_ORDER) {
    const next = computeBuyTotal(price, shares + 1).total;
    if (next <= budget + 1e-6) {
      shares += 1;
    } else {
      break;
    }
  }
  while (shares > 0) {
    if (computeBuyTotal(price, shares).total <= budget + 1e-6) {
      break;
    }
    shares -= 1;
  }
  if (shares <= 0) {
    return { shares: 0, totalCost: 0, fee: 0, remainder: roundCent(budget) };
  }
  const { total, fee } = computeBuyTotal(price, shares);
  const remainder = roundCent(Math.max(0, budget - total));
  return { shares, totalCost: total, fee, remainder };
}


// ---------- City venues: eat, drink, rest, heal (all effects + consequences are validated in GameStore) ----------
export const VENUES: VenueDef[] = [
  {
    id: 'gilded_lion',
    name: 'The Gilded Lion Pub',
    kind: 'pub',
    tagline: 'Cosy pub. Drink responsibly - the bartender will cut you off, and the police do patrol.',
    accent: '#f59e0b',
    items: [
      { id: 'lager', name: 'Lager', desc: 'A cold pint.', price: 9, mood: 6, tipsy: 12, alcohol: true },
      { id: 'ipa', name: 'Craft IPA', desc: 'Hoppy and strong.', price: 12, mood: 7, tipsy: 16, alcohol: true },
      { id: 'cocktail', name: 'House Cocktail', desc: 'Sweet but sneaky.', price: 18, mood: 10, tipsy: 22, alcohol: true },
      { id: 'whisky', name: 'Whisky Shot', desc: 'Hits fast.', price: 15, mood: 5, tipsy: 28, alcohol: true },
      { id: 'mocktail', name: 'Zero-Proof Mocktail', desc: 'All the fun, none of the buzz.', price: 8, mood: 6 },
      { id: 'pubsnacks', name: 'Bar Snacks', desc: 'Salty nibbles. Slows the buzz.', price: 11, hunger: 22, mood: 2, tipsy: -6 },
      { id: 'water', name: 'Water', desc: 'Sober up a little.', price: 2, tipsy: -8 },
    ],
  },
  {
    id: 'bella_cucina',
    name: 'Bella Cucina Restaurant',
    kind: 'restaurant',
    tagline: 'Proper Italian. Slow, filling, and good for your mood.',
    accent: '#ef4444',
    items: [
      { id: 'garlic', name: 'Garlic Bread', desc: 'Starter.', price: 8, hunger: 15, mood: 2 },
      { id: 'pizza', name: 'Margherita Pizza', desc: 'Wood-fired.', price: 22, hunger: 45, mood: 5, energy: 2 },
      { id: 'pasta', name: 'Truffle Pasta', desc: 'Rich and filling.', price: 26, hunger: 55, mood: 6, energy: 3 },
      { id: 'steak', name: 'Chef Steak Dinner', desc: 'Full three-course dinner.', price: 58, hunger: 85, mood: 12, energy: 6, health: 3 },
      { id: 'tiramisu', name: 'Tiramisu', desc: 'Dessert.', price: 10, hunger: 10, mood: 8 },
    ],
  },
  {
    id: 'burger_barn',
    name: 'Burger Barn',
    kind: 'fastfood',
    tagline: 'Fast, cheap and filling. Too much of it will catch up with you.',
    accent: '#f97316',
    items: [
      { id: 'burger', name: 'Classic Burger', desc: 'Quick fix.', price: 12, hunger: 38, mood: 2, junk: true },
      { id: 'fries', name: 'Fries', desc: 'Salty and hot.', price: 5, hunger: 15, mood: 1, junk: true },
      { id: 'shake', name: 'Milkshake', desc: 'Sugar rush.', price: 7, hunger: 10, mood: 4, energy: 4, junk: true },
      { id: 'combo', name: 'Mega Combo', desc: 'Burger, fries and a drink.', price: 17, hunger: 60, mood: 4, junk: true },
    ],
  },
  {
    id: 'mart247',
    name: '24/7 Mart',
    kind: 'store',
    tagline: 'Open all hours. Snacks, drinks and quick fixes.',
    accent: '#22c55e',
    items: [
      { id: 'sandwich', name: 'Sandwich', desc: 'Grab and go.', price: 8, hunger: 28 },
      { id: 'energy', name: 'Energy Drink', desc: 'Wakes you up. Hard on your body.', price: 6, energy: 25, health: -1 },
      { id: 'electrolytes', name: 'Hangover Remedy', desc: 'Cuts a hangover short.', price: 9, hangoverCureSec: 90, hunger: 4 },
      { id: 'water2', name: 'Bottled Water', desc: 'Helps you sober up.', price: 2, tipsy: -8 },
      { id: 'coffee', name: 'Strong Coffee', desc: 'Energy and a clearer head.', price: 5, energy: 12, tipsy: -4 },
    ],
  },
  {
    id: 'city_clinic',
    name: 'AVERON City Clinic',
    kind: 'clinic',
    tagline: 'Fix your health before it costs you more.',
    accent: '#38bdf8',
    items: [
      { id: 'checkup', name: 'Check-up', desc: 'Restore some health.', price: 60, health: 25 },
      { id: 'vitamin', name: 'Vitamin Shot', desc: 'A bit of everything.', price: 40, energy: 10, health: 8, mood: 3 },
      { id: 'treatment', name: 'Full Treatment', desc: 'Full health and clears any hangover.', price: 180, health: 100, hangoverCureSec: 9999 },
    ],
  },
  {
    id: 'grand_hotel',
    name: 'Grand AVERON Hotel',
    kind: 'hotel',
    tagline: 'Sleep it off. Rest is the only real fix for tiredness and a bad night.',
    accent: '#a855f7',
    items: [
      { id: 'nap', name: 'Quick Nap (1 hr)', desc: 'Short rest.', price: 40, energy: 35, mood: 3, sleep: 'nap' },
      { id: 'night', name: 'Full Night Suite', desc: 'Sleep until morning. Clears a hangover.', price: 140, energy: 100, health: 15, mood: 10, hangoverCureSec: 9999, sleep: 'night', tipsy: -100 },
    ],
  },
];
