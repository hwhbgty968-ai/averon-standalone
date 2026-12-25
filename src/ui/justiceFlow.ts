import { DAY, courtTime, holdFor } from '../systems/prison';
import { playSfx } from '../systems/audio';
import type { GameStore } from '../systems/gameStore';
import { answer, arguable, chargeList, dropFight, evidence, isKilling, isSerious, newInterview, sentence, soften, verdictOf, type Interview } from '../systems/justice';
import { claim, claimWord, plain, proven, provoked, type First } from '../systems/defence';
import { ANSWERS, COURT_IN, NEXT_IN, bondFee, openHearing, promise, rule, type Hearing, type Promise_, type Ruling } from '../systems/custody';
import { ROW_DAYS, newRow, worst } from '../systems/inside';
import { an, being } from '../systems/people';
import { seasonOf, yearOf } from '../systems/seasons';
import {
  STRIKES, adjourn, angleOf, ask, candidates, closing, credit, expert, eyes, faces, fightQuestions, fill, friend, replyFight, grill, grilling, mend, monthsOf, monthsWord, nameOf, noteKind, object, openDocket, pointsWrong, plead, sawStart, bruises, past, weigh,
  press, questions, reopen, retrial, say, seat, setTheory, sighting, testify, theirStrike, trap, trapOf, turns, upset, votes, who,
  type Docket, type Grilling, type Leg, type Point, type Question, type Witness,
} from '../systems/trial';
import {
  ASKED, BRUISES, CLOSINGS, FIGHT_ASKED, FIGHT_HEARD, LESSER, NOT_THROWN, PAST_BAD, PAST_GOOD, SAW_IT, SAW_YOU, SELF_DIRECTION, STARTED, THROWN_OUT, CRACKS, DIRECTIONS, EVENTS, FAMILY, FEARS, FRIEND, HEARD, HOLDS, JURORS, KIND_WORD, LET_OFF, MEMORY_EXPERT, MENDS, NOTES, OBJECTIONS, OPENINGS, PLEAS, POINTS, REMARKS, SIGHTING, SLIPS, THEORIES, VOWS, VOW_BACK, WRONG,
  type Closing2, type Objection, type Plea2, type Theory,
} from '../systems/trialLines';
import type { CityWorld } from '../world/cityWorld';

export interface SceneNode { speaker: string; text: string; choices: { label: string; danger?: boolean; pick: () => void }[]; html?: string; /** Say it in your own words. */ input?: { hint: string; send: (text: string) => void } }
export interface SceneHost { showScene: (n: SceneNode | null) => void; busy: () => boolean }

const DET = 'Detective Okafor';
const JUDGE = 'Judge Whitmore';
const PROS = 'Prosecutor Lang';
const YOU = 'Ms. Reyes (your lawyer)';
const LAWYER_FEE = 900;
const EXPERT_FEE = 1500;
const usd = (n: number): string => `$${Math.round(n).toLocaleString()}`;
const mix = <T>(l: T[]): T[] => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
/** One day inside stands for two years of the sentence. */
const term = (sec: number): string => { const n = Math.max(0, Math.round(sec / DAY)); return `${n * 2} years (${n} day${n === 1 ? '' : 's'} in the game)`; };
const count = (n: number, one: string, many: string): string => `${n || 'None'} ${n === 1 ? one : many}`;

/** From the back of a police car to the verdict: questioning, bail, the long wait, and a trial with people in it. */
export class JusticeFlow {
  private iv!: Interview;
  private plan: Question[] = [];
  active = false;

  constructor(private ui: SceneHost, private store: GameStore, private world: CityWorld) {}

  private get file() { return this.store.crime.case; }
  private get d(): Docket { return this.store.law.docket!; }
  private get mem(): string[] { return (this.store.law.said ??= []); }
  private line<T>(tag: string, list: readonly T[]): T { return say(this.mem, tag, list); }
  private put(t: string): string { return fill(t, this.file, this.store.law.docket?.months ?? 0); }
  private say(speaker: string, text: string, choices: SceneNode['choices'], html = ''): void {
    this.ui.showScene({ speaker, text, choices, html });
  }
  private on(speaker: string, text: string, then: () => void, html = '', label = 'Continue'): void { this.say(speaker, text, [{ label, pick: then }], html); }
  private tag(t: string): string { return `<div class="jm-tag">${t}</div>`; }

