import './ui/styles.css';
import { GameStore } from './systems/gameStore';
import { CityWorld } from './world/cityWorld';
import { AppUI } from './ui/appUI';

const canvasRoot = document.getElementById('canvas-root')!;
const uiRoot = document.getElementById('ui-root')!;

const store = new GameStore();
const world = new CityWorld(canvasRoot);
const ui = new AppUI(uiRoot, store, world);

// Smoothly moving 24-hour day-night cycle (~20 real sec per in-game hour = 8-min full day)
const CLOCK_SPEED_HRS_PER_SEC = 0.05;

let lastTime = performance.now();
let econAccum = 0;
let stockAccum = 0;
let clockUiAccum = 0;

function animate(now: number): void {
  requestAnimationFrame(animate);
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
  }

  stockAccum += dt;
  if (stockAccum >= 15.0) {
    stockAccum -= 15.0;
    store.tickStockMarket();
  }

  world.update(dt, store.clockTime);
  ui.updateWorldHud();
}

requestAnimationFrame(animate);
