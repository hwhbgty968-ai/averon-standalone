// Cards, as played by people with nothing but time. Rules only: Pontoon against whoever holds the bank, and three-card Brag
// against two people who are lying about what they have. Game money, game cards.

export interface Card { r: number; s: 0 | 1 | 2 | 3 } // r 2..14, ace high
export const FACE = (r: number): string => (r === 14 ? 'A' : r === 13 ? 'K' : r === 12 ? 'Q' : r === 11 ? 'J' : `${r}`);
export const SUIT = ['♠', '♥', '♦', '♣'] as const;
export type Rnd = () => number;

export function deck(rnd: Rnd = Math.random): Card[] {
  const d: Card[] = [];
  for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) d.push({ r, s: s as Card['s'] });
  for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}

// ---------------------------------------------------------------- Pontoon
export function total(h: Card[]): number {
  let n = 0, aces = 0;
  for (const c of h) { n += c.r === 14 ? 11 : Math.min(10, c.r); if (c.r === 14) aces++; }
  while (n > 21 && aces) { n -= 10; aces--; }
  return n;
}
/** Bust 0, ordinary totals, then a five-card trick, then a pontoon. */
export function worth(h: Card[]): number {
  const t = total(h);
  return t > 21 ? 0 : h.length === 2 && t === 21 ? 23 : h.length >= 5 ? 22 : t;
}
export class Pontoon {
  mine: Card[]; bank: Card[];
  /** The bank has looked at the next card, and then dealt from somewhere else. */
  bent = false;
  over = false;
  private d: Card[];
  constructor(readonly stake: number, private honest: number, private rnd: Rnd = Math.random) {
    this.d = deck(rnd);
    this.mine = [this.d.pop()!, this.d.pop()!];
    this.bank = [this.d.pop()!, this.d.pop()!];
  }
  twist(): Card { const c = this.d.pop()!; this.mine.push(c); if (total(this.mine) > 21 || this.mine.length >= 5) this.over = true; return c; }
  /** You are done. The bank plays, straight or otherwise. */
  stick(): void {
    this.over = true;
    if (worth(this.mine) === 0) return;
    while (this.bank.length < 5 && worth(this.bank) > 0 && total(this.bank) < 16) this.bank.push(this.d.pop()!);
    if (worth(this.bank) < worth(this.mine) && this.honest < 45 && this.rnd() < (45 - this.honest) / 60) {
      // A better card was nearer the bottom
      const need = 21 - total(this.bank.slice(0, 1));
      const i = this.d.findIndex((c) => (c.r === 14 ? 11 : Math.min(10, c.r)) === Math.min(11, need));
      if (i >= 0) { this.bank = [this.bank[0], this.d.splice(i, 1)[0]]; this.bent = true; }
    }
  }
  /** Money back over the table: 0 lost, twice the stake for a win, two and a half for a pontoon. The bank takes ties. */
  pays(): number { const a = worth(this.mine), b = worth(this.bank); return a && a > b ? Math.round(this.stake * (a === 23 ? 2.5 : 2)) : 0; }
}

// ---------------------------------------------------------------- Brag
/** Three of a kind, a running flush, a run, a flush, a pair, or your best card and a straight face. */
export function rank(h: Card[]): number {
  const r = h.map((c) => c.r).sort((a, b) => b - a), flush = h.every((c) => c.s === h[0].s), low = r[0] === 14 && r[1] === 3 && r[2] === 2, run = low || (r[0] - r[1] === 1 && r[1] - r[2] === 1);
  const tail = (a: number, b = 0, c = 0): number => a / 15 + b / 225 + c / 3375;
  if (r[0] === r[2]) return 5 + (r[0] === 3 ? 0.99 : tail(r[0])); // three threes beat everything, nobody knows why
  const high = low ? 13.5 : r[0];
  if (flush && run) return 4 + tail(high);
  if (run) return 3 + tail(high);
  if (flush) return 2 + tail(...(r as [number, number, number]));
  if (r[0] === r[1]) return 1 + tail(r[0], r[2]);
  if (r[1] === r[2]) return 1 + tail(r[1], r[0]);
  return tail(...(r as [number, number, number]));
}
export const NAMES = ['high card', 'pair', 'flush', 'run', 'running flush', 'prial'];
export const handName = (h: Card[]): string => { const k = Math.floor(rank(h)); return k ? NAMES[k] : `${FACE(Math.max(...h.map((c) => c.r)))} high`; };

export interface Player { name: string; nerve: number; honest: number; cards: Card[]; in: boolean; put: number; said: string }
export class Brag {
  you: Player; them: Player[];
  pot = 0; bet: number; round = 0; over = false; winner: Player | null = null;
  constructor(readonly ante: number, them: { name: string; nerve: number; honest: number }[], private rnd: Rnd = Math.random) {
    const d = deck(rnd), deal = (): Card[] => [d.pop()!, d.pop()!, d.pop()!];
    this.you = { name: 'You', nerve: 50, honest: 50, cards: deal(), in: true, put: ante, said: '' };
    this.them = them.map((t) => ({ ...t, cards: deal(), in: true, put: ante, said: 'In.' }));
    this.pot = ante * (them.length + 1); this.bet = ante;
  }
  get left(): Player[] { return this.them.filter((t) => t.in); }
  /** How sure of themselves somebody is, having looked at their cards. Brave people are sure of worse cards. */
  private sure(p: Player): number { const k = rank(p.cards); return Math.min(1, (k >= 1 ? 0.62 + (k - 1) * 0.13 : k * 0.55) + (p.nerve - 50) / 260 + (this.rnd() - 0.5) * 0.24); }
  private others(cost: number, raised: boolean): void {
    for (const p of this.left) {
      const s = this.sure(p), heat = 0.27 + this.round * 0.075 + (raised ? 0.13 : 0);
      if (s < heat && this.left.length > 0) { p.in = false; p.said = raised ? 'Too rich.' : 'I am out.'; continue; }
      p.put += cost; this.pot += cost;
      p.said = s > 0.85 ? 'All day long.' : s > 0.6 ? 'In.' : 'Go on then.';
      if (s > 0.8 && this.rnd() < 0.4 && this.bet < this.ante * 8) { this.bet *= 2; p.said = `${p.said} Up it.`; }
    }
    this.round++;
    if (!this.left.length) this.end(this.you);
  }
  /** What staying in costs you now. */
  stay(): number { const c = this.bet; this.you.put += c; this.pot += c; this.others(c, false); return c; }
  raise(): number { this.bet *= 2; const c = this.bet; this.you.put += c; this.pot += c; this.others(c, true); return c; }
  fold(): void { this.you.in = false; this.end([...this.left].sort((a, b) => rank(b.cards) - rank(a.cards))[0]); }
  /** Pay double, turn them all over. */
  get seeCost(): number { return this.bet * 2; }
  see(): number { const c = this.seeCost; this.you.put += c; this.pot += c; this.end([this.you, ...this.left].sort((a, b) => rank(b.cards) - rank(a.cards))[0]); return c; }
  private end(w: Player): void { this.over = true; this.winner = w; }
}