  // ---------- Who started it ----------
  /** The fight, if self-defence would answer the worst thing on the sheet. */
  private get fight() { return arguable(this.file) ? this.file.fight! : null; }
  private get arrests(): number { return this.store.life.arrests ?? 0; }
  /** Everything for you and against you, in one list. */
  private scales(max = 12): string {
    const f = this.fight;
    if (!f) return '';
    const l = weigh(f, this.arrests), k = claim(f, { arrests: this.arrests });
    return `<div class="scales"><b>${claimWord(k)}</b><ul>${l.slice(0, max).map((q) => `<li class="${q.by > 0 ? 'for' : 'against'}">${q.text}</li>`).join('')}</ul></div>`;
  }
  /** Okafor has one question that comes before all the others. */
  private began(then: () => void): void {
    const f = this.fight;
    if (!f) return then();
    this.world.stageShot('detective');
    const tell = (t: First | 'silent') => (): void => {
      f.told = t;
      const sure = proven(f), k = claim(f, { arrests: this.arrests }), honest = t === f.first || (t !== 'you' && f.first !== 'you'), who = f.seen[0] !== undefined ? being(f.seen[0]).name : 'a person who lives across the road';
      const go = (tag: string, list: readonly string[], shot: 'detective' | 'you' = 'detective'): void => { this.world.stageShot(shot); this.on(DET, this.line(`began.${tag}`, list).replace('{who}', who).replace('{n}', f.saw === 1 ? 'somebody' : f.saw ? `${f.saw} people` : f.cop ? 'one of my own officers' : 'a camera'), then, `${this.scales()}${this.meter()}`); };
      if (t === 'silent') return go('quiet', STARTED.quiet, 'you');
      const list = fightQuestions(f, this.mem), more = (n = 0): void => this.aboutFight(list, n);
      then = () => more();
      if (t === 'you') { answer(this.iv, this.file, 'any', 'truth'); return go('honest', STARTED.honest); }
      if (!honest && sure) { this.iv.caught++; this.iv.trust = Math.max(0, this.iv.trust - 14); this.iv.evidence = Math.min(100, this.iv.evidence + 5); return go('caught', STARTED.caught); }
      this.iv.trust = Math.min(100, this.iv.trust + (honest ? 8 : 0));
      if (honest && plain(f, k)) {
        dropFight(this.file);
        this.world.stageShot('wide');
        const rest = Object.keys(this.file.charges).length > 0;
        this.iv.evidence = Math.min(this.iv.evidence, evidence(this.file));
        this.store.toast('Self-defence', rest ? 'The fight has been dropped. The rest of it has not.' : 'No charges. They hit you first, and people said so.', 'success');
        return this.on(DET, this.line('began.dropped', STARTED.dropped).replace('{who}', who), () => (rest ? then() : this.free(true)), '', rest ? 'And the rest?' : 'Walk out.');
      }
      go(sure ? 'backed' : 'alone', sure ? STARTED.backed : STARTED.alone);
    };
    this.say(DET, STARTED.ask, [
      { label: `"${STARTED.them}"`, pick: tell('them') },
      { label: `"${STARTED.near}"`, pick: tell('near') },
      { label: `"${STARTED.you}" (Own up)`, pick: tell('you') },
      { label: STARTED.silent, pick: tell('silent') },
    ], `${this.tag(proven(f) ? 'Somebody, or something, saw how it began. He knows what they said.' : 'Nobody saw how it began. He only has you to ask.')}${this.meter()}`);
  }
  /** You were there, and you have said so. From now on it is all about what sort of fight it was. */
  private aboutFight(list: number[], n: number): void {
    const f = this.fight, q = FIGHT_ASKED[list[n]];
    if (!f || !q) return this.plea();
    this.world.stageShot('detective');
    const on = (straight: boolean) => (): void => {
      const r = replyFight(this.iv, f, list[n], straight);
      this.world.stageShot(r === 'caught' ? 'detective' : 'you');
      this.on(DET, r === 'caught' || r === 'believed' ? this.line(`heard.${r}`, HEARD[r]) : this.line(`fheard.${r}`, FIGHT_HEARD[r]), () => this.aboutFight(list, n + 1), this.meter());
    };
    this.say(DET, q.ask, [
      { label: `"${q.straight}" (The truth)`, pick: on(true) },
      { label: `"${q.dodge}" (Not the truth)`, pick: on(false) },
      { label: 'Say nothing.', pick: () => this.on(DET, this.line('heard.silent', HEARD.silent), () => this.aboutFight(list, n + 1), this.meter()) },
      { label: `Lawyer. Now. ($${LAWYER_FEE})`, pick: () => this.callLawyer() },
    ], `${this.tag(`About the fight: ${n + 1} of ${list.length}`)}${this.meter()}`);
  }
  /** Without a lawyer, the person standing up is you. */
  private self(t: string): string { return this.d.lawyer ? t : t.replace(/Ms\. Reyes (read|sit)s/g, 'You $1').replace(/asks Ms\. Reyes/g, 'you ask').replace('" she says.', '" you say.'); }
  /** On a small charge there is no detective. You say it to the judge, and the judge says yes or no. */
  private itWasThem(): void {
    const f = this.fight!, k = claim(f, { arrests: this.arrests });
    f.told ??= f.first === 'you' ? 'them' : f.first;
    this.world.stageShot('judge');
    if (plain(f, k)) {
      playSfx('gavel');
      dropFight(this.file);
      if (!Object.keys(this.file.charges).length) return this.on(JUDGE, this.line('thrown', THROWN_OUT), () => this.free(true), '', 'Walk out.');
      return this.on(JUDGE, `"That part of it is dismissed. They hit you first, and people saw. It leaves ${chargeList(this.file).toLowerCase()}, and nobody made you do that."`, () => this.plead(), '');
    }
    plead(this.d, f, this.arrests);
    this.on(JUDGE, this.line('notthrown', NOT_THROWN), () => this.hearing(), this.scales());
  }

  // ---------- Being asked in ----------
  /** Detectives have a file on you. Go in now, or make them come and get you. */
  summons(): void {
    if (this.active) return;
    playSfx('siren');
    this.active = true;
    this.say(DET, `This is Detective Okafor, AVERON Homicide. Your name keeps coming up in an investigation: ${chargeList(this.file).toLowerCase()}. I would like you to come in and talk.`, [
      { label: 'I will come in now.', pick: () => { this.active = false; this.arrest(true); } },
      { label: 'Come and find me.', danger: true, pick: () => {
        this.active = false;
        this.ui.showScene(null);
        this.world.crime.commit('warrant', true);
      } },
      { label: `Send my lawyer first ($${LAWYER_FEE}). Buys some time.`, pick: () => {
        if (!this.store.payFor(LAWYER_FEE, 'Lawyer')) return;
        this.file.probe = 150;
        this.active = false;
        this.ui.showScene(null);
        this.store.toast('Ms. Reyes', 'I have stalled them for a couple of minutes. Trails go cold, so use the time.', 'info');
      } },
    ]);
  }

  // ---------- Something small ----------
  /** The next morning, in front of a judge with a long list and a cold. */
  appearance(reason: string, stars: number): void {
    if (this.active) return;
    const c = this.file, law = this.store.law;
    if (reason === 'drink driving') { c.charges.drink = Math.min(4, (c.charges.drink ?? 0) + 1); c.proof.officer = Math.max(c.proof.officer ?? 0, 0.8); }
    if (!Object.keys(c.charges).length) { c.charges.evading = 1; c.proof.officer = Math.max(c.proof.officer ?? 0, 0.7); }
    if (law.docket || law.bail || law.fugitive || isSerious(c)) return this.arrest();
    law.docket = openDocket(c, newInterview(c), this.mem, { minor: true, hold: { reason, stars } });
    this.enter('THE NEXT MORNING', () => this.plead());
  }
  private enter(title: string, then: () => void): void {
    this.active = true;
    this.store.crime.custody = true;
    this.store.save();
    this.ui.showScene(null);
    this.world.enterStage('court', title, then);
  }
  private days(less: number): number { const h = this.d.hold!; return Math.max(1, holdFor(h.stars, this.store.life.tipsy >= 70, h.reason === 'chase') / DAY - less); }
  private plead(): void {
    const n = this.days(1), more = this.days(0);
    playSfx('gavel');
    this.world.stageShot('judge');
    this.say(JUDGE, `"Next. ${chargeList(this.file)}." Some pages are turned. "It is nine in the morning and there are eleven people waiting behind you, so I will ask you once. How do you plead?"`, [
      { label: `Guilty. (${n} day${n === 1 ? '' : 's'} in Greywater, and it is over)`, pick: () => this.settle(1) },
      ...(this.fight ? [{ label: 'Not guilty. It was self-defence.', pick: () => this.itWasThem() }] : []),
      { label: 'Not guilty. I would like bail, please.', pick: () => this.hearing() },
      ...(this.d.lawyer ? [] : [{ label: `Can I ring my lawyer first? ($${LAWYER_FEE})`, pick: () => { if (this.hire()) this.plead(); } }]),
    ], `${this.tag(`Lose, and it is ${more} days. Win, and you go home.`)}${this.scales()}`);
  }
  private hire(): boolean {
    if (!this.store.payFor(LAWYER_FEE, 'Lawyer')) return false;
    this.d.lawyer = this.d.iv.lawyer = true;
    this.d.guilt -= 5;
    return true;
  }
  private settle(less: number): void {
    const h = this.d.hold ?? { reason: 'chase', stars: 1 };
    this.active = false;
    this.ui.showScene(null);
    this.world.endStage(false);
    this.store.arrest(h.reason, h.stars, less);
    this.world.sendToJail();
  }

