// Downside: the city under the city. The Undercroft is only its front room. Down the long stair there are streets,
// a market, a school, a harbour nobody has charted, and five houses that run it between them. Rules only.

import { type StuffId } from './shady';

// ---------------------------------------------------------------- The five houses

export type HouseId = 'gardeners' | 'ferry' | 'whisper' | 'velvet' | 'market';
export interface House { id: HouseId; name: string; head: string; what: string; hex: string; perks: [at: number, text: string][] }
export const HOUSES: House[] = [
  { id: 'gardeners', name: 'The Gardeners', head: 'Mother Fennel', hex: '#b47cff', what: 'Grow Ember, Drift and Hush under violet light, and never touch any of it.',
    perks: [[25, 'Hush, by the case. Everything 8% cheaper.'], [60, 'Room for twelve more cases. Everything 16% cheaper.'], [100, 'A share of the harvest, every day.']] },
  { id: 'ferry', name: 'The Ferrymen', head: 'Captain Osk', hex: '#5ac8d8', what: 'Bring things in by a river that is not on any map.',
    perks: [[25, 'Dealers pay 8% more for what you bring them.'], [60, 'The night boat: gone from the police in one go, every few minutes.'], [100, 'A share of the cargo, every day.']] },
  { id: 'whisper', name: 'The Whisperers', head: 'Lark', hex: '#ffd27a', what: 'Have a person in every building that matters. Some of the people do not know it.',
    perks: [[20, 'A second spy.'], [45, 'A third and a fourth.'], [80, 'All six posts, and spies who recover twice as fast.']] },
  { id: 'velvet', name: 'The Velvet', head: 'The Countess', hex: '#ff5a7a', what: 'Cards, music, credit, and money that comes out cleaner than it went in.',
    perks: [[25, 'Washes your money for 8%.'], [60, 'The high table.'], [100, 'A share of the house, every day.']] },
  { id: 'market', name: 'The Night Market', head: 'Tully Brass', hex: '#ffb347', what: 'Sells anything that has been lost, forged, found or borrowed for good.',
    perks: [[25, 'New papers at half price.'], [60, 'The first look at what fell off a lorry, every day.'], [100, 'A share of the stalls, every day.']] },
];
export const houseOf = (id: HouseId): House => HOUSES.find((h) => h.id === id)!;
export const SHARE = 1_800;

// ---------------------------------------------------------------- What the city needs

export interface Work { id: string; name: string; text: string; cost: number; gain: number; tier: number; after: string }
/** Things you can pay for down there. Each one can be seen, and each one stays. */
export const WORKS: Work[] = [
  { id: 'lamps', name: 'Light the Rows', text: 'The streets where people live are dark after nine. They would like them not to be.', cost: 4_000, gain: 10, tier: 0, after: 'Somebody has painted your initials on the last lamp, very small, where only a child would see.' },
  { id: 'school', name: 'A roof for the school', text: 'It rains indoors. The teacher has turned this into a lesson about rain, but there is a limit.', cost: 12_000, gain: 16, tier: 1, after: 'They sang you something. It had eleven verses. You stood there for all of them.' },
  { id: 'dock', name: 'Raise the dock', text: 'Osk loads by hand, up to his waist. A dock that stayed above the water would double what comes in.', cost: 26_000, gain: 22, tier: 2, after: 'Captain Osk walked the length of it twice, jumped on it once, and nodded.' },
  { id: 'clock', name: 'Start the clock', text: 'The station clock in the square stopped in the Flood. Nobody has dared to be the one to start it.', cost: 60_000, gain: 40, tier: 3, after: 'It struck once. Nine thousand people stopped where they were, and then somebody laughed, and then everybody did.' },
];

// ---------------------------------------------------------------- The trade

/** One more made-up thing, only sold by the case and only by people who have been introduced. */
export type GoodsId = StuffId | 'hush';
export interface Goods { id: GoodsId; name: string; base: number; trust: number; text: string }
export const GOODS: Goods[] = [
  { id: 'drift', name: 'Drift', base: 170, trust: 0, text: 'Pale blue. Sells itself in the parks.' },
  { id: 'ember', name: 'Ember', base: 240, trust: 0, text: 'Orange, and warm to the touch. The offices cannot get enough.' },
  { id: 'hush', name: 'Hush', base: 520, trust: 25, text: 'White, and very quiet. People who use it do not talk about it. People who use it do not talk.' },
];
export const goodsOf = (id: GoodsId): Goods => GOODS.find((g) => g.id === id)!;
export const BUYERS = ['mouse', 'tick', 'grey', 'lou'] as const;
export type BuyerId = (typeof BUYERS)[number];
/** What each of them can shift. */
export const TASTE: Record<BuyerId, Record<GoodsId, number>> = {
  mouse: { drift: 1.25, ember: 0.95, hush: 0.7 }, tick: { drift: 0.9, ember: 1.25, hush: 0.9 }, grey: { drift: 0.85, ember: 1, hush: 1.35 }, lou: { drift: 1, ember: 1.05, hush: 1.05 },
};
/** The same number all day, a different one tomorrow. */
export const swing = (seed: string, day: number): number => { let h = 2166136261 ^ (day * 7919); for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };

