import { playSfx } from '../systems/audio';
import type { GameStore } from '../systems/gameStore';
import {
  AIR_RUNS, COURSE_PRICE, FAKE_PRICE, FAR_PEOPLE, GATES, PASS_MARK, PLANES, STRIPS, TRIPS, fieldNear, grade, onRadar, paper, planeSpec, stripAt,
  type FlightEvent, type PlaneId, type Question, type StripId, type TripSpec,
} from '../systems/outlands';
import type { CityWorld } from '../world/cityWorld';
import type { SceneNode } from './justiceFlow';

interface Host { showScene: (n: SceneNode | null) => void; busy: () => boolean }
type Choice = SceneNode['choices'][number];
const money = (n: number): string => `$${n.toLocaleString()}`;
const TEST_SEC = 420;

const HELLO: Record<string, string[]> = {
  noor: ['Two rules. Respect the ground, and do not be sick on the upholstery.', 'You have the look of somebody who has been staring at the sky. Good. That is the entry requirement.', 'Everybody lands. I teach the version where you get to do it again.'],
  piet: ['Welcome to Averon Field. Every departure is on time, because I decide what time it is.', 'Coach or aeroplane? One of them has legroom. Neither has a working coffee machine.'],
  odalys: ['If it leaks, it still has oil in it. That is what I tell people who are about to buy.', 'Kick the tyres. Go on. Everybody wants to.'],
  benny: ['You are the third person today. The second was also me, coming back from lunch.', 'Halfway to what, people ask. I say, that depends which way you are pointing.'],
  dot: ['Sit down, honey. You look like the road won.', 'Pie is cherry. If you want apple, you should have come in 1987.'],
  earl: ['Room six has the good fan. Room four has a view of room six.', 'Checkout is at eleven. I am asleep until noon, so do what you like.'],
  cass: ['You did not see me. I did not see you. So who is flying the aeroplane?', 'I do not move anything that breathes and I do not move anything that explodes. Everything else, we can talk.'],
  ingrid: ['Boots off, please. Then soup, then you may tell me your troubles.', 'If you came over the pass in that jacket, you need a drink and a talking to.'],
  tove: ['If you hear a bell, somebody is under the snow and I am already gone.', 'Weather is fine. That means nothing here. Ask me again in ten minutes.'],
};
const TALE: Record<string, string> = {
  noor: 'I flew rescue for eleven years. The night the Marigold went down I was up there with a searchlight for six hours. I found one lifeboat, upright, dry inside, with nobody in it. I put that in my report, because it is a strange thing to find. I turned round for fuel, and when I came back there was no lifeboat, and later there was no report. I stopped flying at night after that. I teach in the mornings now, so that somebody better than me will be up there next time.',
  piet: 'I wanted to be a pilot. My eyes said no. So I sat down at this desk for one summer, to be near them, and that was twenty-two years ago. My daughter flies the Highmoor plane now. I make the announcement every single time, even when it is only her and the post.',
  odalys: 'My mother mended tractors and I thought that was the saddest thing in the world. Then one day a crop duster came down in our field, and she had it flying again by dinner with a piece of a washing machine. The pilot cried. I have been chasing that feeling ever since. It is mostly invoices.',
  benny: 'I broke down here in the spring of a year I would rather not discuss. Rang my wife to come and get me. She said, "Benny, I think I will not." So I bought the place. The car is still round the back. It started first time the next morning.',
  dot: 'There was a mine. Four hundred men at breakfast, and I knew how every one of them liked his eggs. When it shut they left in about a week. I still open at five. My hands wake up whether there is anybody to cook for or not.',
  earl: 'I was a drummer. We had one song that people knew, and we played this motel in the parking lot, for beer. Woke up and the van had gone without me. I thought, they will be back. It is a good story for the first ten years. After that you start fixing the roof.',
  cass: 'I ran cargo for Ashworth, once, when I was nineteen. Boats, not planes. I signed for a load on the Marigold that was heavier than the paper said. I asked about it. A man gave me an envelope and told me I had good eyesight and should look after it. I have been out here ever since, with the envelope. I have never opened it, and I have never thrown it away.',
  ingrid: 'My husband went up to look at the weather and the weather kept him. That was a long time ago. People said, sell the lodge. But there is a lamp in the top window that you can see from the ridge. So I light it. Four walkers have come down by that lamp. It was never the one I lit it for, and it was always worth lighting.',
  tove: 'I got lost up there when I was nine. Two nights. The dog that found me was called Biscuit, and he was no good at it, he was looking for a sandwich. I have trained eleven dogs since. I give every one of them a sandwich.',
};

