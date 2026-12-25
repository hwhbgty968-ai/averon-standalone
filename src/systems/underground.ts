// Everything below the counter: trust, crew, operations, the society under the city, and time inside.
// The rules live in bonds, ops, society and prison. This keeps the score and moves the money.

import { answer, bondOf, earn, idleLine, nameOf, nextBeat, nudge, soul, type BondSave, type Earned } from './bonds';
import { blockOf, plain } from './company';
import { evidence, newCase } from './justice';
import { FRIENDS, OPS, OP_LEVELS, TROUBLE, hopefuls, opDef, opRate, safeSize, tickOps, upgradeOp, type Hopeful, type Member, type Op } from './ops';
import { STOCKS } from './catalogs';
import type { CrimeSave } from './crime';
import type { GameStore } from './gameStore';
import { giveMomentum } from './civics';
import { VOUCHES, deed, isCorner, known, newWord, vouch, type Deed, type Word } from './street';
import { pocket } from './inside';
import { chance, courtTime, finishGym, finishWork, inDays, newPrison, tickPrison, toMax, DAY, type Bout, type JailEvent, type PrisonSave, type Way, hours } from './prison';
import { DEBT, DEBT_SEC, INFLUENCE, POT, POT_REST, TALES, TIERS, WAYS, nextTale, tier, type InfluenceId, type Tale } from './society';
import { FIRST_REST, HINTS, newThread, type Thread } from './saga';
import { newAgency, notice, type AgencySave, type Cover, type Notice } from './agency';
import { has, newDeep, tickDeep, type DeepSave, type Spy } from './deep';
import { played } from './stories';

const usd = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;

export class Underground {
  /** Rounds of the clock since the page opened, for people's patience. */
  now = 1000;
  private saveIn = 20;

  constructor(private s: GameStore) {}

  get c(): CrimeSave { return this.s.crime; }
  get bonds(): BondSave { return (this.s.life.bonds ??= {}); }
  get tier(): number { return tier(this.c.standing); }
  get prison(): PrisonSave { return (this.s.life.prison ??= newPrison()); }
  get strength(): number { return this.s.life.strength ?? 0; }
  private done(): void { this.s.save(); this.s.emit(); }
  /** The old man with the canvas bag. */
  get wick(): Thread { return (this.c.wick ??= newThread(FIRST_REST.wick)); }
  get agency(): AgencySave { return (this.c.agency ??= newAgency()); }
  get deep(): DeepSave { return (this.c.deep ??= newDeep()); }
  /** What stands between you and people who write things on cards. */
  get cover(): Cover { return { spy: has(this.c.deep, 'gsa'), press: has(this.c.deep, 'herald') || this.agency.assets.includes('press') }; }
  onNotice: (up: number, what: Notice) => void = () => {};
  /** Something you did that an office with no sign will hear about. */
  seenBy(what: Notice, k = 1): void { const up = notice(this.agency, what, this.cover, k); this.onNotice(up, what); }

  // ---------------------------------------------------------------- People

  /** What they say when you walk up, and what you could answer. */
  meet(id: string): { name: string; text: string; say: string[]; v: number } | null {
    const p = soul(id);
    if (!p) return null;
    const b = bondOf(this.bonds, id), q = nextBeat(this.bonds, id, this.now);
    return { name: nameOf(p, b), text: q ? q.ask : idleLine(p, b), say: q ? q.say.map((x) => x[0]) : [], v: b.v };
  }
  reply(id: string, pick: number): { text: string; gift: Earned | null } {
    const was = bondOf(this.bonds, id).v, text = answer(this.bonds, id, pick, this.now), gift = earn(this.bonds, id), now = bondOf(this.bonds, id).v;
    if (gift) this.give(id, gift);
    if (now !== was) this.street(id, now > was ? 'talk' : 'cold');
    this.done();
    return { text, gift };
  }
  private give(id: string, g: Earned): void {
    const c = this.c;
    if (g.gives === 'whisper' && !c.whispers.includes(id)) { c.whispers.push(id); if (c.inside) this.addStanding(3); }
    if (g.gives === 'phone') this.vouchFor(id);
    if (g.gives === 'cartel') c.cartel = true;
    if (g.gives === 'guard') this.prison.conduct = Math.min(100, this.prison.conduct + 25);
    if (g.gives === 'recruit') {
      const f = FRIENDS[id];
      if (f && !c.crew.some((m) => m.soul === id)) c.crew.push({ id: `f_${id}`, name: f.name, skill: f.skill, loyalty: 78, perk: f.perk, soul: id });
      this.vouchFor(id, true);
      this.s.toast(`${f?.name ?? 'They'} would work for you`, 'They are on your books, and in your corner.', 'success');
    }
  }
  /** Discounts and small kindnesses from people who like you. */
  likes(id: string): boolean { return bondOf(this.bonds, id).v >= 24; }

