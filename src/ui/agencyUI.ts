import * as THREE from 'three';
import { ASSETS, ASSIGNMENTS, BANDS, GRADES, HUNT_AT, PAPERS, POWERS, WAVES, band, callOff, grade, inTheChair, shakeOff, tickAgency, type AgencySave, type Answer, type Assignment, type Power, type PowerId } from '../systems/agency';
import { playSfx } from '../systems/audio';
import { kerb, nearestRoad, pickCell } from '../systems/crime';
import { cases, seize } from '../systems/deep';
import type { GameStore } from '../systems/gameStore';
import { evidence } from '../systems/justice';
import { STOCKS } from '../systems/catalogs';
import type { CityWorld } from '../world/cityWorld';
import type { Gigs } from './gigs';
import type { SceneNode } from './justiceFlow';

interface Host { showScene: (n: SceneNode | null) => void; busy: () => boolean; redraw: () => void; close: () => void; readonly showing: string | null }
type Choice = SceneNode['choices'][number];
const usd = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const bar = (v: number, hex: string): string => `<u class="un-bar"><s style="width:${Math.max(0, Math.min(100, v))}%;background:${hex}"></s></u>`;
const MARK = 'The GSA';

/** The Global Secret Agency: what it is like to be looked at by them, and what it is like to do the looking. */
export class AgencyUI {
  private sec = 0;
  private pill: HTMLElement;
  private pilled = '';
  private follow = 70;
  private due = new Set<'car' | 'team'>();
  private asked = false;
  /** They have you. Nothing else happens until they have finished. */
  held = false;

  constructor(private ui: Host, private st: GameStore, private world: CityWorld, private gigs: Gigs, hud: HTMLElement) {
    this.pill = document.createElement('div');
    this.pill.className = 'gsa-hud';
    hud.appendChild(this.pill);
    st.under.onNotice = (up) => { if (up > 0) this.noticed(); };
    const h = world.hunters;
    h.onWave = (n) => { playSfx('car_shut'); st.toast(n === 1 ? `${MARK} is hunting you` : `Team ${n} of ${WAVES}`, n === 1 ? 'Black cars, no number plates, no sirens. Get out of their sight and stay out of it, or fight all three teams. Do not let them get hold of you.' : n >= WAVES ? 'This is everybody they have today.' : 'They have sent for more people.', 'error'); };
    h.onOver = (how) => { const a = this.a; shakeOff(a, how); st.crime.rep += how === 'beaten' ? 8 : 4; st.save(); st.toast(how === 'lost' ? 'They have lost you' : 'They have run out of people', how === 'lost' ? 'The cars slow down, and turn off, one by one, as if they had only ever been going to work.' : 'Three teams. Somebody, on a ninth floor somewhere, is going to have to write that down.', 'success'); };
    h.onTail = () => { this.a.eye = Math.max(0, this.a.eye - 4); world.say('Somebody in a grey suit', ['Oh. Is this not the way to the station?', 'I was only admiring the wall.', 'You are thinking of somebody else. So was I.'][Math.floor(Math.random() * 3)]); };
    world.crime.onTaken = () => this.taken();
  }
  private get a(): AgencySave { return this.st.under.agency; }
  private get dirtySide(): boolean { return this.st.crime.inside; }
  private say(speaker: string, text: string, choices: Choice[], html = ''): void { this.ui.showScene({ speaker, text, choices, html }); }
  private bye(label = 'Leave.', then?: () => void): Choice { return { label, pick: () => { this.ui.showScene(null); then?.(); } }; }
  private keep(): void { this.st.save(); this.st.emit(); }

  /** The first you know of it is a card in a drawer. */
  private noticed(): void {
    const b = band(this.a.eye);
    if (b === 1) this.st.toast('Somebody wrote your name on a card', `${MARK}, the Global Secret Agency. They are not the police. The police work for a city. Keep your head down and they will lose interest.`, 'warning');
    if (b === 2) this.st.toast(`${MARK} is watching you`, 'If somebody behind you stops when you stop, that is why. A little more of this and they will come for you.', 'warning');
  }

  // ---------------------------------------------------------------- Being looked at

