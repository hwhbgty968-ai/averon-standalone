import { describe, expect, it, vi } from 'vitest';
import { computeBuyTotal, computeMaxSharesForBudget, computeSellProceeds } from '../src/systems/catalogs';
import { CITY_CELLS, CORE, cellAt } from '../src/systems/cityPlan';
import { LuminosityHighPassShader } from 'three/examples/jsm/shaders/LuminosityHighPassShader.js';
import { capBloomInput, timeOfDay } from '../src/world/cinematic';
import { buildCar, buildTruck } from '../src/world/cars';
import { CONTRACTS, WantedLevel, fenceCut, kerb, payFor, pickCell, roadRoute } from '../src/systems/crime';
import { RIVALS, undercroftDoor } from '../src/systems/crime';
import { PROOFS, answer, coolCase, defend, evidence, isSerious, newCase, newInterview, openTrial, recordCrime, sentence, verdictOf, vote } from '../src/systems/justice';
import { CANDIDATES, DISTRICTS, budget, countVotes, districtShare, giveMomentum, judgeAnswer, newCivics, poll, tickCivics, QUESTIONS } from '../src/systems/civics';
import { FUEL, METRO, signal } from '../src/systems/services';
import { GameStore } from '../src/systems/gameStore';

describe('AVERON Standalone Core Economy, Staffing & ASX', () => {
  it('starts a new player with $1,000 Cash, $0 Bank, and $1,000 Net Worth', () => {
    const store = new GameStore();
    store.resetSave();
    const m = store.getMetrics();
    expect(store.state.cash).toBe(1000);
    expect(store.state.bankBalance).toBe(0);
    expect(m.netWorth).toBe(1000);
    expect(m.rankName).toBe('Entrepreneur');
  });

  it('enforces manager-only businesses earn $0 revenue and lose money', () => {
    const store = new GameStore();
    store.resetSave();
    store.state.cash = 5000;
    expect(store.foundBusiness('corner_coffee_kiosk').success).toBe(true);
    expect(store.hireEmployee('manager').success).toBe(true);

    const m = store.getMetrics();
    const ev = m.businessEvals.corner_coffee_kiosk;
    expect(ev.operationalCount).toBe(0);
    expect(ev.grossRevenuePerSec).toBe(0);
    expect(ev.netProfitPerSec).toBeLessThan(0);

    // Cash must strictly move in exact agreement with negative ProfitPerSec
    const beforeCash = store.state.cash;
    store.tickEconomySecond();
    expect(store.state.cash).toBeLessThan(beforeCash);
  });

  it('generates positive profit when operational staff are assigned', () => {
    const store = new GameStore();
    store.resetSave();
    store.state.cash = 5000;
    store.foundBusiness('corner_coffee_kiosk');
    store.hireEmployee('cashier');
    store.hireEmployee('chef');

    const m = store.getMetrics();
    const ev = m.businessEvals.corner_coffee_kiosk;
    expect(ev.operationalCount).toBe(2);
    expect(ev.grossRevenuePerSec).toBeGreaterThan(0);
    expect(ev.netProfitPerSec).toBeGreaterThan(0);

    const beforeCash = store.state.cash;
    store.tickEconomySecond();
    expect(store.state.cash).toBeGreaterThan(beforeCash);
  });

  it('computes exact cent-rounded 0.5% fees and max shares for a custom $ budget with remainder', () => {
    const buy = computeBuyTotal(100, 10);
    expect(buy.fee).toBe(5);
    expect(buy.total).toBe(1005);

    const sell = computeSellProceeds(100, 10);
    expect(sell.fee).toBe(5);
    expect(sell.net).toBe(995);

    const bud = computeMaxSharesForBudget(100, 550);
    expect(bud.shares).toBe(5);
    expect(bud.fee).toBe(2.5);
    expect(bud.totalCost).toBe(502.5);
    expect(bud.remainder).toBe(47.5);
  });

  it('credits stock sale proceeds directly to Cash on Hand and updates Net Worth live on price rises', () => {
    const store = new GameStore();
    store.resetSave();
    store.stocks.BREW.price = 50;

    // Buy by $220 budget at $50 -> 4 shares ($201.00 incl $1.00 fee), remainder $19.00
    const res = store.buyStockByBudget('BREW', 220);
    expect(res.success).toBe(true);
    expect(res.remainder).toBe(19);
    expect(store.state.stockPortfolio.positions.BREW.shares).toBe(4);
    expect(store.state.cash).toBe(799);

    // Stock rises from $50 -> $75 => 4 shares = $300 => Net Worth = $799 + $300 = $1,099
    store.stocks.BREW.price = 75;
    expect(store.getMetrics().netWorth).toBe(1099);

    // Sell all 4 shares at $75 -> proceeds $298.50 credited directly to Cash on Hand!
    const sellRes = store.sellStock('BREW', 4);
    expect(sellRes.success).toBe(true);
    expect(store.state.cash).toBe(1097.5);
    expect(store.state.bankBalance).toBe(0);
    expect(store.getMetrics().netWorth).toBe(1098);
  });
});

