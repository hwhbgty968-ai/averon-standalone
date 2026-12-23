// What you carry: two weapons, a bag with a weight limit, and somewhere to leave the rest. No graphics in here.
import { GUNS, type CrimeSave, type GunId } from './crime';

export type ItemId = 'bandage' | 'medkit' | 'plate' | 'bar' | 'water' | 'oil' | 'tyrekit' | 'jerry' | 'gloves' | 'mask' | 'burner' | 'shim';
export interface ItemDef {
  id: ItemId; name: string; blurb: string; kg: number; max: number; price: number;
  /** Who sells it. Silas takes dirty money, everybody else wants clean. */
  from: ('store' | 'clinic' | 'silas')[];
  /** Word on the button. Things without one work by themselves. */
  use?: string;
  /** Put on and taken off, rather than used up. */
  wear?: boolean;
  /** Police keep it if they arrest you. */
  hot?: boolean;
}
export const ITEMS: ItemDef[] = [
  { id: 'bandage', name: 'Bandage', blurb: 'Stops the bleeding. +22 health.', kg: 0.1, max: 6, price: 25, from: ['store', 'clinic'], use: 'Use' },
  { id: 'medkit', name: 'First aid kit', blurb: 'The proper red one. +60 health.', kg: 1.2, max: 2, price: 140, from: ['clinic'], use: 'Use' },
  { id: 'plate', name: 'Armour plate', blurb: 'Slides into the vest. +50 armour.', kg: 2.4, max: 3, price: 260, from: ['silas'], use: 'Fit', hot: true },
  { id: 'bar', name: 'Cereal bar', blurb: 'Mostly sugar. Eat it on the move.', kg: 0.1, max: 6, price: 4, from: ['store'], use: 'Eat' },
  { id: 'water', name: 'Bottle of water', blurb: 'Wakes you up, sobers you up a little.', kg: 0.5, max: 4, price: 3, from: ['store'], use: 'Drink' },
  { id: 'oil', name: 'Gun cleaning kit', blurb: 'Dirty guns jam. This is the cure for both guns you carry.', kg: 0.4, max: 3, price: 60, from: ['silas', 'store'], use: 'Clean guns' },
  { id: 'tyrekit', name: 'Tyre repair kit', blurb: 'Plugs a burst tyre where you stand. Stop the car first.', kg: 1.6, max: 2, price: 55, from: ['store'], use: 'Fix tyre' },
  { id: 'jerry', name: 'Jerry can', blurb: 'Half a tank, wherever you ran dry.', kg: 6, max: 1, price: 40, from: ['store'], use: 'Pour in' },
  { id: 'gloves', name: 'Thin gloves', blurb: 'Worn: you leave no fingerprints on anything you steal.', kg: 0.1, max: 1, price: 30, from: ['store', 'silas'], wear: true },
  { id: 'mask', name: 'Ski mask', blurb: 'Worn: witnesses can say what you did, but not who you are.', kg: 0.1, max: 1, price: 120, from: ['silas'], wear: true, hot: true },
  { id: 'burner', name: 'Burner phone', blurb: 'One call, no records. Used by itself when you order something you should not.', kg: 0.2, max: 2, price: 180, from: ['silas'], hot: true },
  { id: 'shim', name: 'Handcuff shim', blurb: 'A sliver of steel inside your shoe. They never find it, and a cell door is only a big handcuff.', kg: 0, max: 1, price: 400, from: ['silas'] },
];
export const itemDef = (id: ItemId): ItemDef => ITEMS.find((i) => i.id === id)!;

/** One gun's own history: how dirty it is and what has been bolted on. */
export interface GunCare { wear: number; quiet: boolean; sight: boolean; long: boolean }
export type Fitting = 'quiet' | 'sight' | 'long';
export const FITTINGS: Record<Fitting, { name: string; blurb: string; price: number }> = {
  quiet: { name: 'Suppressor', blurb: 'Shots carry 16 metres instead of 70. A little less punch.', price: 600 },
  sight: { name: 'Red dot sight', blurb: 'A clean point of aim. Tighter when you aim down it.', price: 450 },
  long: { name: 'Long magazine', blurb: 'Half as many rounds again. Slower to change.', price: 380 },
};
export const newCare = (): GunCare => ({ wear: 0, quiet: false, sight: false, long: false });

export type Slot = 'side' | 'long';
export interface BagSave {
  items: Partial<Record<ItemId, number>>;
  /** At home, in the boot of your own car, and behind Silas's counter. It is all the same pile. */
  stash: Partial<Record<ItemId, number>>;
  worn: ItemId[];
  care: Partial<Record<GunId, GunCare>>;
  side: GunId | null;
  long: GunId | null;
}
export const newBag = (): BagSave => ({ items: { bandage: 1, bar: 1 }, stash: {}, worn: [], care: {}, side: null, long: null });

export const slotOf = (id: GunId): Slot => GUNS.find((g) => g.id === id)!.slot;

