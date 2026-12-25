// Where the player likes the camera: how far back, how high, how wide, over which shoulder, or out of their own eyes.
// On foot and at the wheel are kept apart. Nothing in here draws; the city reads it every frame.

export type FootView = 'Close' | 'Normal' | 'Far' | 'First person';
export type CarView = 'Close' | 'Normal' | 'Far' | 'Bonnet' | 'First person';
export type Place = 'foot' | 'car' | 'craft';

export interface ViewPrefs {
  /** Out of your own eyes on foot. */
  eyes: boolean;
  /** Metres behind you on foot. */
  foot: number;
  seat: 'behind' | 'bonnet' | 'eyes';
  /** How far behind a car, boat or plane, against what suits it (1). */
  car: number;
  /** Metres higher or lower than usual. */
  height: number;
  /** Degrees wider or narrower than usual. */
  wide: number;
  /** Which shoulder it looks over when close: -1 left, 0 neither, 1 right. */
  side: number;
  /** Up is down. */
  flip: boolean;
}

export const FOOT: [FootView, number][] = [['Close', 3.6], ['Normal', 7.4], ['Far', 12]];
export const CAR: [CarView, number][] = [['Close', 0.74], ['Normal', 1], ['Far', 1.5]];
export const LIMITS = { foot: [2.2, 16], car: [0.6, 2.2], height: [-0.6, 1.6], wide: [-10, 25] } as const;
export const USUAL: Readonly<ViewPrefs> = { eyes: false, foot: 7.4, seat: 'behind', car: 1, height: 0, wide: 0, side: 1, flip: false };

const within = (v: unknown, [lo, hi]: readonly [number, number], or: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : or);

/** Whatever was saved, made safe to use. */
export function viewFrom(raw: unknown): ViewPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof ViewPrefs, unknown>>;
  return {
    eyes: r.eyes === true, foot: within(r.foot, LIMITS.foot, USUAL.foot),
    seat: r.seat === 'bonnet' || r.seat === 'eyes' ? r.seat : 'behind', car: within(r.car, LIMITS.car, USUAL.car),
    height: within(r.height, LIMITS.height, 0), wide: within(r.wide, LIMITS.wide, 0),
    side: r.side === -1 || r.side === 0 ? r.side : 1, flip: r.flip === true,
  };
}

const nearest = <T extends string>(list: [T, number][], d: number): T => list.reduce((a, b) => (Math.abs(Math.log(b[1] / d)) < Math.abs(Math.log(a[1] / d)) ? b : a))[0];
export const footView = (p: ViewPrefs): FootView => (p.eyes ? 'First person' : nearest(FOOT, p.foot));
export const carView = (p: ViewPrefs): CarView => (p.seat === 'eyes' ? 'First person' : p.seat === 'bonnet' ? 'Bonnet' : nearest(CAR, p.car));
export const viewName = (p: ViewPrefs, at: Place): string => (at === 'foot' ? footView(p) : at === 'car' ? carView(p) : nearest(CAR, p.car));

export function setFoot(p: ViewPrefs, v: FootView): void { p.eyes = v === 'First person'; if (!p.eyes) p.foot = FOOT.find((q) => q[0] === v)![1]; }
export function setCar(p: ViewPrefs, v: CarView): void { p.seat = v === 'First person' ? 'eyes' : v === 'Bonnet' ? 'bonnet' : 'behind'; if (p.seat === 'behind') p.car = CAR.find((q) => q[0] === v)![1]; }

/** The next view round, and what it is called. */
export function nextView(p: ViewPrefs, at: Place): string {
  const go = <T extends string>(l: T[], now: T): T => l[(l.indexOf(now) + 1) % l.length];
  if (at === 'foot') setFoot(p, go<FootView>(['Normal', 'Far', 'First person', 'Close'], footView(p)));
  else if (at === 'car') setCar(p, go<CarView>(['Normal', 'Far', 'Bonnet', 'First person', 'Close'], carView(p)));
  else p.car = CAR.find((q) => q[0] === go<CarView>(['Normal', 'Far', 'Close'], nearest(CAR, p.car)))![1];
  return viewName(p, at);
}

/** Closer (minus) or further (plus), as far as it goes. Keep pushing in when you are as close as you can be and it goes to your own eyes; pull out to leave them. */
export class Zoom {
  private push = 0;
  by(p: ViewPrefs, at: Place, amount: number): void {
    if (!Number.isFinite(amount) || !amount) return;
    if (this.push && Math.sign(this.push) !== Math.sign(amount)) this.push = 0;
    const inside = at === 'foot' ? p.eyes : at === 'car' && p.seat !== 'behind';
    if (inside) {
      if (amount < 0) return;
      this.push += amount;
      if (this.push < 0.12) return;
      this.push = 0;
      if (at === 'foot') { p.eyes = false; p.foot = LIMITS.foot[0]; } else { p.seat = 'behind'; p.car = LIMITS.car[0]; }
      return;
    }
    const k = at === 'foot' ? 'foot' : 'car', [lo, hi] = LIMITS[k], was = p[k];
    p[k] = Math.max(lo, Math.min(hi, was * Math.exp(Math.max(-0.6, Math.min(0.6, amount)))));
    if (was > lo || amount > 0 || at === 'craft') { this.push = 0; return; }
    this.push += amount;
    if (this.push > -0.35) return;
    this.push = 0;
    if (at === 'foot') p.eyes = true; else p.seat = 'eyes';
  }
}

/** How far to the side it sits, on foot: only once it is close enough for your head to be in the way. */
export const shoulder = (p: ViewPrefs, dist: number): number => p.side * 0.55 * Math.max(0, Math.min(1, (6 - dist) / 2.2));
