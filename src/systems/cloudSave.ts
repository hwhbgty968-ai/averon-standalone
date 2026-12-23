/**
 * One save for both places you can play: ezer.uk/games/averon.html and Averon's own GitHub page.
 *
 * The game still saves in the browser the moment something happens. This copies that to the player's Ezer account every few
 * seconds, and picks up whatever the other site saved before the game starts. On Ezer the login is enough. The GitHub page is
 * connected once (Ezer hands it a key that only opens this save). Without either, everything stays on the device as before.
 *
 * Nothing is replaced behind the player's back: if both places have different progress, they choose, and Ezer keeps the other.
 */
const MAIN = 'averon_standalone_save_v1';
const SETTINGS = 'averon_settings_v1'; // graphics and sound belong to the device
const KEY = /^averon_[a-z0-9_]{1,48}$/;
const META = 'averon.sync';
const TOKEN = 'averon.link';
const NONCE = 'averon.nonce';
const OTHER = 'averon.other.';
const EVERY = 10_000;

export type SaveData = Record<string, string>;
export interface Summary { money: number; earned: number; businesses: number; homes: number; cars: number; xp: number; fresh: boolean }
export interface Meta { who?: string; rev: number; hash?: string; sent?: string }
export interface Account { save: SaveData | null; rev: number; at?: string; tags?: string[] }
export type Step = 'none' | 'same' | 'push' | 'take' | 'ask';

const parse = (s: string | null | undefined): Record<string, unknown> | null => {
  try {
    const o: unknown = JSON.parse(s ?? '');
    return o && typeof o === 'object' && !Array.isArray(o) ? (o as Record<string, unknown>) : null;
  } catch { return null; }
};

/** What a save is worth, in the words a player would use. */
export function summary(data: SaveData): Summary {
  const m = parse(data[MAIN]) ?? {}, p = parse(data.averon_progress_v1) ?? {}, g = parse(data.averon_garage_v1) ?? {};
  const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const count = (o: unknown): number => (o && typeof o === 'object' ? Object.keys(o).length : 0);
  const s: Summary = {
    money: Math.round(n(m.cash) + n(m.bankBalance)),
    earned: Math.round(n(m.lifetimeEarnings)),
    businesses: count(m.businesses),
    homes: count((m.housing as { ownedHomes?: unknown } | undefined)?.ownedHomes),
    cars: Array.isArray(g.ownedVehicles) ? g.ownedVehicles.length : 1,
    xp: Math.round(n(p.xp)),
    fresh: false,
  };
  s.fresh = !s.earned && !s.businesses && !s.homes && !s.xp && s.cars <= 1 && s.money <= 1000 && !count(m.careerProgress);
  return s;
}

export function describe(s: Summary): string {
  const some = (n: number, one: string, many: string): string => (n ? `, ${n} ${n === 1 ? one : many}` : '');
  return `$${s.money.toLocaleString('en-US')}${some(s.businesses, 'business', 'businesses')}${some(s.homes, 'home', 'homes')}${s.cars > 1 ? `, ${s.cars} cars` : ''}${s.xp ? `, ${s.xp.toLocaleString('en-US')} XP` : ''}`;
}

