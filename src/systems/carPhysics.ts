/**
 * How a car behaves, worked out rather than steered: four tyres that only grip so hard, weight that moves about, an
 * engine that has to get through its gears, and what happens when any of that is asked for more than there is.
 *
 * Tyres follow Pacejka's curve (grip climbs with slip, peaks, and falls away), and drive, braking and cornering all
 * come out of the same limited amount of it. Unreal's Chaos vehicles are set up the same way, and the shapes of the
 * torque curve and the slip curve here are the ones its vehicle guide recommends starting from.
 */
export interface CarSpec {
  /** Kilos, and how far the front and back wheels are from the middle. */
  mass: number; front: number; rear: number;
  /** Height of the weight, and how spread out it is (1 is a plain brick). */
  high: number; spread: number;
  /** Tyre grip in g: before it lets go, and what is left once it has. */
  grip: number; slide: number;
  /** Hardest pull off the line in metres per second squared, and flat out speed. */
  pull: number; top: number;
  /** Hardest braking. */
  stop: number;
  /** Full lock, in radians. */
  lock: number;
  /** Share of the drive that goes to the back wheels. */
  tail: number;
}
export const CARS: Record<'sport' | 'sedan' | 'suv' | 'van' | 'bus', CarSpec> = {
  sport: { mass: 1350, front: 1.5, rear: 1.4, high: 0.42, spread: 1, grip: 2.25, slide: 0.76, pull: 17, top: 38, stop: 21, lock: 0.6, tail: 1 },
  sedan: { mass: 1500, front: 1.45, rear: 1.5, high: 0.52, spread: 1.05, grip: 1.95, slide: 0.78, pull: 14.5, top: 34.5, stop: 18.5, lock: 0.6, tail: 0.35 },
  suv: { mass: 2100, front: 1.5, rear: 1.5, high: 0.72, spread: 1.1, grip: 1.75, slide: 0.8, pull: 13.2, top: 33, stop: 16.5, lock: 0.57, tail: 0.5 },
  van: { mass: 2700, front: 1.9, rear: 1.9, high: 0.95, spread: 1.15, grip: 1.45, slide: 0.82, pull: 10, top: 28.5, stop: 14, lock: 0.6, tail: 1 },
  bus: { mass: 11000, front: 3.1, rear: 2.7, high: 1.2, spread: 1.2, grip: 1.15, slide: 0.85, pull: 6.8, top: 23, stop: 11, lock: 0.66, tail: 1 },
};
/** Share of a tank used up by every metre: about half an hour of driving flat out. */
export const THIRST = 0.0019;
/** What state the car is in. `tune` is the garage's work, `boost` your foot right down. */
export interface CarShape { fuel: number; hp: number; flat: boolean; wet: boolean; rough: boolean; tune: number; boost: number }
/**
 * What that leaves you with. Everything that can go wrong takes the edge off, but a car that still runs always keeps up
 * with the traffic: nobody else on the road ever runs dry, so crawling along behind them only looks broken.
 */
export function fitness(c: CarSpec, q: CarShape): { top: number; power: number; drag: number } {
  const dry = q.fuel <= 0, boost = dry ? 1 : q.boost, well = 0.84 + 0.16 * clamp(q.hp / 60, 0, 1);
  const top = Math.max(c.top * 0.66, c.top * boost * q.tune * well * (dry ? 0.74 : 1) * (q.flat ? 0.7 : 1) * (q.wet ? 0.94 : 1)) * (q.rough ? 0.72 : 1);
  return { top, power: (1 + (boost - 1) * 0.9) * q.tune * well * (dry ? 0.75 : 1), drag: (q.flat ? 0.5 : 0) };
}
const G = 9.81;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

/** What the car is doing: along its nose, towards its left, and how fast it is turning left. */
export interface CarState { along: number; side: number; spin: number }
export interface CarInput {
  /** 1 flat out, -1 brake (and then reverse). */
  gas: number;
  /** 1 full left, -1 full right. */
  steer: number;
  hand: boolean;
  /** 1 on a dry road, less in the wet, on grass or on sand. */
  grip: number;
  /** Engine and top speed, for tuning, damage and putting your foot right down. */
  power: number; top: number;
  /** Soft ground drags at the wheels. */
  drag?: number;
}
export interface CarFeel {
  /** How far past their best the front and back tyres are, 0 to 1 and beyond. */
  front: number; rear: number;
  /** What the people inside feel, in g: pushed back, and pushed to the right. */
  ahead: number; across: number;
  /** Wheels turning faster than the road. */
  wheelspin: number;
}

