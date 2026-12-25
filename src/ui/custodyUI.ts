import { playSfx } from '../systems/audio';
import {
  BOARD_MIN, BREAKS, COUNT_IN, DOORS, NEW_NAME, PAROLE_PASS, boardDue, boardScore,
  type BoardAnswer, type BreakDef, type LawEvent,
} from '../systems/custody';
import type { GameStore } from '../systems/gameStore';
import { newPlan, type HeistSim, type Plan } from '../systems/heist';
import { PROOFS, arguable, chargeList, evidence, type Proof } from '../systems/justice';
import { claim, claimWord } from '../systems/defence';
import { GREYWATER } from '../systems/outlands';
import { angleOf, fill, monthsWord, nameOf, weigh } from '../systems/trial';
import { ALLIES, LAWYERS, LAWYER_IDS, allyName, lawyerOf, take } from '../systems/lawyer';
import { KIND_WORD } from '../systems/trialLines';
import { courtTime, inDays } from '../systems/prison';
import type { CityWorld } from '../world/cityWorld';
import type { MissionHud } from '../world/crimeWorld';
import type { SceneHost, SceneNode } from './justiceFlow';

interface Host extends SceneHost { closePanels: () => void; redraw: () => void }
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const money = (n: number): string => `$${Math.round(n).toLocaleString()}`;

/** Life between the arrest and the end of the sentence: bail, the cell, the parole board, and the other way out. */
export class CustodyUI {
  private marked = false;
  constructor(private ui: Host, private store: GameStore, private world: CityWorld, private court: { trialDay: () => void; takeOffer: () => void; active: boolean }) {}

  private get law() { return this.store.law; }
  private get left(): number { return this.store.life.jailSec ?? 0; }
  /** Court is sitting, and it is your turn. */
  get doors(): boolean { const b = this.law.bail; return !!b && b.due <= DOORS; }

