import type { Pocket, Row } from './inside';
// Doing time: days with a timetable, work, the gym, the yard, and several ways of leaving early.

/** One day inside, in seconds. Sentences are counted in these. */
export const DAY = 120;
export const daysLeft = (sec: number): number => Math.max(0, Math.ceil(sec / DAY));
export const hours = (sec: number): string => { const h = Math.max(1, Math.round((sec / DAY) * 24)); return `${h} hour${h === 1 ? '' : 's'}`; };
export const inDays = (sec: number): string => { const d = daysLeft(sec); return `${d} day${d === 1 ? '' : 's'}`; };

export type Slot = 'roll' | 'work' | 'meal' | 'yard' | 'free' | 'lock';
export interface Period { id: Slot; from: number; name: string; where: string; text: string }
export const TIMETABLE: Period[] = [
  { id: 'roll', from: 0, name: 'Roll call', where: 'Your wing', text: 'Stand by your door and be counted.' },
  { id: 'work', from: 10, name: 'Work', where: 'Workshop or laundry', text: 'Good work takes time off your sentence and pays a little.' },
  { id: 'meal', from: 45, name: 'Canteen', where: 'Canteen', text: 'Eat while it is warm. It does not improve.' },
  { id: 'yard', from: 57, name: 'Gym and yard', where: 'Gym or yard', text: 'Lift something, or find out who runs the place.' },
  { id: 'free', from: 87, name: 'Free time', where: 'Anywhere on the wing', text: 'Cards, letters, plans.' },
  { id: 'lock', from: 104, name: 'Lock-up', where: 'Your cell', text: 'Doors shut until morning. Things happen at night.' },
];
export const period = (clock: number): Period => { const t = clock % DAY; return [...TIMETABLE].reverse().find((p) => t >= p.from)!; };
export const untilNext = (clock: number): number => { const t = clock % DAY, n = TIMETABLE.find((p) => p.from > t); return Math.ceil((n ? n.from : DAY) - t); };

export type Way = 'crew' | 'cartel' | 'below' | 'alone';
export interface PrisonSave {
  /** Seconds since you arrived, so the timetable survives a reload. */
  clock: number;
  /** 0 to 100. Drops when you fight or skip work. Low enough, and they move you. */
  conduct: number;
  max: boolean;
  /** Seconds before they consider moving you back. */
  maxLeft: number;
  /** What the others think of you. */
  name: number;
  worked: number; trained: number; ate: number;
  /** Leaving tonight, and with whom. */
  plan?: Way;
  scares: number;
  tries: number;
  /** Not Greywater: the other place. */
  black?: boolean;
  /** Times in the block. They only count so far. */
  strikes?: number;
  pocket?: Pocket;
  /** Waiting for a date nobody comes back from. */
  row?: Row;
}
export const newPrison = (max = false): PrisonSave => ({ clock: 6, conduct: 60, max, maxLeft: max ? DAY * 2 : 0, name: 0, worked: -1, trained: -1, ate: -1, scares: 0, tries: 0 });

/** Arrested in the street: a couple of days, more if you made them run. */
export const holdFor = (stars: number, drunk: boolean, chase: boolean): number => DAY * (2 + Math.floor(stars * 0.8) + (drunk ? 1 : 0) + (chase ? 1 : 0));
/** The court still thinks in its old numbers. This turns them into days. */
export const LONGER = 6;
export const MAX_DAYS = 14;
export const courtTime = (sec: number): number => Math.min(MAX_DAYS * DAY, Math.max(2 * DAY, Math.round((sec * LONGER) / DAY) * DAY));

export const day = (p: PrisonSave): number => Math.floor(p.clock / DAY);
export type JailEvent = 'bell' | 'max' | 'back' | 'night' | 'trouble';
/** One second inside. */
export function tickPrison(p: PrisonSave, rnd: () => number = Math.random): JailEvent[] {
  const out: JailEvent[] = [], was = period(p.clock).id;
  p.clock += 1;
  const now = period(p.clock);
  if (p.max && !p.row && --p.maxLeft <= 0) { p.max = false; p.black = false; p.conduct = Math.max(p.conduct, 45); out.push('back'); }
  if (now.id !== was) {
    out.push('bell');
    if (now.id === 'meal' && !p.max && p.worked !== day(p)) p.conduct = Math.max(0, p.conduct - 6); // did not turn up for work
    if (now.id === 'lock' && p.plan) out.push('night');
    if (now.id === 'yard' && !p.max && rnd() < 0.4) out.push('trouble');
  }
  if (!p.max && p.conduct < 20) { toMax(p); out.push('max'); }
  return out;
}
export function toMax(p: PrisonSave, days = 2): void { p.max = true; p.maxLeft = Math.max(p.maxLeft, days * DAY); }

export interface Bout { hits: number; of: number }
/** Work: time off for good hits, a little money, and better conduct. Once a day. */
export function finishWork(p: PrisonSave, b: Bout): { off: number; pay: number } | null {
  if (p.worked === day(p)) return null;
  p.worked = day(p);
  const q = b.hits / b.of;
  p.conduct = Math.min(100, p.conduct + 4 + Math.round(q * 8));
  return { off: Math.round(q * 40), pay: 20 + Math.round(q * 80) };
}
/** The gym: strength you keep when you leave. Once a day. */
export function finishGym(p: PrisonSave, b: Bout, strength: number): number | null {
  if (p.trained === day(p)) return null;
  p.trained = day(p);
  const gain = (b.hits / b.of) * 7 * (1 - strength / 130);
  p.name = Math.min(100, p.name + 2);
  return Math.round(gain * 10) / 10;
}
/** Punches land harder the stronger you are: up to 60% more. */
export const punchMult = (strength: number): number => 1 + Math.min(100, strength) * 0.006;

