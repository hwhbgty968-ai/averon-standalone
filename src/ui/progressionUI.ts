import { playSfx } from '../systems/audio';
import {
  EMPIRE_RANKS,
  type AddictiveLoopSystem,
  type DriftComboStatus,
} from '../systems/addictiveLoop';
import type { GameStore } from '../systems/gameStore';

/**
 * Clean Vice-styled HUD & Modal controller for:
 * - Discreet top-left Empire Rank & Next Contract chip (auto-hidden during cutscenes/jobs/modals)
 * - Live High-Speed Drift & Cruise Combo pill
 * - Full Contracts, Streak Multiplier & 10-Tier Empire Rank Perks modal
 */
export class ProgressionUI {
  private chip: HTMLButtonElement;
  private comboPill: HTMLElement;
  private modal: HTMLElement;
  private modalOpen = false;
  private lastChipKey = '';

  constructor(
    parent: HTMLElement,
    private store: GameStore,
    private loop: AddictiveLoopSystem
  ) {
    this.chip = document.createElement('button');
    this.chip.type = 'button';
    this.chip.className = 'empire-chip interactive';
    this.chip.onclick = () => this.toggle();
    parent.appendChild(this.chip);

    this.comboPill = document.createElement('div');
    this.comboPill.className = 'combo-pill';
    parent.appendChild(this.comboPill);

    this.modal = document.createElement('div');
    this.modal.className = 'gr-modal-host';
    parent.appendChild(this.modal);

    this.refreshChip();
  }

  public isOpen(): boolean {
    return this.modalOpen;
  }

  public toggle(): void {
    this.modalOpen = !this.modalOpen;
    this.renderModal();
  }

  public close(): boolean {
    if (!this.modalOpen) return false;
    this.modalOpen = false;
    this.modal.innerHTML = '';
    return true;
  }

  public updateComboHud(c: DriftComboStatus): void {
    if (!c.active) {
      if (this.comboPill.style.display !== 'none') this.comboPill.style.display = 'none';
      return;
    }
    this.comboPill.style.display = 'block';
    this.comboPill.innerHTML = `<b>${c.label} ×${c.multiplier.toFixed(1)}</b><small>${c.points.toLocaleString()} pts · Bank +$${c.cashPreview}</small>`;
  }

  public refreshChip(): void {
    const info = this.loop.getRankInfo();
    const ready = this.loop.state.contracts.find((c) => !c.claimed && c.progress >= c.target);
    const active = ready ?? this.loop.state.contracts.find((c) => !c.claimed);
    const taskLine = ready
      ? `<span class="ec-ready">★ Ready to claim: ${ready.title}</span>`
      : active
      ? `${active.title} · ${Math.floor(active.progress)}/${active.target}`
      : 'All contracts claimed!';
    const key = `${info.current.level}|${Math.round(info.pct)}|${taskLine}`;
    if (key === this.lastChipKey) return;
    this.lastChipKey = key;

    this.chip.innerHTML = `
      <div class="ec-head"><span>LV ${info.current.level} · ${info.current.title}</span><span>${this.loop.getStreakMultiplier().toFixed(2)}×</span></div>
      <div class="ec-bar"><i style="width:${info.pct.toFixed(0)}%"></i></div>
      <div class="ec-task">${taskLine}</div>
    `;
  }

