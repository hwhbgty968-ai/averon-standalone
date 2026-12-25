import { listenForKeys } from './systems/keys';
import { SHADY } from './systems/shady';
import { being } from './systems/people';
import { staffSeed } from './systems/found';
import { feastOn } from './systems/seasons';
import { DISTRICT_NAME } from './systems/cityPlan';
import './ui/styles.css';
import { GameStore } from './systems/gameStore';
import { settleSave } from './systems/cloudSave';
import { CityWorld } from './world/cityWorld';
import { AppUI } from './ui/appUI';
import { type ContractId, type CrimeKind } from './systems/crime';
import { isSerious, placeCrime, placeFight, recordCrime, type Charge } from './systems/justice';
import { chargeFight } from './systems/arrest';
import { JusticeFlow } from './ui/justiceFlow';
import { Shell } from './ui/shell';
import { CivicUI } from './ui/civicUI';
import { CompanyUI } from './ui/companyUI';
import { PortUI } from './ui/portUI';
import { ShadyUI } from './ui/shadyUI';
import { UnderUI } from './ui/underUI';
import { Gigs } from './ui/gigs';
import { SagaUI } from './ui/sagaUI';
import { DeepUI } from './ui/deepUI';
import { AgencyUI } from './ui/agencyUI';
import { cases, has, seize } from './systems/deep';
import { FlyUI } from './ui/flyUI';
import { HeistUI } from './ui/heistUI';
import { BagUI } from './ui/bagUI';
import { CustodyUI } from './ui/custodyUI';
import { carried, pace, weight } from './systems/inventory';
import { COUNTY_Z, FAR_PLACES, LAND_Z } from './systems/outlands';
import { MANHUNT } from './systems/civics';
import { TYRE_FEE, WASH_FEE } from './systems/roads';
import { FUEL_PRICE } from './systems/services';
import { playSfx, setEngine, unlockAudio } from './systems/audio';
import { RadioSystem, type RadioContextSnapshot } from './systems/radio';
import { GarageRaceUI } from './ui/garageRaceUI';
import { TouchGamepadController } from './ui/touchGamepad';
import { AddictiveLoopSystem } from './systems/addictiveLoop';
import { ProgressionUI } from './ui/progressionUI';

listenForKeys();
for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, () => unlockAudio(), { passive: true });

const canvasRoot = document.getElementById('canvas-root')!;
const uiRoot = document.getElementById('ui-root')!;

// Both sites share one save, so find the newest before anything reads it.
await settleSave();

let store: GameStore;
let world: CityWorld;
let ui: AppUI;

try {
  store = new GameStore();
  world = new CityWorld(canvasRoot);
  ui = new AppUI(uiRoot, store, world);
} catch (err) {
  const msg = err instanceof Error ? err.message : String(err);
  uiRoot.innerHTML = `<div style="position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#081020;color:#f8fafc;font-family:system-ui,sans-serif;padding:24px;pointer-events:auto;"><div style="max-width:460px;background:#0f172a;border:1px solid #334155;border-radius:14px;padding:20px;"><h2 style="margin:0 0 8px;color:#38bdf8;">AVERON Graphics Startup Issue</h2><p style="margin:0 0 12px;color:#cbd5e1;font-size:14px;">Your browser could not start the 3D WebGL context: ${msg}</p><p style="margin:0;color:#94a3b8;font-size:13px;">Try refreshing the page, closing heavy tabs, or enabling Hardware Acceleration in Safari Settings.</p></div></div>`;
  throw err;
}

// Smoothly moving 24-hour day-night cycle (~20 real sec per in-game hour = 8-min full day)
const CLOCK_SPEED_HRS_PER_SEC = 0.05;

