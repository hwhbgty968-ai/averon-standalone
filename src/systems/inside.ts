// What changes hands in prison: money you are not supposed to have, food you did not finish, favours, and one very small phone. Rules only.
import { DAY, type PrisonSave } from './prison';

export type Good = 'phone' | 'noodles' | 'pills' | 'word' | 'file';
/** Prices are in "bits": a hundred dollars, or one meal. A favour is worth two. */
export const GOODS: Record<Good, { name: string; bits: number; text: string }> = {
  phone: { name: 'A phone', bits: 3, text: 'The size of a thumb. It has been places. Link it to your old one and it is yours again, slowly.' },
  noodles: { name: 'Noodles', bits: 1, text: 'Chicken flavour. No chicken was involved.' },
  pills: { name: 'Painkillers', bits: 1, text: 'From the doctor, who thinks he gave them to somebody else.' },
  word: { name: 'A quiet word', bits: 2, text: 'Nobody will search your cell for three days. Do not ask who was asked.' },
  file: { name: 'A file', bits: 3, text: 'Baked into nothing. He just has a file. It makes leaving by yourself much less stupid.' },
};
export type Pay = 'money' | 'food' | 'favour';
export type Item = 'spanner' | 'spoon' | 'book' | 'soap' | 'football' | 'mug';
/** What the room calls the thing, and what it is wanted for. */
export const FETCH: Record<Item, { is: string; where: string; why: string }> = {
  spanner: { is: 'spanner', where: 'the workshop', why: 'There is a pipe I want to have a conversation with.' },
  spoon: { is: 'spoon', where: 'the canteen', why: 'Do not ask what for. All right: soup.' },
  book: { is: 'book', where: 'the wing', why: 'Mine has the last page missing, and I need to know if she marries him.' },
  soap: { is: 'soap', where: 'the laundry', why: 'It is for a man who carves. He is doing a swan.' },
  football: { is: 'football', where: 'the yard', why: 'It is not for football.' },
  mug: { is: 'mug', where: 'the wing', why: 'Somebody important has broken theirs.' },
};
export type Favour = { kind: 'fetch'; item: Item } | { kind: 'carry' | 'thump'; who: string; name: string };
export interface Pocket {
  /** Prison money. The real kind is in a bank with your name on it, outside. */
  purse: number;
  meals: number;
  /** Favours he owes you. */
  owed: number;
  job: Favour | null;
  /** A phone you should not have: how much of your old one is on it, 0 to 1. */
  phone: number | null;
  file: boolean;
  /** No searches until this moment on the prison clock. */
  quiet: number;
  saved: number;
  searched: number;
}
export const newPocket = (): Pocket => ({ purse: 0, meals: 0, owed: 0, job: null, phone: null, file: false, quiet: 0, saved: -1, searched: 0 });
export const pocket = (p: PrisonSave): Pocket => (p.pocket ??= newPocket());

/** What it costs each way. Through a vent, in Blackmere, everything is double and nobody needs favours. */
export const price = (g: Good, how: Pay, dear = false): number => { const b = GOODS[g].bits * (dear ? 2 : 1); return how === 'money' ? b * 100 : how === 'food' ? b : Math.ceil(b / 2); };
export const has = (k: Pocket, g: Good): boolean => (g === 'phone' ? k.phone !== null : g === 'file' ? k.file : false);
export const canPay = (k: Pocket, g: Good, how: Pay, dear = false): boolean => (how === 'money' ? k.purse : how === 'food' ? k.meals : dear ? 0 : k.owed) >= price(g, how, dear);
export function buy(p: PrisonSave, g: Good, how: Pay, dear = false): boolean {
  const k = pocket(p);
  if (has(k, g) || !canPay(k, g, how, dear)) return false;
  const n = price(g, how, dear);
  if (how === 'money') k.purse -= n; else if (how === 'food') k.meals -= n; else k.owed -= n;
  if (g === 'phone') k.phone = 0;
  if (g === 'file') k.file = true;
  if (g === 'word') k.quiet = Math.max(k.quiet, p.clock) + DAY * 3;
  return true;
}

/** He always wants something. `folk` are people he can send you to. */
export function nextFavour(folk: { id: string; name: string }[], rnd: () => number = Math.random): Favour {
  const r = rnd(), who = folk[Math.floor(rnd() * folk.length)], items = Object.keys(FETCH) as Item[];
  if (!who || r < 0.5) return { kind: 'fetch', item: items[Math.floor(rnd() * items.length)] };
  return { kind: r < 0.8 ? 'carry' : 'thump', who: who.id, name: who.name };
}
export function finish(p: PrisonSave): void { const k = pocket(p); k.job = null; k.owed++; p.name = Math.min(100, p.name + 2); }