  tick(dt: number): void {
    this.sec += dt;
    if (this.sec < 1) { return; }
    this.sec = 0;
    const st = this.st, w = this.world, a = this.a, m = w.getMinimapState(), h = w.hunters, out = !w.getInteriorInfo() && !w.isJailed() && !w.isBusy() && !m.afloat && !m.flying;
    if (this.held) return this.show();
    const wild = out && !this.ui.busy() && !w.crime.mission && !st.heistOn && !st.crime.custody && !st.law.bail;
    if ((w.isJailed() || st.crime.custody) && h.on) { h.stop(); a.hunt = 0; a.rest.lull = 120; }
    const ev = tickAgency(a, wild, st.under.cover);
    if (ev === 'hunt' || (a.hunt && !h.on && wild)) h.start();
    if (ev === 'quiet' && !a.inside) st.toast(`${MARK} has lost interest`, 'The card goes back in the drawer. The drawer is not locked, but it is a very long drawer.', 'info');
    if (ev === 'doubt') this.asked = true;
    if (this.asked && wild && !h.on && !w.crime.wanted.stars) { this.asked = false; this.bothAsk(); }
    if (wild && !h.busy && band(a.eye) >= 2 && !a.inside && --this.follow <= 0) { this.follow = 95 + Math.random() * 70; if (Math.random() < 0.6) h.tail(); else h.park(); }
    if (out) for (const d of [...this.due]) { this.due.delete(d); if (d === 'team') w.crime.hireGuards(360, true); else this.car(); }
    this.show();
    if (this.ui.showing === 'Agency' && a.jobs !== this.drawn) this.ui.redraw();
  }
  private drawn = 0;
  private show(): void {
    const a = this.a, h = this.world.hunters, b = band(a.eye), hot = h.on, quiet = this.held || this.ui.busy() || this.world.isBusy() || this.world.isJailed();
    const t = quiet || (!hot && b < 2) ? '' : hot ? `<b>${MARK} is hunting you</b><span>${h.seen ? 'They can see you' : 'Stay out of sight'} · team ${Math.max(1, h.wave)} of ${WAVES}</span><i><s style="width:${Math.round(h.coldness * 100)}%"></s></i>` : `<b>${MARK} is watching</b><i><s style="width:${Math.round((a.eye / HUNT_AT) * 100)}%"></s></i>`;
    if (t === this.pilled) return;
    this.pilled = t; this.pill.innerHTML = t; this.pill.className = `gsa-hud${t ? ' on' : ''}${hot ? ' hot' : ''}`;
  }

  // ---------------------------------------------------------------- The chair

  /** Somebody got hold of your sleeve, or you woke up in the back of a car. */
  taken(): void {
    if (this.held) return;
    const st = this.st, w = this.world, a = this.a;
    this.held = true;
    w.hunters.stop();
    this.ui.showScene(null); this.ui.close();
    st.life.health = Math.max(25, st.life.health);
    w.enterStage('interview', 'SOMEWHERE ELSE', () => {
      w.stageShot('detective');
      const n = cases(st.under.deep), lost = n ? seize(st.under.deep) : 0, know = a.thread.met;
      const pick = (how: Answer): void => {
        const o = inTheChair(a, how, st.crime.dirty);
        st.crime.dirty = Math.max(0, st.crime.dirty - o.cash); st.life.health = o.health;
        if (o.standing && this.dirtySide) st.under.addStanding(o.standing);
        st.save(); w.stageShot('wide');
        this.say(how === 'badge' ? 'A light, being switched off' : 'Somebody in a grey suit', o.text, [{ label: how === 'silent' ? 'Walk out.' : 'Go.', pick: () => this.release() }], `${o.cash ? `<div class="un-mood">They kept ${usd(o.cash)} in dirty cash.</div>` : ''}${lost ? `<div class="un-mood">They kept ${lost} case${lost > 1 ? 's' : ''}.</div>` : ''}${o.standing && this.dirtySide ? `<div class="un-gift">${o.standing > 0 ? '+' : ''}${o.standing} standing below</div>` : ''}`);
      };
      this.say('Somebody in a grey suit', a.taken ? '"Hello again," they say. It is the same chair. They have moved the lamp a little closer, and there is a cushion on the seat now, which is somehow worse.' : '"This is not an arrest," they say. "An arrest is a thing that gets written down." There is no window, no mirror and no clock. On the table is a very thin folder, and on the folder is your name, spelled correctly. "You have been busy. I would like you to tell me about it."', [
        { label: 'Say nothing at all.', pick: () => pick('silent') },
        { label: this.dirtySide ? 'Give them a name from below.' : 'Give them a name. Any name.', danger: true, pick: () => pick('name') },
        ...(know ? [{ label: 'Put the grey coin on the table.', pick: () => pick('badge') }] : [{ label: '"You could just ask me to work for you."', pick: () => pick('offer') }]),
      ], a.file.length ? `<div class="gsa-file">${a.file.slice(0, 4).map((l) => `<p>${l}</p>`).join('')}</div>` : '');
    });
  }
  private release(): void {
    const w = this.world, k = kerb(pickCell(['mall', 'station', 'market', 'stadium'], { x: 0, z: -300 }, 60, 700));
    this.ui.showScene(null);
    w.endStage(true, () => { this.held = false; this.st.emit(); }, 'A CAR PARK YOU KNOW', new THREE.Vector3(k.x, 0.32, k.z));
  }

