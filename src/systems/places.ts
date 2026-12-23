// Named places for the GPS, plus where each home physically sits in the world.

export interface Place {
  id: string;
  name: string;
  kind: 'Homes' | 'Venues' | 'Work' | 'Landmarks' | 'People' | 'Transport' | 'Districts' | 'Harbour' | 'Out of town';
  x: number;
  z: number;
}

export type HomeStyle = 'block' | 'townhouse' | 'house' | 'villa' | 'beach' | 'estate';

export interface HomeSite {
  id: string;
  x: number; // plot centre
  z: number;
  w: number; // footprint width
  d: number; // footprint depth
  floors: number;
  style: HomeStyle;
  wall: string;
  roof: string;
}

// Doors face +z. Willow Heights sits north (z -285), Coral Bay sits south near the water (z 150).
export const HOME_SITES: HomeSite[] = [
  { id: 'midtown_loft', x: -20, z: -285, w: 16, d: 14, floors: 4, style: 'block', wall: '#b9a58c', roof: '#4b5563' },
  { id: 'willow_townhouse', x: 16, z: -285, w: 11, d: 12, floors: 3, style: 'townhouse', wall: '#a4533e', roof: '#3b3f4a' },
  { id: 'family_house', x: 56, z: -285, w: 16, d: 12, floors: 2, style: 'house', wall: '#e8e0d0', roof: '#7a3b2e' },
  { id: 'hillside_villa', x: 104, z: -285, w: 26, d: 16, floors: 2, style: 'villa', wall: '#ece8e1', roof: '#2d3340' },
  { id: 'grand_estate', x: -150, z: -285, w: 40, d: 20, floors: 3, style: 'estate', wall: '#e6dcc6', roof: '#4a3b34' },
  { id: 'waterfront_condo', x: -8, z: 150, w: 15, d: 15, floors: 9, style: 'block', wall: '#7fb8c9', roof: '#334155' },
  { id: 'beach_villa', x: 60, z: 150, w: 30, d: 16, floors: 2, style: 'beach', wall: '#f8fafc', roof: '#cbd5e1' },
];

export function homeDoor(id: string): { x: number; z: number } | null {
  const h = HOME_SITES.find((s) => s.id === id);
  if (h) return { x: h.x, z: h.z + h.d / 2 + 4 };
  if (id === 'starter_apartment' || id === 'community_shelter') return { x: -25, z: 20.5 };
  return null;
}

/** Where the front door is, as a point just outside it. */
export function homeEntrance(id: string): { x: number; z: number } {
  const h = HOME_SITES.find((s) => s.id === id);
  if (!h) return { x: -25, z: 20.5 };
  const dx = h.style === 'house' ? -2.5 : h.style === 'beach' ? -h.w / 2 + 3 : 0;
  return { x: h.x + dx, z: h.z + h.d / 2 + 0.9 };
}

export const HOME_UPGRADES = [
  { level: 1, name: 'Garden & lighting', pct: 0.08, secs: 45, adds: 'hedges, flower beds, lamps and a tree' },
  { level: 2, name: 'Extension & solar', pct: 0.15, secs: 70, adds: 'a side extension, solar panels and a driveway' },
  { level: 3, name: 'Pool & grand gate', pct: 0.25, secs: 100, adds: 'a swimming pool, gate pillars and a statue' },
];

const VENUE_X = (i: number) => -25 + i * 10;

export const STATIC_PLACES: Place[] = [
  { id: 'v_gilded_lion', name: 'The Gilded Lion Pub', kind: 'Venues', x: VENUE_X(0), z: 28 },
  { id: 'v_bella_cucina', name: 'Bella Cucina', kind: 'Venues', x: VENUE_X(1), z: 28 },
  { id: 'v_burger_barn', name: 'Burger Barn', kind: 'Venues', x: VENUE_X(2), z: 28 },
  { id: 'v_mart247', name: '24/7 Mart', kind: 'Venues', x: VENUE_X(3), z: 28 },
  { id: 'v_city_clinic', name: 'City Clinic', kind: 'Venues', x: VENUE_X(4), z: 28 },
  { id: 'v_grand_hotel', name: 'Grand Hotel', kind: 'Venues', x: VENUE_X(5), z: 28 },
  { id: 'v_police', name: 'AVERON Police Station', kind: 'Venues', x: VENUE_X(6), z: 28 },
  { id: 'l_business', name: 'Business Centre', kind: 'Landmarks', x: 6, z: -38 },
  { id: 'l_exchange', name: 'AVERON Stock Exchange', kind: 'Landmarks', x: 36, z: -31 },
  { id: 'l_fountain', name: 'Central Plaza Fountain', kind: 'Landmarks', x: -8, z: -16 },
  { id: 'l_cafe', name: 'Plaza Cafe', kind: 'Landmarks', x: 25, z: -26 },
  { id: 'w_tech', name: 'Tech Campus (work)', kind: 'Work', x: 38, z: -38 },
  { id: 'w_realestate', name: 'Real Estate Office (work)', kind: 'Work', x: -32, z: -38 },
  { id: 'w_transport', name: 'Transport Depot (work)', kind: 'Work', x: 70, z: 25 },
  { id: 'p_maya', name: 'Maya Lin, Architect', kind: 'People', x: -18, z: -22 },
];

/** Pick the place a free-text message is talking about. */
export function findPlaceByText(text: string, places: Place[]): Place | null {
  const t = text.toLowerCase();
  const alias: [RegExp, string][] = [
    [/\b(pub|bar|lion|drink)\b/, 'v_gilded_lion'],
    [/\b(restaurant|cucina|italian|dinner)\b/, 'v_bella_cucina'],
    [/\b(burger|fast food)\b/, 'v_burger_barn'],
    [/\b(mart|shop|store|groceries)\b/, 'v_mart247'],
    [/\b(clinic|doctor|hospital)\b/, 'v_city_clinic'],
    [/\b(hotel)\b/, 'v_grand_hotel'],
    [/\b(police|station|cops)\b/, 'v_police'],
    [/\b(business|office)\b/, 'l_business'],
    [/\b(exchange|stocks|asx)\b/, 'l_exchange'],
    [/\b(fountain|plaza)\b/, 'l_fountain'],
    [/\b(cafe|coffee)\b/, 'l_cafe'],
    [/\b(maya|architect)\b/, 'p_maya'],
    [/\b(tech|campus)\b/, 'w_tech'],
    [/\b(depot|transport)\b/, 'w_transport'],
    [/\b(marina|boat hire|boats?)\b/, 'port_marina'],
    [/\b(fish|rosa)\b/, 'port_market'],
    [/\b(ferry|island)\b/, 'port_ferry'],
    [/\b(port|harbour|harbor|docks?|quay)\b/, 'port_office'],
  ];
  for (const [re, id] of alias) if (re.test(t)) return places.find((p) => p.id === id) ?? null;
  let best: Place | null = null;
  let bestScore = 0;
  for (const p of places) {
    let score = 0;
    for (const w of p.name.toLowerCase().split(/[^a-z0-9]+/)) if (w.length > 3 && t.includes(w)) score += w.length;
    if (score > bestScore) {
      best = p;
      bestScore = score;
    }
  }
  return best;
}