/** Seconds for a thumb-sized phone to learn who you are. It only works when nobody in uniform is near. */
export const LINK_SEC = 150;
export function link(k: Pocket, dt: number, guard: number): 'none' | 'step' | 'done' {
  if (k.phone === null || k.phone >= 1 || guard < 5) return 'none';
  const was = k.phone;
  k.phone = Math.min(1, k.phone + dt / LINK_SEC);
  return k.phone >= 1 ? 'done' : Math.floor(k.phone * 4) > Math.floor(was * 4) ? 'step' : 'none';
}
export const linked = (k: Pocket): boolean => (k.phone ?? 0) >= 1;
/** A guard this close sees the light on your face. */
export const SEEN_AT = 6;
export function lose(k: Pocket): string[] {
  const out = [...(k.phone !== null ? ['the phone'] : []), ...(k.file ? ['the file'] : []), ...(k.job?.kind === 'carry' ? ['the parcel'] : [])];
  k.phone = null; k.file = false;
  if (k.job?.kind === 'carry') k.job = null;
  return out;
}
/** Roll call. People who behave are searched less, and people with friends not at all. */
export function search(p: PrisonSave, rnd: () => number = Math.random): string[] | null {
  const k = pocket(p);
  if (p.clock < k.quiet || rnd() > (p.black ? 0.12 : p.conduct >= 60 ? 0.12 : p.conduct >= 40 ? 0.22 : 0.4)) return null;
  k.searched++;
  return lose(k);
}

// ---------------------------------------------------------------- Blackmere: maximum security
/** How many times they will put you in the block before they give up on you. */
export const STRIKES = 2;
/** Moved to the other place. They keep nothing of yours but your money, which they count twice. */
export function toBlackmere(p: PrisonSave, days: number): void {
  p.black = true; p.max = true; p.maxLeft = Math.max(p.maxLeft, days * DAY);
  p.strikes = 0; delete p.plan;
  if (p.pocket) { lose(p.pocket); p.pocket.job = null; p.pocket.meals = 0; }
}
/** One hour outside the cell each day, while everybody in Greywater is in the yard. */
export const outHour = (slot: string): boolean => slot === 'yard';

// ---------------------------------------------------------------- Death row
export const ROW_DAYS = 6;
export interface Row { left: number; ev: number; dug: number; appeal: 0 | 1; letter: 0 | 1; sorry: number; said?: string }
/** The worst things, more than once. One bad night is not enough. */
export function worst(c: Partial<Record<string, number>>): boolean {
  const n = (c.murder ?? 0) + (c.conspiracy ?? 0) + (c.gang_kill ?? 0) * 0.5;
  return n >= 4 || (n >= 2 && (c.shot_officer ?? 0) >= 2);
}
export const newRow = (evidence: number): Row => ({ left: ROW_DAYS * DAY, ev: evidence, dug: -1, appeal: 0, letter: 0, sorry: 0 });
export const DIG = { cost: 3000, sec: DAY } as const, APPEAL = 5000;
export const dug = (r: Row): boolean => r.dug === 0;
export const appealOdds = (r: Row, conduct: number): number => Math.min(0.85, 0.18 + (100 - r.ev) / 260 + conduct / 500 + (dug(r) ? 0.25 : 0));
export const letterOdds = (r: Row, conduct: number, friends: number): number => Math.min(0.7, 0.05 + conduct / 400 + Math.min(4, friends) * 0.07 + Math.min(3, r.sorry) * 0.05);
/** The telephone on the wall, at the very end. */
export const lastCall = (r: Row, conduct: number): number => 0.06 + conduct / 1000 + Math.min(3, r.sorry) * 0.03;
export type RowEvent = 'dug' | 'day' | 'last' | 'end';
export function tickRow(r: Row, dt = 1): RowEvent[] {
  const out: RowEvent[] = [], was = r.left;
  r.left = Math.max(0, r.left - dt);
  if (r.dug > 0 && (r.dug = Math.max(0, r.dug - dt)) === 0) out.push('dug');
  if (Math.ceil(r.left / DAY) < Math.ceil(was / DAY) && r.left > 0) out.push(r.left <= DAY ? 'last' : 'day');
  if (r.left === 0 && was > 0) out.push('end');
  return out;
}