export interface DeepSave {
  /** You have been down the long stair. */
  seen: boolean;
  houses: Record<HouseId, number>;
  stock: Record<GoodsId, number>;
  /** What the cases cost you, so the profit can be shown honestly. */
  paid: Record<GoodsId, number>;
  /** How full each dealer's cupboard is. */
  full: Record<string, number>;
  spies: Spy[];
  works: string[];
  rest: Record<string, number>;
  /** The last day the houses sent an envelope. */
  day: number;
  sold: number;
  jobs: number;
}
export const newDeep = (): DeepSave => ({ seen: false, houses: { gardeners: 0, ferry: 0, whisper: 0, velvet: 0, market: 0 }, stock: { ember: 0, drift: 0, hush: 0 }, paid: { ember: 0, drift: 0, hush: 0 }, full: {}, spies: [], works: [], rest: {}, day: -1, sold: 0, jobs: 0 });
export const standingWith = (d: DeepSave, h: HouseId): number => d.houses[h] ?? 0;
export function please(d: DeepSave, h: HouseId, by: number): string | null {
  const was = standingWith(d, h), now = (d.houses[h] = Math.max(0, Math.min(120, was + by)));
  return houseOf(h).perks.find(([at]) => was < at && now >= at)?.[1] ?? null;
}
export const cases = (d: DeepSave): number => GOODS.reduce((a, g) => a + (d.stock[g.id] ?? 0), 0);
export const room = (d: DeepSave): number => 12 + (standingWith(d, 'gardeners') >= 60 ? 12 : 0) + (d.works.includes('dock') ? 12 : 0);

export function wholesale(d: DeepSave, id: GoodsId, day: number): number {
  const v = standingWith(d, 'gardeners'), off = v >= 60 ? 0.84 : v >= 25 ? 0.92 : 1;
  return Math.round((goodsOf(id).base * (0.84 + swing(`w${id}`, day) * 0.34) * off) / 5) * 5;
}
/** What a dealer would give for the next case. Every one you sell them, they want the next one a little less. */
export function retail(d: DeepSave, id: GoodsId, who: BuyerId, day: number, customs = false): number {
  const dry = swing(`dry${who}${id}`, day) > 0.86 ? 1.5 : 1, fill = Math.max(0.4, 1 - (d.full[who] ?? 0) * 0.055);
  return Math.round((goodsOf(id).base * 1.42 * TASTE[who][id] * (0.86 + swing(`r${who}${id}`, day) * 0.34) * dry * fill * (standingWith(d, 'ferry') >= 25 ? 1.08 : 1) * (customs ? 1.12 : 1)) / 5) * 5;
}
export const isDry = (id: GoodsId, who: BuyerId, day: number): boolean => swing(`dry${who}${id}`, day) > 0.86;
export function load(d: DeepSave, id: GoodsId, n: number, each: number): number {
  const k = Math.min(n, room(d) - cases(d));
  if (k <= 0 || standingWith(d, 'gardeners') < goodsOf(id).trust) return 0;
  d.stock[id] += k; d.paid[id] += k * each;
  return k;
}
export function sell(d: DeepSave, id: GoodsId, who: BuyerId, n: number, day: number, customs = false): { n: number; got: number; made: number } {
  let got = 0, k = 0;
  const each = d.stock[id] ? d.paid[id] / d.stock[id] : 0;
  while (k < n && d.stock[id] > 0) { got += retail(d, id, who, day, customs); d.stock[id]--; d.full[who] = (d.full[who] ?? 0) + 1; k++; }
  d.paid[id] = d.stock[id] ? d.paid[id] - each * k : 0;
  d.sold += k;
  return { n: k, got, made: Math.round(got - each * k) };
}
/** Everything you were carrying, gone. */
export function seize(d: DeepSave): number { const n = cases(d); for (const g of GOODS) { d.stock[g.id] = 0; d.paid[g.id] = 0; } return n; }

// ---------------------------------------------------------------- Spies in high places