  // ---------- Interrogation ----------
  arrest(voluntary = false): void {
    if (this.active) return;
    const law = this.store.law;
    if (law.docket?.minor && isSerious(this.file)) { this.store.breakBail('You were arrested again, for something a great deal worse.'); delete law.docket; } // forget the parking
    if (law.docket) return this.back();
    this.store.breakBail('You were arrested again while out on bail.');
    this.active = true;
    this.store.crime.custody = true;
    this.store.save();
    this.ui.showScene(null);
    this.world.enterStage('interview', voluntary ? 'POLICE HEADQUARTERS' : 'ARRESTED', () => {
      this.iv = newInterview(this.file);
      if (voluntary) this.iv.trust += 12;
      this.plan = questions(this.file, this.mem);
      this.say(DET, `Interview room two, recording. You are here about: ${chargeList(this.file) || 'recent events'}. You can answer, you can say nothing, or you can ask for a lawyer. What you say will be read out in court.`, [
        { label: 'Let us get this over with.', pick: () => this.began(() => this.ask(0)) },
        { label: `I want my lawyer ($${LAWYER_FEE}). The questions stop here.`, pick: () => this.callLawyer() },
      ], this.meter());
    });
  }

  private meter(e = Math.round(this.iv.evidence)): string {
    return `<div class="jm"><span>Case against you</span><i><b style="width:${e}%;background:${e > 60 ? '#ff5a4a' : e > 38 ? '#ffb347' : '#5ad18a'}"></b></i><span>${e > 60 ? 'Strong' : e > 38 ? 'Could go either way' : 'Thin'}</span></div>`;
  }

  private callLawyer(): void {
    if (!this.store.payFor(LAWYER_FEE, 'Lawyer')) return;
    this.iv.lawyer = true;
    this.world.stageShot('wide');
    this.on(YOU, 'My client has nothing more to say. You can put it to a jury, Detective.', () => this.plea(), this.meter());
  }

  private ask(i: number): void {
    const q = this.plan[i];
    if (!q) return this.plea();
    const [, text, truth, lie] = ASKED[q.i], strong = q.topic !== 'any' && (this.file.proof[q.topic] ?? 0) > 0.8;
    this.world.stageShot('detective');
    this.say(DET, this.put(text), [
      { label: `"${truth}" (Own up)`, pick: () => this.reply(i, 'truth') },
      { label: `"${lie}" (Deny it${strong ? '. They look very sure of this one' : ''})`, pick: () => this.reply(i, 'lie') },
      { label: 'Say nothing.', pick: () => this.reply(i, 'silent') },
      { label: `Lawyer. Now. ($${LAWYER_FEE})`, pick: () => this.callLawyer() },
    ], `${this.tag(`Question ${i + 1} of ${this.plan.length}`)}${this.meter()}`);
  }

  private reply(i: number, a: 'truth' | 'lie' | 'silent'): void {
    const r = answer(this.iv, this.file, this.plan[i].topic, a);
    this.world.stageShot(r === 'caught' ? 'detective' : 'you');
    this.on(DET, this.line(`heard.${r}`, HEARD[r]), () => this.ask(i + 1), this.meter());
  }

  // ---------- Plea ----------
  private plea(): void {
    this.world.stageShot('wide');
    const deal = sentence(this.file, this.iv.trust, true);
    this.say(DET, `The prosecutor has an offer. Plead guilty today and it is ${term(courtTime(deal.sec))} and a ${usd(deal.fine)} fine. Or ask for bail, wait for a trial, and see what twelve strangers think of you.`, [
      { label: 'Take the deal.', pick: () => this.convict(deal.sec, deal.fine, 'Plea accepted') },
      { label: 'I will see you in court.', pick: () => {
        this.store.law.docket = openDocket(this.file, this.iv, this.mem);
        this.store.save();
        this.ui.showScene(null);
        this.world.enterStage('court', 'BAIL HEARING', () => this.hearing());
      } },
    ], this.meter());
  }

  // ---------- Bail ----------
  /** Out until the trial, or not. You can ask more than once. */
  private hearing(again = false): void {
    const st = this.store, d = this.d;
    playSfx('gavel');
    this.world.callWitness(null);
    this.world.stageShot('judge');
    const h = openHearing(this.file, { arrests: st.life.arrests ?? 0, missed: st.law.missed, escapes: st.law.escapes, home: Object.values(st.state.housing.ownedHomes).some(Boolean), firms: Object.keys(st.state.businesses).length, trust: d.trust, lawyer: d.lawyer, asked: d.refused });
    if (st.law.fugitive) return this.on(JUDGE, 'You walked out of a prison. I am not going to be the judge who lets you do it again. Bail is refused, and please do not ask me twice.', () => this.held(), this.odds({ ...h, risk: 100 }), 'Yes, your honour.');
    this.say(JUDGE, again ? `"You are asking me to look at bail again. Very well. It has been ${monthsWord(d.months)}, and I have an open mind and a cup of tea." The prosecutor is already standing up.`
      : `Before we set a date, there is the matter of where the defendant spends the time until then. The charge is ${chargeList(this.file).toLowerCase()}. Does the prosecution object to bail?`, [
      { label: 'Listen.', pick: () => this.worry(h, 0, []) },
      ...(d.lawyer ? [] : [{ label: `Ask Ms. Reyes to speak for me ($${LAWYER_FEE})`, pick: () => { if (this.hire()) this.hearing(again); } }]),
    ], this.odds(h));
  }
  private odds(h: Hearing): string {
    const n = Math.max(4, Math.min(100, h.risk));
    return `<div class="jm"><span>How much of a risk you look</span><i><b style="width:${n}%;background:${n >= 78 ? '#ff5a4a' : h.risk >= 16 ? '#ffb347' : '#5ad18a'}"></b></i><span>${n >= 78 ? 'Staying in' : h.risk >= 16 ? 'Bail, at a price' : 'Free to go'}</span></div>`;
  }
  private worry(h: Hearing, i: number, said: Promise_[]): void {
    const w = h.worries[i];
    if (!w) return this.ruling(h);
    this.world.stageShot('prosecutor');
    const can = (Object.keys(VOWS) as Promise_[]).filter((p) => !said.includes(p) && (p !== 'away' || w === 'meddle' || !!this.file.proof.witness));
    this.say(PROS, this.line(`fear.${w}`, FEARS[w]), can.map((p) => ({ label: `${VOWS[p]}.`, danger: p === 'insist', pick: () => {
      const r = promise(h, w, p);
      this.world.stageShot(r === 'good' ? 'judge' : 'you');
      this.on(JUDGE, this.line(`vow.${r}`, VOW_BACK[r]), () => this.worry(h, i + 1, ANSWERS[w] === p || p === 'curfew' || p === 'unarmed' ? [...said, p] : said), this.odds(h));
    } })), `<div class="obj"></div>${this.tag(`Worry ${i + 1} of ${h.worries.length}. Answer the thing they are afraid of.`)}${this.odds(h)}`);
  }
  private ruling(h: Hearing): void {
    const st = this.store, r: Ruling = rule(h, this.file, st.state.cash + st.state.bankBalance);
    playSfx('gavel');
    this.world.stageShot('judge');
    if (r.kind === 'refused') return this.say(JUDGE, 'I am not prepared to take the chance. Bail is refused. You will wait for your trial inside, and every year you wait will come off whatever is at the end of it. You may ask me again.', [{ label: 'Go down with the officers.', danger: true, pick: () => this.held() }], this.odds(h));
    const go = (bond: boolean) => (): void => { if (!st.grantBail(r, h, this.d.iv, bond)) return; playSfx('coin'); this.wait(); };
    const stay = { label: this.d.minor ? 'No. Hear it now, please.' : 'I will wait inside.', pick: () => this.held() };
    const terms = [h.curfew ? 'indoors from eleven until five' : '', h.unarmed ? 'no weapons' : ''].filter(Boolean).join(', ');
    if (r.kind === 'free') return this.say(JUDGE, `Bail is granted, and I am not going to ask for money. You may go on your own word${terms ? `: ${terms}` : ''}. Be back here when you are called, or I will send somebody.`, [{ label: 'Thank you, your honour.', pick: go(false) }, stay]);
    this.say(JUDGE, `Bail is granted. I set it at ${usd(r.amount)}${terms ? `, on these terms: ${terms}` : ''}. Turn up every time and you get it back at the end. Do not, and you will not.`, [
      { label: `Pay it myself (${usd(r.amount)}, returned when the case is over)`, pick: go(false) },
      { label: `Call Dusty Bonds (${usd(bondFee(r.amount))}, not returned)`, pick: go(true) },
      stay,
    ]);
  }
  /** No bail, or no money for it. */
  private held(): void { this.d.refused++; if (this.d.minor) { this.d.step = 'call'; this.sitting(); } else this.wait(); }