const crime = world.crime;
const court = new JusticeFlow(ui, store, world);
const civic = new CivicUI(ui, store, world);
ui.civic = civic;
const port = new PortUI(ui, store, world, ui.hud);
ui.port = port;
const company = new CompanyUI(ui, store, world);
ui.company = company;
const shady = new ShadyUI(ui, store, world);
ui.shady = shady;
const under = new UnderUI(ui, store, world, ui.hud);
ui.under = under;
shady.chat = (id, also) => under.talk(id, also);
shady.gossip = (id) => { const p = SHADY.find((q) => q.id === id)!; under.people.open(being(staffSeed(`street_${id}`)), p.name, { staff: true, does: (a) => { if (a === 'fight') { crime.commit('assault', false); crime.ambush(); } else world.shady.scatter(id); } }); };
const gigs = new Gigs(store, world);
const saga = new SagaUI(ui, store, world, gigs);
const deep = new DeepUI(ui, store, world, gigs);
const agency = new AgencyUI(ui, store, world, gigs, ui.hud);
ui.agency = agency;
under.more = [(k, t) => saga.interact(k, t), (k, t) => deep.interact(k, t), (k, t) => agency.interact(k, t)];
under.down = (row, t) => deep.render(row, t);
shady.offers = (id) => deep.offers(id);
port.threads = () => saga.cards();
const flying = new FlyUI(ui, store, world, ui.hud);
ui.fly = flying;
const heist = new HeistUI(ui, store, world, ui.hud);
ui.heist = heist;
const custody = new CustodyUI(ui, store, world, court);
ui.custody = custody;
custody.brief = () => agency.brief();
heist.cells = custody;
world.onCharged = (reason, stars) => court.appearance(reason, stars);
world.courtSits = () => custody.doors && !court.active;
ui.bag = new BagUI(store, world, { redraw: () => ui.redraw() });
world.setOwnFuel(store.life.tank ? store.life.fuel ?? 100 : 100); // tanks used to run dry in minutes: everybody starts again with a full one
store.life.tank = 1;
let pendingCivic: 'debate' | 'result' | null = null;
let seasonShown = '';
let partied = -1;
world.day = store.life.day ?? 0;
world.onRedLight = (own, plate) => {
  if (!own) { store.toast('Flash!', `Red light camera. The fine goes to whoever owns ${plate}. They are going to be very confused.`, 'info'); return; }
  const paid = store.payFor(80, 'Red light camera');
  store.life.licensePoints += paid ? 0 : 1;
  store.toast('Flash!', paid ? 'Red light camera. $80 fine.' : 'Red light camera. You could not pay, so it is a licence point.', 'warning');
  ui.flashHurt(0.05);
};
world.guns.ammo = {
  owned: (id) => carried(store.bag).includes(id),
  spare: (id) => store.crime.guns[id] ?? 0,
  take: (id, n) => store.takeAmmo(id, n),
  quiet: () => store.hushed(world.guns.gun?.id),
  care: (id) => store.bag.care[id],
};
world.slots = () => ({ side: store.bag.side, long: store.bag.long });
world.load = () => pace(weight(store.bag, store.crime));
world.onItem = (id) => store.useOnSelf(id);
world.takeItem = (id) => store.takeItem(id);
world.dressing = () => (store.bag.items.bandage ? 'bandage' : store.bag.items.medkit ? 'medkit' : null);
world.onTip = (t, s) => store.toast(t, s, 'info');
world.setRoads(() => store.roads);
world.busyJob = () => !!store.job;
world.onHole = (h, kmh, burst, own) => store.hitHole(h, kmh, burst, own);
const CHARGE: Partial<Record<CrimeKind, Charge>> = { murder: 'murder', gang_kill: 'gang_kill', shot_officer: 'shot_officer', robbery: 'robbery', carjack: 'carjack', theft: 'theft', assault: 'assault', knockout: 'assault', mugging: 'assault', hit_ped: 'assault', hit_officer: 'assault', fled_stop: 'evading', ram_police: 'evading' };
crime.onCrime = (r) => {
  const c = CHARGE[r.kind];
  // Some people hear about things whether anybody was looking or not
  if (r.kind === 'murder') store.under.seenBy('murder'); else if (r.kind === 'gang_kill') store.under.seenBy('gang'); else if (r.kind === 'shot_officer') store.under.seenBy('officer');
  if (r.kind === 'robbery') r.witnesses = Math.max(1, r.witnesses); // the staff saw your face
  if (!c || (!r.cop && !r.witnesses && !r.gun)) return; // nobody knows it was you
  // A mask hides who it was, though not from an officer who catches you. Gloves leave nothing on the door handle
  recordCrime(store.crime.case, c, { witnesses: store.wearing('mask') ? Math.floor(r.witnesses * 0.3) : r.witnesses, cop: r.cop, gun: r.gun, quiet: store.hushed(world.guns.gun?.id), car: r.car && !store.wearing('gloves'), phone: false });
  placeFight(store.crime.case, c, r.fight);
  const at = world.playerAt(), cell = world.getBlockAt(at.x, at.z);
  placeCrime(store.crime.case, c, { place: cell ? DISTRICT_NAME[cell.district] : at.z < LAND_Z ? 'the county road' : 'the seafront', hour: store.clockTime, wet: world.rain > 0.3 }, r.witnesses ? world.bystanders(32).slice(0, 3) : []);
};
crime.onNabbed = (a) => store.nabbed(a);
let topStars = 0;
crime.onToast = (t, m, k) => store.toast(t, m, k);
crime.onBusted = (stars) => {
  if (store.life.jailSec && store.life.jailSec > 0) return;
  heist.caught();
  topStars = 0;
  if (store.crime.case.fight) store.crime.case.fight.left = crime.calm ? 'stayed' : stars >= 2 ? 'ran' : undefined; // asked about in court
  // What you are arrested for is settled now, not when you reach the car
  const file = structuredClone(store.crime.case), grave = isSerious(file) || !!store.law.bail || store.law.fugitive;
  world.cuff((f) => {
    // Whatever you are carrying is only theirs once they have really got you
    const n = store.crime.deep ? cases(store.crime.deep) : 0; if (n) { seize(store.crime.deep!); deep.lost(n); }
    chargeFight(file, f);
    store.crime.case = file;
    if (grave || isSerious(file)) court.arrest(); else court.appearance('chase', stars);
  }, stars, (e) => { chargeFight(file, e); if (file.fight) file.fight.left = 'ran'; store.crime.case = file; });
};
world.hasShim = () => !!store.bag.items.shim;
world.onLoose = (e, stars) => {
  topStars = Math.min(5, stars + 1);
  store.toast('You broke free!', e.cuffs === 2 ? 'Your hands are still cuffed. Run, then stay out of sight and work them loose.' : 'RUN. They will be up again in a moment.', 'success');
};
crime.onEscaped = () => {
  store.crimeEscaped(topStars);
  topStars = 0;
};
crime.onAgentDown = () => store.under.seenBy('agent');
world.onSting = (from) => ui.sting(from);
crime.onHurt = (dmg, by) => {
  ui.flashHurt(Math.min(0.7, 0.15 + dmg * 0.05));
  world.addShake(0.03 + dmg * 0.012);
  const police = crime.wanted.stars > 0;
  const inside = world.isJailed();
  const grey = by === 'an agent' && !inside;
  if (store.takeHit(dmg, police || inside || grey)) {
    if (inside) return world.jailKnock();
    ui.showScene(null);
    if (grey) return world.goDown(() => { topStars = 0; agency.taken(); }); // you wake up somewhere else
    if (police) return world.goDown(() => crime.bust()); // officers get to you first
    topStars = 0;
    world.sendToClinic();
  }
};
crime.onLoot = (cash, what) => store.addDirty(cash, what);
crime.onMission = (id, ok, why) => {
  if (gigs.over(id, ok, why)) return;
  if (ok) store.contractDone(id as ContractId);
  else store.toast('Job failed', why, 'error');
};
world.onRob = () => store.addDirty(180 + Math.floor(Math.random() * 420), 'Till emptied');
world.setCarHealth(store.getCarHealth());

