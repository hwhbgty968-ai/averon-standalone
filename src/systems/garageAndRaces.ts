/**
 * Vehicle Mod Shop / Garage customization & Street Racing catalog + persistent state.
 * Stored cleanly in its own additive localStorage key so existing AVERON saves are never disrupted.
 */

export interface PaintOption {
  id: string;
  name: string;
  hex: string;
  price: number;
}

export interface UnderglowOption {
  id: string;
  name: string;
  hex: string | null;
  price: number;
}

export interface RaceCheckpoint {
  x: number;
  z: number;
  y?: number;
}

export interface StreetRaceDef {
  id: string;
  name: string;
  district: string;
  description: string;
  parSec: number;
  prize: number;
  checkpoints: RaceCheckpoint[];
}

export interface VehicleModelDef {
  id: string;
  name: string;
  tier: string;
  desc: string;
  price: number;
  defaultPaint: string;
  speedBonus: number;
  gripBonus: number;
}

export const VEHICLE_CATALOG: VehicleModelDef[] = [
  { id: 'averon_gt', name: 'AVERON GT', tier: 'Starter Sports', desc: 'Balanced coastal grand tourer with crisp handling.', price: 0, defaultPaint: '#141821', speedBonus: 0, gripBonus: 0 },
  { id: 'solaris_cabrio', name: 'Solaris Cabrio', tier: 'Boulevard Coupe', desc: 'Sunset cruiser tuned for smooth cornering along Vice Bay.', price: 3800, defaultPaint: '#e11d48', speedBonus: 0.08, gripBonus: 0.12 },
  { id: 'titan_suv', name: 'Titan Harbour SUV', tier: 'Luxury Heavy', desc: 'High-traction executive cruiser built for rain & rough roads.', price: 6500, defaultPaint: '#1e293b', speedBonus: 0.04, gripBonus: 0.2 },
  { id: 'apex_rs', name: 'Apex Velocity RS', tier: 'Track Supercar', desc: 'Razor-sharp twin-turbo track weapon for downtown sprints.', price: 14500, defaultPaint: '#0284c7', speedBonus: 0.24, gripBonus: 0.18 },
  { id: 'hyperion_v12', name: 'Sovereign Hyperion V12', tier: 'Flagship Hypercar', desc: 'Ultra-rare AVERON flagship capable of blistering Skyway speeds.', price: 38000, defaultPaint: '#ca8a04', speedBonus: 0.38, gripBonus: 0.28 },
];

export interface GarageState {
  paintHex: string;
  underglowHex: string | null;
  spoiler: boolean;
  engineLevel: number; // 0..3
  handlingLevel: number; // 0..3
  ownedVehicles: string[];
  activeVehicleId: string;
  bestTimes: Record<string, number>; // raceId -> best seconds
  racesWon: number;
  stuntsCompleted: number;
  longestJumpM: number;
}

export const PAINT_OPTIONS: PaintOption[] = [
  { id: 'obsidian', name: 'Midnight Obsidian', hex: '#141821', price: 0 },
  { id: 'crimson', name: 'Sunset Crimson', hex: '#c81e3a', price: 450 },
  { id: 'cyan', name: 'AVERON Cyan', hex: '#0ea5e9', price: 450 },
  { id: 'emerald', name: 'Emerald GT', hex: '#10b981', price: 450 },
  { id: 'gold', name: 'Solar Gold', hex: '#eab308', price: 650 },
  { id: 'pearl', name: 'Glacier Pearl', hex: '#e2e8f0', price: 500 },
  { id: 'violet', name: 'Royal Violet', hex: '#7c3aed', price: 550 },
  { id: 'copper', name: 'Burnt Copper', hex: '#ea580c', price: 500 },
];

export const UNDERGLOW_OPTIONS: UnderglowOption[] = [
  { id: 'none', name: 'No Underglow', hex: null, price: 0 },
  { id: 'cyan', name: 'Cyan Pulse', hex: '#38bdf8', price: 650 },
  { id: 'pink', name: 'Vice Magenta', hex: '#f43f5e', price: 650 },
  { id: 'lime', name: 'Neon Lime', hex: '#22c55e', price: 650 },
  { id: 'gold', name: 'Gold Rush', hex: '#f59e0b', price: 750 },
  { id: 'white', name: 'Ice White', hex: '#f8fafc', price: 650 },
];

