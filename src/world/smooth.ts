/**
 * Keeps the game smooth on whatever it is running on. It watches how long frames take and picks how sharply to draw the
 * scene: quickly down when frames are late, slowly up when there is room, and less and less often if going up did not work.
 */
export class Smooth {
  /** 0 is the sharpest rung. */
  step: number;
  private span = 0;
  private frames: number[] = [];
  private settle = 1.2;
  private calm = 0;
  private late = 0;
  private wait = 6;
  private sinceUp = Infinity;
  /** Longest frame we accept, in ms. Grows if the browser itself will not go faster (Safari in Low Power Mode stops at 30). */
  private goal = 18.4;
  private from = -1;
  /** Frame time before stepping down, and how long to leave things alone after finding out that it is no use. */
  private before = 0;
  private rest = 0;

  constructor(readonly rungs: number, start: number) { this.step = Math.max(0, Math.min(rungs - 1, start)); }

  /** Call once a frame. Returns true when the step has changed. */
  feed(sec: number): boolean {
    if (!(sec > 0) || sec > 0.4) { this.span = 0; this.frames.length = 0; return false; } // hidden tab, or loading
    if (this.settle > 0) { this.settle -= Math.min(sec, 0.1); return false; }
    this.frames.push(sec * 1000);
    this.span += sec;
    this.sinceUp += sec;
    if (this.span < 0.7 || this.frames.length < 6) return false;
    const f = this.frames.sort((a, b) => a - b), avg = f.reduce((a, b) => a + b, 0) / f.length, mid = f[f.length >> 1], span = this.span;
    this.frames = [];
    this.span = 0;
    // One hiccup is not a slow computer: judge by the usual frame as well as the average
    const slow = avg > this.goal && f[Math.floor(f.length * 0.7)] > this.goal;
    this.rest = Math.max(0, this.rest - span);
    if (slow) {
      this.calm = 0;
      if (this.rest > 0) return false;
      if (++this.late < (avg > this.goal * 1.5 ? 1 : 2)) return false;
      this.late = 0;
      if (this.sinceUp < 12) this.wait = Math.min(150, this.wait * 2.5); // that last step up was too much
      if (this.step >= this.rungs - 1) {
        // Nothing left to give. A steady beat here means the browser is holding us back, not the graphics
        const steady = f[Math.floor(f.length * 0.9)] - f[Math.floor(f.length * 0.1)] < 6;
        if (steady && mid < 40 && this.goal < mid * 1.08) { this.goal = mid * 1.12; return this.go(this.from >= 0 ? this.from : this.step); }
        // Something else is using the computer: a softer picture bought nothing, so have the sharp one back
        if (this.from >= 0 && avg > this.before * 0.85) { this.rest = 25; const back = this.from; this.from = -1; return this.go(back); }
        return false;
      }
      if (this.from < 0) { this.from = this.step; this.before = avg; }
      return this.go(this.step + (avg > this.goal * 2.4 ? 3 : avg > this.goal * 1.5 ? 2 : 1));
    }
    this.late = 0;
    this.from = -1;
    this.calm = avg < this.goal * 0.95 && f[Math.floor(f.length * 0.94)] < this.goal * 1.25 ? this.calm + span : 0;
    if (this.calm < this.wait || this.step === 0) return false;
    this.sinceUp = 0;
    return this.go(this.step - 1);
  }

  private go(to: number): boolean {
    const next = Math.max(0, Math.min(this.rungs - 1, to)), changed = next !== this.step;
    this.step = next;
    this.calm = 0;
    this.settle = 0.5;
    return changed;
  }
}

/** Scene pixels per screen point, sharpest first, for each setting. Never sharper than the screen can show. */
export const RUNGS = { High: [2, 1.7, 1.45, 1.25, 1.08, 0.94, 0.82, 0.7], Med: [1.5, 1.28, 1.1, 0.95, 0.82, 0.7], Low: [1, 0.85, 0.72, 0.6] } as const;

export function rungsFor(q: keyof typeof RUNGS, screen: number): number[] {
  const all = RUNGS[q].filter((r) => r <= screen + 0.001);
  return all[0] < screen && screen < RUNGS[q][0] ? [screen, ...all] : [...all];
}