/** Everything north of the city that you can talk to, ride, buy or fly. */
export class FlyUI {
  private hud: HTMLElement;
  private sec = 0;
  private line = 0;
  private test: { t: number } | null = null;
  private seen = 0;
  private held: { id: PlaneId | null; at: StripId } | null = null;
  private shown = '';

  constructor(private ui: Host, private store: GameStore, private world: CityWorld, layer: HTMLElement) {
    this.hud = document.createElement('div');
    this.hud.className = 'fly-hud';
    this.hud.innerHTML = '<div class="ah"><i></i><b></b></div><div class="fd"><span data-k="spd"></span><span data-k="alt"></span><span data-k="hdg"></span><span data-k="fld"></span></div><div class="th"><i></i></div><p></p>';
    layer.append(this.hud);
    world.air.onEvent = (e) => this.event(e);
    world.air.onGate = (n) => { playSfx('bell'); if (n >= GATES.length) store.toast('Captain Haddad', 'That is all of them. Now bring us home: runway ahead, slow down, and land.', 'success'); };
    this.sync();
  }

  private bye(label = 'See you.'): Choice { return { label, pick: () => this.ui.showScene(null) }; }
  private say(speaker: string, text: string, choices: Choice[], html = ''): void { this.ui.showScene({ speaker, text, choices, html }); }

  /** Put the right aeroplane on the right apron. */
  private sync(): void {
    const f = this.store.fly, want = f.active && f.health > 0 ? `${f.active}@${f.at}${f.hired}` : '';
    if (this.test || this.world.air.flying || want === this.shown) return;
    this.shown = want;
    this.world.air.bring(want ? f.active : null, f.at, !f.hired);
  }

  interact(id: string, target?: string): boolean {
    if (id === 'far_talk' && target) { this.talk(target); return true; }
    if (id === 'stray') { this.steal(); return true; }
    if (id !== 'plane') return false;
    const w = this.world;
    if (w.air.flying) {
      if (w.usePlane() !== 'off') return true;
      const s = stripAt(w.playerAt().x, w.playerAt().z, 90);
      if (s && !this.test) this.store.planeAt(s.id);
      return true;
    }
    if (this.store.fly.licence !== 'real' && this.store.fly.licence !== 'fake' && w.air.mine?.own) { this.store.toast('No licence', 'Captain Haddad teaches at Averon Field. Or steal one, like an animal.', 'warning'); return true; }
    if (w.usePlane() === 'on') this.howTo();
    return true;
  }

  private howTo(): void { if (this.store.fly.landings < 3) this.store.toast('Controls', 'W and S for power. A and D to turn. Space pulls the nose up, Shift pushes it down. Reach flying speed, then hold Space. Let go of everything to fly level.', 'info'); }

  private steal(): void {
    const w = this.world;
    this.say('An aeroplane, with the key in it', 'It belongs to a dentist. There is a cushion on the seat and a photograph of a spaniel on the dashboard.', [
      { label: 'Take it.', danger: true, pick: () => {
        this.ui.showScene(null);
        const s = w.out.stray;
        s.taken = true;
        w.air.bring('finch', s, false);
        this.shown = 'stolen';
        w.crime.commit('plane', true);
        if (w.usePlane() === 'on') { this.howTo(); this.store.toast('Somebody is running', 'They are waving. It is not a friendly wave.', 'error'); }
      } },
      this.bye('Leave it.'),
    ]);
  }