let lawsuitShown = false;
world.onSceneEvent = (e) => {
  const here = world.nearCrash(); // you may have walked off, or flown
  if (e === 'paramedic_ready') { if (here && !ui.isPanelOpen()) ui.openDialogue('paramedic'); }
  else if (e === 'fire_out') {
    store.fireCalloutFee();
    if (here && !ui.isPanelOpen()) ui.openDialogue('firefighter');
  } else if (e === 'cleared') {
    if (here && store.life.lawsuit && !lawsuitShown && !ui.isPanelOpen()) {
      lawsuitShown = true;
      ui.openDialogue('lawyer');
    }
  }
};

function handleCrash(kmh: number, preset?: { severity: 'none' | 'minor' | 'major' | 'severe'; fire: boolean; injured: boolean; wrecked: boolean }): void {
  const lostCombo = addictive.crashCombo();
  if (lostCombo >= 120) store.toast('Combo Lost!', `Crashed with ${lostCombo.toLocaleString()} unbanked drift pts!`, 'warning');
  if (!preset && world.inTakenCar()) { // not your car: no insurance or lawyers, but it still hurts
    playSfx('crash');
    ui.flashHurt(Math.min(0.8, kmh / 160));
    world.damageTaken(kmh);
    if (kmh > 70 && store.takeHit((kmh - 60) * 0.25)) world.sendToClinic('crash');
    return;
  }
  const r = preset ?? store.applyImpact(kmh);
  if (r.severity === 'none') return;
  playSfx('crash');
  ui.flashHurt(r.severity === 'minor' ? 0.35 : r.severity === 'major' ? 0.65 : 0.9);
  world.setCarHealth(store.getCarHealth());
  if (r.severity !== 'minor') {
    world.haltCar(true);
    world.startCrashScene({ fire: r.fire, injured: r.injured });
    lawsuitShown = false;
  } else world.haltCar(false);
}
if (store.law.breaking) store.recaught(); // closed the game half way over the wall
if ((store.life.jailSec ?? 0) > 0) world.sendToJail();