  /** Arrested again before it was over. */
  private back(): void {
    this.store.breakBail('You were arrested again while out on bail.');
    reopen(this.d, this.file, this.mem);
    this.enter('BACK BEFORE THE JUDGE', () => {
      this.world.stageShot('judge');
      this.on(JUDGE, `"I let you walk out of this room," says the judge, "and look at you." The list is longer now: ${chargeList(this.file).toLowerCase()}. "The jury is going to hear about this as well."`, () => this.hearing(true));
    });
  }

  // ---------- The wait ----------
  /** Not today. Months go by, and sometimes years. */
  private wait(): void {
    const d = this.d, st = this.store, out = !!st.law.bail;
    if (d.step === 'bail' || d.step === 'plea') d.step = d.minor ? 'call' : 'jury';
    const first = d.sit === 0, legs = adjourn(d, isKilling(this.file), this.mem), n = monthsOf(legs);
    if (!out) d.held += n;
    st.passMonths(n);
    if (out) st.extendBail(first ? COURT_IN : NEXT_IN); else st.save();
    this.waiting(legs);
  }
  private waiting(legs: Leg[]): void {
    const d = this.d, st = this.store, out = !!st.law.bail, n = monthsOf(legs), day = st.life.day ?? 0, now = `${seasonOf(day).name}, year ${yearOf(day)}`;
    this.world.callWitness(null);
    this.world.stageShot(out ? 'you' : 'wide');
    const html = legs.length ? `<ol class="wait">${legs.map((l) => `<li><b>${monthsWord(l.m)}</b><span>${l.text}</span></li>`).join('')}<li class="now"><b>${now}</b><span>${d.sit ? 'Everybody is told to come back.' : d.minor ? 'Your name is on the list at last.' : 'The trial has a date, and this time they seem to mean it.'}</span></li></ol>` : '';
    const text = !legs.length ? (out ? 'You are out again. Try to stay that way until they call you.' : 'You will wait where you are.')
      : `${n >= 24 ? 'It takes years.' : n >= 10 ? 'It takes a very long time.' : 'It takes months.'} ${out ? 'You wait for it at home, and your businesses tick over without you having to think about them.' : 'You wait for it in a cell in Greywater. All of it will count towards any sentence.'}`;
    const go = { label: legs.length ? 'Go to court now.' : 'I am ready now.', pick: () => { st.crime.custody = true; st.save(); this.ui.showScene(null); this.world.stagePass(`${legs.length ? `${monthsWord(n)} later` : now}`.toUpperCase(), () => this.sitting()); } };
    if (out) return this.say('The wait', text, [
      { label: `Live your life until then. (${Math.round((st.law.bail!.due) / 60)} minutes, and you can get your case ready with L)`, pick: () => { this.active = false; this.ui.showScene(null); this.world.endStage(true, undefined, now.toUpperCase()); } },
      go,
    ], html);
    this.say('The wait', text, [
      go,
      ...(legs.length && !st.law.fugitive && d.refused < 4 ? [{ label: 'Ask the judge for bail again.', pick: () => this.world.stagePass('BAIL REVIEW', () => this.hearing(true)) }] : []),
      ...(d.prep.investigator ? [] : [{ label: 'Hire an investigator from in here ($1,200)', pick: () => { st.prepareCase('investigator'); this.waiting(legs); } }]),
      ...(d.prep.motion ? [] : [{ label: 'Have Ms. Reyes try to get something thrown out ($800)', pick: () => { st.prepareCase('motion'); this.waiting(legs); } }]),
    ], html);
  }

  /** The date has come round, and you turned up. */
  trialDay(): void {
    const law = this.store.law, b = law.bail;
    if (this.active || !b) return;
    if (!law.docket) { // on bail from before cases had more than one day in them
      law.docket = openDocket(this.file, b.iv, this.mem);
      Object.assign(law.docket, { step: 'jury', prep: { investigator: b.investigator, motion: b.motion, leaned: b.leaned } });
    }
    this.enter('AVERON CROWN COURT', () => this.sitting());
  }
  /** The game was closed half way through. Everybody is still in their seats. */
  resume(): void {
    const d = this.store.law.docket;
    if (!d) return this.arrest();
    if (this.active) return;
    this.enter('AVERON CROWN COURT', () => (d.step === 'plea' ? this.plead() : d.step === 'bail' ? this.hearing() : this.sitting()));
  }

