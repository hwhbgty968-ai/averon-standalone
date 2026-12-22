import { DISTRICT_NAME } from './systems/cityPlan';
import './ui/styles.css';
import { GameStore } from './systems/gameStore';
import { CityWorld } from './world/cityWorld';
import { AppUI } from './ui/appUI';
import { undercroftOpen, type CrimeKind } from './systems/crime';
import { isSerious, recordCrime, type Charge } from './systems/justice';
import { JusticeFlow } from './ui/justiceFlow';
import { Shell } from './ui/shell';
import { CivicUI } from './ui/civicUI';
import { MANHUNT } from './systems/civics';
import { FUEL_PRICE } from './systems/services';
import { playSfx, setEngine, unlockAudio } from './systems/audio';

for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, () => unlockAudio(), { passive: true });

const canvasRoot = document.getElementById('canvas-root')!;
const uiRoot = document.getElementById('ui-root')!;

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
world.setOwnFuel(store.life.fuel ?? 100);
let pendingCivic: 'debate' | 'result' | null = null;
let seasonShown = '';
world.onRedLight = () => {
  const paid = store.payFor(80, 'Red light camera');
  store.life.licensePoints += paid ? 0 : 1;
  store.toast('Flash!', paid ? 'Red light camera. $80 fine.' : 'Red light camera. You could not pay, so it is a licence point.', 'warning');
  ui.flashHurt(0.05);
};
world.undercroftUnlocked = () => undercroftOpen(store.crime);
world.guns.ammo = {
  owned: (id) => store.crime.guns[id] !== undefined,
  spare: (id) => store.crime.guns[id] ?? 0,
  take: (id, n) => store.takeAmmo(id, n),
  quiet: () => store.crime.quiet,
};
const CHARGE: Partial<Record<CrimeKind, Charge>> = { murder: 'murder', gang_kill: 'gang_kill', shot_officer: 'shot_officer', robbery: 'robbery', carjack: 'carjack', theft: 'theft', assault: 'assault', knockout: 'assault', mugging: 'assault', hit_ped: 'assault', hit_officer: 'assault', fled_stop: 'evading', ram_police: 'evading' };
crime.onCrime = (r) => {
  const c = CHARGE[r.kind];
  if (r.kind === 'robbery') r.witnesses = Math.max(1, r.witnesses); // the staff saw your face
  if (!c || (!r.cop && !r.witnesses && !r.gun)) return; // nobody knows it was you
  recordCrime(store.crime.case, c, { witnesses: r.witnesses, cop: r.cop, gun: r.gun, quiet: store.crime.quiet, car: r.car, phone: false });
};
let topStars = 0;
crime.onToast = (t, m, k) => store.toast(t, m, k);
crime.onBusted = (stars) => {
  if (store.life.jailSec && store.life.jailSec > 0) return;
  topStars = 0;
  if (isSerious(store.crime.case)) return court.arrest();
  store.arrest('chase', stars);
  world.sendToJail();
};
crime.onEscaped = () => {
  store.crimeEscaped(topStars);
  topStars = 0;
};
crime.onHurt = (dmg) => {
  ui.flashHurt(Math.min(0.7, 0.15 + dmg * 0.05));
  world.addShake(0.03 + dmg * 0.012);
  const police = crime.wanted.stars > 0;
  if (store.takeHit(dmg, police)) {
    if (police) return crime.bust(); // officers get to you first
    topStars = 0;
    world.sendToClinic();
  }
};
crime.onLoot = (cash, what) => store.addDirty(cash, what);
crime.onMission = (id, ok, why) => {
  if (ok) store.contractDone(id);
  else store.toast('Job failed', why, 'error');
};
world.onRob = () => store.addDirty(180 + Math.floor(Math.random() * 420), 'Till emptied');
world.setCarHealth(store.getCarHealth());

let lawsuitShown = false;
world.onSceneEvent = (e) => {
  if (e === 'paramedic_ready') ui.openDialogue('paramedic');
  else if (e === 'fire_out') {
    store.fireCalloutFee();
    if (!ui.isPanelOpen()) ui.openDialogue('firefighter');
  } else if (e === 'cleared') {
    if (store.life.lawsuit && !lawsuitShown && !ui.isPanelOpen()) {
      lawsuitShown = true;
      ui.openDialogue('lawyer');
    }
  }
};

