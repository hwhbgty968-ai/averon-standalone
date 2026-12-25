import { chargeFight } from '../systems/arrest';
import { ArrestUI } from './arrestUI';
import { keyed, keyFor } from '../systems/keys';
import type { UnderTab, UnderUI } from './underUI';
import { chargeList, evidence } from '../systems/justice';
import type { SceneNode } from './justiceFlow';
import type { CompanyUI } from './companyUI';
import type { CivicUI } from './civicUI';
import type { PortUI } from './portUI';
import type { ShadyUI } from './shadyUI';
import type { AgencyUI } from './agencyUI';
import type { FlyUI } from './flyUI';
import type { HeistUI } from './heistUI';
import type { BagUI } from './bagUI';
import type { CustodyUI } from './custodyUI';
import { NEW_NAME } from '../systems/custody';
import { LAND_Z, ROADS, STRIPS, climate } from '../systems/outlands';
import {
  defOf,
  CAREERS,
  computeBuyTotal,
  computeMaxSharesForBudget,
  EMPLOYEE_ROLES,
  HOUSING,
  NPCS,
  VENUES,
  SIDE_HUSTLES,
  STOCKS,
} from '../systems/catalogs';
import { formatCurrency, formatRate, getEffectiveSalary, getUpgradeCost } from '../systems/economy';
import { isMuted, playSfx, setMuted, setRainSound, startMusic, stopMusic } from '../systems/audio';
import { getTalkGift, getTalkTree, GOSSIP, type DialogueTree } from '../systems/dialogue';
import type { GameStore, StoreUpdateReason } from '../systems/gameStore';
import type { QualityPreset, ToastMessage } from '../systems/types';
import { matchChoice, newChat } from '../systems/chat';
import type { CityWorld, WorldPrompt } from '../world/cityWorld';
import { CONTACTS } from '../systems/phone';
import { PER_FILL, TYRE_FEE, WASH_FEE } from '../systems/roads';
import { PLATE_FEE, SLACK } from '../systems/speed';
import { dateWord, feastOn, seasonOf } from '../systems/seasons';
import { DISTRICT_COLOR } from '../systems/cityPlan';
import { HOME_UPGRADES, homeEntrance } from '../systems/places';
import { BUOYS, COVE, GULL, QUAY, WRECK } from '../systems/port';

type PanelTab = 'Phone' | 'GPS' | 'Stocks' | 'Businesses' | 'Employees' | 'Careers' | 'City' | 'Metro' | 'Underworld' | 'Agency' | 'BankHousing' | 'Relationships' | 'Save' | 'Venue' | 'Dialogue' | 'Port' | 'Journal' | 'Bag' | 'Law' | null;

export class AppUI {
  private root: HTMLElement;
  private store: GameStore;
  private world: CityWorld;

  private activePanel: PanelTab = null;
  private activeVenueId = 'gilded_lion';
  private dlg: { tree: DialogueTree; node: string; key: string; locked: boolean } | null = null;
  private fadeEl!: HTMLDivElement;
  private fadeTitleEl!: HTMLDivElement;
  private subtitleEl!: HTMLDivElement;
  private subtitleUntil = 0;
  private jukeOn = false;
  private spotCooldown = 0;
  private wxBtn!: HTMLButtonElement;
  private wxLabel(): string {
    const w = this.world.getWeather();
    return w === 'clear' ? 'Clear' : w === 'rain' ? 'Rain' : 'Storm';
  }
  private vitalsEl!: HTMLDivElement;
  private vitalsKey = '';
  private hurtEl!: HTMLDivElement;
  private jobEl!: HTMLDivElement;
  private msgBtn!: HTMLButtonElement;
  private gpsEl!: HTMLDivElement;
  private gpsKey = '';
  private chatWith = 'mechanic';
  private msgDraft = '';
  private gpsQuery = '';
  private jobKey = '';
  private hurtFlash = 0;

  public onContracts?: () => void;
  public onDealership?: () => void;
  public onModShop?: () => void;
  public onRaces?: () => void;
  public onRadio?: () => void;
  public onToggleTouch?: () => void;
  public onPause?: () => void;

  /** Job tracker: what to do next, distance, timer, hold progress and a compass arrow. */
  public updateJobHud(info: { dist: number; arrowRad: number; holdP: number; near: boolean } | null): void {
    const j = this.store.job;
    if (!j || !info) {
      if (this.jobEl.style.display !== 'none') this.jobEl.style.display = 'none';
      return;
    }
    const leg = j.legs[j.legIdx];
    if (!leg) return;
    const tasks = j.kind === 'career' ? `${Math.max(0, j.doneLegs - 1)}/${j.legs.length - 1} stations` : `${j.doneLegs}/${j.legs.length} stops`;
    const mm = Math.floor(Math.max(0, j.timeLeft) / 60);
    const ss = String(Math.floor(Math.max(0, j.timeLeft) % 60)).padStart(2, '0');
    const action = leg.hold > 0 ? (info.near ? 'Hold F to work' : 'Walk into the ring, then hold F') : 'Go there';
    const key = `${j.id}${j.legIdx}${Math.round(info.dist)}${Math.round(j.timeLeft)}${Math.round(info.holdP * 20)}${Math.round(info.arrowRad * 10)}`;
    if (key === this.jobKey) return;
    this.jobKey = key;
    this.jobEl.style.display = 'block';
    this.jobEl.innerHTML = `<div class="job-top"><b>${j.title}</b><span>${mm}:${ss}</span></div>
      <div class="job-row"><div class="job-arrow" style="transform:rotate(${info.arrowRad}rad)">&#10148;</div><div><div class="job-leg">${leg.label}</div><div class="job-sub">${Math.round(info.dist)} m · ${tasks} · ${action}</div></div></div>
      ${leg.hold > 0 ? `<div class="job-bar"><i style="width:${Math.round(info.holdP * 100)}%"></i></div>` : ''}
      <button class="job-abandon">Abandon job</button>`;
    const btn = this.jobEl.querySelector('.job-abandon') as HTMLButtonElement | null;
    if (btn) btn.onclick = () => this.store.abandonJob();
  }

  public isPanelOpen(): boolean {
    return this.activePanel !== null;
  }

  /** Red flash on impact. strength 0..1 */
  public flashHurt(strength: number): void {
    this.hurtFlash = Math.min(1, Math.max(this.hurtFlash, strength));
    this.hurtEl.style.opacity = String(Math.min(0.9, this.hurtFlash));
    window.setTimeout(() => {
      this.hurtFlash = 0;
      this.updateHurtBase();
    }, 650);
  }

  /** Which way that came from: a red arc on that side of the view. */
  public sting(from: number): void {
    const el = document.createElement('div');
    el.className = 'sting';
    el.style.rotate = `${from}rad`;
    document.body.appendChild(el);
    window.setTimeout(() => el.remove(), 1300);
  }

  private updateHurtBase(): void {
    const h = this.store.life.health;
    this.hurtEl.classList.toggle('low', h < 25);
    if (this.hurtFlash <= 0) this.hurtEl.style.opacity = h < 25 ? String(0.25 + (25 - h) / 40) : '0';
  }
  private selectedTicker: string | null = null;
  private savedBudgetText = '500';
  private lastBudgetMsg = '';
  private photoMode = false;
  private qualityIdx = 0;
  private readonly qualityLevels: QualityPreset[] = ['High', 'Med', 'Low'];

  private hudCash!: HTMLElement;
  private hudProfit!: HTMLElement;
  private hudNetWorth!: HTMLElement;
  private hudRank!: HTMLElement;
  private worldPill!: HTMLElement;
  private modalHost!: HTMLElement;
  private hudWrapper!: HTMLElement;
  private photoBar!: HTMLElement;
  private toastStack!: HTMLElement;
  private dockBtns = new Map<PanelTab, HTMLButtonElement>();
  private gfxBtn!: HTMLButtonElement;
  private shotBtn!: HTMLButtonElement;
  private minimapCtx!: CanvasRenderingContext2D;
  private speedBadge!: HTMLElement;
  private speedSaid = '';
  private interactPromptEl!: HTMLButtonElement;

  constructor(root: HTMLElement, store: GameStore, world: CityWorld) {
    this.root = root;
    this.store = store;
    this.world = world;

    this.mountBase();
    this.store.subscribe((reason) => this.refresh(reason));
    this.store.onToast((t) => this.showToast(t));
    this.bindHotkeys();
    this.refresh('action');
  }

  private menuEl!: HTMLElement;
  private menuBtn!: HTMLButtonElement;
  private menuOpen = false;

  /** The quick menu: phone, businesses, jobs, settings. */
  public toggleMenu(on = !this.menuOpen): void {
    if (on === this.menuOpen) return;
    this.menuOpen = on;
    this.hudWrapper.classList.toggle('menu-open', on);
    this.menuBtn.setAttribute('aria-expanded', String(on));
    this.menuBtn.innerHTML = on ? '<kbd>B</kbd> Close' : '<kbd>B</kbd> Menu';
    if (on) this.world.unlockPointer();
  }

