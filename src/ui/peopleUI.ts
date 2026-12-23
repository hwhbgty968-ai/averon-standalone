import { playSfx } from '../systems/audio';
import { Brag, FACE, Pontoon, SUIT, handName, total, type Card } from '../systems/cards';
import type { GameStore } from '../systems/gameStore';
import { answerTo, gloomOf, memory, moodOf, opinion, remember, swings, type Act, type Answer, type Being, type Scene } from '../systems/people';
import type { SceneNode } from './justiceFlow';

type Choice = SceneNode['choices'][number];
type Show = (n: SceneNode | null) => void;
const usd = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;

/** Talking to anybody. They all have a name, a mood, and an opinion of you that is still there tomorrow. */
export class PeopleUI {
  constructor(private show: Show, private st: GameStore, private around: () => Omit<Scene, 'rumours'>) {}

  private get save(): NonNullable<GameStore['life']['people']> { return (this.st.life.people ??= {}); }
  private scene(): Scene { return { ...this.around(), rumours: this.st.state.newsFeed.slice(0, 5).map((n) => `It was on the news. ${n.headline.replace(/\.$/, '')}. ${n.summary}`) }; }
  think(b: Being, by: number): void { remember(this.save, b.seed, by, this.scene().day); }

  /** `does` is told when words were not enough. */
  open(b: Being, name: string, o: { staff?: boolean; first?: Answer; end?: () => void; also?: () => Choice[]; does: (a: NonNullable<Answer['does']>) => void }): void {
    const m = memory(this.save, b.seed), c = this.scene(), a = o.first ?? answerTo(b, m, 'hello', c);
    m.met++;
    remember(this.save, b.seed, a.by, c.day).met = m.met;
    this.line(b, name, a, o, []);
  }
  private line(b: Being, name: string, a: Answer, o: Parameters<PeopleUI['open']>[2], said: Act[]): void {
    const c = this.scene(), m = memory(this.save, b.seed), mood = moodOf(b, c.day, gloomOf(c));
    const card = `<div class="who"><b>${c.inside || o.staff ? '' : `${b.job[0].toUpperCase()}${b.job.slice(1)}. `}${b.words[0][0].toUpperCase()}${b.words[0].slice(1)} and ${b.words[1]}</b><span>Today: ${mood.word}</span><i style="--f:${(m.f + 100) / 2}%"></i><em>${opinion(m.f)}</em></div>`;
    if (a.does) { this.show({ speaker: name, text: a.text, html: card, choices: [{ label: a.does === 'fight' ? (o.staff ? 'Take a step back.' : 'Put your hands up.') : a.does === 'police' ? 'Time to go.' : 'Let them go.', danger: a.does === 'fight', pick: () => { this.show(null); o.does(a.does!); } }] }); return; }
    const say = (act: Act, label: string, danger = false): Choice => ({ label, danger, pick: () => {
      const r = answerTo(b, memory(this.save, b.seed), act, this.scene());
      if (act === 'gift') { if (r.by > 6) { this.st.state.cash -= 40; this.st.emit(); } }
      remember(this.save, b.seed, r.by, c.day);
      this.line(b, name, r, o, [...said, act]);
    } });
    const left = (['day', 'job', 'joke', 'praise', 'rumour'] as Act[]).filter((q) => !said.includes(q) && !(q === 'job' && o.staff));
    const words: Record<string, string> = { day: 'How are you?', job: c.inside ? 'What are you in for?' : 'What do you do?', joke: 'Tell a joke.', praise: 'Say something nice.', rumour: 'Heard anything?' };
    this.show({ speaker: name, text: a.text, html: card, choices: [
      ...(o.also?.() ?? []),
      ...(m.f <= -12 && !said.includes('sorry') ? [say('sorry', 'I am sorry about before.')] : []),
      ...left.slice(0, 4).map((q) => say(q, words[q])),
      ...(!said.includes('gift') && this.st.state.cash >= 40 ? [say('gift', 'Get yourself something. ($40)')] : []),
      ...(!said.includes('insult') ? [say('insult', 'Insult them.', true)] : []),
      { label: 'See you.', pick: () => { this.show(null); o.end?.(); } },
    ] });
  }
}

const cards = (h: Card[], hide = false): string => `<div class="hand">${h.map((c) => (hide ? '<b class="back"></b>' : `<b class="${c.s === 1 || c.s === 2 ? 'red' : ''}">${FACE(c.r)}<i>${SUIT[c.s]}</i></b>`)).join('')}</div>`;
export interface Sharp { b: Being; name: string; anger: () => void }

/** A table on the wing. The money is real enough, and so are the arguments. */
export class CardTable {
  constructor(private show: Show, private st: GameStore, private talk: PeopleUI, private respect: (n: number) => void) {}
  private get cash(): number { return this.st.state.cash; }
  private pay(n: number): void { this.st.state.cash -= n; this.st.emit(); }
  private win(n: number): void { this.st.state.cash += n; this.st.emit(); }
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