  // ---------------------------------------------------------------- First contact

  get word(): Word { return (this.c.word ??= newWord()); }
  /** Something you did that people on corners will hear about. */
  street(id: string, what: Deed): void {
    if (deed(this.word, id, what)) this.vouched(id);
    this.s.save();
  }
  private vouchFor(id: string, quiet = false): void { if (vouch(this.word, id)) this.vouched(id, quiet); }
  /** Told to you face to face the next time you speak. */
  vouchLine: string | null = null;
  private vouched(id: string, quiet = false): void {
    if (this.c.contact) return;
    if (isCorner(id)) this.vouchLine = VOUCHES[id];
    if (known(this.word)) { this.tipped(); return; }
    if (!quiet || isCorner(id)) this.s.toast('Somebody vouched for you', 'One name is a rumour. Two is a reference. Someone else out there would have to say the same.', 'success');
  }

  /** Two people have answered for you. That does not open anything: it tells you where to stand. */
  private tipped(): void {
    const t = this.wick;
    if (t.met) return;
    t.rest = Math.min(t.rest, 20); t.hints = HINTS.wick.length;
    this.s.toast('A note under your door', '"Two people answered for you. That is a start. There is an old man who robs the bank on Cedar Clock Square, in bank hours. Be useful to him."', 'success');
    this.done();
  }
  /** Somebody who lives down there has decided about you. The menus stop pretending. */
  trusted(): void {
    const c = this.c;
    c.contact = c.invited = true;
    this.done();
  }

  // ---------------------------------------------------------------- Operations

  openOp(type: string, name: string, site: string, front: string): string | null {
    const d = OPS.find((o) => o.id === type), c = this.c;
    if (!d) return 'Unknown operation.';
    if (c.rep < d.rep) return `People need to know you first. ${d.rep} respect.`;
    if (!plain(name)) return 'Give it a name first.';
    if (!blockOf(site)) return 'Pick a block first.';
    if (this.s.takenBlocks().has(site)) return 'You already have a place on that block.';
    if (!this.s.payDirty(d.cost)) return `Setting up costs ${usd(d.cost)}.`;
    c.ops.push({ id: `op${c.seq++}`, type, name: plain(name), site, level: 1, safe: 0, heat: 0, shut: 0, earned: 0, ...(front ? { front } : {}) });
    this.s.toast(plain(name), c.crew.some((m) => !m.op) ? 'It is ready. Put somebody in charge of it.' : 'It is ready, but it needs somebody to run it. Find people you can trust.', 'success');
    this.done();
    return null;
  }
  op(id: string): Op | undefined { return this.c.ops.find((o) => o.id === id); }
  opAt(site: string): Op | undefined { return this.c.ops.find((o) => o.site === site); }

