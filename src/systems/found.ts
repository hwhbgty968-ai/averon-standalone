// Waking up somewhere you did not choose. Who found you decides how much of your money is still there.
import { moodOf, type Being } from './people';

export interface Found { text: string; back: number; kind: 'saint' | 'thief' | 'fusser' | 'grump' }

/** `lost` is what went missing while you were out. */
export function foundBy(b: Being, lost: number, cold = false): Found {
  const t = b.t, chill = cold ? ' You are colder than you have ever been.' : '';
  if (t.honest < 34) return { kind: 'thief', back: 0, text: `Somebody is crouching over you with a hand in your coat. "I was checking your pulse," says ${b.first}. "It was not in that pocket."${chill}` };
  if (t.honest > 62) return { kind: 'saint', back: Math.round(lost * 0.8), text: `"There you are," says ${b.first}. "I have been sitting on your wallet, because two people came to look after it. Some of it had already gone."${chill}` };
  if (t.nerve < 40) return { kind: 'fusser', back: Math.round(lost * 0.3), text: `"Oh, you are alive! I had started writing down what you look like." ${b.first} shows you. It is not flattering. "I picked up what I could find."${chill}` };
  return { kind: 'grump', back: Math.round(lost * 0.3), text: `A shoe prods you, not unkindly. "You are lying in the way," says ${b.first}. "That is yours, that is yours, and I do not know whose that is."${chill}` };
}
/** Asking a thief for it back. Nerve decides whether they run, and temper whether they swing. */
export function askBack(b: Being, lost: number, strength: number): { text: string; back: number; does?: 'fight' | 'leave' } {
  if (b.t.nerve < 45 + strength * 2) return { text: '"What money? THIS money? I was minding it." It comes back crumpled and warm.', back: Math.round(lost * 0.7), does: 'leave' };
  if (b.t.temper > 58) return { text: '"Finders keepers," and up come the fists.', back: 0, does: 'fight' };
  return { text: '"Prove it was yours. Did it have your name on? No. It had a president on."', back: 0, does: 'leave' };
}

/** Everybody who works somewhere is the same person every time you go in. */
export function staffSeed(key: string): number { let h = 17; for (const c of key) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0; return 200000 + (h % 90000); }
/** Dealers price by mood and by how they feel about you: 0.8 to 1.25 of the usual. */
export function dealerPrice(b: Being, day: number, feeling: number): number {
  return Math.round(Math.max(0.8, Math.min(1.25, 1 - moodOf(b, day).v * 0.3 - feeling * 0.003)) * 20) / 20;
}

export const DOCTOR = {
  fight: ['Two paramedics carried you in and one of them had to sit down. Whoever it was, they hit you more than was necessary. Once is usually enough.', 'You were hit. I can tell by all of it.'],
  crash: ['Your car stopped and you did not. That is what the bruise across your chest is. It is a seat belt, and you should send it flowers.', 'I have X-rayed everything twice, because I did not believe it the first time.'],
  fall: ['You came down faster than people are meant to. I took a leaf out of your ear. It is in the jar if you want it.', 'Nothing is broken that was not going to break anyway.'],
  ill: ['You did not get hurt. You just stopped. No food, no sleep, or both. A body will put up with a great deal, and then it will lie down in the street.', 'Nobody did this to you. I would like you to think about that.'],
} as const;
export type Hurt = keyof typeof DOCTOR;