/** Grip against slip: up to a peak, then away. x is slip as a share of the best angle. */
export function tyre(x: number, slide: number): number {
  const a = Math.abs(x);
  if (a <= 1) return Math.sign(x) * Math.sin((Math.PI / 2) * Math.pow(a, 0.86));
  return Math.sign(x) * (slide + (1 - slide) * Math.exp(-(a - 1) * 0.9));
}
/** Slip angle at which a road tyre is at its best. */
const BEST = 0.155;

/** Gears, for the pull and the noise. */
export const GEARS = [0, 0.16, 0.32, 0.5, 0.72, 1.02];
export function gearAt(v: number, top: number, was: number): number {
  const f = Math.abs(v) / Math.max(1, top);
  let g = clamp(was, 1, 5);
  while (g < 5 && f > GEARS[g]) g++;
  while (g > 1 && f < GEARS[g - 1] * 0.82) g--;
  return g;
}
/** Revs, 0 to 1. */
export const revsAt = (v: number, top: number, gear: number): number => clamp(0.18 + 0.82 * (Math.abs(v) / Math.max(1, top) / GEARS[gear]), 0.12, 1);
/** Pull against revs: flat in the middle, tailing off at the red line. */
export const torque = (revs: number): number => clamp(0.72 + revs * 0.75 - revs * revs * 0.62, 0.55, 1);

/** Wheel angle for how far over the wheel is held: full lock when parking, and no more than the tyres can use at speed. */
export function lockAt(c: CarSpec, v: number, grip: number): number {
  const hold = Math.atan(((c.front + c.rear) * c.grip * grip * G) / Math.max(4, v * v));
  return Math.min(c.lock, hold + BEST * (0.72 + 0.35 * Math.min(1, 9 / Math.max(1, v))));
}

