import { describe, expect, it } from 'vitest';
import { Brag, Pontoon, deck, rank, total, worth, type Card } from '../src/systems/cards';
import { answerTo, being, memory, moodOf, remember, swings, type PeopleSave, type Scene } from '../src/systems/people';

const c = (r: number, s: Card['s'] = 0): Card => ({ r, s });
const scene: Scene = { day: 3, hour: 12, wet: false, season: 'winter', fame: 0, wanted: false, rumours: ['Something.'] };

describe('People', () => {
  it('the same person is always the same person, and a crowd is not', () => {
    expect(being(12)).toEqual(being(12));
    const names = new Set<string>(), words = new Set<string>();
    for (let i = 0; i < 300; i++) { const b = being(i); names.add(b.name); words.add(b.words.join()); expect(b.words[0]).not.toBe(b.words[1]); for (const v of Object.values(b.t)) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(100); } }
    expect(names.size).toBeGreaterThan(280); expect(words.size).toBeGreaterThan(270);
  });
  it('some swing back when insulted, most do not, and nobody does for a compliment', () => {
    let mad = 0;
    for (let i = 0; i < 400; i++) { if (answerTo(being(i), { f: 0, met: 0, day: 0 }, 'insult', scene, () => 0.5).does === 'fight') mad++; expect(answerTo(being(i), { f: 0, met: 0, day: 0 }, 'praise', scene).does).toBeUndefined(); }
    expect(mad).toBeGreaterThan(40); expect(mad).toBeLessThan(200);
    expect([...Array(400).keys()].filter((i) => swings(being(i))).length).toBeGreaterThan(40);
  });
  it('they remember, hold grudges, and the save never grows without end', () => {
    const s: PeopleSave = {};
    remember(s, 5, -30, 1); remember(s, 5, -30, 1);
    expect(memory(s, 5).grudge).toBe(true);
    remember(s, 5, 60, 2);
    expect(memory(s, 5).grudge).toBeUndefined();
    remember(s, 7, 90, 1);
    for (let i = 100; i < 400; i++) remember(s, i, 1, 2);
    expect(Object.keys(s).length).toBeLessThanOrEqual(90);
    expect(memory(s, 7).f).toBe(90);
    expect(moodOf(being(1), 4)).toEqual(moodOf(being(1), 4));
  });
});

describe('Cards', () => {
  it('counts aces kindly and puts a five-card trick under a pontoon', () => {
    expect(total([c(14), c(13)])).toBe(21); expect(total([c(14), c(14), c(9)])).toBe(21); expect(total([c(14), c(9), c(5)])).toBe(15);
    expect(worth([c(14), c(13)])).toBeGreaterThan(worth([c(2), c(3), c(4), c(2), c(5)]));
    expect(worth([c(2), c(3), c(4), c(2), c(5)])).toBeGreaterThan(worth([c(10), c(5), c(6)]));
    expect(worth([c(10), c(9), c(8)])).toBe(0);
    expect(new Set(deck().map((q) => `${q.r}${q.s}`)).size).toBe(52);
  });
  it('brag hands are in the right order', () => {
    const order = [[c(3), c(3, 1), c(3, 2)], [c(14), c(14, 1), c(14, 2)], [c(5), c(6), c(7)], [c(5), c(6, 1), c(7)], [c(2), c(9), c(11)], [c(13), c(13, 1), c(2)], [c(14), c(9, 1), c(4)]];
    for (let i = 1; i < order.length; i++) expect(rank(order[i - 1])).toBeGreaterThan(rank(order[i]));
  });
  it('an honest table is close to fair, and a crooked one is not', () => {
    const run = (honest: number): number => { let n = 0; for (let i = 0; i < 6000; i++) { const g = new Pontoon(10, honest); while (!g.over && total(g.mine) < 16) g.twist(); if (!g.over || worth(g.mine)) g.stick(); n += g.pays() - 10; } return n / 60000; };
    const fair = run(90), bent = run(5);
    expect(fair).toBeGreaterThan(-0.16); expect(fair).toBeLessThan(0.05); expect(bent).toBeLessThan(fair - 0.08);
  });
  it('money never appears from nowhere at the brag table', () => {
    for (let i = 0; i < 400; i++) {
      const g = new Brag(10, [{ name: 'a', nerve: 20 + (i % 70), honest: 50 }, { name: 'b', nerve: 60, honest: 50 }]);
      for (let k = 0; k < 4 && !g.over; k++) { if (i % 3 === 0 && k === 1) g.raise(); else g.stay(); }
      if (!g.over) g.see();
      expect(g.pot).toBe(g.you.put + g.them.reduce((a, t) => a + t.put, 0));
      expect(g.winner!.in).toBe(true);
    }
  });
});
