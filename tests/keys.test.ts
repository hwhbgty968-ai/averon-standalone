import { describe, expect, it } from 'vitest';
import { ACTIONS, Keymap, keyName } from '../src/systems/keys';

describe('keys', () => {
  it('gives every action a key of its own', () => {
    expect(new Set(ACTIONS.map((a) => a.code)).size).toBe(ACTIONS.length);
    expect(new Set(ACTIONS.map((a) => a.id)).size).toBe(ACTIONS.length);
  });
  it('passes everything through until something is changed', () => {
    const k = new Keymap();
    for (const a of ACTIONS) expect(k.hear(a.code)).toBe(a.code);
    expect(k.hear('KeyO')).toBe('KeyO');
    expect(k.words('Press E — Sit')).toBe('Press E — Sit');
  });
  it('swaps when a key is taken, so nothing loses its key', () => {
    const k = new Keymap();
    expect((k.set('interact', 'KeyF') as { id: string }).id).toBe('use');
    expect(k.hear('KeyF')).toBe('KeyE'); expect(k.hear('KeyE')).toBe('KeyF');
    for (const a of ACTIONS) expect(k.keyOf(a.id)).not.toBe('');
    expect(new Set(ACTIONS.map((a) => k.keyOf(a.id))).size).toBe(ACTIONS.length);
    k.set('interact', 'KeyE');
    expect(k.moved).toEqual({});
  });
  it('goes quiet on a key that was moved to a free one', () => {
    const k = new Keymap();
    expect(k.set('kick', 'KeyO')).toBe(null);
    expect(k.hear('KeyO')).toBe('KeyK'); expect(k.hear('KeyK')).toBe(null);
  });
  it('will not take Escape, and ignores a broken save', () => {
    expect(new Keymap().set('kick', 'Escape')).toBe(false);
    expect(new Keymap({ kick: 'Escape', nonsense: 'KeyO' }).moved).toEqual({});
  });
  it('writes the right key into sentences and leaves other words alone', () => {
    const k = new Keymap({ interact: 'Comma', use: 'KeyO' });
    expect(k.words('Press E — Talk to E. Marsh')).toBe('Press , — Talk to E. Marsh');
    expect(k.words('Use (F), or hold F at the pump')).toBe('Use (O), or hold O at the pump');
    expect(keyName('ShiftLeft')).toBe('Left Shift');
  });
});