  // ---------- The panel ----------
  /** Whoever else is interested in you. */
  brief: () => string = () => '';
  render(body: HTMLElement): void {
    this.page(body);
    const t = this.brief();
    if (t) { const e = document.createElement('div'); e.className = 'card'; e.innerHTML = t; body.append(e); }
  }
  private page(body: HTMLElement): void {
    const st = this.store, l = this.law, b = l.bail, c = st.crime.case;
    const root = document.createElement('div');
    root.className = 'law';
    body.append(root);
    const make = (cls: string, html = '', parent: HTMLElement = root): HTMLElement => { const e = document.createElement('div'); e.className = cls; e.innerHTML = html; parent.append(e); return e; };
    const row = (title: string, text: string, label: string, on: (() => void) | null, gold = false): void => {
      const r = make('law-row', `<div><b>${title}</b><span>${text}</span></div>`), q = document.createElement('button');
      q.className = `btn ${gold ? 'gold' : 'dark'}`; q.textContent = label; q.disabled = !on;
      q.onclick = () => { playSfx('click'); on?.(); this.ui.redraw(); };
      r.append(q);
    };
    const strength = (): void => {
      const e = Math.round(b ? b.iv.evidence : evidence(c));
      make('law-case', `<h4>${chargeList(c)}</h4><div class="law-bar"><i><b class="${e > 60 ? 'bad' : e > 38 ? 'mid' : ''}" style="width:${e}%"></b></i><span>${e > 60 ? 'Strong case' : e > 38 ? 'Could go either way' : 'Thin case'}</span></div><p>${(Object.keys(c.proof) as Proof[]).map((p) => PROOFS[p].label).join(', ') || 'No evidence on file'}</p>`);
      if (!arguable(c)) return;
      const n = st.life.arrests ?? 0;
      make('scales', `<b>Who started it: ${claimWord(claim(c.fight!, { arrests: n })).toLowerCase()}</b><ul>${weigh(c.fight!, n).map((q) => `<li class="${q.by > 0 ? 'for' : 'against'}">${q.text}</li>`).join('')}</ul>`);
    };

    /** Your lawyer, what they have been doing, and everybody who is going to stand in that box. */
    const theCase = (): void => {
      const d = l.docket;
      if (!d) return;
      const w = lawyerOf(d), prep = b ?? d.prep, rich = st.state.cash + st.state.bankBalance;
      make('law-head', `<h4>${w.name} is defending you</h4><p>${w.blurb} They do the work: finding people, reading everything, and asking the questions on the day. ${d.months ? `It has been ${monthsWord(d.months)} by the next date.` : ''}${d.saga ? ' It is turning into one of the long ones.' : ''}</p>`);
      for (const id of LAWYER_IDS) if (LAWYERS[id].skill > w.skill) row(`Change to ${LAWYERS[id].name}`, LAWYERS[id].blurb, money(LAWYERS[id].fee), LAWYERS[id].fee > rich ? null : () => { if (st.payFor(LAWYERS[id].fee, LAWYERS[id].name)) { take(d, id); st.save(); } });
      if (d.log?.length) make('law-trail', [...d.log].slice(-6).reverse().map((t) => `<li><b>${t.m ? monthsWord(t.m).replace(/^a/, 'A') : 'Day one'}</b>${t.text}</li>`).join(''));
      if (d.offer) row('The prosecutor\'s offer', `Plead guilty, and it is ${inDays(courtTime(d.offer.sec))} and ${money(d.offer.fine)}. No trial.`, 'Take it', this.world.isBusy() || this.world.crime.wanted.stars > 0 ? null : () => { this.ui.closePanels(); this.court.takeOffer(); });
      const mine = d.mine ?? [];
      make('law-head', `<h4>On your side</h4>${mine.length ? '' : `<p>Nobody yet. ${w.name} is looking.</p>`}`);
      if (mine.length) make('law-who mine', mine.map((q) => `<li><b>${allyName(q)}</b> <em>${ALLIES[q.id].role}${q.done ? (q.ok ? ', and it went well' : ', and it did not go well') : ''}</em></li>`).join(''));
      const todo = d.list.filter((q) => !q.done);
      make('law-head', `<h4>Against you: ${todo.length} still to come</h4>`);
      make('law-who', todo.map((q) => `<li><b>${nameOf(q)}</b> <em>${KIND_WORD[q.kind]}</em>${prep.investigator ? q.pts.filter((p) => p.weak).map((p) => `<p>${fill(angleOf(q, p).weak[p.i][3], c, d.months)}</p>`).join('') : ''}</li>`).join(''));
      if (c.proof.witness) row('Have a word with the witness', `Vesper knows somebody. ${w.name} must never hear about it. If it gets out, ${b ? 'your bail is gone and ' : ''}the case gets worse.`, prep.leaned ? 'Done' : money(1500), prep.leaned || !st.crime.contact ? null : () => {
        if (st.prepareCase('witness') === 'caught') { this.ui.closePanels(); if (b) this.world.crime.commit('warrant', true); }
      });
    };
    if (this.left > 0) {
      if (l.remand) {
        make('law-top', `<b>${clock(this.left)}</b><span>until they take you up to court</span>`);
        make('law-note', 'You have not been found guilty of anything. You are waiting, and all of it counts.');
        strength();
        theCase();
      } else {
        make('law-top', `<b>${inDays(this.left)}</b><span>left to serve in ${st.life.prison?.black ? 'Blackmere' : 'Greywater'}</span>`);
        make('law-note', l.heard ? 'The parole board has seen you.' : l.full >= BOARD_MIN ? `The parole board sits half way, with ${inDays(l.full / 2)} left. They like people who ${l.worked ? 'work, and you have' : 'turn up for work when the bell goes'}.` : 'Too short for the parole board to bother with.');
      }
      make('law-head', `<h4>The other way out</h4><p>Get out and you are a fugitive until you buy a new name. ${l.remand ? 'Get caught and it is a longer wait, in the block.' : 'Get caught and it is two more days, in the block, or Blackmere if you make a habit of it.'} Anything police took from you is on the shelves in the evidence room.</p>`);
      for (const k of BREAKS) {
        const no = k.id === 'shim' ? (st.bag.items.shim ? '' : 'No shim') : !st.crime.contact ? 'You do not know anybody' : st.crime.rep < k.rep ? `Needs ${k.rep} respect` : '';
        row(`${k.name} <em>${k.who}</em>`, k.text, no || (k.price ? money(k.price) : 'Go'), no ? null : () => this.go(k));
      }
      return;
    }
    if (b) {
      make('law-top', `<b>${clock(b.due)}</b><span>${this.doors ? 'Court is sitting. Go to the police station' : `until court. Doors open at ${clock(DOORS)}`}</span>`);
      strength();
      make('law-note', [`${b.amount ? `${money(b.amount)} bail${b.bond ? ', put up by Dusty Bonds' : ', yours again once you turn up'}` : 'Released on your word'}.`, b.curfew ? 'Indoors 23:00 to 05:00.' : '', b.unarmed ? 'No weapon in your hands outdoors.' : ''].filter(Boolean).join(' '));
      theCase();
      return;
    }
    if (l.docket) {
      make('law-top', '<b>Wanted</b><span>You did not turn up to court, and they have not forgotten</span>');
      strength();
      make('law-note', 'The case carries on as soon as they find you. The jury will be told that you ran.');
      return;
    }
    if (l.fugitive) {
      make('law-top', '<b>Wanted</b><span>You walked out of a cell. People will recognise you, less often in a mask</span>');
      strength();
      make('law-note', `Silas sells new names for ${money(NEW_NAME)}, down in the Undercroft. The rest of your sentence (${inDays(l.owed)}) is still waiting for you if they catch you first.`);
      return;
    }
    if (l.parole > 0) make('law-top', `<b>${clock(l.parole)}</b><span>left on licence. Get arrested and you serve the rest</span>`);
    else make('law-top', '<b>Nothing</b><span>You are not due in court</span>');
    if (evidence(c) > 0) { strength(); make('law-note', c.probe > 0 ? 'Detectives are asking questions. Trails go cold if you stay out of trouble.' : 'This is what police could use if they picked you up today.'); }
    if (l.theirs?.length) { make('law-head', '<h4>People arrested for attacking you</h4>'); make('law-who', l.theirs.map((a) => `<li><b>${a.name[0].toUpperCase()}${a.name.slice(1)}</b> <em>in court in ${clock(a.due)}</em></li>`).join('')); }
    make('law-note', `Arrested ${st.life.arrests ?? 0} times. Missed court ${l.missed} times. Walked out ${l.escapes} times.`);
  }

