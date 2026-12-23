import { playSfx } from '../systems/audio';
import {
  ENGINE_UPGRADE_COSTS,
  HANDLING_UPGRADE_COSTS,
  PAINT_OPTIONS,
  SPOILER_COST,
  STREET_RACES,
  UNDERGLOW_OPTIONS,
  VEHICLE_CATALOG,
  getCarPerfMultipliers,
  loadGarageState,
  saveGarageState,
  type GarageState,
} from '../systems/garageAndRaces';
import type { GameStore } from '../systems/gameStore';
import type { RadioStation } from '../systems/radio';
import type { ActiveRaceStatus } from '../world/racesWorld';

export interface GarageRaceHooks {
  onApplyMods: (st: GarageState) => void;
  onStartRace: (raceId: string) => void;
  onCancelRace: () => void;
  onValetDeliver: () => void;
  getModDiscountPct: () => number;
  isRacing: () => boolean;
}

/**
 * Modular overlay controller for:
 * - Dealership & Fleet modal (buy & swap 5 distinct cars + 1-click Curbside Valet Delivery)
 * - Mod Shop & Garage modal (Paint, Neon Underglow, Carbon Spoiler, Turbo Engine, Sport Suspension)
 * - Street Races & Stunt Jumps modal (start any race, view best times & prizes)
 * - Live Race HUD pill (checkpoint counter, timer, distance)
 * - Live In-Car Radio Banner (station name, frequency, news ticker)
 */
export class GarageRaceUI {
  public state: GarageState;
  private modal: HTMLElement;
  private raceHud: HTMLElement;
  private radioBanner: HTMLElement;
  private radioTimer: number | null = null;
  private openTab: 'modshop' | 'dealership' | 'races' | null = null;

  constructor(parent: HTMLElement, private store: GameStore, private hooks: GarageRaceHooks) {
    this.state = loadGarageState();

    this.modal = document.createElement('div');
    this.modal.className = 'gr-modal-host';
    parent.appendChild(this.modal);

    this.raceHud = document.createElement('div');
    this.raceHud.className = 'race-hud-pill';
    this.raceHud.style.display = 'none';
    parent.appendChild(this.raceHud);

    this.radioBanner = document.createElement('div');
    this.radioBanner.className = 'radio-banner';
    this.radioBanner.style.display = 'none';
    parent.appendChild(this.radioBanner);
  }

  public isOpen(): boolean {
    return this.openTab !== null;
  }

  public open(tab: 'modshop' | 'dealership' | 'races'): void {
    this.openTab = this.openTab === tab ? null : tab;
    this.render();
  }

  public close(): boolean {
    if (!this.openTab) return false;
    this.openTab = null;
    this.modal.innerHTML = '';
    return true;
  }

  public showRadioBanner(station: RadioStation, subtitle: string): void {
    this.radioBanner.innerHTML = `<div class="rb-top"><span class="rb-freq">${station.freq}</span><b>${station.name}</b><span class="rb-key">R: Switch</span></div><div class="rb-sub">${subtitle}</div>`;
    this.radioBanner.style.display = 'block';
    this.radioBanner.classList.add('show');
    if (this.radioTimer !== null) window.clearTimeout(this.radioTimer);
    this.radioTimer = window.setTimeout(() => {
      this.radioBanner.classList.remove('show');
      window.setTimeout(() => {
        if (!this.radioBanner.classList.contains('show')) this.radioBanner.style.display = 'none';
      }, 300);
    }, 5200);
  }

  public updateRaceHud(status: ActiveRaceStatus | null): void {
    if (!status) {
      this.raceHud.style.display = 'none';
      return;
    }
    this.raceHud.style.display = 'flex';
    this.raceHud.innerHTML = `
      <span class="rh-name">${status.race.name}</span>
      <span class="rh-cp">CP ${status.cpIdx + 1}/${status.total}</span>
      <span class="rh-time">${status.elapsedSec.toFixed(1)}s / ${status.race.parSec}s</span>
      <span class="rh-dist">${Math.round(status.distToNext)}m</span>
      <button class="rh-cancel interactive" type="button">Quit</button>
    `;
    const btn = this.raceHud.querySelector('.rh-cancel') as HTMLButtonElement | null;
    if (btn) btn.onclick = () => this.hooks.onCancelRace();
  }