  // ---------- In court ----------
  private where(): string {
    const d = this.d;
    return `${d.months ? `${monthsWord(d.months).replace(/^a/, 'A')} since the arrest` : 'The day after the arrest'}. ${d.minor ? 'One judge, no jury' : `Day ${d.sit} of the trial`}.`;
  }
  private looks(): string {
    const d = this.d, f = faces(d);
    if (d.minor) return `<div class="jm"><span>The judge</span><span>${f[0] === 'g' ? 'does not believe you' : f[0] === 'n' ? 'has doubts about this' : 'is giving nothing away'}</span></div>`;
    const g = f.filter((q) => q === 'g').length, n = f.filter((q) => q === 'n').length;
    return `<div class="jury">${f.map((q) => `<i class="${q}"></i>`).join('')}</div>${this.tag(`${count(g, 'looks', 'look')} sure you did it. ${count(n, 'has', 'have')} doubts. ${12 - g - n ? `${12 - g - n} you cannot read.` : ''}`)}`;
  }
  private sitting(): void {
    const d = this.d, first = d.sit === 0;
    d.sit++;
    this.store.save();
    playSfx('gavel');
    this.world.stageShot('judge');
    const text = d.minor ? `"${chargeList(this.file)}. There is no jury for this one, there is only me, and I would like to be finished by lunch. Let us hear from them."`
      : first ? `All rise. The city of AVERON against the defendant, charged with ${chargeList(this.file).toLowerCase()}. Ten of the twelve jurors must agree to convict.${d.tries > 1 ? ' We have all been here before, and I will thank you not to mention it to them.' : ''}`
        : this.line('again', ['"Good morning. Is everybody here who ought to be here?" Twelve people nod. They look older than last time.', '"Where were we?" The clerk tells the judge where we were. It takes some time.', '"Sit down, please. For the record, one of the jury has got married since we last met. The court is very pleased for them. Carry on."', '"I have read my notes from last time," says the judge, "and I could not read my writing. So let us all pay attention."']);
    const later = sentence(this.file, d.trust, true), sec = later.sec * (1 + 0.14 * (d.sit - 1));
    this.say(JUDGE, text, [
      { label: 'Begin.', pick: () => this.next() },
      ...(d.lawyer ? [] : [{ label: `Hire Ms. Reyes to defend me ($${LAWYER_FEE})`, pick: () => { if (this.hire()) { d.sit--; this.sitting(); } } }]),
      ...(d.minor ? [] : [{ label: 'I would like to change my plea.', danger: true, pick: () => this.say(PROS, `The prosecutor thinks about it for exactly as long as it takes to sit down again. "${term(courtTime(sec))}, and a ${usd(later.fine)} fine. ${credit(d) ? `The ${monthsWord(d.held)} you have waited inside will come off it. ` : ''}It was a better offer before."`, [
        { label: 'Plead guilty.', danger: true, pick: () => this.convict(sec, later.fine, 'Pleaded guilty') },
        { label: 'No. Carry on.', pick: () => this.next() },
      ]) }]),
    ], `${this.tag(this.where())}${first && !d.minor ? '' : this.looks()}`);
  }

  private next(): void {
    const d = this.d;
    this.store.save();
    if (d.step === 'jury') return this.choose(candidates(this.mem), 0, STRIKES, []);
    if (d.step === 'open') return this.opening();
    if (d.step === 'defence') return this.defence();
    if (d.step === 'close') return this.closing();
    if (d.n >= d.list.length) { d.step = 'defence'; return this.rests(); }
    if (d.breaks.includes(d.n)) {
      d.breaks = d.breaks.filter((b) => b !== d.n);
      this.world.callWitness(null);
      this.world.stageShot('judge');
      playSfx('gavel');
      return this.on(JUDGE, this.line('recess', ['"We will stop there for today. I am told there is a problem with the next date, and I am told it is not a small problem."', '"That is quite enough for one day. The jury may go home. Do not talk to anybody about this. That includes your husband, juror four."', '"I am going to stop there, because the next witness is in another country and the one after that is in the bath."', '"The court will rise. We will carry on when somebody can tell me when that is."']), () => this.wait(), this.looks(), 'Stand up while the judge leaves.');
    }
    const e = upset(d, this.file, this.mem);
    if (!e) return this.call(d.list[d.n]);
    this.store.save();
    if (e === 'alarm') playSfx('siren');
    this.world.stageShot(e === 'shout' || e === 'tears' || e === 'alarm' ? 'gallery' : e === 'hidden' || e === 'late' ? 'judge' : 'jury');
    this.on('In the courtroom', EVENTS[e], () => this.call(d.list[d.n]), this.looks());
  }

  /** Six of the twelve get asked a question. You can send three of them home. */
  private choose(list: number[], i: number, left: number, kept: { i: number; lean: number }[]): void {
    const j = JURORS[list[i]], d = this.d;
    if (!j) {
      const gone = theirStrike(d, kept);
      d.step = 'open';
      this.world.stageShot('prosecutor');
      return this.on(PROS, gone ? 'The prosecutor looks along the row and sends one of them home as well. It was the one who smiled at you.' : 'The prosecutor looks along the row for a long time. "The prosecution is happy with this jury." You wonder what you have missed.', () => this.next(), this.tag('Twelve people. They will be here for as long as this takes.'));
    }
    this.world.stageShot('jury');
    const on = (keep: boolean) => (): void => { seat(d, i, keep ? j.lean : 0); if (keep) kept.push({ i, lean: j.lean }); this.choose(list, i + 1, left - (keep ? 0 : 1), kept); };
    this.say(`Juror number ${i + 1}`, `"Is there any reason you should not be on this jury?" ${j.says}`, [
      { label: 'Keep them.', pick: on(true) },
      ...(left ? [{ label: `Send them home. (You can do this ${left} more time${left === 1 ? '' : 's'})`, pick: on(false) }] : []),
    ], this.tag(`Choosing the jury: ${i + 1} of ${list.length}. You want people who will ask for proof.`));
  }

  private opening(): void {
    const d = this.d;
    this.world.stageShot('prosecutor');
    this.on(PROS, this.line('opening', OPENINGS), () => {
      this.world.stageShot('you');
      this.say(d.lawyer ? YOU : JUDGE, d.lawyer ? '"They will hear one thing from us and it had better be the same thing all the way through. What are we telling them?"' : '"And what does the defence say?"', (Object.keys(THEORIES) as Theory[]).filter((t) => t !== 'defence' || this.fight).sort((a, b) => (b === 'defence' ? 1 : 0) - (a === 'defence' ? 1 : 0)).map((t) => ({ label: `${THEORIES[t].label}.`, pick: () => {
        if (t === 'defence') plead(d, this.fight!, this.arrests); else setTheory(d, t);
        d.step = 'call';
        this.world.stageShot('jury');
        this.on('The defence', THEORIES[t].says, () => this.next(), this.looks());
      } })), this.scales());
    });
  }

