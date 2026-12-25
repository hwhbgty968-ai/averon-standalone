import { DAY, courtTime, holdFor } from '../systems/prison';
import { playSfx } from '../systems/audio';
import type { GameStore } from '../systems/gameStore';
import { answer, arguable, chargeList, dropFight, evidence, isKilling, isSerious, newInterview, sentence, soften, verdictOf, type Interview } from '../systems/justice';
import { claim, claimWord, plain, proven, provoked, type First } from '../systems/defence';
import { bondFee, openHearing, rule, type Hearing, type Ruling } from '../systems/custody';
import {
  ALLIES, ASIDES, CLOSED, GET_UP, LAWYERS, LAWYER_IDS, MERCY, OPENED, SAID_VOWS, STAY_DOWN,
  advises, allyName, cross, droppable, keeps, lastWord, lawyerOf, plan, pleaFor, pleadBail, ready, rise, selfDefence, speak, STOPPED, take, theoryFor, voiced,
  type Ally, type Lawyer, type LawyerId,
} from '../systems/lawyer';
import { ROW_DAYS, newRow, worst } from '../systems/inside';
import { an, being } from '../systems/people';
import {
  STRIKES, adjourn, angleOf, candidates, credit, faces, fightQuestions, fill, grill, grilling, mend, monthsWord, nameOf, noteKind, openDocket, plead, pointsWrong,
  questions, reopen, replyFight, retrial, say, seat, testify, theirStrike, trapOf, upset, votes, weigh, who,
  type Docket, type Grilling, type Point, type Question, type Witness,
} from '../systems/trial';
import {
  ASKED, FIGHT_ASKED, FIGHT_HEARD, LESSER, LET_OFF, NOT_THROWN, SELF_DIRECTION, STARTED, THROWN_OUT, CRACKS, DIRECTIONS, EVENTS, FAMILY, FEARS, HEARD, HOLDS, JURORS, KIND_WORD, MENDS, NOTES, OBJECTIONS, OPENINGS, POINTS, REMARKS, SLIPS, VOW_BACK, WRONG,
} from '../systems/trialLines';
import type { CityWorld } from '../world/cityWorld';

export interface SceneNode { speaker: string; text: string; choices: { label: string; danger?: boolean; pick: () => void }[]; html?: string; /** Say it in your own words. */ input?: { hint: string; send: (text: string) => void } }
export interface SceneHost { showScene: (n: SceneNode | null) => void; busy: () => boolean }

