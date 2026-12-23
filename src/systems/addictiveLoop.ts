/**
 * Addictive Progression Loop:
 * - 10-Tier Empire Rank Ladder with real gameplay perks (bonus payouts + Mod Shop discounts)
 * - Rotating Contracts with live progress bars, instant cash/XP claims, and Streak Multipliers
 * - High-speed Drift & Clean Driving Combo Engine (risk-reward cash + XP banking, lost on crash!)
 *
 * Stored additively in `averon_progress_v1` so existing AVERON saves are never altered or reset.
 */

export interface EmpireRankDef {
  level: number;
  title: string;
  minXp: number;
  rewardBonusPct: number;
  modDiscountPct: number;
}

export const EMPIRE_RANKS: EmpireRankDef[] = [
  { level: 1, title: 'Newcomer', minXp: 0, rewardBonusPct: 0, modDiscountPct: 0 },
  { level: 2, title: 'Street Hustler', minXp: 250, rewardBonusPct: 5, modDiscountPct: 3 },
  { level: 3, title: 'Rising Player', minXp: 650, rewardBonusPct: 10, modDiscountPct: 5 },
  { level: 4, title: 'Avenue Boss', minXp: 1300, rewardBonusPct: 14, modDiscountPct: 8 },
  { level: 5, title: 'District Mogul', minXp: 2200, rewardBonusPct: 18, modDiscountPct: 10 },
  { level: 6, title: 'Vice Executive', minXp: 3500, rewardBonusPct: 22, modDiscountPct: 13 },
  { level: 7, title: 'Skyline Baron', minXp: 5200, rewardBonusPct: 26, modDiscountPct: 16 },
  { level: 8, title: 'Apex Tycoon', minXp: 7500, rewardBonusPct: 30, modDiscountPct: 19 },
  { level: 9, title: 'Empire Kingpin', minXp: 10500, rewardBonusPct: 35, modDiscountPct: 22 },
  { level: 10, title: 'AVERON Legend', minXp: 15000, rewardBonusPct: 40, modDiscountPct: 25 },
];

export type ContractMetric = 'drive_m' | 'top_speed' | 'combo_pts' | 'race_or_stunt' | 'visit_skyway' | 'net_worth';

export interface ContractItem {
  id: string;
  title: string;
  desc: string;
  metric: ContractMetric;
  target: number;
  progress: number;
  cashReward: number;
  xpReward: number;
  claimed: boolean;
}

export interface ProgressionState {
  xp: number;
  streak: number;
  completedContracts: number;
  bestComboPts: number;
  totalDriveM: number;
  tier: number;
  contracts: ContractItem[];
}

export interface DriftComboStatus {
  active: boolean;
  label: string;
  points: number;
  multiplier: number;
  cashPreview: number;
  holdRatio: number; // 0..1 countdown until bank
}

const STORAGE_KEY = 'averon_progress_v1';

export function buildContractBatch(tier: number): ContractItem[] {
  const scale = 1 + tier * 0.45;
  const r = (n: number) => Math.round(n * scale);
  return [
    {
      id: `c_drive_${tier}`,
      title: 'Boulevard Cruiser',
      desc: `Drive ${r(450)}m across AVERON without wiping out.`,
      metric: 'drive_m',
      target: r(450),
      progress: 0,
      cashReward: r(320),
      xpReward: 120,
      claimed: false,
    },
    {
      id: `c_speed_${tier}`,
      title: 'Velocity Check',
      desc: `Hit ${Math.min(185, 95 + tier * 15)} km/h in your car.`,
      metric: 'top_speed',
      target: Math.min(185, 95 + tier * 15),
      progress: 0,
      cashReward: r(380),
      xpReward: 140,
      claimed: false,
    },
    {
      id: `c_combo_${tier}`,
      title: 'Apex Drift Streak',
      desc: `Bank ${r(900)} clean driving/drift combo points.`,
      metric: 'combo_pts',
      target: r(900),
      progress: 0,
      cashReward: r(480),
      xpReward: 180,
      claimed: false,
    },
    {
      id: `c_skyway_${tier}`,
      title: 'Elevated Drive',
      desc: 'Drive up onto the AVERON Skyway Flyover (z = 80).',
      metric: 'visit_skyway',
      target: 1,
      progress: 0,
      cashReward: r(420),
      xpReward: 150,
      claimed: false,
    },
    {
      id: `c_race_${tier}`,
      title: 'Street Champion',
      desc: 'Finish a Street Race or land a Stunt Jump.',
      metric: 'race_or_stunt',
      target: 1,
      progress: 0,
      cashReward: r(650),
      xpReward: 240,
      claimed: false,
    },
  ];
}