function handleCrash(kmh: number, preset?: { severity: 'none' | 'minor' | 'major' | 'severe'; fire: boolean; injured: boolean; wrecked: boolean }): void {
  if (!preset && world.inTakenCar()) { // not your car: no insurance or lawyers, but it still hurts
    playSfx('crash');
    ui.flashHurt(Math.min(0.8, kmh / 160));
    world.damageTaken(kmh);
    if (kmh > 70 && store.takeHit((kmh - 60) * 0.25)) world.sendToClinic();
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
if ((store.life.jailSec ?? 0) > 0) world.sendToJail();

store.hooks.gps = (x, z, label) => world.setGps({ x, z, label });
store.hooks.cab = (x, z) => world.teleportPlayer(x, z);
store.hooks.carFixed = () => world.setCarHealth(100);
world.setHomeInfo(store.state.housing.currentHomeId, store.state.housing.ownedHomes, store.life.homeUpgrades ?? {});

const shell = new Shell(world, ui.hud, { closePanels: () => ui.closePanels(), quality: () => ui.qualityName, cycleQuality: () => ui.pickQuality(), hasSave: store.hadSave });
world.warmUp();

let lastTime = performance.now();
let smoothDt = 1 / 60;
let econAccum = 0;
let stockAccum = 0;
let clockUiAccum = 0;
let blackoutLockSec = 0;
let jobObjectiveOn = false;
let lastBlockId = '';
let lastBlockAt = 0;
let jobLegKey = '';

function animate(now: number): void {
  requestAnimationFrame(animate);
  world.tuneResolution((now - lastTime) / 1000);
  ui.autoTuneGraphics((now - lastTime) / 1000);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  shell.tick(dt);
  if (shell.paused) return world.renderStill();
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
    }
    world.setHomeInfo(store.state.housing.currentHomeId, store.state.housing.ownedHomes, store.life.homeUpgrades ?? {});
    ui.updateMessageBadge();
    {
      const ev = civic.active || court.active ? 'none' : store.tickCivicSecond();
      if (ev === 'debate' && store.civics.running) pendingCivic = 'debate';
      if (ev === 'result') pendingCivic = 'result';
      if (ev === 'campaign') store.toast('Election called', 'The race for president has begun. Press C to see the candidates, or stand yourself.', 'info');
      if (ev === 'vote') store.toast('Polls are open', 'Vote at City Hall before they close. It is on your GPS.', 'info');
      if (pendingCivic && !ui.busy() && !world.isBusy() && !world.isJailed() && crime.wanted.stars === 0 && !crime.mission && !store.job && !ms.driving) {
        if (pendingCivic === 'debate') { if (store.civics.phase === 'campaign') civic.debate(); }
        else civic.results();
        pendingCivic = null;
      }
      if (store.civics.phase !== seasonShown) world.services.setSeason((seasonShown = store.civics.phase) as 'term' | 'campaign' | 'vote');
      crime.wanted.vigor = MANHUNT[store.civics.policy.police];
      store.life.fuel = world.ownFuel;
    }
    if ((store.life.jailSec ?? 0) <= 0 && !court.active && !store.crime.custody) {
      const r = store.tickCrime();
      if (r.summons) {
        // Not in the middle of something else: the detectives try again shortly
        if (ui.busy() || world.isBusy() || ms.driving || crime.wanted.stars > 0 || crime.mission) store.crime.case.probe = 8;
        else court.summons();
      }
      if (r.ambush) crime.ambush();
    }
    const evs = store.tickLife({ driving: ms.driving, speedKmh: ms.speedKmh });
    world.setJailed((store.life.jailSec ?? 0) > 0);
    for (const e of evs) {
      if (e.type === 'police_stop') {
        world.haltCar();
        world.spawnPoliceStop();
        ui.openDialogue('officer');
      }
      if (e.type === 'released') world.releaseFromJail();
      if (e.type === 'crash') handleCrash(0, e.impact);
      if (e.type === 'impound' || e.type === 'blackout') world.haltCar(e.type === 'impound');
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
        if (dist < 7) store.jobLegDone();
      } else {
        near = dist < 3.4 && !ms.driving;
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
      if (jobObjectiveOn) {
        world.setObjective(null);
        jobObjectiveOn = false;
      }
      ui.updateJobHud(null);
    }
  }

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
  world.update(smoothDt, store.clockTime);
  ui.updateGpsHud();
  ui.updateCrimeHud();
  ui.meetGuards();
  {
    const m = world.getMinimapState();
    setEngine(m.driving ? Math.min(1, m.speedKmh / 130) : null);
  }
  ui.updateWorldHud();
}

if (store.crime.custody && (store.life.jailSec ?? 0) <= 0) court.arrest(); // closed the game mid-trial: the court waits

requestAnimationFrame(animate);