const feel: CarFeel = { front: 0, rear: 0, ahead: 0, across: 0, wheelspin: 0 };
/** One moment of driving. Changes `s`, returns how it felt (the same object every time). */
export function drive(c: CarSpec, s: CarState, i: CarInput, dt: number, gear = 1): CarFeel {
  const n = Math.max(1, Math.ceil(dt / (1 / 240))), h = dt / n, L = c.front + c.rear, I = c.mass * c.spread * c.front * c.rear, mu = c.grip * i.grip;
  const v0 = Math.abs(s.along), held = clamp(i.steer, -1, 1) * lockAt(c, v0, i.grip);
  // Hands correct a slide without being told, the way anybody's do
  const back = Math.atan2(s.side - c.rear * s.spin, Math.max(v0, 2.2)), past = Math.abs(back) - BEST * 0.9, delta = clamp(held + (past > 0 && !i.hand && v0 > 4 && s.along > 0 ? Math.sign(back) * past * 0.85 : 0), -c.lock, c.lock);
  feel.front = feel.rear = feel.ahead = feel.across = feel.wheelspin = 0;
  let ax = 0;
  for (let k = 0; k < n; k++) {
    const u = s.along, sp = Math.abs(u), dir = u >= 0 ? 1 : -1;
    // Weight goes back when you pull away and forward when you brake
    const shift = clamp((ax * c.high) / (G * L), -0.26, 0.26), Wf = (c.rear / L - shift) * c.mass * G, Wr = (c.front / L + shift) * c.mass * G;
    // What the engine and the brakes ask for
    const want = i.gas * dir;
    let push = 0, brake = 0;
    if (i.gas && sp > 0.4 && want < 0) brake = c.stop * Math.abs(i.gas);
    else if (i.gas) { const top = i.gas < 0 ? 13.5 : i.top, f = Math.min(1, sp / Math.max(1, top)); push = sp >= top ? 0 : i.gas * c.pull * i.power * torque(revsAt(u, top, i.gas < 0 ? 1 : gear)) * (1 - 0.5 * f * f) * (i.gas < 0 ? 0.62 : 1); }
    // Drive and brakes use up grip that the corners then cannot have
    const Rmax = mu * Wr, Fmax = mu * Wf;
    const loose = i.hand || sp < 5 ? 0 : clamp((Math.abs(Math.atan2(s.side - c.rear * s.spin, Math.max(sp, 2.2))) / BEST - 0.8) * 1.6, 0, 0.8); // traction control eases off for you
    let Xr = push * c.mass * c.tail * (1 - loose), Xf = push * c.mass * (1 - c.tail);
    if (Math.abs(Xr) > Rmax) { feel.wheelspin = Math.max(feel.wheelspin, Math.min(1, Math.abs(Xr) / Rmax - 1)); Xr = Math.sign(Xr) * Rmax * 0.94; }
    if (Math.abs(Xf) > Fmax) { feel.wheelspin = Math.max(feel.wheelspin, Math.min(1, Math.abs(Xf) / Fmax - 1)); Xf = Math.sign(Xf) * Fmax * 0.94; }
    if (brake) { const B = Math.min(brake * c.mass, 0.96 * (Fmax + Rmax)); Xf -= dir * B * 0.64; Xr -= dir * B * 0.36; }
    if (i.hand && sp > 0.3) Xr = -dir * Rmax * 0.4; // locked: sliding rubber
    const Yf = (i.hand ? 0.74 : 1) * Fmax * Math.sqrt(Math.max(0.08, 1 - (Xf / Fmax) ** 2)), Yr = Rmax * (i.hand ? 0.42 : Math.sqrt(Math.max(0.08, 1 - (Xr / Rmax) ** 2)));
    // Which way each end is going, against which way its wheels point
    const roll = Math.max(sp, 2.2), af = Math.atan2(s.side + c.front * s.spin, roll) - delta * dir, ar = Math.atan2(s.side - c.rear * s.spin, roll), xf = af / BEST, xr = ar / BEST;
    feel.front = Math.max(feel.front, Math.abs(xf)); feel.rear = Math.max(feel.rear, i.hand && sp > 3 ? 1.6 : Math.abs(xr));
    const lf = -Yf * tyre(xf, c.slide), lr = -Yr * tyre(xr, c.slide);
    const slow = clamp((sp - 1.2) / 2.6, 0, 1); // walking pace: it simply goes where the wheels point
    const roughly = 0.35 + 0.011 * sp * sp * ((c.pull * 0.5) / (0.011 * i.top * i.top + 0.35)) + (i.drag ?? 0) + (i.gas ? 0 : 1.1 + sp * 0.055); // rolling, air, and the engine holding it back
    ax = (Xf + Xr - lf * Math.sin(delta) * dir) / c.mass - (sp > 0.05 ? dir * roughly : 0);
    const ay = (lf * Math.cos(delta) + lr) / c.mass;
    const u1 = u + (ax + s.side * s.spin * slow) * h;
    s.along = !i.gas && sp < 0.25 && !brake ? 0 : (brake || !i.gas || i.hand) && Math.sign(u1) !== dir && sp < 1 ? 0 : u1;
    s.side += (ay - u * s.spin) * h * slow; s.spin += ((c.front * lf * Math.cos(delta) - c.rear * lr) / I) * h * slow;
    const easy = (u * Math.tan(delta) * dir * dir) / L; // the way it would turn on rails
    s.spin += (easy - s.spin) * (1 - slow) * Math.min(1, h * 30); s.side *= 1 - (1 - slow) * Math.min(1, h * 24);
    // Electronics: a little help straightening up, unless you have asked for the back to go
    if (!i.hand) { const over = Math.abs(ar) > BEST ? 3.4 : 1.1; s.spin -= (s.spin - clamp(easy, -mu * G / roll, mu * G / roll)) * Math.min(1, h * over); }
    s.spin = clamp(s.spin, -3.4, 3.4);
    feel.ahead += ax / G / n; feel.across += ay / G / n;
  }
  return feel;
}

/**
 * A knock from something with weight. (nx, nz) points from it to you, in the world. Returns how hard it was, in metres
 * per second, and how fast the other thing is now moving that way.
 */
export function knockOn(s: CarState, yaw: number, mass: number, nx: number, nz: number, ox: number, oz: number, other: number, arm: number, spring = 0.18, rub = 0.35): { into: number; push: number } {
  const S = Math.sin(yaw), C = Math.cos(yaw), vx = S * s.along + C * s.side, vz = C * s.along - S * s.side, into = -((vx - ox) * nx + (vz - oz) * nz);
  if (into <= 0) return { into: 0, push: 0 };
  const share = other === Infinity ? 1 : other / (mass + other), j = into * (1 + spring) * share;
  // Along the surface: paint against paint slows you down a bit, however straight the hit was
  const tx = -nz, tz = nx, slip = (vx - ox) * tx + (vz - oz) * tz, f = clamp(slip * 0.5, -rub * j, rub * j);
  const wx = vx + nx * j - tx * f, wz = vz + nz * j - tz * f;
  s.along = S * wx + C * wz; s.side = C * wx - S * wz;
  // Caught on one corner, it swings round
  const lever = nx * C - nz * S; // push towards your left
  s.spin = clamp(s.spin + (arm * lever * j) / (mass > 5000 ? 9 : 3.2), -3, 3);
  return { into, push: other === Infinity ? 0 : (into * (1 + spring) * mass) / (mass + other) };
}