  // ---------- Witnesses ----------
  private call(w: Witness): void {
    const d = this.d, b = who(w), name = nameOf(w), n = `Witness ${d.n + 1} of ${d.list.length}: ${KIND_WORD[w.kind]}`;
    if (w.gone) {
      this.world.callWitness(null);
      this.world.stageShot('prosecutor');
      testify(d, w);
      return this.on(PROS, `The statement of ${name} is read out in a flat voice, by somebody who was not there. ${w.pts.slice(0, 2).map((p) => `"${this.put(this.says(w, p))}"`).join(' ')}`, () => this.done(w), `${this.tag(n)}${this.looks()}`);
    }
    this.world.callWitness({ seed: w.seed, kind: w.kind });
    this.world.witnessPose('swear');
    this.world.stageShot('witness');
    const intro = w.kind === 'eye' ? `"The prosecution calls ${name}." ${b.first} is ${an(b.job)}, ${b.words[0]} and ${b.words[1]}${this.line('walkin', [', and has not been in a courtroom before.', ', and has put on a good coat for this.', ', and does not look at you on the way past.', ', and trips on the step up, and says sorry to the step.', ', and has been sitting in a corridor since eight this morning.', ', and looks straight at you all the way across the room.', '. It takes them a while to work out where to stand.', ', and is holding a bus ticket very tightly.'])}` : w.kind === 'detective' ? '"The prosecution calls Detective Okafor." He has worn a different tie for it.' : `"The prosecution calls ${name}." ${w.kind === 'officer' ? 'The uniform has been ironed for this.' : `This is ${an(KIND_WORD[w.kind])}, with a folder.`}`;
    this.on(PROS, `${intro} "I promise to tell the truth."`, () => {
      this.world.witnessPose('calm');
      this.world.stageShot('close');
      this.on(name, w.pts.slice(0, 2).map((p) => `"${this.put(this.says(w, p))}"`).join(' '), () => this.rest(w, n), this.tag(`${n}. Listen for the weak spot.`));
    }, this.tag(n));
  }
  private says(w: Witness, p: Point): string { const a = angleOf(w, p); return (p.weak ? a.weak : a.sound)[p.i][0]; }
  private rest(w: Witness, n: string): void {
    const d = this.d, slip = w.slip ? SLIPS[w.slip[0]][w.slip[1]] : null, more = w.pts.slice(2).map((p) => `"${this.put(this.says(w, p))}"`);
    if (slip) more.push(slip.ask ? slip.says : `"${slip.says}"`);
    const on = (o: Objection | null) => (): void => {
      const r = object(d, w, o);
      testify(d, w);
      const then = (): void => this.point(w);
      if (r === 'sustained') { playSfx('gavel'); this.world.stageShot('judge'); return this.on(JUDGE, this.line('sus', ['"Sustained. The jury will forget they heard that." The jury tries.', '"Quite right. Strike it out." The prosecutor sits down a little harder than necessary.', '"Sustained. Do not do that again in my court, please."']), then, this.looks()); }
      if (r === 'overruled') { this.world.stageShot('judge'); return this.on(JUDGE, this.line('over', ['"Overruled. There was nothing wrong with that and you know it."', '"No. Sit down, please. The witness may go on."', '"Overruled. You cannot object to it because you do not like it."']), then, this.looks()); }
      then();
    };
    this.world.stageShot('witness');
    this.say(nameOf(w), more.join(' ') || '"That is all I can tell you."', [
      { label: 'Let the witness go on.', pick: on(null) },
      ...(Object.keys(OBJECTIONS) as Objection[]).map((o) => ({ label: `${OBJECTIONS[o]}.`, pick: on(o) })),
    ], `<div class="obj"></div>${this.tag(`${n}. Object if something was said that should not have been.`)}`);
  }
  private point(w: Witness): void {
    const go = (): void => this.cross(w, turns(this.d), mix([...w.pts.map((_, i) => i), -1]));
    if (w.kind !== 'eye') return go();
    const wrong = pointsWrong(w);
    if (wrong) this.d.guilt -= 5;
    this.world.witnessPose('point');
    this.world.stageShot(wrong ? 'jury' : 'witness');
    this.on(PROS, this.line(wrong ? 'wrong' : 'point', wrong ? WRONG : POINTS), go, this.looks());
  }

  /** Your turn. -1 in the order is the question you should not ask. */
  private cross(w: Witness, left: number, order: number[], tried = false): void {
    const d = this.d, name = nameOf(w), notes = d.prep.investigator ? w.pts.filter((p) => p.weak && !p.asked).map((p) => angleOf(w, p).weak[p.i][3]) : [];
    this.world.witnessPose('calm');
    this.world.stageShot('cross');
    const again = (back: number[]): void => this.cross(w, left - 1, back, tried);
    const choices: SceneNode['choices'] = left <= 0 ? [] : order.filter((i) => i < 0 || !w.pts[i].asked).map((i) => {
      if (i < 0) return { label: `${trapOf(w)[0]}${d.lawyer ? ' (Ms. Reyes shakes her head)' : ''}`, pick: () => {
        trap(d);
        this.world.witnessPose('upset');
        this.world.stageShot('jury');
        this.on(name, trapOf(w)[1], () => again(order.filter((q) => q >= 0)), this.looks());
      } };
      const p = w.pts[i], a = angleOf(w, p), l = (p.weak ? a.weak : a.sound)[p.i];
      return { label: this.put(l[1]), pick: () => {
        const r = ask(d, w, p);
        this.world.witnessPose(r === 'hit' ? 'upset' : 'calm');
        this.world.stageShot(r === 'hit' ? 'close' : 'witness');
        if (r === 'hit') playSfx('click');
        this.on(name, this.put(l[2]), () => again(order), this.looks());
      } };
    });
    if (w.hits && !tried) choices.push({ label: 'So you cannot be sure, can you? (All or nothing)', danger: true, pick: () => {
      const r = press(d, w);
      this.world.witnessPose('upset');
      this.world.stageShot(r ? 'close' : 'jury');
      if (r) playSfx('gavel');
      this.on(name, r ? this.line(`crack.${r}`, CRACKS[r]) : this.line('hold', HOLDS), () => this.done(w), this.looks());
    } });
    choices.push({ label: 'No more questions, your honour.', pick: () => this.done(w) });
    const said = `<ul class="said">${w.pts.map((p) => `<li class="${p.asked ? 'x' : ''}">${this.put(this.says(w, p))}</li>`).join('')}</ul>`;
    this.say(`Questioning ${name}`, left > 0 ? `${left} question${left === 1 ? '' : 's'} left. Pick at the part of the story that does not hold up.` : 'That is all the time you get.', choices, `${said}${notes.length ? `<div class="notes"><b>Your investigator found</b>${notes.map((q) => `<p>${this.put(q)}</p>`).join('')}</div>` : ''}${this.looks()}`);
  }

  private done(w: Witness): void {
    const d = this.d, back = !w.gone && mend(d, w);
    w.done = true;
    d.n++;
    this.store.save();
    if (!back) return this.next();
    this.world.stageShot('prosecutor');
    this.on(PROS, this.line('mend', MENDS), () => this.next(), this.looks());
  }

