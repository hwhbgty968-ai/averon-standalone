import { describe, expect, it } from 'vitest';
import { newCrimeSave, upgradeCrime } from '../src/systems/crime';
import { GameStore } from '../src/systems/gameStore';
import { NEED, VOUCH_AT, deed, known, newWord, sent, trustOf } from '../src/systems/street';
import { HINTS } from '../src/systems/saga';

const fresh = (): GameStore => { const s = new GameStore(); s.resetSave(); s.state.cash = 5000; return s; };

describe('Word on the street', () => {
  it('buying alone is not enough, and one name is not enough', () => {
    const w = newWord();
    for (let i = 0; i < 40; i++) expect(deed(w, 'mouse', 'bag')).toBe(false);
    expect(trustOf(w, 'mouse')).toBeLessThan(VOUCH_AT);
    deed(w, 'mouse', 'drop'); deed(w, 'mouse', 'drop');
    expect(w.vouched).toEqual(['mouse']);
    expect(NEED).toBe(2); expect(known(w)).toBe(false); expect(sent(w)).toBe(true);
    deed(w, 'tick', 'drop'); expect(deed(w, 'tick', 'warn')).toBe(true);
    expect(known(w)).toBe(true);
  });
  it('telling the police takes your name back', () => {
    const w = newWord();
    deed(w, 'tick', 'drop'); deed(w, 'tick', 'drop');
    deed(w, 'tick', 'snitch');
    expect(w.vouched).toEqual([]);
    expect(trustOf(w, 'tick')).toBeLessThan(0);
  });
  it('two people speaking up is a hint, not a way in', () => {
    const s = fresh();
    s.crime.dirty = 900;
    s.arrest('test');
    expect(s.crime.contact).toBe(false);
    s.under.street('mouse', 'drop'); s.under.street('mouse', 'drop');
    expect(s.crime.contact).toBe(false);
    expect(s.under.vouchLine).toBeTruthy();
    s.under.street('tick', 'drop'); s.under.street('tick', 'drop');
    expect(s.crime.contact).toBe(false);
    expect(s.under.wick.rest).toBeLessThanOrEqual(20); // somebody tells you where to stand
    expect(s.under.wick.hints).toBe(HINTS.wick.length);
    s.under.trusted();
    expect(s.crime.contact).toBe(true);
  });
  it('old saves keep it only if they were really in the trade', () => {
    const old = (o: object): object => { const { word: _w, ...q } = newCrimeSave(); return { ...q, contact: true, ...o }; };
    expect(upgradeCrime(old({ dirty: 400 })).contact).toBe(false);
    expect(upgradeCrime(old({ jobs: 1 })).contact).toBe(true);
    expect(upgradeCrime(old({ inside: true })).contact).toBe(true);
    expect(upgradeCrime({ ...newCrimeSave(), contact: true }).contact).toBe(true);
  });
});