export const ENGINE_UPGRADE_COSTS = [1200, 2800, 5500];
export const HANDLING_UPGRADE_COSTS = [950, 2200, 4400];
export const SPOILER_COST = 900;

export const STREET_RACES: StreetRaceDef[] = [
  {
    id: 'downtown_sprint',
    name: 'Downtown Sprint',
    district: 'Starter Blvd & Midtown',
    description: 'High-speed city grid blast around the Business Centre and Central Plaza.',
    parSec: 45,
    prize: 1200,
    checkpoints: [
      { x: 30, z: 0 },
      { x: 145.33, z: 0 },
      { x: 145.33, z: -111 },
      { x: 50.67, z: -111 },
      { x: -44, z: -111 },
      { x: -44, z: 0 },
    ],
  },
  {
    id: 'skyway_circuit',
    name: 'AVERON Skyway Circuit',
    district: 'Elevated Flyover & Underpass',
    description: 'Charge up the West On-Ramp, blast across the Skyway deck, and dive back through the Underpass.',
    parSec: 58,
    prize: 2200,
    checkpoints: [
      { x: -165, z: 80, y: 2.8 },
      { x: -60, z: 80, y: 5.8 },
      { x: 60, z: 80, y: 5.8 },
      { x: 165, z: 80, y: 2.8 },
      { x: 145.33, z: 0, y: 0 },
      { x: 50.67, z: 0, y: 0 },
      { x: 50.67, z: 80, y: 0 },
    ],
  },
  {
    id: 'coastal_gp',
    name: 'Coastal Sunset Grand Prix',
    district: 'Harbour & Beachfront',
    description: 'Full-throttle harbour loop with wide sweepers, coastal straightaways, and a fast finish.',
    parSec: 70,
    prize: 3500,
    checkpoints: [
      { x: -142, z: 80 },
      { x: -142, z: -13 },
      { x: -44, z: -13 },
      { x: 50.67, z: -13 },
      { x: 145.33, z: -13 },
      { x: 240, z: -13 },
      { x: 240, z: 80 },
      { x: 50.67, z: 80 },
    ],
  },
];

const GARAGE_STORAGE_KEY = 'averon_garage_v1';

export function defaultGarageState(): GarageState {
  return {
    paintHex: '#141821',
    underglowHex: null,
    spoiler: false,
    engineLevel: 0,
    handlingLevel: 0,
    ownedVehicles: ['averon_gt'],
    activeVehicleId: 'averon_gt',
    bestTimes: {},
    racesWon: 0,
    stuntsCompleted: 0,
    longestJumpM: 0,
  };
}

export function loadGarageState(): GarageState {
  const base = defaultGarageState();
  if (typeof localStorage === 'undefined') return base;
  try {
    const raw = localStorage.getItem(GARAGE_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<GarageState>;
    const owned = Array.isArray(parsed.ownedVehicles) && parsed.ownedVehicles.length > 0 ? parsed.ownedVehicles : ['averon_gt'];
    return {
      ...base,
      ...parsed,
      ownedVehicles: owned,
      activeVehicleId: parsed.activeVehicleId && owned.includes(parsed.activeVehicleId) ? parsed.activeVehicleId : owned[0],
      bestTimes: { ...(parsed.bestTimes ?? {}) },
    };
  } catch {
    return base;
  }
}

export function saveGarageState(st: GarageState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(GARAGE_STORAGE_KEY, JSON.stringify(st));
  } catch {
    // ignore quota errors
  }
}

/** Speed & handling multipliers derived from active vehicle + Mod Shop upgrades. */
export function getCarPerfMultipliers(st: GarageState): { speedMult: number; gripMult: number } {
  const veh = VEHICLE_CATALOG.find((v) => v.id === st.activeVehicleId) ?? VEHICLE_CATALOG[0];
  const speedMult = 1 + veh.speedBonus + Math.max(0, Math.min(3, st.engineLevel)) * 0.12;
  const gripMult = 1 + veh.gripBonus + Math.max(0, Math.min(3, st.handlingLevel)) * 0.1 + (st.spoiler ? 0.06 : 0);
  return { speedMult, gripMult };
}
