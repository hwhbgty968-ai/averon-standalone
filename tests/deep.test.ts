import { describe, expect, it } from 'vitest';
import { NOTICE, HUNT_AT, band, callOff, grade, inTheChair, newAgency, notice, shakeOff, tickAgency } from '../src/systems/agency';
import { BUYERS, GOODS, HOUSES, HOUSE_JOBS, POSTS, TwentyOne, cases, has, jobFor, lean, load, newDeep, place, please, retail, room, seize, sell, slots, sum, tickDeep, wholesale } from '../src/systems/deep';
import { AGAIN, BOXES, HINTS, LAST, NEED, SUSPECTS, THORNE, WICK, botched, did, errandDone, finished, meeting, newThread, nextJob, tickThread, type ThreadId } from '../src/systems/saga';
import { CITY_CELLS } from '../src/systems/cityPlan';
import { Gigs } from '../src/ui/gigs';

describe('the two closed doors', () => {
  for (const id of ['wick', 'thorne'] as ThreadId[]) {
    it(`${id}: every piece of work can be reached, and the last one opens the door`, () => {
      const t = newThread(5), list = id === 'wick' ? WICK : THORNE;
      expect(list.length).toBe(LAST[id] + 1);
      expect(nextJob(id, t)).toBe(null); // nobody rings a stranger
      for (let i = 0; i < 400; i++) expect(tickThread(id, t, true)).not.toBe('call');
      t.met = true; did(t, list[0].trust);
      let calls = 0;
      for (let i = 0; i < 4000 && !finished(id, t); i++) {
        if (tickThread(id, t, true) !== 'call') continue;
        calls++;
        if (calls === 2) { botched(t); expect(t.rest).toBe(AGAIN.failed); continue; }
        const j = nextJob(id, t);
        if (j === 'errand') errandDone(t); else { expect(j).toBe(t.step); did(t, 10); }
      }
      expect(finished(id, t)).toBe(true);
      expect(nextJob(id, t)).toBe(null);
    });
    it(`${id}: hints come one at a time, and stop once you have met`, () => {
      const t = newThread(5), seen: number[] = [];
      for (let i = 0; i < 1500; i++) if (tickThread(id, t, true) === 'hint') seen.push(t.hints);
      expect(seen).toEqual(HINTS[id].map((_, i) => i + 1));
    });
    it(`${id}: somebody who behaves badly has to run errands first`, () => {
      const t = newThread(0); t.met = true; t.step = NEED[id].length - 1; t.trust = 5;
      expect(nextJob(id, t)).toBe('errand');
    });
    it(`${id}: meetings are always on a real pavement and stay put`, () => {
      const t = newThread(0); t.met = true;
      for (t.step = 1; t.step <= LAST[id]; t.step++) {
        const a = meeting(id, t); expect(meeting(id, t)).toEqual(a);
        expect(CITY_CELLS.some((c) => a.x > c.x0 && a.x < c.x1 && Math.abs(a.z - c.z1) < 8)).toBe(true);
      }
    });
  }
  it('one suspect, and only one, fits what you saw', () => {
    expect(SUSPECTS.filter((s) => s.guilty).map((s) => s.id)).toEqual(['mercy']);
    for (const s of SUSPECTS) expect(s.guilty || s.wrong.length > 20).toBeTruthy();
    expect(BOXES.length).toBeGreaterThan(2);
  });
});

describe('the agency', () => {
  it('starts with no file, notices the big things, and forgets if you are quiet', () => {
    const a = newAgency();
    expect(band(a.eye)).toBe(0);
    notice(a, 'heist'); notice(a, 'murder'); notice(a, 'murder');
    expect(band(a.eye)).toBe(1);
    expect(a.file[0]).toBe(NOTICE.murder.line); expect(a.file.length).toBe(2);
    for (let i = 0; i < 60 * 25; i++) tickAgency(a, true);
    expect(a.eye).toBe(0);
  });
  it('comes for you once you are interesting enough, and only where it can reach you', () => {
    const a = newAgency(); a.eye = HUNT_AT + 5;
    expect(tickAgency(a, false)).toBe(null);
    expect(tickAgency(a, true)).toBe('hunt');
    shakeOff(a, 'lost'); expect(a.hunt).toBe(0); expect(a.eye).toBeLessThan(HUNT_AT);
    a.eye = 99; expect(tickAgency(a, true)).toBe(null); // a breather
  });
  it('a spy on the ninth floor halves it, and belonging to them helps more', () => {
    const a = newAgency(), b = newAgency(), c = newAgency(); c.inside = true;
    notice(a, 'heist'); notice(b, 'heist', { spy: true }); notice(c, 'heist');
    expect(b.eye).toBeCloseTo(a.eye / 2); expect(c.eye).toBeLessThan(b.eye);
  });
  it('both sides can only be fooled for so long, and it really does come to a head', () => {
    const a = newAgency(); a.inside = true;
    let got: unknown = null;
    for (let i = 0; i < 4000 && got !== 'doubt'; i++) { if (i % 20 === 0) a.doubt = Math.min(100, a.doubt + 4); got = tickAgency(a, false); }
    expect(got).toBe('doubt'); // it fades every second, so the limit has to be one it can still reach
    a.side = 'gsa'; a.doubt = 100;
    expect(tickAgency(a, false)).not.toBe('doubt');
  });
  it('the chair: every answer costs something, and offering your services makes a telephone ring', () => {
    const quiet = inTheChair(newAgency(), 'silent', 1000), name = inTheChair(newAgency(), 'name', 1000), a = newAgency(), offer = inTheChair(a, 'offer', 1000);
    expect(quiet.cash).toBeGreaterThan(offer.cash); expect(name.standing).toBeLessThan(0); expect(a.thread.rest).toBe(0); expect(a.eye).toBeLessThan(HUNT_AT);
    a.eye = 90; a.hunt = 5; callOff(a); expect(a.eye).toBe(20); expect(grade(0)).toBe(0); expect(grade(500)).toBe(4);
  });
});

