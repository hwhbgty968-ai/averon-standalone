// Who started it. One record for every fight you are in, and what a court makes of it afterwards.
// Rules only: crimeWorld.ts writes the record while it happens, justice.ts keeps it, trial.ts and justiceFlow.ts argue about it.
import type { Charge } from './justice';

export type First = 'them' | 'near' | 'you';
/** What went on before the first blow. None of it makes hitting you all right. All of it gets read out. */
export type Cause = 'words' | 'bump' | 'crash' | 'job' | 'rob' | 'stop';
export type Force = 'fists' | 'thrown' | 'car' | 'gun';
export interface Fight {
  /** Which fight this is, who the other one was, and whether they run with a gang. */
  id: number; who: string; seed?: number; gang: boolean; hot: boolean;
  /** Who hit first. 'near' is you, but they were already coming at you. */
  first: First; cause?: Cause;
  /** The most of them there were, what they had, and the worst thing that you used. */
  foes: number; theirs: 'fists' | 'gun'; yours: Force;
  took: number; gave: number;
  /** You backed off and they came after you. */
  back: boolean;
  /** Blows that landed when they had stopped fighting. */
  after: number;
  end: 'up' | 'out' | 'dead';
  /** How many people saw it begin, and which ones. A camera or an officer will do as well. */
  saw: number; seen: number[]; cam: boolean; cop: boolean;
  /** The police have arrested the other one for it. */
  nabbed?: boolean;
  /** When the police came: waited for them, or ran. */
  left?: 'stayed' | 'ran';
  /** What you told the detective about who started it. */
  told?: First | 'silent';
  /** What you are charged with because of it, how much that weighs, and other people you are accused of hurting. */
  charge?: Charge; w: number; others: number;
}
let serial = 1;
export const newFight = (o: Partial<Fight> & Pick<Fight, 'who' | 'first'>): Fight => ({
  id: Date.now() % 1e9 * 10 + (serial++ % 10), gang: false, hot: false, foes: 1, theirs: 'fists', yours: 'fists', took: 0, gave: 0, back: false, after: 0, end: 'up', saw: 0, seen: [], cam: false, cop: false, w: 0, others: 0, ...o,
});

const RANK: Record<Force, number> = { fists: 0, thrown: 1, car: 2, gun: 3 };
export const harder = (a: Force, b: Force): Force => (RANK[a] > RANK[b] ? a : b);
/** Is there anybody, or anything, that can say how it began? */
export const proven = (f: Fight): boolean => f.saw > 0 || f.cam || f.cop;
/** A gun or a car against a pair of hands. */
export const tooMuch = (f: Fight): boolean => f.theirs === 'fists' && RANK[f.yours] >= 2;
/** What a decent person on the pavement would call fair enough. */
export const fair = (f: Fight): boolean => f.first !== 'you' && f.cause !== 'job' && f.cause !== 'rob' && f.after === 0 && !tooMuch(f);