/** The same save always gives the same short text, whatever order its parts were stored in. */
export function hash(data: SaveData): string {
  const s = Object.keys(data).sort().map((k) => `${k}\n${data[k]}`).join('\n');
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return `${s.length}.${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

/** Which copy to carry on with. `meta` is what this browser last agreed with the account. */
export function decide(local: SaveData | null, acct: Account, meta: Meta): Step {
  if (!acct.save) return local && !summary(local).fresh ? 'push' : 'none';
  if (!local) return 'take';
  const mine = hash(local), theirs = hash(acct.save);
  if (mine === theirs) return 'same';
  if (meta.rev === acct.rev || theirs === meta.sent) return 'push'; // nobody else has saved since
  if (mine === meta.hash || acct.tags?.includes(mine)) return 'take'; // the account has had this one, and the other site moved on
  if (summary(local).fresh) return 'take';
  if (summary(acct.save).fresh) return 'push';
  return 'ask';
}

// ---- where we are ----
interface Site { api: string; own: boolean; link: string; ezer: string; page: string }
const EZER = 'https://ezer.uk', PAGE = 'https://hwhbgty968-ai.github.io/averon-standalone/';
function findSite(): Site | null {
  const test = (window as unknown as { __averonSite?: Site }).__averonSite; // set by the tests only
  if (test) return test;
  const at = (own: boolean, base: string): Site => ({ api: `${base}/api/averon/sync`, own, link: `${base}/games/averon-link.html`, ezer: `${base}/games/averon.html`, page: PAGE });
  if (location.protocol.startsWith('http') && location.pathname.endsWith('/games/averon.html')) return at(true, '');
  if (location.href.startsWith(PAGE)) return at(false, EZER);
  return null; // a downloaded copy, or somebody working on the game
}

let site: Site | null = null;
let who = '';
let status: 'saved' | 'saving' | 'device' | 'offline' = 'device';
let frozen = false; // the save has been swapped and the page is about to reload: the running game must not write over it
let playing = false;
let dirty = false;
let busy = false;
let asking = false;
let savedAt = 0;

const rawSet = typeof Storage === 'undefined' ? null : Storage.prototype.setItem;
const put = (k: string, v: string): void => { try { rawSet?.call(localStorage, k, v); } catch { /* storage full or off */ } };
const readMeta = (): Meta => {
  const m = parse(localStorage.getItem(META));
  return m && typeof m.rev === 'number' ? (m as unknown as Meta) : { rev: 0 };
};
const writeMeta = (m: Meta): void => put(META, JSON.stringify(m));
const token = (): string | undefined => (site?.own ? undefined : localStorage.getItem(TOKEN) ?? undefined);

function gather(): SaveData | null {
  const out: SaveData = {};
  const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '').filter((k) => KEY.test(k) && k !== SETTINGS).sort();
  for (const k of keys) {
    const o = parse(localStorage.getItem(k));
    if (o) out[k] = JSON.stringify(o);
  }
  return out[MAIN] ? out : null;
}
function replaceLocal(data: SaveData | null): void {
  for (const k of Object.keys(localStorage)) if (KEY.test(k) && k !== SETTINGS && !(data && k in data)) localStorage.removeItem(k);
  if (data) for (const k of Object.keys(data)) if (KEY.test(k) && k !== SETTINGS) put(k, data[k]);
}

class Refused extends Error {
  constructor(public code: number, public current: { data: SaveData; rev: number; at: string; tags?: string[] } | null) { super(`refused ${code}`); }
}
async function call<T>(op: string, extra: object = {}, closing = false): Promise<T> {
  const body = JSON.stringify({ op, token: token(), ...extra });
  const stop = new AbortController(), timer = window.setTimeout(() => stop.abort(), 8000);
  try {
    // Plain text, so a browser sends it to the other site in one go, even while the page is closing.
    const r = await fetch(site!.api, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body, credentials: site!.own ? 'same-origin' : 'omit', signal: stop.signal, keepalive: closing && body.length < 60_000 });
    const j = (await r.json().catch(() => ({}))) as { current?: Refused['current'] };
    if (!r.ok) throw new Refused(r.status, j.current ?? null);
    return j as T;
  } finally { window.clearTimeout(timer); }
}

// ---- talking to the account ----
type Loaded = Account & { who: string };

/** Agree with the account on one save. Before the game starts this simply swaps it; during play it reloads the page. */
async function agree(): Promise<void> {
  if (!site || (!site.own && !token())) { status = 'device'; return; }
  let acct: Loaded;
  try { acct = await call<Loaded>('load'); }
  catch (e) {
    who = '';
    if (e instanceof Refused && e.code === 401) { if (!site.own) localStorage.removeItem(TOKEN); status = 'device'; } else status = 'offline';
    return;
  }
  let meta = readMeta();
  if (meta.who && meta.who !== acct.who) {
    // Somebody else's account on this computer: their progress is put aside for them, never added to this account.
    const theirs = gather();
    if (theirs) put(OTHER + meta.who, JSON.stringify({ data: theirs, meta }));
    const mine = parse(localStorage.getItem(OTHER + acct.who)) as { data: SaveData; meta: Meta } | null;
    meta = mine?.meta ?? { rev: 0 };
    swap(mine?.data ?? null, { ...meta, who: acct.who });
  }
  who = acct.who;
  meta = { ...meta, who };
  const local = gather(), step = decide(local, acct, meta);
  if (step === 'take') { swap(acct.save, { who, rev: acct.rev, hash: hash(acct.save!) }); status = 'saved'; }
  else if (step === 'ask') await choose(local!, acct);
  else {
    writeMeta(step === 'push' ? { ...meta, rev: acct.rev } : { who, rev: acct.rev, hash: local ? hash(local) : undefined });
    status = 'saved';
    if (step === 'push') await push();
  }
}

function swap(data: SaveData | null, meta: Meta): void {
  frozen = playing;
  replaceLocal(data);
  writeMeta(meta);
  dirty = false;
  if (playing) location.reload();
}

async function choose(local: SaveData, acct: Account): Promise<void> {
  if (asking) return;
  asking = true;
  document.querySelectorAll('.av-box').forEach((e) => e.remove());
  document.exitPointerLock?.();
  const here = await ask(local, acct);
  asking = false;
  try {
    const r = await call<{ rev: number }>('save', { data: local, tag: hash(local), rev: acct.rev, force: true }); // Ezer keeps the account's copy
    if (here) { writeMeta({ who, rev: r.rev, hash: hash(local) }); status = 'saved'; return; }
    const back = await call<{ rev: number }>('save', { data: acct.save, tag: hash(acct.save!), rev: r.rev, force: true }); // and now this page's copy
    swap(acct.save, { who, rev: back.rev, hash: hash(acct.save!) });
    status = 'saved';
  } catch { status = 'offline'; who = ''; }
}

async function push(closing = false): Promise<void> {
  if (frozen || asking || !who || (busy && !closing)) return;
  const data = gather(), meta = readMeta();
  if (!data) return;
  const h = hash(data);
  if (h === meta.hash || (!meta.rev && summary(data).fresh)) { dirty = false; return; }
  busy = true;
  dirty = false;
  if (!closing) { status = 'saving'; paint(); }
  writeMeta({ ...meta, sent: h });
  try {
    const r = await call<{ rev: number }>('save', { data, tag: h, rev: meta.rev }, closing);
    writeMeta({ who, rev: r.rev, hash: h });
    status = 'saved';
    savedAt = Date.now();
  } catch (e) {
    dirty = true;
    if (e instanceof Refused && e.code === 409 && e.current) {
      const acct = { save: e.current.data, rev: e.current.rev, at: e.current.at, tags: e.current.tags }, step = decide(data, acct, meta);
      if (step === 'push') writeMeta({ ...meta, rev: acct.rev, sent: h }); // our own last save, whose answer never arrived: go again
      else if (step === 'ask') { busy = false; await choose(data, acct); }
      else swap(acct.save, { who, rev: acct.rev, hash: hash(acct.save) });
    } else if (e instanceof Refused && e.code === 401) { who = ''; status = 'device'; if (!site!.own) localStorage.removeItem(TOKEN); }
    else status = 'offline';
  } finally { busy = false; paint(); }
}

function watch(): void {
  Storage.prototype.setItem = function (k: string, v: string): void {
    const ours = this === localStorage && KEY.test(k) && k !== SETTINGS;
    if (ours && frozen) return;
    rawSet!.call(this, k, v);
    if (ours) dirty = true;
  };
  window.setInterval(() => {
    if (frozen || document.hidden) return;
    if (status === 'offline' && !who) void agree().then(paint);
    else if (dirty) void push();
  }, EVERY);
  const leaving = (): void => { if (dirty || status === 'offline') void push(true); };
  window.addEventListener('pagehide', leaving);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) leaving();
    else if (!busy && !frozen && !asking) void agree().then(paint); // coming back to an old tab: catch up with the other site
  });
  window.addEventListener('online', () => { if (!busy) void agree().then(paint); });
}

// ---- connecting the GitHub page ----
function connect(back = false): void {
  const n = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');
  put(NONCE, JSON.stringify({ n, t: Date.now(), back }));
  location.href = `${site!.link}#${n}`;
}
/** Back from Ezer with a key. Only accepted with the number this browser sent, so nobody can connect you to their account. */
function takeLink(): { back: boolean } | null {
  const m = /^#averon-link=([\w-]{16,64})\.(avs_[\w-]{43})$/.exec(location.hash);
  if (!m) return null;
  history.replaceState(null, '', location.pathname + location.search);
  const n = parse(localStorage.getItem(NONCE)) as { n?: string; t?: number; back?: boolean } | null;
  localStorage.removeItem(NONCE);
  if (!n || n.n !== m[1] || Date.now() - (n.t ?? 0) > 3_600_000) return null;
  put(TOKEN, m[2]);
  return { back: !!n.back };
}