  // ---------------------------------------------------------------- The ninth floor

  interact(kind: string, target: string): boolean {
    if (!target.startsWith('gs_')) return false;
    const k = target.slice(3);
    if (kind === 'talk') { ({ thorne: () => this.thorne(), records: () => this.records(), doors: () => this.doors(), listen: () => this.reed(), tea: () => this.tea() } as Record<string, () => void>)[k]?.(); return true; }
    if (kind !== 'spot') return false;
    ({ lift: () => this.world.beginExit(), map: () => this.map(), chair: () => this.chair(), garage: () => this.garage(), room: () => this.room(), stacks: () => this.records() } as Record<string, () => void>)[k]?.();
    return true;
  }
  private card(): string {
    const a = this.a, g = grade(a.merit), n = GRADES[g + 1];
    return `<div class="un-gift">${GRADES[g][1]}. ${a.credit} credit</div>${n ? `<div class="un-row">${bar(((a.merit - GRADES[g][0]) / (n[0] - GRADES[g][0])) * 100, '#7dffb0')}<small>${n[1]} in ${n[0] - a.merit}</small></div>` : ''}`;
  }
  private thorne(): void {
    const a = this.a, g = grade(a.merit), again = (): void => this.thorne();
    this.say('Thorne', ['"You found the lift," says Thorne. "Most people get as far as the fourth floor and give up. The fourth floor is a dentist." She does not smile. "It is a real dentist."', '"Sit down. No, not there, that is somebody\'s chair. We do not know whose. We do not move it."', '"They tell me you have been useful," says Thorne. "I said that it was early days."', '"You have a door now," says Thorne. "I would not get attached to it. I have had eleven."', '"Number Two," says Thorne, trying it out. "I trained you in a flat with one chair in it." She straightens your collar, and is at once sorry that she did.'][g], [
      { label: 'What do you need done?', pick: () => this.orders() },
      { label: 'What can I ask for?', pick: () => this.doors() },
      { label: 'What does this place actually do?', pick: () => this.say('Thorne', '"The police find out who did it. We find out who is going to, and we stand somewhere nearby. That is all. You would be amazed how many people do not do a thing, because there is somebody across the road reading a newspaper."', [{ label: 'And when that does not work?', pick: () => this.say('Thorne', '"Then there are the cars," says Thorne. She looks at the map for a while. "I do not enjoy the cars."', [{ label: 'Go on.', pick: again }]) }, { label: 'I see.', pick: again }]) },
      ...(this.dirtySide && !a.thread.notes.includes('soup') ? [{ label: 'You know about the people under the city.', pick: () => { a.thread.notes.push('soup'); a.doubt = Math.max(0, a.doubt - 15); this.st.save(); this.say('Thorne', 'She checks that the door is shut. She checks again. "I was nine," says Thorne. "There was a woman with a ladle. She did not ask me anything. She asked if I wanted more." She picks up a file, and it is upside down. "Every few years somebody proposes that we clear it out. Every few years I lose the proposal. I should not like that to be widely known."', [{ label: 'It will not be.', pick: again }]); } }] : []),
      this.bye('I will be about.')], this.card());
  }
  /** The next two things on the pile that you are allowed to see. */
  private offers(): Assignment[] { const a = this.a, g = grade(a.merit), l = ASSIGNMENTS.filter((q) => q.grade <= g); return [0, 1].map((i) => l[(a.jobs + i) % l.length]).filter((q, i, s) => s.indexOf(q) === i); }
  private orders(): void {
    const wait = Math.ceil(this.a.rest.job ?? 0);
    if (this.gigs.waiting) return this.say('Thorne', '"You already have something. One thing at a time is how we have lasted a hundred and four years."', [this.bye('Quite.')], `<div class="un-gift">${this.gigs.waiting.title}. It starts when you are back in the street.</div>`);
    if (wait) return this.say('Thorne', `"Nothing yet. Somebody has to be about to do something first." She looks at the clock. "Give it ${clock(wait)}."`, [{ label: 'Right.', pick: () => this.thorne() }]);
    this.say('Thorne', this.offers().map((q) => q.text).join(' <br><br>'), [...this.offers().map((q) => ({ label: `${q.title}. (${usd(q.pay)}, ${q.merit} credit)`, pick: () => { this.ui.showScene(null); this.take(q); } })), this.bye('Not today.')], this.card());
  }
  private take(q: Assignment): void {
    const a = this.a, st = this.st;
    this.gigs.queue({ id: `g_${q.id}`, title: q.title, kind: q.kind, from: 'Collect the briefcase', to: 'Leave it on the counter', thing: 'case', who: q.kind === 'guard' ? 'the accountant' : 'the person walking home', win: () => {
      const was = grade(a.merit);
      a.jobs++; a.merit += q.merit; a.credit += q.merit; a.rest.job = 100; a.eye = Math.max(0, a.eye - 10);
      if (this.dirtySide) a.doubt = Math.min(100, a.doubt + 5);
      st.gain(q.pay); this.keep();
      const g = grade(a.merit);
      st.toast(q.title, `Done. ${usd(q.pay)}, for "stationery". +${q.merit} credit.`, 'success');
      if (g > was) st.toast(GRADES[g][1], GRADES[g][2], 'success');
    }, lose: () => { a.jobs++; a.rest.job = 50; this.keep(); } });
    st.toast(q.title, this.world.getInteriorInfo() ? 'It starts when you are back in the street.' : 'Go.', 'info');
  }

