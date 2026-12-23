// Word on the street. Nobody mentions the other side of the city until two people who sell on corners will answer for you.
// Rules only: who trusts you, what earns it, what loses it.

export interface Word {
  trust: Record<string, number>;
  /** Who has already put your name forward. */
  vouched: string[];
  /** Bags bought from each of them. Being a customer only gets you so far. */
  bags: Record<string, number>;
}
export const newWord = (): Word => ({ trust: {}, vouched: [], bags: {} });

export const CORNERS = ['mouse', 'tick', 'grey', 'lou'] as const;
export const NEED = 2;
export const VOUCH_AT = 45;
export type Deed = 'bag' | 'drop' | 'late' | 'warn' | 'talk' | 'cold' | 'plates' | 'snitch' | 'hit' | 'heat';
const WORTH: Record<Deed, number> = { bag: 6, drop: 26, late: -12, warn: 24, talk: 8, cold: -5, plates: 16, snitch: -70, hit: -60, heat: -8 };
const MAX_BAGS = 3;

export const isCorner = (id: string): boolean => (CORNERS as readonly string[]).includes(id);
export const trustOf = (w: Word, id: string): number => w.trust[id] ?? 0;

/** Returns true when this is the moment they decide to vouch for you. */
export function deed(w: Word, id: string, what: Deed): boolean {
  if (!isCorner(id)) return false;
  if (what === 'bag') {
    w.bags[id] = (w.bags[id] ?? 0) + 1;
    if (w.bags[id] > MAX_BAGS) return false;
  }
  w.trust[id] = Math.max(-100, Math.min(100, trustOf(w, id) + WORTH[what]));
  if (what === 'snitch' || what === 'hit') { w.vouched = w.vouched.filter((q) => q !== id); return false; }
  return ready(w, id) && vouch(w, id);
}
const ready = (w: Word, id: string): boolean => trustOf(w, id) >= VOUCH_AT;
export function vouch(w: Word, id: string): boolean {
  if (w.vouched.includes(id)) return false;
  w.vouched.push(id);
  return true;
}
export const known = (w: Word): boolean => w.vouched.length >= NEED;

/** Grey talks to nobody who has not been sent. */
export const sent = (w: Word): boolean => w.vouched.some((q) => q !== 'grey');

export const standing = (v: number): string => (v <= -40 ? 'Would cross the road to avoid you' : v < 0 ? 'Does not trust you' : v < 15 ? 'Does not know you' : v < 30 ? 'Has seen you about' : v < VOUCH_AT ? 'Nearly trusts you' : 'Would answer for you');

export const VOUCHES: Record<string, string> = {
  mouse: '"You did not count it in front of me. You would be surprised how many people count it in front of me." Mouse looks up the road and down it. "I said your name to somebody. Only your first one. That is how it starts."',
  tick: '"All right. All RIGHT. You are not police. I had a whole list of reasons you might be police and I have crossed them all out." Tick shows you the list. It is a real list. "I told someone you are safe."',
  grey: 'Grey looks at you for as long as it takes a bus to go past. "I have been asked about you. I said yes." That is apparently the whole ceremony.',
  lou: '"I tell people: bad plates, bad manners, no thank you. You, I tell people yes." Lou wipes a screwdriver. "Somebody will ring. Do not say Lou sent you. Say Lou sent you quietly."',
};

/** What a dealer and a customer say, in pairs. */
export const PATTER: [string, string][] = [
  ['You have the usual?', 'I have what I have.'],
  ['Is that all I get for sixty?', 'It is all anybody gets for sixty.'],
  ['Can I owe you?', 'You already do.'],
  ['Someone said you were gone.', 'Someone was meant to say that.'],
  ['Same as last week.', 'Last week was better. So was the week before.'],
  ['Quick, my bus is coming.', 'Then stop talking.'],
  ['Is it safe here?', 'It was, until you asked out loud.'],
  ['My flatmate says hello.', 'I do not have a hello for your flatmate.'],
];
export const PITCH: Record<string, string[]> = {
  mouse: ['Psst. You looking, or just walking?', 'Keep it moving, unless you are not.'],
  tick: ['Hey. Hey! Not so loud. I know you did not say anything.', 'You. You have a trustworthy coat.'],
  grey: ['You are standing in my light.', 'Hm.'],
};
export const SCATTER = ['Police. Walk.', 'Feds! Not running. We are not running.', 'Two whistles. Go, go.', 'Pockets empty. Everybody be somewhere else.'];