export type PostId = 'control' | 'court' | 'hall' | 'herald' | 'customs' | 'gsa';
export interface Post { id: PostId; name: string; where: string; people: string[]; cost: number; tier: number; text: string; ask: { name: string; text: string; burn: number; rest: number } }
export const POSTS: Post[] = [
  { id: 'control', name: 'The control room', where: 'Averon Police', people: ['Sergeant Dunmore', 'Inspector Hale', 'Constable Priya Nair'], cost: 3_500, tier: 0,
    text: 'Reads out the wrong street now and then. Police give up on you a third sooner.', ask: { name: 'Send them the other way', text: 'Every car goes to the far side of the city. Only works while nobody can see you.', burn: 34, rest: 240 } },
  { id: 'herald', name: 'The night desk', where: 'The Averon Herald', people: ['Mr Pomfret', 'Dilys Crane', 'Subeditor Okoro'], cost: 5_000, tier: 0,
    text: 'Leaves your name out. Whatever interest people upstairs have in you fades half as fast again.', ask: { name: 'Bury a story', text: 'A cat wins a prize on page one. Nobody turns over.', burn: 28, rest: 300 } },
  { id: 'customs', name: 'The harbour stamp', where: 'Customs House', people: ['Officer Tamsin Roe', 'Old Bartley', 'Mr Ferreira'], cost: 9_000, tier: 1,
    text: 'Looks at the ceiling at the right moment. Your cases sell for 12% more, because they are better.', ask: { name: 'A crate nobody opened', text: 'It says PIANO on the side. It is not a piano. About $6,000, in used notes.', burn: 36, rest: 420 } },
  { id: 'court', name: 'The clerk of the court', where: 'Averon Courthouse', people: ['Miss Abernathy', 'Clerk Osei', 'Mr Lindqvist'], cost: 14_000, tier: 1,
    text: 'Mislays a page every few minutes. Evidence against you slowly thins out.', ask: { name: 'Lose half the file', text: 'There was a small flood in one drawer. It was a very accurate flood.', burn: 42, rest: 420 } },
  { id: 'hall', name: 'The private office', where: 'City Hall', people: ['Deputy Mayor Quist', 'Sir Alan Pye', 'Secretary Morrow'], cost: 24_000, tier: 2,
    text: 'Recommends people. Every business you own is 6% busier, and your operations are 15% harder to notice.', ask: { name: 'A city contract', text: 'The city pays you for a bridge. There is no bridge. Up to $15,000 of dirty money comes back clean.', burn: 38, rest: 480 } },
  { id: 'gsa', name: 'The ninth floor', where: 'An office that does not exist', people: ['Somebody called Reed', 'A woman with no badge', 'The man who does the lamps'], cost: 40_000, tier: 3,
    text: 'Agents show on your map before they mean you to see them, and take half as much interest in you.', ask: { name: 'The wrong address', text: 'Eleven agents surround a bakery. Whatever hunt is on, it stops.', burn: 50, rest: 480 } },
];
export const postOf = (id: PostId): Post => POSTS.find((p) => p.id === id)!;
export interface Spy { post: PostId; name: string; cover: number }
export const slots = (d: DeepSave): number => { const v = standingWith(d, 'whisper'); return v >= 80 ? 6 : v >= 45 ? 4 : v >= 20 ? 2 : 1; };
export const has = (d: DeepSave | undefined, id: PostId): boolean => !!d?.spies.some((s) => s.post === id);
export function place(d: DeepSave, id: PostId, rnd: () => number = Math.random): Spy | null {
  if (has(d, id) || d.spies.length >= slots(d) || d.rest[`burnt_${id}`]) return null;
  const p = postOf(id), s: Spy = { post: id, name: p.people[Math.floor(rnd() * p.people.length)], cover: 70 };
  d.spies.push(s);
  return s;
}
/** Ask one of them for something. It costs them a little of what keeps them safe. */
export function lean(d: DeepSave, id: PostId): boolean {
  const s = d.spies.find((q) => q.post === id), a = postOf(id).ask;
  if (!s || d.rest[`ask_${id}`]) return false;
  s.cover = Math.max(0, s.cover - a.burn); d.rest[`ask_${id}`] = a.rest;
  return true;
}
/** Once a second. Returns anybody who has just been found out. */
export function tickDeep(d: DeepSave, rnd: () => number = Math.random): Spy | null {
  for (const k of Object.keys(d.rest)) if ((d.rest[k] -= 1) <= 0) delete d.rest[k];
  for (const k of Object.keys(d.full)) if ((d.full[k] -= 1 / 45) <= 0) delete d.full[k];
  const fast = standingWith(d, 'whisper') >= 80 ? 2 : 1;
  let out: Spy | null = null;
  for (const s of d.spies) { s.cover = Math.min(100, s.cover + 0.05 * fast); if (s.cover < 30 && rnd() < (30 - s.cover) * 0.00022) out = s; }
  if (out) { d.spies = d.spies.filter((s) => s !== out); d.rest[`burnt_${out.post}`] = 600; }
  return out;
}

