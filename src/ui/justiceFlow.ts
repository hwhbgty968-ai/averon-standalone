import { courtTime, inDays } from '../systems/prison';
import { playSfx } from '../systems/audio';
import type { GameStore } from '../systems/gameStore';
import {
  PROOFS, REPLIES, answer, chargeList, close, defend, evidence, interviewTopics, isKilling, newInterview, openTrial, sentence, verdictOf, vote,
  type Closing, type Interview, type Proof, type Reply, type Trial,
} from '../systems/justice';
import { PROMISES, WORRIES, bondFee, openHearing, promise, rule, type Hearing, type Promise_ } from '../systems/custody';
import { ROW_DAYS, newRow, worst } from '../systems/inside';
import type { CityWorld } from '../world/cityWorld';

export interface SceneNode { speaker: string; text: string; choices: { label: string; danger?: boolean; pick: () => void }[]; html?: string; /** Say it in your own words. */ input?: { hint: string; send: (text: string) => void } }
export interface SceneHost { showScene: (n: SceneNode | null) => void; busy: () => boolean }

const DET = 'Detective Okafor';
const JUDGE = 'Judge Whitmore';
const PROS = 'Prosecutor Lang';
const YOU = 'Ms. Reyes (your lawyer)';
const LAWYER_FEE = 900;

/** From the back of a police car to the verdict: questioning, a plea offer, then a jury trial. */
export class JusticeFlow {
  private iv!: Interview;
  private topics: Proof[] = [];
  /** Bail is not on the table: you were already out on it. */
  private remand = false;
  private sleuth = false;
  active = false;

  constructor(private ui: SceneHost, private store: GameStore, private world: CityWorld) {}

