import { soul } from '../systems/bonds';
import { playSfx } from '../systems/audio';
import type { GameStore } from '../systems/gameStore';
import { CupGame, PLATE_PRICE, SHADY, STUFF, TREATMENT, alleyAt, isDark, muggerWants, type ShadyPerson, type StuffId } from '../systems/shady';
import { NEED, sent, standing, trustOf } from '../systems/street';
import type { CityWorld } from '../world/cityWorld';
import { dealerPrice, staffSeed } from '../systems/found';
import { being, moodOf, type Being } from '../systems/people';
import type { SceneNode } from './justiceFlow';

interface Host { showScene: (n: SceneNode | null) => void; busy: () => boolean }
type Choice = SceneNode['choices'][number];
const money = (n: number): string => `$${n.toLocaleString()}`;

/** Dealers, Silk and his cups, Lou's number plates, and the people who come looking for you. */
export class ShadyUI {
  private thiefIn = 70;
  private mugCd = 40;
  private sec = 0;
  private alley = '';
  private line = 0;

  constructor(private ui: Host, private store: GameStore, private world: CityWorld) {
    const c = world.crime;
    world.shady.away = (id) => (store.shady.gone[id] ?? 0) > 0;
    world.onShadyHit = (id) => { store.under.street(id, 'hit'); if (['mouse', 'tick', 'grey', 'lou'].includes(id)) store.toast('Word travels', 'You put your hands on somebody people rely on. Nobody on that street will say your name now.', 'warning'); };
    c.onPickpocket = () => {
      const n = store.pickpocketed();
      if (n) { store.toast('Hey!', `Someone just lifted ${money(n)} from your pocket. Chase them down and knock them over to get it back.`, 'error'); playSfx('whoosh'); }
      return n;
    };
    c.onCaughtThief = (n) => { store.gain(n); store.toast('Got it back', `${money(n)}, and an apology you did not believe.`, 'success'); };
    c.onThiefGone = (n) => store.toast('Gone', `Your ${money(n)} went round the corner without you.`, 'warning');
  }

  private bye(label = 'Leave.'): Choice { return { label, pick: () => this.ui.showScene(null) }; }
  private say(speaker: string, text: string, choices: Choice[], html = ''): void { this.ui.showScene({ speaker, text, choices, html }); }

  /** What they will give you for whatever you are carrying by the case. */
  offers: (id: string) => Choice[] = () => [];
  /** A real conversation, if they have one in them. */
  chat: (id: string, also?: () => Choice[]) => void = () => {};

  talk(id: string): void {
    const p = SHADY.find((q) => q.id === id);
    if (!p) return;
    if (p.role === 'dealer' && this.world.shady.busy(id)) { this.world.say(p.name, 'Wait your turn. I am with someone.'); return; }
    const hello = p.lines[this.line++ % p.lines.length], told = this.store.under.vouchLine;
    if (told && (p.role === 'dealer' || p.role === 'plates')) { this.store.under.vouchLine = null; return this.say(p.name, told, [{ label: 'Thank you.', pick: () => this.talk(id) }, this.bye('Say nothing. Nod.')], '<div class="un-gift">They have put your name forward</div>'); }
    if (p.role === 'lurker') return soul(p.id) ? this.chat(p.id) : this.say(p.name, hello, [this.bye('Walk on.')]);
    if (p.role === 'dealer') return this.dealer(p, hello);
    if (p.role === 'cups') return this.cups(hello);
    this.plates(hello);
  }

  private linger(id: string): Choice { if (!soul(id)) return { label: 'Talk for a while.', pick: () => this.gossip(id) }; return { label: 'Talk for a while.', pick: () => this.chat(id, () => [{ label: 'About business.', pick: () => this.talk(id) }]) }; }

  /** The ones without a long story still have a temper and a bad week. */
  gossip: (id: string) => void = () => {};
  private self(id: string): Being { return being(staffSeed(`street_${id}`)); }
  /** What today is like for them, and what it does to the price. */
  private rate(id: string): number { const b = this.self(id); return dealerPrice(b, this.store.life.day ?? 0, trustOf(this.store.under.word, id)); }

