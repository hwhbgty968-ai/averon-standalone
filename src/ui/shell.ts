import { isMuted, playSfx, setMuted, setVolume, unlockAudio } from '../systems/audio';
import type { CityWorld } from '../world/cityWorld';
import { Blood } from '../world/fight';

export interface Settings { look: number; volume: number; mouseLook: boolean; fps: boolean; blood: boolean }
const KEY = 'averon_settings_v1';

/** Title screen, pause menu and the player's preferences (kept separately from the save file). */
export class Shell {
  readonly settings: Settings = { look: 1, volume: 0.8, mouseLook: false, fps: false, blood: true };
  paused = false;
  started = false;
  private el: HTMLElement;
  private fpsEl: HTMLElement;
  private fpsT = 0;

  constructor(private world: CityWorld, private hud: HTMLElement, private hooks: { closePanels: () => boolean; quality: () => string; cycleQuality: () => void; hasSave: boolean }) {
    try { Object.assign(this.settings, JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* storage can be unavailable */ }
    this.el = document.createElement('div');
    this.el.className = 'shell';
    this.fpsEl = document.createElement('div');
    this.fpsEl.className = 'fps';
    document.body.append(this.el, this.fpsEl);
    this.apply();
    if (location.hash === '#play') { this.started = true; this.el.style.display = 'none'; }
    else this.title();
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Escape' || !this.started) return;
      if (this.paused) this.resume();
      else if (!this.hooks.closePanels() && !this.world.isBusy()) this.pause();
    }, { capture: true });
  }

  private apply(): void {
    const s = this.settings;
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
    this.paused = false;
    this.el.style.display = 'none';
    playSfx('click');
  }

  private draw(): void {
    const s = this.settings;
    this.el.className = 'shell pause';
    this.el.style.display = 'flex';
    this.el.innerHTML = `<div class="p-card"><h2>Paused</h2>
      <label><span>Look speed</span><input type="range" min="0.3" max="2.5" step="0.1" value="${s.look}" data-k="look"></label>
      <label><span>Volume</span><input type="range" min="0" max="1" step="0.05" value="${s.volume}" data-k="volume"></label>
      <label class="no-touch"><span>Always look with the mouse (captures the cursor)</span><input type="checkbox" ${s.mouseLook ? 'checked' : ''} data-k="mouseLook"></label>
      <label><span>Show frame rate</span><input type="checkbox" ${s.fps ? 'checked' : ''} data-k="fps"></label>
      <label><span>Show blood</span><input type="checkbox" ${s.blood ? 'checked' : ''} data-k="blood"></label>
      <div class="p-row"><button data-a="gfx">Graphics: ${this.hooks.quality()}</button><button data-a="mute">Sound: ${isMuted() ? 'Off' : 'On'}</button></div>
      <div class="p-keys"><b class="touch-only">Touch</b><span class="touch-only">Stick moves and steers, drag the screen to look. Where it says Shift use Sprint or Boost, for Space use Jump or Drift, for F use Use, for Z use Crouch</span><b>Menu</b><span>B opens the menu, I your bag, L you and the law, Tab phone, M messages, G GPS, J journal</span><b>On foot</b><span>WASD move, Shift sprint, Space jump, E interact</span><b>Boats</b><span>E beside the boat, W/S throttle, A/D steer, Shift full speed</span><b>Planes</b><span>W/S power, A/D turn, Space nose up, Shift nose down, E climb out</span><b>Fishing</b><span>F to cast, F when it bites, hold F to reel</span><b>Journal</b><span>J</span><b>Fighting</b><span>Click or Q punch, X block, R mug or rob</span><b>Guns</b><span>1 hands, 2 sidearm, 3 long gun, 4 bandage, 5 armour, right mouse aim, Shift hold your breath, click fire, R reload or clear a jam</span><b>Heists</b><span>Z crouch, hold F to work, Q from behind to knock out</span><b>Driving</b><span>E take a car, Shift boost, Space handbrake, F fill up or change a tyre at a petrol station, 2 then right mouse to shoot from the window</span><b>Roads</b><span>E beside a pothole reports it, hold F to fill one on a road crew shift</span><b>Menus</b><span>C city, G GPS, M messages, Tab stocks, P photo</span></div>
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
        if (b.dataset.a === 'gfx') this.hooks.cycleQuality();
        if (b.dataset.a === 'mute') setMuted(!isMuted());
        this.draw();
      };
    });
  }
}