export function getRankForXp(xp: number): { current: EmpireRankDef; next: EmpireRankDef | null; pct: number } {
  let current = EMPIRE_RANKS[0];
  let next: EmpireRankDef | null = EMPIRE_RANKS[1] ?? null;
  for (let i = 0; i < EMPIRE_RANKS.length; i++) {
    if (xp >= EMPIRE_RANKS[i].minXp) {
      current = EMPIRE_RANKS[i];
      next = EMPIRE_RANKS[i + 1] ?? null;
    }
  }
  const pct = next ? Math.max(0, Math.min(100, ((xp - current.minXp) / Math.max(1, next.minXp - current.minXp)) * 100)) : 100;
  return { current, next, pct };
}

export class AddictiveLoopSystem {
  public state: ProgressionState;

  // Live drift/speed combo state
  private comboPts = 0;
  private comboMult = 1;
  private comboIdleSec = 0;
  private comboLabel = 'SPEED';
  private lastDrivePos: { x: number; z: number } | null = null;
  private saveTimer = 0;

  constructor() {
    this.state = this.load();
  }

  private load(): ProgressionState {
    const fallback: ProgressionState = {
      xp: 0,
      streak: 0,
      completedContracts: 0,
      bestComboPts: 0,
      totalDriveM: 0,
      tier: 0,
      contracts: buildContractBatch(0),
    };
    if (typeof localStorage === 'undefined') return fallback;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const p = JSON.parse(raw) as Partial<ProgressionState>;
      return {
        ...fallback,
        ...p,
        contracts: Array.isArray(p.contracts) && p.contracts.length > 0 ? p.contracts : buildContractBatch(p.tier ?? 0),
      };
    } catch {
      return fallback;
    }
  }

  public save(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // ignore storage quota errors
    }
  }

  public getStreakMultiplier(): number {
    return Math.min(2.5, 1 + this.state.streak * 0.15);
  }

  public getRankInfo() {
    return getRankForXp(this.state.xp);
  }

  public addXp(amount: number): { leveledUp: boolean; newRank: EmpireRankDef } {
    const before = this.getRankInfo().current.level;
    this.state.xp = Math.round(this.state.xp + Math.max(0, amount));
    const after = this.getRankInfo().current;
    this.save();
    return { leveledUp: after.level > before, newRank: after };
  }

  public recordEvent(metric: ContractMetric, value: number, mode: 'add' | 'max' = 'add'): void {
    for (const c of this.state.contracts) {
      if (c.claimed || c.metric !== metric) continue;
      c.progress = mode === 'max' ? Math.max(c.progress, value) : c.progress + value;
      if (c.progress > c.target) c.progress = c.target;
    }
  }

  /** Claim a completed contract -> pays Cash (scaled by Rank + Streak) + XP and rotates batch when all done. */
  public claimContract(id: string): { cash: number; xp: number; title: string; rotated: boolean; leveledUp: boolean; newRank: EmpireRankDef } | null {
    const c = this.state.contracts.find((x) => x.id === id);
    if (!c || c.claimed || c.progress < c.target) return null;
    c.claimed = true;
    this.state.streak += 1;
    this.state.completedContracts += 1;

    const rank = this.getRankInfo().current;
    const mult = this.getStreakMultiplier() * (1 + rank.rewardBonusPct / 100);
    const cash = Math.round(c.cashReward * mult);
    const xp = c.xpReward;
    const lvl = this.addXp(xp);

    let rotated = false;
    if (this.state.contracts.every((x) => x.claimed)) {
      this.state.tier += 1;
      this.state.contracts = buildContractBatch(this.state.tier);
      rotated = true;
    }
    this.save();
    return { cash, xp, title: c.title, rotated, leveledUp: lvl.leveledUp, newRank: lvl.newRank };
  }

  /** Wipe unbanked driving combo on collision/crash! */
  public crashCombo(): number {
    const lost = Math.round(this.comboPts * this.comboMult);
    this.comboPts = 0;
    this.comboMult = 1;
    this.comboIdleSec = 0;
    return lost;
  }

  /**
   * Per-frame driving tracker: measures distance driven, top speed, Skyway visits,
   * and builds/banks High-Speed & Drift Combos!
   */
  public tickDriving(
    dt: number,
    driving: boolean,
    pos: { x: number; y: number; z: number },
    speedKmh: number,
    tyreSqueal: number
  ): { combo: DriftComboStatus; banked?: { points: number; cash: number; xp: number; leveledUp: boolean; newRank: EmpireRankDef } } {
    const BANK_IDLE_SEC = 2.2;

    if (driving) {
      if (this.lastDrivePos) {
        const d = Math.hypot(pos.x - this.lastDrivePos.x, pos.z - this.lastDrivePos.z);
        if (d > 0.05 && d < 40) {
          this.state.totalDriveM += d;
          this.recordEvent('drive_m', d, 'add');
        }
      }
      this.lastDrivePos = { x: pos.x, z: pos.z };
      this.recordEvent('top_speed', Math.round(speedKmh), 'max');
      if (pos.y >= 4.4 && Math.abs(pos.z - 80) < 12) {
        this.recordEvent('visit_skyway', 1, 'max');
      }

      const drifting = tyreSqueal > 0.14 && speedKmh >= 35;
      const speeding = speedKmh >= 72;

      if (drifting || speeding) {
        const gain = (drifting ? 220 * Math.min(1.5, 0.7 + tyreSqueal) : 0) + (speeding ? (speedKmh - 62) * 2.2 : 0);
        this.comboPts += gain * dt;
        this.comboMult = Math.min(4.0, this.comboMult + (drifting ? 0.34 : 0.1) * dt);
        this.comboLabel = drifting ? 'DRIFT CHAIN' : speedKmh >= 120 ? 'HYPER VELOCITY' : 'CLEAN CRUISE';
        this.comboIdleSec = 0;
      } else if (this.comboPts > 0) {
        this.comboIdleSec += dt;
      }
    } else {
      this.lastDrivePos = null;
      if (this.comboPts > 0) this.comboIdleSec += dt * 1.8;
    }

    this.saveTimer += dt;
    if (this.saveTimer >= 8) {
      this.saveTimer = 0;
      this.save();
    }

    // Bank combo when cleanly held past idle timer
    if (this.comboPts > 0 && this.comboIdleSec >= BANK_IDLE_SEC) {
      const totalPts = Math.round(this.comboPts * this.comboMult);
      this.comboPts = 0;
      this.comboMult = 1;
      this.comboIdleSec = 0;

      if (totalPts >= 180) {
        if (totalPts > this.state.bestComboPts) this.state.bestComboPts = totalPts;
        this.recordEvent('combo_pts', totalPts, 'add');
        const rank = this.getRankInfo().current;
        const cash = Math.min(850, Math.round((totalPts / 12) * (1 + rank.rewardBonusPct / 100)));
        const xp = Math.min(120, Math.round(totalPts / 24));
        const lvl = this.addXp(xp);
        return {
          combo: { active: false, label: '', points: 0, multiplier: 1, cashPreview: 0, holdRatio: 0 },
          banked: { points: totalPts, cash, xp, leveledUp: lvl.leveledUp, newRank: lvl.newRank },
        };
      }
    }

    const totalNow = Math.round(this.comboPts * this.comboMult);
    const active = totalNow >= 45;
    const rank = this.getRankInfo().current;
    return {
      combo: {
        active,
        label: this.comboLabel,
        points: totalNow,
        multiplier: Math.round(this.comboMult * 10) / 10,
        cashPreview: Math.min(850, Math.round((totalNow / 12) * (1 + rank.rewardBonusPct / 100))),
        holdRatio: Math.max(0, Math.min(1, 1 - this.comboIdleSec / BANK_IDLE_SEC)),
      },
    };
  }
}
