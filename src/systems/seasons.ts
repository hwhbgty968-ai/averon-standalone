// The year in AVERON: four seasons of three days. Each one gives you something and takes something back.
export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';
export const SEASON_DAYS = 3;
type Trade = 'food' | 'shop' | 'tech' | 'move' | 'fun' | 'help' | 'make';
export interface Season {
  id: SeasonId; name: string;
  /** Chance of a clear spell, and of a storm. The rest is rain, or snow. */
  clear: number; storm: number;
  /** How much each kind of business sells. */
  trade: Partial<Record<Trade, number>>;
  /** Household bills, how fast you get hungry, and what being outside costs you. */
  bills: number; hunger: number; tiring: number; mood: number;
  up: string; down: string; open: string;
  feast: { name: string; text: string; trade: number };
}
export const SEASONS: Season[] = [
  { id: 'spring', name: 'Spring', clear: 0.46, storm: 0.08, trade: { shop: 1.06, help: 1.12, move: 1.04, food: 1.02 }, bills: 0.95, hunger: 1, tiring: 0.92, mood: 0.006,
    up: 'Everybody is in a better mood, builders and services are busy, and you tire less.', down: 'It rains whenever it feels like it, and the roads are wet for half the day.',
    open: 'The blossom is out along the boulevard. So is everybody\'s hay fever.', feast: { name: 'Blossom Day', text: 'Nobody does any work and everybody sells flowers.', trade: 1.2 } },
  { id: 'summer', name: 'Summer', clear: 0.82, storm: 0.07, trade: { food: 1.12, fun: 1.24, shop: 1.05, tech: 0.94, help: 0.95 }, bills: 1.1, hunger: 1.12, tiring: 1.35, mood: 0.003,
    up: 'Tourists. Bars, restaurants and clubs have the best weeks of their year, and the evenings are long.', down: 'The heat wears you out, tempers are short, and the air conditioning runs up the bills.',
    open: 'The first tourists have been seen, holding maps upside down.', feast: { name: 'Midsummer Night', text: 'Fireworks over the bay, and nobody goes home.', trade: 1.35 } },
  { id: 'autumn', name: 'Autumn', clear: 0.4, storm: 0.24, trade: { tech: 1.12, shop: 1.04, make: 1.12, fun: 0.9, food: 1.02 }, bills: 1.1, hunger: 0.94, tiring: 1, mood: -0.002,
    up: 'Offices and factories are at full stretch, and the harvest fills you up for longer.', down: 'Storm season. Wet leaves are as slippery as soap, and the bars go quiet.',
    open: 'The leaves have turned. The council has bought one broom.', feast: { name: 'Harvest Supper', text: 'Long tables down the middle of the street, and far too much pumpkin.', trade: 1.2 } },
  { id: 'winter', name: 'Winter', clear: 0.42, storm: 0.1, trade: { shop: 1.2, fun: 1.04, food: 0.95, move: 0.9, make: 0.94, help: 0.92 }, bills: 1.6, hunger: 1.22, tiring: 1.15, mood: -0.006,
    up: 'Shops sell more than in any other season, and half the people you owe have gone skiing.', down: 'Heating costs a fortune, the cold makes you hungry, it is dark early and the roads are ice.',
    open: 'Snow on the palm trees. Nobody can explain it and everybody has photographed it.', feast: { name: 'The Long Night', text: 'The longest night of the year, so the city lights all of it.', trade: 1.4 } },
];
const YEAR = SEASONS.length * SEASON_DAYS;
const mod = (n: number, m: number): number => ((n % m) + m) % m;
export const seasonOf = (day: number): Season => SEASONS[Math.floor(mod(day, YEAR) / SEASON_DAYS)];
export const dayOf = (day: number): number => mod(day, SEASON_DAYS) + 1;
export const yearOf = (day: number): number => Math.floor(Math.max(0, day) / YEAR) + 1;
/** The last day of a season is a holiday. */
export const feastOn = (day: number): Season['feast'] | null => (dayOf(day) === SEASON_DAYS ? seasonOf(day).feast : null);
export const dateWord = (day: number): string => `${seasonOf(day).name}, day ${dayOf(day)}`;

const KIND: Record<string, Trade> = { 'Food & Restaurants': 'food', Hospitality: 'fun', 'Retail & Cafe': 'shop', Retail: 'shop', Technology: 'tech', 'Transport & Warehouse': 'move', Industry: 'make', Leisure: 'fun', Nightlife: 'fun', Services: 'help' };
export function tradeAt(day: number, industry: string): number {
  const k = KIND[industry];
  return (k ? seasonOf(day).trade[k] ?? 1 : 1) * (feastOn(day)?.trade ?? 1);
}

const ramp = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export interface Look { /** Turned leaves. */ leaf: number; cold: number; /** Yellow grass. */ dry: number; bloom: number }
/** How far through each change the city is, so that nothing flips over at midnight. */
export function lookAt(day: number, hour: number): Look {
  const y = mod(day + hour / 24, YEAR) / SEASON_DAYS;
  const span = (a: number, b: number, c: number, d: number): number => ramp(a, b, y) * (1 - ramp(c, d, y));
  return { bloom: span(0.05, 0.25, 0.75, 1.05), dry: span(1.2, 1.6, 1.95, 2.2), leaf: span(1.95, 2.3, 2.92, 3.08), cold: Math.max(span(2.94, 3.15, 3.92, 4.1), 1 - ramp(-0.08, 0.1, y)) * (y > 1 && y < 2.9 ? 0 : 1) };
}
/** Shorter days in winter, long evenings in summer. Midday and midnight stay where they are. */
export function sunTime(hour: number, look: Look): number {
  const h = (mod(hour, 24) - 12) / 12, p = 1 + 0.16 * Math.max(look.dry, look.bloom * 0.35) - 0.17 * look.cold;
  return mod(12 + Math.sign(h) * Math.pow(Math.abs(h), p) * 12, 24);
}
/** What the road does under you: ice when it is cold, soap when the leaves are wet. */
export const gripAt = (look: Look, lying: number, wet: number): number => Math.max(0.6, 1 - 0.14 * wet - 0.2 * Math.max(look.cold * 0.35, lying) - 0.09 * look.leaf * wet);
