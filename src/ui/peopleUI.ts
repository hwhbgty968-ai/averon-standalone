import { playSfx } from '../systems/audio';
import { Brag, FACE, Pontoon, SUIT, handName, total, type Card } from '../systems/cards';
import type { GameStore } from '../systems/gameStore';
import { pocket } from '../systems/inside';
import { converse, factsOf, newChat, type Chat, type Deed, type Reply, type Speaker } from '../systems/chat';
import { staffSeed } from '../systems/found';
import { being, gloomOf, memory, moodOf, opinion, remember, swings, type Answer, type Being, type Scene } from '../systems/people';
import type { SceneNode } from './justiceFlow';

type Choice = SceneNode['choices'][number];
type Show = (n: SceneNode | null) => void;
const usd = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;

/** Talking to anybody. They all have a name, a mood, and an opinion of you that is still there tomorrow. */
export class PeopleUI {
  constructor(private show: Show, private st: GameStore, private around: () => Omit<Scene, 'rumours'>, private say: (who: string, text: string) => void = () => {}) {}

  private get save(): NonNullable<GameStore['life']['people']> { return (this.st.life.people ??= {}); }
  private scene(): Scene { return { ...this.around(), rumours: this.st.state.newsFeed.slice(0, 5).map((n) => `It was on the news. ${n.headline.replace(/\.$/, '')}. ${n.summary}`) }; }
  think(b: Being, by: number): void { remember(this.save, b.seed, by, this.scene().day); }

  /** `does` is told when words were not enough. `fem` and `street` decide who might slap you, and who might ask you in. */
  open(b: Being, name: string, o: Talk): void {
    const m = memory(this.save, b.seed), c = this.scene(), t = newChat(), w = this.speaker(b, o), a: Reply = o.first ?? converse(w, 'hello', c, t);
    m.met++;
    remember(this.save, b.seed, a.by, c.day).met = m.met;
    this.line(b, name, a, o, t, '');
  }
  private speaker(b: Being, o: Pick<Talk, 'fem' | 'staff' | 'atHome'>): Speaker { return { b, m: memory(this.save, b.seed), fem: !!o.fem, staff: o.staff, atHome: o.atHome }; }
  /** What it cost, what they learned, and what you did. */
  private settle(b: Being, r: Reply, day: number): Reply {
    if (r.cost) { if (this.st.state.cash < r.cost) return { text: '"With what?" You have both looked in your wallet now.', by: -1 }; this.st.state.cash -= r.cost; this.st.emit(); playSfx('coin'); if (r.treat) this.st.socialAction({ energy: 6, mood: 4, label: 'Coffee' }); }
    const m = remember(this.save, b.seed, r.by, day);
    if (r.you) m.you = r.you;
    if (r.learn && !(m.k ?? '').includes(r.learn)) m.k = (m.k ?? '') + r.learn;
    return r;
  }
  /** One line with somebody who has a script of their own. */
  word(key: string, _name: string, raw: string, t: Chat): Reply { const b = being(staffSeed(key)), c = this.scene(); return this.settle(b, converse(this.speaker(b, { staff: true }), raw, c, t), c.day); }
  private line(b: Being, name: string, a: Reply, o: Talk, t: Chat, mine: string): void {
    const c = this.scene(), m = memory(this.save, b.seed), mood = moodOf(b, c.day, gloomOf(c)), facts = factsOf(b, m.k), end = (): void => { this.show(null); this.st.save(); };
    const card = `<div class="who"><b>${c.inside || o.staff ? '' : `${b.job[0].toUpperCase()}${b.job.slice(1)}. `}${b.words[0][0].toUpperCase()}${b.words[0].slice(1)} and ${b.words[1]}</b><span>Today: ${mood.word}</span><i style="--f:${(m.f + 100) / 2}%"></i><em>${opinion(m.f)}</em>${facts.length ? `<ul>${facts.map((f) => `<li>${f}</li>`).join('')}</ul>` : ''}</div>`;
    if (a.does === 'bye') { end(); this.tell(name, a.text); o.end?.(); return; }
    if (a.does) { // nobody waits for you to press a button
      const d = !o.street && (a.does === 'slap' || a.does === 'rob') ? (a.does === 'slap' && c.inside ? 'fight' : 'leave') : a.does;
      if (d !== 'invite' || o.street) { end(); this.tell(name, a.text); o.does(d); return; }
    }
    this.show({ speaker: name, text: `${mine ? `<span class="mine">${safe(mine)}</span>` : ''}${a.text}`, html: card,
      input: { hint: m.you && (t.said.length + b.seed) % HINTS.length === 3 ? HINTS[0] : HINTS[(t.said.length + b.seed) % HINTS.length], send: (raw) => { const r = this.settle(b, converse(this.speaker(b, o), raw, this.scene(), t), c.day); this.line(b, name, r, o, t, raw); } },
      choices: [...(o.also?.() ?? []), { label: 'Walk away.', pick: () => { end(); o.end?.(); } }] });
  }
  /** Out loud, as the world carries on: only the words, not the stage directions. */
  private tell(name: string, text: string): void { const q = [...text.matchAll(/"([^"]+)"/g)].map((x) => x[1]).join(' '); if (q) this.say(name, q); }
}
const HINTS = ['Say something', 'Ask how they are', 'Ask about their family', 'Tell them your name', 'Ask what they do', 'Say something nice', 'Ask what they dream about', 'Tell them a joke', 'Ask where they are from'];
const safe = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export interface Talk { staff?: boolean; fem?: boolean; street?: boolean; atHome?: boolean; first?: Answer; end?: () => void; also?: () => Choice[]; does: (a: Exclude<Deed, 'bye'>) => void }

const cards = (h: Card[], hide = false): string => `<div class="hand">${h.map((c) => (hide ? '<b class="back"></b>' : `<b class="${c.s === 1 || c.s === 2 ? 'red' : ''}">${FACE(c.r)}<i>${SUIT[c.s]}</i></b>`)).join('')}</div>`;
export interface Sharp { b: Being; name: string; anger: () => void }

/** A table on the wing. The money is real enough, and so are the arguments. */
export class CardTable {
  constructor(private show: Show, private st: GameStore, private talk: PeopleUI, private respect: (n: number) => void) {}
  /** In prison you play with prison money. */
  private get purse(): { purse: number } | null { const p = this.st.life.prison; return p && (this.st.life.jailSec ?? 0) > 0 ? pocket(p) : null; }
  private get cash(): number { return this.purse?.purse ?? this.st.state.cash; }
  private pay(n: number): void { const k = this.purse; if (k) k.purse -= n; else this.st.state.cash -= n; this.st.emit(); }
  private win(n: number): void { this.pay(-n); }
  private up(): Choice { return { label: 'Get up from the table.', pick: () => { this.st.save(); this.show(null); } }; }

