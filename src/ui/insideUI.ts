import { playSfx } from '../systems/audio';
import type { GameStore } from '../systems/gameStore';
import {
  APPEAL, DIG, FETCH, GOODS, SEEN_AT, STRIKES, appealOdds, buy, canPay, dug, finish, has, lastCall, letterOdds, link, linked, lose, nextFavour, outHour, pocket, price, search, tickRow, toBlackmere,
  type Good, type Item, type Pay,
} from '../systems/inside';
import { lifeOf } from '../systems/chat';
import { being, memory } from '../systems/people';
import { DAY, MAX_DAYS, behave, inDays, period, untilNext, type Bout } from '../systems/prison';
import type { CityWorld } from '../world/cityWorld';
import type { Agent } from '../world/jail';
import type { SceneNode } from './justiceFlow';
import type { PeopleUI } from './peopleUI';

type Choice = SceneNode['choices'][number];
interface Host { showScene: (n: SceneNode | null) => void; busy: () => boolean; close: () => void; readonly showing: string | null }
const usd = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;
const safe = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const many = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;
/** Things you can do without a phone. */
const PAPER = ['Law', 'Save', 'Dialogue', 'Venue'];

/** What prison takes off you, and who will sell it back. */
export class InsideUI {
  private wasMax: boolean | null = null;
  private walking = false;
  private boots = 0;
  constructor(private ui: Host, private st: GameStore, private world: CityWorld, private people: PeopleUI, private bout: (title: string, text: string, verb: string, rounds: number, width: number, done: (b: Bout) => void) => void) {
    world.jailSite = () => { const p = st.life.prison; return !p?.black ? 'grey' : p.row ? 'row' : 'black'; };
  }
  private get p() { return this.st.under.prison; }
  private get k() { return pocket(this.p); }
  private say(speaker: string, text: string, choices: Choice[], html = '', input?: SceneNode['input']): void { this.ui.showScene({ speaker, text, choices, html, input }); }
  private bye(label = 'Leave it.'): Choice { return { label, pick: () => { this.ui.showScene(null); this.st.save(); } }; }

  // ---------------------------------------------------------------- The phone they took
  /** Why this cannot be opened just now, or null. */
  barred(tab: string): [string, string] | null {
    if (!this.world.isJailed() || PAPER.includes(tab)) return null;
    if (tab === 'Bag') { this.pockets(); return ['', '']; }
    const k = this.k;
    if (k.phone === null) return ['No phone in here', this.p.black ? 'It is in a bag, in a box, in a building you are not in.' : 'They took it off you at the gate, with your belt. Somebody on the wing always knows somebody.'];
    if (!linked(k)) return ['Still linking', `It has found ${Math.round(k.phone * 100)}% of your old phone. It goes faster when nobody in uniform is near.`];
    if (this.world.guardGap() < SEEN_AT) { this.taken('The screen lit up your whole face.'); return ['', '']; }
    return null;
  }
  private taken(how: string): void {
    const got = lose(this.k);
    behave(this.p, -15); playSfx('clang');
    this.world.say('A guard', 'Is that a PHONE? Give it here. Give it here. Thank you.');
    this.st.toast('They took it', `${how} ${got.map((g) => g[0].toUpperCase() + g.slice(1)).join(', ')} gone, and your conduct with it.`, 'error');
    this.st.save();
  }
  hud(): string {
    const k = this.k, p = this.p, bits = [usd(k.purse), ...(k.meals ? [many(k.meals, 'meal')] : []), ...(k.owed ? [many(k.owed, 'favour')] : [])];
    const phone = k.phone === null ? '' : linked(k) ? 'Phone linked' : `Phone ${Math.round(k.phone * 100)}%${this.world.guardGap() < 5 ? ', hidden' : ''}`;
    return `<i>${bits.join(' · ')}</i>${phone ? `<i>${phone}</i>` : ''}${k.job ? `<i>${this.jobLine()}</i>` : ''}${p.row ? `<i class="row-left">${this.rowLeft()}</i>` : ''}`;
  }
  private rowLeft(): string { const n = Math.ceil((this.p.row?.left ?? 0) / DAY); return n <= 1 ? 'Last day' : `${n} days to the date`; }
  private jobLine(): string { const j = this.k.job!; return j.kind === 'fetch' ? `Bring Magpie: ${FETCH[j.item].is === 'soap' ? 'soap' : `a ${FETCH[j.item].is}`}, from ${FETCH[j.item].where}` : j.kind === 'carry' ? `Hand the parcel to ${j.name}` : `Knock ${j.name} down`; }
  private pockets(): void {
    const k = this.k, p = this.p;
    this.say('Your pockets', `${usd(k.purse)} in prison money, ${many(k.meals, 'wrapped-up meal')}, and ${k.owed ? `${many(k.owed, 'favour')} you are owed` : 'nobody who owes you anything'}.${k.phone !== null ? ` A phone the size of your thumb${linked(k) ? ', with your whole life in it.' : `, ${Math.round(k.phone * 100)}% linked.`}` : ''}${k.file ? ' A file, up your sleeve, cold.' : ''}`, [
      ...(k.meals ? [{ label: 'Eat one of the meals.', pick: () => { k.meals--; this.st.socialAction({ hunger: 40, label: 'Something you saved' }); this.pockets(); } }] : []),
      this.bye('Put it all back.'),
    ], k.job ? `<div class="un-mood">${this.jobLine()}.</div>` : p.clock < k.quiet ? '<div class="un-mood">Nobody is searching your cell this week.</div>' : '');
  }

