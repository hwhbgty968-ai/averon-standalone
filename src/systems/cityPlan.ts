// Pure city plan: where every block of the big city is, what it is, and what it's called.
// The old core (the original ~900 m city) is left alone; this fills everything around it.

export type District = 'downtown' | 'harbor' | 'campus' | 'suburb' | 'wild';

export type ArchId =
  | 'tower' | 'twin' | 'mall' | 'hospital' | 'hotel' | 'museum' | 'opera' | 'clock' | 'monument' | 'pyramid'
  | 'library' | 'market' | 'cathedral' | 'station' | 'mast' | 'factory' | 'warehouses' | 'containers' | 'power'
  | 'harbor' | 'skatepark' | 'campus' | 'stadium' | 'observatory' | 'greenhouse' | 'school' | 'lake' | 'houses'
  | 'apartments' | 'church' | 'golf' | 'forest' | 'windmill' | 'zoo' | 'fairground' | 'castle' | 'resort';

export interface Cell {
  id: string;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  cx: number;
  cz: number;
  w: number;
  d: number;
  district: District;
  arch: ArchId;
  name: string;
  variant: number;
  seed: number;
}

export const WORLD_BOUNDS = { minX: -1450, maxX: 1450, minZ: -1950, maxZ: 173 };
/** The original city. No new blocks are placed over it. */
export const CORE = { x0: -445, x1: 445, z0: -302 };
export const ROAD_W = 20;

function buildLines(): { xs: number[]; zs: number[] } {
  const xs: number[] = [-44];
  for (let x = -142; x > -1560; x -= 98) xs.unshift(x);
  for (const x of [50.67, 145.33, 240]) xs.push(x);
  for (let x = 338; x < 1560; x += 98) xs.push(x);
  const zs: number[] = [80, -13, -111, -209];
  for (let z = -319; z > -2060; z -= 98) zs.push(z);
  return { xs, zs };
}

export const LINES = buildLines();

const ADJ = ['Aurora', 'Beacon', 'Cedar', 'Dune', 'Ember', 'Falcon', 'Granite', 'Harbor', 'Iris', 'Juniper', 'Kestrel', 'Lumen', 'Meridian', 'Nova', 'Onyx', 'Pinnacle', 'Quartz', 'Raven', 'Summit', 'Tidewater', 'Umber', 'Vista', 'Willow', 'Zephyr', 'Alder', 'Birch', 'Crimson', 'Dawn', 'Eclipse', 'Frost', 'Golden', 'Horizon', 'Ivory', 'Jade', 'Kingsway', 'Lakeshore', 'Maple', 'Northgate', 'Orchid', 'Prairie', 'Quill', 'Ridge', 'Sterling', 'Thistle', 'Unity', 'Velvet', 'Westbrook', 'Yarrow', 'Zenith', 'Atlas', 'Bluebell', 'Coral', 'Delta', 'Everest', 'Fable', 'Gale', 'Haven', 'Indigo', 'Jasper', 'Keystone'];

export const NOUN: Record<ArchId, string> = {
  tower: 'Tower', twin: 'Twin Towers', mall: 'Mall', hospital: 'Hospital', hotel: 'Grand Hotel', museum: 'Museum', opera: 'Opera House',
  clock: 'Clock Square', monument: 'Monument', pyramid: 'Glass Pyramid', library: 'Library', market: 'Market Square', cathedral: 'Cathedral',
  station: 'Railway Station', mast: 'Broadcast Mast', factory: 'Works', warehouses: 'Warehouses', containers: 'Container Yard', power: 'Power Station',
  harbor: 'Dock', skatepark: 'Skate Park', campus: 'University', stadium: 'Stadium', observatory: 'Observatory', greenhouse: 'Botanical Gardens',
  school: 'School', lake: 'Lake Park', houses: 'Homes', apartments: 'Apartments', church: 'Chapel', golf: 'Golf Club', forest: 'Forest',
  windmill: 'Farm', zoo: 'Zoo', fairground: 'Fairground', castle: 'Castle', resort: 'Resort',
};