  /** Take what is in the safe. Going yourself is free; a runner keeps a tenth. */
  collect(id: string, runner = false): number {
    const o = this.op(id);
    if (!o || o.safe < 1) return 0;
    const n = Math.floor(o.safe * (runner ? 0.9 : 1));
    o.safe = 0;
    if (!runner) for (const m of this.c.crew) if (m.op === id) m.loyalty = Math.min(100, m.loyalty + 2); // you turned up
    this.s.addDirty(n, `${o.name}: safe emptied`);
    return n;
  }
  expand(id: string): void {
    const o = this.op(id);
    if (!o || o.level >= OP_LEVELS || !this.s.payDirty(upgradeOp(o))) return;
    o.level++;
    this.s.toast(o.name, `Bigger room, better locks. Level ${o.level}.`, 'success');
    this.done();
  }
  setFront(id: string, biz: string): void {
    const o = this.op(id);
    if (!o) return;
    if (biz) o.front = biz; else delete o.front;
    this.done();
  }
  closeOp(id: string): void {
    const o = this.op(id), c = this.c;
    if (!o) return;
    const n = Math.floor(o.safe + opDef(o.type).cost * 0.35);
    c.ops = c.ops.filter((q) => q !== o);
    for (const m of c.crew) if (m.op === id) delete m.op;
    this.s.addDirty(n, `${o.name} sold on`);
  }
  settleTrouble(id: string, i: number): { text: string; good: boolean } | null {
    const o = this.op(id);
    if (!o?.trouble) return null;
    const a = TROUBLE[o.trouble.kind].answers(o)[i], before = o.trouble;
    const r = a.do(o, this.c.crew, Math.random);
    if (r.pay) { const from = Math.min(o.safe, r.pay); o.safe -= from; if (r.pay > from && !this.s.payDirty(r.pay - from)) { o.trouble = before; return { text: 'You do not have that much on you. They are still waiting.', good: false }; } }
    delete o.trouble;
    this.done();
    return { text: r.text, good: r.good };
  }

  // ---------------------------------------------------------------- Crew

  get hopefuls(): Hopeful[] { return hopefuls(this.c.rep, this.c.face).filter((h) => !this.c.crew.some((m) => m.id === h.id)); }
  recruit(h: Hopeful): void {
    if (this.c.crew.length >= 14 || !this.s.payDirty(h.fee)) return;
    const { fee: _fee, ...m } = h;
    this.c.crew.push(m);
    this.s.toast(h.name, 'They want to know where to be, and when. That is a good sign.', 'success');
    this.done();
  }
  assign(id: string, op: string): void {
    const m = this.c.crew.find((q) => q.id === id);
    if (!m) return;
    if (op) m.op = op; else delete m.op;
    this.done();
  }
  bonus(id: string): void {
    const m = this.c.crew.find((q) => q.id === id);
    if (!m || m.loyalty >= 100 || !this.s.payDirty(this.bonusCost(m))) return;
    m.loyalty = Math.min(100, m.loyalty + 14);
    this.done();
  }
  bonusCost(m: Member): number { return 150 + m.skill * 110; }
  letGo(id: string): void { this.c.crew = this.c.crew.filter((m) => m.id !== id); this.done(); }

  // ---------------------------------------------------------------- Below