/** Ezer sleeps when nobody is using it and needs up to a minute to wake, so a connected page waits for it rather than start from an older save. */
async function firstLook(): Promise<void> {
  const until = Date.now() + 75_000;
  let skip: () => void = () => {}, wait: { close: () => void } | null = null;
  const skipped = new Promise<true>((r) => { skip = () => r(true); });
  const slow = window.setTimeout(() => {
    if (asking) return;
    const b = box('Getting your latest progress…', 'Ezer is waking up. This can take up to a minute.');
    b.add('Start with the save on this page', '', skip);
    wait = b;
  }, 3000);
  for (;;) {
    const gaveUp = await Promise.race([agree().then(() => false), skipped]);
    if (gaveUp || status !== 'offline' || !navigator.onLine || Date.now() > until) break;
    if (await Promise.race([new Promise<false>((r) => window.setTimeout(() => r(false), 2000)), skipped])) break;
  }
  window.clearTimeout(slow);
  (wait as { close: () => void } | null)?.close();
}

/** Call before anything reads the save. Always finishes, with or without a connection. */
export async function settleSave(): Promise<void> {
  try {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
    site = findSite();
    if (!site) return;
    const came = location.hash;
    let trip: { back: boolean } | null = null;
    if (!site.own) {
      trip = takeLink();
      if (came === '#averon-connect') {
        history.replaceState(null, '', location.pathname + location.search);
        if (isFresh()) return leave(`${site.ezer}#averon-none`);
        if (!token()) { connect(true); return await new Promise<void>(() => {}); }
        trip = { back: true };
      }
    } else if (/^#averon-(moved|none)$/.test(came)) history.replaceState(null, '', location.pathname);
    await firstLook();
    if (trip?.back && status === 'saved') return leave(`${site.ezer}#averon-moved`);
    watch();
    playing = true;
    mount();
    if (came === '#averon-moved') panel('Your progress is here', 'Averon will carry on from where you left off on the GitHub page. From now on both places share one save.');
    if (came === '#averon-none') panel('No progress found', 'There was no Averon progress on the GitHub page in this browser. If you played in a different browser, open the GitHub page there and press the save button on its title screen.');
  } catch { /* the game must start whatever happens here */ }
}
function leave(to: string): Promise<void> { location.replace(to); return new Promise<void>(() => {}); }

// ---- what the player sees ----
const CSS = `
#avSave{position:fixed;right:max(16px,env(safe-area-inset-right));top:max(16px,env(safe-area-inset-top));z-index:70;display:none;max-width:min(300px,56vw);padding:11px 16px;border:0;border-radius:9px;background:rgba(20,16,30,.82);color:#fff;font:700 14px/1.3 system-ui,sans-serif;text-align:left;cursor:pointer;pointer-events:auto}
#avSave:hover{background:rgba(40,32,56,.95)}#avSave.call{background:#fff3e0;color:#1c0d14}#avSave:focus-visible,.av-box button:focus-visible,.av-box a:focus-visible{outline:3px solid #fff;outline-offset:3px}
body:has(.shell.title:not(.out)) #avSave,body:has(.shell.pause[style*="flex"]) #avSave{display:block}
.av-box{position:fixed;inset:0;z-index:100000;display:grid;place-items:center;padding:20px;background:rgba(12,6,18,.88);color:#fff;font:500 16px/1.5 system-ui,sans-serif;pointer-events:auto;overflow:auto}
.av-box>div{width:min(460px,100%)}.av-box h2{font-size:26px;line-height:1.2;margin:0 0 8px}.av-box p{margin:0 0 18px;color:#ffe6cf}
.av-box button,.av-box a{display:block;box-sizing:border-box;width:100%;margin:0 0 10px;padding:13px 18px;border:0;border-radius:9px;background:rgba(255,255,255,.14);color:#fff;font:700 15px/1.4 system-ui,sans-serif;text-align:left;text-decoration:none;cursor:pointer}
.av-box .main{background:#fff3e0;color:#1c0d14}.av-box small{display:block;font-weight:500;font-size:14px;opacity:.85}.av-box h3{font-size:16px;margin:18px 0 8px}
@media (max-width:560px){body:has(#arcBack) #avSave{top:calc(max(16px,env(safe-area-inset-top)) + 54px)}}
@media (max-width:900px),(max-height:520px){body:has(.shell.pause[style*="flex"]) .p-card{margin-top:64px;max-height:calc(100dvh - 80px)}}
@media (max-width:560px){body:has(#arcBack):has(.shell.pause[style*="flex"]) .p-card{margin-top:132px;max-height:calc(100dvh - 148px)}}`;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.textContent = text;
  if (cls) e.className = cls;
  return e;
};
let chip: HTMLButtonElement | null = null;
function style(): void {
  if (document.getElementById('avCss')) return;
  const s = el('style', CSS);
  s.id = 'avCss';
  document.head.appendChild(s);
}
function mount(): void {
  style();
  chip = el('button');
  chip.id = 'avSave';
  chip.type = 'button';
  chip.onclick = () => panel();
  document.body.appendChild(chip);
  paint();
}
const isFresh = (): boolean => { const d = gather(); return !d || summary(d).fresh; };
function paint(): void {
  if (!chip || !site) return;
  const invite = site.own ? isFresh() : status === 'device';
  chip.classList.toggle('call', invite);
  chip.textContent = invite ? (site.own ? 'Played on the GitHub page? Bring your progress here' : 'Save to your Ezer account')
    : status === 'saved' ? 'Saved to your Ezer account' : status === 'saving' ? 'Saving…'
      : status === 'offline' ? "Saved on this device. Can't reach Ezer right now" : 'Saved on this device only. Log in to Ezer to keep it safe';
}

