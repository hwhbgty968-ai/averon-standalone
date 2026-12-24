import { describe, expect, it } from 'vitest';
import { APPEAL, FETCH, GOODS, LINK_SEC, ROW_DAYS, appealOdds, buy, canPay, finish, lastCall, letterOdds, link, linked, lose, newRow, nextFavour, pocket, price, search, tickRow, toBlackmere, worst, type Good } from '../src/systems/inside';
import { DAY, chance, newPrison, tickPrison } from '../src/systems/prison';

const folk = [{ id: 'inmate1', name: 'Cruz' }, { id: 'inmate2', name: 'Fox' }];
describe('the smuggler', () => {
  it('takes money, food or favours, and only what you have', () => {
    for (const how of ['money', 'food', 'favour'] as const) {
      const p = newPrison(), k = pocket(p);
      expect(buy(p, 'phone', how)).toBe(false);
      k.purse = 300; k.meals = 3; k.owed = 2;
      expect(buy(p, 'phone', how)).toBe(true);
      expect(k.phone).toBe(0);
      expect([k.purse, k.meals, k.owed]).toEqual(how === 'money' ? [0, 3, 2] : how === 'food' ? [300, 0, 2] : [300, 3, 0]);
      expect(buy(p, 'phone', 'money')).toBe(false); // one is enough trouble
    }
  });
  it('charges double through a vent, and does not want favours there', () => {
    const p = newPrison(), k = pocket(p); k.owed = 9; k.purse = 400;
    for (const g of Object.keys(GOODS) as Good[]) { expect(price(g, 'money', true)).toBe(price(g, 'money') * 2); expect(canPay(k, g, 'favour', true)).toBe(false); }
    expect(buy(p, 'phone', 'money', true)).toBe(false);
  });
  it('always has something for you to do, and remembers when you do it', () => {
    const p = newPrison(), kinds = new Set<string>();
    for (let i = 0; i < 200; i++) { const f = nextFavour(folk); kinds.add(f.kind); if (f.kind === 'fetch') expect(FETCH[f.item]).toBeTruthy(); else expect(f.name).toBeTruthy(); }
    expect(kinds.size).toBe(3);
    expect(nextFavour([]).kind).toBe('fetch');
    pocket(p).job = nextFavour(folk); finish(p);
    expect(pocket(p)).toMatchObject({ job: null, owed: 1 });
  });
});
describe('the phone', () => {
  it('links over time, and never with a guard beside you', () => {
    const p = newPrison(), k = pocket(p);
    expect(link(k, 1, 99)).toBe('none');
    k.phone = 0;
    link(k, 10, 2); expect(k.phone).toBe(0);
    let steps = 0, done = 0;
    for (let i = 0; i < LINK_SEC + 2; i++) { const r = link(k, 1, 20); if (r === 'step') steps++; if (r === 'done') done++; }
    expect([steps, done, linked(k)]).toEqual([3, 1, true]);
  });
  it('can be found, unless somebody has had a word', () => {
    const p = newPrison(), k = pocket(p); k.phone = 1; k.file = true;
    k.purse = 200; expect(buy(p, 'word', 'money')).toBe(true);
    expect(search(p, () => 0)).toBeNull();
    p.clock += DAY * 3 + 1;
    expect(search(p, () => 0)).toEqual(['the phone', 'the file']);
    expect(k.phone).toBeNull();
    expect(lose(k)).toEqual([]);
  });
  it('a file helps you leave', () => {
    const c = { crew: [], cartel: false, standing: 0, strength: 20, max: true };
    expect(chance('alone', { ...c, file: true })).toBeGreaterThan(chance('alone', c) + 0.2);
  });
});
describe('Blackmere', () => {
  it('keeps you until your time is up, then sends you back to the wing', () => {
    const p = newPrison(), k = pocket(p); k.phone = 1; k.purse = 90;
    toBlackmere(p, 2);
    expect([p.black, p.max, k.phone, k.purse]).toEqual([true, true, null, 90]);
    let back = 0; for (let i = 0; i <= DAY * 2; i++) if (tickPrison(p).includes('back')) back++;
    expect([back, p.black, p.max]).toEqual([1, false, false]);
  });
});
describe('death row', () => {
  it('is for the worst things, done more than once', () => {
    expect(worst({ murder: 1 })).toBe(false);
    expect(worst({ murder: 3, robbery: 9, assault: 30 })).toBe(false);
    expect(worst({ murder: 4 })).toBe(true);
    expect(worst({ murder: 2, shot_officer: 2 })).toBe(true);
  });
  it('counts down to one end, and never sends you back to the wing by itself', () => {
    const p = newPrison(); toBlackmere(p, 1); p.row = newRow(70);
    for (let i = 0; i < DAY * 3; i++) expect(tickPrison(p)).not.toContain('back');
    const seen: string[] = []; for (let i = 0; i < ROW_DAYS * DAY + 5; i++) seen.push(...tickRow(p.row));
    expect(seen.filter((e) => e === 'day')).toHaveLength(ROW_DAYS - 2);
    expect(seen.filter((e) => e === 'last')).toHaveLength(1);
    expect(seen.filter((e) => e === 'end')).toHaveLength(1);
  });
  it('leaves you a real chance if you work at it, and a poor one if you do not', () => {
    const lazy = newRow(90), busy = newRow(90); busy.dug = 0; busy.sorry = 3;
    expect(appealOdds(lazy, 20)).toBeLessThan(0.35);
    expect(appealOdds(busy, 80)).toBeGreaterThan(0.55);
    expect(letterOdds(busy, 80, 4)).toBeGreaterThan(letterOdds(lazy, 20, 0) + 0.3);
    expect(lastCall(busy, 100)).toBeLessThan(0.3);
    expect(APPEAL).toBeGreaterThan(0);
  });
});