  sit(who: Sharp[]): void {
    const bank = who[0], two = who.slice(0, 2);
    if (!bank) { this.show({ speaker: 'The table', text: 'Four stools, one table, and half a pack with a corner missing from the queen. Nobody is here to play.', choices: [{ label: 'Leave it.', pick: () => this.show(null) }] }); return; }
    this.show({ speaker: bank.name, text: `"Sit down, sit down. We play for money, because biscuits go off." The cards have been shuffled so often that they have gone soft, like cloth.`, choices: [
      { label: 'Pontoon. Closest to twenty-one, the bank wins ties.', pick: () => this.stakes('Pontoon', bank.name, (n) => this.pontoon(bank, n)) },
      ...(two.length > 1 ? [{ label: `Brag, with ${two.map((t) => t.name).join(' and ')}. Three cards and a straight face.`, pick: () => this.stakes('Brag', bank.name, (n) => this.brag(two, n)) }] : []),
      this.up(),
    ] });
  }
  private stakes(game: string, who: string, go: (n: number) => void): void {
    this.show({ speaker: who, text: `"${game}. What are we playing for?"`, choices: [...[20, 100, 500].filter((n) => n * (game === 'Brag' ? 3 : 1) <= this.cash).map((n) => ({ label: `${usd(n)}${game === 'Brag' ? ' to sit in' : ' a hand'}`, pick: () => go(n) })), this.up()] });
  }