  // ---------------------------------------------------------------- Magpie
  /** Extra things to say to somebody on the wing. */
  also(a: Agent): Choice[] {
    const k = this.k, j = k.job;
    if (a.kind === 'guard') return [];
    if (a.id === 'magpie') return [{ label: 'What have you got?', pick: () => this.shop(false) }];
    return [
      ...(j?.kind === 'carry' && j.who === a.id ? [{ label: 'This is from Magpie.', pick: () => { finish(this.p); playSfx('coin'); this.people.think(a.b, 4); this.say(a.name, 'It goes up a sleeve so fast that you are not sure you were ever holding it. "Never met you," they say, warmly.', [this.bye('Met who?')]); } }] : []),
      { label: 'Who do I see about getting things?', pick: () => this.say(a.name, this.world.jail?.folk.some((q) => q.id === 'magpie') ? '"Magpie. Do not say I said. He takes money, he takes food, and if you have neither he takes favours." They look at the ceiling. "He will find you a phone, if you can wait for it to wake up."' : '"No idea what you mean," they say.', [{ label: 'Thank you.', pick: () => this.ui.showScene(null) }]) },
    ];
  }
  /** Somebody went down. Maybe somebody wanted them to. */
  floored(a?: Agent): void { const j = this.k.job; if (j?.kind === 'thump' && a?.id === j.who) { finish(this.p); this.world.say('Magpie', 'I did not see that. I did not see it beautifully.'); this.st.toast('A favour done', 'Magpie owes you one.', 'success'); } }