store.hooks.gps = (x, z, label) => world.setGps({ x, z, label });
store.hooks.cab = (x, z) => world.teleportPlayer(x, z);
store.hooks.carFixed = () => { world.setCarHealth(100); world.mendCar(); };
world.onWear = (w) => { store.life.carWear = w; };
world.loadWear(store.life.carWear);
world.setOwnPlate(store.plate);
world.onPlate = (t) => { store.life.plate = t; store.save(); };
world.setHomeInfo(store.state.housing.currentHomeId, store.state.housing.ownedHomes, store.life.homeUpgrades ?? {});

const radio = new RadioSystem();
const getRadioSnapshot = (): RadioContextSnapshot => ({
  marketIndex: store.marketIndex,
  wantedStars: crime.wanted.stars,
  weather: world.getWeatherName(),
  activeEventName: store.activeEvent?.name ?? null,
  topHeadline: store.state.newsFeed[0]?.headline ?? null,
});

const addictive = new AddictiveLoopSystem();
const progUI = new ProgressionUI(uiRoot, store, addictive);

const garageRace = new GarageRaceUI(uiRoot, store, {
  onApplyMods: (st) => world.applyCarMods(st),
  onStartRace: (raceId) => {
    const def = world.races.startRace(raceId);
    if (!def) return;
    playSfx('bell');
    const target = world.races.getActiveTarget();
    if (target) world.setGps(target);
    store.toast('Race Started!', `${def.name} — hit every gold ring within ${def.parSec}s for $${def.prize.toLocaleString()}!`, 'info');
  },
  onCancelRace: () => {
    world.races.cancelRace();
    garageRace.updateRaceHud(null);
    store.toast('Race Cancelled', 'Returned to free roam.', 'info');
  },
  onValetDeliver: () => {
    if (world.deliverCarToCurb()) {
      playSfx('horn');
      store.toast('Valet Delivery', 'Your car is waiting right at the curb!', 'success');
    } else {
      store.toast('Valet Busy', 'Step outside onto an open street to summon your car.', 'info');
    }
  },
  getModDiscountPct: () => addictive.getRankInfo().current.modDiscountPct,
  isRacing: () => world.races.isRacing(),
});
radio.setBannerHandler((st, sub) => garageRace.showRadioBanner(st, sub));
world.applyCarMods(garageRace.state);