  // ---------------------------------------------------------------- Doors: what you may ask for

  private cannot(p: Power): string {
    const a = this.a, st = this.st, wait = Math.ceil(a.rest[p.id] ?? 0);
    return grade(a.merit) < p.grade ? `For ${GRADES[p.grade][1]}` : a.on[p.id] ? `On now, ${clock(a.on[p.id])}` : wait ? `Not for ${clock(wait)}` : a.credit < p.cost ? `Needs ${p.cost} credit` : p.id === 'wipe' && !this.world.crime.wanted.stars ? 'Nobody is looking for you' : p.id === 'papers' && evidence(st.crime.case) <= 0 ? 'There is no evidence' : p.id === 'close' && this.a.eye < 5 ? 'There is nothing in it' : '';
  }
  private use(id: PowerId): boolean {
    const a = this.a, st = this.st, w = this.world, p = POWERS.find((q) => q.id === id)!, why = this.cannot(p);
    if (why) { st.toast(p.name, `${why}.`, 'info'); return false; }
    a.credit -= p.cost; a.rest[id] = p.rest;
    let say = p.text;
    if (p.sec && id !== 'team') a.on[id] = p.sec;
    if (id === 'car' || id === 'team') this.due.add(id);
    if (id === 'wipe') w.crime.clearHeat();
    if (id === 'listen') { const d = STOCKS[Math.floor(Math.random() * STOCKS.length)]; st.crime.tip = { ticker: d.ticker, left: 8 }; say = `"...so nobody buys any until Friday." Somebody at ${d.name} is about to have a very good week. Buy ${d.ticker} now, and do not keep it long.`; }
    if (id === 'close') { w.hunters.stop(); callOff(a, 0); a.file = []; }
    if (id === 'papers') st.crime.case.proof = {};
    playSfx('beep'); this.keep(); st.toast(p.name, say, 'success');
    return true;
  }
  /** At the kerb, engine warm, nobody in it. */
  private car(): void {
    const p = this.world.playerAt(), r = nearestRoad(p), ns = Math.abs(r.x - p.x) >= Math.abs(r.z - p.z), s = (ns ? p.x - r.x : p.z - r.z) >= 0 ? 1 : -1;
    this.world.leaveGetaway(ns ? r.x + 3.3 * s : p.x + 3, ns ? p.z + 3 : r.z + 3.3 * s, '#0b0c0f', 'a black car', ns ? 0 : Math.PI / 2);
  }
  private doors(): void {
    const g = grade(this.a.merit);
    this.say('Ilse Brandt', '"Sign here," says Ilse. "Not your name. Any name." She has a very large ring of keys, and none of them are for this building. "You ask. I write it down. It happens. We do not discuss how."', [
      ...POWERS.filter((p) => p.grade <= g).map((p) => { const why = this.cannot(p); return { label: `${p.name}. ${why || `${p.cost} credit`}`, pick: () => { if (why) return this.doors(); this.say('Ilse Brandt', p.text, [{ label: `Sign for it. (${p.cost} credit)`, pick: () => { this.ui.showScene(null); this.use(p.id); } }, { label: 'Something else.', pick: () => this.doors() }]); } }; }),
      this.bye('Nothing today.')], `${this.card()}<div class="un-mood">Anything you can ask for here you can also ask for from the GSA tab in your menu.</div>`);
  }
  private garage(): void {
    const p = POWERS.find((q) => q.id === 'car')!, why = this.cannot(p);
    this.say('The black car', 'It has no number, no make, and a very faint smell of peppermints. The keys are in it. The keys are always in it.', [{ label: why || `Have it brought round to the front. (${p.cost} credit)`, pick: () => { this.ui.showScene(null); if (!why) this.use('car'); } }, this.bye('Leave it where it is.')]);
  }