  private shop(dear: boolean, said = ''): void {
    const k = this.k, who = dear ? 'The vent' : 'Magpie', ways: Pay[] = dear ? ['money', 'food'] : ['money', 'food', 'favour'];
    const word = (g: Good, how: Pay): string => { const n = price(g, how, dear); return how === 'money' ? usd(n) : how === 'food' ? many(n, 'meal') : many(n, 'favour'); };
    const list = (Object.keys(GOODS) as Good[]).filter((g) => !has(k, g));
    const row = list.map((g) => `<div class="goods"><b>${GOODS[g].name}</b><span>${GOODS[g].text}</span><em>${ways.map((h) => word(g, h)).join(' or ')}</em></div>`).join('');
    this.say(who, said || (dear ? '"Voss," says the vent. "I can get things. It is further, so it is double, and I do not need favours, I am in a box."' : '"Welcome, welcome. Everything here fell off something." He does not stop looking over your shoulder. "Money, food, or do me a good turn."'), [
      ...list.flatMap((g) => ways.filter((h) => canPay(k, g, h, dear)).slice(0, 1).map((h) => ({ label: `${GOODS[g].name}, for ${word(g, h)}.`, pick: () => { if (buy(this.p, g, h, dear)) { playSfx('coin'); this.got(g, dear); } } }))),
      ...(dear ? [] : [k.job ? { label: 'About that favour.', pick: () => this.favour() } : { label: 'I have nothing. What do you need doing?', pick: () => { const l = (this.world.jail?.inmates ?? []).filter((q) => q.id !== 'magpie' && !q.npc); k.job = nextFavour(l); this.favour(); } }]),
      this.bye('Just looking.'),
    ], `<div class="un-mood">You have ${usd(k.purse)}, ${many(k.meals, 'meal')}${dear ? '' : ` and ${many(k.owed, 'favour')}`}.</div>${row}`);
  }
  private got(g: Good, dear: boolean): void {
    if (g === 'noodles') this.st.socialAction({ hunger: 35, mood: 4, label: 'Noodles' });
    if (g === 'pills') { this.st.life.health = Math.min(100, this.st.life.health + 50); this.st.emit(); }
    this.st.save();
    if (g === 'phone') { this.say(dear ? 'The vent' : 'Magpie', '"It is asleep. Everything on your old one has to come across, a bit at a time, and it is shy. Keep it away from uniforms, do not open it in front of anybody, and for the love of God turn off the ringtone."', [this.bye('How long?')]); return; }
    this.shop(dear, { noodles: '"Enjoy. Do not ask about the date on the packet, it is a very personal question."', pills: '"One at a time. Or do not. I am not a doctor, and neither is he."', word: '"Consider it said."', file: '"Never seen it before. Never seen YOU before."' }[g]);
  }
  private word(i: Item): string { return i === 'book' ? 'paperback' : i; }
  private favour(): void {
    const k = this.k, j = k.job!, held = this.world.loose.held?.name ?? '';
    if (j.kind === 'fetch') {
      const f = FETCH[j.item], hit = held.includes(this.word(j.item));
      this.say('Magpie', hit ? `"Is that... is that it? Look at you." He looks at the ${f.is} as if it were a baby.` : `"Bring me ${f.is === 'soap' ? 'some soap' : `a ${f.is}`}. Try ${f.where}. ${f.why}"`, hit ? [{ label: 'Hand it over.', pick: () => { this.world.loose.lose(); finish(this.p); playSfx('coin'); this.shop(false, '"I owe you one. I never forget those. It is the only thing I never forget."'); } }] : [this.bye('I will see what I can find.'), { label: 'Something else.', pick: () => { k.job = null; this.shop(false, '"Fussy. All right."'); } }]);
      return;
    }
    this.say('Magpie', j.kind === 'carry' ? `"This goes to ${j.name}. Do not open it, do not shake it, do not be holding it at roll call."` : `"${j.name} owes me, and has been laughing about it. I would like the laughing to stop. In your own time, but where people can see."`, [this.bye(j.kind === 'carry' ? 'Give it here.' : 'We will see.'), { label: 'Not that.', pick: () => { k.job = null; this.shop(false, '"Then it is money or biscuits, my friend."'); } }]);
  }

  // ---------------------------------------------------------------- Every second inside
  second(ticked: boolean, bell: boolean): void {
    const st = this.st, p = this.p, k = this.k, slot = period(p.clock).id;
    if (this.wasMax !== null && p.max && !this.wasMax && !p.black) {
      p.strikes = (p.strikes ?? 0) + 1;
      if (p.strikes > STRIKES) { toBlackmere(p, 3); st.toast('Maximum security', 'Three times in the block. Greywater has given up on you. The van to Blackmere is outside.', 'error'); st.save(); }
    }
    this.wasMax = p.max;
    this.world.loose.wants = k.job?.kind === 'fetch' ? this.word(k.job.item) : '';
    if (this.ui.showing && linked(k) && !PAPER.includes(this.ui.showing) && this.world.guardGap() < SEEN_AT) {
      if (++this.boots === 1) { playSfx('step'); st.toast('Boots', 'Somebody in uniform is coming. Put it away.', 'warning'); }
      if (this.boots > 3) { this.boots = 0; this.ui.close(); this.taken('You did not hear the boots.'); }
    } else this.boots = 0;
    if (!ticked) return;
    const r = link(k, 1, this.world.guardGap());
    if (r === 'step') { playSfx('step'); st.toast('Linking', `${Math.round((k.phone ?? 0) * 100)}%. ${['', 'It knows your name.', 'It has found your photographs.', 'It has found your bank. It looks impressed.'][Math.floor((k.phone ?? 0) * 4)]}`, 'info'); }
    if (r === 'done') { playSfx('beep'); st.toast('Linked', 'Messages, money, your businesses: all of it, on a phone the size of a thumb. Never in front of a guard.', 'success'); st.save(); }
    if (bell && slot === 'roll') { const got = search(p); if (got) { if (got.length) { behave(p, -12); st.toast('Your cell was searched', `They found ${got.join(' and ')}.`, 'error'); } else this.world.say('A guard', 'Cell search. Nothing. That is somehow more suspicious.'); } }
    if (bell && slot === 'free' && !p.black && !this.ui.busy()) this.visit();
    if (p.row) this.rowSecond();
  }
  /** The meal in front of you, or later. */
  save(): Choice[] { const k = this.k, day = Math.floor(this.p.clock / DAY); return k.saved === day ? [] : [{ label: 'Wrap up the rest for later.', pick: () => { k.saved = day; k.meals++; this.say('Dessert', 'It goes inside your shirt, warm, in a page of last week\'s news. In here that is a wage.', [this.bye('Walk normally.')]); } }]; }

