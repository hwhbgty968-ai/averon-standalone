import { CAUGHT_EXTRA, COURT_IN, NEW_NAME, PAROLE_SEC, bondFee, newLaw, tickLaw, type Hearing, type LawEvent, type LawSave, type Ruling, type Seized } from './custody';
import { FITTINGS, carried, itemDef, newBag, newCare, put, roomFor, searched, settleBag, type BagSave, type Fitting, type ItemId, type Slot } from './inventory';
import { nudge } from './bonds';
import { Underground } from './underground';
import { daysLeft, DAY, MAX_DAYS, courtTime, holdFor, inDays, newPrison, toMax } from './prison';
import { pocket, toBlackmere, type Row } from './inside';
import { ARMOUR_PRICE, CLEAN_PRICE, CONTRACTS, GUARD_PRICE, GUNS, HIT_SECONDS, RIVALS, fenceCut, newCrimeSave, payFor, rankFor, undercroftDoor, upgradeCrime, type ContractId, type CrimeSave, type GunId } from './crime';
import { CANDIDATES, DEPOSIT, HEALTH_COST, TAX_RATES, dailyBill, dailyDrift, giveMomentum, newCivics, presidentName, recordPenalty, tickCivics, type CivicEvent, type Civics, type Decision, type Lever } from './civics';
import { FUEL, METRO, cityHallDoor } from './services';
import { COOL, heistDef, newHeistSave, type HeistId, type HeistSave, type HotGoods, type NoteId } from './heist';
import { dayAt, due as dueNow, find as findAlly, lawyerOf, ALLIES, type Wait } from './lawyer';
import { PROOFS, coolCase, evidence, newCase, recordCrime, sentence, type Interview } from './justice';
import { tried, type Accused } from './defence';
import { CONTACTS, has, isNo, isYes, matchHome, matchUpgradeLevel, wantsBuy, wantsInsuranceTalk, wantsList, wantsRent, wantsRepair, wantsUpgrade, greeting } from './phone';
import { CITY_CELLS, DISTRICT_NAME } from './cityPlan';
import { HOME_SITES, HOME_UPGRADES, STATIC_PLACES, findPlaceByText, homeDoor, type Place } from './places';
import {
  OLD_NAMES,
  defOf,
  CAREERS,
  computeBuyTotal,
  computeMaxSharesForBudget,
  computeSellProceeds,
  EMPLOYEE_ROLES,
  FIRST_NAMES,
  HOUSING,
  MAX_SHARES_PER_ORDER,
  MAX_SHARES_PER_POSITION,
  NPCS,
  roundCent,
  SIDE_HUSTLES,
  STOCKS,
  VENUES,
  WORLD_EVENTS,
} from './catalogs';
import { computeMetrics, getUpgradeCost } from './economy';
import { playSfx } from './audio';
import { PLATE_FEE, plateOf, vanity } from './speed';
import { dateWord, dayOf, feastOn, seasonOf, yearOf } from './seasons';
import { name as nameDocket, strike } from './trial';
import { PER_FILL, TYRE_FEE, claim, fill, newRoads, report, shift, shiftSec, tickRoads, type Hole, type RoadSave } from './roads';
import { WORKSITES, HUSTLE_ROUTES, incomeTax, type JobLegSpec } from './jobs';
import { BOATS, FERRY_FARE, FISH, HIRE_SEC, ROD_PRICE, RUNS, catchValue, isNight, newPort, type Fish, type OwnBoat, type PortSave } from './port';
import { AIR_RUNS, COURSE_PRICE, FAKE_PRICE, FAR_PLACES, PLANE_HIRE_SEC, newFly, planeSpec, runLegs, type FlySave, type PlaneId, type StripId } from './outlands';
import { STUFF, TREATMENT, dropRun, newShady, pickpocketTakes, take, wearOff, type ShadySave, type StuffId } from './shady';
import { DIARY_SEC, GUESTS, TITLES, blockOf, siteOf, fitoutSec, newBoard, newCompany, nextKind, startCosts, type Board, type Deal, type Facts, type Meeting, type MeetingKind, type Plan } from './company';
import { BIOS, PAST, STEPS, newStory, pastKnown, storiesHeard, type Ending, type StorySave } from './stories';
import type {
  EconomyMetrics,
  LifeState,
  PlayerState,
  PricingTier,
  StockRuntime,
  ToastKind,
  ToastMessage,
  WorldEventDef,
} from './types';

const SAVE_KEY = 'averon_standalone_save_v1';

export type StoreUpdateReason = 'tick' | 'action' | 'market';
type Listener = (reason: StoreUpdateReason) => void;
type ToastListener = (toast: ToastMessage) => void;

function createDefaultLife(): LifeState {
  return {
    hunger: 80,
    energy: 85,
    health: 100,
    mood: 70,
    tipsy: 0,
    hangoverSec: 0,
    impoundSec: 0,
    licensePoints: 0,
    junkCount: 0,
    policeCooldownSec: 0,
    totalFines: 0,
    totalSpentVenues: 0,
    drinksTotal: 0,
    mealsTotal: 0,
    blackouts: 0,
    carHealth: 100,
    insured: false,
    crashes: 0,
  };
}

const LETTERS = [
  '"If you find this, the soup recipe is wrong. It needs two onions. I am sorry I shouted. P."',
  '"To whoever: I am nine. I have a dog. Do you have a dog?"',
  '"Day 12. The parrot has learned my wife\'s laugh. I can go on."',
  '"I threw this in so that something of mine would travel. Say hello to wherever it is."',
  '"She said yes. I had to tell somebody. The sea was closest."',
];

export interface ActiveJob {
  kind: 'career' | 'hustle';
  id: string;
  title: string;
  site: string;
  legs: JobLegSpec[];
  legIdx: number;
  doneLegs: number;
  timeLeft: number;
  timeTotal: number;
  base: number;
  fatigue: number;
  holdProg: number;
  energy: number;
  hunger: number;
  /** Paid in dirty cash, and only if you finish. */
  dirty?: boolean;
  /** Somebody already told the police. */
  hot?: boolean;
  /** Which dealer asked. */
  from?: string;
  /** All or nothing: no part pay for half a job. */
  whole?: boolean;
  /** Potholes being filled, one a leg. */
  holes?: number[];
}

export interface CrashImpact {
  severity: 'none' | 'minor' | 'major' | 'severe';
  fire: boolean;
  injured: boolean;
  wrecked: boolean;
}

export interface LifeEvent {
  impact?: CrashImpact;
  /** Cash that went missing. */
  lost?: number;
  type: 'police_stop' | 'crash' | 'impound' | 'blackout' | 'collapse' | 'released' | 'court' | 'lawsuit_judgement';
}

const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

function createDefaultState(): PlayerState {
  const rels: PlayerState['relationships'] = {};
  for (const npc of NPCS) {
    rels[npc.id] = { affinity: 15, stage: 'Acquaintance', interactions: 0 };
  }
  return {
    schemaVersion: 1,
    life: createDefaultLife(),
    cash: 1_000,
    bankBalance: 0,
    lifetimeEarnings: 0,
    businesses: {},
    employees: [],
    housing: {
      currentHomeId: 'starter_apartment',
      ownedHomes: {},
      lastHardshipGrantAt: 0,
    },
    activeCareerId: null,
    careerProgress: {},
    hustleCooldowns: {},
    relationships: rels,
    stockPortfolio: {
      positions: {},
      limitOrders: [],
      realizedPnL: 0,
      totalDividendsEarned: 0,
    },
    newsFeed: [
      {
        category: 'AVERON',
        headline: 'Welcome to AVERON Central District',
        summary: 'Start with $1,000 Cash, build careers, trade on the ASX, and grow staffed enterprises.',
        timestamp: Date.now(),
      },
    ],
  };
}

export class GameStore {
  public state: PlayerState;
  public stocks: Record<string, StockRuntime> = {};
  public clockTime = 17.65; // Starts at Golden Hour sunset
  public marketIndex = 1.0;
  public activeEvent: WorldEventDef | null = null;
  public eventRemainingSec = 0;

  private listeners = new Set<Listener>();
  private toastListeners = new Set<ToastListener>();
  private toastSeq = 0;
  private stockTickCount = 0;
  private wageTickCounter = 0;
  private unpaidWageThisCycle = false;

  /** True when this session picked up an existing save. */
  public readonly hadSave = typeof localStorage !== 'undefined' && !!localStorage.getItem(SAVE_KEY);

  constructor() {
    this.state = this.loadState();
    this.initStocks();
    this.startNextEvent();
  }

