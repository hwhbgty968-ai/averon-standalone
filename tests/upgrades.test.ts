import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Solids } from '../src/world/solids';
import { ElevationSystem, FLYOVER_DECK_Y, FLYOVER_Z, STUNT_JUMPS } from '../src/world/elevation';
import { RacesAndModsWorld } from '../src/world/racesWorld';
import {
  STREET_RACES,
  defaultGarageState,
  getCarPerfMultipliers,
} from '../src/systems/garageAndRaces';
import { RADIO_STATIONS, RadioSystem } from '../src/systems/radio';
import { VEHICLE_CATALOG } from '../src/systems/garageAndRaces';
import { AddictiveLoopSystem, EMPIRE_RANKS } from '../src/systems/addictiveLoop';

describe('AVERON 5-System Upgrade Suite', () => {
  it('Skyway flyover has smooth climbable on-ramps, deck at 5.8m, and clear underpass beneath', () => {
    const scene = new THREE.Scene();
    const solids = new Solids();
    new ElevationSystem(scene, solids);

    // Walk/drive up the West On-Ramp from x = -188 to x = -100 along z = FLYOVER_Z
    let y = 0;
    for (let x = -188; x <= -100; x += 2) {
      const nextY = solids.floorAt(x, FLYOVER_Z, y);
      expect(nextY).not.toBeNull();
      expect(nextY! - y).toBeLessThanOrEqual(0.61); // Always within STEP
      y = nextY!;
    }
    expect(y).toBeCloseTo(FLYOVER_DECK_Y, 1);

    // Cross-avenues (-44 and 50.67) must be completely clear to drive underneath at ground level!
    expect(solids.blocked(-44, FLYOVER_Z, 0.1, 1.35, 2.2)).toBe(false);
    expect(solids.blocked(50.67, FLYOVER_Z, 0.1, 1.35, 2.2)).toBe(false);
  });

  it('Stunt jump tracks launch and awards cash on landing', () => {
    const scene = new THREE.Scene();
    const solids = new Solids();
    const elev = new ElevationSystem(scene, solids);
    const j = STUNT_JUMPS[0];

    // Launch off ramp at speed
    const launch = elev.tickStunt(0.1, true, new THREE.Vector3(j.x, 2.2, j.z), 85);
    expect(launch).toBeNull();

    // Airborne frames
    elev.tickStunt(0.3, true, new THREE.Vector3(j.x + 12, 3.0, j.z), 80);
    elev.tickStunt(0.3, true, new THREE.Vector3(j.x + 26, 1.8, j.z), 76);

    // Landing 34m away
    const res = elev.tickStunt(0.2, true, new THREE.Vector3(j.x + 34, 0.1, j.z), 70);
    expect(res).not.toBeNull();
    expect(res!.distanceM).toBeGreaterThanOrEqual(30);
    expect(res!.reward).toBeGreaterThanOrEqual(200);
  });

  it('Mod Shop upgrades and Dealership vehicles scale speed/grip and attach 3D underglow + spoiler', () => {
    const st = defaultGarageState();
    const base = getCarPerfMultipliers(st);
    expect(base.speedMult).toBe(1);
    expect(base.gripMult).toBe(1);

    st.engineLevel = 3;
    st.handlingLevel = 2;
    st.spoiler = true;
    st.underglowHex = '#38bdf8';
    const mod = getCarPerfMultipliers(st);
    expect(mod.speedMult).toBeCloseTo(1.36, 2);
    expect(mod.gripMult).toBeCloseTo(1.26, 2);

    // Switching to flagship hypercar boosts speed/grip further
    st.activeVehicleId = VEHICLE_CATALOG[VEHICLE_CATALOG.length - 1].id;
    const hyper = getCarPerfMultipliers(st);
    expect(hyper.speedMult).toBeGreaterThan(1.7);
    expect(hyper.gripMult).toBeGreaterThan(1.5);

    const scene = new THREE.Scene();
    const rw = new RacesAndModsWorld(scene);
    const car = new THREE.Group();
    rw.applyCarMods(car, st);
    const modGroup = car.getObjectByName('__averon_car_mods__');
    expect(modGroup).toBeTruthy();
    expect(modGroup!.children.length).toBeGreaterThanOrEqual(5); // 2 neon bars + pointlight + wing + 2 struts
  });

  it('Street Race progresses through every checkpoint and awards prize on finish', () => {
    const scene = new THREE.Scene();
    const rw = new RacesAndModsWorld(scene);
    const race = STREET_RACES[0];
    expect(rw.startRace(race.id)).toBeTruthy();
    expect(rw.isRacing()).toBe(true);

    let finished = null;
    for (const cp of race.checkpoints) {
      const r = rw.tickRace(2.0, new THREE.Vector3(cp.x, cp.y ?? 0, cp.z), {});
      if (r.finished) finished = r.finished;
    }
    expect(finished).not.toBeNull();
    expect(finished!.beatPar).toBe(true);
    expect(finished!.prize).toBe(race.prize);
    expect(finished!.isNewBest).toBe(true);
    expect(rw.isRacing()).toBe(false);
  });

  it('RadioSystem cycles all 5 stations and generates live contextual bulletins', () => {
    const radio = new RadioSystem();
    const seen = new Set<string>();
    for (let i = 0; i < RADIO_STATIONS.length; i++) {
      seen.add(radio.nextStation().id);
    }
    expect(seen.size).toBe(RADIO_STATIONS.length);

    const chaseNews = radio.buildBulletin({
      marketIndex: 1.08,
      wantedStars: 3,
      weather: 'clear',
      activeEventName: null,
      topHeadline: null,
    });
    expect(chaseNews).toContain('3★');

    const marketNews = radio.buildBulletin({
      marketIndex: 1.12,
      wantedStars: 0,
      weather: 'clear',
      activeEventName: null,
      topHeadline: null,
    });
    expect(marketNews).toContain('+12%');
  });

  it('AddictiveLoopSystem tracks drift combos, banks cash+XP, wipes on crash, and rotates contracts', () => {
    const loop = new AddictiveLoopSystem();
    expect(EMPIRE_RANKS.length).toBe(10);

    // Build a drift combo across several frames
    let combo = loop.tickDriving(0.5, true, { x: 0, y: 0, z: 0 }, 95, 0.8);
    combo = loop.tickDriving(0.5, true, { x: 12, y: 0, z: 0 }, 105, 0.9);
    combo = loop.tickDriving(0.5, true, { x: 25, y: 0, z: 0 }, 110, 0.9);
    expect(combo.combo.active).toBe(true);
    expect(combo.combo.points).toBeGreaterThan(200);

    // Hold clean cruise to bank combo
    let banked = null;
    for (let i = 0; i < 6; i++) {
      const r = loop.tickDriving(0.5, true, { x: 25 + i * 2, y: 0, z: 0 }, 30, 0);
      if (r.banked) banked = r.banked;
    }
    expect(banked).not.toBeNull();
    expect(banked!.cash).toBeGreaterThan(0);
    expect(banked!.xp).toBeGreaterThan(0);

    // Build another combo and crash -> wipes unbanked combo
    loop.tickDriving(0.8, true, { x: 50, y: 0, z: 0 }, 115, 0.8);
    expect(loop.crashCombo()).toBeGreaterThan(100);
    expect(loop.crashCombo()).toBe(0);

    // Complete & claim all 5 contracts -> rotates to Tier 2 with streak multiplier > 1!
    for (const c of [...loop.state.contracts]) {
      loop.recordEvent(c.metric, c.target, 'max');
      const claimed = loop.claimContract(c.id);
      expect(claimed).not.toBeNull();
    }
    expect(loop.state.tier).toBe(1);
    expect(loop.getStreakMultiplier()).toBeGreaterThan(1.5);
    expect(loop.getRankInfo().current.level).toBeGreaterThanOrEqual(2);
  });
});