  private renderModal(): void {
    this.modal.innerHTML = '';
    if (!this.modalOpen) return;

    const info = this.loop.getRankInfo();
    const streakMult = this.loop.getStreakMultiplier();

    const panel = document.createElement('div');
    panel.className = 'panel-modal interactive';

    const header = document.createElement('div');
    header.className = 'panel-header';
    header.innerHTML = `<div class="panel-title">Contracts, Streaks &amp; Empire Rank</div>`;
    const closeBtn = document.createElement('button');
    closeBtn.className = 'btn dark';
    closeBtn.textContent = 'Close (Esc)';
    closeBtn.onclick = () => this.close();
    header.appendChild(closeBtn);

    const body = document.createElement('div');
    body.className = 'panel-body';

    // Top Rank & Streak Overview Card
    const rankCard = document.createElement('div');
    rankCard.className = 'card';
    rankCard.innerHTML = `
      <div class="card-row">
        <div>
          <b style="font-size:17px;color:#ffb46b;">Level ${info.current.level} — ${info.current.title}</b>
          <div style="color:#cbd5e1;font-size:13px;margin-top:4px;">
            XP: <b>${this.loop.state.xp.toLocaleString()}</b>${info.next ? ` / ${info.next.minXp.toLocaleString()} to ${info.next.title}` : ' (MAX RANK!)'}
          </div>
          <div style="color:#36d8cf;font-size:12px;margin-top:4px;">
            Active Perks: <b>+${info.current.rewardBonusPct}% Bonus Payouts</b> · <b>${info.current.modDiscountPct}% Mod Shop Discount</b> · <b>${streakMult.toFixed(2)}× Contract Streak</b>
          </div>
        </div>
        <div style="text-align:right;font-size:12px;color:#94a3b8;">
          Contracts: <b style="color:#fff">${this.loop.state.completedContracts}</b><br>
          Best Drift: <b style="color:#ff8558">${this.loop.state.bestComboPts.toLocaleString()}</b><br>
          Driven: <b style="color:#fff">${(this.loop.state.totalDriveM / 1000).toFixed(1)} km</b>
        </div>
      </div>
    `;
    body.appendChild(rankCard);

    // Active Contracts List
    const listTitle = document.createElement('div');
    listTitle.style.cssText = 'font-weight:800;margin:10px 2px 6px;color:#fff5e6;font-size:14px;';
    listTitle.textContent = `Active Contracts (Tier ${this.loop.state.tier + 1} — complete all 5 for higher-stakes contracts!)`;
    body.appendChild(listTitle);

    for (const c of this.loop.state.contracts) {
      const card = document.createElement('div');
      card.className = 'card';
      const pct = Math.min(100, Math.round((c.progress / Math.max(1, c.target)) * 100));
      const canClaim = !c.claimed && c.progress >= c.target;
      const estCash = Math.round(c.cashReward * streakMult * (1 + info.current.rewardBonusPct / 100));

      const row = document.createElement('div');
      row.className = 'card-row';
      row.innerHTML = `
        <div style="flex:1;padding-right:12px;">
          <b>${c.title}</b> <span style="font-size:12px;color:#ffb46b;">+$${estCash.toLocaleString()} · +${c.xpReward} XP</span>
          <div style="color:#94a3b8;font-size:12px;margin-top:2px;">${c.desc}</div>
          <div style="height:5px;border-radius:999px;background:rgba(255,255,255,.1);overflow:hidden;margin-top:6px;">
            <div style="height:100%;width:${pct}%;background:${canClaim ? '#10b981' : 'linear-gradient(90deg,#ff4f86,#ffc36b)'};"></div>
          </div>
          <div style="font-size:11px;color:#94a3b8;margin-top:3px;">${Math.floor(c.progress)} / ${c.target} (${pct}%)</div>
        </div>
      `;

      const btn = document.createElement('button');
      btn.className = `btn ${canClaim ? 'primary' : 'dark'}`;
      btn.disabled = !canClaim;
      btn.textContent = c.claimed ? 'Claimed ✓' : canClaim ? 'Claim Reward' : 'In Progress';
      btn.onclick = () => {
        const res = this.loop.claimContract(c.id);
        if (!res) return;
        this.store.state.cash = Math.round((this.store.state.cash + res.cash) * 100) / 100;
        this.store.state.lifetimeEarnings = Math.round((this.store.state.lifetimeEarnings + res.cash) * 100) / 100;
        this.store.save();
        playSfx(res.leveledUp ? 'cheer' : 'buy');
        this.store.toast(
          res.leveledUp ? `RANK UP: ${res.newRank.title}!` : `Contract Claimed: ${res.title}`,
          `+$${res.cash.toLocaleString()} Cash · +${res.xp} XP${res.rotated ? ' · Fresh Tier Contracts Unlocked!' : ''}`,
          'success'
        );
        this.refreshChip();
        this.renderModal();
      };
      row.appendChild(btn);
      card.appendChild(row);
      body.appendChild(card);
    }

    // Rank Perks Preview
    const ladder = document.createElement('div');
    ladder.className = 'card';
    ladder.innerHTML = `<div style="font-weight:700;margin-bottom:6px;">Empire Rank Perks</div>` +
      EMPIRE_RANKS.map((r) => {
        const unlocked = this.loop.state.xp >= r.minXp;
        return `<div style="display:flex;justify-content:space-between;font-size:12px;padding:2px 0;color:${unlocked ? '#fff5e6' : '#64748b'};">
          <span>${unlocked ? '★' : '○'} Lv ${r.level} ${r.title} (${r.minXp.toLocaleString()} XP)</span>
          <span>+${r.rewardBonusPct}% Pay · ${r.modDiscountPct}% Mod Off</span>
        </div>`;
      }).join('');
    body.appendChild(ladder);

    panel.append(header, body);
    this.modal.appendChild(panel);
  }
}