  // ---------------------------------------------------------------- Pontoon
  private pontoon(k: Sharp, stake: number): void {
    if (stake > this.cash) return this.stakes('Pontoon', k.name, (n) => this.pontoon(k, n));
    this.pay(stake); playSfx('rack');
    this.turn(k, new Pontoon(stake, k.b.t.honest));
  }
  private turn(k: Sharp, g: Pontoon): void {
    const t = total(g.mine);
    if (g.over || t === 21) return this.settle(k, g);
    this.show({ speaker: k.name, text: `You have ${t}. ${k.name} looks at two cards, and then at the ceiling.`, html: `<div class="table"><span>${k.name}</span>${cards(g.bank, true)}<span>You: ${t}</span>${cards(g.mine)}</div>`, choices: [
      { label: 'Twist. Another card.', pick: () => { g.twist(); playSfx('step'); this.turn(k, g); } },
      ...(t >= 15 ? [{ label: 'Stick.', pick: () => this.settle(k, g) }] : []),
    ] });
  }
  private settle(k: Sharp, g: Pontoon): void {
    g.stick();
    const back = g.pays(), t = total(g.mine), b = total(g.bank);
    if (back) { this.win(back); playSfx('coin'); this.respect(1); } else playSfx('whoosh');
    const text = back ? (back > g.stake * 2 ? `Pontoon. ${k.name} counts out ${usd(back - g.stake)} slowly, a note at a time, as if one of them might change its mind.` : `"Pays," says ${k.name}, and pushes ${usd(back - g.stake)} across without looking at it.`)
      : t > 21 ? `${t}. You have gone bust, and ${k.name} did not even have to turn a card.` : `${k.name} turns over ${b > 21 ? 'a mess' : b}. "Bank wins ties, too. House rules. I am the house."${g.bent ? ' That last card was very flat, as though it had been underneath something.' : ''}`;
    this.show({ speaker: k.name, text, html: `<div class="table"><span>${k.name}: ${b > 21 ? 'bust' : b}</span>${cards(g.bank)}<span>You: ${t > 21 ? 'bust' : t}</span>${cards(g.mine)}</div>`, choices: [
      { label: `Again, for ${usd(g.stake)}.`, pick: () => this.pontoon(k, g.stake) },
      ...(!back && t <= 21 ? [{ label: 'You dealt that from the bottom.', danger: true, pick: () => this.accuse(k, g) }] : []),
      this.up(),
    ] });
  }
  private accuse(k: Sharp, g: Pontoon): void {
    if (g.bent) {
      this.win(g.stake * 2); this.respect(5); this.talk.think(k.b, -20);
      this.show({ speaker: k.name, text: `The table goes quiet. Somebody turns ${k.name}'s sleeve back with one finger, and two aces and a jack fall out of it. "Those are for emergencies," says ${k.name}. You take ${usd(g.stake * 2)}.`, choices: swings(k.b) ? [{ label: 'They are standing up.', danger: true, pick: () => { this.show(null); k.anger(); } }] : [this.up()] });
      return;
    }
    this.talk.think(k.b, -30);
    this.show({ speaker: k.name, text: `"Say that again." The other stools empty without anybody appearing to move. The deal was straight, it turns out, and now everybody is looking at you.`, choices: [
      { label: 'My mistake. Sorry.', pick: () => { this.respect(-4); this.talk.think(k.b, 12); this.show(null); } },
      { label: 'You heard me.', danger: true, pick: () => { this.show(null); k.anger(); } },
    ] });
  }

  // ---------------------------------------------------------------- Brag
  private brag(who: Sharp[], ante: number): void {
    if (ante * 3 > this.cash) return this.stakes('Brag', who[0].name, (n) => this.brag(who, n));
    this.pay(ante); playSfx('rack');
    this.round(who, new Brag(ante, who.map((w) => ({ name: w.name, nerve: w.b.t.nerve, honest: w.b.t.honest }))), 'Three cards each, face down. You look at yours for exactly as long as everybody else looks at theirs.');
  }
  private felt(g: Brag, open: boolean): string {
    return `<div class="table brag">${g.them.map((t) => `<div><span>${t.name}: ${t.in ? (open ? handName(t.cards) : `"${t.said}"`) : `out. "${t.said}"`}</span>${t.in ? cards(t.cards, !open) : ''}</div>`).join('')}<div class="me"><span>You: ${handName(g.you.cards)}</span>${cards(g.you.cards)}</div><em>${usd(g.pot)} on the table</em></div>`;
  }
  private round(who: Sharp[], g: Brag, text: string): void {
    if (g.over) {
      const w = g.winner!, mine = w === g.you;
      if (mine) { this.win(g.pot); playSfx('coin'); this.respect(g.pot > g.ante * 12 ? 4 : 2); } else playSfx('whoosh');
      this.show({ speaker: 'The table', text: mine ? (g.left.length ? `You turn over a ${handName(g.you.cards)}. There is a short, respectful silence, and then ${usd(g.pot)}.` : `They have all gone. You take ${usd(g.pot)} and do not show anybody anything.`) : g.you.in ? `${w.name} turns over a ${handName(w.cards)}, and is unbearable about it.` : `You push your cards away. ${w.name} takes it, and lets you see a ${handName(w.cards)}, which is worse than not letting you see.`, html: this.felt(g, true), choices: [{ label: `Deal again, ${usd(g.ante)} in.`, pick: () => this.brag(who, g.ante) }, this.up()] });
      return;
    }
    const can = (n: number): boolean => n <= this.cash;
    this.show({ speaker: 'The table', text, html: this.felt(g, false), choices: [
      ...(can(g.bet) ? [{ label: `Stay in, ${usd(g.bet)}.`, pick: () => { this.pay(g.stay()); this.round(who, g, 'Round it goes. Somebody hums.'); } }] : []),
      ...(can(g.bet * 2) ? [{ label: `Raise it to ${usd(g.bet * 2)}.`, pick: () => { this.pay(g.raise()); this.round(who, g, 'Nobody says anything. Everybody looks at your hands.'); } }] : []),
      ...(can(g.seeCost) && g.round > 0 ? [{ label: `See them, ${usd(g.seeCost)}.`, pick: () => { this.pay(g.see()); this.round(who, g, ''); } }] : []),
      { label: 'Fold.', pick: () => { g.fold(); this.round(who, g, ''); } },
    ] });
  }
}