  /** Whether anybody would answer if you knocked. Only one person can arrange that. */
  get ready(): boolean { return !this.c.inside && this.c.invited; }
  /** The first knock. Answering wrong only costs you some pride and a minute. */
  welcome(): void {
    const c = this.c;
    c.inside = c.contact = c.invited = true;
    if (!c.ways.includes('steel')) c.ways.push('steel');
    this.addStanding(6 + (played(this.s.story, 'vesper') ? 10 : 0));
    this.done();
  }
  findWay(id: string): void {
    const c = this.c, w = WAYS.find((q) => q.id === id);
    if (!w || c.ways.includes(id)) return;
    c.ways.push(id);
    this.addStanding(4);
    this.s.toast(w.name, `${w.found} Another way down.`, 'success');
    this.done();
  }
  addStanding(n: number): void {
    const c = this.c, was = this.tier;
    c.standing += n;
    c.favour += n;
    if (this.tier > was) { this.s.toast(TIERS[this.tier][1], TIERS[this.tier][2], 'success'); }
  }
  potWait(): number { return Math.ceil(this.c.rest.pot ?? 0); }
  feedPot(i: number): void {
    const p = POT[i];
    if (this.potWait() || !this.s.payDirty(p.cost)) return;
    this.c.rest.pot = POT_REST;
    this.addStanding(p.gain);
    this.s.toast('Into the pot', ['Forty people eat tonight. Nobody asks who paid.', 'There will be meat in it until Thursday.', 'The Cook looks at the money, then at you, and for once does not say anything.'][i], 'success');
    this.done();
  }
  /** Why you cannot ask for this right now, or nothing if you can. */
  cannot(id: InfluenceId): string {
    const q = INFLUENCE.find((x) => x.id === id)!, c = this.c, rest = Math.ceil(c.rest[id] ?? 0);
    if (this.tier < q.tier) return `For ${TIERS[q.tier][1]} and above`;
    if (rest > 0) return `Not again for ${rest}s`;
    if (c.favour < q.cost) return `Needs ${q.cost} favour`;
    if (id === 'file' && evidence(c.case) <= 0) return 'There is no file on you';
    if (id === 'judge' && c.judge) return 'Already arranged';
    if (id === 'debt' && !c.debt) return 'You owe nobody';
    if (id === 'votes' && !(this.s.civics.running && this.s.civics.phase !== 'term')) return 'Only while you are standing for election';
    return '';
  }
  ask(id: InfluenceId): void {
    if (this.cannot(id)) return;
    const q = INFLUENCE.find((x) => x.id === id)!, c = this.c;
    c.favour -= q.cost;
    c.rest[id] = q.rest;
    if (q.sec) c.on[id] = q.sec;
    let say = q.text;
    if (id === 'judge') { c.judge = true; say = 'She takes her tea without sugar, and she owes somebody down here a great deal.'; }
    if (id === 'file') { c.case = newCase(); say = 'A cleaner found it in a bin. She empties a lot of bins.'; }
    if (id === 'debt') { delete c.debt; say = 'A bowl of soup was sent to the Varelas. They sent back the bowl, washed. That is the end of it.'; }
    if (id === 'votes') giveMomentum(this.s.civics, 'you', 0.45);
    if (id === 'tip') {
      const def = STOCKS[Math.floor(Math.random() * STOCKS.length)];
      c.tip = { ticker: def.ticker, left: 6 };
      say = `Somebody who empties the bins at ${def.name} says to buy ${def.ticker}. Soon, and not for long.`;
    }
    this.s.toast(q.name, say, 'success');
    this.done();
  }
  tale(who: string): Tale | null { return nextTale(who, this.c.standing, this.c.tales, (id) => played(this.s.story, id)); }
  heard(t: Tale): void {
    this.c.tales.push(t.id);
    this.addStanding(5);
    if (this.c.tales.length === TALES.length) this.s.pushNews('City', 'Free kitchen opens in the old town', 'Nobody will say who pays for it. The soup is described as "ninety years old, in a good way".');
    this.done();
  }
  /** How much extra custom the people below are sending. */
  get custom(): number { return (this.c.on.custom ? 1.3 : 1) * (this.tier >= 4 ? 1.08 : 1) * (has(this.c.deep, 'hall') ? 1.06 : 1) * (this.c.agency?.assets.includes('bank') ? 1.05 : 1); }
  /** How long the police go on looking, next to how long they would like to. */
  get vigor(): number { return (this.blind ? 0.5 : 1) * (has(this.c.deep, 'control') ? 0.67 : 1) * (this.c.agency?.on.lights ? 0.5 : 1) * (this.c.agency?.assets.includes('police') ? 0.8 : 1); }
  /** Anybody of yours who has just been found out. */
  onBurnt: (s: Spy) => void = () => {};
  get blind(): boolean { return (this.c.on.blind ?? 0) > 0; }

  // ---------------------------------------------------------------- Once a second