describe('people you follow', () => {
  it('walk along pavements, and never through a building', () => {
    for (let n = 0; n < 6; n++) for (const c of CITY_CELLS) {
      if (Math.abs(c.cx) > 560 || Math.abs(c.cz) > 560) continue;
      let at = { x: c.cx + 7, z: c.z1 + 1.9 };
      for (const to of Gigs.prototype.stroll.call(null as never, c)) {
        for (let i = 0; i <= 40; i++) {
          const x = at.x + ((to.x - at.x) * i) / 40, z = at.z + ((to.z - at.z) * i) / 40;
          const hit = CITY_CELLS.find((q) => x > q.x0 + 0.5 && x < q.x1 - 0.5 && z > q.z0 + 0.5 && z < q.z1 - 0.5);
          expect(hit?.name, `${c.name}: ${x.toFixed(0)}, ${z.toFixed(0)}`).toBeUndefined();
        }
        at = to;
      }
    }
  });
});

describe('downside', () => {
  it('the trade: buy low from the Gardeners, sell to people who want it, and do not flood them', () => {
    const d = newDeep();
    expect(load(d, 'hush', 1, 500)).toBe(0); // you have not been introduced
    expect(load(d, 'ember', 99, wholesale(d, 'ember', 3))).toBe(room(d));
    const first = retail(d, 'ember', 'tick', 3), r = sell(d, 'ember', 'tick', 6, 3);
    expect(r.n).toBe(6); expect(retail(d, 'ember', 'tick', 3)).toBeLessThan(first); expect(cases(d)).toBe(room(d) - 6);
    expect(seize(d)).toBe(room(d) - 6); expect(cases(d)).toBe(0);
    // There is money in it on most days, for somebody who picks the right door
    let good = 0;
    for (let day = 0; day < 60; day++) for (const g of GOODS) if (Math.max(...BUYERS.map((b) => retail(newDeep(), g.id, b, day))) > wholesale(d, g.id, day) * 1.25) good++;
    expect(good).toBeGreaterThan(150);
  });
  it('spies: one at first, more as the Whisperers trust you, and leaning on them is a risk', () => {
    const d = newDeep();
    expect(slots(d)).toBe(1); expect(place(d, 'control')).toBeTruthy(); expect(place(d, 'herald')).toBe(null); expect(has(d, 'control')).toBe(true);
    please(d, 'whisper', 100); for (const p of POSTS) place(d, p.id); expect(d.spies.length).toBe(6);
    expect(lean(d, 'gsa')).toBe(true); expect(lean(d, 'gsa')).toBe(false);
    d.spies.find((s) => s.post === 'gsa')!.cover = 0;
    let lost = null; for (let i = 0; i < 4000 && !lost; i++) { d.spies.find((s) => s.post === 'gsa')!.cover = 0; lost = tickDeep(d); }
    expect(lost?.post).toBe('gsa'); expect(has(d, 'gsa')).toBe(false); expect(place(d, 'gsa')).toBe(null);
  });
  it('every house has work, and thanks you for it once', () => {
    const d = newDeep();
    for (const h of HOUSES) { expect(HOUSE_JOBS.filter((j) => j.house === h.id).length).toBe(2); expect(jobFor(d, h.id).house).toBe(h.id); expect(please(d, h.id, h.perks[0][0])).toBe(h.perks[0][1]); expect(please(d, h.id, 1)).toBe(null); }
  });
  it('twenty-one is close to fair, and the house wins in the end', () => {
    expect(sum([1, 13])).toBe(21); expect(sum([1, 1, 9])).toBe(21); expect(sum([10, 9, 5])).toBe(24);
    let q = 11, back = 0; const rnd = (): number => ((q = (q * 16807) % 2147483647) / 2147483647), N = 20000;
    for (let i = 0; i < N; i++) { const g = new TwentyOne(rnd); while (!g.over) if (sum(g.mine) < 16) g.hit(); else g.stand(); back += g.pays; }
    expect(back / N).toBeGreaterThan(0.86); expect(back / N).toBeLessThan(1);
  });
});