  // ---------- Your side ----------
  private rests(): void {
    this.store.save();
    this.world.callWitness(null);
    this.world.stageShot('prosecutor');
    this.on(PROS, '"That is the case for the prosecution." The prosecutor sits down, and everybody turns to look at you.', () => this.defence(), this.looks());
  }
  private defence(): void {
    const d = this.d, st = this.store, max = d.minor ? 1 : 3, left = max - d.defence.length, pal = st.life.pals?.[0];
    if (left <= 0) { d.step = 'close'; return this.next(); }
    this.world.callWitness(null);
    this.world.stageShot('you');
    const back = (id: string): void => { if (!d.defence.includes(id)) d.defence.push(id); this.store.save(); };
    const can: [string, string, () => void][] = [
      ['stand', 'Take the stand myself', () => { back('stand'); this.stand(grilling(d, this.mem, Math.random, this.fight ?? undefined), 0); }],
      ...this.ownSide(back),
      ['friend', `Call ${pal ? being(pal.s).first : 'an old friend'} to say what I am really like`, () => {
        back('friend');
        const ok = friend(d, st.life.pals?.length ?? 0);
        this.world.callWitness({ seed: pal?.s ?? 20 + Math.floor(Math.random() * 5000), kind: 'eye' });
        this.world.stageShot('witness');
        this.on(pal ? being(pal.s).name : 'An old friend', this.line(`friend.${ok}`, ok ? FRIEND.good : FRIEND.bad), () => this.defence(), this.looks());
      }],
      ...(d.prep.investigator && this.file.proof.witness && d.theory !== 'defence' ? [['sight', 'Call the passer-by my investigator found', () => {
        back('sight');
        sighting(d);
        this.world.callWitness({ seed: 100 + Math.floor(Math.random() * 5000), kind: 'eye' });
        this.world.stageShot('witness');
        this.on('The passer-by', SIGHTING, () => this.defence(), this.looks());
      }] as [string, string, () => void]] : []),
      ...(eyes(this.file) && !d.minor && d.theory !== 'defence' ? [['expert', `Bring in a professor of memory ($${EXPERT_FEE.toLocaleString()})`, () => {
        if (!st.payFor(EXPERT_FEE, 'Expert witness')) return;
        back('expert');
        expert(d);
        this.world.callWitness({ seed: 101, kind: 'lab' });
        this.world.stageShot('witness');
        this.on('The professor', MEMORY_EXPERT, () => this.defence(), this.looks());
      }] as [string, string, () => void]] : []),
    ];
    this.say(d.lawyer ? YOU : JUDGE, d.lawyer ? '"Our turn. You do not have to say a word, and they are not allowed to hold it against you. They will, of course."' : '"Does the defence wish to call anybody?"', [
      ...can.filter((q) => !d.defence.includes(q[0])).map((q) => ({ label: `${q[1]}.`, pick: q[2] })),
      { label: 'That is our case.', pick: () => { d.step = 'close'; this.next(); } },
    ], `${this.tag(`You have time for ${left} more.`)}${this.looks()}`);
  }
  /** What you can bring when it is about who started it. */
  private ownSide(back: (id: string) => void): [string, string, () => void][] {
    const f = this.fight, d = this.d;
    if (!f || d.theory !== 'defence') return [];
    const seed = f.seen.find((n) => !d.list.some((w) => w.seed === n && w.kind === 'eye')) ?? f.seen[0] ?? 300 + Math.floor(Math.random() * 5000);
    return [
      ...(f.saw ? [['start', `Call ${being(seed).name}, who saw how it started`, () => {
        back('start');
        const ok = sawStart(d, f);
        this.world.callWitness({ seed, kind: 'eye' });
        this.world.witnessPose(ok ? 'calm' : 'point');
        this.world.stageShot('witness');
        this.on(being(seed).name, this.self(this.line(`start.${ok}`, ok ? SAW_IT : SAW_YOU)), () => this.defence(), this.looks());
      }] as [string, string, () => void]] : []),
      ...(f.took >= 9 ? [['hurt', 'Show them the photographs of what was done to me', () => {
        back('hurt');
        bruises(d, f);
        this.world.stageShot('jury');
        this.on('The jury', this.line('bruises', BRUISES), () => this.defence(), this.looks());
      }] as [string, string, () => void]] : []),
      ['past', `Ask what sort of person ${f.gang ? 'a gang member' : f.seed !== undefined ? f.who : 'the other one'} is${f.gang || f.hot || f.nabbed ? '' : (d.lawyer ? ' (Ms. Reyes does not know the answer)' : ' (You do not know the answer)')}`, () => {
        back('past');
        const ok = past(d, f);
        this.world.stageShot(ok ? 'jury' : 'prosecutor');
        this.on(ok ? 'In the courtroom' : PROS, this.self(this.line(`past.${ok}`, ok ? PAST_BAD : PAST_GOOD)), () => this.defence(), this.looks());
      }],
    ];
  }
  /** Questions from somebody who does this for a living. */
  private stand(l: Grilling[], i: number): void {
    const q = l[i], d = this.d;
    if (!q) return this.defence();
    this.world.stageShot('prosecutor');
    this.say(PROS, `"${this.put(q.ask)}"`, mix(['good', 'risky', 'bad'] as const as ('good' | 'risky' | 'bad')[]).map((h) => ({ label: this.put(q[h]), pick: () => {
      const ok = grill(d, h);
      this.world.stageShot('jury');
      this.on('The jury', this.line(`stand.${ok}`, ok ? ['A few of them look at you properly for the first time.', 'One of them nods, very slightly, and then looks worried about having nodded.', 'It goes quiet, but it is a good sort of quiet.', 'Somebody in the second row puts their pen down and just listens.', 'You hear the prosecutor turn over two pages at once.']
        : ['Somebody in the front row shuts their notebook.', 'Twelve people look at you, and then at each other.', 'There is a cough. It is not a helpful cough.', 'You hear it as you say it. So does everybody else.', 'The prosecutor lets it sit there. For quite a while.']), () => this.stand(l, i + 1), this.looks());
    } })), `${this.tag(`On the stand: question ${i + 1} of ${l.length}`)}${this.looks()}`);
  }