const touchPad = new TouchGamepadController(uiRoot, {
  setVirtualKey: (code, down) => world.setVirtualKey(code, down),
  addLookDelta: (dx, dy) => world.addLookDelta(dx, dy),
  onInteract: () => ui.triggerInteract(),
  onHandle: () => world.handle(),
  onMenu: () => ui.openQuickMenu(),
  onCamera: () => ui.changeView(),
  onZoom: (by) => world.zoomBy(by),
  onRadio: () => { radio.nextStation(getRadioSnapshot()); },
  isDriving: () => world.isDrivingCar(),
  onJob: () => world.heist.mode === 'job',
  armed: () => !!world.guns.gun,
  onFire: (down) => world.trigger(down),
});

ui.onContracts = () => progUI.toggle();
ui.onDealership = () => garageRace.open('dealership');
ui.onModShop = () => garageRace.open('modshop');
ui.onRaces = () => garageRace.open('races');
ui.onRadio = () => { radio.nextStation(getRadioSnapshot()); };
ui.onToggleTouch = () => {
  const next = !touchPad.isVisible();
  touchPad.setVisible(next);
  store.toast('Touch Controls', next ? 'On-screen touch HUD enabled.' : 'On-screen touch HUD hidden.', 'info');
};

const shell = new Shell(world, ui.hud, {
  closePanels: () => progUI.close() || garageRace.close() || ui.closePanels(),
  quality: () => ui.qualityName,
  cycleQuality: () => ui.pickQuality(),
  hasSave: store.hadSave,
});
ui.onPause = () => shell.pause();
world.warmUp();
{
  const boot = document.getElementById('boot-loader');
  if (boot) {
    boot.classList.add('hide');
    window.setTimeout(() => boot.remove(), 500);
  }
}

let lastTime = performance.now();
let smoothDt = 1 / 60;
let econAccum = 0;
let stockAccum = 0;
let clockUiAccum = 0;
let blackoutLockSec = 0;
let jobObjectiveOn = false;
let lastBlockId = '';
let farAt = 'city';
const WELCOME: Record<string, string> = {
  far_airport: 'Flying lessons, hire planes and seats to the mountains.',
  far_halfway: 'Fuel, sandwiches and a man called Benny.',
  far_mesa: 'Population 212. The sign has been repainted twice, both times downwards.',
  far_moor: 'Mind the ice. Soup at the Hot Kettle.',
};
let lastBlockAt = 0;
let jobLegKey = '';
let gone = false;

