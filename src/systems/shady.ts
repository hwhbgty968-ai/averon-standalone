// The people you meet where the street lights do not reach. Rules only, no graphics.

import type { JobLegSpec } from './jobs';

/** Real gaps between buildings: centre, width across (x), and they all run north to south. */
export const ALLEYS = [
  { id: 'lion', name: 'Lion Yard', x: 54, z: 36, w: 6 },
  { id: 'cut', name: 'The Cut', x: 99, z: 42, w: 5 },
  { id: 'west', name: 'Tanner Passage', x: -105, z: 39, w: 6 },
  { id: 'glass', name: 'Glass Alley', x: -150, z: 45, w: 6 },
  { id: 'dock', name: 'Ropewalk', x: 51, z: 102, w: 5 },
  { id: 'east', name: 'Kiln Lane', x: 153, z: 42, w: 6 },
];

export type ShadyRole = 'dealer' | 'cups' | 'plates' | 'lurker';
export interface ShadyPerson {
  id: string; name: string; role: ShadyRole; idx: number;
  x: number; z: number; yaw: number;
  jacket: string; pants: string; hat?: string;
  /** Hours they are around, wrapping past midnight. */
  from: number; to: number;
  lines: string[];
}

export const SHADY: ShadyPerson[] = [
  { id: 'mouse', name: 'Mouse', role: 'dealer', idx: 14, x: -200, z: 104, yaw: 0.8, jacket: '#2a2d2b', pants: '#1c1e22', hat: '#17181b', from: 10, to: 4, lines: ['Keep walking or keep quiet. Your choice.', 'You looking for something, or just looking?'] },
  { id: 'grey', name: 'Grey', role: 'dealer', idx: 26, x: 100.6, z: 44, yaw: -1.4, jacket: '#3a3b40', pants: '#202226', hat: '#2b2c30', from: 17, to: 6, lines: ['Hands out of your pockets. Slowly.', 'I do not know you. That can change.'] },
  { id: 'tick', name: 'Tick', role: 'dealer', idx: 44, x: -106.6, z: 42, yaw: 1.5, jacket: '#33251f', pants: '#22242a', from: 18, to: 5, lines: ['Did anyone follow you? Did you look? Look again.', 'Talk fast. I hate this street.'] },
  { id: 'silk', name: 'Silk', role: 'cups', idx: 20, x: -96, z: 131, yaw: Math.PI, jacket: '#6a1f35', pants: '#26222c', hat: '#1d1a20', from: 9, to: 20, lines: ['Three cups, one little pea! Even your grandmother could win this. Mine did.'] },
  { id: 'lou', name: 'Lou the Plate', role: 'plates', idx: 38, x: 151.4, z: 44, yaw: 1.5, jacket: '#3d4a3a', pants: '#2a2620', hat: '#4a4032', from: 8, to: 3, lines: ['Cars have faces, friend. I do faces.'] },
  { id: 'l1', name: 'Hooded stranger', role: 'lurker', idx: 2, x: 52.6, z: 40, yaw: 1.2, jacket: '#1d1f24', pants: '#17181c', hat: '#1d1f24', from: 19, to: 6, lines: ['...', 'You did not see me. Say it.', 'Got the time? No? Then get lost.'] },
  { id: 'l2', name: 'Man by the barrel', role: 'lurker', idx: 50, x: 55.2, z: 33.4, yaw: 0.4, jacket: '#4a3b2c', pants: '#2f2b26', hat: '#3b332a', from: 18, to: 8, lines: ['It is warm here. That is all this is.', 'I was a bank manager. Do not laugh. Actually, laugh. I do.'] },
  { id: 'l3', name: 'Woman on lookout', role: 'lurker', idx: 33, x: 97.6, z: 35.6, yaw: Math.PI, jacket: '#23252e', pants: '#1a1b20', hat: '#1a1b20', from: 17, to: 6, lines: ['Two whistles means police. I have not whistled. Yet.', 'Nice shoes. Walk them somewhere else.'] },
  { id: 'l4', name: 'Man in a long coat', role: 'lurker', idx: 8, x: 52.2, z: 106, yaw: 0, jacket: '#26221e', pants: '#1b1a19', from: 20, to: 5, lines: ['Everything on this street is for sale except advice. That is free: go home.', 'They say Vesper knows your name. Congratulations. Or sorry.'] },
  { id: 'l5', name: 'Twitchy lad', role: 'lurker', idx: 56, x: -203.4, z: 108, yaw: 1.9, jacket: '#30343f', pants: '#23262d', hat: '#30343f', from: 16, to: 3, lines: ['Is that a camera? In the tree? No? Okay. Okay.', 'Mouse sold me a bag of tea. I drank it. It was lovely.'] },
];

export const around = (p: ShadyPerson, hour: number): boolean => (p.from < p.to ? hour >= p.from && hour < p.to : hour >= p.from || hour < p.to);
export const isDark = (hour: number): boolean => hour >= 20 || hour < 5.5;
export const alleyAt = (x: number, z: number): (typeof ALLEYS)[number] | null => ALLEYS.find((a) => Math.abs(x - a.x) < a.w / 2 + 0.6 && Math.abs(z - a.z) < 11) ?? null;