  // ---------------------------------------------------------------- Records, ears, tea, and an empty chair

  private records(): void {
    const a = this.a, g = grade(a.merit);
    this.say('Aldous Finch', '"It is all here," says Finch, "and none of it is true. It says so on the door." He has a pencil behind each ear, and is looking for a pencil.', [
      ...PAPERS.map((p) => ({ label: p.grade > g ? `${p.title.split(':')[0]}. For ${GRADES[p.grade][1]}` : `${p.title}${a.read.includes(p.id) ? ' (read)' : ''}`, pick: () => { if (p.grade > g) return this.records(); this.page(p.id, 0); } })),
      this.bye('Put it all back.')]);
  }
  private page(id: string, i: number): void {
    const p = PAPERS.find((q) => q.id === id)!, a = this.a, last = i >= p.text.length - 1;
    this.say(p.title, p.text[i], [{ label: last ? 'Close the file.' : 'Turn over.', pick: () => { if (!last) return this.page(id, i + 1); if (!a.read.includes(id)) { a.read.push(id); a.merit += 3; a.credit += 3; this.keep(); } this.records(); } }]);
  }
  private reed(): void {
    const a = this.a, g = grade(a.merit), left = ASSETS.filter((q) => !a.assets.includes(q.id));
    this.say('Reed', '"Shh," says Reed, one hand on the headphones. "He is about to tell her." A long pause. "He did not tell her." The headphones come off. "We have a few people out there, in other people\'s offices. They are not spies. Spies are what the other side has."', [
      ...left.map((q) => ({ label: `${q.name}. ${g < q.grade ? `For ${GRADES[q.grade][1]}` : `${q.cost} credit`}`, pick: () => this.say('Reed', `"${q.name}," says Reed. ${q.text}`, [{ label: g < q.grade ? 'Not for me, yet.' : a.credit < q.cost ? `Needs ${q.cost} credit.` : `Put them in place. (${q.cost} credit)`, pick: () => { if (g >= q.grade && a.credit >= q.cost) { a.credit -= q.cost; a.assets.push(q.id); this.keep(); playSfx('beep'); this.st.toast(q.name, q.text, 'success'); } this.reed(); } }, { label: 'Somebody else.', pick: () => this.reed() }]) })),
      this.bye('Leave them to it.')], `${this.card()}${a.assets.length ? `<div class="un-mood">In place: ${ASSETS.filter((q) => a.assets.includes(q.id)).map((q) => q.name.toLowerCase()).join(', ')}.</div>` : ''}`);
  }
  private tea(): void {
    this.say('Mrs Dunne', '"Sit down, love, you look like a photograph of yourself." There is a cup in your hand. It has two sugars in it. You have never told anybody how you take it.', [
      { label: 'Drink it.', pick: () => { this.st.socialAction({ mood: 9, energy: 16, hunger: 8, label: 'Tea' }); this.a.eye = Math.max(0, this.a.eye - (this.a.rest.tea ? 0 : 6)); this.a.rest.tea = 300; this.keep(); this.say('Mrs Dunne', '"I tidy the drawers, you know," says Mrs Dunne. "While they are at lunch. Sometimes a card falls behind the radiator. I am not as young as I was, I cannot bend."', [{ label: 'You are a treasure.', pick: () => this.tea() }, this.bye('Thank you.')]); } },
      { label: 'Have you ever met Number One?', pick: () => this.say('Mrs Dunne', '"I dust the chair," says Mrs Dunne. "It is a lovely chair. Nobody has ever complained."', [{ label: 'About the dusting?', pick: () => this.tea() }]) },
      this.bye('Back to work.')]);
  }
  private map(): void {
    const a = this.a, b = band(a.eye);
    this.say('The map', `The whole city, lit from underneath. Every light is somebody. ${b === 0 ? 'You look for yours for some time. There is a small dark patch, exactly where you are standing.' : 'You find yours at once. It is a little brighter than the ones around it.'}`, [{ label: 'Read your own file.', pick: () => this.say(BANDS[b][1], BANDS[b][2], [this.bye('Put it back.')], this.file()) }, this.bye('Step away.')], this.card());
  }
  private file(): string { const a = this.a; return `<div class="un-row">${bar(a.eye, a.eye >= HUNT_AT ? '#ff6a5a' : a.eye >= 50 ? '#ffb347' : '#8fd0ff')}<small>how interested they are</small></div>${a.file.length ? `<div class="gsa-file">${a.file.map((l) => `<p>${l}</p>`).join('')}</div>` : '<div class="un-mood">The page is blank. Somebody has drawn a duck on it.</div>'}`; }
  private room(): void { this.say('A room with one chair', this.a.taken ? 'You know this chair. You know which leg is shorter than the others. It looks smaller from this side of the glass.' : 'A table, a lamp and a chair. The chair is bolted to the floor, at a very slight angle, so that whoever sits in it always feels that they are about to slide off.', [this.bye('Turn the lamp off.')]); }
  private chair(): void {
    const top = grade(this.a.merit) >= 4;
    this.say('Number One\'s chair', top ? 'You sit in it. It is warm. After a while you notice that everybody in the building has started to speak a little more quietly, and you understand the whole thing, all hundred and four years of it, all at once.' : 'NUMBER ONE IS OUT, says the sign over it. The leather is warm. There is a cup of tea on the desk, and steam is coming off the tea.', [this.bye(top ? 'Get up again. Leave it warm.' : 'Do not sit in it.')]);
  }

