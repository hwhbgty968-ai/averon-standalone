import { describe, expect, it } from 'vitest';
import { getTalkTree, type DialogueCtx } from '../src/systems/dialogue';
import { GameStore } from '../src/systems/gameStore';
import { BOATS, FISH, FishingGame, PORT_PEOPLE, RUNS, catchValue, pickFish, waterAt } from '../src/systems/port';
import { BIOS, PART_WAIT_MS, PAST, STEPS, currentStep, newStory, nextPart, pastKnown } from '../src/systems/stories';
import { SHORE_Z, STEP, Solids } from '../src/world/solids';

const fresh = (): GameStore => { const s = new GameStore(); s.resetSave(); s.state.cash = 100_000; return s; };

/** Plays one cast: strikes on the bite and reels while the line has room. */
function play(seed: number, reel: (tension: number) => boolean, strike = true): FishingGame {
  let n = seed;
  const g = new FishingGame(() => ((n = (n * 16807) % 2147483647) / 2147483647));
  g.cast('deep', 23);
  let was = false;
  for (let i = 0; i < 60 * 240 && g.active; i++) {
    const hold: boolean = g.phase === 'bite' ? strike && !was : g.phase === 'reeling' ? reel(g.tension) : false;
    g.tick(1 / 60, hold);
    was = hold;
  }
  return g;
}

describe('solid ground', () => {
  it('stands you on what is under your feet and stops you at walls', () => {
    const s = new Solids();
    s.box(0, 0, 10, 10, 0, 0.3);
    s.box(4, 0, 0.4, 10, 0, 3);
    expect(s.floorAt(0, 0, 0.3)).toBeCloseTo(0.3);
    expect(s.blocked(0, 0, 0.3, 0.3)).toBe(false);
    expect(s.blocked(3.7, 0, 0.3, 0.3)).toBe(true);
    expect(s.blocked(0, 0, 0, 0.3, 1.7, STEP)).toBe(false); // a kerb is only a step
  });
  it('treats open water as no floor, and a hill as floor', () => {
    const s = new Solids();
    s.box(0, 0, 900, 900, -0.04, -0.04);
    expect(s.floorAt(0, SHORE_Z + 50, 0.2)).toBeNull();
    s.field(0, 400, 50, () => 1);
    expect(s.floorAt(0, 400, 1)).toBe(1);
  });
});

describe('the port', () => {
  it('has fish everywhere, by day and night', () => {
    for (const w of ['pier', 'bay', 'deep', 'wreck'] as const) for (const h of [12, 23]) for (const r of [0, 0.3, 0.7, 0.999]) expect(pickFish(w, h, r).where).toContain(w);
    expect(FISH.filter((f) => f.night).every((f) => [0, 0.2, 0.4, 0.6, 0.8, 0.999].every((r) => pickFish('deep', 12, r).id !== f.id))).toBe(true);
    expect(waterAt(120, 830, true)).toBe('wreck');
    expect(waterAt(120, 830, false)).toBe('pier');
  });
  it('rewards careful reeling and punishes the rest', () => {
    let good = 0, brute = 0;
    for (let s = 1; s <= 60; s++) {
      if (play(s * 7919, (t) => t < 0.68).phase === 'landed') good++;
      if (play(s * 7919, () => true).phase === 'landed') brute++;
    }
    expect(good).toBeGreaterThan(48);
    expect(brute).toBeLessThan(15);
    expect(play(5, () => true, false).phase).toBe('lost');
  });
  it('hires a boat, takes it back when time is up, and never while you are at sea', () => {
    const s = fresh();
    expect(s.hireBoat('skiff')).toBe(true);
    expect(s.state.cash).toBe(100_000 - 40);
    expect(s.myBoat).toBe('skiff');
    s.port.hireSec = 1;
    expect(s.tickPort(true, false)).toBe(false);
    expect(s.myBoat).toBe('skiff');
    expect(s.tickPort(false, false)).toBe(true);
    expect(s.myBoat).toBeNull();
  });
  it('buys a boat once, and refuses when you cannot pay', () => {
    const s = fresh();
    expect(s.buyBoat('trawler')).toBe(true);
    expect(s.buyBoat('trawler')).toBe(false);
    expect(s.buyBoat('yacht')).toBe(false);
    expect(s.state.cash).toBe(74_000);
    expect(s.myBoat).toBe('trawler');
  });
  it('fills the cool box, then sells it', () => {
    const s = fresh();
    const f = FISH[0];
    for (let i = 0; i < 8; i++) expect(s.landFish(f, 0.5)).toBe(true);
    expect(s.landFish(f, 0.5)).toBe(false);
    const before = s.state.cash, v = s.catchWorth();
    expect(v).toBeCloseTo(catchValue({ mackerel: 4 }));
    s.sellCatch();
    expect(s.state.cash).toBeCloseTo(before + v);
    expect(s.fishCount()).toBe(0);
    expect(s.port.best.mackerel).toBe(0.5);
  });
  it('never loses count when fish are eaten', () => {
    const s = fresh();
    s.life.hunger = 20;
    s.landFish(FISH[0], 0.4);
    s.landFish(FISH[3], 8);
    s.eatCatch();
    expect(s.fishCount()).toBe(1);
    s.life.hunger = 20;
    s.eatCatch();
    expect(s.fishCount()).toBe(0);
    expect(Object.keys(s.port.hold)).toHaveLength(0);
  });
  it('pays for a finished run, in the right kind of money, and nothing for a late one', () => {
    const s = fresh();
    expect(s.startPortRun('port_mail')).toBe(false); // no boat
    s.buyBoat('runabout');
    const cash = s.state.cash;
    expect(s.startPortRun('port_mail')).toBe(true);
    for (const _ of RUNS.find((r) => r.id === 'port_mail')!.legs) s.jobLegDone();
    expect(s.job).toBeNull();
    expect(s.state.cash).toBeGreaterThan(cash + 100);
    s.clockTime = 12;
    expect(s.startPortRun('port_night')).toBe(false);
    s.clockTime = 23;
    expect(s.startPortRun('port_night')).toBe(true);
    s.jobLegDone(); s.jobLegDone();
    expect(s.crime.dirty).toBeGreaterThan(1000);
    const after = s.state.cash;
    expect(s.startPortRun('port_survey')).toBe(true);
    s.jobLegDone();
    s.jobTick(9999);
    expect(s.job).toBeNull();
    expect(s.state.cash).toBe(after);
  });
});