export interface Factor { text: string; by: number }
/** Everything a court will weigh up, worst news and best news together. */
export function factors(f: Fight, o: { arrests?: number } = {}): Factor[] {
  const out: Factor[] = [], add = (by: number, text: string): void => { if (by) out.push({ text, by }); }, sure = proven(f);
  if (f.first === 'them') add(sure ? 40 : 18, sure ? 'They hit first' : 'You say they hit first');
  else if (f.first === 'near') add(sure ? 18 : 8, sure ? 'They came at you, and you got the first one in' : 'You say they came at you');
  else add(sure ? -42 : -12, sure ? 'You started it' : 'Nobody can say who started it');
  if (f.cop) add(8, 'An officer saw how it began');
  else if (f.saw) add(f.first === 'you' ? -Math.min(12, f.saw * 3) : Math.min(14, 4 + f.saw * 2), `${f.saw} ${f.saw === 1 ? 'person' : 'people'} saw how it began`);
  else if (!f.cam) add(f.first === 'you' ? 0 : -8, 'Nobody else saw how it began');
  if (f.cam) add(f.first === 'you' ? -10 : 10, 'The first blow is on camera');
  if (f.cause) add({ words: -7, bump: -5, crash: -9, job: -28, rob: -30, stop: -20 }[f.cause], { words: 'You had been rude to them', bump: 'You had walked into them', crash: 'You had hit their car', job: 'You went there looking for trouble', rob: 'You were taking something of theirs', stop: 'They were trying to stop you hurting somebody' }[f.cause]);
  if (f.foes > 1) add(Math.min(18, (f.foes - 1) * 9), `There were ${f.foes} of them`);
  if (f.gang) add(7, 'They run with a gang');
  else if (f.hot) add(4, 'They are known for their temper');
  if (f.theirs === 'gun') add(18, 'They had a gun');
  if (tooMuch(f)) add(f.yours === 'gun' ? -30 : -26, f.yours === 'gun' ? 'You had a gun, and they did not' : 'You used a car');
  else if (f.theirs === 'fists' && f.yours === 'thrown') add(-5, 'You threw something at them');
  else if (f.theirs === 'fists') add(5, 'You only used your hands');
  if (f.back) add(13, 'You backed away and they followed');
  if (f.took >= 28) add(13, 'You were badly hurt'); else if (f.took >= 9) add(7, 'You were hurt as well'); else if (f.first !== 'you' && f.gave > 0) add(-4, 'There was not a mark on you');
  if (f.after) add(-Math.min(34, 6 + f.after * 9), 'You carried on after they had stopped');
  if (f.end === 'dead') add(-7, 'Somebody died'); else if (f.end === 'out') add(-3, 'They were knocked out');
  if (f.nabbed) add(14, 'The police charged them with attacking you');
  if (f.left === 'stayed') add(8, 'You waited for the police'); else if (f.left === 'ran') add(-8, 'You ran from the police');
  if (f.told === 'silent') add(-6, 'You did not tell the detective any of this');
  else if (f.told && f.told === f.first) add(6, 'Your story has not changed');
  else if (f.told && f.told !== f.first && (f.told === 'you' || (sure && f.first === 'you'))) add(-10, 'It is not what you told the detective');
  if (f.others) add(-Math.min(22, f.others * 9), 'It is not the only one you are accused of');
  if ((o.arrests ?? 0) >= 3) add(-Math.min(12, 3 + (o.arrests ?? 0)), 'You have been arrested a lot');
  return out;
}
/** How good a claim of self-defence this is. Over 60 is very hard to argue with. Under 10 should not be said out loud. */
export const claim = (f: Fight, o: { arrests?: number } = {}): number => Math.max(-60, Math.min(100, factors(f, o).reduce((n, q) => n + q.by, 0)));
export const claimWord = (k: number): string => (k >= 60 ? 'Strong self-defence' : k >= 30 ? 'Good chance of self-defence' : k >= 10 ? 'Weak self-defence' : 'This will not pass as self-defence');
/** So plainly self-defence that nobody wants to stand up in a court and say otherwise. */
export const plain = (f: Fight, k = claim(f)): boolean => fair(f) && proven(f) && k >= 55;
/** They did start it, but what you did was far too much: that is a different crime from murder. */
export const provoked = (f: Fight): boolean => f.first !== 'you' && f.cause !== 'rob' && f.cause !== 'job';

/** One of them has been arrested for it. Do they get found guilty, and what is it worth to you? */
export interface Accused { name: string; seed?: number; gang: boolean; hurt: number; saw: number; due: number }
export function tried(a: Accused, rnd: () => number = Math.random): { guilty: boolean; pay: number } {
  const guilty = rnd() < Math.min(0.94, 0.5 + a.saw * 0.14 + (a.hurt >= 9 ? 0.12 : 0));
  return { guilty, pay: guilty ? Math.round((120 + a.hurt * 18) / 10) * 10 : 0 };
}
