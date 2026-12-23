import { describe, expect, it } from 'vitest';
import { GameStore } from '../src/systems/gameStore';
import { ALLEYS, CupGame, SHADY, alleyAt, around, dropRun, muggerWants, newShady, pickpocketTakes, take, wearOff } from '../src/systems/shady';

const seeded = (n: number) => () => ((n = (n * 16807) % 2147483647) / 2147483647);
const fresh = (): GameStore => { const s = new GameStore(); s.resetSave(); return s; };

describe('back streets', () => {
  it('keeps people to their hours', () => {
    const grey = SHADY.find((p) => p.id === 'grey')!, silk = SHADY.find((p) => p.id === 'silk')!;
    expect([around(grey, 23), around(grey, 3), around(grey, 12)]).toEqual([true, true, false]);
    expect([around(silk, 12), around(silk, 22)]).toEqual([true, false]);
    for (const p of SHADY) expect(p.lines.length, p.id).toBeGreaterThan(0);
    for (const a of ALLEYS) expect(alleyAt(a.x, a.z)?.id).toBe(a.id);
  });
  it('lets you win the first round of cups, then takes it back', () => {
    let first = 0, later = 0;
    for (let i = 1; i <= 200; i++) {
      const g = new CupGame(seeded(i * 101));
      g.shuffle(0); if (g.pick(g.pea)) first++;
      g.shuffle(5); if (g.pick(g.pea)) later++;
      let at = g.start;
      for (const [a, b] of g.swaps) at = at === a ? b : at === b ? a : at;
      expect(at).toBe(g.pea); // an honest shuffle can be followed by eye
    }
    expect(first).toBe(200);
    expect(later).toBeLessThan(100);
  });
  it('gives a high, then a worse low, and less each time', () => {
    const s = newShady(), b = { energy: 50, mood: 50, health: 100 };
    take(s, b, 'ember');
    const lift = b.energy - 50;
    expect(lift).toBeGreaterThan(30);
    let crash = false, over = false;
    for (let i = 0; i < 400; i++) { const e = wearOff(s, b); crash ||= e === 'crash'; over ||= e === 'over'; }
    expect([crash, over]).toEqual([true, true]);
    expect(b.energy).toBeLessThan(65);
    expect(b.mood).toBeLessThan(40);
    expect(b.health).toBeLessThan(100);
    for (let i = 0; i < 4; i++) take(s, { energy: 0, mood: 0, health: 100 }, 'ember');
    const tired = { energy: 0, mood: 0, health: 100 };
    take(s, tired, 'ember');
    expect(tired.energy).toBeLessThan(lift * 0.7);
  });
  it('clears the habit at the clinic', () => {
    const s = fresh();
    s.shady.habit = 80;
    expect(s.detox()).toBe(true);
    expect([s.shady.habit, s.state.cash]).toEqual([0, 700]);
  });
  it('pays for a delivery in dirty cash, and never for a late one', () => {
    for (let i = 1; i < 60; i++) { const d = dropRun('cut', seeded(i * 77)); expect(d.legs[0].x === d.legs[1].x && d.legs[0].z === d.legs[1].z).toBe(false); }
    const s = fresh();
    expect(s.startDrop('grey')).toBe(true);
    s.jobLegDone(); s.jobLegDone();
    expect(s.crime.dirty).toBeGreaterThan(100);
    const d = s.crime.dirty;
    s.startDrop('grey'); s.jobLegDone(); s.jobTick(9999);
    expect(s.crime.dirty).toBe(d);
  });
  it('makes informers wait for the consequences', () => {
    const s = fresh();
    s.tipOff('grey');
    expect(s.state.cash).toBe(1150);
    expect([s.shady.gone.grey, s.tipRevenge()]).toEqual([480, false]);
    s.tipOff('tick');
    let when = 0;
    for (let i = 1; i < 300 && !when; i++) if (s.tipRevenge()) when = i;
    expect(when).toBeGreaterThan(50);
  });
  it('never robs you of more than you have', () => {
    const s = fresh();
    s.state.cash = 3;
    expect(s.pickpocketed()).toBe(3);
    expect(s.pickpocketed()).toBe(0);
    expect(pickpocketTakes(1e9)).toBe(150);
    expect(muggerWants(1e9)).toBe(400);
  });
});
