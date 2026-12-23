import { beforeEach, describe, expect, it } from 'vitest';
import { GUNS, newCrimeSave } from '../src/systems/crime';
import { GameStore } from '../src/systems/gameStore';
import { EASY_KG, MAX_KG, carried, falloff, jamChance, magOf, newBag, newCare, pace, put, reloadSec, roomFor, searched, settleBag, spreadFactor, weight, type Stance } from '../src/systems/inventory';

const calm: Stance = { aiming: true, moving: false, running: false, crouched: false, driving: false, steady: false, sight: false };

describe('what you carry', () => {
  it('moves guns from older saves on to your hip and back, with the old suppressors', () => {
    const c = { ...newCrimeSave(), guns: { sidewinder: 12, longhorn: 6, hornet: 30 }, quiet: true }, b = newBag();
    settleBag(b, c);
    expect(b.side).toBe('sidewinder');
    expect(b.long).toBe('longhorn');
    expect(carried(b)).not.toContain('hornet');
    expect(b.care.sidewinder!.quiet).toBe(true);
  });

  it('weighs you down past an easy load and never lets you past the limit', () => {
    const c = newCrimeSave(), b = newBag();
    expect(pace(0)).toBe(1);
    expect(pace(EASY_KG)).toBe(1);
    expect(pace(MAX_KG)).toBeLessThan(0.9);
    let n = 0;
    while (roomFor(b, c, 'jerry') > 0 && n < 50) { put(b.items, 'jerry', 1); n++; }
    expect(n).toBeGreaterThan(0);
    expect(weight(b, c)).toBeLessThanOrEqual(MAX_KG);
  });

  it('loses only what the police find on you', () => {
    const c = { ...newCrimeSave(), guns: { sidewinder: 12, longhorn: 6, hornet: 30 } }, b = newBag();
    settleBag(b, c);
    put(b.items, 'shim', 1); put(b.items, 'mask', 1); put(b.items, 'water', 2); put(b.stash, 'plate', 1);
    const got = searched(b, c);
    expect(got.guns.sort()).toEqual(['longhorn', 'sidewinder']);
    expect(c.guns.hornet).toBe(30);
    expect(b.items.shim).toBe(1); // nobody finds the shim
    expect(b.items.water).toBe(2);
    expect(b.stash.plate).toBe(1);
    expect(b.side).toBeNull();
  });
});

describe('handling', () => {
  it('is steadier aimed and crouched, and wilder running, driving or holding the trigger down', () => {
    const base = spreadFactor(calm, 0);
    expect(spreadFactor({ ...calm, crouched: true }, 0)).toBeLessThan(base);
    expect(spreadFactor({ ...calm, steady: true }, 0)).toBeLessThan(base);
    expect(spreadFactor({ ...calm, sight: true }, 0)).toBeLessThan(base);
    expect(spreadFactor(calm, 1)).toBeGreaterThan(base);
    expect(spreadFactor({ ...calm, aiming: false }, 0)).toBeGreaterThan(base);
    expect(spreadFactor({ ...calm, aiming: false, moving: true, running: true }, 0)).toBeGreaterThan(spreadFactor({ ...calm, aiming: false, moving: true }, 0));
    expect(spreadFactor({ ...calm, driving: true }, 0)).toBeGreaterThan(base);
  });
  it('jams only when neglected, holds more with a long magazine and reloads slower from empty', () => {
    expect(jamChance(0)).toBe(0);
    expect(jamChance(1)).toBeGreaterThan(jamChance(0.6));
    for (const g of GUNS) {
      expect(magOf(g.id, { ...newCare(), long: true })).toBeGreaterThan(magOf(g.id, newCare()));
      expect(reloadSec(g.id, newCare(), true)).toBeGreaterThan(reloadSec(g.id, newCare(), false));
    }
  });
  it('hits softer a long way off', () => {
    expect(falloff(5, 100)).toBe(1);
    expect(falloff(95, 100)).toBeLessThan(falloff(60, 100));
    expect(falloff(100, 100)).toBeGreaterThan(0.3);
  });
});

describe('the bag in the shop', () => {
  let s: GameStore;
  beforeEach(() => { s = new GameStore(); s.resetSave(); s.state.cash = 50_000; });

  it('buys, uses, stows and fetches things', () => {
    s.bag.items = {};
    s.buyItem('bandage', false);
    expect(s.bag.items.bandage).toBe(1);
    expect(s.state.cash).toBeLessThan(50_000);
    s.life.health = 100;
    expect(s.useOnSelf('bandage')).toBe(false); // not wasted
    expect(s.bag.items.bandage).toBe(1);
    s.life.health = 40;
    expect(s.useOnSelf('bandage')).toBe(true);
    expect(s.life.health).toBeGreaterThan(40);
    expect(s.bag.items.bandage ?? 0).toBe(0);
    s.buyItem('oil', false);
    s.moveItem('oil', 'stash');
    expect([s.bag.items.oil ?? 0, s.bag.stash.oil]).toEqual([0, 1]);
    s.moveItem('oil', 'bag');
    expect(s.bag.items.oil).toBe(1);
  });

  it('puts a second sidearm away instead of making you juggle two', () => {
    s.crime.dirty = 20_000;
    s.buyGun('sidewinder');
    s.buyGun('hornet');
    expect(s.bag.side).toBe('sidewinder');
    s.holster('side', 'hornet');
    expect(carried(s.bag)).toEqual(['hornet']);
    expect(s.crime.guns.sidewinder).toBeDefined();
  });

  it('fits a suppressor to one gun and not the other', () => {
    s.crime.dirty = 20_000;
    s.buyGun('sidewinder'); s.buyGun('drover');
    s.fitGun('sidewinder', 'quiet');
    expect(s.hushed('sidewinder')).toBe(true);
    expect(s.hushed('drover')).toBe(false);
    const d = s.crime.dirty;
    s.fitGun('sidewinder', 'quiet'); // already on
    expect(s.crime.dirty).toBe(d);
  });
});