  /** Runs whether or not you are free to enjoy it. Returns true if somebody is coming to collect. */
  tick(): boolean {
    const c = this.c, s = this.s;
    this.now++;
    for (const r of [c.rest, c.on]) for (const k of Object.keys(r)) if ((r[k] -= 1) <= 0) delete r[k];
    if (this.now % 420 === 0) c.face++;
    let collect = false;
    if (c.debt && --c.debt.left <= 0) {
      collect = true;
      c.debt.left = 300;
      c.debt.sum = Math.round(c.debt.sum * 1.25);
      s.toast('The Varelas', `You are late. It is ${usd(c.debt.sum)} now, and they have sent somebody to say so.`, 'error');
    } else if (c.debt?.left === 120) s.toast('The Varelas', `Two minutes left to pay ${usd(c.debt.sum)}. They would hate for you to forget.`, 'warning');
    if (c.deep) {
      const burnt = tickDeep(c.deep);
      if (burnt) { this.seenBy('spy'); this.onBurnt(burnt); s.save(); s.emit(); }
      // A page goes missing every few minutes
      if (has(c.deep, 'court') && this.now % 45 === 0) { const p = c.case.proof as Record<string, number>, k = Object.keys(p).find((q) => p[q] > 0); if (k && (p[k] = Math.max(0, p[k] - 0.1)) < 0.05) delete p[k]; }
    }
    if (!c.ops.length && !c.crew.length) return collect;
    const ev = s.getMetrics().businessEvals;
    const r = tickOps(c.ops, { crew: c.crew, cover: Math.min(0.95, (this.tier >= 2 ? 0.25 : 0) + (this.blind ? 1 : 0) + (has(c.deep, 'hall') ? 0.15 : 0)), peace: !!c.on.peace, warned: this.tier >= 3 || !!c.agency?.assets.includes('below'), wash: (b) => (ev[b]?.grossRevenuePerSec ?? 0) * 0.6, rnd: Math.random });
    if (r.washed) s.state.cash = Math.round((s.state.cash + r.washed) * 100) / 100;
    for (const e of r.events) {
      if (e.type === 'raid') {
        s.toast(`Raid: ${e.op.name}`, e.warned ? 'Somebody rang ten minutes before. They found an empty room and a warm kettle.' : `Police took ${usd(e.lost)} from the safe.${e.caught ? ` ${e.caught.name} was arrested, and has said nothing.` : ''}`, e.warned ? 'warning' : 'error');
        if (!e.warned) this.seenBy('raid');
        if (!e.warned) s.pushNews('Crime', 'Police raid city address', 'Officers carried out boxes for an hour. Neighbours say they never noticed a thing.');
      } else if (e.type === 'trouble') { s.toast(`${e.op.name}: ${TROUBLE[e.op.trouble!.kind].title.toLowerCase()}`, 'It will not wait long. Open Underworld, then Operations.', 'warning'); }
      else if (e.type === 'hit') s.toast(e.op.name, `Nobody answered, so they helped themselves. ${usd(e.lost)} is gone.`, 'error');
      else if (e.type === 'full') s.toast(e.op.name, 'The safe is full. Nothing more fits until you empty it.', 'warning');
      else s.toast(`${e.m.name} is gone`, `So is ${usd(e.took)}. You could have seen it coming.`, 'error');
    }
    if (r.events.length || --this.saveIn <= 0) { this.saveIn = 20; s.save(); if (r.events.length) s.emit(); }
    return collect;
  }
  /** The next move of a share you were told about. */
  nudgeStock(ticker: string): number {
    const t = this.c.tip;
    if (!t || t.ticker !== ticker) return 0;
    if (--t.left <= 0) delete this.c.tip;
    return 0.055;
  }
  payDebt(): void {
    const c = this.c;
    if (!c.debt || !this.s.payDirty(c.debt.sum)) return;
    delete c.debt;
    nudge(this.bonds, 'grey', 6);
    this.s.toast('The Varelas', 'Paid. A man counts it, nods, and forgets your face on purpose.', 'success');
    this.done();
  }

  // ---------------------------------------------------------------- Inside

  /** The doors close. `max` for people the court is properly afraid of. */
  lockUp(sec: number, max: boolean): number {
    const l = this.s.life, c = this.c;
    if (c.judge) { c.judge = false; sec = Math.max(DAY, Math.round(sec / 2 / DAY) * DAY); this.s.toast('A word with the judge', 'She read your file twice, sighed, and halved it.', 'success'); }
    l.jailSec = sec;
    l.prison = newPrison(max);
    pocket(l.prison).purse = 40; // all they let you keep
    l.lawyerUsed = false;
    return sec;
  }
  convictFor(sec: number, killing: boolean): number { return this.lockUp(courtTime(sec), killing); }