/** Bring an older save up to date: guns you own end up in your hands, and old suppressors on the guns themselves. */
export function settleBag(b: BagSave, c: Pick<CrimeSave, 'guns' | 'quiet'>): void {
  for (const g of GUNS) {
    if (c.guns[g.id] === undefined) { delete b.care[g.id]; if (b[g.slot] === g.id) b[g.slot] = null; continue; }
    if (!b.care[g.id]) { b.care[g.id] = { ...newCare(), quiet: !!c.quiet }; b[g.slot] ??= g.id; }
  }
}
export const carried = (b: BagSave): GunId[] => [b.side, b.long].filter((g): g is GunId => !!g);

// ---------- Weight ----------
/** Any more than this and it will not go in the bag. */
export const MAX_KG = 24;
/** Up to here you do not notice it. */
export const EASY_KG = 11;
const ROUND_KG: Record<GunId, number> = { sidewinder: 0.012, hornet: 0.012, longhorn: 0.045, drover: 0.017 };
export function weight(b: BagSave, c: Pick<CrimeSave, 'guns' | 'armour'>): number {
  let kg = c.armour > 0 ? 3 : 0;
  for (const i of ITEMS) kg += (b.items[i.id] ?? 0) * i.kg;
  for (const id of carried(b)) kg += GUNS.find((g) => g.id === id)!.kg + (c.guns[id] ?? 0) * ROUND_KG[id];
  return Math.round(kg * 10) / 10;
}
/** How much a load slows you down: 1 is not at all. */
export const pace = (kg: number): number => (kg <= EASY_KG ? 1 : Math.max(0.8, 1 - (kg - EASY_KG) * 0.0155));

/** How many of something will still go in. */
export function roomFor(b: BagSave, c: Pick<CrimeSave, 'guns' | 'armour'>, id: ItemId): number {
  const d = itemDef(id), left = d.max - (b.items[id] ?? 0), kg = MAX_KG - weight(b, c);
  return Math.max(0, Math.min(left, d.kg > 0 ? Math.floor((kg + 1e-6) / d.kg) : left));
}
export function put(pile: Partial<Record<ItemId, number>>, id: ItemId, n: number): void {
  const v = (pile[id] ?? 0) + n;
  if (v > 0) pile[id] = v; else delete pile[id];
}

/** Searched at the station. Weapons on you and anything they do not like are gone. What is in the boot is still there. */
export function searched(b: BagSave, c: Pick<CrimeSave, 'guns'>): { guns: GunId[]; items: ItemId[] } {
  const guns = carried(b), items = ITEMS.filter((i) => i.hot && (b.items[i.id] ?? 0) > 0).map((i) => i.id);
  for (const g of guns) { delete c.guns[g]; delete b.care[g]; }
  b.side = b.long = null;
  for (const i of items) delete b.items[i];
  b.worn = b.worn.filter((i) => !items.includes(i));
  return { guns, items };
}

// ---------- Handling ----------
/** Magazine with whatever is fitted. */
export const magOf = (id: GunId, care: GunCare | undefined): number => { const g = GUNS.find((q) => q.id === id)!; return care?.long ? Math.round(g.mag * 1.5) : g.mag; };
/** Changing a magazine. An empty gun also has to be cocked. */
export const reloadSec = (id: GunId, care: GunCare | undefined, empty: boolean): number => GUNS.find((q) => q.id === id)!.reload * (care?.long ? 1.2 : 1) * (empty ? 1.25 : 1);
/** Chance that this shot leaves a case stuck. Clean guns never jam. */
export const jamChance = (wear: number): number => (wear < 0.35 ? 0 : (wear - 0.35) * 0.055);
/** Wear from one shot. A few hundred rounds and it wants cleaning. */
export const WEAR_PER_SHOT = 0.0022;
export const careWord = (wear: number): string => (wear < 0.12 ? 'Clean' : wear < 0.35 ? 'Used' : wear < 0.65 ? 'Dirty, may jam' : 'Filthy, will jam');

export interface Stance { aiming: boolean; moving: boolean; running: boolean; crouched: boolean; driving: boolean; steady: boolean; sight: boolean }
/** How wide shots go, as a multiple of the gun's own spread. `heat` is 0 to 1 and climbs while you hold the trigger. */
export function spreadFactor(s: Stance, heat: number): number {
  return (s.aiming ? (s.sight ? 0.3 : 0.42) : 1) * (s.running ? 2.4 : s.moving ? 1.5 : 1) * (s.crouched ? 0.72 : 1) * (s.driving ? 1.9 : 1) * (s.steady ? 0.55 : 1) * (1 + heat * 1.6);
}
/** Bullets lose their sting: full damage for the first 40% of the range, down to 45% at the end of it. */
export const falloff = (dist: number, range: number): number => { const k = Math.min(1, Math.max(0, (dist / range - 0.4) / 0.6)); return 1 - k * 0.55; };