  public recordRaceFinish(raceId: string, elapsedSec: number, beatPar: boolean, prize: number): void {
    const prev = this.state.bestTimes[raceId];
    if (prev === undefined || elapsedSec < prev) this.state.bestTimes[raceId] = elapsedSec;
    if (beatPar) this.state.racesWon += 1;
    saveGarageState(this.state);
    this.store.state.cash = Math.round((this.store.state.cash + prize) * 100) / 100;
    this.store.state.lifetimeEarnings = Math.round((this.store.state.lifetimeEarnings + prize) * 100) / 100;
    this.store.save();
  }

  public recordStunt(distanceM: number, reward: number): void {
    this.state.stuntsCompleted += 1;
    if (distanceM > this.state.longestJumpM) this.state.longestJumpM = distanceM;
    saveGarageState(this.state);
    this.store.state.cash = Math.round((this.store.state.cash + reward) * 100) / 100;
    this.store.state.lifetimeEarnings = Math.round((this.store.state.lifetimeEarnings + reward) * 100) / 100;
    this.store.save();
  }

  private discounted(rawCost: number): number {
    if (rawCost <= 0) return 0;
    const disc = Math.max(0, Math.min(35, this.hooks.getModDiscountPct()));
    return Math.round(rawCost * (1 - disc / 100));
  }

  private buy(cost: number, label: string): boolean {
    if (cost <= 0) return true;
    const paid = this.store.payFor(cost, label);
    if (!paid) {
      playSfx('error');
      this.store.toast('Insufficient Funds', `Need $${cost.toLocaleString()} for ${label}.`, 'warning');
      return false;
    }
    playSfx('buy');
    return true;
  }

  private render(): void {
    this.modal.innerHTML = '';
    if (!this.openTab) return;

    const panel = document.createElement('div');
    panel.className = 'panel-modal interactive';
    const header = document.createElement('div');
    header.className = 'panel-header';
    const title =
      this.openTab === 'dealership'
        ? 'AVERON Exotics Dealership & Fleet'
        : this.openTab === 'modshop'
        ? 'AVERON Mod Shop & Garage'
        : 'AVERON Street Races & Stunts';
    header.innerHTML = `<div class="panel-title">${title}</div>`;

    const tabRow = document.createElement('div');
    tabRow.style.display = 'flex';
    tabRow.style.gap = '6px';
    tabRow.style.flexWrap = 'wrap';
    const mkTab = (id: 'dealership' | 'modshop' | 'races', label: string) => {
      const b = document.createElement('button');
      b.className = `btn ${this.openTab === id ? 'primary' : 'dark'}`;
      b.textContent = label;
      b.onclick = () => { this.openTab = id; this.render(); };
      return b;
    };
    const bValet = document.createElement('button');
    bValet.className = 'btn dark';
    bValet.textContent = 'Valet to Curb';
    bValet.onclick = () => {
      this.hooks.onValetDeliver();
      this.close();
    };
    const bClose = document.createElement('button');
    bClose.className = 'btn dark';
    bClose.textContent = 'Close';
    bClose.onclick = () => this.close();
    tabRow.append(mkTab('dealership', 'Dealership'), mkTab('modshop', 'Mod Shop'), mkTab('races', 'Street Races'), bValet, bClose);
    header.appendChild(tabRow);

    const body = document.createElement('div');
    body.className = 'panel-body';

    if (this.openTab === 'dealership') this.renderDealership(body);
    else if (this.openTab === 'modshop') this.renderModShop(body);
    else this.renderRaces(body);

    panel.append(header, body);
    this.modal.appendChild(panel);
  }