  // ---------- Dealers ----------
  /** What they make of you, and how many names you still need. */
  private word(id: string): string {
    const c = this.store.crime, w = this.store.under.word, v = trustOf(w, id);
    const k = this.rate(id), today = `Today: ${moodOf(this.self(id), this.store.life.day ?? 0).word}. ${k > 1 ? `Prices are up ${Math.round((k - 1) * 100)}%.` : k < 1 ? `Prices are down ${Math.round((1 - k) * 100)}%.` : 'Usual prices.'}`;
    return `<div class="un-mood">${today}</div><div class="un-mood">${standing(v)}</div>${c.contact ? '' : `<div class="street-word"><i style="width:${Math.max(3, Math.min(100, (v / 45) * 100))}%"></i></div><div class="un-mood">${w.vouched.length} of ${NEED} people have put in a word for you, wherever it is that words go</div>`}`;
  }
  private dealer(p: ShadyPerson, text: string): void {
    const st = this.store;
    // Grey does no business with people nobody has sent
    if (p.id === 'grey' && !st.crime.contact && !sent(st.under.word) && !st.under.word.vouched.includes('grey')) {
      this.say('Grey', 'Who sent you? Nobody? Then nobody is who I sell to. There is a kid called Mouse by the park, and a nervous one in Tanner Passage. If one of them will say your name out loud, come back.', [...this.offers('grey'), this.linger('grey'), this.bye('Fair enough.')], this.word('grey'));
      return;
    }
    const buy = (id: StuffId): Choice => ({ label: `${STUFF[id].name}, ${money(Math.round(STUFF[id].price * this.rate(p.id)))}. ${STUFF[id].blurb}`, pick: () => {
      if (!st.buyStuff(id, this.rate(p.id))) return this.dealer(p, 'Come back with money. Real money, clean or dirty, I do not mind.');
      st.under.street(p.id, 'bag');
      this.ui.showScene(null);
      this.world.crime.risk(0.22);
    } });
    this.say(p.name, text, [
      ...this.offers(p.id),
      buy('ember'), buy('drift'),
      { label: 'I need work.', pick: () => {
        if (!st.startDrop(p.id)) return this.ui.showScene(null);
        this.say(p.name, 'One package. Two alleys. Walk, do not run, and if anybody asks, it is your grandmother\'s cake.', [this.bye('I will be back.')]);
      } },
      ...(this.world.shady.watched(p.id) ? [{ label: 'Do not look round. There is a police car up the road.', pick: () => {
        st.under.street(p.id, 'warn');
        this.say(p.name, 'They do not look round. They thank you without moving their face, and leave in the direction of being somewhere else.', [{ label: 'Go.', pick: () => { this.ui.showScene(null); this.world.shady.scatter(p.id); } }]);
      } }] : []),
      this.linger(p.id),
      { label: 'Tell the police about them ($150 reward).', pick: () => {
        st.tipOff(p.id);
        this.world.shady.scatter(p.id);
        this.say('Police tip line', st.shady.tips > 1 ? 'Thank you. Again. People notice who keeps calling, you know. Look after yourself.' : 'Thank you. We will send a car round. You did not give a name, and we did not ask.', [this.bye()]);
      } },
      this.bye('Not interested.'),
    ], this.word(p.id));
  }

  // ---------- The cup game ----------
  private cups(text: string): void {
    const s = this.store.shady, bet = (n: number): Choice => ({ label: `Bet ${money(n)}`, pick: () => {
      if (!this.store.payFor(n, 'Three cups')) return this.cups('No money, no pea.');
      this.shuffle(n);
    } });
    this.say('Silk', text, [bet(20), bet(100), bet(500), { label: 'Watch a round for free.', pick: () => this.say('Silk', s.rounds > 2 ? 'You have seen it. You have paid to see it. Come on, one more, I can feel your luck from here.' : 'See the man in the green coat? He just won fifty! He is not my cousin. Nobody said cousin.', [this.bye(), { label: 'Fine, let me play.', pick: () => this.cups('That is the spirit!') }]) }, this.bye()]);
  }

