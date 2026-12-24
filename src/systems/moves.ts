/** Getting about on foot with some weight behind it. */
export interface Pace { x: number; z: number }
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

/** Quick to a jog, a few strides to a sprint, and a skid to stop or turn round. `hold` is how much the ground gives you: 1 dry, less in rain, very little in the air. */
export function carryOn(v: Pace, wx: number, wz: number, dt: number, hold = 1): { ahead: number; across: number } {
  const sp = Math.hypot(v.x, v.z), want = Math.hypot(wx, wz), dx = wx - v.x, dz = wz - v.z, d = Math.hypot(dx, dz);
  if (d < 1e-4) return { ahead: 0, across: 0 };
  const rate = (want < 0.1 ? 30 : want > sp + 0.2 && sp > 5.6 ? 13 : sp > 7 ? 30 : 44) * hold, k = Math.min(1, (rate * dt) / d);
  v.x += dx * k; v.z += dz * k;
  const ax = (dx * k) / Math.max(dt, 1e-4), az = (dz * k) / Math.max(dt, 1e-4), l = Math.hypot(v.x, v.z) || 1;
  return { ahead: (ax * v.x + az * v.z) / l, across: (ax * v.z - az * v.x) / l };
}
/** Radians of stride per second at this speed, and how far the legs swing. */
export const stridePace = (sp: number): number => 2.4 + sp * 1.07;
export const strideSwing = (sp: number): number => clamp(0.2 + sp * 0.062, 0, 0.8);

/** What to do about a drop: speed in metres a second at the ground, and how fast you were running. */
export function landing(v: number, run: number): 'nothing' | 'step' | 'crouch' | 'roll' | 'fall' {
  if (v > 13.2 && !(run > 5 && v < 15.6)) return 'fall';
  if (v > 9.8 && run > 3.5) return 'roll';
  return v > 7.5 ? 'crouch' : v > 5 ? 'step' : 'nothing';
}
/** Over it, on to it, or leave it alone: how high it is above your feet, how deep it is, and whether there is room on top and beyond. */
export function scale(up: number, deep: number, roomOn: boolean, roomPast: boolean): 'vault' | 'climb' | null {
  if (up < 0.45 || up > 2.3) return null;
  if (up <= 1.35 && deep < 1.5 && roomPast) return 'vault';
  return roomOn ? 'climb' : null;
}
/** What a car does to you: metres a second at your legs, to health points. Walking pace is a bruise; town speed is hospital. */
export const carHurt = (v: number): number => (v < 2.5 ? 0 : Math.min(95, (v - 2) * (v < 9 ? 3 : 3.9)));