  // ---------- Every second ----------
  second(now: { hour: number }): void {
    const st = this.store, w = this.world, l = this.law;
    if (l.docket?.wait && !this.court.active) for (const n of st.tickWait()) { playSfx(n.tone === 'warning' ? 'gavel' : 'bell'); st.toast(n.title, n.text, n.tone); }
    if (this.left > 0) {
      if (boardDue(l, this.left) && !this.ui.busy() && !w.isBusy() && w.isJailed()) this.board();
      return;
    }
    const evs = st.tickLaw({ inside: !!w.getInteriorInfo(), armed: !!w.guns.gun, masked: st.wearing('mask'), hour: now.hour, wanted: w.crime.wanted.stars > 0, held: this.court.active || !!st.crime.custody || w.heist.mode !== null || w.isBusy() });
    for (const e of evs) this.on(e);
    const p = this.doors && w.crime.wanted.stars === 0 && !w.getInteriorInfo();
    if (p !== this.marked) { this.marked = p; const at = w.stationDoor(); w.setObjective(p ? { x: at.x, z: at.z, label: 'Crown Court' } : null); }
  }

  private on(e: LawEvent): void {
    const st = this.store, w = this.world;
    if (e === 'doors') { playSfx('gavel'); st.toast('Court is sitting', `You have ${clock(DOORS)} to get to the police station. Miss it and you lose your bail.`, 'warning'); }
    else if (e === 'warn') st.toast('Bail conditions', this.law.bail!.unarmed && w.guns.gun ? 'You promised not to carry. Put it away.' : 'You promised to be indoors by now. Get inside.', 'warning');
    else if (e === 'missed') { st.breakBail('You did not turn up.'); w.crime.commit('warrant', true); }
    else if (e === 'breached') { st.breakBail('You broke the conditions.'); w.crime.commit('warrant', true); }
    else if (e === 'count') { playSfx('siren'); st.toast('One short', 'They have counted heads at Greywater. Everybody is looking for you now.', 'error'); w.crime.commit('warrant', true);
      w.say('Police radio', 'Greywater here. We have counted twice and we are one short. No, we have looked under the bed. That is how we know.'); }
    else if (e === 'spotted') { st.toast('Recognised', 'Somebody knows your face from the news.', 'error'); w.crime.commit('warrant', true); }
    else if (e === 'licence') st.toast('Licence over', 'You have served the last of it. Nobody is waiting for you to slip.', 'success');
  }

  /** At the station door. */
  interact(id: string): boolean {
    if (id !== 'court') return false;
    this.court.trialDay();
    return true;
  }