  /** Somebody took two buses. */
  private visit(): void {
    const l = this.st.life, day = Math.floor(this.p.clock / DAY), pals = (l.pals ?? []).filter((q) => memory(l.people ?? {}, q.s).f >= 30), q = pals[day % Math.max(1, pals.length)];
    if (!q || this.visited === day || day % 2 === 1) return;
    this.visited = day;
    const b = being(q.s), food = lifeOf(b).food.split(/[.,]/)[0], k = this.k;
    playSfx('bell');
    this.say(b.first, `Visiting hour. ${b.first} is on the other side of the table, with both hands flat on it, because of the sign. "Two buses," they say. "And a man on the second one with a goose. How are you? Do not say fine."`, [
      { label: 'Better for seeing you.', pick: () => { this.people.think(b, 6); k.meals++; k.purse += 40; this.st.socialAction({ mood: 14, label: 'A visitor' }); this.say(b.first, `They have brought ${food}, which has been searched, and forty dollars, which has not. "Eat it today," they say. "Promise."`, [this.bye('Promise.')]); } },
      { label: 'You should not have come.', pick: () => { this.people.think(b, -6); this.say(b.first, '"No," they say, after a while. "Probably not." They leave the forty dollars anyway.', [{ label: 'Watch them go.', pick: () => { k.purse += 40; this.ui.showScene(null); } }]); } },
    ]);
  }
  private visited = -1;

  // ---------------------------------------------------------------- Blackmere
  spot(id: string): boolean {
    const p = this.p, st = this.st, slot = period(p.clock).id;
    if (id === 'black_voss' || id === 'black_vent') { this.shop(true); return true; }
    if (id === 'black_quill') { this.say('Quill', '"Two thousand and nine," he says, without looking round. "Bricks. In the wall. There is one missing, and I am going to find out who has it."', [this.bye('Good luck.')]); return true; }
    if (id === 'black_lamb' || id === 'row_vent') { this.lamb(); return true; }
    if (id === 'black_eat') { this.say('The slot', st.under.eat().replace('The man with the ladle', 'The hand in the slot'), [...this.save(), this.bye('Push the tray back.')]); return true; }
    if (id === 'black_bar') { if (outHour(slot)) this.bout('The cage', 'Pull when the light is in the gold. That is the sky up there. That is all of it.', 'Pull', 5, 0.14, (b) => this.say('The cage', st.under.train(b), [this.bye('Look up.')])); return true; }
    if (id === 'black_glass') { this.reyes(); return true; }
    if (id === 'black_desk' || id === 'row_desk') { this.desk(); return true; }
    if (id === 'black_bunk' || id === 'row_bunk') {
      const s = Math.max(1, Math.min(untilNext(p.clock), (st.life.jailSec ?? 2) - 1, p.row ? Math.max(1, p.row.left - 1) : 1e9));
      p.clock += s; st.life.jailSec = Math.max(1, (st.life.jailSec ?? 1) - s);
      if (!p.row) p.maxLeft = Math.max(1, p.maxLeft - s); else tickRow(p.row, s);
      st.socialAction({ energy: 25, mood: -2, label: 'Sleep' });
      st.toast('The lights do not go off', p.row ? `${this.rowLeft()}.` : `${inDays(p.maxLeft)} before they look at your file again.`, 'info');
      return true;
    }
    return false;
  }
  private desk(): void {
    const p = this.p, r = p.row;
    this.say('Paper and a very short pencil', r ? `${this.rowLeft()}. The pencil is the length of a tooth, so that it cannot be anything else.` : 'You could write to somebody. You could draw a window.', [
      ...(r ? [{ label: 'My case. What is left?', pick: () => this.reyes() }, { label: 'Write to the people I hurt.', pick: () => this.sorry() }] : []),
      { label: 'Think about leaving.', pick: () => { this.ui.showScene(null); this.plans(); } },
      this.bye('Put the pencil down.'),
    ]);
  }
  /** Set by whoever knows the ways out. */
  plans: () => void = () => {};

