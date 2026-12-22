import { DISTRICT_NAME } from './systems/cityPlan';
import './ui/styles.css';
import { GameStore } from './systems/gameStore';
import { CityWorld } from './world/cityWorld';
import { AppUI } from './ui/appUI';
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

world.onBusted = () => {
  if (store.life.jailSec && store.life.jailSec > 0) return;
  store.arrest('chase');
  world.sendToJail();
};
store.life.wantedSec = 0;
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

let lastTime = performance.now();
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
  ui.autoTuneGraphics((now - lastTime) / 1000);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  store.clockTime = (store.clockTime + CLOCK_SPEED_HRS_PER_SEC * dt) % 24;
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
    const evs = store.tickLife({ driving: ms.driving, speedKmh: ms.speedKmh });
    world.setJailed((store.life.jailSec ?? 0) > 0);
    for (const e of evs) {
      if (e.type === 'police_stop') {
        world.haltCar();
        world.spawnPoliceStop();
        ui.openDialogue('officer');
      }
      if (e.type === 'chase_escaped') world.endChase();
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

  stockAccum += dt;
  if (stockAccum >= 15.0) {
    stockAccum -= 15.0;
    store.tickStockMarket();
  }

  if (blackoutLockSec > 0) blackoutLockSec -= dt;
  world.setImpairment(store.life.tipsy, blackoutLockSec > 0, store.life.impoundSec > 0);
  world.update(dt, store.clockTime);
  ui.updateGpsHud();
  {
    const m = world.getMinimapState();
    setEngine(m.driving ? Math.min(1, m.speedKmh / 130) : null);
  }
  ui.updateWorldHud();
}

requestAnimationFrame(animate);