  private mountBase(): void {
    this.hudWrapper = document.createElement('div');
    this.root.appendChild(this.hudWrapper);

    // Top 4-tile dark-glass HUD bar
    const topBar = document.createElement('div');
    topBar.className = 'hud-top-bar interactive';
    topBar.innerHTML = `
      <div class="stat-tile"><div class="stat-bar" style="background:#10b981"></div><div><div class="stat-label">Cash on Hand</div><div class="stat-val" id="hud-cash" style="color:#10b981">$1,000</div></div></div>
      <div class="stat-tile"><div class="stat-bar" style="background:#38bdf8"></div><div><div class="stat-label">Profit / Sec</div><div class="stat-val" id="hud-profit" style="color:#38bdf8">+$0.0/s</div></div></div>
      <div class="stat-tile"><div class="stat-bar" style="background:#f5b942"></div><div><div class="stat-label">Net Worth</div><div class="stat-val" id="hud-nw" style="color:#f5b942">$1,000</div></div></div>
      <div class="stat-tile"><div class="stat-bar" style="background:#a855f7"></div><div><div class="stat-label">Empire Rank</div><div class="stat-val" id="hud-rank" style="color:#c084fc">Entrepreneur</div></div></div>
    `;
    this.hudWrapper.appendChild(topBar);
    this.hudCash = topBar.querySelector('#hud-cash')!;
    this.hudProfit = topBar.querySelector('#hud-profit')!;
    this.hudNetWorth = topBar.querySelector('#hud-nw')!;
    this.hudRank = topBar.querySelector('#hud-rank')!;

    // Centered City Clock + World Market Index pill
    this.worldPill = document.createElement('div');
    this.worldPill.className = 'world-pill';
    this.hudWrapper.appendChild(this.worldPill);

    // Top-right Phone & Photo buttons
    const tr = document.createElement('div');
    tr.className = 'top-right-btns interactive';
    const phoneBtn = document.createElement('button');
    phoneBtn.className = 'hud-btn primary';
    phoneBtn.textContent = 'Phone / ASX (Tab)';
    phoneBtn.onclick = () => this.togglePanel('Stocks');
    const photoBtn = document.createElement('button');
    photoBtn.className = 'hud-btn';
    photoBtn.textContent = 'Photo (P)';
    photoBtn.onclick = () => this.togglePhotoMode();
    this.msgBtn = document.createElement('button');
    this.msgBtn.className = 'hud-btn';
    this.msgBtn.textContent = 'Messages (M)';
    this.msgBtn.onclick = () => this.togglePanel('Phone');
    const gpsBtn = document.createElement('button');
    gpsBtn.className = 'hud-btn';
    gpsBtn.textContent = 'GPS (G)';
    gpsBtn.onclick = () => this.togglePanel('GPS');
    const pauseBtn = document.createElement('button'); // phones have no Esc key
    pauseBtn.className = 'hud-btn touch-only';
    pauseBtn.textContent = 'Pause & settings';
    pauseBtn.onclick = () => this.onPause?.();
    tr.append(phoneBtn, this.msgBtn, gpsBtn, photoBtn, pauseBtn);

    // Bottom Navigation Dock
    const dock = document.createElement('div');
    dock.className = 'bottom-dock interactive';
    const tabs: { id: PanelTab; label: string }[] = [
      { id: 'Phone', label: 'Messages' },
      { id: 'GPS', label: 'GPS' },
      { id: 'Businesses', label: 'Businesses' },
      { id: 'Employees', label: 'Staff' },
      { id: 'Stocks', label: 'Stocks (ASX)' },
      { id: 'Careers', label: 'Careers & Gigs' },
      { id: 'City', label: 'City' },
      { id: 'Bag', label: 'Inventory (I)' },
      { id: 'Law', label: 'The law (L)' },
      { id: 'Underworld', label: 'Underworld' },
      { id: 'Agency', label: 'GSA' },
      { id: 'Port', label: 'Port' },
      { id: 'Journal', label: 'Journal (J)' },
      { id: 'BankHousing', label: 'Bank & Homes' },
      { id: 'Relationships', label: 'People' },
      { id: 'Save', label: 'Save / Backup' },
    ];
    for (const t of tabs) {
      const btn = document.createElement('button');
      btn.className = 'dock-btn';
      btn.textContent = t.label;
      btn.onclick = () => this.togglePanel(t.id);
      dock.appendChild(btn);
      this.dockBtns.set(t.id, btn);
    }

    // Bottom-right GFX & F8 Camera Shot buttons
    const br = document.createElement('div');
    br.className = 'bottom-right-controls interactive';
    this.shotBtn = document.createElement('button');
    this.shotBtn.className = 'mini-btn';
    this.shotBtn.textContent = 'Cam: Free (F8)';
    this.shotBtn.onclick = () => this.cycleShot();
    this.gfxBtn = document.createElement('button');
    this.gfxBtn.className = 'mini-btn';
    this.gfxBtn.textContent = 'GFX: High';
    // Computers start on High. Phones and tablets start on Med: full effects drain them, and High is still in the settings.
    this.qualityIdx = window.matchMedia?.('(any-pointer: coarse)').matches && !window.matchMedia('(any-pointer: fine)').matches ? 1 : 0;
    this.world.setQuality(this.qualityLevels[this.qualityIdx]);
    this.gfxBtn.textContent = `GFX: ${this.qualityLevels[this.qualityIdx]}`;
    this.gfxBtn.onclick = () => {
      this.cycleQuality();
    };
    const wxBtn = document.createElement('button');
    wxBtn.className = 'mini-btn';
    wxBtn.textContent = 'Weather: Clear';
    wxBtn.onclick = () => {
      this.world.cycleWeather();
      wxBtn.textContent = `Weather: ${this.wxLabel()}`;
    };
    this.wxBtn = wxBtn;
    const sndBtn = document.createElement('button');
    sndBtn.className = 'mini-btn';
    sndBtn.textContent = 'Sound: On';
    sndBtn.onclick = () => {
      setMuted(!isMuted());
      sndBtn.textContent = isMuted() ? 'Sound: Off' : 'Sound: On';
      if (isMuted()) setRainSound(0);
      else playSfx('coin');
    };
    const emBtn = document.createElement('button');
    emBtn.className = 'mini-btn';
    emBtn.textContent = 'Emergency';
    emBtn.style.color = '#fca5a5';
    emBtn.onclick = () => { if (!this.under?.inside.barred('Phone')) this.openDialogue('dispatch'); };
    this.gpsEl = document.createElement('div');
    this.gpsEl.className = 'gps-hud';
    this.gpsEl.style.display = 'none';
    document.body.appendChild(this.gpsEl);
    this.jobEl = document.createElement('div');
    this.jobEl.className = 'job-hud';
    this.jobEl.style.display = 'none';
    document.body.appendChild(this.jobEl);
    this.hurtEl = document.createElement('div');
    this.hurtEl.className = 'hurt-overlay';
    document.body.appendChild(this.hurtEl);
    const contractsBtn = document.createElement('button');
    contractsBtn.className = 'dock-btn';
    contractsBtn.textContent = 'Contracts & XP';
    contractsBtn.onclick = () => this.onContracts?.();
    const dealerBtn = document.createElement('button');
    dealerBtn.className = 'dock-btn';
    dealerBtn.textContent = 'Dealership & Cars';
    dealerBtn.onclick = () => this.onDealership?.();
    const modBtn = document.createElement('button');
    modBtn.className = 'dock-btn';
    modBtn.textContent = 'Mod Shop';
    modBtn.onclick = () => this.onModShop?.();
    const raceBtn = document.createElement('button');
    raceBtn.className = 'dock-btn';
    raceBtn.textContent = 'Street Races';
    raceBtn.onclick = () => this.onRaces?.();
    dock.append(contractsBtn, dealerBtn, modBtn, raceBtn);

    const camModeBtn = document.createElement('button');
    camModeBtn.className = 'mini-btn';
    camModeBtn.textContent = 'Change view';
    camModeBtn.onclick = () => this.changeView();
    const radioBtn = document.createElement('button');
    radioBtn.className = 'mini-btn';
    radioBtn.textContent = 'Radio (R)';
    radioBtn.onclick = () => this.onRadio?.();
    const touchBtn = document.createElement('button');
    touchBtn.className = 'mini-btn';
    touchBtn.textContent = 'Touch HUD';
    touchBtn.onclick = () => this.onToggleTouch?.();

    br.append(this.shotBtn, camModeBtn, radioBtn, touchBtn, this.gfxBtn, wxBtn, sndBtn, emBtn);
    // Everything that is not needed while playing lives behind one button, so the city fills the screen
    this.menuEl = document.createElement('div');
    this.menuEl.className = 'quick-menu interactive';
    this.menuEl.append(tr, dock, br);
    this.menuEl.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('.dock-btn, .hud-btn')) this.toggleMenu(false); });
    this.menuBtn = document.createElement('button');
    this.menuBtn.className = 'menu-btn interactive';
    this.menuBtn.innerHTML = '<kbd>B</kbd> Menu';
    this.menuBtn.setAttribute('aria-expanded', 'false');
    this.menuBtn.onclick = () => this.toggleMenu();
    this.hudWrapper.append(this.menuEl, this.menuBtn);
    window.addEventListener('pointerdown', (e) => { if (this.menuOpen && !(e.target as HTMLElement).closest?.('.quick-menu, .menu-btn')) this.toggleMenu(false); });

    // Auto-fading Controls Hint (clears itself once you start exploring so the screen stays pure)
    const hint = document.createElement('div');
    hint.className = 'controls-hint';
    hint.textContent = `${keyFor('interact')} interact · ${keyFor('pickup')} pick up · ${keyFor('kick')} kick · ${keyFor('menu')} menu`;
    this.hudWrapper.appendChild(hint);
    const fadeHint = () => hint.classList.add('faded');
    window.setTimeout(fadeHint, 12000);
    window.addEventListener('keydown', (e) => {
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyB'].includes(e.code)) window.setTimeout(fadeHint, 3500);
    }, { once: true });

    // Bottom-left Live GTA-style City Minimap + Speedometer
    const mapBox = document.createElement('div');
    mapBox.className = 'minimap-box';
    const mapCanvas = document.createElement('canvas');
    mapCanvas.width = 288;
    mapCanvas.height = 288;
    mapBox.appendChild(mapCanvas);
    this.minimapCtx = mapCanvas.getContext('2d')!;
    this.hudWrapper.appendChild(mapBox);

    this.speedBadge = document.createElement('div');
    this.speedBadge.className = 'speed-badge';
    this.hudWrapper.appendChild(this.speedBadge);

    // Floating Press-E World Interaction Prompt
    this.liftEl = document.createElement('div');
    this.liftEl.className = 'lift-prompt';
    this.liftEl.style.display = 'none';
    this.hudWrapper.appendChild(this.liftEl);
    this.interactPromptEl = document.createElement('button');
    this.interactPromptEl.className = 'interact-prompt interactive';
    this.interactPromptEl.onclick = () => this.triggerWorldInteract();
    this.hudWrapper.appendChild(this.interactPromptEl);

    // Modal Host
    this.modalHost = document.createElement('div');
    this.hudWrapper.appendChild(this.modalHost);

    // Photo Mode Bar
    this.photoBar = document.createElement('div');
    this.photoBar.className = 'photo-bar interactive';
    this.photoBar.style.display = 'none';
    const tods = [
      { label: 'Golden Hour', ct: 17.65 },
      { label: 'Day', ct: 12.0 },
      { label: 'Dusk', ct: 18.6 },
      { label: 'Night', ct: 21.4 },
    ];
    for (const tod of tods) {
      const b = document.createElement('button');
      b.className = 'btn dark';
      b.textContent = tod.label;
      b.onclick = () => {
        this.store.clockTime = tod.ct;
        this.world.updateLightingForClockTime(tod.ct);
      };
      this.photoBar.appendChild(b);
    }
    const exitPhoto = document.createElement('button');
    exitPhoto.className = 'btn danger';
    exitPhoto.textContent = 'Exit Photo (P)';
    exitPhoto.onclick = () => this.togglePhotoMode();
    this.photoBar.appendChild(exitPhoto);
    this.root.appendChild(this.photoBar);

    this.vitalsEl = document.createElement('div');
    this.vitalsEl.className = 'vitals-hud';
    this.hudWrapper.appendChild(this.vitalsEl);

    this.fadeEl = document.createElement('div');
    this.fadeEl.className = 'fade-overlay';
    this.fadeTitleEl = document.createElement('div');
    this.fadeTitleEl.className = 'fade-title';
    this.fadeEl.appendChild(this.fadeTitleEl);
    this.root.appendChild(this.fadeEl);
    this.world.onHands = (t, m) => this.store.toast(t, m, 'info');
    this.world.onSeat = (v) => { if (this.seatHints++ < 3) this.store.toast(v.own ? 'Your car' : v.name[0].toUpperCase() + v.name.slice(1), `${['fwd', 'left', 'back', 'right'].map(keyFor).join(' ')} to drive, ${keyFor('sprint')} to boost, ${keyFor('jump')} for the handbrake, ${keyFor('signal')} for the horn, ${keyFor('interact')} to get out.`, 'info'); };
    this.world.onFade = (a, t) => {
      this.fadeEl.style.opacity = String(a);
      this.fadeEl.style.pointerEvents = a > 0.02 ? 'auto' : 'none';
      this.fadeTitleEl.textContent = t;
      this.fadeTitleEl.style.opacity = a > 0.6 ? '1' : '0';
    };
    this.arrest = new ArrestUI(this.root, () => this.world.scenes.bust);
    this.subtitleEl = document.createElement('div');
    this.subtitleEl.className = 'subtitle';
    this.hudWrapper.appendChild(this.subtitleEl);

    // Toast Stack
    this.toastStack = document.createElement('div');
    this.toastStack.className = 'toast-stack';
    this.root.appendChild(this.toastStack);
  }

  private arrest!: ArrestUI;
  private triggerWorldInteract(at?: WorldPrompt): void {
    if (this.world.scenes.busy && !this.activePanel) return this.world.scenes.skip();
    if (this.world.isBusy() || this.activePanel) return;
    const prompt = at ?? this.world.getNearestPrompt();
    if (!prompt) return;
    if (prompt.id === 'port_talk' && prompt.target) return this.openDialogue(prompt.target);
    if ((prompt.id !== 'talk' || prompt.target === 'ped' || prompt.target === 'cop') && this.under?.interact(prompt.id, prompt.target)) return;
    if (prompt.id === 'shady' && prompt.target) return this.shady?.talk(prompt.target);
    if (this.heist?.interact(prompt.id, prompt.target) || this.custody?.interact(prompt.id)) return;
    if (prompt.id === 'pothole') return this.store.reportHole(Number(prompt.target));
    if (prompt.id === 'road_crew') { this.store.startRoadShift(this.world.playerAt()); return; }
    if (this.fly?.interact(prompt.id, prompt.target)) return;
    if (this.port?.interact(prompt.id, prompt.target)) return;
    if (prompt.id === 'car') {
      this.world.useCar();
    } else if (prompt.id === 'businesses') {
      this.togglePanel('Businesses');
    } else if (prompt.id === 'stocks') {
      this.togglePanel('Stocks');
    } else if (prompt.id === 'relationships') {
      this.togglePanel('Relationships');
    } else if (prompt.id === 'homes' && prompt.target) {
      const def = HOUSING.find((h) => h.id === prompt.target);
      if (def) {
        const e = homeEntrance(def.id);
        playSfx('click');
        this.world.beginEnterHome(def.id, def.name, def.tier, this.store.life.homeUpgrades?.[def.id] ?? 0, e.x, e.z);
      }
    } else if (prompt.id === 'venue' && prompt.venueId) {
      playSfx('click');
      this.world.beginEnter(prompt.venueId);
    } else if (prompt.id === 'metro') {
      this.togglePanel('Metro');
    } else if (prompt.id === 'cityhall') {
      playSfx('door');
      this.world.beginEnterCityHall();
    } else if (prompt.id === 'talk' && prompt.target) {
      this.world.faceNpc(prompt.target);
      const info = this.world.getNpcDialogueKey(prompt.target);
      if (info?.key === 'ch_clerk') this.openCity('city');
      else if (info && this.under?.interact('talk', info.key)) return;
      else if (info) this.openDialogue(info.key);
    } else if (prompt.id === 'spot' && prompt.target) {
      this.handleSpot(prompt.target);
    }
  }

  private seatHints = 0;
  private liftEl!: HTMLElement;
  private liftSaid = '';
  public updateWorldHud(): void {
    const ch = this.world.pollChatter();
    if (ch) {
      this.subtitleEl.innerHTML = `<b>${ch.who}:</b> ${ch.text}`;
      this.subtitleEl.style.opacity = '1';
      this.subtitleUntil = performance.now() + 4200;
    } else if (this.subtitleUntil && performance.now() > this.subtitleUntil) {
      this.subtitleEl.style.opacity = '0';
      this.subtitleUntil = 0;
    }
    if (this.spotCooldown > 0) this.spotCooldown -= 0.016;
    // 1. Contextual Press-E prompt
    const prompt = this.activePanel || this.photoMode ? null : this.world.getNearestPrompt();
    if (prompt) {
      this.interactPromptEl.style.display = 'block';
      this.interactPromptEl.textContent = document.body.classList.contains('touch-on') ? prompt.label.replace(/^Press E\b/, 'Tap') : keyed(prompt.label);
    } else {
      this.interactPromptEl.style.display = 'none';
    }

    const lift = this.activePanel || this.photoMode || this.world.isBusy() || this.world.isDrivingCar() ? null : this.world.loose.prompt(), touch = document.body.classList.contains('touch-on');
    const said = lift ? `${touch ? '' : `<b>${keyFor('pickup')}</b>`}${lift}${this.world.loose.held && !touch ? ` <b>${keyFor('punch')}</b>Throw it` : ''}` : '';
    if (said !== this.liftSaid) { this.liftSaid = said; this.liftEl.innerHTML = said; this.liftEl.style.display = said ? 'block' : 'none'; }

    this.arrest.update(this.activePanel || this.photoMode ? null : this.world.scenes?.bust.hud() ?? null, touch);

    // 2. Live City Minimap & Speedometer
    const ms = this.world.getMinimapState();
    if (ms.driving) {
      this.speedBadge.style.display = 'block';
      const cap = this.world.speedLimit(), over = ms.speedKmh > cap + SLACK, say = `${ms.speedKmh} KM/H · ${ms.carName ?? 'GT'}`, key = `${say}|${cap}|${over}`;
      if (key !== this.speedSaid) { this.speedSaid = key; this.speedBadge.innerHTML = `<i class="limit${over ? ' over' : ''}">${cap}</i>${say}`; }
    } else if (ms.afloat) {
      this.speedBadge.style.display = 'block';
      this.speedSaid = '';
      this.speedBadge.textContent = `${ms.knots} KNOTS`;
    } else {
      this.speedBadge.style.display = 'none';
    }

    const ctx = this.minimapCtx;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, 144, 144);
    if (this.heist?.map(ctx, 144)) return;
    ctx.fillStyle = '#26383a';
    ctx.fillRect(0, 0, 144, 144);

    // Map world coords centered on player (scale: 0.45 px per unit)
    const scale = 0.48;
    const toX = (wx: number) => 72 + (wx - ms.playerX) * scale;
    const toY = (wz: number) => 72 + (wz - ms.playerZ) * scale;

    // Draw Starter Blvd & Cross Ave
    ctx.fillStyle = '#93a09e';
    ctx.fillRect(toX(-450), toY(-13), 900 * scale, 26 * scale);
    ctx.fillRect(toX(-450), toY(72), 900 * scale, 16 * scale);
    for (const ax of [-55, -251, 229]) ctx.fillRect(toX(ax), toY(-300), 22 * scale, 600 * scale);
    ctx.fillStyle = '#2f8fa8';
    ctx.fillRect(toX(-1500), toY(176), 3000 * scale, 1200 * scale);
    if (ms.playerZ > -30) { // the port, the marina and the islands
      ctx.fillStyle = '#8f9295';
      ctx.fillRect(toX(QUAY.x0), toY(QUAY.z0), (QUAY.x1 - QUAY.x0) * scale, (QUAY.z1 - QUAY.z0) * scale);
      ctx.fillStyle = '#b8925f';
      ctx.fillRect(toX(-400), toY(160), 800 * scale, 16 * scale);
      ctx.fillRect(toX(68.5), toY(176), 3 * scale, 58 * scale);
      ctx.fillRect(toX(46), toY(233), 48 * scale, 3 * scale);
      for (const px of [-300, -140, 40, 290]) ctx.fillRect(toX(px - 4), toY(176), 8 * scale, 30 * scale);
      ctx.fillStyle = '#7fa35c';
      for (const o of [GULL, COVE, { x: WRECK.x - 15, z: WRECK.z + 9, r: 14 }]) { ctx.beginPath(); ctx.arc(toX(o.x), toY(o.z), o.r * scale, 0, Math.PI * 2); ctx.fill(); }
      for (const b of BUOYS) { ctx.fillStyle = b.red ? '#ff5a4a' : '#5dff9a'; ctx.fillRect(toX(b.x) - 1.5, toY(b.z) - 1.5, 3, 3); }
    }
    ctx.fillStyle = '#2f6b3a';
    ctx.fillRect(toX(-226), toY(90), 164 * scale, 70 * scale);
    ctx.fillStyle = '#7a3a3a';
    ctx.fillRect(toX(253), toY(-253), 140 * scale, 70 * scale);
    ctx.fillStyle = '#555b68';
    ctx.fillRect(toX(-393), toY(-253), 140 * scale, 70 * scale);
    ctx.fillStyle = '#d9c58f';
    ctx.fillRect(toX(253), toY(90), 140 * scale, 70 * scale);
    ctx.fillStyle = '#3b4f50';
    for (const b of this.world.getBlockRects()) {
      const bx = toX(b.x - b.w / 2);
      const by = toY(b.z - b.d / 2);
      if (bx > -40 && bx < 184 && by > -40 && by < 184) ctx.fillRect(bx, by, b.w * scale, b.d * scale);
    }
    for (const b of this.world.getMegaRects()) {
      const bx = toX(b.x - b.w / 2);
      const by = toY(b.z - b.d / 2);
      if (bx < -90 || bx > 234 || by < -90 || by > 234) continue;
      ctx.fillStyle = DISTRICT_COLOR[b.district as keyof typeof DISTRICT_COLOR] ?? '#1a2538';
      ctx.fillRect(bx, by, b.w * scale, b.d * scale);
    }
    if (ms.playerZ < LAND_Z + 200) { // open country: ground, highways and runways
      for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
        const wx = ms.playerX + (i - 3.5) * 37.5, wz = ms.playerZ + (j - 3.5) * 37.5, c = climate(wx, wz);
        if (wz > LAND_Z) continue;
        ctx.fillStyle = c.desert > 0.5 ? '#6b4a30' : c.snow > 0.5 ? '#5d6b7a' : '#22442c';
        ctx.fillRect(i * 18, j * 18, 18.5, 18.5);
      }
      ctx.fillStyle = '#8a8f98';
      for (const s of STRIPS) ctx.fillRect(toX(s.x0), toY(s.z - s.w / 2), (s.x1 - s.x0) * scale, s.w * scale);
      ctx.strokeStyle = '#d6c9a0';
      ctx.lineWidth = 4;
      for (const r of ROADS) {
        ctx.beginPath();
        r.path.forEach((p, i) => (i ? ctx.lineTo(toX(p.x), toY(p.z)) : ctx.moveTo(toX(p.x), toY(p.z))));
        ctx.stroke();
      }
    }
    if (ms.planeX !== undefined && ms.planeZ !== undefined && !ms.flying) {
      ctx.fillStyle = '#7fd4ff';
      ctx.beginPath();
      ctx.arc(toX(ms.planeX), toY(ms.planeZ), 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#243044';
    // Draw Central Plaza & Fountain
    ctx.fillStyle = '#5c7270';
    ctx.fillRect(toX(-50), toY(-76), 116 * scale, 64 * scale);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(toX(-8), toY(-28), 5, 0, Math.PI * 2);
    ctx.fill();

    // Draw Hero Car blip (gold square)
    if (ms.boatX !== undefined && ms.boatZ !== undefined && !ms.afloat) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(toX(ms.boatX), toY(ms.boatZ), 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!ms.driving) {
      ctx.fillStyle = '#f5b942';
      ctx.fillRect(toX(ms.carX) - 3, toY(ms.carZ) - 3, 6, 6);
    }

    // Road works: orange, with a dark edge
    for (const q of this.store.roads.sites) if (q) { const x = toX(q.x), y = toY(q.z); if (x < 3 || x > 141 || y < 3 || y > 141) continue; ctx.fillStyle = '#ff8a1f'; ctx.strokeStyle = '#1b1208'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x, y - 4.4); ctx.lineTo(x + 4.4, y + 3.4); ctx.lineTo(x - 4.4, y + 3.4); ctx.closePath(); ctx.fill(); ctx.stroke(); }

    // Draw Player Arrow at center
    if (ms.gpsX !== undefined && ms.gpsZ !== undefined) {
      const gx = Math.max(6, Math.min(138, toX(ms.gpsX)));
      const gy = Math.max(6, Math.min(138, toY(ms.gpsZ)));
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(gx, gy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    if (ms.objX !== undefined && ms.objZ !== undefined) {
      const ox = Math.max(6, Math.min(138, toX(ms.objX)));
      const oy = Math.max(6, Math.min(138, toY(ms.objZ)));
      ctx.fillStyle = '#38e8ff';
      ctx.beginPath();
      ctx.arc(ox, oy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    {
      const w = this.world.crime.wanted;
      if (w.searching) {
        const l = this.world.crime.last;
        ctx.fillStyle = 'rgba(70,120,255,0.22)';
        ctx.beginPath();
        ctx.arc(toX(l.x), toY(l.z), w.radius * scale, 0, Math.PI * 2);
        ctx.fill();
      }
      const flash = Math.floor(performance.now() / 250) % 2 === 0;
      for (const b of [...this.world.crime.blips(), ...(this.world.hunters.on || this.world.crime.wary ? this.world.hunters.places().map((q) => ({ ...q, kind: 'agent' as const })) : [])]) {
        const bx = Math.max(4, Math.min(140, toX(b.x)));
        const by = Math.max(4, Math.min(140, toY(b.z)));
        ctx.fillStyle = b.kind === 'agent' ? '#f4f6fa' : b.kind === 'thug' ? '#ff5a4a' : flash ? '#ff3344' : '#4f86ff';
        ctx.beginPath();
        ctx.arc(bx, by, b.kind !== 'cop' ? 2.6 : 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.save();
    ctx.translate(72, 72);
    ctx.rotate(-ms.playerYaw + Math.PI);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#10201f';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5.4, 5.6);
    ctx.lineTo(0, 2.8);
    ctx.lineTo(-5.4, 5.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private bindHotkeys(): void {
    window.addEventListener('keydown', (e) => {
      if (document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement) return;
      if (e.code === 'Tab') {
        e.preventDefault();
        this.togglePanel('Stocks');
      } else if (e.code === 'KeyB') {
        this.toggleMenu();
      } else if (e.code === 'KeyM') {
        this.togglePanel('Phone');
      } else if (e.code === 'KeyC') {
        this.togglePanel('City');
      } else if (e.code === 'KeyU') {
        if (this.store.crime.contact) this.togglePanel('Underworld');
      } else if (e.code === 'KeyI') {
        this.togglePanel('Bag');
      } else if (e.code === 'KeyL') {
        this.togglePanel('Law');
      } else if (e.code === 'KeyJ') {
        this.togglePanel('Journal');
      } else if (e.code === 'KeyG') {
        this.togglePanel('GPS');
      } else if (e.code === 'KeyE') {
        this.triggerWorldInteract();
      } else if (e.code === 'KeyY') {
        const q = this.world.isBusy() || this.activePanel ? null : this.world.talkPrompt();
        if (q) this.triggerWorldInteract(q);
      } else if (e.code === 'KeyP') {
        this.togglePhotoMode();
      } else if (e.code === 'KeyV') {
        this.changeView();
      } else if (e.code === 'KeyR' && this.world.isDrivingCar() && !this.world.guns.gun) { // with a gun out of the window, R reloads
        this.onRadio?.();
      } else if (e.code === 'F8') {
        e.preventDefault();
        this.cycleShot();
      }
    });
  }

  /** The next camera, and how to fine-tune it. */
  public changeView(): void {
    const name = this.world.nextView();
    this.store.toast(`Camera: ${name}`, document.body.classList.contains('touch-on') ? 'Pinch to move it closer or further. More under Pause.' : 'Scroll to move it closer or further. More under Esc, Camera.', 'info');
  }

  public triggerInteract(): void {
    this.triggerWorldInteract();
  }

  public openQuickMenu(): void {
    this.toggleMenu();
  }

  private cycleQuality(): void {
    this.qualityIdx = (this.qualityIdx + 1) % this.qualityLevels.length;
    const q = this.qualityLevels[this.qualityIdx];
    this.gfxBtn.textContent = `GFX: ${q}`;
    this.world.setQuality(q);
  }

  private cycleShot(): void {
    const shot = this.world.cycleReferenceShot();
    if (shot) {
      this.shotBtn.textContent = `Cam: ${shot.id} (F8)`;
      if (shot.clockOverride !== undefined) {
        this.store.clockTime = shot.clockOverride;
      }
    } else {
      this.shotBtn.textContent = 'Cam: Free (F8)';
    }
  }

  private togglePhotoMode(): void {
    this.photoMode = !this.photoMode;
    this.hudWrapper.style.display = this.photoMode ? 'none' : 'block';
    this.photoBar.style.display = this.photoMode ? 'flex' : 'none';
  }

  public civic: CivicUI | null = null;
  public port: PortUI | null = null;
  public shady: ShadyUI | null = null;
  under: UnderUI | null = null;
  agency: AgencyUI | null = null;
  public fly: FlyUI | null = null;
  heist: HeistUI | null = null;
  bag: BagUI | null = null;
  custody: CustodyUI | null = null;
  /** Open the planning board. */
  public openHeists(): void { this.openUnder('heists'); }
  public company: CompanyUI | null = null;
  public get showing(): PanelTab { return this.activePanel; }
  public open(tab: 'Port' | 'Journal' | 'Businesses' | 'Employees' | 'Bag' | 'Law'): void { if (this.activePanel !== tab) this.togglePanel(tab); }
  public openUnder(tab: UnderTab): void { if (this.under) this.under.tab = tab; if (this.activePanel !== 'Underworld') this.togglePanel('Underworld'); else this.renderPanel(); }
  public close(): void { if (this.activePanel && !this.scene) this.togglePanel(null); }
  public redraw(): void { if (this.activePanel && !this.scene) this.renderPanel(); }
  public openCity(tab: 'city' | 'election' | 'office'): void {
    if (this.civic) this.civic.tab = tab;
    if (this.activePanel !== 'City') this.togglePanel('City');
    else this.renderPanel();
  }

  // ---------- Scripted scenes (interrogation, court) ----------
  private scene: SceneNode | null = null;

  public showScene(n: SceneNode | null): void {
    this.scene = n;
    this.dlg = null;
    this.activePanel = n ? 'Dialogue' : null;
    this.world.setFrozen(!!n);
    document.body.classList.toggle('in-scene', !!n);
    this.updateDockHighlight();
    this.renderPanel();
  }

  public busy(): boolean {
    return this.activePanel !== null || this.scene !== null || this.photoMode;
  }

  /** Esc: returns true if it closed something. */
  public closePanels(): boolean {
    if (this.scene || this.dlg?.locked) return true;
    if (this.photoMode) { this.togglePhotoMode(); return true; }
    if (!this.activePanel) return false;
    this.togglePanel(null);
    return true;
  }

  public get hud(): HTMLElement {
    return this.hudWrapper;
  }
  public get qualityName(): string {
    return this.qualityLevels[this.qualityIdx];
  }
  public pickQuality(): void {
    this.cycleQuality();
  }

  private togglePanel(tab: PanelTab): void {
    if (this.scene || this.dlg?.locked) return; // no walking out of an arrest through the menu
    const no = tab && this.activePanel !== tab ? this.under?.inside.barred(tab) : null;
    if (no) { this.toggleMenu(false); if (no[0]) { playSfx('error'); this.store.toast(no[0], no[1], 'warning'); } return; }
    if (tab) this.world.unlockPointer();
    this.activePanel = this.activePanel === tab ? null : tab;
    if (this.activePanel !== 'Dialogue') this.dlg = null;
    this.world.setFrozen(this.activePanel === 'Dialogue' || this.activePanel === 'Venue');
    if (this.activePanel !== 'Stocks') this.selectedTicker = null;
    if (this.activePanel === 'Phone') this.store.openThread(this.chatWith);
    this.updateDockHighlight();
    this.renderPanel();
  }

  private updateDockHighlight(): void {
    for (const [id, btn] of this.dockBtns.entries()) {
      btn.classList.toggle('active', id === this.activePanel);
    }
  }

  public updateClockDisplay(): void {
    const ct = ((this.store.clockTime % 24) + 24) % 24;
    const hrs = Math.floor(ct);
    const mins = Math.floor((ct - hrs) * 60);
    const day = this.store.life.day ?? 0, when = feastOn(day)?.name ?? seasonOf(day).name;
    const clockStr = `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
    if (this.store.activeEvent) {
      const pct = Math.round((this.store.activeEvent.multiplier - 1) * 100);
      const sign = pct >= 0 ? '+' : '';
      this.worldPill.innerHTML = `<b>${clockStr}<i>${when}</i></b><span>${this.store.activeEvent.name} ${sign}${pct}%</span>`;
    } else {
      this.worldPill.innerHTML = `<b>${clockStr}<i>${when}</i></b><span>${dateWord(day)}</span>`;
    }
  }

  public refresh(reason: StoreUpdateReason = 'action'): void {
    const m = this.store.getMetrics();
    this.hudCash.textContent = formatCurrency(this.store.state.cash);
    this.hudProfit.textContent = formatRate(m.profitPerSec);
    this.hudProfit.style.color = m.profitPerSec > 0 ? '#10b981' : m.profitPerSec < 0 ? '#ef4444' : '#38bdf8';
    this.hudNetWorth.textContent = formatCurrency(m.netWorth);
    this.hudRank.textContent = m.rankName;
    this.updateClockDisplay();
    this.updateVitals();
    if (this.wxBtn) this.wxBtn.textContent = `Weather: ${this.wxLabel()}`;

    // Never wipe/rebuild open modals on 1-second economy ticks (stops dropdown snap-shut & scroll reset glitches!)
    const uw = this.dockBtns.get('Underworld');
    if (uw) uw.style.display = this.store.crime.contact ? '' : 'none'; // nobody has told you about it yet
    const gs = this.dockBtns.get('Agency');
    if (gs) gs.style.display = this.store.crime.agency?.inside ? '' : 'none';
    if (reason === 'tick') return;
    if (reason === 'market') {
      if (this.activePanel === 'Stocks' && document.activeElement?.id !== 'asx-budget-input') {
        this.renderPanel();
      }
      return;
    }

    const focusedBudget = document.activeElement?.id === 'asx-budget-input' || document.activeElement?.id === 'gps-search' || document.activeElement?.id === 'co-name' || document.activeElement?.id === 'co-trade';
    if (this.activePanel && !focusedBudget) {
      this.renderPanel();
    }
  }

  private showToast(t: ToastMessage): void {
    const el = document.createElement('div');
    el.className = `toast ${t.kind}`;
    el.innerHTML = `<div class="toast-title">${t.title}</div><div class="toast-msg">${keyed(t.message)}</div>`;
    this.toastStack.appendChild(el);
    setTimeout(() => el.remove(), 4200);
  }

  private lastPanel: PanelTab = null;
  private renderPanel(): void {
    const prevScroll = this.lastPanel === this.activePanel ? this.modalHost.querySelector('.panel-body')?.scrollTop ?? 0 : 0; // a new page starts at its top
    this.modalHost.innerHTML = '';
    if (!this.activePanel) { this.lastPanel = null; return; }

    const modal = document.createElement('div');
    modal.className = 'panel-modal interactive' + (this.activePanel === 'Dialogue' ? ' talk' : '');

    const titles: Record<Exclude<PanelTab, null>, string> = {
      Phone: 'Messages',
      GPS: 'GPS Navigation',
      Stocks: 'AVERON Stock Exchange (ASX)',
      Businesses: 'Your companies',
      Employees: 'Workforce & Operational Staffing',
      Careers: 'Careers & Side Hustles',
      City: 'The Republic of AVERON',
      Metro: 'AVERON Metro',
      Port: 'Port of Averon',
      Journal: 'Your Journal',
      Bag: 'What you carry',
      Law: 'You and the law',
      Underworld: 'The Underworld',
      Agency: 'The Global Secret Agency',
      BankHousing: 'AVERON Bank & Real Estate',
      Relationships: 'AVERON Citizens & Relationships',
      Save: 'Save Profile & Backup',
      Venue: VENUES.find((v) => v.id === this.activeVenueId)?.name ?? 'Venue',
      Dialogue: this.dlg ? (this.dlg.tree[this.dlg.node]?.speaker ?? 'Conversation') : this.scene?.speaker ?? 'Conversation',
    };

    if (this.lastPanel === this.activePanel) modal.style.animation = 'none'; // only animate when it opens
    this.lastPanel = this.activePanel;
    const header = document.createElement('div');
    header.className = 'panel-header';
    header.innerHTML = `<div class="panel-title">${titles[this.activePanel]}</div>`;
    const closeBtn = document.createElement('button');
    closeBtn.className = 'btn dark';
    closeBtn.textContent = 'Close (Esc)';
    closeBtn.onclick = () => this.togglePanel(null);
    if (this.dlg?.locked || this.scene) closeBtn.style.display = 'none';
    header.appendChild(closeBtn);

    const body = document.createElement('div');
    body.className = 'panel-body';

    if (this.activePanel === 'Phone') this.renderPhone(body);
    else if (this.activePanel === 'GPS') this.renderGps(body);
    else if (this.activePanel === 'Stocks') this.renderStocks(body);
    else if (this.activePanel === 'Businesses') this.company?.render(body);
    else if (this.activePanel === 'Employees') this.renderEmployees(body);
    else if (this.activePanel === 'Careers') this.renderCareers(body);
    else if (this.activePanel === 'City') this.civic?.render(body);
    else if (this.activePanel === 'Metro') this.civic?.renderMetro(body);
    else if (this.activePanel === 'Underworld') this.under?.render(body);
    else if (this.activePanel === 'Agency') this.agency?.render(body);
    else if (this.activePanel === 'Bag') this.bag?.render(body);
    else if (this.activePanel === 'Law') this.custody?.render(body);
    else if (this.activePanel === 'Port') this.port?.render(body);
    else if (this.activePanel === 'Journal') this.port?.renderJournal(body);
    else if (this.activePanel === 'BankHousing') this.renderBankHousing(body);
    else if (this.activePanel === 'Relationships') this.renderRelationships(body);
    else if (this.activePanel === 'Save') this.renderSave(body);
    else if (this.activePanel === 'Venue') this.renderVenue(body);
    else if (this.activePanel === 'Dialogue') this.renderDialogue(body);

    modal.append(header, body);
    this.modalHost.appendChild(modal);
    if (prevScroll > 0) body.scrollTop = prevScroll;
  }

  private renderPhone(body: HTMLElement): void {
    const wrap = document.createElement('div');
    wrap.className = 'chat-wrap';
    const list = document.createElement('div');
    list.className = 'chat-contacts';
    for (const c of CONTACTS) {
      const b = document.createElement('button');
      b.className = `chat-contact${c.id === this.chatWith ? ' active' : ''}`;
      const unread = this.store.getUnread(c.id);
      b.innerHTML = `<span class="chat-dot" style="background:${c.color}"></span><span><b>${c.name}</b><br/><small>${c.role}</small></span>${unread ? `<i class="chat-badge">${unread}</i>` : ''}`;
      b.onclick = () => {
        this.chatWith = c.id;
        this.store.openThread(c.id);
        this.renderPanel();
      };
      list.appendChild(b);
    }
    const contact = CONTACTS.find((c) => c.id === this.chatWith) ?? CONTACTS[0];
    this.store.openThread(contact.id);
    const pane = document.createElement('div');
    pane.className = 'chat-pane';
    const head = document.createElement('div');
    head.className = 'chat-head';
    head.innerHTML = `<b style="color:${contact.color}">${contact.name}</b> <small>${contact.role} · ${contact.hint}</small>`;
    const thread = document.createElement('div');
    thread.className = 'chat-thread';
    thread.id = 'chat-thread';
    for (const m of this.store.getThread(contact.id)) {
      const row = document.createElement('div');
      row.className = `chat-msg ${m.from}`;
      row.textContent = m.text;
      thread.appendChild(row);
    }
    const work = (this.store.life.pendingWork ?? []).filter((w) => w.contact === contact.id);
    for (const w of work) {
      const row = document.createElement('div');
      row.className = 'chat-status';
      const left = Math.max(0, Math.ceil((w.endsAt - Date.now()) / 1000));
      row.textContent = w.kind === 'repair' ? `Dave is repairing your car... ${left}s` : w.kind === 'reno' ? `Renovation under way... ${left}s` : `Cab arriving... ${left}s`;
      thread.appendChild(row);
    }
    const chips = document.createElement('div');
    chips.className = 'chat-chips';
    const send = (text: string) => {
      this.msgDraft = '';
      this.store.sendText(contact.id, text);
    };
    const st = this.store.life.textState?.[contact.id];
    const quick = st ? ['Yes', 'No', ...contact.chips.slice(0, 1)] : contact.chips;
    for (const q of quick) {
      const b = document.createElement('button');
      b.className = 'chat-chip';
      b.textContent = q;
      b.onclick = () => send(q);
      chips.appendChild(b);
    }
    const form = document.createElement('form');
    form.className = 'chat-form';
    const input = document.createElement('input');
    input.id = 'msg-input';
    input.placeholder = `Text ${contact.name.split(' ')[0]}...`;
    input.maxLength = 240;
    input.value = this.msgDraft;
    input.autocomplete = 'off';
    input.oninput = () => (this.msgDraft = input.value);
    input.onkeydown = (ev) => {
      if (ev.key === 'Escape') {
        input.blur();
        this.togglePanel(null);
      }
    };
    const go = document.createElement('button');
    go.className = 'btn emerald';
    go.type = 'submit';
    go.textContent = 'Send';
    form.append(input, go);
    form.onsubmit = (ev) => {
      ev.preventDefault();
      if (input.value.trim()) send(input.value);
    };
    pane.append(head, thread, chips, form);
    wrap.append(list, pane);
    body.appendChild(wrap);
    const wasFocused = this.msgFocus;
    requestAnimationFrame(() => {
      thread.scrollTop = thread.scrollHeight;
      if (wasFocused) input.focus();
    });
    input.onfocus = () => (this.msgFocus = true);
    input.onblur = () => (this.msgFocus = false);
    void HOME_UPGRADES;
  }
  private msgFocus = true;

  private renderGps(body: HTMLElement): void {
    const places = this.store.getPlaces();
    const ms = this.world.getMinimapState();
    const cur = this.world.getGps();
    const top = document.createElement('div');
    top.className = 'card';
    top.innerHTML = `<div style="font-size:14px;font-weight:800;color:#facc15;margin-bottom:6px">GPS Navigation</div><div style="font-size:12px;color:#94a3b8">${cur ? `Heading to <b style="color:#facc15">${cur.label}</b>.` : 'Pick a place. A yellow beam, a route line and a compass arrow will guide you.'} The line goes in a straight path, so use the roads when you drive.</div>`;
    const search = document.createElement('input');
    search.id = 'gps-search';
    search.placeholder = 'Search places...';
    search.value = this.gpsQuery;
    search.style.cssText = 'width:100%;margin-top:8px;padding:8px 10px;border-radius:8px;border:1px solid #334155;background:#0b1220;color:#e2e8f0;';
    search.oninput = () => {
      this.gpsQuery = search.value;
      this.renderPanel();
    };
    top.appendChild(search);
    if (cur) {
      const clr = document.createElement('button');
      clr.className = 'btn dark';
      clr.style.marginTop = '8px';
      clr.textContent = 'Cancel navigation';
      clr.onclick = () => {
        this.world.setGps(null);
        this.renderPanel();
      };
      top.appendChild(clr);
    }
    body.appendChild(top);
    const q = this.gpsQuery.trim().toLowerCase();
    const kinds = ['Homes', 'Venues', 'Harbour', 'Landmarks', 'Work', 'People', 'Transport', 'Out of town', 'Districts'] as const;
    for (const k of kinds) {
      const rows = places.filter((p) => p.kind === k && (!q || p.name.toLowerCase().includes(q)));
      if (!rows.length) continue;
      rows.sort((a, b) => Math.hypot(a.x - ms.playerX, a.z - ms.playerZ) - Math.hypot(b.x - ms.playerX, b.z - ms.playerZ));
      if (k === 'Districts' && rows.length > 30) rows.length = 30;
      const card = document.createElement('div');
      card.className = 'card';
      card.innerHTML = `<div style="font-size:12px;font-weight:800;color:#38bdf8;margin-bottom:6px">${k === 'Districts' ? (q ? 'CITY BLOCKS' : 'NEAREST CITY BLOCKS (search for any of 540+)') : k.toUpperCase()}</div>`;
      for (const p of rows) {
        const dist = Math.round(Math.hypot(p.x - ms.playerX, p.z - ms.playerZ));
        const row = document.createElement('div');
        row.className = 'card-row';
        row.style.marginBottom = '4px';
        row.innerHTML = `<div style="font-size:12.5px">${p.name}<br/><small style="color:#94a3b8">${dist} m away</small></div>`;
        const b = document.createElement('button');
        b.className = 'btn gold';
        b.textContent = 'Navigate';
        b.onclick = () => {
          this.world.setGps({ x: p.x, z: p.z, label: p.name });
          this.store.toast('GPS', `Navigating to ${p.name}.`, 'info');
          this.togglePanel(null);
        };
        row.appendChild(b);
        card.appendChild(row);
      }
      body.appendChild(card);
    }
  }

  /** GPS chip: destination, distance, compass arrow. Auto-clears on arrival. */
  public updateGpsHud(): void {
    const g = this.world.getGps();
    if (!g) {
      if (this.gpsEl.style.display !== 'none') this.gpsEl.style.display = 'none';
      return;
    }
    const ms = this.world.getMinimapState();
    const dx = g.x - ms.playerX;
    const dz = g.z - ms.playerZ;
    const dist = Math.hypot(dx, dz);
    if (dist < 7) {
      this.world.setGps(null);
      this.store.toast('GPS', `You have arrived at ${g.label}.`, 'success');
      this.gpsEl.style.display = 'none';
      return;
    }
    const v = this.world.getViewDir();
    const arrow = -(Math.atan2(dx, dz) - Math.atan2(v.x, v.z)) - Math.PI / 2;
    const key = `${g.label}${Math.round(dist / 3)}${Math.round(arrow * 8)}`;
    if (key === this.gpsKey) return;
    this.gpsKey = key;
    this.gpsEl.style.display = 'flex';
    this.gpsEl.innerHTML = `<div class="gps-arrow" style="transform:rotate(${arrow}rad)">&#10148;</div><div><div class="gps-name">${g.label}</div><div class="gps-sub">${Math.round(dist)} m</div></div><button class="gps-x">x</button>`;
    (this.gpsEl.querySelector('.gps-x') as HTMLButtonElement).onclick = () => this.world.setGps(null);
  }

  public updateMessageBadge(): void {
    const n = this.store.getUnreadTotal();
    this.msgBtn.textContent = n > 0 ? `Messages (M) · ${n} new` : 'Messages (M)';
    this.msgBtn.classList.toggle('primary', n > 0);
  }

  private renderStocks(body: HTMLElement): void {
    const st = this.store.state;
    const portVal = this.store.getPortfolioValue();
    const buyingPower = st.cash + st.bankBalance;

    const sum = document.createElement('div');
    sum.className = 'card';
    sum.innerHTML = `
      <div class="card-row">
        <div>
          <div style="font-size:15px;font-weight:800;color:#f5b942">ASX Portfolio: ${formatCurrency(portVal)}</div>
          <div style="font-size:12px;color:#38bdf8;margin-top:2px">Buying Power: ${formatCurrency(buyingPower)} (Cash ${formatCurrency(st.cash)} + Bank ${formatCurrency(st.bankBalance)})</div>
        </div>
        <div style="text-align:right;font-size:11px;color:#94a3b8">
          Realized P&L: <strong style="color:${st.stockPortfolio.realizedPnL >= 0 ? '#10b981' : '#ef4444'}">${formatCurrency(st.stockPortfolio.realizedPnL)}</strong><br/>
          Dividends: <strong style="color:#10b981">${formatCurrency(st.stockPortfolio.totalDividendsEarned)}</strong> · 0.5% fee
        </div>
      </div>
    `;
    body.appendChild(sum);

    if (this.selectedTicker) {
      const def = STOCKS.find((s) => s.ticker === this.selectedTicker);
      const rt = this.store.stocks[this.selectedTicker];
      if (def && rt) {
        const back = document.createElement('button');
        back.className = 'btn dark';
        back.textContent = '< All 10 ASX Stocks';
        back.style.alignSelf = 'flex-start';
        back.onclick = () => {
          this.selectedTicker = null;
          this.renderPanel();
        };
        body.appendChild(back);

        const pos = st.stockPortfolio.positions[def.ticker];
        const owned = pos?.shares ?? 0;
        const avgCost = pos?.avgCost ?? 0;
        const chgPct = rt.openPrice > 0 ? ((rt.price - rt.openPrice) / rt.openPrice) * 100 : 0;
        const unrealized = owned > 0 ? (rt.price - avgCost) * owned : 0;

        const det = document.createElement('div');
        det.className = 'card';
        det.innerHTML = `
          <div class="card-row">
            <div>
              <div style="font-size:17px;font-weight:800;color:${chgPct >= 0 ? '#10b981' : '#ef4444'}">${def.ticker} — $${rt.price.toFixed(2)} (${chgPct >= 0 ? '+' : ''}${chgPct.toFixed(1)}%)</div>
              <div style="font-size:11px;color:#94a3b8">${def.name} · ${def.sector} · Risk: ${def.riskLabel} · Div: ${def.dividendYieldPct.toFixed(2)}%</div>
            </div>
            <div style="text-align:right;font-size:12px;font-weight:700;color:${owned > 0 ? (unrealized >= 0 ? '#10b981' : '#ef4444') : '#e2e8f0'}">
              Owned: ${owned} sh ${owned > 0 ? `(Avg $${avgCost.toFixed(2)})` : ''}<br/>
              ${owned > 0 ? `Unrealized P&L: ${unrealized >= 0 ? '+' : '-'}$${Math.abs(unrealized).toFixed(2)}` : `Vol: ${rt.volume.toLocaleString()}`}
            </div>
          </div>
          <div class="sparkline" id="spark-host"></div>
          <div style="font-size:11px;color:#38bdf8;margin-bottom:4px">Qtr Rev: $${rt.lastRevenueM}M · Profit: $${rt.lastProfitM}M · Debt: $${def.baseDebtM}M · Mgmt: ${def.managementRating}/10</div>
          <div style="font-size:11px;color:#94a3b8;margin-bottom:10px">${rt.lastEarningsText}</div>
        `;

        // Render 30-point sparkline
        const spark = det.querySelector('#spark-host')!;
        const minP = Math.min(...rt.history);
        const maxP = Math.max(...rt.history);
        const span = Math.max(0.01, maxP - minP);
        for (const p of rt.history) {
          const bar = document.createElement('div');
          bar.className = 'spark-bar';
          bar.style.height = `${Math.max(12, Math.round(((p - minP) / span) * 100))}%`;
          bar.style.background = chgPct >= 0 ? '#10b981' : '#ef4444';
          spark.appendChild(bar);
        }

        // Quick Market Trade Row
        const tradeRow = document.createElement('div');
        tradeRow.className = 'card-row';
        tradeRow.style.marginBottom = '10px';
        const makeBtn = (label: string, cls: string, fn: () => void) => {
          const b = document.createElement('button');
          b.className = `btn ${cls}`;
          b.style.flex = '1';
          b.textContent = label;
          b.onclick = fn;
          return b;
        };
        tradeRow.append(
          makeBtn('Buy 1', 'emerald', () => this.store.buyStock(def.ticker, 1)),
          makeBtn('Buy 10', '', () => this.store.buyStock(def.ticker, 10)),
          makeBtn('Sell 1', 'gold', () => this.store.sellStock(def.ticker, 1)),
          makeBtn(owned > 0 ? `Sell All (${owned})` : 'Sell 10', 'danger', () => this.store.sellStock(def.ticker, owned > 0 ? owned : 10))
        );
        det.appendChild(tradeRow);

        // Custom Dollar Budget Row (with live max-shares & remainder preview!)
        const budgetWrap = document.createElement('div');
        budgetWrap.style.cssText = 'padding:10px;border-radius:10px;background:rgba(8,14,28,0.85);border:1px solid rgba(56,189,248,0.28);margin-bottom:10px;';
        const bRow = document.createElement('div');
        bRow.style.cssText = 'display:flex;gap:8px;align-items:center;';
        const input = document.createElement('input');
        input.id = 'asx-budget-input';
        input.className = 'text-input';
        input.style.flex = '1';
        input.placeholder = 'Enter custom $ amount (e.g. 500)';
        input.value = this.savedBudgetText;

        const buyDollarBtn = document.createElement('button');
        buyDollarBtn.className = 'btn emerald';
        buyDollarBtn.textContent = 'Buy Max for $';

        const preview = document.createElement('div');
        preview.style.cssText = 'font-size:11px;margin-top:6px;font-weight:700;';

        const updatePreview = () => {
          this.savedBudgetText = input.value;
          const amt = Number(input.value.replace(/[$,\s]/g, ''));
          if (!Number.isFinite(amt) || amt <= 0) {
            preview.style.color = '#94a3b8';
            preview.textContent = 'Enter a $ budget to see exact shares bought & leftover remainder.';
            return;
          }
          const calc = computeMaxSharesForBudget(rt.price, amt);
          if (calc.shares <= 0) {
            const one = computeBuyTotal(rt.price, 1).total;
            preview.style.color = '#ef4444';
            preview.textContent = `Needs at least $${one.toFixed(2)} for 1 share · Remainder: $${amt.toFixed(2)}`;
          } else {
            preview.style.color = '#10b981';
            preview.textContent = `Buys ${calc.shares} shares ($${calc.totalCost.toFixed(2)} incl. $${calc.fee.toFixed(2)} fee) · Remainder: $${calc.remainder.toFixed(2)}`;
          }
        };
        input.addEventListener('input', updatePreview);
        updatePreview();

        buyDollarBtn.onclick = () => {
          const amt = Number(input.value.replace(/[$,\s]/g, ''));
          const res = this.store.buyStockByBudget(def.ticker, amt);
          this.lastBudgetMsg = res.message;
          this.renderPanel();
        };

        bRow.append(input, buyDollarBtn);
        budgetWrap.append(bRow, preview);
        if (this.lastBudgetMsg) {
          const last = document.createElement('div');
          last.style.cssText = 'font-size:11px;color:#f5b942;margin-top:4px;font-weight:700;';
          last.textContent = this.lastBudgetMsg;
          budgetWrap.appendChild(last);
        }
        det.appendChild(budgetWrap);

        // Quick Limit Buy (-5%) & Limit Sell (+5%)
        const dip = Math.round(rt.price * 0.95 * 100) / 100;
        const gain = Math.round(rt.price * 1.05 * 100) / 100;
        const limRow = document.createElement('div');
        limRow.className = 'card-row';
        limRow.append(
          makeBtn(`Limit Buy 5 @ $${dip.toFixed(2)}`, 'dark', () => this.store.placeLimitOrder(def.ticker, 'buy', 5, dip)),
          makeBtn(`Limit Sell 5 @ $${gain.toFixed(2)}`, 'dark', () => this.store.placeLimitOrder(def.ticker, 'sell', 5, gain))
        );
        det.appendChild(limRow);
        body.appendChild(det);

        // Open Limit Orders for this ticker
        const openOrds = st.stockPortfolio.limitOrders.filter((o) => o.ticker === def.ticker);
        for (const ord of openOrds) {
          const oc = document.createElement('div');
          oc.className = 'card card-row';
          oc.innerHTML = `<span style="font-size:12px;font-weight:700;color:${ord.side === 'buy' ? '#10b981' : '#f5b942'}">LIMIT ${ord.side.toUpperCase()} ${ord.shares} ${ord.ticker} @ $${ord.targetPrice.toFixed(2)}</span>`;
          const cb = document.createElement('button');
          cb.className = 'btn danger';
          cb.textContent = 'Cancel';
          cb.onclick = () => this.store.cancelLimitOrder(ord.id);
          oc.appendChild(cb);
          body.appendChild(oc);
        }
        return;
      }
    }

    // All 10 ASX Stocks List
    for (const def of STOCKS) {
      const rt = this.store.stocks[def.ticker];
      const owned = st.stockPortfolio.positions[def.ticker]?.shares ?? 0;
      const chgPct = rt.openPrice > 0 ? ((rt.price - rt.openPrice) / rt.openPrice) * 100 : 0;

      const row = document.createElement('div');
      row.className = 'card card-row';
      row.innerHTML = `
        <div>
          <div style="font-size:13px;font-weight:800">${def.ticker} · <span style="color:#94a3b8;font-weight:600">${def.sector}</span></div>
          <div style="font-size:11px;color:#94a3b8">${def.name} · Owned: <strong style="color:#fff">${owned}</strong></div>
        </div>
        <div style="display:flex;align-items:center;gap:12px">
          <div style="text-align:right;font-weight:800;font-size:13px;color:${chgPct >= 0 ? '#10b981' : '#ef4444'}">$${rt.price.toFixed(2)} (${chgPct >= 0 ? '+' : ''}${chgPct.toFixed(1)}%)</div>
        </div>
      `;
      const btn = document.createElement('button');
      btn.className = 'btn';
      btn.textContent = 'Trade';
      btn.onclick = () => {
        this.selectedTicker = def.ticker;
        this.lastBudgetMsg = '';
        this.renderPanel();
      };
      row.lastElementChild!.appendChild(btn);
      body.appendChild(row);
    }
  }

  private renderEmployees(body: HTMLElement): void {
    const info = document.createElement('div');
    info.className = 'card';
    info.innerHTML = `<div style="font-size:12px;color:#94a3b8"><strong style="color:#f5b942">Operational Staffing Rule:</strong> Managers (+12% bonus with &gt;= 2 operational staff) <strong>cannot</strong> replace Cashiers, Chefs, or Engineers. Assign every hired worker to an owned business!</div>`;
    body.appendChild(info);

    // Current Hired Staff
    if (this.store.state.employees.length > 0) {
      const ownedList = Object.keys(this.store.state.businesses);
      for (const emp of this.store.state.employees) {
        const sal = getEffectiveSalary(emp.roleId, emp.skillLevel);
        const row = document.createElement('div');
        row.className = 'card card-row';
        row.innerHTML = `<div><div style="font-size:13px;font-weight:700">${emp.name}</div><div style="font-size:11px;color:#94a3b8">Wage: $${sal.toFixed(1)}/s · Assigned: <strong style="color:#38bdf8">${emp.businessId ? this.store.bizName(emp.businessId) : 'Unassigned'}</strong></div></div>`;
        const ctrl = document.createElement('div');
        ctrl.style.cssText = 'display:flex;gap:6px;align-items:center;';
        const sel = document.createElement('select');
        sel.className = 'text-input';
        const optNone = document.createElement('option');
        optNone.value = '';
        optNone.textContent = 'Unassigned';
        sel.appendChild(optNone);
        for (const bId of ownedList) {
          const bDef = defOf(bId);
          const opt = document.createElement('option');
          opt.value = bId;
          opt.textContent = this.store.bizName(bId);
          if (emp.businessId === bId) opt.selected = true;
          sel.appendChild(opt);
        }
        sel.onchange = () => this.store.assignEmployee(emp.uid, sel.value || null);
        const fire = document.createElement('button');
        fire.className = 'btn danger';
        fire.textContent = 'Release';
        fire.onclick = () => this.store.fireEmployee(emp.uid);
        ctrl.append(sel, fire);
        row.appendChild(ctrl);
        body.appendChild(row);
      }
    }

    // Hireable Roles
    for (const role of EMPLOYEE_ROLES) {
      const row = document.createElement('div');
      row.className = 'card card-row';
      row.innerHTML = `
        <div>
          <div style="font-size:13px;font-weight:800">${role.title}</div>
          <div style="font-size:11px;color:#94a3b8">${role.description} · Wage: $${role.salaryPerSec.toFixed(1)}/s</div>
        </div>
      `;
      const b = document.createElement('button');
      b.className = 'btn emerald';
      b.textContent = `Hire ($${role.hireCost.toLocaleString()})`;
      b.onclick = () => this.store.hireEmployee(role.id);
      row.appendChild(b);
      body.appendChild(row);
    }
  }

  private crimeEl: HTMLElement | null = null;
  private crimeKey = '';

  /** Stars, dirty cash, stamina, current job and context hints. */
  public updateCrimeHud(): void {
    if (!this.crimeEl) {
      this.crimeEl = document.createElement('div');
      this.crimeEl.className = 'crime-hud';
      this.crimeEl.addEventListener('pointerdown', (e) => { // the numbered chips can be tapped as well as typed
        const k = (e.target as HTMLElement).closest('.strip div')?.querySelector('kbd')?.textContent;
        if (k) for (const t of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(t, { code: `Digit${k}`, bubbles: true }));
      });
      this.hudWrapper.appendChild(this.crimeEl);
    }
    const cr = this.world.crime;
    const w = cr.wanted;
    const m = this.activePanel ? null : cr.hud() ?? this.heist?.hud() ?? this.custody?.hud() ?? null;
    const ms = this.world.getMinimapState();
    const rob = this.world.robbery();
    const st = Math.round(this.world.getStamina() * 40);
    const v = this.world.getViewDir();
    const arrow = m ? -(Math.atan2(m.dx, m.dz) - Math.atan2(v.x, v.z)) - Math.PI / 2 : 0;
    const blink = w.searching && Math.floor(performance.now() / 350) % 2 === 0;
    const mug = !rob && !this.activePanel && !ms.driving && cr.canMug();
    const g = this.world.guns;
    const gun = g.gun && !this.activePanel ? g.gun : null, bloom = gun ? Math.round(this.world.crosshair()) : 0, strip = this.activePanel || this.world.isJailed() || ms.afloat || ms.flying ? '' : this.bag?.strip() ?? '';
    const spare = gun ? this.store.crime.guns[gun.id] ?? 0 : 0;
    const arm = Math.round(this.store.crime.armour);
    const pump = this.world.fuelStop();
    const key = [ms.driving && Math.round(ms.fuel ?? 0), pump?.id, this.world.flatTyre, gun?.id, g.mag, spare, g.reloading > 0, g.aiming, g.sighted > 0.55, g.jammed, bloom, strip, arm, w.stars, blink, cr.trail.clean, cr.trail.known, Math.round(cr.trail.doubt * 12), Math.round(w.evade), this.store.crime.dirty, st, m && [m.label, Math.round(m.dist), Math.round(m.time), Math.round(m.hold * 20), Math.round(arrow * 10), m.hint].join(), rob && Math.round(rob.progress * 30), mug, ms.driving].join('|');
    if (key === this.crimeKey) return;
    this.crimeKey = key;
    const time = m && m.time > 0 ? `${Math.floor(m.time / 60)}:${String(Math.floor(m.time % 60)).padStart(2, '0')}` : '';
    this.crimeEl.innerHTML = `
      ${w.stars ? `<div class="stars">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= w.stars ? (blink ? 'dim' : 'on') : ''}">★</i>`).join('')}${w.searching ? `<div class="evade"><b style="width:${Math.min(100, (w.evade / w.evadeNeeded) * 100)}%"></b></div>` : ''}<div class="hunt${cr.trail.clean ? ' clean' : ''}">${cr.trail.clean ? `Looking for ${cr.trail.knownName === 'on foot' ? 'someone on foot' : `the ${cr.trail.knownName}`}. They do not know this ${ms.driving ? 'car' : 'is you'}` : `Looking for ${cr.trail.knownName === 'on foot' ? 'you on foot' : `your ${cr.trail.knownName}`}`}${cr.trail.doubt > 0.08 ? `<div class="doubt"><b style="width:${Math.round(cr.trail.doubt * 100)}%"></b></div><em>An officer is staring. Back off</em>` : ''}</div></div>` : ''}
      ${this.store.crime.dirty ? `<div class="dirty">$${this.store.crime.dirty.toLocaleString()} dirty</div>` : ''}
      ${m ? `<div class="cjob"><div class="job-top"><b>${m.title}</b><span>${time}</span></div><div class="job-row">${m.dist ? `<div class="job-arrow" style="transform:rotate(${arrow}rad)">&#10148;</div>` : ''}<div><div class="job-leg">${m.label}</div><div class="job-sub">${[m.dist ? `${Math.round(m.dist)} m` : '', m.hint].filter(Boolean).join(' · ')}</div></div></div>${m.hold > 0 ? `<div class="job-bar"><i style="width:${Math.round(m.hold * 100)}%"></i></div>` : ''}</div>` : ''}
      ${st < 40 && !ms.driving ? `<div class="stam"><b style="width:${st * 2.5}%"></b></div>` : ''}
      ${gun ? `<div class="cross${g.sighted > 0.55 ? ' sights' : g.aiming ? ' aim' : ''}" style="--g:${bloom}px"><i></i><i></i><i></i><i></i></div><div class="ammo${ms.driving ? ' car' : ''}"><b class="${g.jammed ? 'jam' : ''}">${g.jammed ? (g.reloading > 0 ? 'Clearing' : `Jammed: ${keyFor('rob')}`) : g.reloading > 0 ? 'Reloading' : g.mag}</b><span>/ ${spare}</span><small>${gun.name}</small></div>` : ''}
      ${arm > 0 ? `<div class="arm"><b style="width:${arm}%"></b></div>` : ''}
      ${ms.driving ? `<div class="fuel${ms.fuel! < 15 ? ' low' : ''}"><b style="width:${Math.round(ms.fuel!)}%"></b></div>` : ''}
      ${strip ? `<div class="strip">${strip}</div>` : ''}
      ${pump ? `<div class="chint">Hold ${keyFor('use')}: ${this.world.flatTyre ? `new tyre, $${TYRE_FEE}, at` : ms.fuel! > 99.5 && this.world.carDirt > 0.12 ? `wash the car, $${WASH_FEE}, at` : 'fill up at'} ${pump.name}</div>` : ''}
      ${rob ? `<div class="chint">Hold ${keyFor('rob')}: rob ${rob.name}${rob.progress > 0 ? `<div class="job-bar"><i style="width:${Math.round(rob.progress * 100)}%"></i></div>` : ''}</div>` : mug && !gun ? `<div class="chint">${keyFor('rob')} mug · ${keyFor('punch')} punch · ${keyFor('kick')} kick</div>` : ''}`;
  }


  private renderCareers(body: HTMLElement): void {
    const activeId = this.store.state.activeCareerId;
    if (activeId) {
      const def = CAREERS.find((c) => c.id === activeId)!;
      const prog = this.store.state.careerProgress[activeId] ?? { rankIndex: 0, shiftsCompleted: 0 };
      const rank = def.ranks[prog.rankIndex] ?? def.ranks[0];
      const top = document.createElement('div');
      top.className = 'card card-row';
      top.innerHTML = `<div><div style="font-size:14px;font-weight:800;color:#10b981">Active Career: ${def.title}</div><div style="font-size:12px;color:#cbd5e1">Rank: ${rank.name} · Shifts: ${prog.shiftsCompleted} · Pay: $${rank.payPerShift}/shift</div></div>`;
      const work = document.createElement('button');
      work.className = 'btn emerald';
      work.textContent = this.store.job ? 'On a job...' : `Start Shift (up to $${rank.payPerShift} gross)`;
      work.onclick = () => {
        if (this.store.startCareerShift()) this.togglePanel(null);
      };
      top.appendChild(work);
      body.appendChild(top);
    }

    const hTitle = document.createElement('div');
    hTitle.style.cssText = 'font-size:12px;font-weight:800;color:#f5b942;margin-top:4px;';
    hTitle.textContent = 'SIDE GIGS (travel there, do the work, get paid after tax)';
    body.appendChild(hTitle);

    for (const h of SIDE_HUSTLES) {
      const row = document.createElement('div');
      row.className = 'card card-row';
      row.innerHTML = `<div><div style="font-size:13px;font-weight:700">${h.title}</div><div style="font-size:11px;color:#94a3b8">${h.description}</div></div>`;
      const b = document.createElement('button');
      b.className = 'btn gold';
      b.textContent = `Start gig (~$${h.basePay})`;
      b.onclick = () => {
        if (this.store.startHustle(h.id)) this.togglePanel(null);
      };
      row.appendChild(b);
      body.appendChild(row);
    }

    {
      const n = this.store.roads.holes.length, row = document.createElement('div');
      row.className = 'card card-row';
      row.innerHTML = `<div><div style="font-size:13px;font-weight:700">Road crew</div><div style="font-size:11px;color:#94a3b8">Fill real potholes for the council, up to four a shift. They stay filled. ${n} open across the city.</div></div>`;
      const b = document.createElement('button');
      b.className = 'btn gold'; b.textContent = `Start shift ($${PER_FILL} a hole)`;
      b.onclick = () => { if (this.store.startRoadShift(this.world.playerAt())) this.togglePanel(null); };
      row.appendChild(b); body.appendChild(row);
    }

    const cTitle = document.createElement('div');
    cTitle.style.cssText = 'font-size:12px;font-weight:800;color:#38bdf8;margin-top:6px;';
    cTitle.textContent = '6 PLAYABLE CAREERS (5 RANKS EACH)';
    body.appendChild(cTitle);

    for (const c of CAREERS) {
      const row = document.createElement('div');
      row.className = 'card card-row';
      row.innerHTML = `<div><div style="font-size:13px;font-weight:700">${c.title}</div><div style="font-size:11px;color:#94a3b8">${c.sector} · Entry: ${c.ranks[0].name} ($${c.ranks[0].payPerShift}/shift) -> Top: $${c.ranks[4].payPerShift}/shift</div></div>`;
      const b = document.createElement('button');
      b.className = activeId === c.id ? 'btn dark' : 'btn';
      b.textContent = activeId === c.id ? 'Current Career' : 'Apply';
      b.onclick = () => this.store.applyCareer(c.id);
      row.appendChild(b);
      body.appendChild(row);
    }
  }

  private renderBankHousing(body: HTMLElement): void {
    const st = this.store.state;
    if (Object.keys(st.businesses).length > 0) {
      const ti = this.store.getTaxInfo();
      const taxCard = document.createElement('div');
      taxCard.className = 'card';
      taxCard.innerHTML = `
        <div style="font-size:14px;font-weight:800;color:#f5b942;margin-bottom:6px">Taxes &amp; Insurance</div>
        <div style="font-size:12px;line-height:1.6">Company tax (20% of profit) owed: <strong style="color:#ef4444">${formatCurrency(ti.owed)}</strong> · due in ${Math.max(0, Math.round(ti.nextInSec))}s<br/>
        Wages are taxed at source (10-30% income tax + 2% health levy). Unpaid tax gets a 10% penalty.<br/>
        Business insurance: <strong>${ti.insured ? 'ON' : 'OFF'}</strong>${ti.insured ? ` (costs about ${formatCurrency(ti.premiumPerSec)}/s, covers 85% of fires, thefts and inspections)` : ' (fires, thefts and fines hit you for 100%)'}</div>`;
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;';
      const pay = document.createElement('button');
      pay.className = 'btn gold';
      pay.textContent = 'Pay tax now';
      pay.onclick = () => {
        this.store.payTaxDay();
        this.renderPanel();
      };
      const ins = document.createElement('button');
      ins.className = 'btn emerald';
      ins.textContent = ti.insured ? 'Cancel business insurance' : 'Buy business insurance';
      ins.onclick = () => {
        this.store.toggleBusinessInsurance();
        this.renderPanel();
      };
      row.append(pay, ins);
      taxCard.appendChild(row);
      body.appendChild(taxCard);
    }
    const bankCard = document.createElement('div');
    bankCard.className = 'card';
    bankCard.innerHTML = `
      <div style="font-size:14px;font-weight:800;color:#38bdf8;margin-bottom:6px">AVERON Central Bank</div>
      <div style="font-size:12px;margin-bottom:8px">Cash on Hand: <strong style="color:#10b981">${formatCurrency(st.cash)}</strong> · Bank Account: <strong style="color:#38bdf8">${formatCurrency(st.bankBalance)}</strong></div>
    `;
    const bRow = document.createElement('div');
    bRow.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;';
    const mk = (t: string, c: string, fn: () => void) => {
      const b = document.createElement('button');
      b.className = `btn ${c}`;
      b.textContent = t;
      b.onclick = fn;
      return b;
    };
    bRow.append(
      mk('Deposit $250', 'emerald', () => this.store.depositBank(250)),
      mk('Deposit All Cash', 'emerald', () => this.store.depositBank(st.cash)),
      mk('Withdraw $250', 'gold', () => this.store.withdrawBank(250)),
      mk('Withdraw All Bank', 'gold', () => this.store.withdrawBank(st.bankBalance)),
      mk('Hardship Grant (+$250)', 'dark', () => this.store.claimHardshipGrant())
    );
    bankCard.appendChild(bRow);
    body.appendChild(bankCard);

    for (const h of HOUSING) {
      const owned = Boolean(st.housing.ownedHomes[h.id]);
      const current = st.housing.currentHomeId === h.id;
      const row = document.createElement('div');
      row.className = 'card card-row';
      row.innerHTML = `<div><div style="font-size:13px;font-weight:800">${h.name} ${current ? '<span style="color:#10b981">(Current Home)</span>' : ''}</div><div style="font-size:11px;color:#94a3b8">${h.description}</div></div>`;
      const btns = document.createElement('div');
      btns.style.cssText = 'display:flex;gap:6px;';
      if (!current) {
        const rb = document.createElement('button');
        rb.className = 'btn dark';
        rb.textContent = h.rentPerCycle === 0 ? 'Move In (Free)' : `Rent ($${h.rentPerCycle})`;
        rb.onclick = () => this.store.rentHousing(h.id);
        btns.appendChild(rb);
      }
      if (h.canBuy && !owned) {
        const bb = document.createElement('button');
        bb.className = 'btn gold';
        bb.textContent = `Buy ($${h.buyPrice.toLocaleString()})`;
        bb.onclick = () => this.store.buyHousing(h.id);
        btns.appendChild(bb);
      } else if (owned) {
        const tag = document.createElement('span');
        tag.style.cssText = 'font-size:11px;color:#f5b942;font-weight:800;padding:6px;';
        tag.textContent = 'OWNED';
        btns.appendChild(tag);
      }
      row.appendChild(btns);
      body.appendChild(row);
    }
  }

  private dialogueCtx() {
    const l = this.store.life;
    return {
      tipsy: l.tipsy,
      hunger: l.hunger,
      cash: this.store.state.cash,
      jailSec: l.jailSec ?? 0,
      bail: this.store.getBailCost(),
      points: l.licensePoints,
      hour: this.store.clockTime,
      health: l.health,
      carHealth: this.store.getCarHealth(),
      repairCost: this.store.getRepairCost(),
      insured: !!l.insured,
      lawsuit: l.lawsuit?.amount ?? 0,
      medCost: l.insured ? 180 : 450,
      story: this.store.story,
      now: Date.now(),
      habit: this.store.life.shady?.habit ?? 0,
    };
  }

  /** Open a conversation. key = NPC dialogue key, or 'officer' for a traffic stop (cannot be dismissed). */
  public openDialogue(key: string): void {
    const tree = getTalkTree(key, this.dialogueCtx());
    if (!tree) return;
    if (this.under?.knows(key) && !tree.start.choices.some((c) => c.action === 'soul')) tree.start.choices.splice(-1, 0, { label: 'Talk for a while.', action: 'soul' });
    const greet = this.under?.wake.greeting(key); if (greet) tree.start.text = greet + tree.start.text;
    this.dlg = { tree, node: 'start', key, locked: key === 'officer' };
    this.activePanel = 'Dialogue';
    this.world.setFrozen(true);
    this.updateDockHighlight();
    playSfx('click');
    this.renderPanel();
  }

  private closeDialogue(): void {
    this.dlg = null;
    this.activePanel = null;
    this.world.setFrozen(false);
    this.updateDockHighlight();
    this.renderPanel();
  }

  private renderDialogue(body: HTMLElement): void {
    if (this.scene) {
      const sc = this.scene;
      const card = document.createElement('div');
      card.className = 'card dialogue-card';
      card.innerHTML = `<div class="dlg-speaker">${sc.speaker}</div><div class="dlg-text">${sc.text}</div>${sc.html ?? ''}`;
      body.appendChild(card);
      if (sc.input) body.appendChild(this.sayBox(sc.input.hint, sc.input.send));
      for (const c of sc.choices) {
        const b = document.createElement('button');
        b.className = 'btn dlg-choice' + (c.danger ? ' danger' : '');
        b.textContent = c.label;
        b.onclick = () => { playSfx('click'); c.pick(); };
        body.appendChild(b);
      }
      return;
    }
    if (!this.dlg) return;
    const node = this.dlg.tree[this.dlg.node];
    if (!node) return;
    const card = document.createElement('div');
    card.className = 'card dialogue-card';
    card.innerHTML = `<div class="dlg-speaker">${node.speaker}</div><div class="dlg-text">${node.text}</div>`;
    body.appendChild(card);
    if (!this.dlg.locked) body.appendChild(this.sayBox('Say something, or choose', (t) => this.sayTo(t)));
    for (const c of node.choices) {
      const b = document.createElement('button');
      b.className = 'btn dlg-choice' + (c.action === 'flee' ? ' danger' : '');
      b.textContent = c.label;
      b.onclick = () => this.handleChoice(c);
      body.appendChild(b);
    }
  }

  /** Somewhere to type. Enter says it, Esc says nothing. */
  private sayBox(hint: string, send: (t: string) => void): HTMLElement {
    const row = document.createElement('form'), i = document.createElement('input'), b = document.createElement('button');
    row.className = 'say-row'; i.type = 'text'; i.maxLength = 140; i.placeholder = hint; i.autocomplete = 'off'; i.enterKeyHint = 'send'; i.setAttribute('aria-label', 'Say something');
    b.className = 'btn'; b.type = 'submit'; b.textContent = 'Say it';
    row.append(i, b);
    const born = performance.now();
    i.addEventListener('keydown', (e) => { if (e.repeat && performance.now() - born < 700) e.preventDefault(); if (e.code === 'Escape') { e.preventDefault(); i.blur(); (this.scene?.choices[this.scene.choices.length - 1] ?? { pick: () => this.closeDialogue() }).pick(); } e.stopPropagation(); });
    row.onsubmit = (e) => { e.preventDefault(); const t = i.value.trim(); if (!t) return; this.typed = true; playSfx('click'); send(t); };
    if (this.typed || !document.body.classList.contains('touch-on')) window.setTimeout(() => { if (i.isConnected) i.focus({ preventScroll: true }); }, 40);
    return row;
  }
  private typed = false;
  /** Saying something of your own to somebody who has things to tell you. */
  private aside = newChat();
  private asideWith = '';
  private sayTo(raw: string): void {
    const d = this.dlg, n = d?.tree[d.node];
    if (!d || !n) return;
    const hit = matchChoice(raw, n.choices.map((c) => c.label));
    if (hit >= 0) return this.handleChoice(n.choices[hit]);
    if (this.asideWith !== d.key) { this.asideWith = d.key; this.aside = newChat(); }
    const r = this.under?.people.word(d.key, n.speaker.replace(/ \(.*/, ''), raw, this.aside);
    if (!r) return;
    if (r.does === 'bye' || r.does === 'leave') { this.closeDialogue(); this.world.say(n.speaker, r.text.replace(/"/g, '')); return; }
    d.tree._said = { ...n, text: r.text };
    d.node = '_said';
    this.renderPanel();
  }

  private handleChoice(c: { label: string; next?: string; action?: string; random?: string[] }): void {
    if (!this.dlg) return;
    const key = this.dlg.key;
    playSfx('click');
    let next = c.next;
    if (c.action && this.port?.choice(c.action)) return;
    switch (c.action) {
      case 'detox':
        if (this.store.detox()) return this.closeDialogue();
        next = 'start';
        break;
      case 'bio':
        this.store.hearPart(key);
        this.dlg.tree.start.choices = this.dlg.tree.start.choices.filter((q) => q.action !== 'bio');
        break;
      case 'soul':
        const who = this.dlg.tree.start.speaker;
        this.closeDialogue();
        if (!this.under?.wake.chat(key, who)) this.under?.talk(key);
        return;
      case 'close':
        this.closeDialogue();
        return;
      case 'menu': {
        const id = this.world.getInteriorInfo()?.id;
        this.dlg = null;
        if (id) this.activeVenueId = id;
        this.activePanel = 'Venue';
        this.world.setFrozen(true);
        this.updateDockHighlight();
        this.renderPanel();
        return;
      }
      case 'water':
        this.store.socialAction({ tipsy: -8, mood: 1, label: 'Water' });
        this.store.toast('Water', 'You drink a glass of water. Sober-ish.', 'success');
        playSfx('clink');
        next = 'start';
        break;
      case 'taxi':
        if (this.store.payTaxi()) {
          this.closeDialogue();
          this.world.teleportPlayerHome();
          return;
        }
        next = 'start';
        break;
      case 'gift': {
        const g = getTalkGift(key);
        if (g && !this.store.socialAction({ cost: g.cost, mood: g.mood, tipsy: g.tipsy, label: g.label })) next = 'start';
        else playSfx('buy');
        break;
      }
      case 'pool': {
        const win = Math.random() < 0.5;
        this.store.socialAction({ mood: win ? 8 : 4, label: 'Pool' });
        this.store.toast('Pool', win ? 'You sink the 8-ball. The table cheers!' : 'You scratch on the 8-ball. Better luck next time.', win ? 'success' : 'info');
        playSfx(win ? 'cheer' : 'error');
        this.closeDialogue();
        return;
      }
      case 'comply': {
        const res = this.store.policeComply();
        this.closeDialogue();
        if (res.arrested) {
          const c = this.store.crime.case;
          this.world.cuff((f) => { chargeFight(c, f); this.world.onCharged('drink driving', 0); }, 1, (e) => chargeFight(c, e));
        }
        return;
      }
      case 'flee':
        this.store.startWanted();
        this.closeDialogue();
        this.world.crime.commit('fled_stop', true);
        return;
      case 'bail':
        if (this.store.payBail()) {
          this.closeDialogue();
          this.world.releaseFromJail();
          return;
        }
        next = 'start';
        break;
      case 'clearpoint':
        this.store.payClearPoint();
        this.dlg.tree = getTalkTree(key, this.dialogueCtx()) ?? this.dlg.tree;
        next = 'start';
        break;
      case 'first_aid':
        this.store.medicalTreatment('first_aid');
        this.dlg.tree = getTalkTree(key, this.dialogueCtx()) ?? this.dlg.tree;
        next = 'start';
        break;
      case 'hospital':
        if (this.store.medicalTreatment('hospital')) {
          this.closeDialogue();
          return;
        }
        next = 'start';
        break;
      case 'lawsuit_lawyer':
        this.store.hireLawyerForSuit();
        this.dlg.tree = getTalkTree(key, this.dialogueCtx()) ?? this.dlg.tree;
        next = 'start';
        break;
      case 'lawsuit_pay':
        this.store.payLawsuitDirect();
        this.dlg.tree = getTalkTree(key, this.dialogueCtx()) ?? this.dlg.tree;
        next = 'start';
        break;
      case 'lawyer_arrest':
        this.store.lawyerForArrest();
        this.dlg.tree = getTalkTree(key, this.dialogueCtx()) ?? this.dlg.tree;
        next = 'start';
        break;
      case 'repair':
        this.store.repairCar();
        this.world.setCarHealth(this.store.getCarHealth());
        this.dlg.tree = getTalkTree(key, this.dialogueCtx()) ?? this.dlg.tree;
        next = 'start';
        break;
      case 'plate':
        this.showScene({ speaker: 'Joe (Mechanic)', text: `"Personal plate? $${PLATE_FEE}. People love them. You will never be able to deny you were anywhere again." Yours says ${this.store.plate}.`, html: '<input class="plate-in" maxlength="8" placeholder="BIG BOSS" aria-label="What should it say?" autocomplete="off" spellcheck="false" onkeydown="event.stopPropagation()">', choices: [
          { label: `Fit it. ($${PLATE_FEE})`, pick: () => { const v = document.querySelector<HTMLInputElement>('.plate-in')?.value ?? ''; if (this.store.buyPlate(v)) { this.world.setOwnPlate(this.store.plate); playSfx('coin'); this.showScene(null); this.store.toast('New plate', `Your GT now says ${this.store.plate}.`, 'success'); } } },
          { label: 'Leave it as it is.', pick: () => this.showScene(null) }] });
        return;
      case 'insure':
        this.store.buyInsurance();
        this.dlg.tree = getTalkTree(key, this.dialogueCtx()) ?? this.dlg.tree;
        next = 'start';
        break;
      case 'call_ambulance':
        this.closeDialogue();
        this.world.startCrashScene({ fire: false, injured: true });
        this.store.toast('Ambulance', 'An ambulance is on its way to you.', 'info');
        return;
      case 'open_mechanic':
        this.openDialogue('mechanic');
        return;
      case 'open_lawyer':
        this.openDialogue('lawyer');
        return;
      case 'meal':
        this.store.socialAction({ hunger: 30, mood: -2, label: 'Prison stew' });
        break;
    }
    if (c.random) next = c.random[Math.floor(Math.random() * c.random.length)];
    if (next && this.dlg.tree[next]) {
      this.dlg.node = next;
      this.renderPanel();
    } else {
      this.closeDialogue();
    }
  }

  private handleSpot(id: string): void {
    if (this.under?.spot(id)) return;
    if (id === 'ballot') return this.civic?.ballot();
    if (id === 'office') {
      if (this.store.civics.president === 'you') return this.openCity('office');
      this.store.toast('Security', 'That desk belongs to the president. Win an election first.', 'warning');
      return;
    }
    if (this.spotCooldown > 0 && id !== 'exit') return;
    switch (id) {
      case 'exit':
        playSfx('click');
        this.world.beginExit();
        break;
      case 'bar':
      case 'order': {
        const vid = this.world.getInteriorInfo()?.id;
        if (vid) {
          this.activeVenueId = vid;
          this.activePanel = 'Venue';
          this.world.setFrozen(true);
          this.updateDockHighlight();
          this.renderPanel();
        }
        break;
      }
      case 'jukebox':
        this.jukeOn = !this.jukeOn;
        if (this.jukeOn) startMusic('pub');
        else stopMusic();
        this.store.toast('Jukebox', this.jukeOn ? 'You put on a tune. The room perks up.' : 'You switch the jukebox off.', 'info');
        this.store.socialAction({ mood: this.jukeOn ? 3 : 0, label: 'Jukebox' });
        this.spotCooldown = 1.5;
        break;
      case 'pool':
      case 'darts': {
        const win = Math.random() < 0.5;
        this.store.socialAction({ mood: win ? 8 : 4, label: id });
        this.store.toast(id === 'pool' ? 'Pool' : 'Darts', win ? (id === 'pool' ? 'Great break! You pot three balls.' : 'Bullseye! The pub cheers.') : 'Not your shot. Have another go.', win ? 'success' : 'info');
        playSfx(win ? 'cheer' : 'error');
        this.spotCooldown = 3;
        break;
      }
      case 'sit':
      case 'bunk':
        this.store.socialAction({ energy: id === 'bunk' ? 12 : 8, mood: id === 'sit' ? 3 : 0, label: 'Rest' });
        this.store.toast('Rest', id === 'bunk' ? 'You lie on the hard bunk and rest.' : 'You sit in the booth and rest your feet.', 'info');
        this.spotCooldown = 5;
        break;
      case 'desk':
        this.openDialogue('sergeant');
        break;
      case 'deal':
        this.togglePanel('BankHousing');
        break;
      case 'sofa':
        this.store.socialAction({ energy: 4, mood: 5, label: 'Relax' });
        this.store.toast('Sofa', 'You put your feet up and watch some TV.', 'info');
        this.spotCooldown = 6;
        break;
      case 'fridge':
        if (this.store.life.hunger > 80) this.store.toast('Fridge', 'You are not hungry.', 'info');
        else {
          this.store.socialAction({ hunger: 28, mood: 2, label: 'Home cooking' });
          this.store.toast('Home cooking', 'A quick meal from the fridge. Free, and it fills you up.', 'success');
        }
        this.spotCooldown = 20;
        break;
      case 'bed':
        if (this.store.life.energy > 85) this.store.toast('Bed', 'You are not tired enough to sleep.', 'info');
        else {
          this.store.socialAction({ energy: 60, mood: 6, hunger: -10, label: 'Sleep' });
          this.store.life.health = Math.min(100, this.store.life.health + 12);
          this.store.clockTime = (this.store.clockTime + 7) % 24;
          this.store.toast('Slept well', 'You sleep for 7 hours. Energy and health restored.', 'success');
        }
        this.spotCooldown = 10;
        break;
    }
  }

  private updateVitals(): void {
    const l = this.store.life;
    this.updateHurtBase();
    const chips = this.store.getStatusChips();
    const key = [l.hunger, l.energy, l.health, l.mood, l.carHealth ?? 100].map((v) => Math.round(v)).join(',') + (l.lawsuit ? 'L' + l.lawsuit.sec : '') + chips.map((c) => c.label).join('|');
    if (key === this.vitalsKey) return;
    this.vitalsKey = key;
    const bar = (label: string, v: number, col: string) =>
      `<div class="vbar${label === 'Health' || v < 35 ? ' show' : ''}"><span>${label}</span><i><b style="width:${Math.max(0, Math.min(100, v))}%;background:${col}"></b></i></div>`;
    this.vitalsEl.innerHTML =
      bar('Food', l.hunger, '#ffb03a') + bar('Energy', l.energy, '#36d3cc') + bar('Mood', l.mood, '#ff7fb0') + bar('Car', l.carHealth ?? 100, (l.carHealth ?? 100) < 35 ? '#ff5a4a' : '#c9d3d2') + bar('Health', l.health, l.health < 35 ? '#ff5a4a' : '#7ddf8b') +
      (l.lawsuit ? `<div class="vchips"><em class="bad">LAWSUIT $${l.lawsuit.amount.toLocaleString()} (${l.lawsuit.sec}s)</em></div>` : '') +
      `<div class="vchips">${chips.map((c) => `<em class="${c.kind}">${c.label}</em>`).join('')}</div>`;
    // Drunk screen effect (blur + hue wobble), reset when sober
    const t = l.tipsy;
    const canvas = document.getElementById('canvas-root');
    if (canvas) canvas.style.filter = t > 25 ? `blur(${Math.min(3.2, (t - 25) / 22).toFixed(2)}px) saturate(${(1 + t / 160).toFixed(2)})` : '';
  }

  private renderVenue(body: HTMLElement): void {
    const v = VENUES.find((x) => x.id === this.activeVenueId);
    if (!v) return;
    const l = this.store.life;
    const intro = document.createElement('div');
    intro.className = 'card';
    intro.innerHTML = `<div style="font-size:12px;color:${v.accent};font-weight:800">${v.tagline}</div><div style="font-size:11px;color:#94a3b8;margin-top:4px">Cash: ${formatCurrency(this.store.state.cash)} · Food ${Math.round(l.hunger)} · Energy ${Math.round(l.energy)} · Health ${Math.round(l.health)}${l.tipsy > 0 ? ` · Tipsy ${Math.round(l.tipsy)}` : ''}</div>${
      v.kind === 'pub' ? '<div style="font-size:11px;color:#f5b942;margin-top:6px">Drink responsibly: being drunk cuts your income, you may black out and lose cash, and drink driving means fines, license points and an impounded car. Eat first to handle it better.</div>' : ''
    }`;
    const staffMap: Record<string, { key: string; label: string }> = {
      gilded_lion: { key: 'bartender', label: 'Talk to Marco (Bartender)' },
      bella_cucina: { key: 'chef', label: 'Talk to Chef Luca' },
      burger_barn: { key: 'cashier', label: 'Talk to Jess (Cashier)' },
      mart247: { key: 'cashier', label: 'Talk to Ahmed (Cashier)' },
      city_clinic: { key: 'doctor', label: 'Talk to Dr. Reyes' },
      grand_hotel: { key: 'concierge', label: 'Talk to Henri (Concierge)' },
    };
    const staffRef = staffMap[v.id];
    if (staffRef) {
      const activeWho = this.world.getActiveStoryNpc();
      const activeGoal = this.world.getActiveStoryGoal();
      const isQuestHere = activeWho === staffRef.key || (v.id === 'gilded_lion' && activeWho === 'tom');
      const targetKey = v.id === 'gilded_lion' && activeWho === 'tom' ? 'tom' : staffRef.key;
      const talkBtn = document.createElement('button');
      talkBtn.className = isQuestHere ? 'btn gold' : 'btn';
      talkBtn.style.marginTop = '8px';
      talkBtn.textContent = isQuestHere && activeGoal ? `★ ${activeGoal}` : staffRef.label;
      talkBtn.onclick = () => this.openDialogue(targetKey);
      intro.appendChild(talkBtn);
    }
    body.appendChild(intro);
    for (const it of v.items) {
      const card = document.createElement('div');
      card.className = 'card';
      const fx: string[] = [];
      if (it.hunger) fx.push(`food ${it.hunger > 0 ? '+' : ''}${it.hunger}`);
      if (it.energy) fx.push(`energy ${it.energy > 0 ? '+' : ''}${it.energy}`);
      if (it.health) fx.push(`health ${it.health > 0 ? '+' : ''}${it.health}`);
      if (it.mood) fx.push(`mood ${it.mood > 0 ? '+' : ''}${it.mood}`);
      if (it.tipsy) fx.push(`tipsy ${it.tipsy > 0 ? '+' : ''}${it.tipsy}`);
      if (it.hangoverCureSec) fx.push('cures hangover');
      card.innerHTML = `<div class="card-row"><div><div style="font-size:13px;font-weight:800">${it.name}</div><div style="font-size:11px;color:#cbd5e1">${it.desc}</div><div style="font-size:10px;color:#94a3b8;margin-top:2px">${fx.join(' · ')}</div></div></div>`;
      const b = document.createElement('button');
      b.className = 'btn emerald';
      b.style.marginTop = '8px';
      b.textContent = `Buy ${formatCurrency(it.price)}`;
      b.onclick = () => this.store.buyVenueItem(v.id, it.id);
      card.appendChild(b);
      body.appendChild(card);
    }
    if (v.kind === 'pub') {
      const taxi = document.createElement('div');
      taxi.className = 'card';
      const tb = document.createElement('button');
      tb.className = 'btn gold';
      tb.textContent = 'Call a taxi home ($30)';
      tb.onclick = () => {
        if (this.store.payTaxi()) {
          this.world.teleportPlayerHome();
          this.togglePanel(null);
        }
      };
      taxi.innerHTML = '<div style="font-size:12px;font-weight:700;margin-bottom:6px">Had a few? Do not drive.</div>';
      taxi.appendChild(tb);
      body.appendChild(taxi);
    }
  }

  private renderRelationships(body: HTMLElement): void {
    for (const npc of NPCS) {
      const rel = this.store.state.relationships[npc.id] ?? { affinity: 15, stage: 'Acquaintance', interactions: 0 };
      const card = document.createElement('div');
      card.className = 'card';
      card.innerHTML = `
        <div class="card-row">
          <div>
            <div style="font-size:14px;font-weight:800;color:${npc.accentHex}">${npc.name} <span style="font-size:11px;color:#94a3b8">· ${npc.occupation}</span></div>
            <div style="font-size:11px;color:#cbd5e1;margin-top:2px">${npc.bio}</div>
            <div style="font-size:11px;color:#f5b942;margin-top:4px">Stage: <strong>${rel.stage}</strong> · Affinity: ${rel.affinity}/100</div>
          </div>
        </div>
      `;
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;';
      const mk = (t: string, c: string, fn: () => void) => {
        const b = document.createElement('button');
        b.className = `btn ${c}`;
        b.textContent = t;
        b.onclick = fn;
        return b;
      };
      row.append(
        mk('Chat (Free)', 'dark', () => this.store.interactNpc(npc.id, 'chat')),
        mk('Coffee ($25)', 'emerald', () => this.store.interactNpc(npc.id, 'coffee')),
        mk('Dinner Date ($120)', '', () => this.store.interactNpc(npc.id, 'date')),
        mk('Propose ($1,500)', 'gold', () => this.store.interactNpc(npc.id, 'propose'))
      );
      card.appendChild(row);
      body.appendChild(card);
    }
  }

  private renderSave(body: HTMLElement): void {
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `<div style="font-size:13px;font-weight:700;margin-bottom:6px">Automatic Local Persistence</div><div style="font-size:11px;color:#94a3b8;margin-bottom:10px">AVERON automatically saves your Cash, Bank, Businesses, Staff, Stock Portfolio, and Relationships to your computer. You can also download or restore a JSON backup below.</div>`;
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;';

    const dlBtn = document.createElement('button');
    dlBtn.className = 'btn emerald';
    dlBtn.textContent = 'Download Save Backup (.json)';
    dlBtn.onclick = () => {
      const blob = new Blob([this.store.exportSaveJson()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'averon-save-backup.json';
      a.click();
      URL.revokeObjectURL(url);
    };

    const resetBtn = document.createElement('button');
    resetBtn.className = 'btn danger';
    resetBtn.textContent = 'Reset to Fresh $1,000 Profile';
    resetBtn.onclick = () => this.store.resetSave();

    row.append(dlBtn, resetBtn);
    card.appendChild(row);
    body.appendChild(card);
  }
}