  tickInside(): JailEvent[] {
    const p = this.prison, ev = tickPrison(p);
    if (ev.includes('max')) { this.s.life.jailSec = (this.s.life.jailSec ?? 0) + DAY; this.s.toast('The block', 'You were moved in the night. One extra day, one hour of daylight, and a door with no handle.', 'error'); }
    if (ev.includes('back')) this.s.toast('Back to the wing', 'Somebody signed a form. You get your own shoes back.', 'success');
    if (ev.length) this.s.save();
    return ev;
  }
  work(b: Bout): string {
    const r = finishWork(this.prison, b), l = this.s.life;
    if (!r) return 'You have done your shift for today.';
    l.jailSec = Math.max(1, (l.jailSec ?? 1) - r.off);
    if (b.hits) this.s.law.worked = true; // the parole board hears about it
    pocket(this.prison).purse += r.pay;
    l.energy = Math.max(0, l.energy - 8);
    this.done();
    return b.hits / b.of > 0.7 ? `Good work. About ${hours(r.off)} off your sentence, and $${r.pay} in your envelope.` : b.hits ? `It will do. About ${hours(r.off)} off, and $${r.pay}.` : 'The foreman looks at what you made for a long time. "What is it?" he says.';
  }
  train(b: Bout): string {
    const l = this.s.life, g = finishGym(this.prison, b, this.strength);
    if (g === null) return 'Your arms have stopped replying to letters. Tomorrow.';
    l.strength = Math.min(100, this.strength + g);
    l.energy = Math.max(0, l.energy - 10);
    this.done();
    return g > 0 ? `Strength ${Math.round(l.strength)}. You will hit harder in here, and out there.` : 'You mostly held it and looked at it.';
  }
  eat(): string {
    const p = this.prison, l = this.s.life, today = Math.floor(p.clock / DAY);
    if (p.ate === today) return 'One tray each. The man with the ladle has a very good memory.';
    p.ate = today;
    l.hunger = Math.min(100, l.hunger + 45);
    this.done();
    return 'Stew. It is grey, and hot, and gone before you can form an opinion.';
  }
  /** A fight in the yard. */
  backDown(): void { this.prison.name = Math.max(0, this.prison.name - 6); this.done(); }
  talkDown(): void { this.prison.name = Math.min(100, this.prison.name + 5); this.prison.conduct = Math.min(100, this.prison.conduct + 3); this.done(); }

  odds(w: Way): number { return chance(w, { crew: this.c.crew.filter((m) => !m.away), cartel: !!this.c.cartel && !this.c.debt, standing: this.c.standing, strength: this.strength, max: this.prison.max, file: this.prison.pocket?.file }); }
  plan(w: Way): void {
    if (this.odds(w) <= 0) return;
    this.prison.plan = w;
    this.done();
  }
  /** Tonight. Returns how it went, and settles what it cost. */
  breakout(rnd: () => number = Math.random): { way: Way; ok: boolean } {
    const p = this.prison, w = p.plan ?? 'alone', ok = rnd() < this.odds(w), c = this.c, l = this.s.life;
    delete p.plan;
    p.tries++;
    const team = c.crew.filter((m) => m.loyalty >= 55 && !m.away);
    if (ok) {
      const law = this.s.law;
      Object.assign(law, { fugitive: true, owed: law.remand ? 0 : l.jailSec ?? 0, escapes: law.escapes + 1, count: 0, remand: false }); // out, but not forgiven
      l.jailSec = 0;
      l.noBail = false;
      if (p.row) law.row = p.row;
      const where = p.black ? 'Blackmere' : 'Greywater';
      delete l.prison;
      this.seenBy('breakout');
      c.rep += w === 'below' ? 6 : 12;
      if (w === 'cartel') c.debt = { sum: DEBT + Math.round(c.rep * 60), left: DEBT_SEC };
      if (w === 'below') { c.favour = Math.max(0, c.favour - 20); if (!c.inside) this.welcome(); }
      if (w === 'crew') for (const m of team) m.loyalty = Math.min(100, m.loyalty + 6);
      this.s.pushNews('Crime', `Prisoner missing at ${where}`, w === 'cartel' ? 'A wall is also missing.' : w === 'below' ? 'Guards found the cell locked, the bed made, and an empty soup bowl.' : 'The governor said he was "extremely disappointed", twice.');
    } else {
      toMax(p, 2);
      if (p.pocket) p.pocket.file = false;
      l.jailSec = (l.jailSec ?? 0) + (this.s.law.remand ? 60 : DAY * 2);
      l.noBail = true;
      p.conduct = Math.max(p.conduct - 20, 21);
      if (w === 'crew' && team.length) { const m = team[Math.floor(rnd() * team.length)]; m.away = 360; this.s.toast(m.name, 'They did not get away. They have not given your name.', 'warning'); }
      this.s.toast('Caught', `Two more days, ${p.black ? 'in Blackmere' : 'in the block'}. ${inDays(l.jailSec)} left.`, 'error');
    }
    this.done();
    return { way: w, ok };
  }

  rate(o: Op): number { return opRate(o, this.c.crew) * 60; }
  size(o: Op): number { return safeSize(o); }
}