  private shuffle(bet: number): void {
    const s = this.store.shady, g = new CupGame();
    g.shuffle(s.rounds);
    const html = `<div class="cups">${[0, 1, 2].map((i) => `<i data-c="${i}"${i === g.start ? ' class="pea"' : ''}></i>`).join('')}</div>`;
    this.say('Silk', 'Eyes on the pea...', [], html);
    const el = [...document.querySelectorAll<HTMLElement>('.cups i')], at = [0, 1, 2];
    const place = (): void => at.forEach((slot, i) => { el[i].style.left = `${slot * 38 + 12}%`; });
    place();
    const beat = Math.max(210, 470 - s.rounds * 28);
    window.setTimeout(() => el.forEach((e) => e.classList.remove('pea')), 750);
    g.swaps.forEach(([a, b], n) => window.setTimeout(() => {
      const i = at.indexOf(a), j = at.indexOf(b);
      at[i] = b; at[j] = a;
      place();
      playSfx('whoosh');
    }, 1000 + n * beat));
    window.setTimeout(() => {
      this.say('Silk', 'Where is it?', [0, 1, 2].map((c) => ({ label: ['Left', 'Middle', 'Right'][c], pick: () => this.reveal(g, c, bet) })).concat([{ label: '"It is in your sleeve."', pick: () => this.callOut(g, bet) }]), '<div class="cups"><i style="left:12%"></i><i style="left:50%"></i><i style="left:88%"></i></div>');
    }, 1150 + g.swaps.length * beat);
  }

  private reveal(g: CupGame, cup: number, bet: number): void {
    const s = this.store.shady, win = g.pick(cup);
    s.rounds++;
    s.silkUp += win ? -bet : bet;
    if (win) this.store.gain(bet * 2);
    playSfx(win ? 'cheer' : 'error');
    const pea = g.palmed ? (cup + 1) % 3 : g.pea;
    this.say('Silk', win ? `${money(bet)} to the genius! You have a gift. Double it?` : 'So close! It was next door. It is always next door.', [{ label: 'Again.', pick: () => this.cups('Put it down where I can see it.') }, this.bye('Walk away.')], `<div class="cups">${[0, 1, 2].map((i) => `<i class="${i === pea ? 'pea' : ''}" style="left:${i * 38 + 12}%"></i>`).join('')}</div>`);
    this.store.save();
  }

  private callOut(g: CupGame, bet: number): void {
    const s = this.store.shady;
    s.rounds++;
    if (!g.palmed) { s.silkUp += bet; this.say('Silk', 'He turns out both sleeves. Nothing. He lifts the cup, and there is the pea. "That hurt my feelings," he says, and keeps your money.', [this.bye()]); return; }
    const back = bet + Math.max(0, Math.min(1500, s.silkUp));
    this.store.gain(back);
    s.silkUp = 0;
    s.gone.silk = 240;
    this.say('Silk', `A pea rolls out of his cuff and across the table. Everyone watches it. "Well," he says, pushing ${money(back)} at you, "I have a dentist appointment."`, [this.bye('Keep the pea.')]);
    this.store.save();
  }

  // ---------- Lou ----------
  private plates(text: string): void {
    const look = this.world.crime.trail;
    this.say('Lou the Plate', text, [
      ...this.offers('lou'),
      { label: `New plates for my car (${money(PLATE_PRICE)})`, pick: () => {
        const name = this.world.replate(false);
        if (!name) return this.plates('What car? I see no car. Park it on this street and we can talk.');
        if (!this.store.payFor(PLATE_PRICE, 'Number plates')) return this.plates('For free I give you advice: earn some money.');
        this.world.replate(true);
        this.store.under.street('lou', 'plates');
        this.say('Lou the Plate', `Ninety seconds, four screws. That ${name} has never met you before in its life. If it was on a list, it is not now.`, [this.bye('Pleasure.')]);
      } },
      this.linger('lou'),
      { label: 'How do I lose the police?', pick: () => this.plates('They do not chase you. They chase a colour and a shape. Get round a corner, get out, get into something else before anyone looks. Then drive like your aunt. The ones who get caught are the ones who wave.') },
      { label: 'Is my car on a list?', pick: () => this.plates(look.hot(this.world.nearCarRide()) ? 'Oh, very much. They have it on a poster. I would do something about that.' : 'Clean as a plate. That is a joke. I tell it a lot.') },
      this.bye(),
    ]);
  }