  // ---------------------------------------------------------------- The evening they both ask

  private bothAsk(): void {
    const a = this.a, st = this.st, u = st.under, done = (side: NonNullable<AgencySave['side']>, text: string): void => { a.side = side; a.doubt = 0; this.keep(); this.say(side === 'gsa' ? 'Thorne' : side === 'below' ? 'Vesper' : 'Two people', text, [this.bye('Put the light out.')]); };
    this.say('Two envelopes', 'There are two under your door. One is blue, and typed. One is brown, and smells of soup. They were left within an hour of each other, by people who must have passed on the stairs. They both say the same thing: WE HAVE HEARD THAT YOU ALSO WORK FOR SOMEBODY ELSE.', [
      { label: 'Answer the blue one. I am yours.', pick: () => { a.merit += 60; a.credit += 40; u.addStanding(-30); done('gsa', '"Good," says Thorne. "I did not enjoy asking." Somebody below takes your name off a list, and puts it on a different one. They will still give you soup. They will be polite about it, which is worse.'); } },
      { label: 'Answer the brown one. I am yours.', pick: () => { u.addStanding(35); a.eye = Math.max(a.eye, 55); a.credit = Math.floor(a.credit / 2); done('below', '"We know, dear," says Vesper. "We only wanted you to say it." On the ninth floor somebody opens a drawer, takes out a card, and begins, with some regret, to write.'); } },
      { label: 'Answer both. The same words, in the same ink.', danger: true, pick: () => {
        if (u.tier >= 3 && grade(a.merit) >= 2) { u.addStanding(15); a.merit += 30; a.credit += 30; return done('both', 'I AM THE REASON YOU HAVE NOT HEARD FROM EACH OTHER. Nothing happens for two days. Then a jar of soup is left outside a brass plate downtown, and the next morning the jar is back at the top of the long stair. It has been washed.'); }
        a.eye = Math.max(a.eye, 80); a.rest = { ...a.rest }; delete a.rest.lull; u.addStanding(-12); done('both', 'It is a good answer. It would be a better one from somebody they were both a little more afraid of. By evening a black car has parked across the road, and a brown envelope has come back unopened.');
      } },
    ], '<div class="un-mood">To play both sides and live, you need a seat at the Long Table and a senior badge upstairs.</div>');
  }