function animate(now: number): void {
  requestAnimationFrame(animate);
  world.tuneResolution((now - lastTime) / 1000);
  const dt = Math.max(0, Math.min(0.05, (now - lastTime) / 1000)); // a slow start can put the first frame before "now"
  lastTime = now;
  shell.tick(dt);
  if (shell.paused) return shell.framing ? world.tryView() : world.renderStill();
  if (!shell.started) return world.update(dt, 17.9); // title screen: always golden hour, and nothing in your save moves
  smoothDt += (dt - smoothDt) * 0.25; // evens out tiny frame-time jitter

  {
    const next = store.clockTime + CLOCK_SPEED_HRS_PER_SEC * dt;
    store.clockTime = next % 24;
    if (next >= 24) store.newDay();
  }
  clockUiAccum += dt;
  if (clockUiAccum >= 0.25) {
    clockUiAccum = 0;
    ui.updateClockDisplay();
  }

  econAccum += dt;
  if (econAccum >= 1.0) {
    econAccum -= 1.0;
    store.tickEconomySecond();
    const ms = world.getMinimapState();
    store.lastPlayerPos = { x: ms.playerX, z: ms.playerZ };
    store.tickPhone();
    {
      const cell = world.getBlockAt(ms.playerX, ms.playerZ);
      if (cell && cell.id !== lastBlockId && Date.now() - lastBlockAt > 5000) {
        lastBlockId = cell.id;
        lastBlockAt = Date.now();
        store.toast(cell.name, DISTRICT_NAME[cell.district], 'info');
      } else if (!cell) lastBlockId = '';
      const place = ms.playerZ < LAND_Z && ms.playerX < 1700 ? FAR_PLACES.find((p) => Math.hypot(p.x - ms.playerX, p.z - ms.playerZ) < 170)?.id ?? (ms.playerZ < COUNTY_Z ? 'county' : 'country') : 'city';
      if (place !== farAt) {
        if (place.startsWith('far_') && !ms.flying) store.toast(FAR_PLACES.find((p) => p.id === place)!.name, WELCOME[place], 'info');
        else if (place === 'county' && farAt === 'country') store.toast('County line', world.crime.wanted.stars ? 'Averon police stop here. If nobody sees you now, they have lost you.' : 'Averon police have no power past this point.', 'info');
        farAt = place;
      }
    }
    company.tick();
    world.setHomeInfo(store.state.housing.currentHomeId, store.state.housing.ownedHomes, store.life.homeUpgrades ?? {});
    ui.updateMessageBadge();
    {
      const ev = civic.active || court.active ? 'none' : store.tickCivicSecond();
      if (ev === 'debate' && store.civics.running) pendingCivic = 'debate';
      if (ev === 'result') pendingCivic = 'result';
      if (ev === 'campaign') store.toast('Election called', 'The race for president has begun. Press C to see the candidates, or stand yourself.', 'info');
      if (ev === 'vote') store.toast('Polls are open', 'Vote at City Hall before they close. It is on your GPS.', 'info');
      if (pendingCivic && !ui.busy() && !world.isBusy() && !world.isJailed() && crime.wanted.stars === 0 && !crime.mission && !store.job && !heist.active && !ms.driving) {
        if (pendingCivic === 'debate') { if (store.civics.phase === 'campaign') civic.debate(); }
        else civic.results();
        pendingCivic = null;
      }
      if (store.civics.phase !== seasonShown) world.services.setSeason((seasonShown = store.civics.phase) as 'term' | 'campaign' | 'vote');
      crime.wanted.vigor = MANHUNT[store.civics.policy.police] * store.under.vigor;
      crime.wary = has(store.crime.deep, 'gsa');
      store.life.fuel = world.ownFuel;
    }
    if ((store.life.jailSec ?? 0) <= 0 && !court.active && !store.crime.custody) {
      const r = store.tickCrime();
      if (r.summons) {
        // Not in the middle of something else: the detectives try again shortly
        if (store.law.fugitive || store.law.bail || ui.busy() || world.isBusy() || ms.driving || crime.wanted.stars > 0 || crime.mission || heist.active) store.crime.case.probe = 8;
        else court.summons();
      }
      if (r.ambush || store.tipRevenge()) crime.ambush();
    }
    custody.second({ hour: store.clockTime });
    store.tickRoads(world.rain, world.playerAt());
    world.beat?.setDay(store.life.day ?? 0);
    world.day = store.life.day ?? 0;
    if (feastOn(world.day) && store.clockTime > 20 && partied !== world.day) { partied = world.day; world.services.celebrate(90); store.toast(feastOn(world.day)!.name, 'Look up.', 'success'); }
    const evs = store.tickLife({ driving: ms.driving, speedKmh: ms.speedKmh, out: !world.getInteriorInfo() });
    world.setJailed((store.life.jailSec ?? 0) > 0);
    for (const e of evs) {
      if (e.type === 'police_stop') {
        world.haltCar();
        world.spawnPoliceStop();
        ui.openDialogue('officer');
      }
      if (e.type === 'court') { ui.showScene(null); ui.closePanels(); court.fetched(); }
      if (e.type === 'released') { ui.showScene(null); world.releaseFromJail(); }
      if (e.type === 'crash') handleCrash(0, e.impact);
      if (e.type === 'impound') world.haltCar(true);
      if (e.type === 'collapse' && !world.isBusy()) { ui.showScene(null); world.sendToClinic('ill'); }
      if (e.type === 'blackout') { if (world.isBusy() || world.isJailed()) world.haltCar(); else { under.wake.lost = e.lost ?? 0; ui.showScene(null); world.wakeOutside(1 + Math.floor(Math.random() * 120)); } }
    }
    if (store.life.tipsy >= 100 || evs.some((e) => e.type === 'blackout')) blackoutLockSec = 8;
  }

  {
    const hit = world.consumeImpact();
    if (hit > 0) handleCrash(hit);
  }

  {
    topStars = Math.max(topStars, crime.wanted.stars);
    if (store.job && crime.mission) crime.fail('You walked away for a day job.');
    const j = store.job;
    if (j && ((store.life.jailSec ?? 0) > 0 || store.life.tipsy >= 70)) store.abandonJob();
    const leg = store.currentLeg();
    if (j && leg) {
      const ms = world.getMinimapState();
      const dx = leg.x - ms.playerX;
      const dz = leg.z - ms.playerZ;
      const dist = Math.hypot(dx, dz);
      if (!jobObjectiveOn || jobLegKey !== `${j.id}${j.legIdx}`) {
        world.setObjective({ x: leg.x, z: leg.z, label: leg.label });
        jobObjectiveOn = true;
        jobLegKey = `${j.id}${j.legIdx}`;
      }
      store.jobTick(dt);
      let near = false;
      if (leg.hold === 0) {
        if (dist < (leg.r ?? 7) && (!store.job?.whole || (ms.flying && !world.air.up && (world.air.mine?.f.v ?? 9) < 4))) store.jobLegDone(); // air freight has to be set down
      } else {
        near = dist < 3.4 && !ms.driving && !ms.afloat && !ms.flying;
        world.digging = near && !!j.holes && world.isKeyDown('KeyF') && !ui.isPanelOpen();
        if (near && world.isKeyDown('KeyF') && !ui.isPanelOpen()) store.jobHold(dt);
        else store.jobDecay(dt);
      }
      const cur = store.job;
      const holdP = cur && leg.hold > 0 ? Math.min(1, cur.holdProg / leg.hold) : 0;
      world.setObjectiveProgress(holdP);
      const v = world.getViewDir();
      const arrow = -(Math.atan2(dx, dz) - Math.atan2(v.x, v.z)) - Math.PI / 2;
      ui.updateJobHud(cur ? { dist, arrowRad: arrow, holdP, near } : null);
    } else {
      world.digging = false;
      if (jobObjectiveOn) {
        world.setObjective(null);
        jobObjectiveOn = false;
      }
      ui.updateJobHud(null);
    }
  }

  if (world.isKeyDown('KeyF') && world.fuelStop() && world.flatTyre && store.payFor(TYRE_FEE, 'New tyre')) world.fixTyre();
  if (world.isKeyDown('KeyF') && world.fuelStop() && !world.flatTyre && world.fuel > 99.5 && world.carDirt > 0.12 && store.payFor(WASH_FEE, 'Car wash')) { world.washCar(); playSfx('splash'); }
  if (world.isKeyDown('KeyF') && world.fuelStop()) {
    const want = Math.min(100 - world.fuel, dt * 16);
    if (want > 0.001) { if (store.payFuel(want * FUEL_PRICE)) world.pump(dt); else store.toast('Declined', 'You cannot afford more fuel.', 'warning'); }
  }

  stockAccum += dt;
  if (stockAccum >= 15.0) {
    stockAccum -= 15.0;
    store.tickStockMarket();
  }

  if (blackoutLockSec > 0) blackoutLockSec -= dt;
  world.setImpairment(store.life.tipsy, blackoutLockSec > 0, store.life.impoundSec > 0);
  if (!store.story.told && !world.intro && !world.isBusy() && !ui.busy() && !court.active && !world.isJailed()) store.tellOfUmbrella();
  port.tick(dt);
  shady.tick(dt);
  under.tick(dt);
  saga.tick(dt);
  deep.tick(dt);
  agency.tick(dt);
  flying.tick(dt);
  heist.tick(dt);
  touchPad.tick();
  world.myHealth = store.life.health;
  world.update(smoothDt, store.clockTime);
  if (world.fading > 0 !== gone) { gone = !gone; ui.hud.style.transition = 'opacity .6s'; ui.hud.style.opacity = gone ? '0' : ''; } // nothing to read when you are going
  ui.updateGpsHud();
  ui.updateCrimeHud();
  under.meetGuards();
  {
    const m = world.getMinimapState();
    const motor = m.afloat === 'ferry' ? 0.22 : m.afloat && store.myBoat !== 'sail' ? 0.06 + Math.min(0.75, m.knots / 60) : null;
    if (m.driving && !world.engineOn) setEngine(null);
    else if (m.driving) setEngine(Math.min(1, m.speedKmh / 130), world.pedal, world.tyreSqueal);
    else setEngine(m.flying && world.air.mine ? 0.25 + world.air.mine.f.thr * 0.75 : motor, 0.5, 0, false);

    // In-car radio + coastal surf ambience
    const rSnap = getRadioSnapshot();
    radio.setInCar(m.driving, rSnap);
    radio.tick(now, m.playerZ, rSnap);

    // High-speed Drift & Clean Driving Combo + Contracts tracker
    const heroPos = world.getHeroCarPos();
    const driveTick = addictive.tickDriving(smoothDt, m.driving, heroPos, m.speedKmh, world.tyreSqueal);
    progUI.updateComboHud(driveTick.combo);
    if (driveTick.banked) {
      const b = driveTick.banked;
      store.state.cash = Math.round((store.state.cash + b.cash) * 100) / 100;
      store.state.lifetimeEarnings = Math.round((store.state.lifetimeEarnings + b.cash) * 100) / 100;
      store.save();
      playSfx(b.leveledUp ? 'cheer' : 'coin');
      store.toast(
        b.leveledUp ? `RANK UP: ${b.newRank.title}!` : `COMBO BANKED: ${b.points.toLocaleString()} pts!`,
        `Earned +$${b.cash.toLocaleString()} Cash · +${b.xp} Empire XP`,
        'success'
      );
    }

    // Stunt jumps tracker
    const stunt = world.elevation.tickStunt(smoothDt, m.driving, heroPos, m.speedKmh);
    if (stunt) {
      playSfx('cheer');
      const bonusPct = addictive.getRankInfo().current.rewardBonusPct;
      const totalReward = Math.round(stunt.reward * (1 + bonusPct / 100));
      garageRace.recordStunt(stunt.distanceM, totalReward);
      addictive.recordEvent('race_or_stunt', 1, 'add');
      const lvl = addictive.addXp(95);
      store.toast(
        lvl.leveledUp ? `RANK UP: ${lvl.newRank.title}!` : `STUNT JUMP: ${stunt.name}!`,
        `${stunt.distanceM}m flight! Earned +$${totalReward.toLocaleString()} Cash · +95 XP`,
        'success'
      );
    }

    // Active Street Race tracker
    const raceTick = world.races.tickRace(smoothDt, heroPos, garageRace.state.bestTimes);
    garageRace.updateRaceHud(raceTick.status);
    if (raceTick.checkpointHit !== undefined) {
      playSfx('coin');
      const nextTarget = world.races.getActiveTarget();
      if (nextTarget) world.setGps(nextTarget);
    }
    if (raceTick.finished) {
      const f = raceTick.finished;
      playSfx(f.beatPar ? 'cheer' : 'buy');
      const bonusPct = addictive.getRankInfo().current.rewardBonusPct;
      const totalPrize = Math.round(f.prize * (1 + bonusPct / 100));
      garageRace.recordRaceFinish(f.race.id, f.elapsedSec, f.beatPar, totalPrize);
      addictive.recordEvent('race_or_stunt', 1, 'add');
      const xpGain = f.beatPar ? 210 : 80;
      const lvl = addictive.addXp(xpGain);
      store.toast(
        lvl.leveledUp ? `RANK UP: ${lvl.newRank.title}!` : f.beatPar ? `RACE WON: ${f.race.name}!` : `Finished ${f.race.name}`,
        `Time: ${f.elapsedSec.toFixed(1)}s (Par ${f.race.parSec}s)${f.isNewBest ? ' ★ NEW BEST!' : ''} · +$${totalPrize.toLocaleString()} · +${xpGain} XP`,
        f.beatPar ? 'success' : 'info'
      );
    }

    progUI.refreshChip();
  }
  ui.updateWorldHud();
}

if (store.crime.custody && (store.life.jailSec ?? 0) <= 0) court.resume(); // closed the game mid-trial: the court waits

// For testing while developing. Left out of the real build.
if ((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) Object.assign(window, { averon: { store, world, ui, heist } });

requestAnimationFrame(animate);