  private renderDealership(body: HTMLElement): void {
    const activeVeh = VEHICLE_CATALOG.find((v) => v.id === this.state.activeVehicleId) ?? VEHICLE_CATALOG[0];
    const head = document.createElement('div');
    head.className = 'card';
    head.innerHTML = `
      <div class="card-row">
        <div>
          <b>Active Ride: ${activeVeh.name}</b> <span style="color:#36d8cf;font-size:12px;">(${activeVeh.tier})</span>
          <div style="color:#94a3b8;font-size:12px;margin-top:3px;">Owned Cars: <b>${this.state.ownedVehicles.length}/${VEHICLE_CATALOG.length}</b> · Mods carry onto your active ride!</div>
        </div>
        <div style="color:#10b981;font-weight:700;">Cash: $${Math.floor(this.store.state.cash).toLocaleString()}</div>
      </div>
    `;
    body.appendChild(head);

    for (const v of VEHICLE_CATALOG) {
      const owned = this.state.ownedVehicles.includes(v.id);
      const equipped = this.state.activeVehicleId === v.id;
      const card = document.createElement('div');
      card.className = 'card';
      const row = document.createElement('div');
      row.className = 'card-row';
      row.innerHTML = `
        <div>
          <b>${v.name}</b> <span style="color:#ffb46b;font-size:12px;">· ${v.tier}</span>
          <div style="color:#94a3b8;font-size:12px;margin-top:2px;">${v.desc}</div>
          <div style="color:#36d8cf;font-size:12px;margin-top:4px;">Speed Bonus: +${Math.round(v.speedBonus * 100)}% · Grip Bonus: +${Math.round(v.gripBonus * 100)}%</div>
        </div>
      `;
      const btn = document.createElement('button');
      btn.className = `btn ${equipped ? 'dark' : 'primary'}`;
      btn.disabled = equipped;
      btn.textContent = equipped ? 'Active ✓' : owned ? 'Drive This' : `Buy $${v.price.toLocaleString()}`;
      btn.onclick = () => {
        if (equipped) return;
        if (!owned) {
          if (!this.buy(v.price, v.name)) return;
          this.state.ownedVehicles.push(v.id);
        } else {
          playSfx('click');
        }
        this.state.activeVehicleId = v.id;
        this.state.paintHex = v.defaultPaint;
        saveGarageState(this.state);
        this.hooks.onApplyMods(this.state);
        this.hooks.onValetDeliver();
        this.store.toast(owned ? `Switched to ${v.name}` : `Purchased ${v.name}!`, 'Valet delivered your car right to the curb!', 'success');
        this.render();
      };
      row.appendChild(btn);
      card.appendChild(row);
      body.appendChild(card);
    }
  }

