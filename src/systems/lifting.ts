// What a pair of hands can manage. Nothing is off limits for being the wrong sort of thing, only for being too heavy or too big.

/** The most you can get off the ground, in kilos. `strength` runs from 0 to 100. */
export const canLift = (strength: number, health = 100): number => Math.round((34 + Math.max(0, Math.min(100, strength)) * 0.76) * (0.65 + 0.35 * Math.max(0, Math.min(100, health)) / 100));
/** How much carrying it slows you down: 1 is not at all. */
export const carryPace = (kg: number, most: number): number => (kg < 3 ? 1 : Math.max(0.34, 1 - 0.66 * Math.pow(kg / Math.max(1, most), 1.15)));
/** How hard you can throw it, in metres a second. */
export const throwSpeed = (kg: number, most: number): number => Math.max(2.2, Math.min(17, 17.5 * Math.pow(1 - Math.min(0.94, kg / Math.max(1, most)), 0.8) * (kg < 0.08 ? 0.72 : 1)));
/** What it does to somebody it lands on. */
export const throwHurt = (kg: number, speed: number): number => (kg < 0.12 ? 1 : Math.round(Math.min(58, 2 + Math.pow(kg, 0.55) * speed * 0.62)));
/** Needs both arms. */
export const twoHands = (kg: number, longest: number): boolean => kg > 5 || longest > 0.62;

export interface Shape { w: number; h: number; d: number; parts: number; round: boolean; ball: boolean; hue: string; metal: boolean }
const INK: [string, number, number, number][] = [['red', 0.75, 0.12, 0.1], ['green', 0.15, 0.5, 0.2], ['blue', 0.12, 0.28, 0.65], ['yellow', 0.9, 0.75, 0.15], ['orange', 0.95, 0.5, 0.1], ['brown', 0.36, 0.23, 0.14], ['white', 0.92, 0.92, 0.9], ['grey', 0.5, 0.5, 0.5], ['black', 0.07, 0.07, 0.08], ['pink', 0.9, 0.45, 0.6], ['purple', 0.45, 0.2, 0.6]];
/** The nearest everyday word for a colour, from 0 to 1 a channel. */
export function inkOf(r: number, g: number, b: number): string { let best = INK[0], least = 9; for (const k of INK) { const d = (k[1] - r) ** 2 + (k[2] - g) ** 2 + (k[3] - b) ** 2; if (d < least) { least = d; best = k; } } return best[0]; }
/** A plain word for something nobody has labelled. */
export function callIt(s: Shape): string {
  const long = Math.max(s.w, s.h, s.d), thin = Math.min(s.w, s.h, s.d), foot = Math.max(s.w, s.d), c = s.hue;
  if (s.parts >= 3) {
    if (s.h > 0.6 && s.h < 1.35 && foot < 0.85) return foot < 0.5 && s.round ? 'stool' : 'chair';
    if (foot > 0.8 && s.h > 0.4 && s.h < 1.15) return foot > 1.35 ? 'bench' : 'table';
    if (s.h > 1.1 && foot < 0.7) return s.round ? 'lamp' : 'stand';
  }
  if (s.ball) return long < 0.35 ? `${c} ball` : c === 'green' ? 'shrub' : `${c} globe`;
  if (s.round) {
    if (s.h > foot * 6) return s.metal ? 'metal pole' : 'pole';
    if (long < 0.17) return c === 'white' || c === 'brown' ? 'cup' : `${c} glass`;
    if (s.h > foot * 2 && s.h < 0.5) return `${c} bottle`;
    if (s.h < foot * 0.25) return foot < 0.4 ? 'plate' : 'disc';
    return long < 0.45 ? `${c} tin` : s.parts > 1 ? 'pot plant' : foot < 0.9 && s.h < 0.6 ? 'stool' : `${c} drum`;
  }
  if (thin < 0.05) return long < 0.4 ? (thin < 0.012 ? 'sheet of paper' : `${c} book`) : long > foot * 1.6 && s.h < 0.1 ? 'plank' : s.h > 0.3 ? 'picture' : `${c} board`;
  if (long < 0.12) return `${c} packet`;
  if (long > thin * 7) return s.metal ? 'metal bar' : 'length of wood';
  return `${c} ${long < 0.5 ? 'box' : 'crate'}`;
}
/** What you say when it stays where it is. */
export const STUCK = ['It does not move. You do, slightly.', 'Something in your back advises against it.', 'It is heavier than it looks, and it looks heavy.', 'You get one corner up. It goes back down.', 'It would take two of you, or one of somebody else.'];