const POOLS: Record<District, ArchId[]> = {
  downtown: ['tower', 'twin', 'mall', 'hospital', 'hotel', 'museum', 'opera', 'clock', 'monument', 'pyramid', 'library', 'market', 'cathedral', 'station', 'mast', 'tower'],
  harbor: ['factory', 'warehouses', 'containers', 'power', 'harbor', 'station', 'skatepark', 'mast', 'mall', 'containers', 'factory'],
  campus: ['campus', 'library', 'stadium', 'observatory', 'museum', 'greenhouse', 'school', 'lake', 'skatepark', 'monument', 'clock', 'church'],
  suburb: ['houses', 'apartments', 'school', 'church', 'lake', 'market', 'golf', 'skatepark', 'library', 'hospital', 'cathedral', 'houses', 'houses', 'apartments'],
  wild: ['lake', 'forest', 'windmill', 'golf', 'zoo', 'fairground', 'castle', 'resort', 'observatory', 'greenhouse', 'stadium', 'windmill'],
};

export const DISTRICT_NAME: Record<District, string> = {
  downtown: 'Downtown North',
  harbor: 'Eastside Docklands',
  campus: 'Westside Campus District',
  suburb: 'Green Suburbs',
  wild: 'Northern Lakes & Leisure',
};

export const DISTRICT_COLOR: Record<District, string> = {
  downtown: '#3b4a66',
  harbor: '#5a4a3a',
  campus: '#4a3b66',
  suburb: '#2f5a3a',
  wild: '#1f4a4a',
};

function districtOf(cx: number, cz: number): District {
  if (cz < -1300) return 'wild';
  if (Math.abs(cx) < 460) return cz > -850 ? 'downtown' : 'suburb';
  if (cz > -650) return cx > 0 ? 'harbor' : 'campus';
  return 'suburb';
}

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function build(): Cell[] {
  const { xs, zs } = LINES;
  const cells: Cell[] = [];
  const usage = new Map<string, number>();
  const archUse = new Map<ArchId, number>();
  const rows = new Map<string, ArchId>();
  const rnd = mulberry(20260);
  // go north to south, west to east so neighbours exist for the no-repeat rule
  for (let j = zs.length - 2; j >= 0; j--) {
    for (let i = 0; i < xs.length - 1; i++) {
      const x0 = xs[i] + ROAD_W / 2;
      const x1 = xs[i + 1] - ROAD_W / 2;
      const z0 = zs[j + 1] + ROAD_W / 2;
      const z1 = zs[j] - ROAD_W / 2;
      if (x0 < WORLD_BOUNDS.minX || x1 > WORLD_BOUNDS.maxX || z0 < WORLD_BOUNDS.minZ) continue;
      if (x1 > CORE.x0 && x0 < CORE.x1 && z1 > CORE.z0) continue;
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      const district = districtOf(cx, cz);
      const pool = POOLS[district];
      const left = rows.get(`${i - 1},${j}`);
      const up = rows.get(`${i},${j + 1}`);
      let best: ArchId = pool[0];
      let bestScore = 1e9;
      for (const a of pool) {
        const weight = pool.filter((x) => x === a).length;
        const used = (usage.get(`${district}:${a}`) ?? 0) / weight;
        const score = used + (a === left ? 50 : 0) + (a === up ? 50 : 0) + rnd() * 0.6;
        if (score < bestScore) {
          bestScore = score;
          best = a;
        }
      }
      rows.set(`${i},${j}`, best);
      usage.set(`${district}:${best}`, (usage.get(`${district}:${best}`) ?? 0) + 1);
      const k = archUse.get(best) ?? 0;
      archUse.set(best, k + 1);
      const roman = k >= ADJ.length ? ` ${['II', 'III', 'IV', 'V'][Math.min(3, Math.floor(k / ADJ.length) - 1)]}` : '';
      cells.push({
        id: `b${i}_${j}`,
        x0,
        x1,
        z0,
        z1,
        cx,
        cz,
        w: x1 - x0,
        d: z1 - z0,
        district,
        arch: best,
        name: `${ADJ[k % ADJ.length]} ${NOUN[best]}${roman}`,
        variant: k,
        seed: 1000 + i * 131 + j * 977,
      });
    }
  }
  return cells;
}

export const CITY_CELLS: Cell[] = build();

/** The block (if any) a world position is in. */
export function cellAt(x: number, z: number): Cell | null {
  for (const c of CITY_CELLS) if (x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1) return c;
  return null;
}