  private renderModShop(body: HTMLElement): void {
    const perf = getCarPerfMultipliers(this.state);
    const activeVeh = VEHICLE_CATALOG.find((v) => v.id === this.state.activeVehicleId) ?? VEHICLE_CATALOG[0];
    const disc = this.hooks.getModDiscountPct();
    const summary = document.createElement('div');
    summary.className = 'card';
    summary.innerHTML = `
      <div class="card-row">
        <div>
          <b>${activeVeh.name} Tuning</b>${disc > 0 ? ` <span style="color:#36d8cf;font-size:12px;">(${disc}% Rank Discount!)</span>` : ''}
          <div style="color:#94a3b8;font-size:13px;margin-top:4px;">
            Top Speed: <b>+${Math.round((perf.speedMult - 1) * 100)}%</b> · Grip & Cornering: <b>+${Math.round((perf.gripMult - 1) * 100)}%</b> · Carbon Wing: <b>${this.state.spoiler ? 'Installed' : 'Stock'}</b>
          </div>
        </div>
        <div style="color:#10b981;font-weight:700;">Cash: $${Math.floor(this.store.state.cash).toLocaleString()}</div>
      </div>
    `;
    body.appendChild(summary);

    // Performance Upgrades
    const perfCard = document.createElement('div');
    perfCard.className = 'card';
    const nextEng = this.state.engineLevel < 3 ? this.discounted(ENGINE_UPGRADE_COSTS[this.state.engineLevel]) : null;
    const nextHnd = this.state.handlingLevel < 3 ? this.discounted(HANDLING_UPGRADE_COSTS[this.state.handlingLevel]) : null;
    const wingPrice = this.discounted(SPOILER_COST);
    perfCard.innerHTML = `<div style="font-weight:700;margin-bottom:10px;">Performance Upgrades</div>`;

    const makeRow = (label: string, sub: string, btnText: string, disabled: boolean, onClick: () => void): HTMLElement => {
      const r = document.createElement('div');
      r.className = 'card-row';
      r.style.marginBottom = '8px';
      r.innerHTML = `<div><b>${label}</b><div style="color:#94a3b8;font-size:12px;">${sub}</div></div>`;
      const b = document.createElement('button');
      b.className = `btn ${disabled ? 'dark' : 'primary'}`;
      b.disabled = disabled;
      b.textContent = btnText;
      b.onclick = onClick;
      r.appendChild(b);
      return r;
    };

    perfCard.append(
      makeRow(
        `Twin-Turbo Engine (Lv ${this.state.engineLevel}/3)`,
        '+12% top speed & launch acceleration per tier',
        nextEng !== null ? `Upgrade $${nextEng.toLocaleString()}` : 'Maxed',
        nextEng === null,
        () => {
          if (nextEng === null || !this.buy(nextEng, 'Turbo Engine Upgrade')) return;
          this.state.engineLevel += 1;
          saveGarageState(this.state);
          this.hooks.onApplyMods(this.state);
          this.store.toast('Engine Upgraded', `Twin-Turbo Level ${this.state.engineLevel} installed!`, 'success');
          this.render();
        }
      ),
      makeRow(
        `Sport Suspension & Tyres (Lv ${this.state.handlingLevel}/3)`,
        '+10% cornering grip & rain stability per tier',
        nextHnd !== null ? `Upgrade $${nextHnd.toLocaleString()}` : 'Maxed',
        nextHnd === null,
        () => {
          if (nextHnd === null || !this.buy(nextHnd, 'Sport Suspension Upgrade')) return;
          this.state.handlingLevel += 1;
          saveGarageState(this.state);
          this.hooks.onApplyMods(this.state);
          this.store.toast('Handling Upgraded', `Sport Suspension Level ${this.state.handlingLevel} installed!`, 'success');
          this.render();
        }
      ),
      makeRow(
        'Carbon GT Rear Wing',
        '3D carbon aero spoiler (+6% high-speed grip)',
        this.state.spoiler ? 'Installed' : `Install $${wingPrice.toLocaleString()}`,
        this.state.spoiler,
        () => {
          if (!this.buy(wingPrice, 'Carbon GT Spoiler')) return;
          this.state.spoiler = true;
          saveGarageState(this.state);
          this.hooks.onApplyMods(this.state);
          this.store.toast('Aero Installed', 'Carbon GT rear wing bolted onto your car!', 'success');
          this.render();
        }
      )
    );
    body.appendChild(perfCard);

    // Paint Respray
    const paintCard = document.createElement('div');
    paintCard.className = 'card';
    paintCard.innerHTML = `<div style="font-weight:700;margin-bottom:10px;">Custom Paint Respray</div>`;
    const pGrid = document.createElement('div');
    pGrid.style.display = 'grid';
    pGrid.style.gridTemplateColumns = 'repeat(auto-fill, minmax(140px, 1fr))';
    pGrid.style.gap = '8px';
    for (const p of PAINT_OPTIONS) {
      const active = this.state.paintHex.toLowerCase() === p.hex.toLowerCase();
      const btn = document.createElement('button');
      btn.className = `btn ${active ? 'primary' : 'dark'}`;
      btn.style.display = 'flex';
      btn.style.alignItems = 'center';
      btn.style.gap = '8px';
      btn.innerHTML = `<span style="width:14px;height:14px;border-radius:50%;background:${p.hex};border:1px solid rgba(255,255,255,0.4);flex-shrink:0;"></span><span style="text-align:left;font-size:12px;">${p.name}<br><small style="opacity:0.75">${active ? 'Equipped' : p.price ? `$${p.price}` : 'Free'}</small></span>`;
      btn.onclick = () => {
        if (active) return;
        if (!this.buy(p.price, `${p.name} Paint`)) return;
        this.state.paintHex = p.hex;
        saveGarageState(this.state);
        this.hooks.onApplyMods(this.state);
        this.store.toast('Fresh Respray', `Painted your car ${p.name}!`, 'success');
        this.render();
      };
      pGrid.appendChild(btn);
    }
    paintCard.appendChild(pGrid);
    body.appendChild(paintCard);

    // Neon Underglow
    const neonCard = document.createElement('div');
    neonCard.className = 'card';
    neonCard.innerHTML = `<div style="font-weight:700;margin-bottom:10px;">Neon Underglow Kit</div>`;
    const nGrid = document.createElement('div');
    nGrid.style.display = 'grid';
    nGrid.style.gridTemplateColumns = 'repeat(auto-fill, minmax(140px, 1fr))';
    nGrid.style.gap = '8px';
    for (const u of UNDERGLOW_OPTIONS) {
      const active = this.state.underglowHex === u.hex;
      const btn = document.createElement('button');
      btn.className = `btn ${active ? 'primary' : 'dark'}`;
      btn.style.display = 'flex';
      btn.style.alignItems = 'center';
      btn.style.gap = '8px';
      const swatch = u.hex ? `background:${u.hex};box-shadow:0 0 8px ${u.hex};` : 'background:#334155;';
      btn.innerHTML = `<span style="width:14px;height:14px;border-radius:50%;${swatch}flex-shrink:0;"></span><span style="text-align:left;font-size:12px;">${u.name}<br><small style="opacity:0.75">${active ? 'Active' : u.price ? `$${u.price}` : 'Free'}</small></span>`;
      btn.onclick = () => {
        if (active) return;
        if (!this.buy(u.price, `${u.name} Underglow`)) return;
        this.state.underglowHex = u.hex;
        saveGarageState(this.state);
        this.hooks.onApplyMods(this.state);
        this.store.toast('Underglow Updated', u.hex ? `${u.name} neon kit activated!` : 'Underglow removed.', 'success');
        this.render();
      };
      nGrid.appendChild(btn);
    }
    neonCard.appendChild(nGrid);
    body.appendChild(neonCard);
  }