  private loadState(): PlayerState {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SAVE_KEY) : null;
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PlayerState>;
        const def = createDefaultState();
        return {
          ...def,
          ...parsed,
          housing: { ...def.housing, ...(parsed.housing ?? {}) },
          stockPortfolio: { ...def.stockPortfolio, ...(parsed.stockPortfolio ?? {}) },
          relationships: { ...def.relationships, ...(parsed.relationships ?? {}) },
          life: { ...createDefaultLife(), ...(parsed.life ?? {}) },
        };
      }
    } catch {
      // ignore corrupt save
    }
    return createDefaultState();
  }

  /** This life is over: nothing may write over the new one. */
  private over = false;
  /** Back to the start. Settings and keys stay; everything you did does not. */
  public startOver(): void {
    this.over = true;
    for (const k of Object.keys(localStorage)) if (/^averon_/.test(k) && !/settings|keys/.test(k)) localStorage.removeItem(k);
    localStorage.setItem(SAVE_KEY, JSON.stringify(createDefaultState()));
  }
  /** The money you had inside comes out with you. */
  private emptyPockets(): void { const k = this.life.prison?.pocket; if (k && k.purse > 0) { this.state.cash += k.purse; k.purse = 0; } }

  public save(): void {
    if (this.over) return;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(SAVE_KEY, JSON.stringify(this.state));
      }
    } catch {
      // ignore storage quota
    }
  }

  public exportSaveJson(): string {
    return JSON.stringify(this.state, null, 2);
  }

  public importSaveJson(raw: string): { success: boolean; message: string } {
    try {
      const parsed = JSON.parse(raw) as Partial<PlayerState>;
      if (typeof parsed.cash !== 'number') {
        return { success: false, message: 'Invalid AVERON save file.' };
      }
      const def = createDefaultState();
      this.state = {
        ...def,
        ...parsed,
        housing: { ...def.housing, ...(parsed.housing ?? {}) },
        stockPortfolio: { ...def.stockPortfolio, ...(parsed.stockPortfolio ?? {}) },
        relationships: { ...def.relationships, ...(parsed.relationships ?? {}) },
      };
      this.save();
      this.emit();
      this.toast('Save Imported', 'Your AVERON profile was restored cleanly.', 'success');
      return { success: true, message: 'Save imported.' };
    } catch {
      return { success: false, message: 'Could not parse JSON save file.' };
    }
  }

  public resetSave(): void {
    this.state = createDefaultState();
    this.save();
    this.emit();
    this.toast('New Profile Started', 'Reset to $1,000 Cash and Starter Apartment.', 'info');
  }

  private initStocks(): void {
    for (const def of STOCKS) {
      let p = def.basePrice;
      const history: number[] = [];
      for (let i = 0; i < 16; i++) {
        const drift = (Math.random() - 0.5) * def.volatility * 0.65;
        p = roundCent(Math.max(def.minPrice, Math.min(def.maxPrice, p * (1 + drift))));
        history.push(p);
      }
      this.stocks[def.ticker] = {
        ticker: def.ticker,
        price: p,
        openPrice: history[0],
        prevPrice: history[history.length - 2],
        history,
        volume: Math.floor(1500 + Math.random() * 6500),
        orderPressure: 0,
        lastRevenueM: def.baseRevenueM,
        lastProfitM: def.baseProfitM,
        lastEarningsText: 'Steady quarterly performance matching analyst expectations.',
      };
    }
  }

  public subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  public onToast(fn: ToastListener): () => void {
    this.toastListeners.add(fn);
    return () => this.toastListeners.delete(fn);
  }

  public emit(reason: StoreUpdateReason = 'action'): void {
    for (const fn of this.listeners) fn(reason);
  }

  public toast(title: string, message: string, kind: ToastKind = 'info'): void {
    this.toastSeq += 1;
    const payload: ToastMessage = { id: this.toastSeq, title, message, kind };
    for (const fn of this.toastListeners) fn(payload);
  }

  public getPortfolioValue(): number {
    let total = 0;
    for (const [ticker, pos] of Object.entries(this.state.stockPortfolio.positions)) {
      if (pos.shares > 0) {
        const price = this.stocks[ticker]?.price ?? 0;
        total += pos.shares * price;
      }
    }
    return roundCent(total);
  }

  public getMetrics(): EconomyMetrics {
    const m = computeMetrics(
      this.state,
      this.getPortfolioValue(),
      this.clockTime,
      this.marketIndex,
      this.activeEvent?.multiplier ?? 1.0,
      this.under.custom
    );
    // Your wellbeing affects how well you run your empire (only scales positive income)
    if (m.profitPerSec > 0) m.profitPerSec = roundCent(m.profitPerSec * this.getWellbeingMultiplier());
    return m;
  }

  public get life(): LifeState {
    if (!this.state.life) this.state.life = createDefaultLife();
    return this.state.life;
  }

  /** Income multiplier from hunger, energy, mood, hangover and being drunk. ~0.5x (neglected) to ~1.07x (looking after yourself). */
  public getWellbeingMultiplier(): number {
    const l = this.life;
    let m = 1;
    m *= l.hunger > 50 ? 1.03 : l.hunger > 20 ? 1 : l.hunger > 0 ? 0.85 : 0.7;
    m *= l.energy > 50 ? 1.02 : l.energy > 20 ? 1 : 0.85;
    m *= l.mood > 70 ? 1.02 : l.mood < 30 ? 0.92 : 1;
    if (l.hangoverSec > 0) m *= 0.85;
    if (l.tipsy >= 40) m *= 0.9;
    if (l.health < 30) m *= 0.85;
    return Math.round(m * 1000) / 1000;
  }

  public getStatusChips(): { label: string; kind: 'warn' | 'bad' | 'good' }[] {
    const l = this.life;
    const out: { label: string; kind: 'warn' | 'bad' | 'good' }[] = [];
    if (l.tipsy >= 70) out.push({ label: 'DRUNK', kind: 'bad' });
    else if (l.tipsy >= 25) out.push({ label: 'TIPSY', kind: 'warn' });
    if (l.hangoverSec > 0) out.push({ label: `HANGOVER ${Math.ceil(l.hangoverSec)}s`, kind: 'bad' });
    if (l.hunger < 20) out.push({ label: 'STARVING', kind: 'bad' });
    else if (l.hunger < 40) out.push({ label: 'HUNGRY', kind: 'warn' });
    if (l.energy < 20) out.push({ label: 'EXHAUSTED', kind: 'bad' });
    if (l.health < 30) out.push({ label: 'UNWELL', kind: 'bad' });
    if (l.impoundSec > 0) out.push({ label: `CAR IMPOUNDED ${Math.ceil(l.impoundSec)}s`, kind: 'bad' });
    if (l.licensePoints > 0) out.push({ label: `LICENSE ${l.licensePoints}/3 pts`, kind: 'warn' });
    const sh = l.shady;
    if (sh?.high) out.push({ label: `HIGH ${sh.high}s`, kind: 'warn' });
    else if (sh?.crash) out.push({ label: 'COMING DOWN', kind: 'bad' });
    if (sh && sh.habit > 50) out.push({ label: 'HOOKED', kind: 'bad' });
    if (out.length === 0) out.push({ label: 'FEELING GOOD', kind: 'good' });
    return out;
  }

  /** Take money for a fine or bill. Takes whatever you can pay if short and returns what was taken. */
  private chargeUpTo(amount: number): number {
    const avail = this.state.cash + this.state.bankBalance;
    const take = Math.min(avail, amount);
    if (take > 0) this.spendCashOrBank(take);
    return roundCent(take);
  }

  /** Called every second. ctx = what the player is doing right now. Returns world-affecting events. */
  public tickLife(ctx: { driving: boolean; speedKmh: number; out?: boolean }): LifeEvent[] {
    const l = this.life, yr = seasonOf(l.day ?? 0);
    const events: LifeEvent[] = [];

    // Needs drain over time
    l.hunger = clamp(l.hunger - 0.07 * yr.hunger);
    l.energy = clamp(l.energy - (l.hangoverSec > 0 ? 0.07 : 0.04) * (ctx.out ? yr.tiring : 1));
    l.mood = clamp(l.mood - 0.012 + yr.mood + (feastOn(l.day ?? 0) ? 0.01 : 0) + (l.hunger > 60 && l.energy > 50 ? 0.01 : 0));

    // Alcohol wears off; a hangover follows a heavy session
    const wasHeavy = l.tipsy >= 40;
    l.tipsy = clamp(l.tipsy - 0.14);
    if (wasHeavy && l.tipsy < 40 && l.hangoverSec <= 0) {
      l.hangoverSec = 150;
      this.toast('Hangover', 'Your head is pounding. Income -15% and you tire faster for 2.5 min. Water, a remedy or sleep helps.', 'warning');
    }
    if (l.hangoverSec > 0) l.hangoverSec = Math.max(0, l.hangoverSec - 1);
    if (l.impoundSec > 0) l.impoundSec = Math.max(0, l.impoundSec - 1);
    if (l.policeCooldownSec > 0) l.policeCooldownSec -= 1;
    if (l.lawsuit) {
      l.lawsuit.sec -= 1;
      if (l.lawsuit.sec <= 0) {
        const owed = Math.round(l.lawsuit.amount * 1.5);
        const paid = this.chargeUpTo(owed);
        this.toast('Court judgement', `You ignored the lawsuit. The court ordered you to pay $${owed.toLocaleString()} (took $${paid.toFixed(0)}).`, 'error');
        l.lawsuit = undefined;
        events.push({ type: 'lawsuit_judgement' });
      }
    }
    if (l.junkCount > 0 && this.wageTickCounter % 60 === 0) l.junkCount -= 1;

    // Neglect has consequences
    if (l.hunger <= 15) l.health = clamp(l.health - 0.05);
    if (l.energy <= 8) l.health = clamp(l.health - 0.03);
    if (l.hunger > 60 && l.energy > 40 && l.tipsy < 25) l.health = clamp(l.health + 0.015);
    if (l.hunger <= 0 && this.wageTickCounter % 30 === 0) {
      this.toast('Starving', 'You are starving. Your business suffers (-30% income). Eat something!', 'error');
    }
    if (l.health <= 0) {
      const bill = this.chargeUpTo(Math.round(400 * this.hospitalFactor()));
      l.health = 40;
      l.hunger = Math.max(l.hunger, 45);
      l.energy = Math.max(l.energy, 45);
      this.toast('Collapsed', `You collapsed and were taken to hospital. Bill: -$${bill.toFixed(0)}. Look after yourself!`, 'error');
      this.pushNews('Health', 'Business owner hospitalised', 'AVERON citizens urged to eat, rest and look after their health.');
      if ((l.jailSec ?? 0) <= 0) events.push({ type: 'collapse' });
    }

    // Prison sentence & police chase timers
    if ((l.jailSec ?? 0) > 0) {
      l.jailSec = Math.max(0, (l.jailSec ?? 0) - 1);
      if (l.jailSec === 0 && this.law.remand && this.law.docket) { this.crime.custody = true; events.push({ type: 'court' }); }
      else if (l.jailSec === 0) {
        this.emptyPockets();
        delete l.prison;
        this.toast('Released', 'Your sentence is served. Stay out of trouble.', 'success');
        events.push({ type: 'released' });
      }
    }

    // Blackout
    if (l.tipsy >= 100) {
      l.tipsy = 45;
      l.blackouts += 1;
      l.hangoverSec = Math.max(l.hangoverSec, 200);
      l.health = clamp(l.health - 10);
      l.mood = clamp(l.mood - 10);
      const lost = this.chargeUpTo(Math.min(1500, Math.max(60, this.state.cash * 0.12)));
      this.toast('Blackout!', `You passed out. You woke up with -$${lost.toFixed(0)} missing and a rough head. (-10 health)`, 'error');
      this.pushNews('City', 'Pub patron passes out', 'Another night out gone wrong in AVERON Central.');
      events.push({ type: 'blackout', lost });
      playSfx('blackout');
    }

    // Drink driving: police stops, crashes, impound
    if (ctx.driving && l.tipsy >= 25) {
      if (l.policeCooldownSec <= 0 && ctx.speedKmh > 15 && (l.jailSec ?? 0) <= 0 && Math.random() < 0.012 + l.tipsy * 0.0004) {
        l.policeCooldownSec = 60;
        this.toast('Police Stop!', 'Blue lights behind you. Pull over and talk to the officer.', 'error');
        events.push({ type: 'police_stop' });
        playSfx('siren');
      } else if (l.tipsy >= 60 && ctx.speedKmh > 60 && Math.random() < 0.015) {
        const impact = this.applyImpact(Math.max(ctx.speedKmh, 62));
        events.push({ type: 'crash', impact });
        playSfx('crash');
      }
    }

    return events;
  }

  /** Buy something at a city venue. All validation and effects happen here. */
  public buyVenueItem(venueId: string, itemId: string): { success: boolean; message: string } {
    const venue = VENUES.find((v) => v.id === venueId);
    const item = venue?.items.find((i) => i.id === itemId);
    if (!venue || !item) return { success: false, message: 'Not available.' };
    const l = this.life;

    if (item.alcohol && l.tipsy >= 85) {
      this.toast(venue.name, "The bartender cuts you off: 'You've had plenty. Have some water.'", 'warning');
      return { success: false, message: 'Cut off by the bartender.' };
    }
    if (item.hunger && item.hunger > 0 && l.hunger >= 98 && !item.alcohol) {
      this.toast(venue.name, "You're completely full.", 'info');
      return { success: false, message: 'Full.' };
    }
    if (!this.spendCashOrBank(item.price)) {
      this.toast(venue.name, `You can't afford ${item.name} ($${item.price}).`, 'warning');
      return { success: false, message: 'Not enough cash.' };
    }

    l.totalSpentVenues = roundCent(l.totalSpentVenues + item.price);
    if (item.hunger) {
      l.hunger = clamp(l.hunger + item.hunger);
      l.mealsTotal += 1;
    }
    if (item.energy) l.energy = clamp(l.energy + item.energy);
    if (item.health) l.health = clamp(l.health + item.health);
    if (item.mood) l.mood = clamp(l.mood + item.mood);
    if (item.tipsy) {
      // Eating before drinking softens the hit, drinking on an empty stomach hits harder
      let t = item.tipsy;
      if (t > 0) t *= l.hunger > 60 ? 0.8 : l.hunger < 25 ? 1.3 : 1;
      l.tipsy = clamp(l.tipsy + t, 0, 105);
    }
    if (item.alcohol) l.drinksTotal += 1;
    if (item.hangoverCureSec) l.hangoverSec = Math.max(0, l.hangoverSec - item.hangoverCureSec);
    if (item.sleep === 'night') this.clockTime = 7.5;
    else if (item.sleep === 'nap') this.clockTime = (this.clockTime + 1) % 24;

    let note = '';
    if (item.junk) {
      l.junkCount += 1;
      if (l.junkCount > 6) {
        l.health = clamp(l.health - 4);
        l.mood = clamp(l.mood - 4);
        note = ' Too much fast food - you feel awful (-4 health).';
      }
    }
    if (item.alcohol && l.tipsy >= 40) note = ' You are getting drunk. Do not drive!';

    this.save();
    this.emit();
    playSfx(item.alcohol ? 'clink' : 'buy');
    const msg = `${item.name} (-$${item.price}).${note}`;
    this.toast(venue.name, msg, note ? 'warning' : 'success');
    return { success: true, message: msg };
  }

  // ---------- Police, prison, and social actions ----------
  /** Player complies at a traffic stop. Returns true if they get arrested. */
  public policeComply(): { arrested: boolean } {
    const l = this.life;
    const fine = Math.round(300 + l.tipsy * 5);
    const paid = this.chargeUpTo(fine);
    l.totalFines += paid;
    l.licensePoints += 1;
    this.toast('Fined', `Drink driving fine: -$${paid.toFixed(0)}. License points ${l.licensePoints}/3.`, 'error');
    if (l.licensePoints >= 3) {
      l.licensePoints = 0;
      l.impoundSec = 240;
      const tow = this.chargeUpTo(600);
      l.totalFines += tow;
      this.toast('Car Impounded', `Too many points. Your GT is impounded for 4 minutes. Tow fee -$${tow.toFixed(0)}.`, 'error');
    }
    const arrested = l.tipsy >= 75;
    this.save();
    this.emit();
    return { arrested };
  }

  /** What it says on your car. Every player gets their own. */
  public get plate(): string { return (this.life.plate ??= plateOf(100000 + Math.floor(Math.random() * 900000))); }
  public buyPlate(words: string): boolean {
    const v = vanity(words);
    if (!v) { this.toast('Number plate', 'Between 2 and 8 letters or numbers. They would not fit your whole sentence on.', 'warning'); return false; }
    if (!this.payFor(PLATE_FEE, 'Personal plate')) return false;
    this.life.plate = v; this.save(); this.emit();
    return true;
  }
  /** Points on the licence. Three, and they take the car for a while. */
  private addPoints(n: number): void {
    const l = this.life;
    l.licensePoints += n;
    if (l.licensePoints < 3) return;
    l.licensePoints = 0;
    l.impoundSec = 240;
    const tow = this.chargeUpTo(600);
    l.totalFines += tow;
    this.toast('Car impounded', `Three points. Your GT is impounded for 4 minutes. Tow fee -$${tow.toFixed(0)}.`, 'error');
  }
  public ticket(fine: number, points: number, what: string): void {
    const paid = this.chargeUpTo(fine);
    this.life.totalFines += paid;
    if (points) this.addPoints(points);
    if (this.life.impoundSec <= 0) this.toast('Ticket', `${what[0].toUpperCase()}${what.slice(1)}. -$${paid.toFixed(0)}${points ? `, ${this.life.licensePoints} of 3 points on your licence` : ''}.`, 'warning');
    this.save(); this.emit();
  }

  public startWanted(): void {
    this.life.fledStop = true;
  }

  public escapeChase(): void {
    const l = this.life;
    l.fledStop = false;
    l.licensePoints += 2;
    const paid = this.chargeUpTo(500);
    l.totalFines += paid;
    this.toast('Escaped', `You lost the police but they got your plate. Reckless driving fine -$${paid.toFixed(0)}, +2 license points.`, 'warning');
    if (l.licensePoints >= 3) {
      l.licensePoints = 0;
      l.impoundSec = 240;
      this.toast('Car Impounded', 'Too many points. Your GT is impounded for 4 minutes.', 'error');
    }
    this.save();
    this.emit();
  }

  public arrest(reason: string, stars = 0, less = 0): void {
    const l = this.life;
    l.fledStop = false;
    this.law.seized = null;
    this.serve(Math.max(DAY, holdFor(stars, l.tipsy >= 70, reason === 'chase') - less * DAY), false);
    const c = this.crime;
    if (stars > 0) c.busts++;
    this.endBail();
    delete this.law.docket;
    c.case = newCase();
    c.custody = false;
    l.noBail = false;
    if (c.dirty > 0) {
      this.toast('Evidence seized', `Police took $${c.dirty.toLocaleString()} in dirty cash.`, 'error');
      c.dirty = 0;
    }
    l.arrests = (l.arrests ?? 0) + 1;
    l.tipsy = Math.min(l.tipsy, 25);
    const paid = this.chargeUpTo(400 + stars * 150);
    l.totalFines += paid;
    this.toast('ARRESTED', `You were arrested (${reason}). Sentence: ${inDays(l.jailSec ?? 0)} in Greywater, fine -$${paid.toFixed(0)}. Your empire keeps running, but you are not there to run it.`, 'error');
    this.pushNews('Crime', 'Tycoon arrested', 'AVERON police arrested a local business owner this evening.');
    this.save();
    this.emit();
  }

  // ------------- The Republic: elections, policy, bills -------------

  public get civics(): Civics {
    return (this.life.civics ??= newCivics());
  }

  /** Business tax is set by whoever is president. */
  public get taxRate(): number {
    return TAX_RATES[this.civics.policy.tax];
  }

  public get record(): number {
    return recordPenalty(this.life.arrests ?? 0, evidence(this.crime.case));
  }

  public tickCivicSecond(): CivicEvent {
    const c = this.civics;
    const ev = tickCivics(c, this.record);
    if (ev === 'campaign') this.pushNews('Politics', 'The race for president is on', 'Candidates have started touring the districts. Polls open in a few minutes.');
    if (ev === 'vote') this.pushNews('Politics', 'Polls are open', 'Queues are forming at City Hall.');
    if (ev === 'result' && c.last) {
      const w = presidentName(c.last.winner);
      this.pushNews('Politics', c.last.winner === 'you' ? 'You are the new president' : `${w} wins the presidency`, `A margin of ${c.last.margin.toLocaleString()} votes. Business tax is now ${Math.round(this.taxRate * 100)}%.`);
      this.save();
      this.emit();
    }
    return ev;
  }

  /** Midnight: bills arrive, the papers print, the city drifts. */
  public newDay(): void {
    const c = this.civics;
    this.life.day = (this.life.day ?? 0) + 1;
    dailyDrift(c, Math.min(18, (this.life.arrests ?? 0) + this.crime.jobs * 0.4));
    const home = HOUSING.find((h) => h.id === this.state.housing.currentHomeId);
    const day = this.life.day, yr = seasonOf(day), feast = feastOn(day);
    if (dayOf(day) === 1) {
      this.toast(`${yr.name} is here`, `${yr.up} ${yr.down}`, 'info');
      this.pushNews('City', `${yr.name} arrives in AVERON`, yr.open);
    }
    if (feast) {
      this.toast(feast.name, `${feast.text} Businesses are up ${Math.round((feast.trade - 1) * 100)}% today.`, 'success');
      this.pushNews('City', `Today is ${feast.name}`, feast.text);
    }
    const bill = Math.round(dailyBill(home?.valuation ?? 0, c) * yr.bills);
    c.bills += bill;
    if (c.bills > bill * 4) {
      this.life.mood = clamp(this.life.mood - 12);
      this.toast('Final notice', `$${c.bills.toLocaleString()} of household bills are overdue. The power is off at home (-12 mood a day until you pay).`, 'error');
    } else this.toast('Bills', `Power, water and council charge: $${bill}. Pay in City (C).`, 'info');
    if (c.president === 'you') {
      this.state.cash = roundCent(this.state.cash + 2500);
      this.toast('Presidential salary', `+$2,500. Approval ${Math.round(c.approval)}%.`, 'success');
      if (c.approval < 14) this.removeFromOffice('Recalled by voters');
    }
    this.pushNews('City', c.economy > 60 ? 'Shops report a strong day' : c.economy < 35 ? 'More empty shopfronts downtown' : 'Another steady day for business', `Approval of the president stands at ${Math.round(c.approval)}%. Safety index ${Math.round(c.safety)}, public mood ${Math.round(c.mood)}.`);
    this.save();
    this.emit();
  }

  public payBills(): void {
    const c = this.civics;
    if (c.bills <= 0 || !this.payFor(c.bills, 'Bills')) return;
    this.toast('Bills paid', `-$${c.bills.toLocaleString()}. All square.`, 'success');
    c.bills = 0;
    this.save();
    this.emit();
  }

  public vote(id: string): boolean {
    const c = this.civics;
    if (c.phase !== 'vote' || c.voted) return false;
    c.voted = id;
    this.life.mood = clamp(this.life.mood + 4);
    this.toast('Vote cast', 'Your ballot is in the box.', 'success');
    playSfx('coin');
    this.save();
    this.emit();
    return true;
  }

  public donate(id: string): void {
    if (this.civics.phase !== 'campaign' || !this.payFor(1000, 'Donation')) return;
    giveMomentum(this.civics, id, 0.14);
    this.toast('Donation', `$1,000 to ${CANDIDATES.find((k) => k.id === id)?.name}. Their posters go up overnight.`, 'success');
    this.save();
    this.emit();
  }

  public runForPresident(): boolean {
    const c = this.civics;
    if (c.phase !== 'campaign' || c.running || (this.life.jailSec ?? 0) > 0 || !this.payFor(DEPOSIT, 'Candidate deposit')) return false;
    c.running = true;
    this.pushNews('Politics', 'Business owner enters the race', this.record > 0.4 ? 'Opponents were quick to bring up the police record.' : 'An outsider with money and a plan.');
    this.toast('You are on the ballot', 'Set your platform, hold rallies and win the debate.', 'success');
    this.save();
    this.emit();
    return true;
  }

  public setLever(k: Lever, v: number): void {
    const c = this.civics;
    v = Math.max(0, Math.min(4, v));
    if (c.phase !== 'term' && c.running) c.plan[k] = v;
    else if (c.president === 'you' && c.changedAt >= 1) {
      c.policy[k] = v;
      c.changedAt = 0;
      this.toast('Signed into law', 'It takes a few days for the city to feel it.', 'success');
    } else return;
    this.save();
    this.emit();
  }

  public buyAds(): void {
    if (!this.civics.running || !this.payFor(2000, 'TV adverts')) return;
    giveMomentum(this.civics, 'you', 0.16);
    this.toast('On air', 'Your face is on every screen tonight.', 'success');
    this.save();
    this.emit();
  }

  public decide(d: Decision, i: number): string {
    const o = d.options[i];
    const c = this.civics;
    for (const k of Object.keys(o.fx) as (keyof typeof o.fx)[]) c[k] = Math.max(0, Math.min(100, c[k] + (o.fx[k] ?? 0)));
    this.save();
    this.emit();
    return o.say;
  }

  public removeFromOffice(why: string): void {
    const c = this.civics;
    if (c.president !== 'you') return;
    c.president = 'calder';
    c.approval = 50;
    c.t = Math.min(c.t, 60);
    this.toast(why, 'You are no longer president. A new election is called.', 'error');
    this.pushNews('Politics', `President out: ${why.toLowerCase()}`, 'Ines Calder returns as caretaker until the vote.');
    this.save();
    this.emit();
  }

  /** Buy fuel a little at a time while the pump runs. */
  public payFuel(cost: number): boolean {
    return this.spendCashOrBank(roundCent(cost));
  }

  public hospitalFactor(): number {
    return HEALTH_COST[this.civics.policy.health];
  }

  // ------------- Underworld: dirty cash, respect, injuries -------------

  /** Trust, crew, operations, the people below, and prison. */
  public readonly under = new Underground(this);

  public get crime(): CrimeSave {
    const c = this.life.crime;
    if (c && !c.ops) this.life.crime = upgradeCrime(c); // older saves are missing the newer fields
    return (this.life.crime ??= newCrimeSave());
  }

  public addDirty(amount: number, what: string): void {
    this.crime.dirty += amount;
    this.toast(what, `+$${amount.toLocaleString()} dirty cash. Take it to the fence before the police take it off you.`, 'success');
    playSfx('coin');
    this.save();
    this.emit();
  }

  /** Turn dirty cash into spendable money, minus the fence's cut. */
  public fenceDirty(discount = 0): number {
    const c = this.crime;
    if (c.dirty <= 0) return 0;
    const clean = Math.round(c.dirty * (1 - Math.max(0.06, fenceCut(c.rep) - discount)));
    if (c.dirty >= 4000) this.under.seenBy('wash', Math.min(3, c.dirty / 8000));
    c.fenced += c.dirty;
    c.dirty = 0;
    this.state.cash = roundCent(this.state.cash + clean);
    this.toast('Fenced', `+$${clean.toLocaleString()} clean cash.`, 'success');
    playSfx('buy');
    this.save();
    this.emit();
    return clean;
  }

  public contractDone(id: ContractId): void {
    const def = CONTRACTS.find((k) => k.id === id)!;
    const c = this.crime;
    const pay = payFor(def, c.rep);
    const before = rankFor(c.rep);
    c.rep += def.gain;
    c.jobs++;
    if (c.inside) this.under.addStanding(4);
    if (def.clean) {
      this.state.cash = roundCent(this.state.cash + pay);
      this.life.mood = clamp(this.life.mood + 15);
      this.toast(`${def.title}: done`, `The family paid you $${pay.toLocaleString()}. +${def.gain} respect.`, 'success');
    } else this.addDirty(pay, `${def.title}: done, +${def.gain} respect`);
    if (rankFor(c.rep) !== before) this.toast('New reputation', rankFor(c.rep), 'success');
    playSfx('cheer');
    this.save();
    this.emit();
  }

  public crimeEscaped(stars: number): void {
    const c = this.crime;
    c.escapes++;
    c.rep += 1;
    c.bestStars = Math.max(c.bestStars, stars);
    if (stars >= 3) this.under.seenBy('stars');
    if (this.life.fledStop) this.escapeChase();
    this.save();
  }

  /** Pay in dirty cash first, then clean. */
  public payDirty(cost: number): boolean {
    const c = this.crime;
    const dirty = Math.min(c.dirty, cost);
    if (this.state.cash + this.state.bankBalance < cost - dirty) {
      this.toast('Not enough', `That costs $${cost.toLocaleString()}.`, 'warning');
      playSfx('error');
      return false;
    }
    c.dirty -= dirty;
    if (cost > dirty) this.spendCashOrBank(cost - dirty);
    playSfx('buy');
    this.save();
    this.emit();
    return true;
  }

  public payFor(cost: number, what: string): boolean {
    if (!this.spendCashOrBank(cost)) {
      this.toast(what, `You need $${cost.toLocaleString()} in clean money.`, 'warning');
      playSfx('error');
      return false;
    }
    playSfx('coin');
    this.save();
    return true;
  }

  public buyGun(id: GunId): void {
    const g = GUNS.find((q) => q.id === id)!;
    const c = this.crime;
    const own = c.guns[id] !== undefined;
    if (!this.payDirty(own ? g.ammoPrice : g.price)) return;
    c.guns[id] = Math.min(g.pack * 5, (c.guns[id] ?? 0) + g.pack);
    const b = this.life.bag ?? newBag(), had = b[g.slot];
    if (!own) this.bag.care[id] = newCare();
    const held = this.bag[g.slot] === id;
    this.toast(own ? 'Rounds bought' : `${g.name} is yours`, own ? `+${g.pack} rounds.` : held ? `Press ${g.slot === 'side' ? 2 : 3} to draw it, right mouse to aim, click to fire.` : `You already carry the ${GUNS.find((q) => q.id === had)?.name}, so Silas has put this one away for you. Press I to swap.`, 'success');
    this.save();
    this.emit();
  }

  // ------------- What you carry -------------

  public get bag(): BagSave {
    const b = (this.life.bag ??= newBag());
    settleBag(b, this.crime);
    return b;
  }

  /** Is the gun you are using a quiet one? */
  public hushed(id: GunId | null | undefined): boolean { return !!id && !!this.bag.care[id]?.quiet; }
  public wearing(id: ItemId): boolean { return this.bag.worn.includes(id); }

  public holster(slot: Slot, id: GunId | null): void {
    this.bag[slot] = id;
    this.save();
    this.emit();
  }

  public fitGun(id: GunId, f: Fitting): void {
    const care = this.bag.care[id];
    if (!care || care[f] || !this.payDirty(FITTINGS[f].price)) return;
    care[f] = true;
    this.save();
    this.emit();
  }

  public giveItem(id: ItemId, n = 1): boolean {
    if (roomFor(this.bag, this.crime, id) < n) return false;
    put(this.bag.items, id, n);
    this.save();
    this.emit();
    return true;
  }
  public takeItem(id: ItemId): boolean {
    const b = this.bag;
    if (!b.items[id]) return false;
    put(b.items, id, -1);
    if (!b.items[id]) b.worn = b.worn.filter((q) => q !== id);
    this.save();
    this.emit();
    return true;
  }
  public buyItem(id: ItemId, dirty: boolean): void {
    const d = itemDef(id);
    if (roomFor(this.bag, this.crime, id) < 1) { this.toast(d.name, 'No room for it.', 'warning'); return; }
    if (dirty ? !this.payDirty(d.price) : !this.payFor(d.price, d.name)) return;
    this.giveItem(id);
  }
  public moveItem(id: ItemId, to: 'bag' | 'stash'): void {
    const b = this.bag;
    if (to === 'stash') { if (this.takeItem(id)) put(b.stash, id, 1); } else if (b.stash[id] && this.giveItem(id)) put(b.stash, id, -1);
    this.save();
    this.emit();
  }
  public wearItem(id: ItemId): void {
    const b = this.bag;
    b.worn = b.worn.includes(id) ? b.worn.filter((q) => q !== id) : [...b.worn, id];
    this.save();
    this.emit();
  }

  /** Things you do to yourself. Anything to do with a car is up to the world. Returns false if there was no point. */
  public useOnSelf(id: ItemId): boolean {
    const l = this.life, c = this.crime, b = this.bag, no = (why: string): boolean => { this.toast(itemDef(id).name, why, 'info'); return false; };
    if (!b.items[id]) return false;
    if (id === 'bandage' || id === 'medkit') { if (l.health >= 100) return no('You are fine.'); l.health = clamp(l.health + (id === 'medkit' ? 60 : 22)); }
    else if (id === 'plate') { if (c.armour >= 100) return no('Your vest is already full.'); c.armour = Math.min(100, c.armour + 50); }
    else if (id === 'bar') { l.hunger = clamp(l.hunger + 22); l.energy = clamp(l.energy + 6); }
    else if (id === 'water') { l.hunger = clamp(l.hunger + 4); l.energy = clamp(l.energy + 6); l.tipsy = clamp(l.tipsy - 10); }
    else if (id === 'oil') { const g = [b.side, b.long].filter((q): q is GunId => !!q); if (!g.some((q) => b.care[q]!.wear > 0.02)) return no(g.length ? 'They are clean already.' : 'You have no guns on you.'); for (const q of g) b.care[q]!.wear = 0; }
    else return false;
    this.takeItem(id);
    playSfx(id === 'plate' || id === 'oil' ? 'rack' : id === 'water' ? 'clink' : 'buy');
    return true;
  }

  public takeAmmo(id: GunId, n: number): number {
    const c = this.crime;
    const k = Math.min(n, c.guns[id] ?? 0);
    if (k > 0) c.guns[id] = (c.guns[id] ?? 0) - k;
    return k;
  }

  public buyArmour(): void {
    if (this.crime.armour >= 100 || !this.payDirty(ARMOUR_PRICE)) return;
    this.crime.armour = 100;
    this.save();
    this.emit();
  }

  /** Silas makes the ballistics problem go away. */
  public cleanGuns(): void {
    if (!this.crime.case.proof.ballistics || !this.payDirty(CLEAN_PRICE)) return;
    delete this.crime.case.proof.ballistics;
    this.toast('Clean', 'New barrels, no history. The lab has nothing to match.', 'success');
    this.save();
    this.emit();
  }

  public hireGuards(): boolean {
    return this.payDirty(GUARD_PRICE);
  }

  public hitPrice(id: string): number {
    const r = RIVALS.find((q) => q.id === id)!;
    return Math.round((r.price * (1 + 0.5 * (this.crime.gone[id] ?? 0))) / 50) * 50;
  }

  /** Pay Kane's people to deal with a rival boss. */
  public orderHit(id: string): void {
    const c = this.crime;
    if (c.hits.some((h) => h.id === id) || !this.payDirty(this.hitPrice(id))) return;
    c.hits.push({ id, at: HIT_SECONDS });
    recordCrime(c.case, 'conspiracy', { witnesses: 0, cop: false, gun: false, quiet: false, car: false, phone: true });
    this.toast('It is arranged', 'You will hear from Kane. Remember that calls leave records.', 'warning');
    this.save();
    this.emit();
  }

  /** Somebody who went for you has been arrested, because somebody else saw it and rang. */
  public nabbed(a: { name: string; seed?: number; gang: boolean; hurt: number; saw: number; by: string }): void {
    const l = (this.law.theirs ??= []);
    l.push({ name: a.name, seed: a.seed, gang: a.gang, hurt: a.hurt, saw: a.saw, due: 100 + Math.random() * 60 });
    if (l.length > 4) l.shift();
    const f = this.crime.case.fight;
    if (f && (f.seed !== undefined ? f.seed === a.seed : f.gang && a.gang)) f.nabbed = true;
    const who = a.name[0].toUpperCase() + a.name.slice(1);
    this.toast('Arrested, and it is not you', `${who} is going to the police station. ${a.by || 'Somebody'} saw who started it, and said so.`, 'success');
    this.save();
    this.emit();
  }
  /** Their case comes up. You get told how it went. */
  private theirDay(): void {
    const l = this.law.theirs;
    if (!l?.length) return;
    for (const a of [...l] as Accused[]) {
      if ((a.due -= 1) > 0) continue;
      l.splice(l.indexOf(a), 1);
      const r = tried(a), who = a.name[0].toUpperCase() + a.name.slice(1);
      if (r.guilty) { this.state.cash += r.pay; this.toast('Guilty of attacking you', `${who} was found guilty this morning. ${a.saw > 1 ? 'The witnesses all turned up.' : 'The witness turned up.'} The court has awarded you $${r.pay.toLocaleString()}.`, 'success'); }
      else this.toast('They got off', `${who} was let go. The witness could not be sure. Be careful for a while.`, 'warning');
      this.emit();
    }
  }

  /** Once a second while you are free. */
  public tickCrime(): { summons: boolean; ambush: boolean } {
    const c = this.crime;
    let ambush = false;
    for (const h of [...c.hits]) {
      h.at -= 1;
      if (h.at > 0) continue;
      c.hits.splice(c.hits.indexOf(h), 1);
      const r = RIVALS.find((q) => q.id === h.id)!;
      if (Math.random() < r.chance) {
        const pay = Math.round(r.payout * (1 + 0.4 * (c.gone[r.id] ?? 0)));
        c.gone[r.id] = (c.gone[r.id] ?? 0) + 1;
        c.rep += r.gain;
        this.pushNews('Crime', `${r.name} found dead`, 'Police say the killing looks professional. Homicide detectives are asking for witnesses.');
        this.addDirty(pay, `${r.name} is gone. You take over the crew's earnings`);
      } else {
        this.toast('It went wrong', `${r.name} survived and knows who paid. Watch your back.`, 'error');
        ambush = true;
      }
    }
    this.theirDay();
    return { summons: !this.law.bail && !this.law.docket && coolCase(c.case, 1) === 'summons', ambush }; // nothing goes cold with a date in court
  }

  // ------------- Bail, parole and going over the wall -------------

  public get law(): LawSave {
    if (this.life.law?.count === undefined) this.life.law = { ...newLaw(), ...this.life.law };
    const d = this.life.law!.docket;
    if (d && !d.named) nameDocket(d, this.crime.case, this.life.law!.said); // saved before the points had names
    return this.life.law!;
  }

  public get roads(): RoadSave { return (this.life.roads ??= newRoads()); }

  /** One second for the roads. */
  public tickRoads(rain: number, at: { x: number; z: number }): void {
    const { done } = tickRoads(this.roads, { spend: this.civics.policy.transit, rain, at, keep: this.job?.holes });
    if (done.some((q) => Math.hypot(q.x - at.x, q.z - at.z) < 160)) this.toast('Road open', 'The crew have packed up and the lane is clear.', 'success');
  }
  /** Your wheel found one. Damage, a burst tyre, and a cheque from the council if they already knew. */
  public hitHole(h: Hole, kmh: number, burst: boolean, own: boolean): void {
    if (own && kmh > 0) this.life.carHealth = clamp(this.getCarHealth() - kmh * 0.16);
    if (burst) this.toast('Tyre gone', `The car will drag until you change it. Use a repair kit from your bag, or hold F at a petrol station for $${TYRE_FEE}.`, 'warning');
    if (!own || (kmh < 8 && !burst)) return;
    const paid = claim(h);
    if (paid) { this.earn(paid); this.toast('Council claim', `They already knew about that pothole. They have paid you $${paid} for the damage.`, 'success'); }
  }
  public reportHole(id: number): void {
    const r = report(this.roads, id);
    if (r === 'ok') this.toast('Reported', 'The council has it on the list. If it wrecks your car after this, they pay.', 'success');
    else this.toast('Pothole', r === 'already' ? 'The council already knows. A crew will get to it.' : 'Somebody has already mended this one.', 'info');
    this.save();
  }
  /** A shift with the road crew: real holes, paid by the hole. */
  public startRoadShift(at: { x: number; z: number }): boolean {
    const why = this.canWork(), holes = why ? [] : shift(this.roads, at);
    if (!holes.length) { this.toast('Road crew', why ?? 'Not a hole left in the city. Come back after some rain.', 'warning'); return false; }
    const sec = shiftSec(holes, at);
    this.job = { kind: 'hustle', id: 'road_crew', title: 'Road crew', site: 'City', legs: holes.map((h) => ({ label: 'Fill the pothole', x: h.x, z: h.z, hold: 4 + h.depth })), holes: holes.map((h) => h.id), legIdx: 0, doneLegs: 0, timeLeft: sec, timeTotal: sec, base: PER_FILL * holes.length, fatigue: 1, holdProg: 0, energy: 14, hunger: 10 };
    this.toast('Road crew', `${holes.length} holes to fill, $${PER_FILL} each. Drive to the marker, get out and hold F. Mind the traffic.`, 'info');
    this.emit();
    return true;
  }

  /** Leave court on bail. False if you could not find the money. */
  public grantBail(r: Ruling, h: Hearing, iv: Interview, bond: boolean): boolean {
    if (r.kind === 'refused') return false;
    const amount = r.kind === 'bail' ? r.amount : 0;
    if (amount && !this.payFor(bond ? bondFee(amount) : amount, bond ? 'Dusty Bonds' : 'Bail')) return false;
    this.law.bail = { amount, bond, due: COURT_IN, curfew: h.curfew, unarmed: h.unarmed, breach: 0, iv: { ...iv }, ...(this.law.docket?.prep ?? { investigator: false, motion: false, leaned: false }) };
    this.crime.custody = false;
    this.toast('Out on bail', amount ? `${bond ? 'Dusty Bonds has put up' : 'You have paid'} $${amount.toLocaleString()}. Press L to see your case.` : 'You are out on your word. Press L to see your case.', 'success');
    this.pushNews('Courts', 'Tycoon walks out on bail', amount ? `A judge set bail at $${amount.toLocaleString()}. There were cameras, and somebody threw a sandwich.` : 'A judge let the defendant go home until the trial.');
    this.save();
    this.emit();
    return true;
  }
  /** Court has risen for now. The same bail carries on until the next date. */
  public extendBail(due: number): void {
    const b = this.law.bail;
    if (b) { b.due = due; b.breach = 0; }
    this.crime.custody = false;
    this.save();
    this.emit();
  }
  /** There is a date now. The clock runs while you live, and your lawyer works while it runs. Without bail you do the living in Greywater. */
  public setDate(w: Wait): void {
    const d = this.law.docket!, b = this.law.bail;
    d.wait = w;
    if (b) return this.extendBail(w.total);
    this.remandTo(w.total);
  }
  private remandTo(sec: number): void {
    const l = this.life, law = this.law, c = this.crime;
    if (!law.remand) {
      law.seized = this.strip();
      if (c.dirty > 0) { law.seized.dirty = c.dirty; c.dirty = 0; }
    }
    if (!l.prison) { l.prison = newPrison(false); pocket(l.prison).purse = 40; }
    l.jailSec = sec;
    l.noBail = true;
    Object.assign(law, { remand: true, full: 0, heard: false, worked: false, count: 0, breaking: false });
    c.custody = false;
    this.save();
    this.emit();
  }
  /** Everything on you goes in a bag with your name on it. */
  private strip(): Seized {
    const c = this.crime, out: Seized = { guns: {}, care: {}, items: {}, dirty: 0 }, before = { ...this.bag.items };
    for (const id of carried(this.bag)) { out.guns[id] = c.guns[id] ?? 0; out.care[id] = this.bag.care[id]; }
    for (const q of searched(this.bag, c).items) out.items[q] = before[q];
    return out;
  }
  private giveBack(s: Seized): void {
    const b = this.bag, c = this.crime;
    for (const id of Object.keys(s.guns) as GunId[]) { c.guns[id] = Math.max(c.guns[id] ?? 0, s.guns[id]!); b.care[id] = s.care[id] ?? newCare(); const slot = GUNS.find((q) => q.id === id)!.slot; b[slot] = b[slot] ?? id; }
    for (const id of Object.keys(s.items) as ItemId[]) put(b.items, id, s.items[id]!);
    c.dirty += s.dirty;
  }
  /** Going up the stairs to court, or home on bail after all. What they took is yours until somebody says otherwise. */
  public endRemand(home = false): void {
    const l = this.life, law = this.law;
    if (!law.remand) return;
    l.jailSec = 0;
    if (law.seized) { this.giveBack(law.seized); law.seized = null; }
    if (home) { law.remand = false; l.noBail = false; this.emptyPockets(); delete l.prison; }
  }
  /** One second of the wait. Says what your lawyer has got done, and lets the calendar turn. */
  public tickWait(rnd: () => number = Math.random): { title: string; text: string; tone: 'success' | 'warning' | 'info' }[] {
    const law = this.law, d = law.docket, w = d?.wait, left = law.bail?.due ?? (law.remand ? this.life.jailSec ?? 0 : null);
    if (!d || !w || left === null || this.crime.custody) return [];
    const l = this.life, now = dayAt(w, left);
    if ((l.day ?? 0) < now) {
      const was = (l.day ?? 0) - w.from;
      if (!law.bail) d.held += Math.min(now - (l.day ?? 0), Math.max(0, w.months - was));
      this.passMonths(now - (l.day ?? 0));
    }
    const who = lawyerOf(d).name, out: ReturnType<GameStore['tickWait']> = [], m = d.months - w.months + Math.max(0, (l.day ?? 0) - w.from);
    const tell = (title: string, text: string, tone: 'success' | 'warning' | 'info', log = text): void => { out.push({ title, text, tone }); (d.log ??= []).push({ m, text: log }); if (d.log.length > 14) d.log.splice(0, d.log.length - 14); };
    for (const t of dueNow(w, left)) {
      if (t.kind === 'delay') tell(`${who}: the date has moved`, t.text!, 'warning', `Put back. ${t.text}`);
      else if (t.kind === 'chat' || t.kind === 'bill') tell(who, t.text!, 'info');
      else if (t.kind === 'notes') { d.prep.investigator = true; if (law.bail) law.bail.investigator = true; tell(who, 'I have been through every one of their witnesses. There is something wrong with all of them, and now I know what.', 'success'); }
      else if (t.kind === 'motion') { const k = this.throwOut(rnd); d.prep.motion = true; if (law.bail) law.bail.motion = true; tell(who, k ? `Good morning. The jury will never hear about the ${PROOFS[k].label.toLowerCase()}. The judge threw it out.` : 'I tried to get some of it thrown out. The judge was not having it.', k ? 'success' : 'info'); }
      else if (t.kind === 'find') { const a = findAlly(d, this.crime.case, (law.said ??= []), rnd); if (a) tell(who, ALLIES[a.id].found[Math.floor(rnd() * ALLIES[a.id].found.length)], 'success'); }
      else if (t.kind === 'offer') { const s = sentence(this.crime.case, d.trust, true), k = 0.95 + rnd() * 0.25; d.offer = { sec: s.sec * k, fine: Math.round(s.fine * k) }; tell(who, `The prosecutor has rung. If you plead guilty it is ${inDays(courtTime(d.offer.sec))}. I do not say take it. I have to tell you. It is in your case file (L).`, 'info', 'The prosecutor made an offer'); }
    }
    if (out.length) { this.save(); this.emit(); }
    return out;
  }
  private throwOut(rnd: () => number): keyof typeof PROOFS | null {
    const law = this.law, d = law.docket, p = this.crime.case.proof;
    const k = (['prints', 'cctv', 'ballistics', 'phone'] as const).filter((q) => p[q]).sort((x, y) => PROOFS[y].power * p[y]! - PROOFS[x].power * p[x]!)[0];
    if (!k || rnd() >= (d ? 0.3 + lawyerOf(d).skill * 0.45 : 0.6)) return null;
    const n = PROOFS[k].power * p[k]!;
    for (const iv of [law.bail?.iv, d?.iv]) if (iv) iv.evidence = Math.max(0, iv.evidence - n);
    delete p[k];
    if (d) { d.guilt -= n * 0.2; strike(d, k); }
    return k;
  }

  /** Months go by on the calendar. The bills and the takings come out about even, and you have at least slept. */
  public passMonths(n: number): void {
    const l = this.life;
    l.day = (l.day ?? 0) + n;
    l.tipsy = 0;
    l.hangoverSec = 0;
    for (const k of ['hunger', 'energy', 'health'] as const) l[k] = Math.max(l[k], 70);
    if (this.law.docket && Math.floor((l.day - n) / 6) !== Math.floor(l.day / 6)) this.pushNews('Courts', 'Tycoon trial put back again', `It is now ${dateWord(l.day)}, year ${yearOf(l.day)}, and nobody has heard a verdict.`);
    this.save();
    this.emit();
  }
  /** Turning up is all it takes to get the money back, whatever the jury says. */
  private endBail(): void {
    const b = this.law.bail;
    if (!b) return;
    if (b.amount && !b.bond) { this.state.cash += b.amount; this.toast('Bail returned', `$${b.amount.toLocaleString()} is back in your account.`, 'success'); }
    this.law.bail = null;
  }
  /** Did not turn up, broke the rules, or got arrested again. */
  public breakBail(why: string): void {
    const l = this.law, b = l.bail;
    if (!b) return;
    l.bail = null;
    l.missed++;
    this.crime.case.charges.evading = Math.min(4, (this.crime.case.charges.evading ?? 0) + 1);
    const took = b.bond ? this.chargeUpTo(b.amount) : b.amount;
    if (l.docket) l.docket.trail.push({ m: l.docket.months, text: 'Bail taken away' });
    this.toast('Bail revoked', `${why}${took ? ` ${b.bond ? 'Dusty Bonds came to collect' : 'The court keeps'} $${Math.round(took).toLocaleString()}.` : ''}`, 'error');
    this.save();
    this.emit();
  }

  public prepareCase(what: 'investigator' | 'motion' | 'witness', rnd: () => number = Math.random): 'ok' | 'no' | 'caught' {
    const bail = this.law.bail, d = this.law.docket, p = this.crime.case.proof, b = bail ?? d?.prep;
    if (!b) return 'no';
    let got: 'ok' | 'no' | 'caught' = 'ok';
    const thin = (n: number): void => { for (const iv of [bail?.iv, d?.iv]) if (iv) iv.evidence = Math.max(0, iv.evidence - n); if (d) d.guilt -= n * 0.2; };
    if (what === 'investigator') {
      if (b.investigator || !this.payFor(1200, 'Investigator')) return 'no';
      b.investigator = true;
      this.toast('Investigator', 'She has found something out about every single witness. Read it before you ask them anything.', 'success');
    } else if (what === 'motion') {
      if (b.motion || !this.payFor(800, 'Legal fees')) return 'no';
      b.motion = true;
      const k = this.throwOut(rnd);
      if (k) { this.toast('Thrown out', `The jury will never hear about the ${PROOFS[k].label.toLowerCase()}.`, 'success'); }
      else { got = 'no'; this.toast('Motion denied', 'The judge was not having it.', 'warning'); }
    } else {
      if (b.leaned || !p.witness || !this.payDirty(1500)) return 'no';
      b.leaned = true;
      if (rnd() < 0.62) { thin(PROOFS.witness.power * p.witness * 0.75); p.witness *= 0.25; for (const w of d?.list ?? []) if (w.p === 'witness') w.power *= 0.35; this.toast('A change of heart', 'The witness is suddenly not sure what they saw.', 'success'); }
      else { this.breakBail('The witness went straight to the police.'); return 'caught'; }
    }
    if (d) d.prep = { investigator: b.investigator, motion: b.motion, leaned: b.leaned };
    this.save();
    this.emit();
    return got;
  }

  public tickLaw(now: Parameters<typeof tickLaw>[1]): LawEvent[] {
    return tickLaw(this.law, now);
  }

  public grantParole(): void {
    const l = this.law;
    l.owed = this.life.jailSec ?? 0;
    l.parole = PAROLE_SEC;
    this.life.jailSec = 0;
    this.emptyPockets();
    delete this.life.prison;
    this.life.noBail = false;
    this.toast('Out on licence', 'Five minutes without getting arrested and it is over.', 'success');
    this.save();
    this.emit();
  }

  /** The cell door is about to open, one way or another. */
  public startBreak(gun: boolean): void {
    const l = this.law;
    l.owed = this.life.jailSec ?? 0;
    l.breaking = true;
    this.life.jailSec = 0;
    if (gun) { this.crime.guns.sidewinder = Math.max(36, this.crime.guns.sidewinder ?? 0); this.bag.care.sidewinder ??= newCare(); this.bag.side = 'sidewinder'; }
    this.save();
  }
  public escaped(things: boolean, cash: number, count: number): void {
    const l = this.law, c = this.crime, s = l.seized;
    l.breaking = false;
    if (l.remand) { l.remand = false; l.owed = 0; } // nothing to serve yet: only a trial to turn up to
    if (this.life.prison?.row) l.row = this.life.prison.row;
    const where = this.life.prison?.black ? 'Blackmere' : 'Greywater';
    delete this.life.prison;
    l.fugitive = true;
    l.escapes++;
    l.count = count;
    c.case.charges.escape = Math.min(4, (c.case.charges.escape ?? 0) + 1);
    c.case.proof.officer = Math.min(1.6, (c.case.proof.officer ?? 0) + 1);
    c.rep += 8;
    if (things && s) {
      this.giveBack(s);
      l.seized = null;
      this.toast('Yours again', 'Everything they took from you, still in the bag with your name on it.', 'success');
    }
    if (cash) c.dirty += cash;
    this.pushNews('Crime', `Prisoner missing at ${where}`, 'Police have released a picture and asked the public to keep their distance.');
    this.save();
    this.emit();
  }
  public recaught(): void {
    const l = this.law;
    l.breaking = false;
    if (l.remand) { this.life.jailSec = l.owed + 60; l.owed = 0; toMax(this.under.prison, 1); searched(this.bag, this.crime); this.life.health = Math.max(this.life.health, 40); this.save(); this.emit(); return; }
    this.life.jailSec = Math.min(MAX_DAYS * DAY, l.owed + CAUGHT_EXTRA);
    toMax(this.under.prison, 2);
    if (l.escapes >= 2) toBlackmere(this.under.prison, 3);
    this.backOnTheRow();
    l.full = this.life.jailSec;
    l.heard = true; // no parole after that
    l.owed = 0;
    this.life.noBail = true;
    this.life.health = Math.max(this.life.health, 40);
    searched(this.bag, this.crime);
    this.save();
    this.emit();
  }
  /** Silas takes the photo himself. */
  /** Tully knows somebody with a printing press. */
  public get nameCost(): number { return (this.crime.deep?.houses.market ?? 0) >= 25 ? Math.round(NEW_NAME / 2) : NEW_NAME; }
  public newName(): boolean {
    const l = this.law;
    if (!l.fugitive || !this.payDirty(this.nameCost)) return false;
    l.fugitive = false;
    l.owed = l.count = 0;
    delete l.row;
    this.crime.case = newCase();
    delete l.docket;
    this.toast('Somebody else', 'New name, new papers. Police are still looking for a person who no longer exists.', 'success');
    this.save();
    this.emit();
    return true;
  }

  /** Into Greywater. Whatever was left of the last sentence comes back on top. */
  private serve(sec: number, max: boolean): void {
    const law = this.law, back = law.fugitive || law.parole > 0 ? law.owed : 0;
    this.under.lockUp(Math.min(MAX_DAYS * DAY, sec + back), max);
    if (max) toBlackmere(this.under.prison, Math.max(2, Math.floor(daysLeft(this.life.jailSec ?? 0) / 2))); // killers do not start in the wing
    this.backOnTheRow();
    Object.assign(law, { fugitive: false, parole: 0, owed: 0, count: 0, full: this.life.jailSec ?? 0, heard: false, worked: false, breaking: false, remand: false });
  }

  /** They have not forgotten where you were. */
  private backOnTheRow(): void {
    const r = this.law.row;
    if (!r) return;
    delete this.law.row;
    r.left = Math.max(r.left, DAY * 2);
    this.condemn(r);
  }
  /** Death row. The ordinary sentence stops mattering. */
  public condemn(r: Row): void {
    const p = this.under.prison;
    toBlackmere(p, MAX_DAYS);
    p.row = r;
    this.life.jailSec = MAX_DAYS * DAY;
    this.pushNews('Courts', 'Sentenced to death', 'The prisoner was taken to Blackmere this evening. Lawyers say they will appeal.');
    this.save();
    this.emit();
  }
  /** Days already served, waiting, come off the end. True if there is anything left to serve. */
  public convict(sec: number, fine: number, title: string, off = 0): boolean {
    this.endRemand();
    const l = this.life;
    const c = this.crime;
    const law = this.law, seized: Seized = { guns: {}, care: {}, items: {}, dirty: c.dirty }, killing = !!(c.case.charges.murder || c.case.charges.gang_kill || c.case.charges.conspiracy);
    this.endBail();
    for (const id of carried(this.bag)) { seized.guns[id] = c.guns[id] ?? 0; seized.care[id] = this.bag.care[id]; }
    const before = { ...this.bag.items };
    const back = law.fugitive || law.parole > 0 ? law.owed : 0, out = off > 0 && !law.row && courtTime(sec) + back <= off * DAY;
    if (out) this.endRemand(true);
    if (!out) this.serve(off ? Math.max(DAY, courtTime(sec) - off * DAY) : courtTime(sec), killing);
    l.noBail = !out;
    l.fledStop = false;
    l.arrests = (l.arrests ?? 0) + 1;
    const paid = this.chargeUpTo(fine);
    l.totalFines += paid;
    const got = searched(this.bag, c), kept = [...got.guns.map((q) => `your ${GUNS.find((w) => w.id === q)!.name}`), ...got.items.map((q) => `the ${itemDef(q).name.toLowerCase()}`)];
    if (c.dirty > 0 || kept.length) this.toast('Seized', `Police kept ${[c.dirty > 0 ? `$${c.dirty.toLocaleString()} dirty cash` : '', ...kept].filter(Boolean).join(', ')}.`, 'error');
    for (const q of got.items) seized.items[q] = before[q];
    law.seized = seized;
    c.dirty = 0;
    c.armour = 0;
    c.case = newCase();
    delete law.docket;
    c.custody = false;
    c.busts++;
    if (this.civics.president === 'you') this.removeFromOffice('Impeached');
    if (out) this.toast(title, `You have already served it, waiting. Fined $${paid.toLocaleString()}, and free to go.`, 'warning');
    else this.toast(title, `${inDays(l.jailSec ?? 0)} in ${killing ? 'prison' : 'Greywater Prison'}, fined $${paid.toLocaleString()}. Press L inside to see what you can do about it.`, 'error');
    this.pushNews('Courts', `Tycoon ${title.toLowerCase()}`, out ? 'The judge said the time already spent waiting was enough. Not everybody outside agreed.' : `An AVERON business owner was sent to prison at the end of ${off ? 'a very long' : 'a'} case.`);
    this.save();
    this.emit();
    return !out;
  }

  /** Walked out of court. Cleared wipes the file; a hung jury leaves most of it on the detectives' desk. */
  public release(cleared: boolean): void {
    const c = this.crime;
    const heard = !!this.law.docket && !this.law.docket.minor;
    this.endRemand(true);
    this.endBail();
    delete this.law.docket;
    c.custody = false;
    if (cleared) c.case = newCase();
    else {
      for (const k of Object.keys(c.case.proof) as (keyof typeof c.case.proof)[]) c.case.proof[k] = (c.case.proof[k] ?? 0) * 0.65;
      c.case.probe = 240;
    }
    if (cleared && !heard) this.pushNews('Courts', 'No case to answer', 'Somebody who was arrested after a fight was sent home the same morning. The other one had started it.');
    else this.pushNews('Courts', cleared ? 'Not guilty verdict stuns city' : 'Hung jury in AVERON trial', cleared ? 'Cheers and boos outside the court as the defendant walked free.' : 'Prosecutors say the investigation continues.');
    this.save();
    this.emit();
  }

  /** Returns true when the player goes down. */
  public takeHit(dmg: number, police = false): boolean {
    const l = this.life;
    const arm = this.crime.armour;
    if (arm > 0) {
      const soak = Math.min(arm, dmg * 0.75);
      this.crime.armour = Math.max(0, arm - soak);
      dmg -= soak;
    }
    l.health = clamp(l.health - dmg);
    if (l.health > 0) return false;
    if (police) { l.health = 35; return true; }
    const bill = this.chargeUpTo(Math.round(350 * this.hospitalFactor()));
    l.health = 45;
const tell = (): void => { this.toast('Knocked out', `You woke up at the clinic. Bill: -$${bill.toFixed(0)}.`, 'error'); };
    if (typeof window === 'undefined') tell(); else window.setTimeout(tell, 5200); // when you have woken up
    this.save();
    return true;
  }

  // ------------- Crashes, car damage, emergency services, insurance and lawyers -------------

  public getCarHealth(): number {
    return this.life.carHealth ?? 100;
  }

  public isCarWrecked(): boolean {
    return this.getCarHealth() <= 0;
  }

  /** Real collision. Below ~30 km/h it is just a bump. Returns what the world should show. */
  public applyImpact(speedKmh: number): CrashImpact {
    const l = this.life;
    if (speedKmh < 30) return { severity: 'none', fire: false, injured: false, wrecked: false };
    const dmg = clamp((speedKmh - 22) * 0.75, 4, 90);
    l.carHealth = clamp(this.getCarHealth() - dmg);
    const hurt = clamp(dmg * 0.32 + (l.tipsy > 40 ? 4 : 0), 2, 35);
    l.health = clamp(l.health - hurt);
    l.mood = clamp(l.mood - 5 - dmg * 0.05);
    l.crashes = (l.crashes ?? 0) + 1;
    const severity = dmg >= 55 ? 'severe' : dmg >= 28 ? 'major' : 'minor';
    const fire = severity !== 'minor' && (this.getCarHealth() <= 25 || (severity === 'severe' && Math.random() < 0.5));
    const injured = severity !== 'minor' || l.health < 50;
    this.toast(
      severity === 'minor' ? 'Fender bender' : severity === 'major' ? 'Serious crash!' : 'SEVERE CRASH!',
      `Car health ${Math.round(this.getCarHealth())}%, your health -${Math.round(hurt)}.${fire ? ' The car is on fire!' : ''}`,
      'error'
    );
    // Property-damage claim after a big crash
    if (severity !== 'minor' && !l.lawsuit && Math.random() < (severity === 'severe' ? 0.75 : 0.4)) {
      l.lawsuit = { amount: Math.round(600 + Math.random() * 1800 + (l.tipsy > 40 ? 800 : 0)), reason: 'property damage and injury claim', sec: 150, lawyer: false };
      this.toast('Lawsuit!', `A claim for $${l.lawsuit.amount.toLocaleString()} has been filed against you. A lawyer can cut it down.`, 'error');
    }
    if (l.tipsy >= 25 && severity !== 'minor') {
      const fine = this.chargeUpTo(250);
      l.totalFines += fine;
      l.licensePoints += 1;
      this.toast('Drink-driving crash', `Police report filed. Fine -$${fine.toFixed(0)} and 1 license point.`, 'error');
    }
    this.pushNews('City', severity === 'severe' ? 'Major crash on the boulevard' : 'Traffic collision reported', 'Emergency services were called to the scene.');
    this.save();
    this.emit();
    return { severity, fire, injured, wrecked: this.isCarWrecked(), };
  }

  // ---------------------------------------------------------------- PHONE: texting, GPS places
  public hooks: {
    gps?: (x: number, z: number, label: string) => void;
    cab?: (x: number, z: number) => void;
    carFixed?: () => void;
  } = {};
  private outbox: { contact: string; text: string; at: number }[] = [];

  public getPlaces(): Place[] {
    const out: Place[] = [...STATIC_PLACES];
    for (const h of HOUSING) {
      const d = homeDoor(h.id);
      if (!d) continue;
      if (h.id === 'community_shelter') continue;
      out.push({ id: `h_${h.id}`, name: h.name, kind: 'Homes', x: d.x, z: d.z });
    }
    {
      const d = cityHallDoor();
      out.push({ id: 'cityhall', name: 'City Hall', kind: 'Venues', x: d.x, z: d.z + 3 });
      for (const m of METRO) out.push({ id: m.id, name: `Metro: ${m.name}`, kind: 'Transport', x: m.x, z: m.z + 2 });
      for (const f of FUEL) out.push({ id: f.id, name: f.name, kind: 'Transport', x: f.x, z: f.z });
    }
    out.push({ id: 'port_office', name: 'Port of Averon', kind: 'Harbour', x: 113, z: 203 }, { id: 'port_marina', name: 'Marina and boat hire', kind: 'Harbour', x: 80, z: 171.5 }, { id: 'port_market', name: "Rosa's Fish Market", kind: 'Harbour', x: 141, z: 191 }, { id: 'port_ferry', name: 'Gull Island ferry', kind: 'Harbour', x: 239, z: 205 },
      { id: 'sea_gull', name: 'Gull Island (by sea)', kind: 'Harbour', x: -345, z: 553 }, { id: 'sea_cove', name: 'Smugglers Cove (by sea)', kind: 'Harbour', x: 592, z: 662 }, { id: 'sea_wreck', name: 'Wreck of the Marigold (by sea)', kind: 'Harbour', x: 120, z: 812 });
    for (const f of FAR_PLACES) out.push({ ...f, kind: 'Out of town' });
    if (this.crime.inside) {
      const d = undercroftDoor();
      out.push({ id: 'undercroft', name: 'The Undercroft', kind: 'Venues', x: d.x, z: d.z + 3 });
    }
    for (const c of CITY_CELLS) out.push({ id: `c_${c.id}`, name: `${c.name} (${DISTRICT_NAME[c.district]})`, kind: 'Districts', x: c.cx, z: c.z1 + 6 });
    return out;
  }

  public getThread(contact: string): { from: 'me' | 'them'; text: string; at: number }[] {
    return this.life.texts?.[contact] ?? [];
  }

  public getUnreadTotal(): number {
    return Object.values(this.life.textUnread ?? {}).reduce((a, b) => a + b, 0);
  }

  public getUnread(contact: string): number {
    return this.life.textUnread?.[contact] ?? 0;
  }

  public openThread(contact: string): void {
    const c = CONTACTS.find((x) => x.id === contact);
    if (!c) return;
    const l = this.life;
    l.texts = l.texts ?? {};
    if (!l.texts[contact] || l.texts[contact].length === 0) {
      const intro: Record<string, string> = {
        mechanic: "Dave here. Text me if the car's hurt and I'll sort a quote.",
        architect: "Maya Lin. I renovate homes you own. Tell me what you'd like improved.",
        agent: 'Ruth Hale, AVERON Homes. Ask me what is on the market.',
        cab: 'AVERON Cabs. Tell us where you want to go.',
      };
      l.texts[contact] = [{ from: 'them', text: intro[contact], at: Date.now() }];
    }
    if (l.textUnread?.[contact]) {
      l.textUnread[contact] = 0;
      this.save();
    }
  }

  private queueReply(contact: string, text: string, delayMs = 1300): void {
    this.outbox.push({ contact, text, at: Date.now() + delayMs + Math.random() * 900 });
  }

  private pushText(contact: string, from: 'me' | 'them', text: string, unread = false): void {
    const l = this.life;
    l.texts = l.texts ?? {};
    (l.texts[contact] = l.texts[contact] ?? []).push({ from, text, at: Date.now() });
    if (l.texts[contact].length > 80) l.texts[contact].splice(0, l.texts[contact].length - 80);
    if (unread) {
      l.textUnread = l.textUnread ?? {};
      l.textUnread[contact] = (l.textUnread[contact] ?? 0) + 1;
    }
  }

  private setAwait(contact: string, v: { await: string; [k: string]: string | number } | null): void {
    const l = this.life;
    l.textState = l.textState ?? {};
    if (v) l.textState[contact] = v;
    else delete l.textState[contact];
  }

  public sendText(contact: string, raw: string): void {
    const text = raw.trim().slice(0, 240);
    if (!text) return;
    this.pushText(contact, 'me', text);
    if (contact === 'mechanic') this.textMechanic(text);
    else if (contact === 'architect') this.textArchitect(text);
    else if (contact === 'agent') this.textAgent(text);
    else if (contact === 'cab') this.textCab(text);
    this.save();
    this.emit('action');
  }

  private workLeft(kind: 'repair' | 'reno' | 'cab', contact: string): number {
    const w = (this.life.pendingWork ?? []).find((x) => x.kind === kind && x.contact === contact);
    return w ? Math.max(1, Math.ceil((w.endsAt - Date.now()) / 1000)) : 0;
  }

  private textMechanic(t: string): void {
    const st = this.life.textState?.mechanic;
    const left = this.workLeft('repair', 'mechanic');
    if (left) {
      this.queueReply('mechanic', `Still on it. About ${left}s left. I'll text when she's done.`);
      return;
    }
    if (st?.await === 'repair') {
      if (isYes(t)) {
        const cost = this.getRepairCost();
        if (!this.spendCashOrBank(cost)) {
          this.queueReply('mechanic', `You're short. It's $${cost.toLocaleString()} and I can't start without payment.`);
          return;
        }
        const secs = this.isCarWrecked() ? 90 : Math.min(60, 20 + Math.round((100 - this.getCarHealth()) * 0.5));
        this.life.pendingWork = [...(this.life.pendingWork ?? []), { kind: 'repair', contact: 'mechanic', endsAt: Date.now() + secs * 1000 }];
        this.setAwait('mechanic', null);
        this.queueReply('mechanic', `Paid $${cost.toLocaleString()}. I'm on it, about ${secs}s. Keep clear of the car.`);
        return;
      }
      if (isNo(t)) {
        this.setAwait('mechanic', null);
        this.queueReply('mechanic', 'No worries. Text me when you want it done.');
        return;
      }
    }
    if (st?.await === 'insure' && isYes(t)) {
      this.setAwait('mechanic', null);
      const ok = this.buyInsurance();
      this.queueReply('mechanic', ok ? 'Done, you are covered. Future repairs cost you 20%.' : "Couldn't take the $600. Check your balance.");
      return;
    }
    if (wantsInsuranceTalk(t)) {
      if (this.life.insured) {
        this.queueReply('mechanic', "You're already insured, so repairs cost you 20% and medical bills 40%.");
      } else {
        this.setAwait('mechanic', { await: 'insure' });
        this.queueReply('mechanic', 'Car insurance is $600. It covers 80% of repairs and 60% of medical bills. Want it? (yes/no)');
      }
      return;
    }
    if (wantsRepair(t)) {
      const hp = Math.round(this.getCarHealth());
      if (hp >= 99) {
        this.queueReply('mechanic', "She's running perfect, nothing to fix. Come back after a bump.");
        return;
      }
      const cost = this.getRepairCost();
      const secs = this.isCarWrecked() ? 90 : Math.min(60, 20 + Math.round((100 - hp) * 0.5));
      this.setAwait('mechanic', { await: 'repair' });
      this.queueReply(
        'mechanic',
        `Car's at ${hp}%${this.isCarWrecked() ? ', that is a wreck' : ''}. Repair is $${cost.toLocaleString()}${this.life.insured ? ' (insurance already applied)' : ''} and takes about ${secs}s. Shall I do it? (yes/no)`
      );
      return;
    }
    this.queueReply('mechanic', greeting(t) ? "Hey. Car trouble? Say 'fix my car' for a quote." : "Not sure what you mean. Ask me to fix the car, or about insurance.");
  }

  private textArchitect(t: string): void {
    const st = this.life.textState?.architect;
    const left = this.workLeft('reno', 'architect');
    if (left) {
      this.queueReply('architect', `The crew is on site. About ${left}s to go.`);
      return;
    }
    const homeId = this.state.housing.currentHomeId;
    const site = HOME_SITES.find((s) => s.id === homeId);
    const def = HOUSING.find((h) => h.id === homeId);
    const level = this.life.homeUpgrades?.[homeId] ?? 0;
    const next = HOME_UPGRADES[level];
    if (st?.await === 'reno') {
      if (isYes(t)) {
        const cost = Number(st.cost);
        const lvl = Number(st.level);
        const hid = String(st.home);
        if (!this.spendCashOrBank(cost)) {
          this.queueReply('architect', `The deposit is $${cost.toLocaleString()} and you're short. Come back when you have it.`);
          return;
        }
        const secs = HOME_UPGRADES[lvl - 1].secs;
        this.life.pendingWork = [...(this.life.pendingWork ?? []), { kind: 'reno', contact: 'architect', endsAt: Date.now() + secs * 1000, homeId: hid, level: lvl }];
        this.setAwait('architect', null);
        this.queueReply('architect', `Booked and paid ($${cost.toLocaleString()}). My crew starts now, about ${secs}s. Go and look at it when I text.`);
        return;
      }
      if (isNo(t)) {
        this.setAwait('architect', null);
        this.queueReply('architect', 'Fine, the quote stands if you change your mind.');
        return;
      }
    }
    if (wantsUpgrade(t) || has(t, /(quote|how much|what.*(do you|can you)|options)/)) {
      if (!site || !def) {
        this.queueReply('architect', `${def?.name ?? 'Where you live'} is a unit in a block, there's no plot for me to build on. Buy a house or villa first and ask Ruth for options.`);
        return;
      }
      if (!this.state.housing.ownedHomes[homeId]) {
        this.queueReply('architect', `You're only renting ${def.name}. I can only renovate homes you own.`);
        return;
      }
      if (!next) {
        this.queueReply('architect', `${def.name} is finished: garden, extension, solar, pool and gate. Nothing left to add.`);
        return;
      }
      const asked = matchUpgradeLevel(t);
      const cost = Math.round((def.valuation * next.pct) / 50) * 50;
      this.setAwait('architect', { await: 'reno', level: next.level, cost, home: homeId });
      const stage = asked > next.level ? `We do it in stages, so first comes stage ${next.level}. ` : '';
      this.queueReply(
        'architect',
        `${stage}Stage ${next.level} for ${def.name}: ${next.name} (${next.adds}). $${cost.toLocaleString()}, about ${next.secs}s. It adds roughly $${Math.round(cost * 0.7).toLocaleString()} to its value. Go ahead? (yes/no)`
      );
      return;
    }
    this.queueReply('architect', greeting(t) ? "Hi! Tell me you'd like the house made nicer and I'll send a quote." : "I do renovations. Try 'make my house nicer' or 'add a pool'.");
  }

  private textAgent(t: string): void {
    const st = this.life.textState?.agent;
    if (st && (st.await === 'buy' || st.await === 'rent')) {
      const hid = String(st.home);
      const def = HOUSING.find((h) => h.id === hid);
      if (isYes(t) && def) {
        const before = this.state.housing.currentHomeId;
        if (st.await === 'buy') this.buyHousing(hid);
        else this.rentHousing(hid);
        this.setAwait('agent', null);
        if (this.state.housing.currentHomeId === hid && (before !== hid || st.await === 'buy')) {
          const d = homeDoor(hid);
          this.queueReply('agent', `Congratulations, ${def.name} is yours${st.await === 'rent' ? ' to rent' : ''}. I've put it on your GPS.`);
          if (d) this.hooks.gps?.(d.x, d.z, def.name);
        } else {
          this.queueReply('agent', "That didn't go through, probably the funds. Check your cash and bank balance.");
        }
        return;
      }
      if (isNo(t)) {
        this.setAwait('agent', null);
        this.queueReply('agent', 'No problem. Ask me again any time.');
        return;
      }
    }
    const hid = matchHome(t);
    if (hid) {
      const def = HOUSING.find((h) => h.id === hid);
      if (def) {
        if (has(t, /(where|directions|gps|show me|view|viewing|visit|find)/)) {
          const d = homeDoor(hid);
          if (d) {
            this.hooks.gps?.(d.x, d.z, def.name);
            this.queueReply('agent', `I've put ${def.name} on your GPS. It's worth a look from the outside.`);
            return;
          }
        }
        const owned = !!this.state.housing.ownedHomes[hid];
        if (owned) {
          this.setAwait('agent', { await: 'buy', home: hid });
          this.queueReply('agent', `You already own ${def.name}. Want me to move you back in? (yes/no)`);
        } else if (wantsRent(t) || !def.canBuy) {
          this.setAwait('agent', { await: 'rent', home: hid });
          this.queueReply('agent', `${def.name}: $${def.rentPerCycle.toLocaleString()} rent per cycle, paid now, move in today. Shall I book it? (yes/no)`);
        } else {
          this.setAwait('agent', { await: 'buy', home: hid });
          this.queueReply('agent', `${def.name}: $${def.buyPrice.toLocaleString()} to buy outright, or $${def.rentPerCycle.toLocaleString()} per cycle to rent. Say 'rent it' for renting, or yes to buy. (yes/no)`);
        }
        return;
      }
    }
    if (wantsList(t) || wantsBuy(t) || wantsRent(t)) {
      const rows = HOUSING.filter((h) => h.id !== 'community_shelter')
        .map((h) => `${h.name}: $${h.buyPrice.toLocaleString()} (rent $${h.rentPerCycle.toLocaleString()})${this.state.housing.ownedHomes[h.id] ? ' [owned]' : ''}`)
        .join('\n');
      this.queueReply('agent', `On my books:\n${rows}\nTell me which one you want, or ask where it is.`, 1500);
      return;
    }
    this.queueReply('agent', greeting(t) ? "Hello! Looking to buy or rent? Ask me what's available." : "Ask what homes are on the market, or name one, like 'the beach villa'.");
  }

  private textCab(t: string): void {
    const st = this.life.textState?.cab;
    if (this.workLeft('cab', 'cab')) {
      this.queueReply('cab', 'Your driver is already on the way.');
      return;
    }
    if (st?.await === 'cab') {
      if (isYes(t)) {
        const fare = Number(st.fare);
        if (!this.spendCashOrBank(fare)) {
          this.queueReply('cab', `The fare is $${fare}. You don't have it.`);
          return;
        }
        this.life.pendingWork = [...(this.life.pendingWork ?? []), { kind: 'cab', contact: 'cab', endsAt: Date.now() + 6000, x: Number(st.x), z: Number(st.z) }];
        this.setAwait('cab', null);
        this.queueReply('cab', `Paid $${fare}. Pick-up in 6 seconds, stay where you are.`);
        return;
      }
      if (isNo(t)) {
        this.setAwait('cab', null);
        this.queueReply('cab', 'Cancelled.');
        return;
      }
    }
    let place: Place | null = null;
    if (has(t, /\b(home|house|my place)\b/)) {
      const d = homeDoor(this.state.housing.currentHomeId);
      if (d) place = { id: 'home', name: HOUSING.find((h) => h.id === this.state.housing.currentHomeId)?.name ?? 'Home', kind: 'Homes', x: d.x, z: d.z };
    }
    if (!place) {
      const hid = matchHome(t);
      const hd = hid ? homeDoor(hid) : null;
      if (hid && hd) place = { id: hid, name: HOUSING.find((h) => h.id === hid)?.name ?? hid, kind: 'Homes', x: hd.x, z: hd.z };
    }
    if (!place) place = findPlaceByText(t, this.getPlaces().filter((p) => !p.id.startsWith('sea_'))); // cabs do not float
    if (!place) {
      this.queueReply('cab', "Where to? Say a place, like 'take me to the Business Centre' or 'take me home'.");
      return;
    }
    const from = this.lastPlayerPos;
    const dist = Math.hypot(place.x - from.x, place.z - from.z);
    const fare = Math.max(5, Math.round(5 + dist * 0.1));
    this.setAwait('cab', { await: 'cab', fare, x: place.x, z: place.z });
    this.queueReply('cab', `${place.name} is about ${Math.round(dist)} m away. The fare is $${fare}. Book it? (yes/no)`);
  }

  public lastPlayerPos = { x: 0, z: 0 };

  /** Called once per second: delivers queued replies and finishes repair, renovation and cab jobs. */
  public tickPhone(): void {
    const now = Date.now();
    let changed = false;
    const due = this.outbox.filter((m) => m.at <= now);
    if (due.length) {
      this.outbox = this.outbox.filter((m) => m.at > now);
      for (const m of due) {
        this.pushText(m.contact, 'them', m.text, true);
        const c = CONTACTS.find((x) => x.id === m.contact);
        this.toast(c?.name ?? 'Message', m.text.split('\n')[0].slice(0, 90), 'info');
        changed = true;
      }
    }
    const work = this.life.pendingWork ?? [];
    if (work.some((w) => w.endsAt <= now)) {
      const finished = work.filter((w) => w.endsAt <= now);
      this.life.pendingWork = work.filter((w) => w.endsAt > now);
      for (const w of finished) {
        if (w.kind === 'repair') {
          this.life.carHealth = 100;
          delete this.life.carWear;
          this.hooks.carFixed?.();
          this.pushText('mechanic', 'them', 'All done. Brakes, panels and engine checked, she is good as new.', true);
          this.toast('Dave Kowalski', 'Your car has been repaired.', 'success');
        } else if (w.kind === 'reno' && w.homeId && w.level) {
          this.life.homeUpgrades = { ...(this.life.homeUpgrades ?? {}), [w.homeId]: w.level };
          const up = HOME_UPGRADES[w.level - 1];
          this.pushText('architect', 'them', `Finished! ${up.name} is complete. Go and take a look.`, true);
          this.toast('Maya Lin', `${up.name} finished.`, 'success');
        } else if (w.kind === 'cab' && w.x !== undefined && w.z !== undefined) {
          this.hooks.cab?.(w.x, w.z);
          this.pushText('cab', 'them', 'You have arrived. Thanks for riding with AVERON Cabs.', true);
        }
      }
      changed = true;
    }
    if (changed) {
      this.save();
      this.emit('action');
    }
  }

  public getRepairCost(): number {
    const missing = 100 - this.getCarHealth(), dents = (this.life.carWear?.knocks ?? []).reduce((a, k) => a + k[2], 0);
    const base = this.isCarWrecked() ? 2500 : Math.round(missing * 9 + dents * 260);
    return this.life.insured ? Math.round(base * 0.2) : base;
  }

  public repairCar(): boolean {
    if (this.getCarHealth() >= 99 && !this.life.carWear?.knocks.length) {
      this.toast('Mechanic', 'Your car is fine.', 'info');
      return false;
    }
    const cost = this.getRepairCost();
    if (!this.spendCashOrBank(cost)) {
      this.toast('Mechanic', `Repairs cost $${cost.toLocaleString()}.`, 'warning');
      return false;
    }
    this.life.carHealth = 100;
    delete this.life.carWear;
    this.hooks.carFixed?.();
    this.toast('Car repaired', `Good as new (-$${cost.toLocaleString()}${this.life.insured ? ', insurance covered 80%' : ''}).`, 'success');
    this.save();
    this.emit();
    return true;
  }

  public buyInsurance(): boolean {
    if (this.life.insured) {
      this.toast('AVERON Mutual', 'You are already insured.', 'info');
      return false;
    }
    if (!this.spendCashOrBank(600)) {
      this.toast('AVERON Mutual', 'Cover costs $600.', 'warning');
      return false;
    }
    this.life.insured = true;
    this.toast('Insured', 'AVERON Mutual covers 80% of car repairs and 60% of medical bills.', 'success');
    this.save();
    this.emit();
    return true;
  }

  /** Paramedic treatment. 'first_aid' is free and small, 'hospital' is a full check-up. */
  public medicalTreatment(kind: 'first_aid' | 'hospital'): boolean {
    const l = this.life;
    if (kind === 'first_aid') {
      l.health = clamp(l.health + 15);
      this.toast('First aid', 'The paramedic patches you up. Health +15.', 'success');
    } else {
      const cost = Math.round((l.insured ? 0.4 : 1) * 450);
      if (!this.spendCashOrBank(cost)) {
        this.toast('Hospital', `The check-up costs $${cost}.`, 'warning');
        return false;
      }
      l.health = clamp(Math.max(l.health + 45, 75));
      l.energy = clamp(l.energy - 8);
      this.toast('Treated', `You are checked over and patched up. Health restored (-$${cost}${l.insured ? ', insurance paid 60%' : ''}).`, 'success');
    }
    this.save();
    this.emit();
    return true;
  }

  /** Fire brigade callout fee after a vehicle fire. */
  public fireCalloutFee(): void {
    const fee = this.chargeUpTo(this.life.insured ? 80 : 400);
    this.toast('Fire brigade', `The fire is out. Callout fee -$${fee.toFixed(0)}.`, 'info');
    this.emit();
  }

  /** Lawyers. */
  public hireLawyerForSuit(): boolean {
    const l = this.life;
    if (!l.lawsuit) {
      this.toast('Lawyer', 'There is no lawsuit against you right now.', 'info');
      return false;
    }
    if (l.lawsuit.lawyer) return false;
    if (!this.spendCashOrBank(700)) {
      this.toast('Lawyer', 'Her retainer is $700.', 'warning');
      return false;
    }
    l.lawsuit.lawyer = true;
    const win = Math.random() < 0.3;
    const settle = win ? 0 : Math.round(l.lawsuit.amount * 0.35);
    const paid = this.chargeUpTo(settle);
    this.toast(win ? 'Case dismissed!' : 'Settled', win ? 'Your lawyer got the claim thrown out. You pay nothing more.' : `Your lawyer negotiated the claim down to $${settle.toLocaleString()} (paid $${paid.toFixed(0)}).`, win ? 'success' : 'info');
    l.lawsuit = undefined;
    l.lawyerUsed = true;
    this.save();
    this.emit();
    return true;
  }

  public payLawsuitDirect(): boolean {
    const l = this.life;
    if (!l.lawsuit) return false;
    if (!this.spendCashOrBank(l.lawsuit.amount)) {
      this.toast('Lawsuit', `You need $${l.lawsuit.amount.toLocaleString()} to settle.`, 'warning');
      return false;
    }
    this.toast('Settled', `You paid the claim (-$${l.lawsuit.amount.toLocaleString()}).`, 'info');
    l.lawsuit = undefined;
    this.save();
    this.emit();
    return true;
  }

  /** Lawyer for an arrest: halves the remaining sentence and waives the fine. */
  public lawyerForArrest(): boolean {
    const l = this.life;
    if ((l.jailSec ?? 0) <= 0) {
      this.toast('Lawyer', 'You are not being held right now.', 'info');
      return false;
    }
    if (this.law.remand) { this.toast('Lawyer', 'You have not been sentenced to anything yet. She is working on keeping it that way.', 'info'); return false; }
    if (l.lawyerUsed) {
      this.toast('Lawyer', 'She has already done what she can with this one.', 'info');
      return false;
    }
    if (!this.spendCashOrBank(900)) {
      this.toast('Lawyer', 'Her fee for criminal cases is $900.', 'warning');
      return false;
    }
    l.jailSec = Math.ceil((l.jailSec ?? 0) / 2);
    l.lawyerUsed = true;
    this.toast('Lawyer', `Your lawyer argued the sentence down. ${inDays(l.jailSec)} left.`, 'success');
    this.save();
    this.emit();
    return true;
  }

  public getLawsuit(): LifeState['lawsuit'] {
    return this.life.lawsuit;
  }

  // ------------- Company tax, business insurance and incidents -------------

  public static readonly TAX_RATE = 0.2;
  public static readonly TAX_DAY_SEC = 180;

  private tickTaxAndInsurance(profitPerSec: number, evals: Record<string, { grossRevenuePerSec: number }>): void {
    const l = this.life;
    if (Object.keys(this.state.businesses).length === 0) return;
    // Corporation tax accrues on profit; it is paid on tax day
    if (profitPerSec > 0) l.taxOwed = roundCent((l.taxOwed ?? 0) + profitPerSec * this.taxRate);
    l.taxClock = (l.taxClock ?? GameStore.TAX_DAY_SEC) - 1;
    if (l.taxClock <= 0) {
      l.taxClock = GameStore.TAX_DAY_SEC;
      this.payTaxDay();
    }
    // Insurance premium: a slice of your sales, charged every second
    if (l.bizInsured) {
      let gross = 0;
      for (const id of Object.keys(this.state.businesses)) gross += evals[id]?.grossRevenuePerSec ?? 0;
      const premium = gross * 0.012;
      if (premium > 0) this.chargeUpTo(premium);
    }
    // Random incidents: insured businesses only pay 15%
    if (this.wageTickCounter % 20 === 0 && Math.random() < 0.07) this.businessIncident(evals);
  }

  public payTaxDay(): void {
    const l = this.life;
    const owed = l.taxOwed ?? 0;
    if (owed < 1) return;
    const paid = this.chargeUpTo(owed);
    l.taxPaidTotal = roundCent((l.taxPaidTotal ?? 0) + paid);
    const left = roundCent(owed - paid);
    if (left > 1) {
      l.taxOwed = roundCent(left * 1.1);
      this.toast('TAX DAY', `You paid $${paid.toFixed(0)} but still owe $${left.toFixed(0)}. A 10% late penalty was added.`, 'error');
    } else {
      l.taxOwed = 0;
      this.toast('Tax day', `Company tax paid: -$${paid.toFixed(0)} (${Math.round(this.taxRate * 100)}% of profit).`, 'info');
    }
    this.save();
    this.emit();
  }

  public getTaxInfo(): { owed: number; nextInSec: number; insured: boolean; premiumPerSec: number } {
    const l = this.life;
    let gross = 0;
    const metrics = this.getMetrics();
    for (const id of Object.keys(this.state.businesses)) gross += metrics.businessEvals[id]?.grossRevenuePerSec ?? 0;
    return { owed: l.taxOwed ?? 0, nextInSec: l.taxClock ?? GameStore.TAX_DAY_SEC, insured: !!l.bizInsured, premiumPerSec: gross * 0.012 };
  }

  public toggleBusinessInsurance(): void {
    const l = this.life;
    l.bizInsured = !l.bizInsured;
    this.toast('Business insurance', l.bizInsured ? 'Cover ON: costs about 1.2% of sales, and covers 85% of fires, thefts and inspections.' : 'Cover OFF: incidents will hit you for the full amount.', l.bizInsured ? 'success' : 'warning');
    this.save();
    this.emit();
  }

  private businessIncident(evals: Record<string, { grossRevenuePerSec: number }>): void {
    const ids = Object.keys(this.state.businesses);
    if (ids.length === 0) return;
    const id = ids[Math.floor(Math.random() * ids.length)];
    const biz = this.state.businesses[id];
    if (biz.co && biz.co.stage !== 'open') return;
    const def = defOf(id);
    if (!def) return;
    const value = def.foundCost * (1 + 0.35 * (biz.level - 1));
    const kinds = [
      { n: 'Kitchen fire', pct: 0.06 },
      { n: 'Break-in and theft', pct: 0.04 },
      { n: 'Failed health inspection fine', pct: 0.025 },
      { n: 'Burst pipe and water damage', pct: 0.05 },
      { n: 'Equipment breakdown', pct: 0.035 },
    ];
    const k = kinds[Math.floor(Math.random() * kinds.length)];
    const cost = Math.max(Math.min(150, Math.round(def.foundCost * 0.06)), Math.round(value * k.pct));
    const l = this.life;
    const pay = l.bizInsured ? Math.round(cost * 0.15) : cost;
    const paid = this.chargeUpTo(pay);
    biz.supplyPct = Math.max(0, biz.supplyPct - 10);
    const called = this.bizName(id);
    l.lastIncident = `${k.n} at ${called}`;
    this.toast(k.n, `${called}: damage $${cost.toLocaleString()}. ${l.bizInsured ? `Insurance covered 85%, you paid $${paid.toFixed(0)}.` : `No insurance: you paid $${paid.toFixed(0)}.`}`, l.bizInsured ? 'warning' : 'error');
    this.pushNews('Business', `${k.n} at ${called}`, l.bizInsured ? 'Insurers stepped in.' : 'The owner was uninsured.');
    void evals;
  }

  // ------------- Real jobs: travel to a worksite, work stations, payslip with tax -------------

  public job: ActiveJob | null = null;

  public getJobCooldownInfo(): { shiftsRecent: number; hustlesRecent: number } {
    const now = Date.now();
    const l = this.life;
    return {
      shiftsRecent: (l.shiftTimes ?? []).filter((t) => now - t < 600_000).length,
      hustlesRecent: (l.hustleTimes ?? []).filter((t) => now - t < 300_000).length,
    };
  }

  private canWork(): string | null {
    const l = this.life;
    if (this.job) return 'You are already on a job. Finish or abandon it first.';
    if (this.heistOn) return 'You are in the middle of a heist. One career at a time.';
    if ((l.jailSec ?? 0) > 0) return 'You are in custody.';
    if (l.tipsy >= 35) return 'You are too drunk to work. Sober up first.';
    if (l.energy < 25) return 'You are too tired to work. Eat, sleep or rest first.';
    if (l.hunger < 15) return 'You are too hungry to concentrate. Eat something first.';
    if (l.health < 20) return 'You are too hurt to work.';
    return null;
  }

  /** Start a real career shift: go to the worksite, then complete 4 work stations before time runs out. */
  public startCareerShift(): boolean {
    const cId = this.state.activeCareerId;
    const def = CAREERS.find((c) => c.id === cId);
    if (!def) {
      this.toast('Careers', 'Apply for a career first!', 'warning');
      return false;
    }
    const why = this.canWork();
    if (why) {
      this.toast('Cannot start shift', why, 'warning');
      return false;
    }
    const { shiftsRecent } = this.getJobCooldownInfo();
    if (shiftsRecent >= 4) {
      this.toast('Exhausted', 'You have worked 4 shifts in a short time. Take a break: shifts reset after about 10 minutes.', 'warning');
      return false;
    }
    const site = WORKSITES[def.sector];
    if (!site) return false;
    const prog = this.state.careerProgress[def.id] ?? { rankIndex: 0, shiftsCompleted: 0 };
    const rank = def.ranks[prog.rankIndex] ?? def.ranks[0];
    const legs: JobLegSpec[] = [{ label: `Report to ${site.name}`, x: site.x, z: site.z, hold: 0 }];
    for (const st of site.stations) legs.push({ label: st.label, x: st.x, z: st.z, hold: 3.5 });
    const fatigue = [1, 1, 0.8, 0.6][shiftsRecent] ?? 0.6;
    this.job = { kind: 'career', id: def.id, title: `${rank.name} shift`, site: site.name, legs, legIdx: 0, doneLegs: 0, timeLeft: 100 + 4 * 28, timeTotal: 100 + 4 * 28, base: rank.payPerShift, fatigue, holdProg: 0, energy: 18, hunger: 10 };
    this.toast('Shift started', `Head to ${site.name}, then complete the 4 work stations. Hold F at each one. Leaving them undone cuts your pay.`, 'info');
    this.emit();
    return true;
  }

  public startHustle(hustleId: string): boolean {
    const def = SIDE_HUSTLES.find((h) => h.id === hustleId);
    const route = HUSTLE_ROUTES[hustleId];
    if (!def || !route) return false;
    const why = this.canWork();
    if (why) {
      this.toast('Cannot start gig', why, 'warning');
      return false;
    }
    const readyAt = this.state.hustleCooldowns[hustleId] ?? 0;
    if (Date.now() < readyAt) {
      this.toast('Side hustle', `Available again in ${Math.ceil((readyAt - Date.now()) / 1000)}s.`, 'info');
      return false;
    }
    const { hustlesRecent } = this.getJobCooldownInfo();
    const mult = Math.max(0.3, 1 - 0.2 * hustlesRecent);
    this.job = { kind: 'hustle', id: hustleId, title: def.title, site: 'City', legs: route.legs.map((x) => ({ ...x })), legIdx: 0, doneLegs: 0, timeLeft: route.timeLimit, timeTotal: route.timeLimit, base: def.basePay, fatigue: mult, holdProg: 0, energy: route.energy, hunger: 4 };
    this.toast('Gig started', `${def.title}: follow the marker.${mult < 1 ? ` Too many gigs lately: pay is ${Math.round(mult * 100)}%.` : ''}`, 'info');
    this.emit();
    return true;
  }

  public abandonJob(): void {
    if (!this.job) return;
    this.toast('Job abandoned', 'You walked off the job. No pay.', 'warning');
    this.job = null;
    this.emit();
  }

  public currentLeg(): (JobLegSpec & { done: boolean }) | null {
    const j = this.job;
    if (!j) return null;
    const leg = j.legs[j.legIdx];
    return leg ? { ...leg, done: false } : null;
  }

  /** Called every second of real time while a job is active. */
  public jobTick(dt: number): void {
    const j = this.job;
    if (!j) return;
    j.timeLeft -= dt;
    if (j.timeLeft <= 0) this.finishJob(true);
  }

  /** Player is holding F at the current spot. Returns progress 0..1. */
  public jobHold(dt: number): number {
    const j = this.job;
    const leg = this.currentLeg();
    if (!j || !leg) return 0;
    j.holdProg += dt;
    const p = leg.hold > 0 ? j.holdProg / leg.hold : 1;
    if (p >= 1) this.jobLegDone();
    return Math.min(1, p);
  }

  public jobDecay(dt: number): void {
    if (this.job) this.job.holdProg = Math.max(0, this.job.holdProg - dt * 2);
  }

  public jobLegDone(): void {
    const j = this.job;
    if (!j) return;
    if (j.holes) fill(this.roads, j.holes[j.legIdx]);
    j.holdProg = 0;
    j.doneLegs += 1;
    j.legIdx += 1;
    playSfx('coin');
    if (j.legIdx >= j.legs.length) this.finishJob(false);
    else this.emit();
  }

  private finishJob(timedOut: boolean): void {
    const j = this.job;
    if (!j) return;
    this.job = null;
    const l = this.life;
    const tasks = j.kind === 'career' ? Math.max(0, j.doneLegs - 1) : j.doneLegs;
    const total = j.kind === 'career' ? j.legs.length - 1 : j.legs.length;
    const frac = total > 0 ? tasks / total : 0;
    l.energy = clamp(l.energy - j.energy * (0.4 + 0.6 * Math.max(frac, 0.3)));
    l.hunger = clamp(l.hunger - j.hunger);
    if (frac <= 0) {
      this.toast('Shift over', timedOut ? 'Time ran out before you did any work. No pay.' : 'No work done. No pay.', 'warning');
      this.emit();
      return;
    }
    const run = RUNS.find((r) => r.id === j.id);
    if (run || j.dirty || j.whole) {
      if (frac < 1) { if (j.from) this.under.street(j.from, 'late'); this.toast(j.title, 'Out of time. No delivery, no pay.', 'warning'); this.emit(); return; }
      if (run) this.port.runs++;
      if (j.whole) this.fly.runs++;
      if (j.dirty) { this.life.hustleTimes = [...(this.life.hustleTimes ?? []), Date.now()]; this.addDirty(j.base, j.title); if (j.id === 'drop' && j.from) this.under.street(j.from, 'drop'); return; }
    }
    let gross = j.base * frac * j.fatigue;
    if (j.kind === 'hustle' && j.id === 'express_delivery') gross += 20;
    if (frac >= 1 && j.timeLeft > j.timeTotal * 0.3) gross *= 1.1; // punctuality bonus
    gross = roundCent(gross * this.getWellbeingMultiplier());
    const tax = incomeTax(gross);
    const levy = roundCent(gross * 0.02);
    const net = roundCent(gross - tax - levy);
    this.state.cash = roundCent(this.state.cash + net);
    this.state.lifetimeEarnings = roundCent(this.state.lifetimeEarnings + net);
    const now = Date.now();
    if (j.kind === 'career') {
      l.shiftTimes = [...(l.shiftTimes ?? []).filter((t) => now - t < 600_000), now];
      const def = CAREERS.find((c) => c.id === j.id);
      const prog = this.state.careerProgress[j.id] ?? { rankIndex: 0, shiftsCompleted: 0 };
      if (frac >= 1) {
        prog.shiftsCompleted += 1;
        const next = def?.ranks[prog.rankIndex + 1];
        if (def && next && prog.shiftsCompleted >= next.shiftsNeeded) {
          prog.rankIndex += 1;
          this.toast('Promotion!', `Promoted to ${next.name}!`, 'success');
        }
      }
      this.state.careerProgress[j.id] = prog;
    } else {
      l.hustleTimes = [...(l.hustleTimes ?? []).filter((t) => now - t < 300_000), now];
      const def = SIDE_HUSTLES.find((h) => h.id === j.id);
      if (def) this.state.hustleCooldowns[j.id] = now + def.cooldownSec * 1000;
    }
    this.toast(
      `Payslip: ${j.title}`,
      `${tasks}/${total} tasks done${timedOut ? ' (time ran out)' : ''}. Gross $${gross.toFixed(2)} · Income tax -$${tax.toFixed(2)} · Health levy -$${levy.toFixed(2)} · Net +$${net.toFixed(2)}${j.fatigue < 1 ? ` · fatigue pay ${Math.round(j.fatigue * 100)}%` : ''}`,
      'success'
    );
    this.save();
    this.emit();
  }

  // ------------- The port -------------

  public get port(): PortSave { return (this.life.port ??= newPort()); }
  public get story(): StorySave { return (this.life.story ??= newStory()); }

  private earn(amount: number): void {
    this.state.cash = roundCent(this.state.cash + amount);
    this.state.lifetimeEarnings = roundCent(this.state.lifetimeEarnings + amount);
  }

  /** The boat waiting at the end of the pontoon. */
  public get myBoat(): OwnBoat | null { const p = this.port; return p.hired ?? (p.active && p.boats[p.active] ? p.active : null); }
  public hirePrice(id: OwnBoat): number { return Math.round((BOATS.find((b) => b.id === id)?.rent ?? 0) * (pastKnown(this.story) ? 0.75 : 1)); }

  public hireBoat(id: OwnBoat): boolean {
    const b = BOATS.find((q) => q.id === id)!;
    if (!this.payFor(this.hirePrice(id), 'Boat hire')) return false;
    this.port.hired = id;
    this.port.hireSec = HIRE_SEC;
    this.toast('Boat hire', `${b.name} is yours for ten minutes. It is tied up at the end of the pontoon.`, 'success');
    this.save(); this.emit();
    return true;
  }

  public buyBoat(id: OwnBoat): boolean {
    const b = BOATS.find((q) => q.id === id)!;
    if (this.port.boats[id] || !this.payFor(b.price, b.name)) return false;
    this.port.boats[id] = true;
    this.port.active = id;
    this.port.hired = null;
    this.toast('She is yours', `${b.name} is tied up at the end of the pontoon.`, 'success');
    this.pushNews('Port', 'New boat in the marina', `A local entrepreneur has taken delivery of the ${b.name}.`);
    this.save(); this.emit();
    return true;
  }

  public useOwnBoat(id: OwnBoat): void { if (this.port.boats[id]) { this.port.active = id; this.port.hired = null; this.save(); this.emit(); } }

  /** Once a second. Returns true when a hire boat has to go back. */
  public tickPort(afloat: boolean, sailing: boolean): boolean {
    const p = this.port;
    if (sailing) this.life.mood = clamp(this.life.mood + 0.12);
    if (!p.hired) return false;
    if (p.hireSec > 0 && --p.hireSec === 60) this.toast('Wren, on the radio', 'One minute left on your hire. Bring her home when you can.', 'info');
    if (p.hireSec > 0 || afloat) return false;
    p.hired = null;
    this.toast('Boat hire', 'Your time was up, so Wren has taken the boat back in.', 'info');
    this.save(); this.emit();
    return true;
  }

  public payFerry(): boolean { return this.payFor(FERRY_FARE, 'Ferry ticket'); }

  public buyRod(): void {
    if (this.port.rod || !this.payFor(ROD_PRICE, 'Fishing rod')) return;
    this.port.rod = true;
    this.toast('Fishing rod', 'Stand at the end of a pier, or stop your boat at sea, and press F.', 'success');
    this.save(); this.emit();
  }

  public fishCount(): number { return this.port.landed - (this.port.sold ?? 0); }
  public holdSize(): number { return BOATS.find((b) => b.id === this.myBoat)?.hold ?? 8; }

  /** A fish on deck. Returns false when there is no room for it. */
  public landFish(f: Fish, kg: number): boolean {
    const p = this.port;
    if (this.fishCount() >= this.holdSize()) { this.toast('No room', 'Your cool box is full. Sell your catch at Rosa\'s market.', 'warning'); return false; }
    p.hold[f.id] = Math.round(((p.hold[f.id] ?? 0) + kg) * 10) / 10;
    p.landed++;
    const record = kg > (p.best[f.id] ?? 0);
    if (record) p.best[f.id] = kg;
    this.life.mood = clamp(this.life.mood + 2 + f.fight * 5);
    this.life.energy = clamp(this.life.energy - 0.5 - f.fight * 2);
    this.toast(`${f.name}, ${kg} kg`, f.id === 'boot' ? 'Size nine. Well worn.' : `Worth about $${Math.round(f.price * kg)}.${record && kg > f.kg[0] * 1.2 ? ' Your biggest yet!' : ''}`, 'success');
    playSfx('splash');
    this.save(); this.emit();
    return true;
  }

  public catchWorth(): number { return catchValue(this.port.hold, (pastKnown(this.story) ? 1.2 : 1) * (this.myBoat === 'trawler' ? 1.15 : 1)); }

  public sellCatch(): void {
    const v = this.catchWorth(), n = this.fishCount();
    if (n <= 0) return;
    this.earn(v);
    this.port.hold = {};
    this.port.sold = this.port.landed;
    this.toast('Rosa', `${n} fish on the scales. +$${v.toFixed(2)}`, 'success');
    playSfx('buy');
    this.save(); this.emit();
  }

  public eatCatch(): void {
    if (this.fishCount() <= 0 || this.life.hunger > 90) return;
    const id = Object.keys(this.port.hold).find((k) => k !== 'boot');
    if (!id) return;
    const kg = FISH.find((f) => f.id === id)!.kg[0];
    this.port.hold[id] = Math.round((this.port.hold[id] - Math.max(kg, 0.5)) * 10) / 10;
    if (this.port.hold[id] <= 0) delete this.port.hold[id];
    this.port.sold = Math.min(this.port.landed, (this.port.sold ?? 0) + 1);
    if (this.fishCount() === 0) this.port.hold = {}; // that was the last one
    this.life.hunger = clamp(this.life.hunger + 30);
    this.toast('Grilled on the quay', 'Rosa cooks one for you with lemon and salt.', 'success');
    this.save(); this.emit();
  }

  public startPortRun(id: string): boolean {
    const r = RUNS.find((q) => q.id === id);
    if (!r) return false;
    const why = this.canWork() ?? (r.boat && !this.myBoat ? 'You need a boat for this. Hire or buy one from Wren at the marina.' : r.night && !isNight(this.clockTime) ? 'Come back after dark, between 20:00 and 05:00.' : null);
    if (why) { this.toast('Not now', why, 'warning'); return false; }
    const tired = Math.max(0.4, 1 - 0.15 * this.getJobCooldownInfo().hustlesRecent);
    this.job = { kind: 'hustle', id: r.id, title: r.name, site: 'Port', legs: r.legs.map((x) => ({ ...x })), legIdx: 0, doneLegs: 0, timeLeft: r.time, timeTotal: r.time, base: r.dirty ? Math.round(r.pay * tired) : r.pay, fatigue: tired, holdProg: 0, energy: r.energy, hunger: 5, dirty: r.dirty };
    this.toast(r.name, `${r.boat ? 'Take your boat and follow' : 'Follow'} the marker.${tired < 1 ? ` You have worked a lot lately: pay is ${Math.round(tired * 100)}%.` : ''}`, 'info');
    this.emit();
    return true;
  }

  /** The patrol launch found something it should not have. */
  public caughtAtSea(): void {
    this.job = null;
    const fine = this.chargeUpTo(600);
    this.crime.busts++;
    this.toast('Harbour patrol', `They put the cargo over the side and wrote you a fine. -$${fine.toFixed(0)}`, 'error');
    this.save(); this.emit();
  }

  public foundCrate(): void {
    const p = this.port, r = Math.random();
    p.crates++;
    this.life.mood = clamp(this.life.mood + 3);
    if (r < 0.62) { const v = 25 + Math.floor(Math.random() * 110); this.earn(v); this.toast('Floating crate', `${['Tinned peaches', 'Brass fittings', 'Good rope', 'A box of wristwatches', 'Dry tea'][p.crates % 5]}. The harbour pays you $${v} for it.`, 'success'); }
    else if (r < 0.8) { this.addDirty(150 + Math.floor(Math.random() * 200), 'Unmarked crate'); return; }
    else this.toast('A bottle with a letter in it', LETTERS[p.crates % LETTERS.length], 'info');
    this.save(); this.emit();
  }

  // ------------- Stories -------------

  /** The first nudge towards the main story. It says nothing about what the story is. */
  public tellOfUmbrella(): void {
    if (this.story.told || this.story.step > 0) return;
    this.story.told = true;
    this.toast('The Gilded Lion', 'Marco behind the bar says he is keeping something of yours. Press J to open your journal.', 'success');
    this.save();
  }

  /** You heard the next part of somebody's story. */
  public hearPart(key: string): void {
    const s = this.story, b = BIOS[key];
    if (!b) return;
    const n = (s.heard[key] = (s.heard[key] ?? 0) + 1);
    s.at[key] = Date.now();
    this.life.mood = clamp(this.life.mood + 3);
    if (n >= 3) {
      this.life.mood = clamp(this.life.mood + 8);
      s.items.push(`From ${b.name}`);
      this.toast(b.name, b.thanks, 'success');
      const total = storiesHeard(s);
      if (total === Object.keys(BIOS).length * 3) { this.earn(5000); this.toast('Everybody\'s friend', 'You have heard every story in Averon. The city chips in $5,000 to say thank you.', 'success'); }
    }
    this.save();
  }

  /** Finish the current step of the main story. */
  public advanceStory(ending?: Ending): void {
    const s = this.story, step = STEPS[s.step], knew = pastKnown(s);
    if (!step) return;
    if (step.gives) { s.items.push(step.gives); this.toast('You keep it', step.gives, 'info'); }
    if (ending) {
      s.ending = ending;
      if (ending === 'money') { this.earn(60_000); this.life.mood = clamp(this.life.mood - 25); }
      if (ending === 'truth') { this.life.mood = 100; this.earn(5000); }
      if (ending === 'law') { this.life.mood = clamp(this.life.mood + 25); this.life.licensePoints = 0; this.earn(5000); }
      this.pushNews('City', ending === 'money' ? 'Ashworth cancels engagements' : 'The truth about the Marigold', ending === 'money' ? 'No reason was given.' : 'Nineteen years on, Edmund Ashworth has admitted what was in her hold.');
    }
    s.step++;
    if (!knew && pastKnown(s)) { this.port.rod = true; this.toast(PAST.name, PAST.perk, 'success'); }
    if (s.step >= STEPS.length) {
      this.port.boats.sail = true;
      this.port.active = 'sail';
      this.port.hired = null;
      this.life.mood = 100;
      this.toast('The Little Marigold', 'The sailing boat is yours to keep. She is at the end of the pontoon.', 'success');
      playSfx('cheer');
    }
    this.save(); this.emit();
  }

  // ------------- The back streets -------------

  public get shady(): ShadySave { return (this.life.shady ??= newShady()); }

  public gain(n: number): void { this.earn(n); playSfx('coin'); this.save(); this.emit(); }
  public lose(n: number): void { this.chargeUpTo(n); this.life.mood = clamp(this.life.mood - 6); this.save(); this.emit(); }
  public pickpocketed(): number { const n = Math.min(this.state.cash, pickpocketTakes(this.state.cash)); if (n > 0) this.lose(n); return n; }

  /** Dealers take dirty money first. */
  public buyStuff(id: StuffId, rate = 1): boolean {
    const q = { ...STUFF[id], price: Math.round(STUFF[id].price * rate) }, c = this.crime;
    if (c.dirty >= q.price) c.dirty -= q.price;
    else if (!this.payFor(q.price, q.name)) return false;
    take(this.shady, this.life, id);
    this.toast(q.name, q.blurb, 'info');
    this.save(); this.emit();
    return true;
  }

  public tickShady(): ReturnType<typeof wearOff> { return this.life.shady ? wearOff(this.life.shady, this.life) : null; }

  public startDrop(dealer: string): boolean {
    const why = this.canWork();
    if (why) { this.toast('Not now', why, 'warning'); return false; }
    const d = dropRun(dealer === 'grey' ? 'cut' : dealer === 'tick' ? 'west' : ''), tired = Math.max(0.4, 1 - 0.15 * this.getJobCooldownInfo().hustlesRecent);
    this.job = { kind: 'hustle', id: 'drop', title: 'A favour', site: 'The alleys', legs: d.legs, legIdx: 0, doneLegs: 0, timeLeft: 240, timeTotal: 240, base: Math.round(d.pay * tired), fatigue: tired, holdProg: 0, energy: 5, hunger: 3, dirty: true, from: dealer, hot: d.hot };
    this.emit();
    return true;
  }

  public tipOff(dealer: string): void {
    const s = this.shady;
    s.gone[dealer] = 480;
    this.under.street(dealer, 'snitch');
    nudge((this.life.bonds ??= {}), dealer, -45);
    if (++s.tips > 1) s.ambushIn = 60 + Math.floor(Math.random() * 120);
    this.gain(150);
  }

  /** Friends of whoever you reported. True on the second they arrive. */
  public tipRevenge(): boolean {
    const s = this.shady;
    if (!s.ambushIn) return false;
    if (--s.ambushIn > 0) return false;
    delete s.ambushIn;
    return true;
  }

  public detox(): boolean {
    if (!this.payFor(TREATMENT, 'Clinic programme')) return false;
    Object.assign(this.shady, { habit: 0, crash: 0, high: 0 });
    this.life.health = clamp(this.life.health + 10);
    this.toast('City Clinic', 'A long talk, a cup of tea and a plan. The cravings are gone.', 'success');
    this.save(); this.emit();
    return true;
  }

  // ------------- Out of town, and up in the air -------------

  // ------------- Heists -------------

  /** Set while a heist is planned or running: no day jobs in the middle of one. */
  public heistOn = false;
  public get heist(): HeistSave { return (this.life.heist ??= newHeistSave()); }

  public learnNote(id: HeistId, note: NoteId): void {
    const l = (this.heist.notes[id] ??= []);
    if (!l.includes(note)) l.push(note);
    this.save(); this.emit();
  }

  /** Out of the door with the bags. Nothing is yours until they are somewhere safe. */
  public heistOut(hot: HotGoods | null, id: HeistId): void {
    const s = this.heist;
    s.cool[id] = COOL;
    if (hot) s.hot = hot;
    this.save(); this.emit();
  }

  public heistDone(): (HotGoods & { got: number }) | null {
    const s = this.heist, hot = s.hot, c = this.crime;
    if (!hot) return null;
    const def = heistDef(hot.id), before = rankFor(c.rep), gain = def.gain + (hot.ghost ? Math.round(def.gain * 0.4) : 0);
    delete s.hot;
    s.done[hot.id] = (s.done[hot.id] ?? 0) + 1;
    s.best[hot.id] = Math.max(s.best[hot.id] ?? 0, hot.net);
    if (hot.ghost) s.ghosts++;
    c.rep += gain;
    c.jobs++;
    this.under.seenBy('heist');
    this.life.mood = clamp(this.life.mood + 12);
    this.pushNews('Crime', hot.ghost ? `${def.name} opens to find empty shelves` : `Armed crew robs ${def.name}`, hot.ghost ? 'No alarm, no broken lock, no witnesses. Detectives say they have never seen anything like it.' : 'Police are asking for anybody who saw the getaway car to come forward.');
    const had = c.dirty;
    this.addDirty(hot.net, `${def.name}: done, +${gain} respect`);
    if (rankFor(c.rep) !== before) this.toast('New reputation', rankFor(c.rep), 'success');
    playSfx('cheer');
    return { ...hot, got: c.dirty - had };
  }

  /** The police have the bags. */
  public heistLost(): void {
    if (!this.heist.hot) return;
    delete this.heist.hot;
    this.toast('Everything back in its case', 'The police took the bags. There will be other nights.', 'error');
    this.save(); this.emit();
  }

  /** Once a second: places reopen. */
  public tickHeist(): void {
    const s = this.life.heist;
    if (!s) return;
    for (const k of Object.keys(s.cool) as HeistId[]) if ((s.cool[k]! -= 1) <= 0) delete s.cool[k];
  }

  public get fly(): FlySave { return (this.life.fly ??= newFly()); }

  /** A meal, a bed, a bandage. */
  public treat(cost: number, what: string, b: { hunger?: number; energy?: number; mood?: number; health?: number }): boolean {
    if (!this.payFor(cost, what)) return false;
    for (const k of ['hunger', 'energy', 'mood', 'health'] as const) this.life[k] = clamp(this.life[k] + (b[k] ?? 0));
    this.save(); this.emit();
    return true;
  }
  public passTime(mins: number): void {
    const next = this.clockTime + mins / 60;
    this.clockTime = next % 24;
    if (next >= 24) this.newDay();
  }

  public buyCourse(): boolean { if (!this.payFor(COURSE_PRICE, 'Flying course')) return false; this.fly.licence = 'course'; this.save(); return true; }
  public passTheory(): void { this.fly.licence = 'theory'; this.save(); }
  public passTest(): void {
    this.fly.licence = 'real';
    this.toast('Pilot\'s licence', 'You can hire or buy an aeroplane from Odalys, next door at Averon Field.', 'success');
    this.pushNews('City', 'New pilot at Averon Field', 'Residents near the runway have been told not to worry.');
    this.save(); this.emit();
  }
  public buyFakeLicence(): boolean {
    if (this.crime.dirty >= FAKE_PRICE) this.crime.dirty -= FAKE_PRICE;
    else if (!this.payFor(FAKE_PRICE, 'A card with your photo on it')) return false;
    this.fly.licence = 'fake';
    this.save(); this.emit();
    return true;
  }
  public loseFakeLicence(): void { this.fly.licence = 'none'; this.save(); }
  private canFly(): boolean { return this.fly.licence === 'real' || this.fly.licence === 'fake'; }

  public hirePlane(id: PlaneId): boolean {
    if (!this.canFly() || !this.payFor(planeSpec(id).rent, 'Aircraft hire')) return false;
    Object.assign(this.fly, { active: id, hired: true, hireSec: PLANE_HIRE_SEC, at: 'averon', health: 100 });
    this.save(); this.emit();
    return true;
  }
  public buyPlane(id: PlaneId): boolean {
    if (!this.payFor(planeSpec(id).price, planeSpec(id).name)) return false;
    this.fly.planes[id] = true;
    Object.assign(this.fly, { active: id, hired: false, hireSec: 0, at: 'averon', health: 100 });
    this.toast('Yours', `The ${planeSpec(id).name} is on the apron at Averon Field.`, 'success');
    this.save(); this.emit();
    return true;
  }
  /** One of yours, brought round to Averon Field. */
  public usePlane(id: PlaneId): void {
    const f = this.fly;
    if (!f.planes[id]) return;
    Object.assign(f, { health: f.active === id && !f.hired ? f.health : 100, active: id, hired: false, hireSec: 0, at: 'averon' });
    this.save();
  }
  public planeAt(at: StripId): void { this.fly.at = at; this.save(); }
  public wearPlane(n: number): void { this.fly.health = Math.max(1, this.fly.health - n); }
  public planeRepair(): number { const f = this.fly; return f.active ? Math.max(50, Math.round((100 - f.health) * planeSpec(f.active).price * 0.0011)) : 0; }
  public repairPlane(): boolean { if (!this.payFor(this.planeRepair(), 'Aircraft repair')) return false; Object.assign(this.fly, { health: 100, at: 'averon' }); this.save(); return true; }
  public landed(sink: number, runway: boolean): void {
    const f = this.fly;
    f.landings++;
    if (runway) f.best = Math.min(f.best, sink);
    if (sink > 3.6) this.wearPlane(4);
    this.life.mood = clamp(this.life.mood + (sink < 1.2 ? 4 : 1));
    this.save();
  }
  public wreckPlane(): void {
    const f = this.fly;
    if (!f.active) return;
    if (f.hired) {
      const bill = this.chargeUpTo(Math.round(planeSpec(f.active).price * 0.08));
      this.toast('Odalys Reyes', `Insurance covers most of it. You owe the rest: -$${bill.toLocaleString()}.`, 'error');
      Object.assign(f, { active: null, hired: false, hireSec: 0, health: 100 });
    } else Object.assign(f, { health: 0, at: 'averon' }); // hers to mend, when you can pay
    this.save(); this.emit();
  }
  /** Once a second. Says "over" when the hire runs out. */
  public tickFly(flying: boolean): 'over' | null {
    const f = this.life.fly;
    if (!f) return null;
    if (flying) f.mins += 1 / 60;
    if (!f.hired) return null;
    f.hireSec--;
    if (f.hireSec < 0 && flying && f.hireSec % 60 === 0 && f.active) this.chargeUpTo(Math.round(planeSpec(f.active).rent / 6));
    if (f.hireSec === 0) { if (!flying) Object.assign(f, { active: null, hired: false }); return 'over'; }
    if (f.hireSec < 0 && !flying) Object.assign(f, { active: null, hired: false });
    return null;
  }
  public startAirRun(id: string): boolean {
    const r = AIR_RUNS.find((q) => q.id === id), why = this.canWork();
    if (!r) return false;
    if (why) { this.toast('Not now', why, 'warning'); return false; }
    const tired = Math.max(0.55, 1 - 0.1 * this.getJobCooldownInfo().hustlesRecent), t = r.time + 90;
    this.job = { kind: 'hustle', id: r.id, title: r.name, site: 'Air work', legs: runLegs(r), legIdx: 0, doneLegs: 0, timeLeft: t, timeTotal: t, base: r.dirty ? Math.round(r.pay * tired) : r.pay, fatigue: tired, holdProg: 0, energy: 7, hunger: 4, dirty: r.dirty, whole: true };
    this.emit();
    return true;
  }

  public getBailCost(): number {
    return this.life.noBail ? 0 : Math.round((600 + (this.life.jailSec ?? 0) * 8 + Math.max(0, this.state.cash + this.state.bankBalance) * 0.04) / 50) * 50; // once sentenced, there is nothing to pay
  }

  public payBail(): boolean {
    if (this.life.noBail) {
      this.toast('Bail denied', 'The judge refused bail for this one.', 'error');
      return false;
    }
    const cost = this.getBailCost();
    if (!this.spendCashOrBank(cost)) {
      this.toast('Bail', `You need $${cost} for bail.`, 'warning');
      return false;
    }
    this.life.jailSec = 0;
    this.emptyPockets();
    delete this.life.prison;
    this.toast('Bail paid', `Bail posted (-$${cost}). You are free to go.`, 'success');
    this.save();
    this.emit();
    return true;
  }

  public payClearPoint(): boolean {
    if (this.life.licensePoints <= 0) {
      this.toast('Police Station', 'Your license is clean.', 'info');
      return false;
    }
    if (!this.spendCashOrBank(350)) {
      this.toast('Police Station', 'You need $350.', 'warning');
      return false;
    }
    this.life.licensePoints -= 1;
    this.toast('Police Station', 'Course paid. One license point removed (-$350).', 'success');
    this.save();
    this.emit();
    return true;
  }

  /** Free or paid social actions inside venues (chat, rounds, games, food from the guard...). */
  public socialAction(opts: { cost?: number; mood?: number; tipsy?: number; hunger?: number; energy?: number; label: string }): boolean {
    const l = this.life;
    if ((opts.tipsy ?? 0) > 0 && l.tipsy >= 85) {
      this.toast(opts.label, 'You are too drunk for another drink.', 'warning');
      return false;
    }
    if (opts.cost && !this.spendCashOrBank(opts.cost)) {
      this.toast(opts.label, `You need $${opts.cost}.`, 'warning');
      return false;
    }
    if (opts.mood) l.mood = clamp(l.mood + opts.mood);
    if (opts.tipsy) l.tipsy = clamp(l.tipsy + opts.tipsy, 0, 105);
    if (opts.hunger) l.hunger = clamp(l.hunger + opts.hunger);
    if (opts.energy) l.energy = clamp(l.energy + opts.energy);
    if (opts.cost) l.totalSpentVenues = roundCent(l.totalSpentVenues + opts.cost);
    this.save();
    this.emit();
    return true;
  }

  /** Taxi fee when the player gets a ride home instead of driving. */
  public payTaxi(): boolean {
    if (!this.spendCashOrBank(30)) {
      this.toast('Taxi', 'You need $30 for a taxi.', 'warning');
      return false;
    }
    this.save();
    this.emit();
    this.toast('Taxi', 'A taxi took you home safely (-$30). Smart move.', 'success');
    return true;
  }

  private spendCashOrBank(amount: number): boolean {
    if (!Number.isFinite(amount) || amount < 0) return false;
    const avail = this.state.cash + this.state.bankBalance;
    if (avail + 1e-6 < amount) return false;
    if (this.state.cash >= amount) {
      this.state.cash = roundCent(Math.max(0, this.state.cash - amount));
    } else {
      const rem = amount - this.state.cash;
      this.state.cash = 0;
      this.state.bankBalance = roundCent(Math.max(0, this.state.bankBalance - rem));
    }
    return true;
  }

  private startNextEvent(): void {
    const ev = WORLD_EVENTS[Math.floor(Math.random() * WORLD_EVENTS.length)];
    this.activeEvent = ev;
    this.eventRemainingSec = ev.durationSec;
    this.marketIndex = roundCent(Math.max(0.75, Math.min(1.22, 1.0 + ev.marketShift + (Math.random() - 0.5) * 0.08)));
    this.pushNews('World', ev.name, ev.description);
  }

  public pushNews(category: string, headline: string, summary: string): void {
    this.state.newsFeed.unshift({ category, headline, summary, timestamp: Date.now() });
    if (this.state.newsFeed.length > 12) this.state.newsFeed.pop();
  }

  /** Called every 1 second by main loop */
  public tickEconomySecond(): void {
    this.wageTickCounter += 1;
    this.eventRemainingSec -= 1;
    if (this.eventRemainingSec <= 0) {
      this.startNextEvent();
      if (this.activeEvent) {
        this.toast(`WORLD EVENT: ${this.activeEvent.name}`, this.activeEvent.description, 'warning');
      }
    }

    const metrics = this.getMetrics();
    let changed = false;

    for (const [id, biz] of Object.entries(this.state.businesses)) {
      const ev = metrics.businessEvals[id];
      if (!ev) continue;
      if (ev.netProfitPerSec > 0) {
        biz.totalEarned = roundCent(biz.totalEarned + ev.netProfitPerSec);
      }
      if (ev.supplyBurnPerMin > 0) {
        biz.supplyPct = Math.max(0, roundCent(biz.supplyPct - ev.supplyBurnPerMin / 60));
      }
      // Auto-restock runs every tick (even when sales have stalled at 0% supply) and warns if you cannot afford it
      if (biz.autoRestock && biz.supplyPct < 35) {
        const r = this.restockBusiness(id, true);
        if (!r.success && this.wageTickCounter % 45 === 0) {
          this.toast('Auto-Restock', `Could not restock ${this.bizName(id)}: ${r.message}`, 'warning');
        }
      }
    }

    this.tickTaxAndInsurance(metrics.profitPerSec, metrics.businessEvals);
    this.tickCompanies(metrics);

    // Apply exact ProfitPerSec so Cash on Hand ALWAYS matches HUD PROFIT / SEC
    if (metrics.profitPerSec > 0) {
      this.state.cash = roundCent(this.state.cash + metrics.profitPerSec);
      this.state.lifetimeEarnings = roundCent(this.state.lifetimeEarnings + metrics.profitPerSec);
      changed = true;
    } else if (metrics.profitPerSec < 0) {
      const needed = Math.abs(metrics.profitPerSec);
      const avail = this.state.cash + this.state.bankBalance;
      if (avail < needed && metrics.payrollPerSec > 0) {
        this.unpaidWageThisCycle = true;
      }
      const deduct = Math.min(avail, needed);
      if (deduct > 0) {
        this.spendCashOrBank(deduct);
        changed = true;
      }
    }

    // 30-second wage-cycle morale review
    if (this.wageTickCounter % 30 === 0 && this.state.employees.length > 0 && metrics.payrollPerSec > 0) {
      if (!this.unpaidWageThisCycle) {
        for (const emp of this.state.employees) emp.unpaidCycles = 0;
        for (const biz of Object.values(this.state.businesses)) {
          biz.staffMorale = Math.min(100, biz.staffMorale + 2);
        }
      } else {
        for (const biz of Object.values(this.state.businesses)) {
          biz.staffMorale = Math.max(0, biz.staffMorale - 15);
        }
        const kept = [];
        const quitNames: string[] = [];
        for (const emp of this.state.employees) {
          emp.unpaidCycles += 1;
          if (emp.unpaidCycles >= 3) quitNames.push(emp.name);
          else kept.push(emp);
        }
        this.state.employees = kept;
        if (quitNames.length > 0) {
          this.toast('Staff Quit (Unpaid Wages)', `${quitNames.join(', ')} quit after 3 missed cycles.`, 'error');
        } else {
          this.toast('Missed Payroll', 'Could not cover staff wages! Morale dropped (-15).', 'warning');
        }
      }
      this.unpaidWageThisCycle = false;
      changed = true;
    }

    if (changed || this.wageTickCounter % 10 === 0) {
      this.save();
    }
    this.emit('tick');
  }

  /** Called every 15 seconds by main loop */
  public tickStockMarket(): void {
    this.stockTickCount += 1;
    const macroDrift = (this.marketIndex - 1.0) * 0.015;
    const activeEventId = this.activeEvent?.id ?? null;

    for (const def of STOCKS) {
      const st = this.stocks[def.ticker];
      if (!st) continue;
      const eventBoost = activeEventId && def.linkedEventIds.includes(activeEventId) ? 0.014 : 0;
      const reversion = ((def.basePrice - st.price) / def.basePrice) * 0.025;
      const noise = (Math.random() - 0.5) * 2 * def.volatility;
      const deltaPct = Math.max(-0.1, Math.min(0.1, noise + macroDrift + eventBoost + reversion + st.orderPressure + this.under.nudgeStock(def.ticker)));

      st.prevPrice = st.price;
      st.price = roundCent(Math.max(def.minPrice, Math.min(def.maxPrice, st.price * (1 + deltaPct))));
      st.orderPressure *= 0.35;
      st.volume += Math.floor(80 + Math.random() * 850);
      st.history.push(st.price);
      if (st.history.length > 30) st.history.shift();
    }

    // Process limit orders
    const remainingOrders = [];
    for (const ord of this.state.stockPortfolio.limitOrders) {
      const price = this.stocks[ord.ticker]?.price ?? 0;
      let filled = false;
      if (ord.side === 'buy' && price > 0 && price <= ord.targetPrice) {
        filled = this.buyStock(ord.ticker, ord.shares, true).success;
      } else if (ord.side === 'sell' && price >= ord.targetPrice) {
        filled = this.sellStock(ord.ticker, ord.shares, true).success;
      }
      if (!filled) remainingOrders.push(ord);
    }
    this.state.stockPortfolio.limitOrders = remainingOrders;

    // Periodic quarterly earnings (every 6 ticks)
    if (this.stockTickCount % 6 === 0) {
      const def = STOCKS[Math.floor(Math.random() * STOCKS.length)];
      const st = this.stocks[def.ticker];
      const surprise = (Math.random() - 0.5) * 0.22;
      st.lastRevenueM = Math.max(10, Math.round(def.baseRevenueM * (1 + surprise)));
      st.lastProfitM = Math.round(def.baseProfitM * (1 + surprise * 1.4));
      st.price = roundCent(Math.max(def.minPrice, Math.min(def.maxPrice, st.price * (1 + surprise * 0.4))));
      st.lastEarningsText =
        surprise >= 0.03
          ? `Beat estimates! Rev $${st.lastRevenueM}M, Profit $${st.lastProfitM}M.`
          : surprise <= -0.03
          ? `Missed outlook. Rev $${st.lastRevenueM}M, Profit $${st.lastProfitM}M.`
          : `In-line quarter: Rev $${st.lastRevenueM}M, Profit $${st.lastProfitM}M.`;
      this.pushNews('Market', `${def.ticker} Quarterly Report`, st.lastEarningsText);
    }

    // Periodic dividends (every 8 ticks, paid straight to Cash!)
    if (this.stockTickCount % 8 === 0) {
      const now = Date.now();
      let divTotal = 0;
      for (const [ticker, pos] of Object.entries(this.state.stockPortfolio.positions)) {
        const def = STOCKS.find((s) => s.ticker === ticker);
        const st = this.stocks[ticker];
        if (def && st && def.dividendYieldPct > 0 && pos.shares > 0 && now - pos.lastBoughtAt >= 60_000) {
          divTotal += roundCent(pos.shares * st.price * (def.dividendYieldPct / 100));
        }
      }
      if (divTotal > 0) {
        this.state.cash = roundCent(this.state.cash + divTotal);
        this.state.lifetimeEarnings = roundCent(this.state.lifetimeEarnings + divTotal);
        this.state.stockPortfolio.totalDividendsEarned = roundCent(
          this.state.stockPortfolio.totalDividendsEarned + divTotal
        );
        this.toast('ASX Dividend Payout', `Received +$${divTotal.toFixed(2)} Cash in stock dividends!`, 'success');
      }
    }

    this.save();
    this.emit('market');
  }

  // ---- BUSINESSES & STAFFING ----
  public foundBusiness(businessId: string): { success: boolean; message: string } {
    const def = defOf(businessId);
    if (!def) return { success: false, message: 'Unknown business.' };
    if (this.state.businesses[businessId]) return { success: false, message: `You already own ${def.name}.` };
    if (!this.spendCashOrBank(def.foundCost)) {
      const msg = `Need $${def.foundCost.toLocaleString()} (Cash or Bank) to found ${def.name}.`;
      this.toast('Insufficient Funds', msg, 'warning');
      return { success: false, message: msg };
    }
    this.state.businesses[businessId] = {
      id: businessId,
      level: 1,
      totalEarned: 0,
      supplyPct: 100,
      reputation: 65,
      pricingTier: 'standard',
      staffMorale: 80,
      autoRestock: false,
    };
    this.save();
    this.emit();
    this.toast('Business Founded!', `${def.name} opened! Assign required operational staff to start serving customers.`, 'success');
    return { success: true, message: `Founded ${def.name}` };
  }

  // ---- COMPANIES: starting one properly, and the diary that comes with it ----

  public typeName(id: string): string { return defOf(id)?.name ?? id; }
  public bizName(id: string): string {
    return this.state.businesses[id]?.co?.name ?? OLD_NAMES[id] ?? defOf(id)?.name ?? id;
  }
  public get board(): Board { const b = (this.life.board ??= newBoard()); b.refused ??= {}; return b; }

  /** Sign the lease, pay the builders and register the name. Whatever was not borrowed comes out of your pocket. */
  public startCompany(type: string, plan: Plan): { success: boolean; message: string; id?: string } {
    const def = defOf(type);
    if (!def) return { success: false, message: 'Unknown business.' };
    if (this.takenBlocks().has(plan.site)) {
      const message = 'You already have a place on that block.';
      this.toast('Pick another block', message, 'warning');
      return { success: false, message };
    }
    let businessId = def.id;
    for (let n = 2; this.state.businesses[businessId]; n++) businessId = `${def.id}#${n}`;
    if (plan.share > 0 && plan.form !== 'ltd') return { success: false, message: 'Only a limited company can sell a share.' };
    const mine = Math.max(0, startCosts(def, plan.form, plan.site).total - plan.loan - plan.invest);
    if (!this.spendCashOrBank(mine)) {
      const message = `You need $${mine.toLocaleString()} of your own. Talk to the bank, or pick a cheaper block.`;
      this.toast('Not enough money yet', message, 'warning');
      return { success: false, message };
    }
    // Whatever they lent beyond today's bills is yours to hire people with
    this.state.cash = roundCent(this.state.cash + Math.max(0, plan.loan + plan.invest - startCosts(def, plan.form, plan.site).total));
    const co = newCompany(def, plan);
    this.state.businesses[businessId] = { id: businessId, level: 1, totalEarned: 0, supplyPct: 100, reputation: 55, pricingTier: 'standard', staffMorale: 75, autoRestock: false, co };
    this.pushNews('Business', `${co.name} takes a lease`, `${siteOf(co.site).name}. The builders are in.`);
    this.save();
    this.emit();
    this.toast(co.name, `Registered. The builders need about ${fitoutSec(def)} seconds. Hire your team while you wait. They are paid from opening day.`, 'success');
    return { success: true, message: `Started ${co.name}`, id: businessId };
  }

  /** Blocks where something of yours already stands, legal or not. */
  public takenBlocks(): Set<string> {
    return new Set([...Object.values(this.state.businesses).map((b) => b.co?.site ?? ''), ...this.crime.ops.map((o) => o.site)].filter((s) => blockOf(s)));
  }

  /** Jobs that must be filled before this business can open its doors. */
  public missingRoles(id: string): { roleId: string; count: number }[] {
    const def = defOf(id);
    return (def?.roleSlots ?? []).filter((q) => q.required)
      .map((q) => ({ roleId: q.roleId, count: q.minCount - this.state.employees.filter((e) => e.businessId === id && e.roleId === q.roleId).length }))
      .filter((q) => q.count > 0);
  }
  public teamCost(id: string): number {
    return this.missingRoles(id).reduce((a, q) => a + q.count * (EMPLOYEE_ROLES.find((e) => e.id === q.roleId)?.hireCost ?? 0), 0);
  }
  public hireTeam(id: string): void {
    const cost = this.teamCost(id);
    if (cost > this.state.cash + this.state.bankBalance) { this.toast('Not enough for a full team', `You need $${cost.toLocaleString()} to hire everybody at once.`, 'warning'); return; }
    for (const q of this.missingRoles(id)) for (let i = 0; i < q.count; i++) {
      if (this.hireEmployee(q.roleId).success) this.state.employees[this.state.employees.length - 1].businessId = id;
    }
    this.save();
    this.emit();
  }

  private tickCompanies(metrics: EconomyMetrics): void {
    const b = this.board, ids = Object.keys(this.state.businesses);
    for (const k of Object.keys(b.refused) as MeetingKind[]) if ((b.refused[k]! -= 1) <= 0) delete b.refused[k];
    const canPay = this.state.cash + this.state.bankBalance + metrics.profitPerSec > 0;
    for (const id of ids) {
      const biz = this.state.businesses[id], co = biz.co, ev = metrics.businessEvals[id];
      if (!co || !ev) continue;
      if (co.stage !== 'open') {
        if (co.stage === 'fitout') {
          if (--co.left > 0) continue;
          co.stage = 'staffing';
          co.left = 8;
          this.toast(co.name, this.missingRoles(id).length ? 'The builders are done. The inspector will not come until you have hired your team.' : 'The builders are done. The inspector is on the way.', 'info');
        } else if (this.missingRoles(id).length === 0 && --co.left <= 0) {
          co.stage = 'open';
          this.toast(`${co.name} is open`, 'The inspector signed the form and bought the first thing on the counter.', 'success');
          this.pushNews('Business', `${co.name} opens its doors`, `Another reason to visit the ${siteOf(co.site).name}.`);
          playSfx('cheer');
          this.save();
        }
        continue;
      }
      if (ev.loanPerSec > 0 && canPay) {
        co.loan = roundCent(Math.max(0, co.loan - co.payPerSec));
        if (co.loan === 0) this.toast(co.name, 'The bank loan is paid off. Every last cent.', 'success');
      }
      for (const c of co.contracts) c.left--;
      const done = co.contracts.filter((c) => c.left <= 0);
      if (done.length) {
        co.contracts = co.contracts.filter((c) => c.left > 0);
        biz.reputation = Math.min(100, biz.reputation + 4);
        this.toast('Contract finished', `${done[0].who} is happy with ${co.name}. People are talking about you, nicely.`, 'success');
      }
      // Word gets around, slowly: full shelves and a full team, or an empty shop
      if (this.wageTickCounter % 30 === 0) {
        const poor = ev.missingRequiredRoles.length > 0 || biz.supplyPct < 10;
        biz.reputation = Math.max(10, Math.min(100, biz.reputation + (poor ? (co.contracts.length ? -4 : -2) : biz.reputation < 80 ? 1 : 0)));
      }
    }
    // The diary
    for (const m of [...b.diary]) {
      if (!this.state.businesses[m.biz]) { b.diary = b.diary.filter((q) => q !== m); continue; }
      if (--m.left === 60) this.toast(TITLES[m.kind], `${GUESTS[m.kind].name} is waiting. One minute left.`, 'warning');
      if (m.left <= 0) this.missMeeting(m);
    }
    const open = ids.filter((id) => (this.state.businesses[id].co?.stage ?? 'open') === 'open' && !b.diary.some((m) => m.biz === id));
    if (!open.length || b.diary.length >= 2 || --b.next > 0) return;
    const id = open[Math.floor(Math.random() * open.length)];
    this.bookMeeting(id, nextKind(this.state.businesses[id], metrics.businessEvals[id], b.last ?? null, Math.random()));
    b.next = 110 + Math.floor(Math.random() * 60);
  }

  private bookMeeting(biz: string, kind: MeetingKind): void {
    const b = this.board;
    b.diary.push({ id: b.seq++, kind, biz, left: DIARY_SEC });
    b.last = kind;
    this.toast(`In your diary: ${TITLES[kind].toLowerCase()}`, `${GUESTS[kind].name} wants to talk about ${this.bizName(biz)}. Open Businesses when you are ready.`, 'info');
    playSfx('bell');
    this.save();
    this.emit();
  }

  /** You can ask for a meeting yourself, but people will not drop everything every five minutes. */
  public askForMeeting(biz: string, kind: MeetingKind): void {
    const b = this.board;
    if (b.diary.some((m) => m.biz === biz)) { this.toast('Diary', 'You already have a meeting about this one.', 'info'); return; }
    if ((b.refused[kind] ?? 0) > 0) { this.toast(GUESTS[kind].name, `Not so soon. Try again in ${Math.ceil(b.refused[kind]!)} seconds.`, 'info'); return; }
    this.bookMeeting(biz, kind);
  }

  public prepareFor(m: Meeting): void {
    if (m.prep || !this.payFor(this.prepCost(m), 'An evening with the books')) return;
    m.prep = true;
    this.save();
    this.emit();
  }
  public prepCost(m: Meeting): number { return Math.max(15, Math.round((defOf(m.biz)?.foundCost ?? 0) * 0.02)); }

  private missMeeting(m: Meeting): void {
    const b = this.board, biz = this.state.businesses[m.biz];
    b.diary = b.diary.filter((q) => q !== m);
    b.missed++;
    let what = 'Word gets around.';
    if (m.kind === 'team') { biz.staffMorale = Math.max(0, biz.staffMorale - 8); what = 'Your staff waited for you. Morale has dropped.'; }
    else if (m.kind === 'landlord' && biz.co) { biz.co.rent = roundCent(Math.min(1.3, biz.co.rent + 0.06)); what = 'He settled the rent without you. It went up.'; }
    else if (m.kind !== 'buyout' && m.kind !== 'review') biz.reputation = Math.max(10, biz.reputation - 3);
    this.toast(`You missed a meeting`, `${GUESTS[m.kind].name} has gone home. ${what}`, 'warning');
    this.save();
    this.emit();
  }

  /** The honest state of things, which is what the other side of the table can see too. */
  public meetingFacts(biz: string | null, need = 0, name = ''): Facts {
    const ev = biz ? this.getMetrics().businessEvals[biz] : undefined, own = biz ? this.state.businesses[biz] : undefined;
    const cap = ev?.operatingCapacityPerMin ?? 0, gross = ev?.grossRevenuePerSec ?? 0;
    return {
      name: biz ? this.bizName(biz) : name, form: own?.co?.form ?? 'ltd', margin: gross > 0 ? (ev?.netProfitPerSec ?? 0) / gross : 0, profit: ev?.netProfitPerSec ?? 0, sales: gross,
      rep: own?.reputation ?? 60, morale: own?.staffMorale ?? 70, supply: own?.supplyPct ?? 100, staffed: !!ev && ev.missingRequiredRoles.length === 0, spare: cap > 0 ? (cap - (ev?.salesPerMin ?? 0)) / cap : 0,
      cash: this.state.cash + this.state.bankBalance, need, others: Object.values(this.state.businesses).filter((q) => (q.co?.stage ?? 'open') === 'open' && q !== own).length, record: Math.min(3, this.life.arrests ?? 0), level: own?.level ?? 1, loan: own?.co?.loan ?? 0,
    };
  }

  public meetingOver(m: Meeting | null, kind: MeetingKind, agreed: boolean): void {
    const b = this.board;
    if (m) b.diary = b.diary.filter((q) => q.id !== m.id);
    b.attended++;
    b.refused[kind] = agreed ? 150 : 90;
    b.next = Math.max(b.next, 70);
    this.save();
    this.emit();
  }

  /** Carry out what was agreed across the table. */
  public settle(biz: string, deal: Deal): void {
    const own = this.state.businesses[biz], def = defOf(biz);
    if (!own || !def) return;
    // Businesses bought before companies existed get their paperwork the first time it is needed, on the terms they already had
    const co = (own.co ??= { name: this.bizName(biz), form: 'ltd', site: 'high', stage: 'open', left: 0, loan: 0, payPerSec: 0, share: 0, goods: 1, rent: 1 / siteOf('high').rent, contracts: [] });
    if (deal.type === 'goods') { co.goods = deal.factor; this.toast(co.name, `Stock now costs ${Math.round((1 - deal.factor) * 100)}% less than the going rate.`, 'success'); }
    if (deal.type === 'rent') { co.rent = deal.factor; this.toast(co.name, deal.factor < 1 ? 'New lease signed. The rent is down.' : deal.factor > 1 ? 'New lease signed. The rent is up.' : 'New lease signed at the same rent.', deal.factor > 1 ? 'warning' : 'success'); }
    if (deal.type === 'contract') { co.contracts = [...co.contracts, { who: deal.who, perSec: deal.perSec, left: deal.sec }].slice(-2); this.toast('Contract signed', `${deal.who} pays ${co.name} $${Math.round(deal.perSec * 60).toLocaleString()} a minute. Keep the team complete.`, 'success'); }
    if (deal.type === 'morale') {
      if (!this.payFor(deal.bonus, 'Staff bonus')) return;
      own.staffMorale = Math.min(100, own.staffMorale + deal.gain);
      this.toast(co.name, `Morale is up to ${Math.round(own.staffMorale)}%.`, 'success');
    }
    if (deal.type === 'tax') { const cut = roundCent((this.life.taxOwed ?? 0) * deal.cut); this.life.taxOwed = roundCent((this.life.taxOwed ?? 0) - cut); this.toast('Beatrix Cole', `You owe $${Math.round(cut).toLocaleString()} less tax than you did this morning.`, 'success'); }
    if (deal.type === 'sale') {
      const got = Math.max(0, Math.round(deal.price - co.loan));
      this.state.employees = this.state.employees.filter((e) => e.businessId !== biz);
      delete this.state.businesses[biz];
      this.earn(got);
      this.pushNews('Business', `Lindqvist Group buys ${co.name}`, 'The price was not disclosed. Everybody disclosed it anyway.');
      this.toast('Sold', `${co.name} is no longer yours. $${got.toLocaleString()} is.`, 'success');
    }
    this.save();
    this.emit();
  }

  public upgradeBusiness(businessId: string): { success: boolean; message: string } {
    const def = defOf(businessId);
    const biz = this.state.businesses[businessId];
    if (!def || !biz) return { success: false, message: 'Business not owned.' };
    if (biz.level >= def.maxLevel) return { success: false, message: 'Already at max level.' };
    const cost = getUpgradeCost(def, biz.level);
    if (!this.spendCashOrBank(cost)) {
      const msg = `Need $${cost.toLocaleString()} to upgrade ${def.name}.`;
      this.toast('Insufficient Funds', msg, 'warning');
      return { success: false, message: msg };
    }
    biz.level += 1;
    this.save();
    this.emit();
    this.toast('Business Upgraded!', `${this.bizName(businessId)} reached Level ${biz.level}!`, 'success');
    return { success: true, message: `Upgraded to Level ${biz.level}` };
  }

  public restockBusiness(businessId: string, silent = false): { success: boolean; message: string } {
    const def = defOf(businessId);
    const biz = this.state.businesses[businessId];
    if (!def || !biz) return { success: false, message: 'Business not owned.' };
    const missing = Math.max(0, 100 - biz.supplyPct);
    if (missing < 1) return { success: false, message: 'Already fully stocked.' };
    const cost = Math.max(15, Math.round((missing / 100) * def.foundCost * 0.14 * (biz.co?.goods ?? 1)));
    if (!this.spendCashOrBank(cost)) {
      if (!silent) this.toast('Restock Failed', `Need $${cost} to restock ${this.bizName(businessId)}.`, 'warning');
      return { success: false, message: `Need $${cost} to restock.` };
    }
    biz.supplyPct = 100;
    this.save();
    this.emit();
    if (!silent) this.toast('Restocked', `${this.bizName(businessId)} supply refilled to 100% (-$${cost}).`, 'success');
    return { success: true, message: 'Restocked.' };
  }

  public setBusinessPricing(businessId: string, tier: PricingTier): void {
    const biz = this.state.businesses[businessId];
    if (!biz) return;
    biz.pricingTier = tier;
    this.save();
    this.emit();
  }

  public toggleAutoRestock(businessId: string): void {
    const biz = this.state.businesses[businessId];
    if (!biz) return;
    biz.autoRestock = !biz.autoRestock;
    this.save();
    this.emit();
  }

  public hireEmployee(roleId: string): { success: boolean; message: string } {
    const def = EMPLOYEE_ROLES.find((r) => r.id === roleId);
    if (!def) return { success: false, message: 'Unknown role.' };
    if (!this.spendCashOrBank(def.hireCost)) {
      const msg = `Need $${def.hireCost.toLocaleString()} to hire a ${def.title}.`;
      this.toast('Insufficient Funds', msg, 'warning');
      return { success: false, message: msg };
    }
    const name = `${FIRST_NAMES[Math.floor(Math.random() * FIRST_NAMES.length)]} (${def.title})`;
    // Auto-assign to first owned business that needs this role
    let autoBizId: string | null = null;
    const short = Object.keys(this.state.businesses).find((id) => this.missingRoles(id).some((q) => q.roleId === roleId));
    if (short) autoBizId = short;
    else for (const [bId] of Object.entries(this.state.businesses)) {
      const bDef = defOf(bId);
      if (bDef && (roleId === 'manager' || bDef.roleSlots.some((s) => s.roleId === roleId))) {
        autoBizId = bId;
        break;
      }
    }
    this.state.employees.push({
      uid: `EMP_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
      name,
      roleId,
      skillLevel: 1,
      businessId: autoBizId,
      unpaidCycles: 0,
    });
    this.save();
    this.emit();
    this.toast('Employee Hired', `Hired ${name}${autoBizId ? ' and assigned to your business!' : '.'}`, 'success');
    return { success: true, message: `Hired ${name}` };
  }

  public assignEmployee(uid: string, businessId: string | null): void {
    const emp = this.state.employees.find((e) => e.uid === uid);
    if (!emp) return;
    emp.businessId = businessId;
    this.save();
    this.emit();
  }

  public fireEmployee(uid: string): void {
    this.state.employees = this.state.employees.filter((e) => e.uid !== uid);
    this.save();
    this.emit();
    this.toast('Employee Released', 'Staff member removed from payroll.', 'info');
  }

  // ---- STOCK EXCHANGE (ASX) ----
  public buyStock(ticker: string, shares: number, isLimit = false): { success: boolean; message: string } {
    const st = this.stocks[ticker];
    if (!st) return { success: false, message: 'Unknown ticker.' };
    const qty = Math.floor(shares);
    if (qty < 1 || qty > MAX_SHARES_PER_ORDER) return { success: false, message: 'Invalid share count.' };

    const existing = this.state.stockPortfolio.positions[ticker];
    const currentShares = existing?.shares ?? 0;
    if (currentShares + qty > MAX_SHARES_PER_POSITION) return { success: false, message: 'Position limit reached.' };

    const { total, fee } = computeBuyTotal(st.price, qty);
    if (!this.spendCashOrBank(total)) {
      const msg = `Need $${total.toFixed(2)} (Cash or Bank) to buy ${qty} ${ticker}.`;
      if (!isLimit) this.toast('ASX Buy Failed', msg, 'warning');
      return { success: false, message: msg };
    }

    if (existing) {
      const prevCost = existing.shares * existing.avgCost;
      const newShares = existing.shares + qty;
      existing.avgCost = roundCent((prevCost + st.price * qty) / newShares);
      existing.shares = newShares;
      existing.lastBoughtAt = Date.now();
    } else {
      this.state.stockPortfolio.positions[ticker] = {
        shares: qty,
        avgCost: st.price,
        lastBoughtAt: Date.now(),
      };
    }

    st.volume += qty;
    st.orderPressure = Math.max(-0.015, Math.min(0.015, st.orderPressure + Math.min(0.004, qty * 0.00008)));
    this.save();
    this.emit();
    const msg = `Bought ${qty} ${ticker} @ $${st.price.toFixed(2)} (Fee: $${fee.toFixed(2)}).`;
    this.toast(isLimit ? 'Limit Buy Filled' : 'Stock Purchased', msg, 'success');
    return { success: true, message: msg };
  }

  public buyStockByBudget(ticker: string, budget: number): { success: boolean; message: string; remainder: number } {
    const st = this.stocks[ticker];
    if (!st) return { success: false, message: 'Unknown ticker.', remainder: 0 };
    if (!Number.isFinite(budget) || budget <= 0) {
      this.toast('Custom $ Buy', 'Enter a valid positive dollar amount.', 'warning');
      return { success: false, message: 'Invalid dollar amount.', remainder: 0 };
    }

    const cleanBudget = roundCent(budget);
    const totalAvailable = roundCent(this.state.cash + this.state.bankBalance);
    const effectiveBudget = Math.min(cleanBudget, totalAvailable);
    const oneShareCost = computeBuyTotal(st.price, 1).total;

    if (totalAvailable < oneShareCost) {
      const msg = `Need at least $${oneShareCost.toFixed(2)} for 1 ${ticker} (you have $${totalAvailable.toFixed(2)}). Remainder: $${totalAvailable.toFixed(2)}.`;
      this.toast('Custom $ Buy', msg, 'warning');
      return { success: false, message: msg, remainder: totalAvailable };
    }
    if (cleanBudget < oneShareCost) {
      const msg = `$${cleanBudget.toFixed(2)} is too low for 1 ${ticker} (needs $${oneShareCost.toFixed(2)}). Remainder: $${cleanBudget.toFixed(2)}.`;
      this.toast('Custom $ Buy', msg, 'warning');
      return { success: false, message: msg, remainder: cleanBudget };
    }

    const calc = computeMaxSharesForBudget(st.price, effectiveBudget);
    if (calc.shares < 1) {
      const msg = `Could not buy any shares with $${cleanBudget.toFixed(2)}. Remainder: $${cleanBudget.toFixed(2)}.`;
      this.toast('Custom $ Buy', msg, 'warning');
      return { success: false, message: msg, remainder: cleanBudget };
    }

    const res = this.buyStock(ticker, calc.shares, false);
    if (!res.success) return { success: false, message: res.message, remainder: cleanBudget };

    const budgetRemainder = roundCent(Math.max(0, cleanBudget - calc.totalCost));
    const msg = `Bought ${calc.shares} ${ticker} for $${calc.totalCost.toFixed(2)} (Fee: $${calc.fee.toFixed(2)}) · Remainder: $${budgetRemainder.toFixed(2)}`;
    this.toast('Custom $ Stock Buy', msg, 'success');
    return { success: true, message: msg, remainder: budgetRemainder };
  }

  public sellStock(ticker: string, shares: number, isLimit = false): { success: boolean; message: string } {
    const st = this.stocks[ticker];
    if (!st) return { success: false, message: 'Unknown ticker.' };
    const qty = Math.floor(shares);
    const pos = this.state.stockPortfolio.positions[ticker];
    if (!pos || pos.shares < qty || qty < 1) {
      const msg = `You don't own ${qty} shares of ${ticker}.`;
      if (!isLimit) this.toast('ASX Sell Failed', msg, 'warning');
      return { success: false, message: msg };
    }

    const { net, fee } = computeSellProceeds(st.price, qty);
    const costBasis = pos.avgCost * qty;
    const realized = roundCent(net - costBasis);

    pos.shares -= qty;
    if (pos.shares <= 0) delete this.state.stockPortfolio.positions[ticker];
    this.state.stockPortfolio.realizedPnL = roundCent(this.state.stockPortfolio.realizedPnL + realized);

    // Credit directly to Cash on Hand so HUD Cash updates immediately!
    this.state.cash = roundCent(this.state.cash + net);
    if (realized > 0) this.state.lifetimeEarnings = roundCent(this.state.lifetimeEarnings + realized);

    st.volume += qty;
    st.orderPressure = Math.max(-0.015, Math.min(0.015, st.orderPressure - Math.min(0.004, qty * 0.00008)));
    this.save();
    this.emit();
    const sign = realized >= 0 ? '+' : '-';
    const msg = `Sold ${qty} ${ticker} @ $${st.price.toFixed(2)} -> +$${net.toFixed(2)} Cash (P&L: ${sign}$${Math.abs(realized).toFixed(2)}, Fee: $${fee.toFixed(2)}).`;
    this.toast(isLimit ? 'Limit Sell Filled' : 'Stock Sold', msg, 'success');
    return { success: true, message: msg };
  }

  public placeLimitOrder(ticker: string, side: 'buy' | 'sell', shares: number, targetPrice: number): void {
    if (this.state.stockPortfolio.limitOrders.length >= 10) {
      this.toast('Limit Order Cap', 'Maximum 10 open limit orders.', 'warning');
      return;
    }
    if (side === 'sell') {
      const pos = this.state.stockPortfolio.positions[ticker];
      if (!pos || pos.shares < shares) {
        this.toast('Limit Sell Failed', `You need at least ${shares} ${ticker} shares to place a limit sell.`, 'warning');
        return;
      }
    }
    this.state.stockPortfolio.limitOrders.push({
      id: `ORD_${Date.now().toString(36)}`,
      ticker,
      side,
      shares,
      targetPrice: roundCent(targetPrice),
      createdAt: Date.now(),
    });
    this.save();
    this.emit();
    this.toast('Limit Order Placed', `${side.toUpperCase()} ${shares} ${ticker} @ $${targetPrice.toFixed(2)}`, 'info');
  }

  public cancelLimitOrder(orderId: string): void {
    this.state.stockPortfolio.limitOrders = this.state.stockPortfolio.limitOrders.filter((o) => o.id !== orderId);
    this.save();
    this.emit();
    this.toast('Limit Order Cancelled', 'Open order removed.', 'info');
  }

  // ---- BANK, HOUSING, CAREERS, HUSTLES, RELATIONSHIPS ----
  public depositBank(amount: number): void {
    const clean = roundCent(amount);
    if (clean <= 0 || this.state.cash < clean) {
      this.toast('AVERON Bank', 'Insufficient Cash on hand.', 'warning');
      return;
    }
    this.state.cash = roundCent(this.state.cash - clean);
    this.state.bankBalance = roundCent(this.state.bankBalance + clean);
    this.save();
    this.emit();
    this.toast('AVERON Bank', `Deposited $${clean.toFixed(2)} into your Bank Account.`, 'success');
  }

  public withdrawBank(amount: number): void {
    const clean = roundCent(amount);
    if (clean <= 0 || this.state.bankBalance < clean) {
      this.toast('AVERON Bank', 'Insufficient Bank balance.', 'warning');
      return;
    }
    this.state.bankBalance = roundCent(this.state.bankBalance - clean);
    this.state.cash = roundCent(this.state.cash + clean);
    this.save();
    this.emit();
    this.toast('AVERON Bank', `Withdrew $${clean.toFixed(2)} to Cash on Hand.`, 'success');
  }

  public rentHousing(homeId: string): void {
    const def = HOUSING.find((h) => h.id === homeId);
    if (!def) return;
    if (def.rentPerCycle > 0 && !this.spendCashOrBank(def.rentPerCycle)) {
      this.toast('Housing', `Need $${def.rentPerCycle} for rent.`, 'warning');
      return;
    }
    this.state.housing.currentHomeId = homeId;
    this.save();
    this.emit();
    this.toast('Residence Updated', `Moved into ${def.name}!`, 'success');
  }

  public buyHousing(homeId: string): void {
    const def = HOUSING.find((h) => h.id === homeId);
    if (!def || !def.canBuy) return;
    if (this.state.housing.ownedHomes[homeId]) {
      this.state.housing.currentHomeId = homeId;
      this.emit();
      return;
    }
    if (!this.spendCashOrBank(def.buyPrice)) {
      this.toast('Property Purchase', `Need $${def.buyPrice.toLocaleString()} to buy ${def.name}.`, 'warning');
      return;
    }
    this.state.housing.ownedHomes[homeId] = true;
    this.state.housing.currentHomeId = homeId;
    this.save();
    this.emit();
    this.toast('Property Purchased!', `You now own ${def.name} (+$${def.valuation.toLocaleString()} Net Worth)!`, 'success');
  }

  public claimHardshipGrant(): void {
    const now = Date.now();
    if (this.state.cash + this.state.bankBalance >= 200) {
      this.toast('Hardship Grant', 'Only available when Cash + Bank is below $200.', 'info');
      return;
    }
    if (now - this.state.housing.lastHardshipGrantAt < 120_000) {
      this.toast('Hardship Grant', 'Grant recently claimed. Please wait 2 minutes.', 'warning');
      return;
    }
    this.state.housing.lastHardshipGrantAt = now;
    this.state.cash = roundCent(this.state.cash + 250);
    this.save();
    this.emit();
    this.toast('Community Grant Received', '+$250 Cash added to help you rebuild!', 'success');
  }

  public applyCareer(careerId: string): void {
    const def = CAREERS.find((c) => c.id === careerId);
    if (!def) return;
    this.state.activeCareerId = careerId;
    if (!this.state.careerProgress[careerId]) {
      this.state.careerProgress[careerId] = { rankIndex: 0, shiftsCompleted: 0 };
    }
    this.save();
    this.emit();
    this.toast('Career Started', `Joined ${def.title} as ${def.ranks[this.state.careerProgress[careerId].rankIndex].name}.`, 'success');
  }

  public workCareerShift(): void {
    this.startCareerShift();
  }

  public doSideHustle(hustleId: string): void {
    this.startHustle(hustleId);
  }

  public interactNpc(npcId: string, action: 'chat' | 'coffee' | 'date' | 'propose'): void {
    const npc = NPCS.find((n) => n.id === npcId);
    if (!npc) return;
    const rel = this.state.relationships[npcId] ?? { affinity: 15, stage: 'Acquaintance' as const, interactions: 0 };
    let gain = 8;
    if (action === 'coffee') {
      if (!this.spendCashOrBank(25)) {
        this.toast('Relationships', 'Need $25 for coffee together.', 'warning');
        return;
      }
      gain = 15;
    } else if (action === 'date') {
      if (rel.affinity < 45) {
        this.toast('Relationships', `Build friendship with ${npc.name} (45+ affinity) first.`, 'info');
        return;
      }
      if (!this.spendCashOrBank(120)) {
        this.toast('Relationships', 'Need $120 for dinner date.', 'warning');
        return;
      }
      gain = 20;
    } else if (action === 'propose') {
      if (rel.affinity < 85) {
        this.toast('Relationships', `Reach 85+ affinity with ${npc.name} to propose.`, 'info');
        return;
      }
      if (!this.spendCashOrBank(1_500)) {
        this.toast('Relationships', 'Need $1,500 for wedding & ring.', 'warning');
        return;
      }
      rel.stage = 'Spouse';
      rel.affinity = 100;
      this.state.relationships[npcId] = rel;
      this.save();
      this.emit();
      this.toast('Married!', `You and ${npc.name} are now married in AVERON!`, 'success');
      return;
    }

    rel.affinity = Math.min(100, rel.affinity + gain);
    rel.interactions += 1;
    if (rel.stage !== 'Spouse') {
      if (rel.affinity >= 70 && action === 'date') rel.stage = 'Dating';
      else if (rel.affinity >= 55) rel.stage = 'Close Friend';
      else if (rel.affinity >= 30) rel.stage = 'Friend';
    }
    this.state.relationships[npcId] = rel;
    this.save();
    this.emit();
    this.toast(npc.name, `${npc.name} appreciated spending time with you (+${gain} Affinity -> ${rel.affinity}/100).`, 'success');
  }
}