// ---------------------------------------------------------------- Work for the houses

export type JobKind = 'watch' | 'tail' | 'raid' | 'guard' | 'plant' | 'fetch' | 'round';
export interface HouseJob { house: HouseId; kind: JobKind; title: string; text: string; pay: number; gain: number; from?: string; to?: string }
export const HOUSE_JOBS: HouseJob[] = [
  { house: 'gardeners', kind: 'fetch', title: 'Good soil', text: '"Forty bags of soil, dear. The best soil in this city is under a golf course, and I am not allowed in golf courses."', pay: 900, gain: 9, from: 'Collect the soil', to: 'Leave it at the loading door' },
  { house: 'gardeners', kind: 'raid', title: 'Weeds', text: '"Somebody is selling chalk and calling it mine. People are being ill. Go and pull them up, would you?"', pay: 2_300, gain: 14 },
  { house: 'ferry', kind: 'fetch', title: 'Low tide', text: '"There is a crate on the wrong side of a fence. I would like it on the right side of a fence."', pay: 1_100, gain: 9, from: 'Find the crate', to: 'Take it to the slipway' },
  { house: 'ferry', kind: 'round', title: 'Three lanterns', text: '"Drive past three doors and slow down at each. If a lamp goes out, that door is safe. Do not bring company."', pay: 1_700, gain: 12 },
  { house: 'whisper', kind: 'watch', title: 'A window', text: '"There is a curtain. I want to know who opens it." Lark is knitting something with a great many arms.', pay: 1_000, gain: 9 },
  { house: 'whisper', kind: 'plant', title: 'Ears', text: '"Three small things, in three dull places. They only listen. They are very good listeners."', pay: 1_600, gain: 12 },
  { house: 'velvet', kind: 'guard', title: 'A guest', text: '"He owes the house nothing, and everybody else a great deal. I want him home alive. He tips."', pay: 2_600, gain: 14 },
  { house: 'velvet', kind: 'tail', title: 'The lucky one', text: '"He has won nine nights in a row. I am delighted for him. I should like to know who he tells."', pay: 1_500, gain: 11 },
  { house: 'market', kind: 'fetch', title: 'Lost and found', text: '"It fell off a lorry. It is falling off at half past, so do not be late."', pay: 950, gain: 9, from: 'Wait for the lorry', to: 'Bring it to the back door' },
  { house: 'market', kind: 'raid', title: 'Rent', text: '"Some lads up top think the stalls owe them rent. I have written them a letter. You are the letter."', pay: 2_200, gain: 14 },
];
/** Two kinds of work from each house; they take turns. */
export const jobFor = (d: DeepSave, h: HouseId): HouseJob => { const l = HOUSE_JOBS.filter((j) => j.house === h); return l[d.jobs % l.length]; };
export const jobPay = (j: HouseJob, v: number): number => Math.round((j.pay * (1 + Math.min(v, 100) / 110)) / 50) * 50;

// ---------------------------------------------------------------- Twenty-one, by lamplight

export class TwentyOne {
  mine: number[] = [];
  house: number[] = [];
  over = false;
  constructor(private rnd: () => number = Math.random) { this.mine = [this.card(), this.card()]; this.house = [this.card(), this.card()]; if (sum(this.mine) === 21) this.stand(); }
  private card(): number { return 1 + Math.floor(this.rnd() * 13); }
  hit(): void { if (this.over) return; this.mine.push(this.card()); if (sum(this.mine) >= 21) this.stand(); }
  stand(): void { if (this.over) return; if (sum(this.mine) <= 21) while (sum(this.house) < 17) this.house.push(this.card()); this.over = true; }
  /** What comes back for each unit on the table: 0, 1, 2 or 2.5. */
  get pays(): number {
    const a = sum(this.mine), b = sum(this.house);
    if (a > 21) return 0;
    if (a === 21 && this.mine.length === 2 && !(b === 21 && this.house.length === 2)) return 2.5;
    return b > 21 || a > b ? 2 : a === b ? 1 : 0;
  }
}
export function sum(cards: number[]): number {
  let n = cards.reduce((a, c) => a + Math.min(10, c), 0);
  if (cards.includes(1) && n <= 11) n += 10;
  return n;
}
export const face = (c: number): string => (c === 1 ? 'A' : c > 10 ? 'JQK'[c - 11] : String(c));