  // ---------- People ----------
  private talk(id: string, text?: string): void {
    const p = FAR_PEOPLE.find((q) => q.id === id)!, st = this.store, f = st.fly, w = this.world;
    const again = (t: string): void => this.talk(id, t);
    const shop = (label: string, cost: number, body: Parameters<GameStore['treat']>[2], done: string): Choice => ({ label: `${label} (${money(cost)})`, pick: () => again(st.treat(cost, label, body) ? done : 'Not with what is in your pocket, I am afraid.') });
    const runs = AIR_RUNS.filter((r) => r.who.toLowerCase() === id).map((r): Choice => ({ label: `${r.name}: ${money(r.pay)}${r.dirty ? ' in dirty cash' : ''}. ${r.blurb}`, pick: () => {
      if (f.licence !== 'real' && f.licence !== 'fake') return again('You need a licence for that. Any licence. I am not going to hold it up to the light.');
      if (!f.active || f.health <= 0) return again('In what? Odalys at Averon Field will hire you something with wings.');
      if (!st.startAirRun(r.id)) return this.ui.showScene(null);
      again(r.dirty ? 'Good. Load it yourself. I have a back.' : 'Lovely. Load up and mind how you go.');
    } }));
    let own: Choice[] = [];
    if (id === 'noor') own = this.school(again);
    else if (id === 'piet') own = [{ label: 'Where can I go from here?', pick: () => this.travel('piet') }];
    else if (id === 'odalys') own = [{ label: 'Show me what you have.', pick: () => this.sales() }, ...(f.active && !f.hired && f.health < 100 ? [{ label: `Repair my aeroplane (${money(st.planeRepair())})`, pick: () => again(st.repairPlane() ? 'Done. I hit it with the good hammer.' : 'Bring money. Parts do not grow.') }] : [])];
    else if (id === 'benny') own = [shop('Coffee and a sandwich', 11, { hunger: 32, energy: 12 }, 'Made it this morning. This morning somewhere.'), { label: 'Anything I should know?', pick: () => again('County line is just up the road. City police turn round there, like it is lava. If they did not see which way you went after that, they stop looking.') }, { label: 'I need a ride.', pick: () => this.travel('benny') }];
    else if (id === 'dot') own = [shop('Eggs, toast and too much coffee', 14, { hunger: 55, energy: 18, mood: 4 }, 'Eat up. You are all elbows.'), shop('Cherry pie', 7, { hunger: 18, mood: 14 }, 'That is my mother\'s recipe. She was a terrible woman, but listen to that crust.'), { label: 'I need a ride out of town.', pick: () => this.travel('dot') }];
    else if (id === 'earl') own = [{ label: 'A room for the night ($55)', pick: () => { if (!st.treat(55, 'Sandman Motel', { energy: 80, mood: 8, health: 12 })) return again('Fifty-five dollars. The fan is included.'); st.clockTime = 8; this.ui.showScene(null); w.crime.layLow(); st.toast('Morning', w.crime.wanted.stars ? 'You slept badly.' : 'You paid cash and signed as nobody. By morning the police have stopped asking about your car.', 'success'); } }];
    else if (id === 'cass') own = [...(f.licence === 'none' || f.licence === 'course' || f.licence === 'theory' ? [{ label: `I hear you sell licences (${money(FAKE_PRICE)})`, pick: () => again(st.buyFakeLicence() ? 'There. You are now Captain D. Feathers. The tower checks now and then, so land politely.' : 'It is four thousand. The spelling is extra.') }] : []), { label: 'What does the city see from down there?', pick: () => again('Radar. Stay under ninety metres once you can see the airfield and you are a big bird. Go above it with my box on board and you are a news story.') }];
    else if (id === 'ingrid') own = [shop('Goat stew and dark bread', 19, { hunger: 60, mood: 8, health: 4 }, 'Slowly. The goat was not in a hurry either.'), { label: 'A bed under the eaves ($70)', pick: () => { if (!st.treat(70, 'The Hot Kettle', { energy: 85, mood: 16, health: 15 })) return again('Seventy. Breakfast is more or less included.'); st.clockTime = 7.5; this.ui.showScene(null); st.toast('Morning', 'Snow light on the ceiling, and somebody downstairs is arguing with a kettle.', 'success'); } }, { label: 'I need a way down.', pick: () => this.travel('ingrid') }];
    else if (id === 'tove') own = [{ label: 'Patch me up ($40)', pick: () => again(st.treat(40, 'Mountain rescue', { health: 45 }) ? 'There. You will have a scar and a story. Improve the story.' : 'Then hold it shut and drink water.') }];
    this.say(p.name, text ?? HELLO[id][this.line++ % HELLO[id].length], [...own, ...runs, ...(text === TALE[id] ? [] : [{ label: 'How did you end up here?', pick: () => again(TALE[id]) }]), this.bye()]);
  }

