// Which key does what, and letting the player change it. The rest of the game only ever hears the standard keys: when a key
// has been moved, the press is caught here first and passed on as the standard one.

export interface KeyAction { id: string; label: string; code: string; group: 'Moving' | 'Hands' | 'Going about' | 'Quick use' }
const a = (group: KeyAction['group'], rows: [string, string, string][]): KeyAction[] => rows.map(([id, label, code]) => ({ id, label, code, group }));
export const ACTIONS: KeyAction[] = [
  ...a('Moving', [['fwd', 'Forward, or accelerate', 'KeyW'], ['back', 'Back, or brake', 'KeyS'], ['left', 'Left', 'KeyA'], ['right', 'Right', 'KeyD'], ['sprint', 'Sprint, or boost', 'ShiftLeft'], ['jump', 'Jump, vault or climb, or handbrake', 'Space'], ['crouch', 'Crouch on a job', 'KeyZ']]),
  ...a('Hands', [['interact', 'Interact: doors, cars, people', 'KeyE'], ['talk', 'Talk to whoever is nearest', 'KeyY'], ['pickup', 'Pick up, or put down', 'KeyT'], ['punch', 'Punch, throw or fire', 'KeyQ'], ['kick', 'Kick', 'KeyK'], ['block', 'Block', 'KeyX'], ['rob', 'Rob, reload, or change radio', 'KeyR'], ['use', 'Work, fish or fuel (hold)', 'KeyF'], ['signal', 'Hands up, or sound the horn', 'KeyH']]),
  ...a('Going about', [['menu', 'Menu', 'KeyB'], ['phone', 'Messages', 'KeyM'], ['stocks', 'Stocks', 'Tab'], ['bag', 'Bag', 'KeyI'], ['gps', 'GPS', 'KeyG'], ['journal', 'Journal', 'KeyJ'], ['city', 'City', 'KeyC'], ['law', 'You and the law', 'KeyL'], ['view', 'Change camera', 'KeyV'], ['closer', 'Camera closer', 'Equal'], ['further', 'Camera further', 'Minus'], ['photo', 'Photo mode', 'KeyP']]),
  ...a('Quick use', [['s1', 'Empty hands', 'Digit1'], ['s2', 'Side weapon', 'Digit2'], ['s3', 'Long weapon', 'Digit3'], ['s4', 'Bandage or medkit', 'Digit4'], ['s5', 'Armour plate', 'Digit5']]),
];
const BY_CODE = new Map(ACTIONS.map((q) => [q.code, q])), BY_ID = new Map(ACTIONS.map((q) => [q.id, q]));
/** Keys the browser or the pause screen needs. */
const FIXED = new Set(['Escape', 'Enter', 'NumpadEnter', 'F5', 'F8', 'F11', 'F12', 'MetaLeft', 'MetaRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const STORE = 'averon_keys_v1';

/** Only what has been changed: action id to key. */
export type Moved = Record<string, string>;

export class Keymap {
  constructor(public moved: Moved = {}) { for (const k of Object.keys(moved)) if (!BY_ID.has(k) || typeof moved[k] !== 'string' || FIXED.has(moved[k])) delete moved[k]; }
  keyOf(id: string): string { return this.moved[id] ?? BY_ID.get(id)?.code ?? ''; }
  /** The action on a key right now. */
  on(code: string): KeyAction | undefined { return ACTIONS.find((q) => this.keyOf(q.id) === code); }
  /** What the game should hear: another key, the same one, or nothing. */
  hear(code: string): string | null { const q = this.on(code); return q ? q.code : BY_CODE.has(code) ? null : code; }
  /** Puts an action on a key. Whatever was there moves to the old key, so nothing is ever left without one. */
  set(id: string, code: string): KeyAction | null | false {
    if (!BY_ID.has(id) || FIXED.has(code) || !code) return false;
    const old = this.keyOf(id), had = this.on(code);
    if (had?.id === id) return null;
    this.put(id, code);
    if (had) this.put(had.id, old);
    return had ?? null;
  }
  private put(id: string, code: string): void { if (BY_ID.get(id)!.code === code) delete this.moved[id]; else this.moved[id] = code; }
  /** Swaps the standard keys written in a sentence for the ones in use. */
  words(text: string): string {
    if (!Object.keys(this.moved).length) return text;
    const now = (c: string): string => { const q = BY_CODE.get(`Key${c}`); return q ? keyName(this.keyOf(q.id)) : c; };
    return text.replace(/\b(press|hold|press and hold) ([A-Z])\b(?!['’])/gi, (_, v: string, c: string) => `${v} ${now(c)}`).replace(/\(([A-Z])\)/g, (_, c: string) => `(${now(c)})`);
  }
}

const NAMES: Record<string, string> = { Space: 'Space', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Left Alt', AltRight: 'Right Alt', Tab: 'Tab', Backspace: 'Backspace', CapsLock: 'Caps Lock', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Backquote: '`', Backslash: '\\', Comma: ',', Period: '.', Slash: '/' };
export const keyName = (code: string): string => NAMES[code] ?? code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Pad ');

const typing = (): boolean => document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement;
let map: Keymap | null = null;
export function keymap(): Keymap {
  if (map) return map;
  let had: Moved = {};
  try { had = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Moved; } catch { /* storage can be unavailable */ }
  return (map = new Keymap(had && typeof had === 'object' ? had : {}));
}
export function saveKeys(): void { try { localStorage.setItem(STORE, JSON.stringify(keymap().moved)); } catch { /* fine */ } }
export const keyed = (text: string): string => keymap().words(text);
/** "K", or whatever kicking is on now. */
export const keyFor = (id: string): string => keyName(keymap().keyOf(id));

/** The next key pressed goes here instead of to the game. */
let waiting: ((code: string) => void) | null = null;
export function nextKey(f: ((code: string) => void) | null): void { waiting = f; }

/** Has to be listening before anything else is. */
export function listenForKeys(): void {
  const held = new Map<string, string>();
  const relay = (e: KeyboardEvent): void => {
    if (!e.isTrusted) return; // ours, or a touch button
    if (e.type === 'keydown' && waiting) { e.preventDefault(); e.stopImmediatePropagation(); const f = waiting; waiting = null; f(e.code); return; }
    const up = e.type === 'keyup', was = held.get(e.code);
    if (!up && (typing() || e.metaKey)) return;
    const code = up && was !== undefined ? was : keymap().hear(e.code);
    if (up) held.delete(e.code); else if (code !== null) held.set(e.code, code);
    if (code === e.code) return;
    e.stopImmediatePropagation(); e.preventDefault();
    if (code) window.dispatchEvent(new KeyboardEvent(e.type, { code, key: e.key, repeat: e.repeat, shiftKey: e.shiftKey, bubbles: true, cancelable: true }));
  };
  window.addEventListener('keydown', relay, { capture: true });
  window.addEventListener('keyup', relay, { capture: true });
  window.addEventListener('blur', () => held.clear());
}