  private renderRaces(body: HTMLElement): void {
    const stats = document.createElement('div');
    stats.className = 'card';
    stats.innerHTML = `
      <div class="card-row">
        <div><b>Racing & Stunts Career</b><div style="color:#94a3b8;font-size:13px;margin-top:4px;">Races Won: <b>${this.state.racesWon}</b> · Stunt Jumps: <b>${this.state.stuntsCompleted}</b> · Longest Jump: <b>${this.state.longestJumpM}m</b></div></div>
      </div>
    `;
    body.appendChild(stats);

    for (const r of STREET_RACES) {
      const best = this.state.bestTimes[r.id];
      const card = document.createElement('div');
      card.className = 'card';
      const row = document.createElement('div');
      row.className = 'card-row';
      row.innerHTML = `
        <div>
          <b>${r.name}</b> <span style="color:#38bdf8;font-size:12px;">· ${r.district}</span>
          <div style="color:#94a3b8;font-size:12px;margin-top:3px;">${r.description}</div>
          <div style="color:#f5b942;font-size:12px;margin-top:5px;">Par: ${r.parSec}s · Prize: $${r.prize.toLocaleString()} · Best: ${best !== undefined ? `${best.toFixed(1)}s` : '—'}</div>
        </div>
      `;
      const btn = document.createElement('button');
      btn.className = 'btn primary';
      btn.textContent = this.hooks.isRacing() ? 'Restart' : 'Start Race';
      btn.onclick = () => {
        this.close();
        this.hooks.onStartRace(r.id);
      };
      row.appendChild(btn);
      card.appendChild(row);
      body.appendChild(card);
    }
  }
}
