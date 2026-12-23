import { CITY_CELLS, WORLD_BOUNDS, LINES, CORE, type ArchId, type Cell } from './cityPlan';
import { UNDERCROFT, type Pt } from './crime';

export interface Stop { id: string; name: string; x: number; z: number }
const used = new Set<string>([UNDERCROFT.id]);
/** Nearest unused block to a spot (optionally of certain kinds), so services never share a pavement. */
const claim = (x: number, z: number, kinds?: ArchId[]): Cell => {
  const c = CITY_CELLS.filter((q) => !used.has(q.id) && (!kinds || kinds.includes(q.arch))).sort((a, b) => Math.hypot(a.cx - x, a.cz - z) - Math.hypot(b.cx - x, b.cz - z))[0];
  used.add(c.id);
  return c;
};

/** City Hall is the grand civic building closest to the old centre. */
export const CITY_HALL: Cell = claim(0, -360, ['museum', 'library', 'opera']);
export const cityHallDoor = (): Pt => ({ x: CITY_HALL.cx, z: CITY_HALL.z1 + 1.2 });

const METRO_AT: [number, number][] = [[-560, -420], [560, -420], [40, -620], [-900, -800], [820, -900], [0, -1080], [-1000, -1400], [960, -1450], [120, -1700], [1000, -160], [-900, -160]];
export const METRO: Stop[] = [
  { id: 'm_old', name: 'Old Town Plaza', x: 62, z: 20.5 },
  ...METRO_AT.map(([x, z], i) => { const c = claim(x, z); return { id: `m_${i}`, name: c.name, x: c.cx, z: c.z1 + 1.35 }; }),
];

const FUEL_AT: [number, number][] = [[-190, -330], [250, -330], [-620, -700], [640, -700], [-60, -1300], [780, -1300], [-820, -1600], [600, -200], [-600, -200]];
export const FUEL: Stop[] = FUEL_AT.map(([x, z], i) => { const c = claim(x, z); return { id: `f_${i}`, name: `AVERON Fuel, ${c.name}`, x: c.cx, z: c.z1 + 4.4 }; });
export const FUEL_PRICE = 1.1; // per percent of a tank

/** Jeweller, bank, museum: the places worth robbing (see heist.ts). */
export const HEIST_CELLS: Cell[] = [claim(170, -360, ['mall', 'market', 'hotel']), claim(-140, -460, ['tower', 'twin', 'clock']), claim(-80, -640, ['museum', 'pyramid', 'opera'])];

// ---------- Traffic signals ----------
const CYCLE = 24;
const offsetAt = (ix: number, iz: number): number => ((ix + iz) % 2) * 5 + (ix % 3) * 2;
export type Light = 'green' | 'amber' | 'red';

/** Signal for one approach. Both roads share a cycle, with a short all-red gap between them. */
export function signal(ix: number, iz: number, alongZ: boolean, time: number): Light {
  const t = (((time + offsetAt(ix, iz) + (alongZ ? 0 : CYCLE / 2)) % CYCLE) + CYCLE) % CYCLE;
  return t < 8.6 ? 'green' : t < 10.8 ? 'amber' : 'red';
}
export const XS = LINES.xs.filter((x) => x >= WORLD_BOUNDS.minX && x <= WORLD_BOUNDS.maxX);
export const ZS = LINES.zs.filter((z) => z >= WORLD_BOUNDS.minZ);
/** Junctions exist everywhere except inside the old centre, which has its own lights. */
export const isJunction = (x: number, z: number): boolean => !(x > CORE.x0 - 12 && x < CORE.x1 + 12 && z > CORE.z0 - 12);
/** About a third of junctions have a red-light camera. */
export const hasCamera = (ix: number, iz: number): boolean => (ix * 7 + iz * 13) % 3 === 0;