  hud(): MissionHud | null {
    const b = this.law.bail, w = this.world;
    if (!b || w.heist.mode || this.court.active || w.getInteriorInfo()) return null;
    const at = w.stationDoor(), p = w.playerAt(), dx = at.x - p.x, dz = at.z - p.z;
    return { title: 'On bail', label: this.doors ? 'Get to court' : 'Due in court', dist: this.doors ? Math.hypot(dx, dz) : 0, dx, dz, time: b.due, hold: 0, hint: this.doors ? '' : 'Press L to see what your lawyer has found' };
  }

  // ---------- Parole ----------
  private board(): void {
    const st = this.store, l = this.law, said: BoardAnswer[] = [];
    l.heard = true;
    const say = (text: string, choices: SceneNode['choices']): void => this.ui.showScene({ speaker: 'Parole board', text, choices });
    const end = (): void => {
      const ok = boardScore(l, st.crime.busts, said) >= PAROLE_PASS;
      playSfx('gavel');
      say(ok ? 'We are prepared to take a chance on you. You will serve the rest outside, on licence. Do not make us regret it.' : 'We are not satisfied. You will serve the rest of it in here.', [{ label: ok ? 'Thank you.' : 'Right.', pick: () => {
        this.ui.showScene(null);
        if (ok) { st.grantParole(); this.world.releaseFromJail(); }
      } }]);
    };
    const pick = (a: BoardAnswer, next: () => void) => () => { said.push(a); next(); };
    const second = (): void => say('And if we let you out this afternoon, what happens tomorrow morning?', [
      { label: 'I have people on the payroll. I go back to work.', pick: pick('plan', end) },
      { label: 'I start by apologising to some people.', pick: pick('sorry', end) },
      { label: 'Whatever I like.', danger: true, pick: pick('system', end) },
    ]);
    say(`Sit down. You have served half of your sentence${l.worked ? ', and the workshop speaks well of you' : ''}. Tell us how you ended up here.`, [
      { label: 'I hurt people, and I have thought about it every night.', pick: pick('sorry', second) },
      { label: 'I got lazy and took a short cut. I have a better plan now.', pick: pick('plan', second) },
      { label: 'The police had it in for me.', danger: true, pick: pick('system', second) },
    ]);
  }

  // ---------- Out ----------
  private go(k: BreakDef): void {
    const st = this.store, w = this.world;
    if (w.isBusy() || !w.isJailed() || this.left < 5) return;
    if (k.id === 'shim' ? !st.takeItem('shim') : !st.payDirty(k.price)) return;
    const plan: Plan = { ...newPlan('prison'), approach: k.id === 'wall' ? 'loud' : 'quiet', crew: k.id === 'van' ? { hacker: 'pip', driver: 'skid' } : k.id === 'wall' ? { muscle: 'bricks', driver: 'skid' } : {} };
    this.ui.closePanels();
    st.startBreak(k.id === 'wall');
    w.enterBreak(plan, () => st.toast(k.name, k.id === 'wall'
      ? 'The doors are open and so is the argument. The gun is yours. Any way out will do.'
      : 'Open the cell door, then stay low. The laundry is at the far end of the block, on the right. Q from behind knocks a guard out.', 'info'));
  }

  /** Reached a door to the street. */
  out(by: 'front' | 'side', sim: HeistSim): void {
    const st = this.store, w = this.world, loud = sim.alarm, mine = sim.loot.some((l) => l.kind === 'locker' && l.taken), car = !!sim.plan.crew.driver;
    if (car) w.parkGetaway(GREYWATER.gate.x + 14, GREYWATER.gate.z + 5, 'Skid\'s car');
    w.leaveHeist('prison', by, () => {
      st.escaped(mine, sim.haul, loud ? 0 : COUNT_IN);
      st.toast(loud ? 'Out!' : 'Out, and nobody knows', `${loud ? 'Every car in the city is on its way.' : 'They count heads in about a minute. Be a long way off by then.'}${car ? ' Skid left a car just along the road.' : ''}`, loud ? 'warning' : 'success');
      if (loud) w.crime.commit('warrant', true);
    });
  }

  caught(): void {
    this.world.heist.end();
    this.store.recaught();
    this.store.toast('Back inside', 'That is two more days, somewhere quieter. The other prisoners were impressed, briefly.', 'error');
    this.world.sendToJail();
  }
}