describe('stories', () => {
  const talkers = STEPS.filter((s) => s.who);
  const ctx = { tipsy: 0, hunger: 80, cash: 1000, jailSec: 0, bail: 0, points: 0, hour: 12, health: 100, carHealth: 100, repairCost: 0, insured: false, lawsuit: 0, medCost: 0 } as unknown as DialogueCtx;

  it('gives every harbour person something to say', () => {
    for (const p of PORT_PEOPLE) expect(getTalkTree(p.id, ctx)?.start.text.length, p.id).toBeGreaterThan(10);
  });
  it('offers the main story from the right person only', () => {
    const story = newStory();
    talkers.forEach((st) => {
      story.step = STEPS.indexOf(st);
      for (const key of ['bartender', 'tom', 'ines', 'bram', 'femi', 'kestrel']) {
        const has = getTalkTree(key, { ...ctx, story })!.start.choices.some((c) => c.action === 'story');
        expect(has, `${st.id}/${key}`).toBe(key === st.who);
      }
    });
  });
  it('tells personal stories a part at a time, with a pause between', () => {
    const s = fresh();
    for (const key of Object.keys(BIOS)) {
      expect(getTalkTree(key, { ...ctx, story: s.story })?.bio?.text, key).toBe(BIOS[key].parts[0]);
    }
    s.hearPart('rosa');
    const t = s.story.at.rosa;
    expect(nextPart(s.story, 'rosa', t + 10)).toBeNull();
    expect(nextPart(s.story, 'rosa', t + PART_WAIT_MS + 1)).toBe(1);
    s.hearPart('rosa'); s.hearPart('rosa');
    expect(nextPart(s.story, 'rosa', t + 1e9)).toBeNull();
  });
  it('runs from the umbrella to the bench for every ending', () => {
    for (const end of ['truth', 'law', 'money'] as const) {
      const s = fresh();
      const cash = s.state.cash;
      for (const st of STEPS) {
        expect(currentStep(s.story)?.id).toBe(st.id);
        for (const l of st.lines) expect(l.text.length).toBeGreaterThan(5);
        s.advanceStory(st.id === 'ashworth' ? end : undefined);
      }
      expect(currentStep(s.story)).toBeNull();
      expect(s.story.ending).toBe(end);
      expect(s.port.boats.sail).toBe(true);
      expect(s.state.cash - cash).toBe(end === 'money' ? 60_000 : 5000);
    }
  });
  it('gives everybody the same past, and keeps it quiet until the story tells it', () => {
    const s = fresh(), old = fresh();
    (old.story as { origin?: string }).origin = 'heir'; // a save from when you could choose
    for (const q of [s, old]) {
      expect(pastKnown(q.story)).toBe(false);
      expect(q.hirePrice('skiff')).toBe(40);
      expect(PAST.before).not.toMatch(/mother|Marigold|Rosa/);
      while (currentStep(q.story)!.id !== 'bram') q.advanceStory();
      expect(pastKnown(q.story)).toBe(true);
      expect(q.port.rod).toBe(true);
      expect(q.hirePrice('skiff')).toBe(30);
    }
    expect(old.state.cash).toBe(s.state.cash);
  });
  it('nobody gives the ending away early', () => {
    const s = newStory();
    s.heard.kestrel = 1; s.heard.bram = 1;
    expect(nextPart(s, 'kestrel', 1e9)).toBeNull();
    expect(nextPart(s, 'bram', 1e9)).toBeNull();
    s.step = STEPS.length;
    expect(nextPart(s, 'kestrel', 1e9)).toBe(1);
    expect(nextPart(s, 'bram', 1e9)).toBe(1);
  });
  it('keeps old saves working', () => {
    const s = fresh();
    delete s.life.port; delete s.life.story;
    expect(s.port.landed).toBe(0);
    expect(s.story.step).toBe(0);
    expect(BOATS.every((b) => !s.port.boats[b.id])).toBe(true);
  });
});