  private get file() { return this.store.crime.case; }
  private say(speaker: string, text: string, choices: SceneNode['choices'], html = ''): void {
    this.ui.showScene({ speaker, text, choices, html });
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

  // ---------- Interrogation ----------
  arrest(voluntary = false): void {
    if (this.active) return;
    this.active = true;
    this.remand = !!this.store.law.bail || this.store.law.fugitive;
    this.sleuth = false;
    this.store.breakBail('You were arrested again while out on bail.');
    this.store.crime.custody = true;
    this.store.save();
    this.ui.showScene(null);
    this.world.enterStage('interview', voluntary ? 'POLICE HEADQUARTERS' : 'ARRESTED', () => {
      this.iv = newInterview(this.file);
      if (voluntary) this.iv.trust += 12;
      this.topics = interviewTopics(this.file);
      this.say(DET, `Interview room two, recording. You are here about: ${chargeList(this.file) || 'recent events'}. You can answer, you can say nothing, or you can ask for a lawyer. What you say will be read out in court.`, [
        { label: 'Let us get this over with.', pick: () => this.ask(0) },
        { label: `I want my lawyer ($${LAWYER_FEE}). The questions stop here.`, pick: () => this.callLawyer() },
      ], this.meter());
    });
  }

  private meter(): string {
    const e = Math.round(this.iv.evidence);
    return `<div class="jm"><span>Case against you</span><i><b style="width:${e}%;background:${e > 60 ? '#ff5a4a' : e > 38 ? '#ffb347' : '#5ad18a'}"></b></i><span>${e > 60 ? 'Strong' : e > 38 ? 'Could go either way' : 'Thin'}</span></div>`;
  }

  private callLawyer(): void {
    if (!this.store.payFor(LAWYER_FEE, 'Lawyer')) return;
    this.iv.lawyer = true;
    this.world.stageShot('wide');
    this.say(YOU, 'My client has nothing more to say. You can put it to a jury, Detective.', [{ label: 'Continue', pick: () => this.plea() }], this.meter());
  }

  private ask(i: number): void {
    const t = this.topics[i];
    if (!t) return this.plea();
    this.world.stageShot('detective');
    const strong = (this.file.proof[t] ?? 0) > 0.8;
    this.say(DET, `${PROOFS[t].question}`, [
      { label: 'Tell the truth.', pick: () => this.reply(i, t, 'truth') },
      { label: `Deny it.${strong ? ' (They look very sure of this one)' : ''}`, pick: () => this.reply(i, t, 'lie') },
      { label: 'Say nothing.', pick: () => this.reply(i, t, 'silent') },
      { label: `Lawyer. Now. ($${LAWYER_FEE})`, pick: () => this.callLawyer() },
    ], `<div class="jm-tag">${PROOFS[t].label} · question ${i + 1} of ${this.topics.length}</div>${this.meter()}`);
  }

  private reply(i: number, t: Proof, a: 'truth' | 'lie' | 'silent'): void {
    const r = answer(this.iv, this.file, t, a);
    this.world.stageShot(r === 'caught' ? 'detective' : 'you');
    const line = {
      admitted: 'He writes it down slowly. "Thank you. That took some nerve, and I will tell the judge so."',
      believed: 'A long look. Then he turns the page. "Fine. We will check that."',
      caught: '"See, that is funny, because this says otherwise." He slides a photo across the table. "You just lied on tape."',
      silent: 'The recorder hums. "For the tape: no reply."',
    }[r];
    this.say(DET, line, [{ label: 'Continue', pick: () => this.ask(i + 1) }], this.meter());
  }

  // ---------- Plea ----------
  private plea(): void {
    this.world.stageShot('wide');
    const deal = sentence(this.file, this.iv.trust, true);
    this.say(DET, `The prosecutor has an offer. Plead guilty today and it is ${inDays(courtTime(deal.sec))} inside and a $${deal.fine.toLocaleString()} fine. Or roll the dice with twelve strangers.`, [
      { label: 'Take the deal.', pick: () => this.convict(deal.sec, deal.fine, 'Plea accepted') },
      { label: 'I will see you in court.', pick: () => this.hearing() },
    ], this.meter());
  }

  // ---------- Bail ----------
  /** First time in front of the judge: out until the trial, or not. */
  private hearing(): void {
    this.ui.showScene(null);
    this.world.enterStage('court', 'BAIL HEARING', () => {
      playSfx('gavel');
      this.world.stageShot('judge');
      if (this.remand) return this.say(JUDGE, 'You were already out on this court\'s good will, and look where we are. There will be no bail. We go to trial today.', [{ label: 'Yes, your honour.', pick: () => this.court(true) }]);
      const st = this.store, h = openHearing(this.file, { arrests: st.life.arrests ?? 0, missed: st.law.missed, escapes: st.law.escapes, home: Object.values(st.state.housing.ownedHomes).some(Boolean), firms: Object.keys(st.state.businesses).length, trust: this.iv.trust, lawyer: this.iv.lawyer });
      this.say(JUDGE, `Before we set a trial, there is the matter of where the defendant spends the time until then. The charge is ${chargeList(this.file).toLowerCase()}. Ms. Lang?`, [{ label: 'Listen.', pick: () => this.worry(h, 0) }], this.odds(h));
    });
  }
  private odds(h: Hearing): string {
    const n = Math.max(4, Math.min(100, h.risk));
    return `<div class="jm"><span>How much of a risk you look</span><i><b style="width:${n}%;background:${n >= 78 ? '#ff5a4a' : h.risk >= 16 ? '#ffb347' : '#5ad18a'}"></b></i><span>${n >= 78 ? 'Staying in' : h.risk >= 16 ? 'Bail, at a price' : 'Free to go'}</span></div>`;
  }
  private worry(h: Hearing, i: number): void {
    const w = h.worries[i];
    if (!w) return this.ruling(h);
    this.world.stageShot('prosecutor');
    this.say(PROS, WORRIES[w].says, (Object.keys(PROMISES) as Promise_[]).filter((p) => !(p === 'curfew' && h.curfew) && !(p === 'unarmed' && h.unarmed)).map((p) => ({ label: `${PROMISES[p]}.`, danger: p === 'insist', pick: () => {
      const r = promise(h, w, p);
      this.world.stageShot(r === 'good' ? 'judge' : 'you');
      this.say(JUDGE, { good: 'That is the first sensible thing I have heard this morning.', fine: 'Noted. If you break that, you will be back here within the hour.', bad: 'I would think very carefully about your tone.' }[r], [{ label: 'Continue', pick: () => this.worry(h, i + 1) }], this.odds(h));
    } })), this.odds(h));
  }
  private ruling(h: Hearing): void {
    const r = rule(h, this.file), st = this.store;
    playSfx('gavel');
    this.world.stageShot('judge');
    const go = (bond: boolean) => (): void => {
      if (!st.grantBail(r, h, this.iv, bond)) return;
      this.active = false;
      this.ui.showScene(null);
      this.world.endStage(true);
    };
    const stay = { label: 'Keep me in, and start the trial now.', pick: () => this.court(true) };
    if (r.kind === 'refused') return this.say(JUDGE, 'I am not prepared to take the chance. Bail is refused. The trial begins today.', [{ label: 'Face it.', danger: true, pick: () => this.court(true) }], this.odds(h));
    const terms = [h.curfew ? 'indoors from eleven until five' : '', h.unarmed ? 'no weapons' : ''].filter(Boolean).join(', ');
    if (r.kind === 'free') return this.say(JUDGE, `You may go on your own word${terms ? `: ${terms}` : ''}. Be back here when you are called, or I will send somebody.`, [{ label: 'Thank you, your honour.', pick: go(false) }, stay]);
    this.say(JUDGE, `Bail is set at $${r.amount.toLocaleString()}${terms ? `, on these terms: ${terms}` : ''}. Turn up and you get it back. Do not, and you will not.`, [
      { label: `Pay it myself ($${r.amount.toLocaleString()}, returned at trial)`, pick: go(false) },
      { label: `Call Dusty Bonds ($${bondFee(r.amount).toLocaleString()}, not returned)`, pick: go(true) },
      stay,
    ]);
  }

  /** The date has come round, and you turned up. */
  trialDay(): void {
    const b = this.store.law.bail;
    if (this.active || !b) return;
    this.active = true;
    this.iv = { ...b.iv };
    this.sleuth = b.investigator;
    this.store.crime.custody = true;
    this.court();
  }

  // ---------- Trial ----------
  private court(here = false): void {
    this.ui.showScene(null);
    const open = (then: () => void): void => { if (here) then(); else this.world.enterStage('court', 'AVERON CROWN COURT', then); };
    open(() => {
      playSfx('gavel');
      const begin = (lawyer: boolean): void => {
        const t = openTrial(this.iv, this.file, lawyer);
        this.exhibit(t, 0);
      };
      this.world.stageShot('judge');
      const pick: SceneNode['choices'] = this.iv.lawyer
        ? [{ label: 'Ms. Reyes is with me, your honour.', pick: () => begin(true) }]
        : [
          { label: `Hire Ms. Reyes to defend me ($${LAWYER_FEE})`, pick: () => { if (this.store.payFor(LAWYER_FEE, 'Lawyer')) { this.iv.lawyer = true; begin(true); } } },
          { label: 'I will defend myself.', pick: () => begin(false) },
        ];
      this.say(JUDGE, `All rise. The city of AVERON against the defendant, charged with ${chargeList(this.file)}. Ten of twelve jurors must agree to convict. Who speaks for the defence?`, pick);
    });
  }

  private exhibit(t: Trial, i: number): void {
    const p = t.exhibits[i];
    if (!p) return this.closing(t);
    this.world.stageShot(p === 'witness' || p === 'officer' ? 'witness' : 'prosecutor');
    const text = PROOFS[p].exhibit[(i + Math.round(evidence(this.file))) % PROOFS[p].exhibit.length];
    this.say(PROS, text, (Object.keys(REPLIES) as Reply[]).map((r) => ({ label: `${REPLIES[r]}.${this.sleuth && PROOFS[p].weak === r ? ' (Your investigator nods)' : ''}`, pick: () => {
      const res = defend(t, p, r);
      this.world.stageShot(res === 'strong' ? 'jury' : res === 'backfire' ? 'judge' : 'you');
      const line = res === 'strong' ? 'Two jurors write something down and one of them nods. That landed.' : res === 'backfire' ? 'Careful. The jury did not like that at all.' : r === 'concede' ? 'You let it pass. The room moves on.' : 'It gets a polite silence. Nobody looks convinced.';
      this.say(res === 'backfire' ? JUDGE : 'The jury', line, [{ label: 'Continue', pick: () => this.exhibit(t, i + 1) }]);
    } })), `<div class="jm-tag">Exhibit ${i + 1} of ${t.exhibits.length}: ${PROOFS[p].label}. Look for the weak point.</div>`);
  }

  private closing(t: Trial): void {
    this.world.stageShot('you');
    const end = (k: Closing) => () => { close(t, k); this.verdict(t); };
    this.say(JUDGE, 'The defence may close. Choose your words.', [
      { label: 'Show remorse. (Lighter sentence if convicted)', pick: end('remorse') },
      { label: 'Insist you are innocent. (Works if they trust you)', pick: end('innocent') },
      { label: 'Point at the gaps in the evidence. (Best when the case is thin)', pick: end('doubt') },
    ]);
  }

  private verdict(t: Trial): void {
    const v = vote(t);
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
      const r = verdictOf(v);
      const g = v.filter(Boolean).length;
      playSfx('gavel');
      this.world.stageShot('judge');
      if (r === 'guilty') {
        const s = sentence(this.file, t.trust, false);
        if (worst(this.file.charges)) { // more than once, and worse than most
          const ev = Math.round(evidence(this.file));
          this.say(JUDGE, `Guilty, by ${g} votes to ${12 - g}. She puts her glasses down. "In thirty years I have said the next sentence twice." The room is very quiet. "You will be taken to Blackmere, and held there for ${ROW_DAYS} days, and then you will be put to death."`, [{ label: 'Listen to it.', danger: true, pick: () => this.say(YOU, '"Look at me. Not at her, at me. We have six days, and I am very, very good at six days. We appeal. We dig. We ask for mercy. You behave, and you write to people."', [{ label: 'Go with the officers.', pick: () => { this.convict(s.sec, s.fine, 'Sentenced to death'); this.store.condemn(newRow(ev)); } }], '<div class="un-mood">If the date comes and nothing has changed, this life ends, and your game starts again from the very beginning.</div>') }], row());
          return;
        }
        this.say(JUDGE, `Guilty, by ${g} votes to ${12 - g}. I sentence you to ${inDays(courtTime(s.sec))} in ${isKilling(this.file) ? 'Blackmere, maximum security,' : 'Greywater'} and a fine of $${s.fine.toLocaleString()}.${isKilling(this.file) ? ' Bail is denied.' : ''}`, [{ label: 'Face it.', danger: true, pick: () => this.convict(s.sec, s.fine, 'Convicted') }], row());
      } else if (r === 'acquitted') {
        this.say(JUDGE, `Not guilty, by ${12 - g} votes to ${g}. You are free to go. I would rather not see you in this room again.`, [{ label: 'Walk out.', pick: () => this.free(true) }], row());
      } else {
        this.say(JUDGE, `${g} guilty, ${12 - g} not guilty. This jury is hung. You are released, but the file stays open and the detectives keep digging.`, [{ label: 'Walk out.', pick: () => this.free(false) }], row());
      }
    };
    step();
  }

  private convict(sec: number, fine: number, title: string): void {
    this.active = false;
    this.ui.showScene(null);
    this.world.endStage(false);
    this.store.convict(sec, fine, title);
    this.world.sendToJail();
  }

  private free(cleared: boolean): void {
    this.active = false;
    this.ui.showScene(null);
    this.store.release(cleared);
    this.world.endStage(true);
  }
}