  private travel(from: string): void {
    const at = this.world.playerAt(), who = FAR_PEOPLE.find((p) => p.id === from)!;
    const go = (t: TripSpec): Choice => ({ label: `${t.name}, by ${t.by} (${money(t.fare)})`, pick: () => {
      if (this.world.crime.wanted.stars > 0) return this.say(who.name, 'I am going to pretend I have no seats left. You know why.', [this.bye()]);
      if (this.store.job) return this.say(who.name, 'Are you not in the middle of something?', [this.bye()]);
      if (!this.store.payFor(t.fare, t.name)) return this.ui.showScene(null);
      this.ui.showScene(null);
      this.world.travel(t.by === 'coach' ? 'THE COACH' : 'NOW BOARDING', t.x, t.z, () => { this.store.passTime(t.mins); this.store.toast(t.name, t.by === 'coach' ? 'Forty minutes of somebody else\'s music.' : 'A window seat, a biscuit, and the whole county underneath you.', 'info'); });
    } });
    this.say(who.name, 'Where to?', [...TRIPS.filter((t) => Math.hypot(t.x - at.x, t.z - at.z) > 300).map(go), this.bye('Nowhere yet.')]);
  }

  // ---------- Buying and hiring ----------
  private sales(note = 'Hire is fifteen minutes in the air or on the ground, I do not care which. Bend it and you pay for it.'): void {
    const st = this.store, f = st.fly;
    this.say('Odalys Reyes', note, [
      ...PLANES.flatMap((p): Choice[] => f.planes[p.id]
        ? [{ label: `${p.name}: yours. ${f.active === p.id && !f.hired ? `Waiting at ${STRIPS.find((s) => s.id === f.at)!.name}. Bring it here.` : 'Roll it out.'}`, pick: () => { st.usePlane(p.id); this.shown = '?'; this.sync(); this.sales(`The ${p.name} is on the apron, nose to the runway.`); } }]
        : [{ label: `Hire the ${p.name} for ${money(p.rent)}. ${p.blurb}`, pick: () => this.sales(st.hirePlane(p.id) ? (this.shown = '?', this.sync(), `The ${p.name} is on the apron. Fifteen minutes, starting now.`) : 'Licence and money. I need to see both.') },
           { label: `Buy the ${p.name} for ${money(p.price)}`, pick: () => this.sales(st.buyPlane(p.id) ? (this.shown = '?', this.sync(), `She is yours. Do not cry on the paintwork.`) : 'Come back with the money and I will put a bow on it.') }]),
      this.bye('Just looking.'),
    ]);
  }

  // ---------- Flying school ----------
  private school(again: (t: string) => void): Choice[] {
    const st = this.store, L = st.fly.licence;
    if (L === 'none' || L === 'fake') return [{ label: `Teach me to fly (${money(COURSE_PRICE)})`, pick: () => again(st.buyCourse() ? 'Good. Theory first: four questions. Then we fly, and I sit on my hands.' : `The course is ${money(COURSE_PRICE)}. It covers the fuel and my nerves.`) },
      ...(L === 'fake' ? [] : [{ label: 'What does it take?', pick: () => again('Pay for the course. Pass the theory, three out of four. Then fly with me: through the rings, back to the runway, and down in one piece. After that you may fly anything you can afford.') }])];
    if (L === 'course') return [{ label: 'I am ready for the theory test.', pick: () => this.exam(paper(), 0, 0) }];
    if (L === 'theory') return [{ label: 'I am ready for the test flight.', pick: () => this.startTest() }];
    return [{ label: 'Any advice for a new captain?', pick: () => again('Slow down before you think you need to. Aim at the numbers. If it looks wrong, go round. Nobody ever wrote a sad song about a second try.') }];
  }