const DET = 'Detective Okafor';
const JUDGE = 'Judge Whitmore';
const PROS = 'Prosecutor Lang';
const STALL_FEE = 900;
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
        return this.dropped(DET, this.line('began.dropped', STARTED.dropped).replace('{who}', who), then);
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
      { label: 'I want a lawyer. Now.', pick: () => this.callLawyer() },
    ], `${this.tag(`About the fight: ${n + 1} of ${list.length}`)}${this.meter()}`);
  }
  /** They started it, people saw, and nobody wants to stand up in a court and say otherwise. */
  private dropped(speaker: string, text: string, then: () => void): void {
    dropFight(this.file);
    this.world.stageShot('wide');
    const rest = Object.keys(this.file.charges).length > 0;
    this.iv.evidence = Math.min(this.iv.evidence, evidence(this.file));
    this.store.toast('Self-defence', rest ? 'The fight has been dropped. The rest of it has not.' : 'No charges. They hit you first, and people said so.', 'success');
    this.on(speaker, text, () => (rest ? then() : this.free(true)), '', rest ? 'And the rest?' : 'Walk out.');
  }
  /** On a small charge there is no detective. You say it to the judge, and the judge says yes or no. */
  private itWasThem(): void {
    const f = this.fight!;
    f.told ??= f.first === 'you' ? 'them' : f.first;
    this.world.stageShot('judge');
    if (droppable(this.file, this.arrests)) {
      playSfx('gavel');
      dropFight(this.file);
      if (!Object.keys(this.file.charges).length) return this.on(JUDGE, this.line('thrown', THROWN_OUT), () => this.free(true), '', 'Walk out.');
      return this.on(JUDGE, `"That part of it is dismissed. They hit you first, and people saw. It leaves ${chargeList(this.file).toLowerCase()}, and nobody made you do that."`, () => this.plead(), '');
    }
    this.on(JUDGE, this.line('notthrown', NOT_THROWN), () => (this.d.by ? this.hearing() : this.hire(() => this.hearing())), this.scales());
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
      { label: `Send Ms. Reyes first ($${STALL_FEE}). Buys some time.`, pick: () => {
        if (!this.store.payFor(STALL_FEE, 'Lawyer')) return;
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
  private get by(): Lawyer { return lawyerOf(this.d); }
  /** Something your lawyer says or does, with the right name in it. */
  private aside(tag: string, list: readonly string[], l = this.by): string { return voiced(this.line(tag, list), l); }
  private plead(): void {
    const n = this.days(1), more = this.days(0);
    playSfx('gavel');
    this.world.stageShot('judge');
    this.say(JUDGE, `"Next. ${chargeList(this.file)}." Some pages are turned. "It is nine in the morning and there are eleven people waiting behind you, so I will ask you once. How do you plead?"`, [
      { label: `Guilty. (${n} day${n === 1 ? '' : 's'} in Greywater, and it is over)`, pick: () => this.settle(1) },
      ...(this.fight ? [{ label: 'Not guilty. It was self-defence.', pick: () => this.itWasThem() }] : []),
      { label: 'Not guilty. I would like a lawyer.', pick: () => this.hire(() => (droppable(this.file, this.arrests) ? this.itWasThem() : this.hearing())) },
    ], `${this.tag(`Lose, and it is ${more} days. Win, and you go home.`)}${this.scales()}`);
  }
  /** One telephone call. */
  private hire(then: () => void, first = true): void {
    const st = this.store, d = this.store.law.docket, had = d ? lawyerOf(d).id : null, rich = st.state.cash + st.state.bankBalance;
    const go = (id: LawyerId) => (): void => {
      const l = LAWYERS[id];
      if (l.fee && !st.payFor(l.fee, l.name)) return;
      if (d) take(d, id); else { this.pickedBy = id; this.iv.lawyer = id !== 'pell'; }
      st.save();
      this.world.stageShot('wide');
      this.on(l.name, l.hello, then);
    };
    this.say('One phone call', first ? 'You are allowed one phone call. Whoever you ring does the talking from now on: the bail, the witnesses, the questions, all of it.' : 'You can change who speaks for you. They will need a minute to read the file.', [
      ...LAWYER_IDS.filter((id) => first || (id !== 'pell' && id !== had)).map((id) => ({ label: `${LAWYERS[id].name}. ${LAWYERS[id].fee ? usd(LAWYERS[id].fee) : 'Free'}${LAWYERS[id].fee > rich ? ' (you cannot afford this)' : ''}. ${LAWYERS[id].blurb}`, pick: go(id) })),
      ...(first ? [] : [{ label: 'No. Stay as we are.', pick: then }]),
    ]);
  }
  private pickedBy: LawyerId | null = null;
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
    this.pickedBy = null;
    this.store.crime.custody = true;
    this.store.save();
    this.ui.showScene(null);
    this.world.enterStage('interview', voluntary ? 'POLICE HEADQUARTERS' : 'ARRESTED', () => {
      this.iv = newInterview(this.file);
      if (voluntary) this.iv.trust += 12;
      this.plan = questions(this.file, this.mem);
      this.say(DET, `Interview room two, recording. You are here about: ${chargeList(this.file) || 'recent events'}. You can answer, you can say nothing, or you can ask for a lawyer. What you say will be read out in court.`, [
        { label: 'I want a lawyer. The questions stop here.', pick: () => this.callLawyer() },
        { label: 'Let us get this over with.', pick: () => this.began(() => this.ask(0)) },
      ], this.meter());
    });
  }

  private meter(e = Math.round(this.iv.evidence)): string {
    return `<div class="jm"><span>Case against you</span><i><b style="width:${e}%;background:${e > 60 ? '#ff5a4a' : e > 38 ? '#ffb347' : '#5ad18a'}"></b></i><span>${e > 60 ? 'Strong' : e > 38 ? 'Could go either way' : 'Thin'}</span></div>`;
  }

  private callLawyer(): void {
    this.hire(() => {
      const f = this.fight, l = LAWYERS[this.pickedBy!], them = !!f && f.first !== 'you';
      if (f) f.told ??= them ? f.first : 'silent'; // your lawyer says it for you
      if (droppable(this.file, this.arrests)) return this.dropped(l.name, this.aside('stopped', STOPPED, l).replace('{who}', f!.seen[0] !== undefined ? being(f!.seen[0]).name : 'a person who lives across the road'), () => this.plea());
      this.on(l.name, `"My client ${them ? 'was attacked, and hit back, and' : ''} has nothing more to say," the detective is told. "You can put it to a jury."`.replace('  ', ' '), () => this.plea(), `${this.scales()}${this.meter()}`);
    });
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
      { label: 'I want a lawyer. Now.', pick: () => this.callLawyer() },
    ], `${this.tag(`Question ${i + 1} of ${this.plan.length}`)}${this.meter()}`);
  }

  private reply(i: number, a: 'truth' | 'lie' | 'silent'): void {
    const r = answer(this.iv, this.file, this.plan[i].topic, a);
    this.world.stageShot(r === 'caught' ? 'detective' : 'you');
    this.on(DET, this.line(`heard.${r}`, HEARD[r]), () => this.ask(i + 1), this.meter());
  }

  // ---------- Plea ----------
  private plea(): void {
    if (!this.pickedBy) return this.hire(() => this.plea());
    this.world.stageShot('wide');
    const deal = sentence(this.file, this.iv.trust, true), l = LAWYERS[this.pickedBy], weak = this.iv.evidence < 60;
    this.say(l.name, `The prosecutor has made an offer. Plead guilty today and it is ${term(courtTime(deal.sec))} and a ${usd(deal.fine)} fine. Or I ask for bail, and we wait for a trial, and I do my job. ${selfDefence(this.file, this.arrests) ? 'They started it, and I am going to say so to twelve people until they are tired of hearing it. I would fight it.' : weak ? 'I have seen worse files than this one. I would fight it.' : 'I will be honest: they have got a lot. But I have won with less.'}`, [
      { label: 'Fight it. I will see you in court.', pick: () => {
        const d = this.store.law.docket = openDocket(this.file, this.iv, this.mem);
        take(d, this.pickedBy!);
        this.store.save();
        this.ui.showScene(null);
        this.world.enterStage('court', 'BAIL HEARING', () => this.hearing());
      } },
      { label: 'Take the deal.', danger: true, pick: () => this.convict(deal.sec, deal.fine, 'Plea accepted') },
    ], this.meter());
  }

  // ---------- Bail ----------
  /** Out until the trial, or not. Your lawyer does the arguing. */
  private hearing(again = false): void {
    const st = this.store, d = this.d, l = this.by;
    this.world.callWitness(null);
    this.world.stageShot('judge');
    playSfx('gavel');
    const h = openHearing(this.file, { arrests: st.life.arrests ?? 0, missed: st.law.missed, escapes: st.law.escapes, home: Object.values(st.state.housing.ownedHomes).some(Boolean), firms: Object.keys(st.state.businesses).length, trust: d.trust, lawyer: d.lawyer, asked: d.refused });
    if (st.law.fugitive) return this.on(JUDGE, 'You walked out of a prison. I am not going to be the judge who lets you do it again. Bail is refused, and please do not ask me twice.', () => this.held(), this.odds({ ...h, risk: 100 }), 'Yes, your honour.');
    this.on(JUDGE, again ? `"I am being asked to look at bail again. Very well. It has been ${monthsWord(d.months)}, and I have an open mind and a cup of tea." The prosecutor is already standing up.`
      : `Before we set a date, there is the matter of where the defendant spends the time until then. The charge is ${chargeList(this.file).toLowerCase()}. Does the prosecution object to bail?`, () => {
      const said = pleadBail(d, h);
      this.world.stageShot('prosecutor');
      this.on('The bail hearing', `The prosecutor does object. ${l.name} gets up and answers every one of them, and you do not have to say a word.`, () => this.ruling(h),
        this.talk(said.map((t) => [PROS, this.line(`fear.${t.worry}`, FEARS[t.worry]), l.name, SAID_VOWS[t.vow], this.line(`vow.${t.back}`, VOW_BACK[t.back])])) + this.odds(h));
    }, this.odds(h), 'Listen.');
  }
  /** Who said what, in order. */
  private talk(rows: [string, string, string, string, string?][]): string {
    return `<div class="qa">${rows.map(([a, q, b, r, end]) => `<p><b>${a}</b>${q}</p><p class="me"><b>${b}</b>${r}</p>${end ? `<p class="end">${end}</p>` : ''}`).join('')}</div>`;
  }
  private odds(h: Hearing): string {
    const n = Math.max(4, Math.min(100, h.risk));
    return `<div class="jm"><span>How much of a risk you look</span><i><b style="width:${n}%;background:${n >= 78 ? '#ff5a4a' : h.risk >= 16 ? '#ffb347' : '#5ad18a'}"></b></i><span>${n >= 78 ? 'Staying in' : h.risk >= 16 ? 'Bail, at a price' : 'Free to go'}</span></div>`;
  }
  private ruling(h: Hearing): void {
    const st = this.store, r: Ruling = rule(h, this.file, st.state.cash + st.state.bankBalance);
    playSfx('gavel');
    this.world.stageShot('judge');
    if (r.kind === 'refused') return this.say(JUDGE, 'I am not prepared to take the chance. Bail is refused. You will wait for your trial in Greywater, and the time you wait will come off whatever is at the end of it.', [{ label: 'Go down with the officers.', danger: true, pick: () => this.held() }], this.odds(h));
    const go = (bond: boolean) => (): void => { if (!st.grantBail(r, h, this.d.iv, bond)) return; st.endRemand(true); playSfx('coin'); this.wait(); };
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
  /** Not today. The next date is a real one: you go back to your life, or to a cell, and the months go by around you. */
  private wait(): void {
    const d = this.d, st = this.store, out = !!st.law.bail;
    if (d.step === 'bail' || d.step === 'plea') d.step = d.minor ? 'call' : 'jury';
    const legs = adjourn(d, isKilling(this.file), this.mem), w = plan(d, legs, this.file, st.life.day ?? 0, out, this.mem), l = this.by, mins = Math.max(1, Math.round(w.total / 60));
    st.setDate(w);
    this.world.callWitness(null);
    this.world.stageShot(out ? 'you' : 'wide');
    const how = w.months >= 24 ? 'It is going to take years' : w.months >= 10 ? 'It is going to take the best part of a year, or more' : w.months > 1 ? 'It is going to take months' : 'It is not going to be long';
    const job = d.sit ? `"I will work on what we heard today, and on what is coming next," says ${l.name}.` : d.minor ? `"I will have a look for somebody who saw it differently," says ${l.name}.` : `"I will find our witnesses, and I will read theirs," says ${l.name}. "I will ring you when there is something to tell."`;
    const end = (): void => {
      this.active = false;
      this.ui.showScene(null);
      if (out) return this.world.endStage(true, undefined, d.sit ? 'COURT IS CLOSED' : 'OUT ON BAIL');
      this.world.endStage(false);
      this.world.sendToJail();
    };
    this.on('The next date', `${how}. ${out ? `You go home, and get on with your life. You have about ${mins} minutes, and then they call you back.` : `You wait for it in Greywater, about ${mins} minutes of it, and every month will count towards any sentence.`} ${job}`, end, this.tag('Press L at any time to see your case, your lawyer and your witnesses.'), out ? 'Walk out into the daylight.' : 'Go down with the officers.');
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
  /** The date has come round, and they come to your cell for you. */
  fetched(): void {
    if (this.active || !this.store.law.docket) return;
    this.store.endRemand();
    this.enter('BROUGHT UP FROM GREYWATER', () => this.sitting());
  }
  /** Out of the case file, any time before the end of it. */
  takeOffer(): void {
    const d = this.store.law.docket, o = d?.offer;
    if (!d || !o || this.active) return;
    this.enter('AVERON CROWN COURT', () => {
      this.world.stageShot('judge');
      this.on(JUDGE, `"I understand that the defendant would like to say something." You say it. It is only one word long. ${this.by.name} puts a hand on your shoulder.`, () => this.convict(o.sec, o.fine, 'Pleaded guilty'), '', 'Listen to the rest.');
    });
  }
  /** The game was closed half way through. Everybody is still in their seats. */
  resume(): void {
    const d = this.store.law.docket;
    if (!d) return this.arrest();
    if (this.active) return;
    if (this.store.law.remand) this.store.endRemand();
    this.enter('AVERON CROWN COURT', () => (d.step === 'plea' ? this.plead() : d.step === 'bail' ? this.hearing() : this.sitting()));
  }

  // ---------- In court ----------
  /** Everything up to the next thing that needs you, without sitting through it. */
  private fast = false;
  private shot(s: Parameters<CityWorld['stageShot']>[0]): void { if (!this.fast) this.world.stageShot(s); }
  private box(w: { seed: number; kind: Witness['kind'] } | null): void { if (!this.fast) this.world.callWitness(w); }
  /** You are only watching. Carry on, or let them get on with it. */
  private watch(speaker: string, text: string, then: () => void, html = '', label = 'Continue'): void {
    if (this.fast) return then();
    this.say(speaker, text, [{ label, pick: then }, { label: `Let ${this.by.name} get on with it. (Skip to the end of today)`, pick: () => { this.fast = true; then(); } }], html);
  }
  private where(): string {
    const d = this.d;
    return `${d.months ? `${monthsWord(d.months).replace(/^a/, 'A')} since the arrest` : 'The day after the arrest'}. ${d.minor ? 'One judge, no jury' : `Day ${d.sit} of the trial`}. ${this.by.name} is defending you.`;
  }
  private looks(): string {
    const d = this.d, f = faces(d);
    if (d.minor) return `<div class="jm"><span>The judge</span><span>${f[0] === 'g' ? 'does not believe you' : f[0] === 'n' ? 'has doubts about this' : 'is giving nothing away'}</span></div>`;
    const g = f.filter((q) => q === 'g').length, n = f.filter((q) => q === 'n').length;
    return `<div class="jury">${f.map((q) => `<i class="${q}"></i>`).join('')}</div>${this.tag(`${count(g, 'looks', 'look')} sure you did it. ${count(n, 'has', 'have')} doubts. ${12 - g - n ? `${12 - g - n} you cannot read.` : ''}`)}`;
  }
  private sitting(): void {
    const d = this.d, first = d.sit === 0, l = this.by;
    d.sit++;
    this.fast = false;
    delete d.wait;
    ready(d, this.file, this.mem);
    const f = d.minor && !d.theory ? selfDefence(this.file, this.arrests) : null;
    if (f) plead(d, f, this.arrests);
    this.store.save();
    playSfx('gavel');
    this.world.stageShot('judge');
    const text = d.minor ? `"${chargeList(this.file)}. There is no jury for this one, there is only me, and I would like to be finished by lunch. Let us hear from them."`
      : first ? `All rise. The city of AVERON against the defendant, charged with ${chargeList(this.file).toLowerCase()}. Ten of the twelve jurors must agree to convict.${d.tries > 1 ? ' We have all been here before, and I will thank you not to mention it to them.' : ''}`
        : this.line('again', ['"Good morning. Is everybody here who ought to be here?" Twelve people nod. They look older than last time.', '"Where were we?" The clerk tells the judge where we were. It takes some time.', '"Sit down, please. For the record, one of the jury has got married since we last met. The court is very pleased for them. Carry on."', '"I have read my notes from last time," says the judge, "and I could not read my writing. So let us all pay attention."']);
    const later = sentence(this.file, d.trust, true), sec = d.offer?.sec ?? later.sec * (1 + 0.14 * (d.sit - 1)), fine = d.offer?.fine ?? later.fine;
    this.say(JUDGE, text, [
      { label: `Sit down next to ${l.name}, and say nothing.`, pick: () => this.next() },
      ...(l.id !== 'crane' ? [{ label: 'I want a better lawyer.', pick: () => this.hire(() => { d.sit--; this.sitting(); }, false) }] : []),
      ...(d.minor ? [] : [{ label: 'I would like to change my plea.', danger: true, pick: () => this.say(PROS, `The prosecutor thinks about it for exactly as long as it takes to sit down again. "${term(courtTime(sec))}, and a ${usd(fine)} fine.${credit(d) ? ` The ${monthsWord(d.held)} you have waited inside will come off it.` : ''}" ${l.name} looks at you, and does not say yes, and does not say no.`, [
        { label: 'No. Carry on.', pick: () => this.next() },
        { label: 'Plead guilty.', danger: true, pick: () => this.convict(sec, fine, 'Pleaded guilty') },
      ]) }]),
    ], `${this.tag(this.where())}${first && !d.minor ? '' : this.looks()}`);
  }

  private next(): void {
    const d = this.d;
    this.store.save();
    if (d.step === 'jury') return this.choose();
    if (d.step === 'open') return this.opening();
    if (d.step === 'defence') return this.defence();
    if (d.step === 'close') return this.closing();
    if (d.n >= d.list.length) { d.step = 'defence'; return this.rests(); }
    if (d.breaks.includes(d.n)) {
      d.breaks = d.breaks.filter((b) => b !== d.n);
      this.fast = false;
      this.world.callWitness(null);
      this.world.stageShot('judge');
      playSfx('gavel');
      return this.on(JUDGE, this.line('recess', ['"We will stop there for today. I am told there is a problem with the next date, and I am told it is not a small problem."', '"That is quite enough for one day. The jury may go home. Do not talk to anybody about this. That includes your husband, juror four."', '"I am going to stop there, because the next witness is in another country and the one after that is in the bath."', '"The court will rise. We will carry on when somebody can tell me when that is."']), () => this.wait(), this.looks(), 'Stand up while the judge leaves.');
    }
    const e = upset(d, this.file, this.mem);
    if (!e) return this.call(d.list[d.n]);
    this.store.save();
    if (e === 'alarm' && !this.fast) playSfx('siren');
    this.shot(e === 'shout' || e === 'tears' || e === 'alarm' ? 'gallery' : e === 'hidden' || e === 'late' ? 'judge' : 'jury');
    this.watch('In the courtroom', EVENTS[e], () => this.call(d.list[d.n]), this.looks());
  }

  /** Twelve strangers. Your lawyer asks them things, and sends some of them home. */
  private choose(): void {
    const d = this.d, l = this.by, kept: { i: number; lean: number }[] = [], rows: string[] = [];
    let left = STRIKES;
    candidates(this.mem).forEach((n, i) => {
      const j = JURORS[n], keep = keeps(d, j.lean, left);
      seat(d, i, keep ? j.lean : 0);
      if (keep) kept.push({ i, lean: j.lean }); else left--;
      rows.push(`<li class="${keep ? '' : 'x'}"><b>${keep ? 'Stays' : 'Goes home'}</b>${j.says}</li>`);
    });
    const gone = theirStrike(d, kept);
    d.step = 'open';
    this.shot('jury');
    this.watch('Choosing the jury', `${l.name} asks each of them if there is any reason they should not be here, and listens to the answer, and looks at their shoes. ${gone ? 'Then the prosecutor sends one home as well. It is the one who smiled at you.' : 'The prosecutor says that she is happy with all of them. You wonder what you have missed.'}`, () => this.next(), `<ul class="picks">${rows.join('')}</ul>`);
  }

  private opening(): void {
    const d = this.d;
    this.shot('prosecutor');
    this.watch(PROS, this.line('opening', OPENINGS), () => {
      const t = theoryFor(d, selfDefence(this.file, this.arrests), this.arrests);
      d.step = 'call';
      this.shot('you');
      this.watch(this.by.name, this.aside(`opened.${t}`, OPENED[t]), () => this.next(), this.looks());
    });
  }

  // ---------- Witnesses ----------
  private says(w: Witness, p: Point): string { const a = angleOf(w, p); return (p.weak ? a.weak : a.sound)[p.i][0]; }
  private call(w: Witness): void {
    const d = this.d, b = who(w), name = nameOf(w), n = `Witness ${d.n + 1} of ${d.list.length}: ${KIND_WORD[w.kind]}`, l = this.by;
    if (w.gone) {
      this.box(null);
      this.shot('prosecutor');
      testify(d, w);
      return this.watch(PROS, `The statement of ${name} is read out in a flat voice, by somebody who was not there. ${w.pts.slice(0, 2).map((p) => `"${this.put(this.says(w, p))}"`).join(' ')}`, () => this.done(w), `${this.tag(n)}${this.looks()}`);
    }
    this.box({ seed: w.seed, kind: w.kind });
    if (!this.fast) this.world.witnessPose('swear');
    this.shot('witness');
    const intro = w.kind === 'eye' ? `"The prosecution calls ${name}." ${b.first} is ${an(b.job)}, ${b.words[0]} and ${b.words[1]}${this.line('walkin', [', and has not been in a courtroom before.', ', and has put on a good coat for this.', ', and does not look at you on the way past.', ', and trips on the step up, and says sorry to the step.', ', and has been sitting in a corridor since eight this morning.', ', and looks straight at you all the way across the room.', '. It takes them a while to work out where to stand.', ', and is holding a bus ticket very tightly.'])}` : w.kind === 'detective' ? '"The prosecution calls Detective Okafor." He has worn a different tie for it.' : `"The prosecution calls ${name}." ${w.kind === 'officer' ? 'The uniform has been ironed for this.' : `This is ${an(KIND_WORD[w.kind])}, with a folder.`}`;
    this.watch(PROS, `${intro} "I promise to tell the truth."`, () => {
      const slip = w.slip ? SLIPS[w.slip[0]][w.slip[1]] : null, up = rise(d, w), wrong = w.kind === 'eye' && pointsWrong(w);
      testify(d, w);
      if (wrong) d.guilt -= 5;
      const said = w.pts.map((p) => `<li>${this.put(this.says(w, p))}</li>`).join('');
      const bad = slip ? `<p>${slip.ask ? slip.says : `"${slip.says}"`}</p>` : '';
      const o = up.o ? `<p class="me"><b>${l.name}</b>${OBJECTIONS[up.o]}.</p><p class="end">${up.r === 'sustained' ? this.line('sus', ['"Sustained. The jury will forget they heard that." The jury tries.', '"Quite right. Strike it out." The prosecutor sits down a little harder than necessary.', '"Sustained. Do not do that again in my court, please."']) : this.line('over', ['"Overruled. There was nothing wrong with that and you know it."', '"No. Sit down, please. The witness may go on."', '"Overruled. You cannot object to it because you do not like it."'])}</p>` : '';
      const point = w.kind === 'eye' ? `<p class="end">${this.line(wrong ? 'wrong' : 'point', wrong ? WRONG : POINTS)}</p>` : '';
      if (!this.fast) { this.world.witnessPose(w.kind === 'eye' ? 'point' : 'calm'); if (up.r === 'sustained') playSfx('gavel'); }
      this.shot(wrong ? 'jury' : 'close');
      this.watch(name, 'The prosecutor asks, and the witness answers.', () => this.cross(w, n), `<ul class="said">${said}</ul>${bad || o || point ? `<div class="qa">${bad}${o}${point}</div>` : ''}${this.looks()}`, `${l.name} stands up.`);
    }, this.tag(n));
  }

  /** Their turn is over. Your lawyer does up a button, and asks. */
  private cross(w: Witness, n: string): void {
    const d = this.d, l = this.by, name = nameOf(w), r = cross(d, w), rows: string[] = [], hits = r.asked.filter((q) => q.hit).length;
    const qa = (q: string, a: string, cls = ''): void => { rows.push(`<p class="me"><b>${l.name}</b>${this.put(q)}</p><p class="${cls}"><b>${name}</b>${this.put(a)}</p>`); };
    if (r.trapped) { const [q, a] = trapOf(w); qa(q, a, 'bad'); }
    for (const { p, hit } of r.asked) { const a = angleOf(w, p), t = (p.weak ? a.weak : a.sound)[p.i]; qa(t[1], t[2], hit ? 'good' : 'bad'); }
    if (r.press) { const k = r.press.won; qa('So you cannot be sure, can you?', k ? this.line(`crack.${k}`, CRACKS[k]) : this.line('hold', HOLDS), k ? 'good' : 'bad'); }
    if (!this.fast) { this.world.witnessPose(hits || r.press?.won ? 'upset' : 'calm'); if (hits) playSfx('click'); if (r.press?.won) playSfx('gavel'); }
    this.shot('cross');
    const how = r.press?.won || hits >= 2 ? 'won' : hits && !r.press ? 'some' : hits > r.asked.length / 2 ? 'some' : 'lost';
    if (!rows.length) return this.watch(l.name, `"No questions, your honour," says ${l.name}, and sits down again. "There was nothing there that I wanted them to hear twice."`, () => this.done(w), this.looks());
    this.watch(l.name, this.aside(`aside.${how}`, ASIDES[how]), () => this.done(w), `${this.tag(n)}<div class="qa">${rows.join('')}</div>${this.looks()}`);
  }

  private done(w: Witness): void {
    const d = this.d, back = !w.gone && mend(d, w);
    w.done = true;
    d.n++;
    this.store.save();
    if (!back) return this.next();
    this.shot('prosecutor');
    this.watch(PROS, this.line('mend', MENDS), () => this.next(), this.looks());
  }

  // ---------- Your side ----------
  private rests(): void {
    const d = this.d, k = (d.mine ?? []).filter((a) => !a.done).length;
    this.store.save();
    this.box(null);
    this.shot('prosecutor');
    this.watch(PROS, `"That is the case for the prosecution." The prosecutor sits down. ${this.by.name} stands up. ${k ? `"The defence calls ${k === 1 ? 'one witness' : k === 2 ? 'two witnesses' : 'three witnesses'}, your honour."` : '"I do not think that we need to call anybody, your honour. I think that they have done it for us."'}`, () => this.defence(), this.looks());
  }
  /** The people your lawyer has found. Then you, if you really want to. */
  private defence(): void {
    const d = this.d, l = this.by, a = (d.mine ?? []).find((q) => !q.done);
    if (a) return this.mine(a);
    if (d.defence.includes('stand')) { d.step = 'close'; return this.next(); }
    d.defence.push('stand');
    this.box(null);
    if (this.fast && !advises(d)) { d.step = 'close'; return this.next(); }
    this.fast = false;
    this.world.stageShot('you');
    const good = advises(d);
    this.say(l.name, good ? voiced(GET_UP, l) : this.aside('stay', STAY_DOWN), [
      { label: `Do what ${l.name} says. ${good ? 'Go up there.' : 'Stay where I am.'}`, pick: () => { if (good) return this.stand(grilling(d, this.mem, Math.random, this.fight ?? undefined), 0); d.step = 'close'; this.next(); } },
      good ? { label: 'No. I will stay where I am.', pick: () => { d.step = 'close'; this.next(); } } : { label: 'I want to speak for myself.', danger: true, pick: () => this.stand(grilling(d, this.mem, Math.random, this.fight ?? undefined), 0) },
    ], this.looks());
  }
  private mine(a: Ally): void {
    const d = this.d, l = this.by, def = ALLIES[a.id], name = allyName(a), r = speak(d, a, Math.random, this.fight), all = d.mine ?? [];
    this.store.save();
    this.box({ seed: a.seed, kind: def.pose });
    if (!this.fast) this.world.witnessPose(r.ok ? 'calm' : 'upset');
    this.shot('witness');
    const rows = [...def.says[a.i % def.says.length].map(([q, t]) => `<p class="me"><b>${l.name}</b>${this.put(q)}</p><p class="good"><b>${name}</b>${this.put(t)}</p>`), `<p><b>${PROS}</b>${this.put(r.line[0])}</p><p class="${r.ok ? 'good' : 'bad'}"><b>${name}</b>${this.put(r.line[1])}</p>`];
    this.watch(`"The defence calls ${name}."`, `This is ${/^(your|an|a|somebody)\b/.test(def.role) ? def.role : an(def.role)}. ${r.ok ? 'The jury likes them, and you can feel it.' : 'It starts well. Then the prosecutor gets up.'}`, () => this.defence(), `${this.tag(`Your witness, ${all.indexOf(a) + 1} of ${all.length}`)}<div class="qa">${rows.join('')}</div>${this.looks()}`);
  }
  /** Questions from somebody who does this for a living. */
  private stand(l: Grilling[], i: number): void {
    const q = l[i], d = this.d;
    if (!q) { d.step = 'close'; return this.next(); }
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
    this.box(null);
    this.shot('prosecutor');
    this.watch(PROS, this.line('last', ['"You have heard a lot of clever questions," says the prosecutor to the jury. "I would like you to go back in that room and talk about the simple ones."', '"Every one of these witnesses had something better to do than be here," says the prosecutor. "They came anyway. Ask yourselves why."', '"If all of this is a coincidence," says the prosecutor, "then the defendant is the unluckiest person who has ever lived."', 'The prosecutor speaks for forty minutes and does not look at any notes. It is, you have to admit, very good.']), () => {
      const w = lastWord(d);
      this.shot('you');
      this.watch(this.by.name, voiced(CLOSED[w.k][w.ok ? 0 : 1], this.by), () => (d.minor ? this.verdict() : this.directions()), this.looks());
    });
  }
  private directions(): void {
    this.shot('judge');
    this.watch(JUDGE, this.d.theory === 'defence' ? SELF_DIRECTION : this.line('direct', DIRECTIONS), () => {
      const d = this.d, k = noteKind(d), by = [...d.list].sort((a, b) => b.hits - a.hits), about = by[k === 'good' ? 0 : by.length - 1];
      this.fast = false;
      this.world.callWitness(null);
      this.world.stageShot('wide');
      this.on('The jury is out', `${this.line('out', ['The door shuts behind them. You sit on a bench in the corridor, next to a plant.', 'Six hours go by. Somebody brings you a sandwich and does not say who paid for it.', 'They do not come back that day. They do not come back the next day either.', 'You count the ceiling tiles. There are two hundred and eight. You count them again to be fair.'])} ${this.line(`note.${k}`, NOTES[k]).replace('{name}', about ? nameOf(about) : 'the first witness')}`, () => this.verdict(), '', 'They are coming back.');
    });
  }

  private verdict(): void {
    const d = this.d, v = votes(d);
    this.fast = false;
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
    const plead = (): void => {
      const m = MERCY[pleaFor(d, Object.keys(this.store.state.businesses).length)];
      this.world.stageShot('you');
      this.on(this.by.name, voiced(m.says, this.by), () => this.number(m.k * (d.theory === 'reason' ? 0.82 : d.theory === 'defence' && this.fight && provoked(this.fight) ? 0.75 : 1)), '', 'Wait for the number.');
    };
    if (!killing) return plead();
    this.world.stageShot('gallery');
    this.on('The family', this.line('family', FAMILY), plead);
  }
  private number(k: number): void {
    const d = this.d, c = this.file, s = sentence(c, d.trust, false), sec = s.sec * k, off = credit(d);
    this.world.stageShot('judge');
    playSfx('gavel');
    if (worst(c.charges)) { // more than once, and worse than most
      const ev = Math.round(evidence(c));
      return this.on(JUDGE, `She puts her glasses down. "In thirty years I have said the next sentence twice." The room is very quiet. "You will be taken to Blackmere, and held there for ${ROW_DAYS} days, and then you will be put to death."`, () => this.on(this.by.name, '"Look at me. Not at her, at me. We have six days, and I am very, very good at six days. We appeal. We dig. We ask for mercy. You behave, and you write to people."', () => { this.convict(sec, s.fine, 'Sentenced to death', 0); this.store.condemn(newRow(ev)); }, '<div class="un-mood">If the date comes and nothing has changed, this life ends, and your game starts again from the very beginning.</div>', 'Go with the officers.'), '', 'Listen to it.');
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