// ---------------------------------------------------------------- What they sell

/** Made-up street names. Both feel good for a minute and a half, and then you pay for it. */
export const STUFF = {
  ember: { name: 'Ember', price: 60, blurb: 'Wide awake, and convinced you are brilliant.', high: 90, energy: 40, mood: 14 },
  drift: { name: 'Drift', price: 45, blurb: 'Everything is soft and nothing is your problem.', high: 90, energy: -5, mood: 26 },
} as const;
export type StuffId = keyof typeof STUFF;

export interface ShadySave {
  high: number;
  crash: number;
  /** 0..100. Every bag adds to it, time and treatment bring it down. */
  habit: number;
  /** Seconds until a dealer you reported comes back. */
  gone: Record<string, number>;
  tips: number;
  /** Rounds played with Silk, and money he is up. */
  rounds: number;
  silkUp: number;
  itch?: number;
  /** Seconds until the friends of someone you reported find you. */
  ambushIn?: number;
}
export const newShady = (): ShadySave => ({ high: 0, crash: 0, habit: 0, gone: {}, tips: 0, rounds: 0, silkUp: 0 });

export interface Body { energy: number; mood: number; health: number }

export function take(s: ShadySave, b: Body, id: StuffId): void {
  const q = STUFF[id];
  const dull = 1 - s.habit / 160; // it works less every time
  b.energy = Math.min(100, b.energy + q.energy * dull);
  b.mood = Math.min(100, b.mood + q.mood * dull);
  s.high = q.high;
  s.crash = 0;
  s.habit = Math.min(100, s.habit + 18);
}

/** One second of consequences. */
export function wearOff(s: ShadySave, b: Body): 'crash' | 'over' | 'craving' | null {
  for (const k of Object.keys(s.gone)) if ((s.gone[k] -= 1) <= 0) delete s.gone[k];
  if (s.high > 0) {
    if (--s.high > 0) return null;
    s.crash = 120 + s.habit;
    b.health = Math.max(5, b.health - 4 - s.habit * 0.06);
    return 'crash';
  }
  if (s.crash > 0) {
    b.energy = Math.max(3, b.energy - 0.22);
    b.mood = Math.max(3, b.mood - 0.3);
    return --s.crash <= 0 ? 'over' : null;
  }
  s.habit = Math.max(0, s.habit - 0.02);
  if (s.habit > 50) { b.mood = Math.max(5, b.mood - 0.05); s.itch = (s.itch ?? 0) + 1; if (s.itch % 90 === 0) return 'craving'; }
  return null;
}

// ---------------------------------------------------------------- The cup game

/**
 * You always win the first round: that is how it works. After that he palms the pea more and more often,
 * so even a sharp eye loses. Calling him out only works while he is actually cheating.
 */
export class CupGame {
  pea = 1;
  palmed = false;
  swaps: [number, number][] = [];
  constructor(private rnd: () => number = Math.random) {}

  shuffle(rounds: number): void {
    this.pea = Math.floor(this.rnd() * 3);
    const start = this.pea;
    this.swaps = [];
    const n = rounds === 0 ? 3 : 5 + Math.min(4, rounds);
    let at = start;
    for (let i = 0; i < n; i++) {
      const a = Math.floor(this.rnd() * 3), b = (a + 1 + Math.floor(this.rnd() * 2)) % 3;
      this.swaps.push([a, b]);
      if (at === a) at = b; else if (at === b) at = a;
    }
    this.start = start;
    this.pea = at;
    this.palmed = rounds > 0 && this.rnd() < Math.min(0.75, 0.3 + rounds * 0.12);
  }
  start = 1;
  pick(cup: number): boolean { return !this.palmed && cup === this.pea; }
}

// ---------------------------------------------------------------- Work

/** A package from one alley to another. No questions, and now and then somebody has already talked. */
export function dropRun(from: string, rnd: () => number = Math.random): { legs: JobLegSpec[]; to: string; pay: number; hot: boolean } {
  const list = ALLEYS.filter((a) => a.id !== from), a = list[Math.floor(rnd() * list.length)], b = list.filter((q) => q !== a)[Math.floor(rnd() * (list.length - 1))];
  return {
    legs: [
      { label: `Pick it up behind the skip in ${a.name}`, x: a.x, z: a.z, hold: 2 },
      { label: `Leave it in ${b.name}`, x: b.x, z: b.z, hold: 2 },
    ],
    to: b.name, pay: 180 + Math.round(rnd() * 140), hot: rnd() < 0.3,
  };
}

/** What a mugger wants, and what they settle for. */
export const muggerWants = (cash: number): number => Math.max(20, Math.min(400, Math.round((cash * 0.12) / 5) * 5));
export const pickpocketTakes = (cash: number): number => Math.max(5, Math.min(150, Math.round(cash * 0.04)));
export const PLATE_PRICE = 350;
export const TREATMENT = 300;