  // ---------------------------------------------------------------- The panel

  /** What anybody can see, on the page about the law. */
  brief(): string {
    const a = this.a, b = band(a.eye);
    if (!b && !a.taken && !a.slipped && !a.inside) return '';
    return `<div class="uw-t">${MARK}: ${BANDS[b][1].toLowerCase()}</div><div class="uw-b">The Global Secret Agency. ${BANDS[b][2]} ${a.eye >= 25 ? 'It fades if you stay out of trouble.' : ''}</div>${this.file()}${a.taken || a.slipped ? `<div class="uw-b">Caught ${a.taken} time${a.taken === 1 ? '' : 's'}. Got away ${a.slipped} time${a.slipped === 1 ? '' : 's'}.</div>` : ''}`;
  }
  render(body: HTMLElement): void {
    const a = this.a, g = grade(a.merit), n = GRADES[g + 1];
    this.drawn = a.jobs;
    const row = (html: string, btns: [string, () => void, string?, boolean?][] = []): void => {
      const d = document.createElement('div'); d.className = 'card card-row'; d.innerHTML = `<div style="flex:1;min-width:230px">${html}</div>`;
      for (const [label, on, cls, off] of btns) { const b = document.createElement('button'); b.className = `btn ${cls ?? ''}`; b.textContent = label; b.disabled = !!off; b.onclick = () => { on(); if (this.ui.showing === 'Agency') this.ui.redraw(); }; d.appendChild(b); }
      body.appendChild(d);
    };
    const t = (x: string, y: string, k = ''): string => `<div class="uw-t">${x}</div><div class="uw-b">${y}</div>${k ? `<div class="uw-k">${k}</div>` : ''}`;
    if (!a.inside) { row(t('No callers', 'There is nothing here. There never was.')); return; }
    row(`<div style="font-size:15px;font-weight:800">${GRADES[g][1]} · ${a.credit} credit</div><div class="uw-b">${GRADES[g][2]}</div>${n ? `<div class="un-row">${bar(((a.merit - GRADES[g][0]) / (n[0] - GRADES[g][0])) * 100, '#7dffb0')}<small>${n[1]} in ${n[0] - a.merit}</small></div>` : ''}${this.dirtySide && !a.side ? `<div class="un-row">${bar(a.doubt, '#ff9a8a')}<small>how sure both sides are that you have two of them</small></div>` : ''}`);
    row(`<div class="uw-t">Your own file: ${BANDS[band(a.eye)][1].toLowerCase()}</div>${this.file()}`);
    const wait = Math.ceil(a.rest.job ?? 0), err = this.gigs.waiting ? 'You already have one' : wait ? `In ${clock(wait)}` : '';
    if (this.gigs.waiting) row(t(this.gigs.waiting.title, 'It starts when you are back in the street.'), [['Leave it', () => { this.gigs.waiting = null; }, 'danger']]);
    else if (this.world.crime.mission) row(t(`On a job: ${this.world.crime.mission.title}`, ''), [['Walk away', () => this.world.crime.fail('You walked away.'), 'danger']]);
    for (const q of this.offers()) row(t(q.title, q.text, `${usd(q.pay)} and ${q.merit} credit`), [[err || 'Take it', () => { const no = this.gigs.cannot(); if (no) { this.st.toast('Not now', no, 'warning'); return; } this.take(q); this.ui.close(); }, '', !!err || !!this.world.crime.mission]]);
    for (const p of POWERS) { const why = this.cannot(p); row(t(p.name, p.text), [[why || `Ask (${p.cost} credit)`, () => { this.use(p.id); }, 'gold', !!why]]); }
    for (const q of ASSETS) { const has = a.assets.includes(q.id); row(t(q.name, q.text), [[has ? 'In place' : g < q.grade ? `For ${GRADES[q.grade][1]}` : `In person, with Reed (${q.cost} credit)`, () => {}, '', true]]); }
  }
}