  // ---------- The end of it ----------
  private closing(): void {
    const d = this.d;
    this.world.callWitness(null);
    this.world.stageShot('prosecutor');
    this.on(PROS, this.line('last', ['"You have heard a lot of clever questions," says the prosecutor to the jury. "I would like you to go back in that room and talk about the simple ones."', '"Every one of these witnesses had something better to do than be here," says the prosecutor. "They came anyway. Ask yourselves why."', '"If all of this is a coincidence," says the prosecutor, "then the defendant is the unluckiest person who has ever lived."', 'The prosecutor speaks for forty minutes and does not look at any notes. It is, you have to admit, very good.']), () => {
      this.world.stageShot('you');
      this.say(JUDGE, '"The defence may have the last word. Choose it carefully."', (Object.keys(CLOSINGS) as Closing2[]).filter((k) => (k === 'fear' ? d.theory === 'defence' : k !== 'innocent' || d.theory !== 'defence')).map((k) => ({ label: `${CLOSINGS[k].label}.`, pick: () => {
        const ok = closing(d, k);
        this.world.stageShot('jury');
        this.on('The defence', `${CLOSINGS[k].says} ${k === 'sorry' ? '' : ok ? 'You can feel it land.' : 'It does not land the way it did in your head.'}`, () => (d.minor ? this.verdict() : this.directions()), this.looks());
      } })), this.looks());
    });
  }
  private directions(): void {
    this.world.stageShot('judge');
    this.on(JUDGE, this.d.theory === 'defence' ? SELF_DIRECTION : this.line('direct', DIRECTIONS), () => {
      const d = this.d, k = noteKind(d), by = [...d.list].sort((a, b) => b.hits - a.hits), about = by[k === 'good' ? 0 : by.length - 1];
      this.world.stageShot('wide');
      this.on('The jury is out', `${this.line('out', ['The door shuts behind them. You sit on a bench in the corridor, next to a plant.', 'Six hours go by. Somebody brings you a sandwich and does not say who paid for it.', 'They do not come back that day. They do not come back the next day either.', 'You count the ceiling tiles. There are two hundred and eight. You count them again to be fair.'])} ${this.line(`note.${k}`, NOTES[k]).replace('{name}', about ? nameOf(about) : 'the first witness')}`, () => this.verdict(), '', 'They are coming back.');
    });
  }

  private verdict(): void {
    const d = this.d, v = votes(d);
    if (d.minor) {
      this.world.stageShot('judge');
      playSfx('gavel');
      return v[0] ? this.on(JUDGE, `"I have listened to all of that, and I am sure. Guilty." The judge is already reaching for the next file. "${this.days(0)} days in Greywater."`, () => this.settle(0), '', 'Go with the officers.')
        : this.on(JUDGE, d.theory === 'defence' ? this.line('letoff.self', LET_OFF) : this.line('letoff', ['"I think you probably did it," says the judge, "and probably is not good enough. Not guilty. Go home."', '"There are more holes in this than there is case. Not guilty. Who is next?"', '"I would not hang a coat on that evidence. You are free to go. Mind the step."']), () => this.free(true), '', 'Walk out.');
    }
    this.world.stageShot('jury');
    let n = 0;
    const row = (): string => `<div class="jury">${v.map((g, i) => `<i class="${i >= n ? '' : g ? 'g' : 'n'}"></i>`).join('')}</div>`;
    const step = (): void => {
      if (n < 12) {
        this.world.jurorVote(n, v[n]);
        n++;
        playSfx('click');
        this.say('The jury', 'The foreman stands. One by one, they give their vote. A raised hand means guilty.', [], row());
        window.setTimeout(step, 430);
        return;
      }
      const r = verdictOf(v), g = v.filter(Boolean).length;
      playSfx('gavel');
      this.world.stageShot('judge');
      if (r === 'guilty' && d.theory === 'defence' && this.fight && provoked(this.fight) && soften(this.file)) return this.on('The foreman', LESSER, () => this.sentencing(), row());
      if (r === 'guilty') return this.on(JUDGE, `Guilty, by ${g} votes to ${12 - g}. Somebody behind you breathes out for the first time in ${monthsWord(d.months)}.`, () => this.sentencing(), row());
      if (r === 'acquitted') return this.on(JUDGE, `Not guilty, by ${12 - g} votes to ${g}. After ${monthsWord(d.months)}, you are free to go. I would rather not see you in this room again.`, () => this.free(true), row(), 'Walk out.');
      if (d.tries < 2 && Math.random() < 0.7) return this.on(JUDGE, `${g} guilty, ${12 - g} not guilty. They have been in there for four days and they are no longer speaking to each other. "I am dismissing this jury. The prosecution wants another try, and I am going to let them have it."`, () => { for (let i = 0; i < 12; i++) this.world.jurorVote(i, false); retrial(d, this.file, this.mem); d.sit = 0; this.wait(); }, row(), 'All of it? Again?');
      this.on(JUDGE, `${g} guilty, ${12 - g} not guilty. The prosecutor stands up, looks at a very thick file, and closes it. "We will not be asking for another trial, your honour." After ${monthsWord(d.months)}, that is that.`, () => this.free(true), row(), 'Walk out.');
    };
    step();
  }

  private sentencing(): void {
    const d = this.d, killing = isKilling(this.file);
    const speak = (): void => {
      this.world.stageShot('you');
      this.say(JUDGE, '"Is there anything you would like to say before I decide how long?"', (Object.keys(PLEAS) as Plea2[]).map((p) => ({ label: `${PLEAS[p].label}.`, danger: p === 'proud', pick: () => {
        this.world.stageShot('judge');
        this.on('The courtroom', PLEAS[p].says, () => this.number(PLEAS[p].k * (d.theory === 'reason' ? 0.82 : d.theory === 'defence' && this.fight && provoked(this.fight) ? 0.75 : 1)));
      } })));
    };
    if (!killing) return speak();
    this.world.stageShot('gallery');
    this.on('The family', this.line('family', FAMILY), speak);
  }
  private number(k: number): void {
    const d = this.d, c = this.file, s = sentence(c, d.trust, false), sec = s.sec * k, off = credit(d);
    this.world.stageShot('judge');
    playSfx('gavel');
    if (worst(c.charges)) { // more than once, and worse than most
      const ev = Math.round(evidence(c));
      return this.on(JUDGE, `She puts her glasses down. "In thirty years I have said the next sentence twice." The room is very quiet. "You will be taken to Blackmere, and held there for ${ROW_DAYS} days, and then you will be put to death."`, () => this.on(YOU, '"Look at me. Not at her, at me. We have six days, and I am very, very good at six days. We appeal. We dig. We ask for mercy. You behave, and you write to people."', () => { this.convict(sec, s.fine, 'Sentenced to death', 0); this.store.condemn(newRow(ev)); }, '<div class="un-mood">If the date comes and nothing has changed, this life ends, and your game starts again from the very beginning.</div>', 'Go with the officers.'), '', 'Listen to it.');
    }
    const total = courtTime(sec), left = Math.max(0, total - off * DAY);
    this.on(JUDGE, `${this.line('remark', REMARKS)} says the judge. "${term(total)} in ${isKilling(c) ? 'Blackmere, maximum security' : 'Greywater'}, and a fine of ${usd(s.fine)}."${off ? ` You have already waited ${monthsWord(d.held)} inside, so ${left ? `that leaves ${term(left)}` : 'there is nothing left to serve'}.` : ''}`, () => this.convict(sec, s.fine, 'Convicted'), '', left ? 'Go with the officers.' : 'Walk out.');
  }

  private convict(sec: number, fine: number, title: string, off = credit(this.store.law.docket)): void {
    this.active = false;
    this.ui.showScene(null);
    const inside = this.store.convict(sec, fine, title, off);
    if (!inside) return this.world.endStage(true, undefined, 'TIME SERVED');
    this.world.endStage(false);
    this.world.sendToJail();
  }

  private free(cleared: boolean): void {
    this.active = false;
    this.ui.showScene(null);
    this.store.release(cleared);
    this.world.endStage(true);
  }
}