  // ---------- Every frame ----------
  tick(dt: number): void {
    const st = this.store, w = this.world;
    this.sec += dt;
    if (this.sec < 1) return;
    this.sec = 0;
    const ev = st.tickShady();
    if (ev === 'crash') st.toast('Coming down', 'It wears off all at once. Everything is louder and you are very tired.', 'warning');
    if (ev === 'craving') st.toast('Craving', `You keep thinking about it. City Clinic runs a programme, ${money(TREATMENT)}, no questions.`, 'warning');
    document.body.classList.toggle('high', st.shady.high > 0);
    document.body.classList.toggle('comedown', st.shady.crash > 0);
    this.dropRisk();

    const at = w.playerAt(), free = !this.ui.busy() && !w.isBusy() && !w.getInteriorInfo() && !w.isJailed() && !w.getMinimapState().driving && !w.getMinimapState().afloat && !w.air.flying && w.crime.wanted.stars === 0 && !w.crime.mission;
    if (!free) return;
    // Pickpockets like the park, the plaza and the waterfront
    const busySpot = (at.x > -226 && at.x < -62 && at.z > 88 && at.z < 172) || (Math.abs(at.x) < 60 && at.z > -80 && at.z < 12);
    if (busySpot && st.state.cash >= 60 && --this.thiefIn <= 0) this.thiefIn = w.crime.sendThief() ? 260 + Math.random() * 240 : 15;
    this.mugCd--;
    const a = alleyAt(at.x, at.z);
    if (a?.id === this.alley) return;
    this.alley = a?.id ?? '';
    if (a && isDark(st.clockTime) && this.mugCd <= 0 && !st.job && !w.shady.person(at.x, at.z, 5) && Math.random() < 0.5) this.mugging(a.name);
  }

  private mugging(where: string): void {
    const st = this.store, w = this.world, want = muggerWants(st.state.cash), armed = !!w.guns.gun;
    this.mugCd = 300;
    w.crime.sendMuggers([-3.4, 3.4]);
    playSfx('whoosh');
    const end = (what: 'fight' | 'leave'): void => { this.ui.showScene(null); w.crime.muggers(what); };
    this.say(where, `A man steps out from behind the skip. Another one closes the way you came in. "Wallet. ${money(want)} and you go home with your teeth."`, [
      { label: `Hand over ${money(want)}.`, pick: () => { st.lose(want); end('leave'); st.toast('Mugged', `They were gone before you had put your wallet away. -${money(want)}`, 'error'); } },
      { label: 'Talk your way out.', pick: () => {
        const ok = Math.random() < 0.3 + st.crime.rep / 260;
        if (ok) { end('leave'); st.toast('They thought about it', st.crime.rep > 40 ? 'One of them recognised you. They both apologised.' : 'You talked about the weather until they got uncomfortable and left.', 'success'); }
        else { end('fight'); st.toast('That did not work', 'X to block, Q or click to punch.', 'error'); }
      } },
      ...(armed ? [{ label: 'Show them what is in your hand.', pick: () => { end('leave'); st.toast('Change of plan', 'They remember they have to be somewhere else.', 'success'); } }] : []),
      { label: 'Fight.', danger: true, pick: () => end('fight') },
    ]);
  }

  private told = false;
  /** Some packages come with an audience. */
  private dropRisk(): void {
    const j = this.store.job;
    if (j?.id !== 'drop') { this.told = false; return; }
    if (j.hot && j.legIdx === 1 && !this.told) {
      this.told = true;
      this.store.toast('Two whistles', 'Somebody talked. The police know about the package.', 'error');
      this.world.crime.commit('tip', true);
    }
  }
}
