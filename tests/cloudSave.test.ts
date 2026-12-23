import { describe, expect, it } from 'vitest';
import { decide, describe as words, hash, settleSave, summary, type SaveData } from '../src/systems/cloudSave';

const save = (o: object, extra: SaveData = {}): SaveData => ({ averon_standalone_save_v1: JSON.stringify({ cash: 1000, bankBalance: 0, lifetimeEarnings: 0, businesses: {}, housing: { ownedHomes: {} }, ...o }), ...extra });
const fresh = save({}), rich = save({ cash: 52_300, lifetimeEarnings: 90_000, businesses: { cafe: {} } }), richer = save({ cash: 80_000, lifetimeEarnings: 120_000, businesses: { cafe: {}, garage: {} } });

describe('one save for both sites', () => {
  it('describes a save, and knows an unplayed one', () => {
    expect(summary(fresh).fresh).toBe(true);
    expect(summary(rich).fresh).toBe(false);
    expect(summary(save({}, { averon_progress_v1: '{"xp":5}' })).fresh).toBe(false);
    expect(words(summary(richer))).toBe('$80,000, 2 businesses');
    expect(summary({ averon_standalone_save_v1: 'broken' }).money).toBe(0);
  });
  it('the order the parts are stored in makes no difference', () => {
    expect(hash({ a: '1', b: '2' })).toBe(hash({ b: '2', a: '1' }));
    expect(hash(rich)).not.toBe(hash(richer));
  });
  it('swapping sites carries on by itself', () => {
    const synced = { rev: 4, hash: hash(rich) };
    expect(decide(rich, { save: richer, rev: 5 }, synced)).toBe('take'); // the other site moved on
    expect(decide(richer, { save: rich, rev: 4 }, synced)).toBe('push'); // this one did
    expect(decide(rich, { save: rich, rev: 9 }, synced)).toBe('same');
    expect(decide(null, { save: rich, rev: 5 }, { rev: 0 })).toBe('take');
    expect(decide(rich, { save: null, rev: 0 }, { rev: 0 })).toBe('push');
    expect(decide(fresh, { save: null, rev: 0 }, { rev: 0 })).toBe('none');
  });
  it('leaving in a hurry and coming back never asks', () => {
    // sent while closing, so no answer; the account has it and the other site carried on from there
    expect(decide(rich, { save: richer, rev: 7, tags: [hash(richer), hash(rich)] }, { rev: 5, hash: hash(fresh), sent: hash(rich) })).toBe('take');
    // sent while closing but it never arrived: the account has not had it, so it can't just be dropped
    expect(decide(rich, { save: richer, rev: 7, tags: [hash(richer)] }, { rev: 5, hash: hash(fresh), sent: hash(rich) })).toBe('ask');
  });
  it('a last save whose answer never arrived is still ours', () => {
    expect(decide(richer, { save: rich, rev: 5 }, { rev: 4, hash: hash(fresh), sent: hash(rich) })).toBe('push');
  });
  it('real progress is never dropped without asking, and an unplayed save never wins', () => {
    expect(decide(rich, { save: richer, rev: 5 }, { rev: 0 })).toBe('ask');
    expect(decide(rich, { save: richer, rev: 5 }, { rev: 4, hash: hash(fresh) })).toBe('ask');
    expect(decide(fresh, { save: rich, rev: 5 }, { rev: 0 })).toBe('take');
    expect(decide(rich, { save: fresh, rev: 5 }, { rev: 0 })).toBe('push');
  });
  it('the game starts without a browser or a connection', async () => { await expect(settleSave()).resolves.toBeUndefined(); });
});