function box(title: string, text: string): { card: HTMLDivElement; close: () => void; add: (label: string, small: string, fn: () => void, main?: boolean) => HTMLButtonElement } {
  style();
  const wrap = el('div', '', 'av-box'), card = el('div'), h = el('h2', title);
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  wrap.setAttribute('aria-label', title);
  card.append(h, el('p', text));
  wrap.appendChild(card);
  for (const ev of ['keydown', 'keyup', 'pointerdown', 'mousedown', 'click', 'wheel', 'touchstart']) wrap.addEventListener(ev, (e) => e.stopPropagation()); // the game listens on the page
  document.body.appendChild(wrap);
  return {
    card,
    close: () => wrap.remove(),
    add: (label, small, fn, main = false) => {
      const b = el('button', label, main ? 'main' : '');
      b.type = 'button';
      if (small) b.appendChild(el('small', small));
      b.onclick = fn;
      card.appendChild(b);
      return b;
    },
  };
}
const when = (at?: string): string => (at ? new Date(at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

function ask(local: SaveData, acct: Account): Promise<boolean> {
  return new Promise((done) => {
    const b = box('Which progress do you want?', "You have played Averon in two places. Pick the one to carry on with. The other is kept in Older saves, so you can't lose it.");
    const pick = (here: boolean) => () => { b.close(); done(here); };
    const mine = summary(local), theirs = summary(acct.save!), better = theirs.earned > mine.earned;
    b.add('On your Ezer account', `${describe(theirs)}. Saved ${when(acct.at)}`, pick(false), better);
    b.add('On this page', describe(mine), pick(true), !better).focus();
  });
}

function panel(title = 'Your Averon progress', text = ''): void {
  if (!site) return;
  document.exitPointerLock?.();
  const d = gather(), now = d ? `You have ${describe(summary(d))}. ` : '';
  const state = status === 'device'
    ? (site.own ? "It's only saved in this browser. Log in to Ezer to keep it safe and play it anywhere." : "It's only saved in this browser. Connect it to your Ezer account once, and this page and ezer.uk will share one save.")
    : status === 'offline' ? "It's saved in this browser. Ezer can't be reached right now, so it will be sent as soon as it can." : `It's saved to your Ezer account${savedAt ? ` (last sent ${when(new Date(savedAt).toISOString())})` : ''}, on both ezer.uk and the GitHub page.`;
  const b = box(title, text || now + state);
  if (status === 'device') {
    if (site.own) { const a = el('a', 'Log in to Ezer', 'main'); a.href = '/'; b.card.appendChild(a); }
    else b.add('Save to your Ezer account', 'Takes you to Ezer and straight back.', () => connect(), true);
  }
  if (site.own && !/^Your progress is here/.test(title)) b.add('Bring my progress from the GitHub page', 'Uses the save in this browser.', () => { location.href = `${site!.page}#averon-connect`; }, status !== 'device' && isFresh());
  b.add('Close', '', () => { b.close(); chip?.focus(); }).focus();
  if (who) void call<{ saves: { id: number; at: string; summary: Summary }[] }>('history').then(({ saves }) => {
    if (!saves.length) return;
    b.card.appendChild(el('h3', 'Older saves'));
    for (const s of saves) b.add(describe(s.summary), `Saved ${when(s.at)}. Press to go back to this one.`, () => void restore(s.id, b.close));
  }).catch(() => { /* the list is a bonus */ });
}

async function restore(id: number, close: () => void): Promise<void> {
  try {
    await push(); // what you have now goes to the account first, so it becomes an older save too
    const { save } = await call<{ save: SaveData }>('older', { id });
    const r = await call<{ rev: number }>('save', { data: save, tag: hash(save), rev: readMeta().rev, force: true });
    swap(save, { who, rev: r.rev, hash: hash(save) });
  } catch { close(); panel("That didn't work", 'Nothing was changed. Check your internet connection and try again.'); }
}
