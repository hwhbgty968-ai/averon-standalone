import { ACTIONS, keyFor, keyName, keymap, nextKey, saveKeys } from '../systems/keys';
import { isMuted, playSfx, setMuted, setVolume, unlockAudio } from '../systems/audio';
import type { CityWorld } from '../world/cityWorld';
import { LIMITS, USUAL, carView, footView, setCar, setFoot, viewFrom, type CarView, type FootView } from '../systems/view';
import { Blood } from '../world/fight';

export interface Settings { look: number; volume: number; mouseLook: boolean; fps: boolean; blood: boolean; view?: unknown }
const KEY = 'averon_settings_v1';

/** Title screen, pause menu and the player's preferences (kept separately from the save file). */
export class Shell {
  readonly settings: Settings = { look: 1, volume: 0.8, mouseLook: false, fps: false, blood: true };
  paused = false;
  /** The camera page is open: the city behind it shows every change as it is made. */
  framing = false;
  started = false;
  private el: HTMLElement;
  private fpsEl: HTMLElement;
  private fpsT = 0;
  private saveT = 0;

  constructor(private world: CityWorld, private hud: HTMLElement, private hooks: { closePanels: () => boolean; quality: () => string; cycleQuality: () => void; hasSave: boolean }) {
    try { Object.assign(this.settings, JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* storage can be unavailable */ }
    this.el = document.createElement('div');
    this.el.className = 'shell';
    this.fpsEl = document.createElement('div');
    this.fpsEl.className = 'fps';
    document.body.append(this.el, this.fpsEl);
    this.world.view = viewFrom(this.settings.view);
    this.world.onView = () => { if (this.framing) this.marks(); window.clearTimeout(this.saveT); this.saveT = window.setTimeout(() => this.apply(), 500); };
    this.apply();
    if (location.hash === '#play') { this.started = true; this.el.style.display = 'none'; }
    else this.title();
    this.handleCity();
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Escape' || !this.started) return;
      if (this.paused) this.resume();
      else if (!this.hooks.closePanels() && !this.world.isBusy()) this.pause();
    }, { capture: true });
  }

  private apply(): void {
    const s = this.settings;
    s.view = this.world.view;
    this.world.lookSpeed = s.look;
    this.world.mouseLook = s.mouseLook;
    setVolume(s.volume);
    Blood.on = s.blood;
    this.fpsEl.style.display = s.fps ? 'block' : 'none';
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* fine */ }
  }

  tick(dt: number): void {
    if (!this.settings.fps) return;
    this.fpsT -= dt;
    if (this.fpsT > 0) return;
    this.fpsT = 0.4;
    this.fpsEl.textContent = `${Math.round(this.world.getFps())} fps`;
  }

  private title(): void {
    this.world.intro = true;
    this.hud.classList.add('hud-off');
    this.el.className = 'shell title';
    this.el.innerHTML = `<div class="bars"></div><div class="t-in"><h1>AVERON</h1><p>Build an empire. Or take one.</p><button class="t-play">${this.hooks.hasSave ? 'Continue' : 'Start'}</button><small class="no-touch">Keyboard &amp; mouse, touch controls, or game controller. Press B for the menu, V for camera view, R for car radio, Esc for controls.</small><small class="touch-only">Left stick to move, drag the screen to look around. Turn your phone sideways for the best view.</small></div>`;
    const go = (): void => {
      if (this.started) return;
      this.started = true;
      unlockAudio();
      playSfx('buy');
      this.el.classList.add('out');
      window.setTimeout(() => { this.world.endIntro(); this.hud.classList.remove('hud-off'); }, 520);
      window.setTimeout(() => { this.el.style.display = 'none'; this.el.className = 'shell'; }, 1150);
    };
    (this.el.querySelector('.t-play') as HTMLButtonElement).onclick = go;
    window.addEventListener('keydown', (e) => { if (e.code === 'Enter') go(); });
  }

  pause(): void {
    if (!this.started || this.paused) return;
    this.paused = true;
    this.world.unlockPointer();
    this.draw();
  }

  resume(): void {
    nextKey(null);
    this.paused = this.framing = false;
    this.el.style.display = 'none';
    playSfx('click');
  }

  private draw(): void {
    const s = this.settings;
    this.framing = false;
    this.el.className = 'shell pause';
    this.el.style.display = 'flex';
    this.el.innerHTML = `<div class="p-card"><h2>Paused</h2>
      <label><span>Look speed</span><input type="range" min="0.3" max="2.5" step="0.1" value="${s.look}" data-k="look"></label>
      <label><span>Volume</span><input type="range" min="0" max="1" step="0.05" value="${s.volume}" data-k="volume"></label>
      <label class="no-touch"><span>Always look with the mouse (captures the cursor)</span><input type="checkbox" ${s.mouseLook ? 'checked' : ''} data-k="mouseLook"></label>
      <label><span>Show frame rate</span><input type="checkbox" ${s.fps ? 'checked' : ''} data-k="fps"></label>
      <label><span>Show blood</span><input type="checkbox" ${s.blood ? 'checked' : ''} data-k="blood"></label>
      <div class="p-row"><button data-a="gfx">Graphics: ${this.hooks.quality()}</button><button data-a="view">Camera</button><button data-a="keys" class="no-touch">Keys</button><button data-a="mute">Sound: ${isMuted() ? 'Off' : 'On'}</button></div>
      <div class="p-keys"><b class="touch-only">Touch</b><span class="touch-only">Stick moves and steers, drag the screen to look, pinch to move the camera closer or further. Where it says Shift use Sprint or Boost, for Space use Jump or Drift, for F use Use, for Z use Crouch</span>${this.help()}</div>
      <button class="t-play" data-a="go">Resume</button></div>`;
    this.el.querySelectorAll<HTMLInputElement>('input').forEach((i) => {
      i.oninput = () => {
        const k = i.dataset.k as keyof Settings;
        (s as unknown as Record<string, number | boolean>)[k] = i.type === 'checkbox' ? i.checked : Number(i.value);
        this.apply();
      };
    });
    this.el.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      b.onclick = () => {
        if (b.dataset.a === 'go') return this.resume();
        if (b.dataset.a === 'keys') return this.keys();
        if (b.dataset.a === 'view') return this.camera();
        if (b.dataset.a === 'gfx') this.hooks.cycleQuality();
        if (b.dataset.a === 'mute') setMuted(!isMuted());
        this.draw();
      };
    });
  }

  /** Where the camera sits. The city stays in view, and drags and scrolls on it still work. */
  private camera(): void {
    const v = this.world.view, pick = (k: 'foot' | 'car', all: string[], now: string): string => `<div class="v-pick" role="group" aria-label="${k === 'foot' ? 'On foot' : 'Driving'}">${all.map((n) => `<button data-${k}="${n}" aria-pressed="${n === now}">${n}</button>`).join('')}</div>`;
    const slide = (k: 'foot' | 'car' | 'height' | 'wide', label: string, step: number, off = false): string => `<label class="${off ? 'off' : ''}"><span>${label}</span><input type="range" min="${LIMITS[k][0]}" max="${LIMITS[k][1]}" step="${step}" value="${v[k]}" data-k="${k}" ${off ? 'disabled' : ''}></label>`;
    this.framing = true;
    this.el.className = 'shell pause framing';
    this.el.innerHTML = `<div class="p-card v-card"><h2>Camera</h2>
      <h3>On foot</h3>${pick('foot', ['Close', 'Normal', 'Far', 'First person'], footView(v))}
      ${slide('foot', 'Distance', 0.1, v.eyes)}
      <h3>Driving</h3>${pick('car', ['Close', 'Normal', 'Far', 'Bonnet', 'First person'], carView(v))}
      ${slide('car', 'Distance', 0.02, v.seat !== 'behind')}
      <h3>Both</h3>
      ${slide('height', 'Height', 0.05)}${slide('wide', 'Width of view', 1)}
      <label><span>Shoulder, when close</span><select data-k="side">${[[-1, 'Left'], [0, 'Middle'], [1, 'Right']].map(([n, t]) => `<option value="${n}" ${n === v.side ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label><span>Flip up and down</span><input type="checkbox" data-k="flip" ${v.flip ? 'checked' : ''}></label>
      <div class="p-row"><button data-a="usual">Put it back</button><button data-a="back">Done</button></div></div>`;
    const q = <T extends HTMLElement>(s: string): T[] => [...this.el.querySelectorAll<T>(s)], done = (): void => { this.apply(); this.camera(); };
    q<HTMLButtonElement>('[data-foot]').forEach((b) => { b.onclick = () => { setFoot(v, b.dataset.foot as FootView); done(); }; });
    q<HTMLButtonElement>('[data-car]').forEach((b) => { b.onclick = () => { setCar(v, b.dataset.car as CarView); done(); }; });
    q<HTMLInputElement>('input[type=range]').forEach((i) => { i.oninput = () => { v[i.dataset.k as 'foot'] = Number(i.value); this.apply(); this.marks(); }; });
    q<HTMLInputElement>('input[type=checkbox]').forEach((i) => { i.onchange = () => { v.flip = i.checked; this.apply(); }; });
    q<HTMLSelectElement>('select').forEach((i) => { i.onchange = () => { v.side = Number(i.value); this.apply(); }; });
    q<HTMLButtonElement>('[data-a]').forEach((b) => { b.onclick = () => { if (b.dataset.a === 'back') return this.draw(); Object.assign(v, USUAL); done(); }; });
  }

  /** The names and sliders, after the camera has been moved some other way. */
  private marks(): void {
    const v = this.world.view;
    this.el.querySelectorAll<HTMLButtonElement>('.v-pick button').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.foot ?? b.dataset.car) === (b.dataset.foot ? footView(v) : carView(v)))));
    this.el.querySelectorAll<HTMLInputElement>('input[type=range]').forEach((i) => { i.value = String(v[i.dataset.k as 'foot']); const off = i.dataset.k === 'foot' ? v.eyes : i.dataset.k === 'car' && v.seat !== 'behind'; i.disabled = off; i.parentElement!.classList.toggle('off', off); });
  }

  /** On the camera page, the city beside the card can still be dragged and scrolled. */
  private handleCity(): void {
    let at: { id: number; x: number; y: number } | null = null;
    this.el.addEventListener('wheel', (e) => { if (!this.framing || e.target !== this.el) return; e.preventDefault(); this.world.zoomBy(e.deltaY * (e.deltaMode === 1 ? 16 : 1) * (e.ctrlKey ? 0.008 : 0.0013)); this.marks(); }, { passive: false });
    this.el.addEventListener('pointerdown', (e) => { if (this.framing && e.target === this.el) { at = { id: e.pointerId, x: e.clientX, y: e.clientY }; this.el.setPointerCapture(e.pointerId); } });
    this.el.addEventListener('pointermove', (e) => { if (at?.id !== e.pointerId) return; this.world.addLookDelta(e.clientX - at.x, e.clientY - at.y); at.x = e.clientX; at.y = e.clientY; });
    for (const n of ['pointerup', 'pointercancel']) this.el.addEventListener(n, () => { at = null; });
  }

  private help(): string {
    const k = (...l: string[]): string => l.map(keyFor).join(' '), rows: [string, string][] = [
      ['On foot', `${k('fwd', 'left', 'back', 'right')} move · ${k('sprint')} sprint · ${k('jump')} jump · ${k('interact')} doors, cars and people · ${k('talk')} talk · ${k('pickup')} pick up or put down · ${k('punch')} punch or throw · ${k('kick')} kick · hold ${k('block')} to block · hold ${k('rob')} to rob · hold ${k('use')} to use · hold ${k('signal')} for hands up`],
      ['Driving', `${k('fwd', 'back')} go and brake · ${k('left', 'right')} steer · ${k('sprint')} boost · ${k('jump')} handbrake · ${k('signal')} horn · ${k('rob')} radio · ${k('interact')} get out`],
      ['Weapons', `${k('s1', 's2', 's3')} choose · right mouse aims · left mouse or ${k('punch')} fires · ${k('rob')} reloads · ${k('s4')} bandage · ${k('s5')} plate`],
      ['Boats and planes', `${k('interact')} beside it gets in · ${k('fwd', 'back')} power · ${k('left', 'right')} turn · ${k('jump')} nose up · ${k('sprint')} full speed at sea, nose down in the air`],
      ['Fishing', `${k('use')} casts, ${k('use')} again when it bites, hold ${k('use')} to reel`],
      ['Heists', `${k('crouch')} crouch · hold ${k('use')} to work · ${k('punch')} from behind knocks out`],
      ['Roads', `hold ${k('use')} at a petrol station to fill up or change a tyre · ${k('interact')} beside a pothole reports it · hold ${k('use')} to fill one on a road crew shift`],
      ['Menus', `${k('menu')} menu · ${k('phone')} messages · ${k('bag')} bag · ${k('gps')} GPS · ${k('journal')} journal · ${k('city')} city · ${k('law')} the law · ${k('stocks')} stocks · ${k('view')} camera, ${k('closer', 'further')} or scroll to move it · ${k('photo')} photo`],
    ];
    return rows.map(([a, b]) => `<b>${a}</b><span>${b}</span>`).join('');
  }

  /** Every key, and what it does. Press one, then press what you would rather have. */
  private keys(note = ''): void {
    const map = keymap(), groups = [...new Set(ACTIONS.map((a) => a.group))];
    this.el.className = 'shell pause';
    const was = this.el.querySelector('.k-list')?.scrollTop ?? 0;
    this.el.innerHTML = `<div class="p-card k-card"><h2>Keys</h2><p class="k-note">${note || 'Choose one, then press the key you want for it. If that key is taken, the two swap.'}</p>
      <div class="k-list">${groups.map((g) => `<section><h3>${g}</h3>${ACTIONS.filter((a) => a.group === g).map((a) => `<button class="k-row${map.moved[a.id] ? ' moved' : ''}" data-id="${a.id}"><span>${a.label}</span><kbd>${keyFor(a.id)}</kbd></button>`).join('')}</section>`).join('')}</div>
      <div class="p-row"><button data-a="reset" ${Object.keys(map.moved).length ? '' : 'disabled'}>Put them all back</button><button data-a="back">Done</button></div></div>`;
    this.el.querySelector('.k-list')!.scrollTop = was;
    const leave = (): void => { nextKey(null); this.draw(); };
    (this.el.querySelector('[data-a="back"]') as HTMLButtonElement).onclick = leave;
    (this.el.querySelector('[data-a="reset"]') as HTMLButtonElement).onclick = () => { nextKey(null); map.moved = {}; saveKeys(); playSfx('click'); this.keys('Back to how they came.'); };
    this.el.querySelectorAll<HTMLButtonElement>('.k-row').forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.id!, label = ACTIONS.find((a) => a.id === id)!.label;
        this.el.querySelectorAll('.k-row.wait').forEach((q) => { q.classList.remove('wait'); (q.querySelector('kbd') as HTMLElement).textContent = keyFor((q as HTMLElement).dataset.id!); });
        b.classList.add('wait'); (b.querySelector('kbd') as HTMLElement).textContent = 'Press a key';
        b.blur();
        nextKey((code) => {
          if (code === 'Escape') return this.keys('Left as it was.');
          const got = map.set(id, code);
          if (got === false) { playSfx('error'); return this.keys(`${keyName(code)} is needed for something else.`); }
          saveKeys(); playSfx('click');
          this.keys(got ? `${label}: ${keyName(code)}. ${got.label} is now ${keyFor(got.id)}.` : `${label}: ${keyFor(id)}.`);
        });
      };
    });
  }
}
