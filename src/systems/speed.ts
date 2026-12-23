// Number plates, speed limits, and where the police sit with a hair-dryer pointing at you.
import { CORE, LINES, WORLD_BOUNDS } from './cityPlan';
import type { Being } from './people';

const L = 'ABCDEFGHJKLMNPRSTUVWXY';
const mix = (n: number, k: number): number => { let h = Math.imul(n + 11, 374761393) ^ Math.imul(k + 3, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };
/** Three letters and three numbers. The same car always has the same plate. */
export const plateOf = (seed: number): string => `${[1, 2, 3].map((k) => L[mix(seed, k) % L.length]).join('')} ${100 + (mix(seed, 4) % 900)}`;
export const PLATE_FEE = 400;
/** Your own words, if they fit and are only letters and numbers. */
export function vanity(s: string): string | null {
  const q = s.toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
  return q.length >= 2 && q.length <= 8 ? q : null;
}

/** km/h. */
export const LIMIT = { street: 80, boulevard: 90, country: 130 };
export function limitAt(_x: number, z: number): number { return z < WORLD_BOUNDS.minZ - 40 ? LIMIT.country : z > -16 && z < 40 ? LIMIT.boulevard : LIMIT.street; }
/** Nobody bothers about the first few. */
export const SLACK = 12;

export interface Offence { kind: 'speed' | 'light' | 'wreck' | 'crash' | 'stolen'; kmh?: number; limit?: number; fine: number; points: number; text: string }
export function speeding(kmh: number, limit: number): Offence | null {
  const over = kmh - limit;
  if (over <= SLACK) return null;
  const [fine, points] = over < 30 ? [120, 0] : over < 50 ? [260, 1] : over < 75 ? [520, 1] : [950, 2];
  return { kind: 'speed', kmh: Math.round(kmh), limit, fine, points, text: `${Math.round(kmh)} in ${limit === 80 ? 'an' : 'a'} ${limit}` };
}
export const OTHER: Record<Exclude<Offence['kind'], 'speed'>, Offence> = {
  light: { kind: 'light', fine: 180, points: 1, text: 'going through a red light' },
  wreck: { kind: 'wreck', fine: 90, points: 0, text: 'driving something that ought to be in a skip' },
  crash: { kind: 'crash', fine: 340, points: 1, text: 'careless driving' },
  stolen: { kind: 'stolen', fine: 0, points: 0, text: 'driving a car that is not yours' },
};

export interface Post { id: string; x: number; z: number; /** Way the car faces. */ yaw: number; where: string; /** Too busy with somebody else to look at you. */ busy: boolean }
const inCity = (v: number): boolean => v > WORLD_BOUNDS.minX + 60 && v < WORLD_BOUNDS.maxX - 60;
const XS = LINES.xs.filter(inCity), ZS = LINES.zs.filter((z) => z < CORE.z0 && z > WORLD_BOUNDS.minZ + 40);
/** Every place a police car could sit all day without anybody asking why: just past a junction, tight to the kerb. */
export const POSTS: Post[] = (() => {
  const out: Post[] = [
    { id: 'p_blvd_e', x: 268, z: 11.6, yaw: Math.PI / 2, where: 'the east end of the boulevard', busy: false },
    { id: 'p_blvd_w', x: -300, z: -11.6, yaw: -Math.PI / 2, where: 'the west end of the boulevard', busy: false },
  ];
  for (let i = 0; i < 14; i++) {
    const up = i % 2 === 0, a = mix(i, 50), b = mix(i, 51), side = mix(i, 52) % 2 ? 1 : -1;
    if (up) { const x = XS[a % XS.length], j = b % (ZS.length - 1), z = (ZS[j] + ZS[j + 1]) / 2 + 16; out.push({ id: `p_${i}`, x: x - side * 8.5, z, yaw: side > 0 ? 0 : Math.PI, where: `${Math.abs(Math.round(x / 98))}${x < 0 ? ' West' : ' East'} Avenue`, busy: false }); }
    else { const z = ZS[b % ZS.length], j = a % (XS.length - 1), x = (XS[j] + XS[j + 1]) / 2 + 16; out.push({ id: `p_${i}`, x, z: z + side * 8.5, yaw: side > 0 ? Math.PI / 2 : -Math.PI / 2, where: `${Math.abs(Math.round(z / 98))} North Street`, busy: false }); }
  }
  return out;
})();
export const ON_DUTY = 7;
/** Who is out today. They move every day, so yesterday's trap is a clear road and yesterday's clear road is a trap. */
export function postsOn(day: number): Post[] {
  return POSTS.map((p, i) => ({ p, k: mix(i + 1, 900 + day) })).sort((a, b) => a.k - b.k).slice(0, ON_DUTY).map(({ p, k }) => ({ ...p, busy: k % 5 === 0 }));
}

export type Plea = 'fair' | 'doubt' | 'sob' | 'bribe' | 'lie';
export interface Verdict { text: string; fine: number; points: number; out: 'ticket' | 'warning' | 'arrest' }
/** What the officer makes of it. Kind ones bend, honest ones do not, and bored ones have heard yours before. */
export function hear(b: Being, o: Offence, plea: Plea, used: boolean, rnd: () => number = Math.random): Verdict {
  const { temper, warmth, honest } = b.t, r = rnd() * 100, same = (text: string): Verdict => ({ text, fine: o.fine, points: o.points, out: 'ticket' });
  if (plea === 'fair') return r < warmth * 0.35 && o.points < 2 ? { text: '"You would be amazed how rarely anybody says that." The book closes. "Go on. Slowly."', fine: 0, points: 0, out: 'warning' } : same('"Thank you for not making this a whole thing." The ticket tears off with a nice clean sound.');
  if (plea === 'doubt') return temper > 55 ? { text: o.kmh ? `The gun is turned round so you can read it. It says ${o.kmh}. "It does not have opinions. I do. Mine cost extra."` : '"Were we watching the same road?" The pen goes back to the top of the page and starts again.', fine: Math.round(o.fine * 1.4), points: o.points, out: 'ticket' } : same('"I hear you," they say, and write it down anyway.');
  if (plea === 'sob') {
    if (used) return { text: '"Your mother again? She has had a terrible week." They do not smile at all.', fine: Math.round(o.fine * 1.25), points: o.points, out: 'ticket' };
    return r < warmth * 0.75 ? { text: 'They look at you for a while. "Mine is in there too. Go and see her. SLOWLY."', fine: 0, points: 0, out: 'warning' } : same('"Which ward?" You do not know which ward.');
  }
  if (plea === 'bribe') return honest < 42 ? { text: 'It vanishes. You did not even see the hand move. "I must have the wrong car."', fine: 0, points: 0, out: 'warning' } : honest > 78 ? { text: '"Say that again. A little louder, for the camera." Behind them, a second car door opens.', fine: 0, points: 0, out: 'arrest' } : { text: '"I am going to pretend that was a receipt." The pen presses harder.', fine: o.fine * 2, points: o.points + 1, out: 'ticket' };
  return r < 62 - honest * 0.35 - temper * 0.1 ? { text: '"Your cousin." A long look at the plate, and a longer one at you. "Tell your cousin the tail light is out."', fine: 0, points: 0, out: 'warning' } : { text: '"That is funny, because your cousin rang us about it an hour ago."', fine: 0, points: 0, out: 'arrest' };
}