  private exam(qs: Question[], i: number, right: number): void {
    if (i >= qs.length) {
      const ok = right >= PASS_MARK;
      if (ok) this.store.passTheory();
      return this.say('Captain Noor Haddad', ok ? `${right} out of ${qs.length}. You may now frighten me in person.` : `${right} out of ${qs.length}. Read the book again. It is a short book. Come back when you like, there is no charge for being stubborn.`, [...(ok ? [{ label: 'Test flight. Now.', pick: () => this.startTest() }] : []), this.bye('Later.')]);
    }
    const q = qs[i];
    this.say(`Theory, question ${i + 1} of ${qs.length}`, q.q, q.a.map((a, n) => ({ label: a, pick: () => this.say('Captain Noor Haddad', `${n === q.right ? 'Correct.' : 'No.'} ${q.why}`, [{ label: 'Next.', pick: () => this.exam(qs, i + 1, right + (n === q.right ? 1 : 0)) }]) })));
  }

  private startTest(): void {
    const w = this.world, s = STRIPS[0];
    if (w.crime.wanted.stars > 0) return this.say('Captain Noor Haddad', 'Not while there are blue lights behind you.', [this.bye()]);
    this.ui.showScene(null);
    this.held = { id: this.store.fly.active, at: this.store.fly.at };
    this.test = { t: TEST_SEC };
    w.air.bring('finch', { x: s.x0 + 24, z: s.z, yaw: Math.PI / 2 });
    w.air.gate = 0;
    w.usePlane();
    this.store.toast('Captain Haddad', 'Hold W for full power. At 80 km/h, hold Space and she will fly. Then through the orange rings, one after another.', 'info');
    this.howTo();
  }

  private endTest(ok: boolean, why: string): void {
    this.test = null;
    const w = this.world;
    if (w.air.flying) { w.air.mine!.f.v = 0; w.air.mine!.f.ground = true; w.usePlane(); }
    w.air.gate = -1;
    w.air.bring(null);
    w.teleportPlayer(372, -2325.5);
    this.shown = '?';
    this.held = null;
    if (ok) this.store.passTest();
    this.sync();
    this.say('Captain Noor Haddad', why, [{ label: ok ? 'Thank you, Captain.' : 'Again.', pick: () => (ok ? this.ui.showScene(null) : this.startTest()) }, ...(ok ? [] : [this.bye('Later.')])]);
  }

  // ---------- In the air ----------
  private event(e: NonNullable<FlightEvent>): void {
    const w = this.world, st = this.store;
    if (e.type === 'lift') { playSfx('whoosh'); return; }
    if (e.type === 'bounce') { playSfx('clang'); if (!this.test) st.wearPlane(5); return; }
    if (e.type === 'land') {
      playSfx('screech');
      const at = w.playerAt(), s = stripAt(at.x, at.z, 60);
      st.landed(e.sink, e.runway);
      st.toast(s ? s.name : 'Down', `${grade(e.sink, e.runway)} ${(e.sink).toFixed(1)} metres a second.`, e.sink < 3.6 ? 'success' : 'warning');
      if (this.test) return;
      if (s) st.planeAt(s.id);
      if (s?.id === 'averon' && st.fly.licence === 'fake' && Math.random() < 0.2) { st.loseFakeLicence(); w.crime.commit('tip', true); st.toast('Averon Tower', 'Captain Feathers, please stay with your aircraft. We have just met the real Captain Feathers.', 'error'); }
      return;
    }
    // Down, and not in the good way
    playSfx('crash');
    const why = e.type === 'ditch' ? 'You came down in the water.' : e.why;
    if (this.test) return this.endTest(false, `${why} Captain Haddad had the controls before you finished the sentence. "Everybody does that once," she says, a little pale.`);
    const taken = this.shown === 'stolen';
    w.bailOut();
    this.shown = taken ? '' : '?';
    if (!taken) st.wreckPlane();
    if (st.job && AIR_RUNS.some((r) => r.id === st.job!.id)) st.abandonJob();
    st.toast('Wrecked', `${why} You climbed out of what was left.`, 'error');
    if (st.takeHit(e.type === 'ditch' ? 18 : 42)) w.sendToClinic('fall');
    this.sync();
  }