export interface BreakCtx { file?: boolean; crew: { skill: number; loyalty: number; perk: string }[]; cartel: boolean; standing: number; strength: number; max: boolean }
/** Who would come for you, and how likely it is to work. */
export function chance(way: Way, c: BreakCtx): number {
  const loyal = c.crew.filter((m) => m.loyalty >= 55);
  if (way === 'below') return c.standing >= 50 ? 0.96 : 0;
  if (way === 'cartel') return c.cartel ? (c.max ? 0.7 : 0.82) : 0;
  if (way === 'crew') return loyal.length < 3 ? 0 : Math.min(0.92, 0.3 + loyal.reduce((a, m) => a + m.skill * 0.035, 0) + (loyal.some((m) => m.perk === 'locks') ? 0.12 : 0) + (loyal.some((m) => m.perk === 'wheels') ? 0.1 : 0) - (c.max ? 0.2 : 0));
  return Math.min(c.file ? 0.62 : 0.4, (c.max ? 0.06 : 0.12 + c.strength * 0.003) + (c.file ? 0.24 : 0));
}

export const NIGHT: Record<Way, { who: string; text: string; go: string; win: string; lose: string }> = {
  crew: { who: 'Night, day end', text: 'Two whistles, outside, where there should not be anybody. Then the lock on your door does something locks do not do by themselves.', go: 'Get your shoes.', win: 'There is a van at the end of the laundry chute with its engine running and its lights off. Somebody shoves over to make room. "You took your time," they say.', lose: 'You get as far as the second gate. The lights come on all at once, and there are a lot more guards than there were at dinner.' },
  cartel: { who: 'Night, day end', text: 'A polite cough from the corridor. A guard you have never seen before puts a folded coat on your bunk, looks at his watch, and says you might want to stand away from the wall.', go: 'Stand away from the wall.', win: 'It is not a loud noise. It is a very big quiet one. When the dust settles there is a road where the wall was, and a car, and a man holding the door. "Mr Bishop sends his regards," he says. "And his terms."', lose: 'The wall holds. For a second everybody looks at it, a little embarrassed. Then the alarm goes.' },
  below: { who: 'Night, day end', text: 'Three knocks. From underneath. The third dryer in the laundry has always been hollow, and now there is a red light round the edges of it.', go: 'Go down.', win: 'A lantern, a ladder, a hand. Nobody says anything until the hatch is shut above you. Then somebody puts a bowl in your hands. "Eat first," says a voice. "They will not even find the hole. They never do."', lose: 'You hear them stop. A long silence, and then one knock: not tonight. Somebody has moved the dryer. Somebody knows.' },
  alone: { who: 'Night, day end', text: 'You have a spoon, a bad idea, and the forty seconds when the camera looks the other way.', go: 'Go now.', win: 'You will never be able to explain how. There was a drain, and a fence, and a dog who turned out to like you. Then there was a road.', lose: 'The dog did not like you.' },
};

/** Somebody in the yard would like your attention. */
export const SCARES = [
  { who: 'A man with a teardrop', text: 'He sits down in front of you and puts his hand flat on your tray. "New rule," he says. "You eat after me."', talk: '"Then I will wait," you say. "Is it good?" He looks at the stew for a while. "No," he admits, and slides it back.' },
  { who: 'Three men by the weights', text: 'The conversation stops as you walk past. One of them is holding a dumb-bell the way you would hold a bottle. "Somebody says you talk to guards."', talk: '"I talk to everybody," you say. "It is how I found out about your appeal." There is a pause. "What about my appeal?"' },
  { who: 'A very calm man', text: 'He has your letter. The one from outside. He has not opened it. "What is this worth to you?" he says.', talk: '"Read it," you say. "Then you will be as bored as I am." He laughs, slightly, and gives it back.' },
];

// ---------------------------------------------------------------- Free will
export type Zone = 'cell' | 'wing' | 'workshop' | 'laundry' | 'canteen' | 'gym' | 'yard' | 'office' | 'max';
/** Which part of Greywater a spot is in, measured from the middle of it. */
export function zoneAt(x: number, z: number): Zone {
  if (x > 14.8) return z > 8.6 ? 'max' : 'office';
  if (x < -24.7 && z > 15.1) return 'cell';
  if (z > 4.7) return 'wing';
  if (x > 0.4) return z > -5.4 ? 'gym' : 'yard';
  if (x < -14.4) return 'workshop';
  return z < -13.4 ? 'laundry' : 'canteen';
}
/** Nothing stops you being anywhere. This is only how much they mind. */
export function minds(slot: Slot, zone: Zone): 'no' | 'nag' | 'drag' {
  if (zone === 'office') return 'drag';
  if (slot === 'lock') return zone === 'cell' ? 'no' : 'drag';
  if (slot === 'roll') return zone === 'cell' || zone === 'wing' ? 'no' : 'drag';
  if (slot === 'work') return zone === 'workshop' || zone === 'laundry' ? 'no' : 'nag';
  return 'no';
}
export const CONDUCT = { ignored: -5, slow: -2, dragged: -12, shove: -8, inmate: -9, guard: -30, riot: -45, caught: -20 } as const;
export function behave(p: PrisonSave, by: number): void { p.conduct = Math.max(0, Math.min(100, p.conduct + by)); }
/** Pulling out of a guard's grip. */
export const shrugOff = (strength: number, rnd: () => number = Math.random): boolean => rnd() < 0.24 + strength * 0.004;
/** Enough people have to think you are worth getting hurt for. */
export const RIOT_NAME = 30;
export const canRiot = (p: PrisonSave): boolean => p.name >= RIOT_NAME && !p.max;