describe('AVERON city life: venues & consequences', () => {
  const fresh = () => {
    const s = new GameStore();
    s.resetSave();
    s.state.cash = 5000;
    s.state.life = undefined;
    return s;
  };

  it('buying food raises hunger and costs money', () => {
    const s = fresh();
    s.life.hunger = 30;
    const r = s.buyVenueItem('bella_cucina', 'pizza');
    expect(r.success).toBe(true);
    expect(s.life.hunger).toBeGreaterThan(30);
    expect(s.state.cash).toBeLessThan(5000);
  });

  it('drinks raise tipsy, and the bartender cuts you off at high tipsiness', () => {
    const s = fresh();
    s.buyVenueItem('gilded_lion', 'whisky');
    expect(s.life.tipsy).toBeGreaterThan(0);
    s.life.tipsy = 90;
    const cash = s.state.cash;
    expect(s.buyVenueItem('gilded_lion', 'whisky').success).toBe(false);
    expect(s.state.cash).toBe(cash);
  });

  it('being drunk and hungry lowers the income multiplier', () => {
    const s = fresh();
    const good = s.getWellbeingMultiplier();
    s.life.tipsy = 60;
    s.life.hunger = 5;
    expect(s.getWellbeingMultiplier()).toBeLessThan(good);
  });

  it('blackout costs cash and health', () => {
    const s = fresh();
    s.life.tipsy = 120;
    const before = s.state.cash;
    const ev = s.tickLife({ driving: false, speedKmh: 0 });
    expect(ev.some((e) => e.type === 'blackout')).toBe(true);
    expect(s.state.cash).toBeLessThan(before);
    expect(s.life.health).toBeLessThan(100);
  });

  it('drink driving triggers a police stop; complying three times impounds the car', () => {
    const s = fresh();
    let stops = 0;
    for (let i = 0; i < 4000 && stops < 1; i++) {
      s.life.policeCooldownSec = 0;
      s.life.tipsy = 80;
      if (s.tickLife({ driving: true, speedKmh: 30 }).some((e) => e.type === 'police_stop')) stops++;
    }
    expect(stops).toBe(1);
    s.life.licensePoints = 0;
    for (let i = 0; i < 3; i++) s.policeComply();
    expect(s.life.impoundSec).toBeGreaterThan(0);
    expect(s.life.totalFines).toBeGreaterThan(0);
  });

  it('a drunk driver who complies is arrested and can pay bail', () => {
    const s = fresh();
    s.life.tipsy = 90;
    expect(s.policeComply().arrested).toBe(true);
    s.arrest('drink driving');
    expect(s.life.jailSec).toBeGreaterThan(0);
    expect(s.life.arrests).toBe(1);
    const cash = s.state.cash;
    expect(s.payBail()).toBe(true);
    expect(s.life.jailSec).toBe(0);
    expect(s.state.cash).toBeLessThan(cash);
  });

  it('escaping a chase costs a fine and points; sentences count down to release', () => {
    const s = fresh();
    s.startWanted();
    s.crimeEscaped(2);
    expect(s.crime.escapes).toBe(1);
    expect(s.life.licensePoints).toBe(2);
    s.arrest('chase');
    s.life.jailSec = 2;
    expect(s.tickLife({ driving: false, speedKmh: 0 }).some((e) => e.type === 'released')).toBe(false);
    expect(s.tickLife({ driving: false, speedKmh: 0 }).some((e) => e.type === 'released')).toBe(true);
  });

  it('social actions cost money and are refused when too drunk', () => {
    const s = fresh();
    expect(s.socialAction({ cost: 60, mood: 14, tipsy: 8, label: 'Round' })).toBe(true);
    expect(s.state.cash).toBe(4940);
    s.life.tipsy = 90;
    expect(s.socialAction({ cost: 60, tipsy: 8, label: 'Round' })).toBe(false);
    expect(s.state.cash).toBe(4940);
  });

  it('crashes damage the car and hurt you, bumps do not', () => {
    const s = fresh();
    expect(s.applyImpact(15).severity).toBe('none');
    expect(s.getCarHealth()).toBe(100);
    const r = s.applyImpact(90);
    expect(r.severity).not.toBe('none');
    expect(s.getCarHealth()).toBeLessThan(70);
    expect(s.life.health).toBeLessThan(100);
    expect(s.life.crashes).toBe(1);
  });

  it('repairs cost money and insurance cuts the bill; wrecks need a rebuild', () => {
    const s = fresh();
    s.life.carHealth = 50;
    const full = s.getRepairCost();
    s.life.insured = true;
    expect(s.getRepairCost()).toBeLessThan(full);
    const before = s.state.cash;
    expect(s.repairCar()).toBe(true);
    expect(s.getCarHealth()).toBe(100);
    expect(s.state.cash).toBeLessThan(before);
    s.life.carHealth = 0;
    expect(s.isCarWrecked()).toBe(true);
  });

  it('paramedics heal, lawyers settle lawsuits, ignored lawsuits end in a court judgement', () => {
    const s = fresh();
    s.life.health = 20;
    s.medicalTreatment('first_aid');
    expect(s.life.health).toBe(35);
    expect(s.medicalTreatment('hospital')).toBe(true);
    expect(s.life.health).toBeGreaterThanOrEqual(75);
    s.life.lawsuit = { amount: 1000, reason: 'test', sec: 150, lawyer: false };
    expect(s.hireLawyerForSuit()).toBe(true);
    expect(s.life.lawsuit).toBeUndefined();
    s.life.lawsuit = { amount: 1000, reason: 'test', sec: 2, lawyer: false };
    const cash = s.state.cash;
    s.tickLife({ driving: false, speedKmh: 0 });
    const ev = s.tickLife({ driving: false, speedKmh: 0 });
    expect(ev.some((e) => e.type === 'lawsuit_judgement')).toBe(true);
    expect(s.state.cash).toBeLessThan(cash);
  });

  it('a lawyer halves a prison sentence', () => {
    const s = fresh();
    s.arrest('test');
    const before = s.life.jailSec ?? 0;
    expect(s.lawyerForArrest()).toBe(true);
    expect(s.life.jailSec).toBe(Math.ceil(before / 2));
  });

  it('shifts are real jobs: no instant cash, pay is taxed, and spamming is capped', () => {
    const s = fresh();
    s.applyCareer('retail_associate');
    const cash0 = s.state.cash;
    s.workCareerShift(); // starts a job, pays nothing yet
    expect(s.job).not.toBeNull();
    expect(s.state.cash).toBe(cash0);
    // complete the route
    let guard = 0;
    while (s.job && guard++ < 20) s.jobLegDone();
    expect(s.job).toBeNull();
    const gained = s.state.cash - cash0;
    expect(gained).toBeGreaterThan(0);
    expect(gained).toBeLessThan(95 * 1.1); // net of tax and levy
    // fatigue cap: 4 shifts in a short time, then refused
    for (let n = 0; n < 6; n++) {
      s.life.energy = 90;
      s.life.hunger = 90;
      if (s.startCareerShift()) {
        let g = 0;
        while (s.job && g++ < 20) s.jobLegDone();
      }
    }
    expect(s.getJobCooldownInfo().shiftsRecent).toBeLessThanOrEqual(4);
  });

  it('cannot work when exhausted, and quitting early pays nothing', () => {
    const s = fresh();
    s.applyCareer('retail_associate');
    s.life.energy = 10;
    expect(s.startCareerShift()).toBe(false);
    s.life.energy = 80;
    expect(s.startCareerShift()).toBe(true);
    const c = s.state.cash;
    s.abandonJob();
    expect(s.state.cash).toBe(c);
  });

  it('auto-restock refills a low business and company tax accrues and is paid', () => {
    const s = fresh();
    s.state.cash = 50000;
    expect(s.foundBusiness('corner_coffee_kiosk').success).toBe(true);
    s.hireEmployee('cashier');
    s.hireEmployee('chef');
    const id = 'corner_coffee_kiosk';
    s.state.businesses[id].supplyPct = 10;
    s.state.businesses[id].autoRestock = true;
    s.tickEconomySecond();
    expect(s.state.businesses[id].supplyPct).toBeGreaterThan(90);
    for (let n = 0; n < 5; n++) s.tickEconomySecond();
    expect(s.life.taxOwed ?? 0).toBeGreaterThan(0);
    const before = s.state.cash;
    s.payTaxDay();
    expect(s.state.cash).toBeLessThan(before);
    expect(s.life.taxOwed).toBe(0);
  });

  it('texting the mechanic gets a quote, then pays and repairs after the wait', () => {
    vi.useFakeTimers();
    const s = fresh();
    s.state.cash = 5000;
    s.life.carHealth = 40;
    s.sendText('mechanic', 'hey can you fix my car?');
    vi.advanceTimersByTime(4000);
    s.tickPhone();
    const thread = s.getThread('mechanic');
    expect(thread[thread.length - 1].text).toMatch(/Repair is \$/);
    const cash0 = s.state.cash;
    s.sendText('mechanic', 'yes please');
    vi.advanceTimersByTime(4000);
    s.tickPhone();
    expect(s.state.cash).toBeLessThan(cash0);
    expect(s.life.carHealth).toBe(40); // not done yet
    vi.advanceTimersByTime(100_000);
    s.tickPhone();
    expect(s.life.carHealth).toBe(100);
    vi.useRealTimers();
  });

  it('architect only renovates owned homes and upgrades them in stages', () => {
    vi.useFakeTimers();
    const s = fresh();
    s.state.cash = 100000;
    s.sendText('architect', 'make my house nicer');
    vi.advanceTimersByTime(4000);
    s.tickPhone();
    expect(s.getThread('architect').pop()!.text).toMatch(/unit in a block|only renting|renovate homes you own/);
    s.buyHousing('family_house');
    s.sendText('architect', 'make my house nicer');
    vi.advanceTimersByTime(4000);
    s.tickPhone();
    expect(s.getThread('architect').pop()!.text).toMatch(/Stage 1/);
    s.sendText('architect', 'yes');
    vi.advanceTimersByTime(4000);
    s.tickPhone();
    vi.advanceTimersByTime(60_000);
    s.tickPhone();
    expect(s.life.homeUpgrades?.family_house).toBe(1);
    vi.useRealTimers();
  });

  it('estate agent sells a villa over text and the cab takes you to a place', () => {
    vi.useFakeTimers();
    const s = fresh();
    s.state.cash = 200000;
    s.sendText('agent', 'I want the beach villa');
    vi.advanceTimersByTime(4000);
    s.tickPhone();
    s.sendText('agent', 'yes');
    vi.advanceTimersByTime(4000);
    s.tickPhone();
    expect(s.state.housing.ownedHomes.beach_villa).toBe(true);
    let moved: number[] | null = null;
    s.hooks.cab = (x, z) => (moved = [x, z]);
    s.sendText('cab', 'take me to the pub');
    vi.advanceTimersByTime(4000);
    s.tickPhone();
    s.sendText('cab', 'yes');
    vi.advanceTimersByTime(4000);
    s.tickPhone();
    vi.advanceTimersByTime(8000);
    s.tickPhone();
    expect(moved).not.toBeNull();
    vi.useRealTimers();
  });

  it('the big city has hundreds of unique named blocks clear of the old core', () => {
    expect(CITY_CELLS.length).toBeGreaterThan(400);
    expect(new Set(CITY_CELLS.map((c) => c.name)).size).toBe(CITY_CELLS.length);
    for (const c of CITY_CELLS) {
      const overlapsCore = c.x1 > CORE.x0 && c.x0 < CORE.x1 && c.z1 > CORE.z0;
      expect(overlapsCore).toBe(false);
    }
    const area = CITY_CELLS.reduce((a, c) => a + c.w * c.d, 0);
    expect(area).toBeGreaterThan(3_000_000); // original city is about 0.5M m2 of blocks
    expect(new Set(CITY_CELLS.map((c) => c.arch)).size).toBeGreaterThanOrEqual(30);
    const first = CITY_CELLS[10];
    expect(cellAt(first.cx, first.cz)?.id).toBe(first.id);
  });

  it('bloom input is capped, so low sun on wet paving cannot white out the screen', () => {
    const src = LuminosityHighPassShader.fragmentShader;
    const capped = capBloomInput(src);
    expect(capped).not.toBe(src); // fails if a three.js update changes the line we patch
    expect(capped.indexOf('min( 1.0, 1.10')).toBeGreaterThan(-1);
    expect(capped.indexOf('min( 1.0, 1.10')).toBeLessThan(capped.indexOf('gl_FragColor'));
  });

  it('daylight blends smoothly around the clock with no sudden jumps', () => {
    let prev = { ...timeOfDay(0) };
    for (let t = 0.05; t <= 24; t += 0.05) {
      const cur = { ...timeOfDay(t) };
      expect(Math.abs(cur.sunI - prev.sunI)).toBeLessThan(0.35);
      expect(Math.abs(cur.exp - prev.exp)).toBeLessThan(0.08);
      expect(Math.abs(cur.night - prev.night)).toBeLessThan(0.08);
      expect(cur.lightDir.y).toBeGreaterThan(0.2);
      prev = cur;
    }
  });

  it('car meshes are valid and stand on the road', () => {
    for (const k of ['sedan', 'suv', 'sport'] as const) for (const far of [false, true]) {
      const g = buildCar(k, 'plain', far).body;
      expect(g.getAttribute('position').count / 3).toBeLessThan(far ? 1300 : 9500);
      g.computeBoundingBox();
      expect(g.boundingBox!.min.y).toBeGreaterThan(-0.02);
      expect(g.boundingBox!.max.y).toBeLessThan(2);
      expect(Array.from(g.getAttribute('position').array).every(Number.isFinite)).toBe(true);
    }
  });

  it('buses, vans and emergency vehicles are valid and stand on the road', () => {
    for (const k of ['bus', 'van', 'ambulance', 'fire'] as const) {
      const g = buildTruck(k);
      g.computeBoundingBox();
      expect(g.boundingBox!.min.y).toBeGreaterThan(-0.02);
      expect(g.boundingBox!.max.y).toBeLessThan(3.6);
      expect(g.getAttribute('position').count / 3).toBeLessThan(6000);
      expect(Array.from(g.getAttribute('position').array).every(Number.isFinite)).toBe(true);
    }
  });

  it('wanted level rises with crimes and only clears by staying out of sight', () => {
    const w = new WantedLevel();
    w.add('assault');
    expect(w.stars).toBe(0);
    w.add('robbery');
    expect(w.stars).toBe(3);
    for (let i = 0; i < 600; i++) w.tick(0.1, { seen: true, fromLast: 0, hiding: 'none' });
    expect(w.stars).toBe(3); // never drops while they can see you
    let t = 0;
    while (w.tick(0.1, { seen: false, fromLast: 500, hiding: 'none' }) !== 'escaped' && t < 200) t += 0.1;
    expect(t).toBeGreaterThan(12);
    expect(t).toBeLessThan(60);
    expect(w.stars).toBe(0);
  });

  it('hiding at home is quicker than waiting inside the search area', () => {
    const run = (hiding: 'none' | 'home') => {
      const w = new WantedLevel();
      w.add('robbery');
      let t = 0;
      while (w.tick(0.1, { seen: false, fromLast: 0, hiding }) !== 'escaped') t += 0.1;
      return t;
    };
    expect(run('home')).toBeLessThan(run('none') / 2);
  });

  it('police routes stay on streets and end at the target', () => {
    for (const [a, b] of [[{ x: 700, z: -800 }, { x: -600, z: -1500 }], [{ x: 500, z: -700 }, { x: 0, z: 0 }], [{ x: -44, z: 20 }, { x: 900, z: -400 }]]) {
      const r = roadRoute(a, b);
      expect(r[r.length - 1]).toEqual(b);
      for (let i = 1; i < r.length; i++) expect(Math.min(Math.abs(r[i].x - r[i - 1].x), Math.abs(r[i].z - r[i - 1].z))).toBeLessThan(10);
      for (const p of r.slice(1, -2)) expect(cellAt(p.x, p.z)).toBeNull();
    }
  });

  it('dirty cash is fenced at a cut and lost on arrest; jobs raise respect', () => {
    const s = fresh();
    const cash = s.state.cash;
    s.addDirty(1000, 'test');
    expect(s.state.cash).toBe(cash);
    expect(s.fenceDirty()).toBe(Math.round(1000 * (1 - fenceCut(0))));
    s.addDirty(500, 'test');
    s.arrest('chase', 3);
    expect(s.crime.dirty).toBe(0);
    s.contractDone('parcel');
    expect(s.crime.rep).toBe(CONTRACTS[0].gain);
    expect(payFor(CONTRACTS[0], 100)).toBeGreaterThan(payFor(CONTRACTS[0], 0));
  });

  it('job pick-ups are always outside buildings', () => {
    for (let i = 0; i < 40; i++) {
      const k = kerb(pickCell(['warehouses', 'containers', 'houses'], { x: i * 30 - 600, z: -i * 40 }, 180, 620));
      expect(cellAt(k.x, k.z)).toBeNull();
    }
  });

  it('nothing below the city is on the map or in the menu until you have earned it', () => {
    const s = fresh();
    expect(s.crime.contact).toBeFalsy();
    expect(s.under.ready).toBe(false);
    expect(s.getPlaces().some((p) => /undercroft/i.test(p.name + p.id))).toBe(false);
    Object.assign(s.crime, { jobs: 5, bestStars: 3, fenced: 8000, rep: 45, whispers: ['a', 'b'] });
    expect(s.under.ready).toBe(false); // money and nerve are not enough: people have to talk to you
    s.crime.whispers.push('c');
    expect(s.under.ready).toBe(true);
    s.under.welcome();
    expect(s.crime.inside).toBe(true);
    expect(s.getPlaces().some((p) => p.id === 'undercroft')).toBe(true);
    const d = undercroftDoor();
    expect(cellAt(d.x, d.z)).toBeNull();
  });

  it('guns, ammo and armour are bought with dirty cash first; armour soaks hits', () => {
    const s = fresh();
    s.addDirty(2000, 't');
    const cash = s.state.cash;
    s.buyGun('sidewinder');
    expect(s.state.cash).toBe(cash);
    expect(s.crime.dirty).toBe(1100);
    expect(s.takeAmmo('sidewinder', 12)).toBe(12);
    expect(s.crime.guns.sidewinder).toBe(24);
    s.buyArmour();
    s.life.health = 50;
    s.takeHit(20);
    expect(s.life.health).toBeCloseTo(45);
    s.convict(60, 500, 'Convicted');
    expect(s.crime.guns).toEqual({});
  });

  it('hired hits resolve after their timer and leave phone records', () => {
    const s = fresh();
    s.addDirty(5000, 't');
    s.orderHit(RIVALS[0].id);
    expect(s.crime.case.proof.phone).toBeGreaterThan(0);
    for (let i = 0; i < 95; i++) s.tickCrime();
    expect(s.crime.hits.length).toBe(0);
  });

  it('saves from before the Underworld update still load', () => {
    const s = fresh();
    s.life.crime = { rep: 7, dirty: 50, jobs: 1, escapes: 0, busts: 0, bestStars: 1 } as never;
    expect(s.crime.rep).toBe(7);
    expect(s.crime.case.charges).toEqual({});
    s.tickCrime();
  });

  it('evidence builds from what people saw and fades while you stay free', () => {
    const c = newCase();
    recordCrime(c, 'murder', { witnesses: 4, cop: false, gun: true, quiet: false, car: false, phone: false }, () => 0.9);
    expect(isSerious(c)).toBe(true);
    const e = evidence(c);
    expect(e).toBeGreaterThan(20);
    let called = false;
    for (let i = 0; i < 200; i++) called = coolCase(c, 1) === 'summons' || called;
    expect(called).toBe(true);
    expect(evidence(c)).toBeLessThan(e);
    for (let i = 0; i < 2000; i++) coolCase(c, 1);
    expect(isSerious(c)).toBe(false); // gone cold
  });

  it('trials reward spotting weak evidence and punish a strong case', () => {
    const run = (strength: number, good: boolean): string => {
      const c = newCase();
      c.charges.murder = 1;
      c.proof = { witness: strength, ballistics: strength, cctv: strength };
      const iv = newInterview(c);
      const t = openTrial(iv, c, good, () => 0.5);
      for (const p of t.exhibits) defend(t, p, good ? PROOFS[p].weak : 'concede');
      return verdictOf(vote(t));
    };
    expect(run(0.7, true)).toBe('acquitted');
    expect(run(1.5, false)).toBe('guilty');
    const c = newCase();
    c.charges.murder = 1;
    expect(sentence(c, 50, true).sec).toBeLessThan(sentence(c, 50, false).sec);
    c.proof = { witness: 1 };
    const iv = newInterview(c);
    expect(answer(iv, c, 'witness', 'truth')).toBe('admitted');
    expect(iv.confessed).toBe(true);
  });

  it('elections run campaign, debate, vote, result, term and back again', () => {
    const c = newCivics();
    const seen: string[] = [];
    for (let i = 0; i < 1600; i++) { const e = tickCivics(c, 0, () => 0.5); if (e !== 'none') seen.push(e); }
    expect(seen.slice(0, 5)).toEqual(['debate', 'vote', 'result', 'campaign', 'debate']);
    expect(CANDIDATES.some((k) => k.id === c.last!.winner)).toBe(true);
  });

  it('no invented candidate is a sure thing, and vote shares add up', () => {
    const wins = new Set<string>();
    for (let k = 0; k < 60; k++) {
      const c = newCivics();
      let q = k + 1;
      const r = () => ((q = (q * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 480; i++) tickCivics(c, 0, r);
      wins.add(countVotes(c, 0, r).winner);
    }
    expect(wins.size).toBeGreaterThanOrEqual(3);
    const c = newCivics();
    for (const d of DISTRICTS) expect(Object.values(districtShare(c, d)).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });

  it('the player can win with work, and a police record hurts', () => {
    const c = newCivics();
    c.running = true;
    const cold = poll(c).you;
    giveMomentum(c, 'you', 0.6);
    for (const d of DISTRICTS) c.local[d] = 0.7;
    expect(poll(c).you).toBeGreaterThan(cold);
    expect(poll(c, 1.2).you).toBeLessThan(poll(c).you);
    expect(countVotes(c, 0, () => 0.5).winner).toBe('you');
    expect(budget({ tax: 0, police: 4, transit: 4, health: 4 })).toBeLessThan(0);
    c.plan.police = 4;
    const q = QUESTIONS.find((k) => k.lever === 'police')!;
    expect(judgeAnswer(c, 'suburb', q, 0)).toBeGreaterThan(judgeAnswer(c, 'suburb', q, 2));
  });

  it('policies reach the wallet: tax rate, hospital bills and daily household bills', () => {
    const s = fresh();
    s.civics.policy.tax = 0;
    expect(s.taxRate).toBe(0.08);
    s.civics.policy.health = 4;
    expect(s.hospitalFactor()).toBeLessThan(0.5);
    s.newDay();
    expect(s.civics.bills).toBeGreaterThan(0);
    s.payBills();
    expect(s.civics.bills).toBe(0);
    s.state.cash = 9000;
    expect(s.runForPresident()).toBe(true);
    s.civics.president = 'you';
    s.convict(60, 0, 'Convicted');
    expect(s.civics.president).toBe('calder'); // impeached
  });

  it('crossing traffic never gets green together, and services sit on pavements', () => {
    for (let t = 0; t < 48; t += 0.25) for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
      expect(signal(i, j, true, t) !== 'red' && signal(i, j, false, t) !== 'red').toBe(false);
    }
    for (const m of [...METRO.slice(1), ...FUEL]) expect(cellAt(m.x, m.z)).toBeNull();
    expect(new Set([...METRO, ...FUEL].map((m) => `${m.x},${m.z}`)).size).toBe(METRO.length + FUEL.length);
  });
});