  tick(dt: number): void {
    const w = this.world, st = this.store, m = w.air.mine, up = w.air.flying && !!m;
    this.hud.style.display = up ? 'block' : 'none';
    if (up) this.draw();
    if (this.test && up) {
      this.test.t -= dt;
      if (this.test.t <= 0) this.endTest(false, 'We are out of time, and nearly out of fuel. You fly nicely. You fly nicely in the wrong direction.');
      else if (w.air.gate >= GATES.length && m.f.ground && m.f.v < 4) this.endTest(true, `She lets out a long breath, and then she laughs. "Down in one piece. Best landing: ${grade(0.5, true)}" She signs a card and gives it to you. "Captain." It is the first time anybody has called you that.`);
    } else if (this.test) this.endTest(false, 'You climbed out. On a runway. We will try that again.');
    this.sec += dt;
    if (this.sec < 1) return;
    this.sec = 0;
    if (st.tickFly(up && !this.test) === 'over') { st.toast('Odalys Reyes', up ? 'Your hire is up. Every minute from now goes on the bill.' : 'Your hire is up. I have rolled it back into the shed.', 'warning'); this.shown = up ? this.shown : '?'; }
    this.sync();
    if (st.job?.id === 'air_crate' && st.job.legIdx === 1 && up && onRadar(m.f.z, m.f.y)) {
      if (++this.seen === 2) st.toast('Radar', 'You are too high. Get below 90 metres!', 'warning');
      if (this.seen === 8) { w.crime.commit('tip', true); st.toast('Averon Tower', 'Unknown aircraft with no flight plan. We have asked the police to meet you.', 'error'); }
    } else if (this.seen < 8 || st.job?.id !== 'air_crate') this.seen = 0;
  }

  private draw(): void {
    const w = this.world, f = w.air.mine!.f, p = planeSpec(w.air.mine!.id), q = (s: string): HTMLElement => this.hud.querySelector<HTMLElement>(s)!;
    const alt = Math.max(0, f.y - p.stand), deg = (Math.round((Math.PI - f.yaw) * 57.2958) % 360 + 360) % 360, s = fieldNear(f.x, f.z);
    q('.ah i').style.transform = `rotate(${(f.roll * 57.3).toFixed(1)}deg) translateY(${(f.pitch * 70).toFixed(1)}px)`;
    q('[data-k=spd]').innerHTML = `<b class="${f.v < p.stall * 1.12 && !f.ground ? 'bad' : ''}">${Math.round(f.v * 3.6)}</b> km/h`;
    q('[data-k=alt]').innerHTML = `<b>${Math.round(alt)}</b> m ${f.vy > 1.5 ? '▲' : f.vy < -1.5 ? '▼' : ''}`;
    q('[data-k=hdg]').innerHTML = `<b>${String(deg).padStart(3, '0')}</b>° ${['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8]}`;
    q('[data-k=fld]').innerHTML = `${s.name} <b>${(Math.hypot((s.x0 + s.x1) / 2 - f.x, s.z - f.z) / 1000).toFixed(1)}</b> km`;
    q('.th i').style.height = `${Math.round(f.thr * 100)}%`;
    const n = w.air.gate, g = GATES[n];
    let tip = f.stalled && !f.ground ? 'STALL. Nose down (Shift), power up (W)' : f.ground && f.v > p.stall ? 'Hold Space to take off' : '';
    if (!tip && this.test && g) {
      const d = Math.hypot(g.x - f.x, g.z - f.z), turn = Math.atan2(Math.sin(Math.atan2(g.x - f.x, g.z - f.z) - f.yaw), Math.cos(Math.atan2(g.x - f.x, g.z - f.z) - f.yaw));
      tip = `Ring ${n + 1} of ${GATES.length} · ${Math.round(d)} m · ${Math.abs(turn) < 0.2 ? 'straight ahead' : turn > 0 ? 'turn left (A)' : 'turn right (D)'}${g.y - f.y > 14 ? ' · climb' : f.y - g.y > 14 ? ' · descend' : ''}`;
    } else if (!tip && this.test) tip = 'Land on the runway and stop. Ease off the power early (S)';
    const el = q('p');
    if (el.textContent !== tip) el.textContent = tip;
    el.className = f.stalled && !f.ground ? 'bad' : '';
  }
}