  // ---------------------------------------------------------------- The row
  private lamb(): void {
    const r = this.p.row;
    this.say('Mr Lamb', r ? '"First week is the worst," he says, kindly, "and then you find there is not a second one, usually, so there is that. Write to people. Have your lawyer dig before she asks. They do read the letters, you know. I got nineteen years out of letters."' : '"You are not one of ours," he says. "Good. Go and stand somewhere else, quickly, before they get the paperwork wrong."', [this.bye('Thank you, Mr Lamb.')]);
  }
  private friends(): number { const l = this.st.life; return Object.values(l.people ?? {}).filter((m) => m.f >= 40).length; }
  private reyes(): void {
    const p = this.p, r = p.row, st = this.st;
    if (!r) { this.say('Ms Reyes', `She puts her palm on the glass, notices, and takes it off again. "${inDays(p.maxLeft)}, and then they have to look at your file. Be dull. Be so dull that they read it twice to check it is open."`, [this.bye('Hang up.')]); return; }
    const say = (q: number): string => (q > 0.6 ? 'better than even' : q > 0.4 ? 'about even' : q > 0.25 ? 'poor' : 'very poor'), a = appealOdds(r, p.conduct), l = letterOdds(r, p.conduct, this.friends());
    this.say('Ms Reyes', `"There are three doors. I can appeal, once. The President can sign a letter, once. And I can find something new before we knock on either." She has not slept. "${r.appeal && r.letter ? 'We have knocked on both. I am still going to sit here.' : 'Do not use them until they are as good as we can make them.'}"`, [
      ...(r.dug < 0 ? [{ label: `Find something new. (${usd(DIG.cost)}, a day)`, pick: () => { if (st.payFor(DIG.cost, 'An investigator')) { r.dug = DIG.sec; this.say('Ms Reyes', '"There was a camera on that street that nobody asked about. Give me a day."', [this.bye('Hurry.')]); } } }] : []),
      ...(!r.appeal ? [{ label: `Appeal now. Chances: ${say(a)}. (${usd(APPEAL)})`, danger: true, pick: () => { if (!st.payFor(APPEAL, 'The appeal')) return; r.appeal = 1; playSfx('gavel'); if (Math.random() < a) this.spared('Three judges, eleven minutes. "The sentence of death is set aside." Ms Reyes says it twice, because you did not seem to hear it.'); else this.say('Ms Reyes', '"Two to one," she says. "One of them cried, if that helps. It does not help."', [this.bye('Hang up.')]); } }] : []),
      ...(!r.letter ? [{ label: `Ask the President for mercy. Chances: ${say(l)}.`, danger: true, pick: () => { r.letter = 1; if (Math.random() < l) this.spared('It comes in a plain envelope, with a signature you have only ever seen on money. One line. "Not in my name."'); else this.say('Ms Reyes', 'The answer is a printed card. Somebody has written "sorry" on the back of it, in pencil, and not signed it.', [this.bye('Keep the card.')]); } }] : []),
      this.bye('Hang up.'),
    ], `<div class="un-mood">${this.rowLeft()}. ${r.dug > 0 ? 'She is still looking for something new.' : dug(r) ? 'She has found something new, and it is good.' : ''} What helps: behaving, saying sorry, and friends outside who will write. You have ${many(this.friends(), 'friend')}.</div>`);
  }
  private sorry(): void {
    const r = this.p.row!;
    this.say('A sheet of paper', 'Nobody is going to check the spelling. Say it properly, or do not say it.', [this.bye('Leave it blank.')], '', { hint: 'Write it in your own words', send: (t) => {
      if (t.length < 24 || !/\b(sorry|forgive|regret|wrong|apolog|ashamed)/i.test(t)) { this.say('A sheet of paper', `<span class="mine">${safe(t)}</span>You read it back. It is not a letter yet. It is a sentence with its coat on.`, [{ label: 'Try again.', pick: () => this.sorry() }, this.bye('Screw it up.')]); return; }
      r.sorry++; behave(this.p, 3);
      this.say('A sheet of paper', `<span class="mine">${safe(t)}</span>${r.sorry > 3 ? 'You have said it. You could go on saying it, and you do, for a while.' : 'You fold it, and push it through the slot, and hear somebody on the other side stop walking to read it.'}`, [this.bye('Sit down.')]);
    } });
  }
  private spared(text: string, who = 'Ms Reyes'): void {
    const p = this.p;
    delete p.row; delete this.st.law.row;
    p.maxLeft = DAY * 4; this.st.life.jailSec = MAX_DAYS * DAY; this.walking = false;
    playSfx('cheer');
    this.st.pushNews('Courts', 'Death sentence lifted', 'A prisoner at Blackmere will live, and will serve fourteen days.');
    this.st.save();
    this.say(who, `${text} It is fourteen days now. You have never been so pleased about fourteen days.`, [this.bye('Breathe.')]);
  }
  private rowSecond(): void {
    const p = this.p, r = p.row!, st = this.st;
    st.life.jailSec = MAX_DAYS * DAY; // the other clock does not matter in here
    if (this.walking || this.world.led || !this.world.inBlack) return;
    if (r.left > 0) for (const e of tickRow(r)) {
      if (e === 'dug') st.toast('Ms Reyes', 'She has found something new. Appeal while it is fresh.', 'success');
      if (e === 'day') { playSfx('bell'); st.toast('A line on the wall', this.rowLeft(), 'warning'); }
      if (e === 'last') { playSfx('bell'); this.meal(); }
    }
    if (r.left <= 0 && !this.ui.busy() && !this.world.isBusy()) this.end();
  }
  private meal(): void {
    this.say('Officer ' + (this.world.black?.guards[0]?.name.split(' ')[1] ?? 'Ryan'), 'He has taken his hat off, which is how you know. "It is tomorrow. They let you choose what you eat tonight. Anything. Within reason. Within twelve miles."', [{ label: 'I am not hungry.', pick: () => this.ui.showScene(null) }], '', { hint: 'What would you like?', send: (t) => { this.st.socialAction({ hunger: 100, mood: 5, label: 'The last supper' }); this.say('Officer Ryan', `<span class="mine">${safe(t)}</span>He writes it down, and reads it back to you, and gets every word right. An hour later it arrives. It is still hot. He must have run.`, [{ label: 'Eat it slowly.', pick: () => this.ui.showScene(null) }]); } });
  }
  private end(): void {
    const r = this.p.row!;
    this.walking = true;
    this.world.lastWalk(['It is time.', 'You can hold on to my arm. People do.', 'Mr Lamb is singing. He does that. He says it is for the dandelion.'], () => {
      this.say('The room with the plain door', 'There is a clock, and a telephone, and a window with a curtain on the other side. Everybody is very polite. Somebody asks if there is anything you want to say.', [{ label: 'Say nothing.', pick: () => this.phone(r.said ?? '') }], '', { hint: 'Your last words', send: (t) => { r.said = t; this.phone(t); } });
    });
  }
  private phone(said: string): void {
    const r = this.p.row!, saved = Math.random() < lastCall(r, this.p.conduct);
    const words = said ? `<span class="mine">${safe(said)}</span>` : '';
    this.say('Quiet', `${words}Nobody moves. The clock does. You find you are looking at the telephone, and so is everybody else.`, [{ label: 'Wait.', pick: () => {
      if (saved) { playSfx('beep'); this.world.say('The telephone', 'It rang.'); this.spared('It rings. Everyone in the room flinches, and then the man nearest to it picks it up, and listens, and starts to nod.', 'The telephone'); return; }
      this.ui.showScene(null); this.over(said);
    } }]);
  }
  /** White, and then the numbers, and then the beginning. */
  private over(said: string): void {
    const st = this.st, l = st.life, own = Object.keys(st.state.businesses).length, el = document.createElement('div');
    this.world.setFrozen(true);
    const known = Object.values(l.people ?? {}).filter((m) => m.met > 0).length;
    el.className = 'the-end';
    el.innerHTML = `<div><h1>The end</h1><p>${said ? `"${safe(said)}"` : 'They said nothing at all.'}</p><dl><dt>Days in the city</dt><dd>${l.day ?? 0}</dd><dt>Left behind</dt><dd>${usd(st.getMetrics().netWorth)}</dd><dt>Businesses</dt><dd>${own}</dd><dt>People who knew you</dt><dd>${known}</dd><dt>People who will miss you</dt><dd>${this.friends()}</dd></dl><p>Somebody else will get off the bus tomorrow, with a suitcase and a thousand dollars.</p><button class="btn gold">Start again</button></div>`;
    document.body.append(el);
    window.setTimeout(() => el.classList.add('on'), 60);
    st.startOver();
    el.querySelector('button')!.onclick = () => location.reload();
  }
}
