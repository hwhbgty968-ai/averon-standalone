import { playSfx } from '../systems/audio';
import { DOCTOR, askBack, foundBy, staffSeed, type Hurt } from '../systems/found';
import type { GameStore } from '../systems/gameStore';
import { being, type Being } from '../systems/people';
import { seasonOf } from '../systems/seasons';
import type { CityWorld } from '../world/cityWorld';
import type { Fighter } from '../world/crimeWorld';
import type { SceneNode } from './justiceFlow';
import type { PeopleUI } from './peopleUI';

type Choice = SceneNode['choices'][number];
const usd = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;
/** People at work who have a life of their own, and are old enough to be teased about it. */
const STAFF = ['mia', 'dave', 'priya', 'bouncer', 'host', 'chef', 'diner', 'cashier', 'shopper', 'receptionist', 'doctor', 'concierge', 'jo', 'ines', 'femi', 'rosa', 'sol', 'bram', 'angler', 'mechanic'];

/** Coming round, and the people who work in places. */
export class WakeUI {
  /** What went missing while you were out. */
  lost = 0;
  constructor(private show: (n: SceneNode | null) => void, private st: GameStore, private world: CityWorld, private people: PeopleUI) {
    world.onWake = (where, why, who) => { if (where === 'clinic') this.clinic(why); else if (who?.b) this.street(who, who.b); else world.getUp(); };
  }

  // ---------------------------------------------------------------- The clinic
  private clinic(why: Hurt): void {
    const [first, second] = DOCTOR[why], night = Math.round(250 * this.st.hospitalFactor());
    const up = (then?: () => void): void => { this.show(null); this.world.getUp(then); };
    const say = (text: string, asked: string[]): void => this.show({ speaker: 'Dr. Reyes', text, choices: [
      ...(asked.includes('how') ? [] : [{ label: 'How bad is it?', pick: () => say(`"${second}"`, [...asked, 'how']) }]),
      ...(asked.includes('who') ? [] : [{ label: 'Did anybody come with me?', pick: () => say(this.visitor(), [...asked, 'who']) }]),
      ...(this.st.life.health < 95 ? [{ label: `Let me stay until it stops hurting. (${usd(night)})`, pick: () => {
        if (!this.st.payFor(night, 'A night at the clinic')) return say('"I would love to. The hospital would love you to pay for it."', asked);
        const l = this.st.life; l.health = 100; l.energy = Math.min(100, l.energy + 35); l.hunger = Math.min(100, l.hunger + 25);
        this.st.save(); this.st.emit(); playSfx('bell');
        say('You sleep like something dropped down a well. There is soup. When you wake up properly, the doctor is reading your chart and nodding. "Better. Go away."', ['how', 'who']);
      } }] : []),
      { label: 'I would like to go now.', pick: () => up(() => this.world.seeOut()) },
      { label: 'I can find my own way out.', pick: () => up() },
    ] });
    say(`A light goes from one eye to the other. "Good, you are in there. ${first}"`, []);
  }
  private visitor(): string {
    const friend = Object.entries(this.st.life.people ?? {}).filter(([k, m]) => +k < 100000 && m.f >= 25).sort((a, b) => b[1].f - a[1].f)[0];
    if (friend) return `"${being(+friend[0]).name} did. Sat there for an hour, ate your grapes, and told me to tell you it was only half an hour." There is one grape left.`;
    return '"No." A pause. "The paramedic waved. I think it was at you."';
  }

  // ---------------------------------------------------------------- The street
  private street(f: Fighter, b: Being): void {
    const lost = this.lost, q = foundBy(b, lost, seasonOf(this.st.life.day ?? 0).id === 'winter'), up = (how: 'bye' | 'leave' | 'fight' | 'square', by: number): void => {
      this.show(null); this.people.think(b, by); this.world.getUp(() => this.world.crime.settle(f, how));
    };
    if (q.back > 0) this.give(q.back);
    this.lost = 0;
    const got = q.back > 0 ? ` ${usd(q.back)} goes back into your hand.` : '';
    const card = `<div class="who"><b>${b.job[0].toUpperCase()}${b.job.slice(1)}. ${b.words[0][0].toUpperCase()}${b.words[0].slice(1)} and ${b.words[1]}</b></div>`;
    const choices: Choice[] = q.kind === 'thief' && lost > 0 ? [
      { label: 'That is my money.', danger: true, pick: () => {
        const r = askBack(b, lost, this.world.crime.strength);
        if (r.back) this.give(r.back);
        this.show({ speaker: b.first, text: r.text, html: card, choices: [{ label: r.does === 'fight' ? 'Get up. Quickly.' : 'Get up.', danger: r.does === 'fight', pick: () => up(r.does ?? 'leave', -12) }] });
      } },
      { label: 'Close your eyes until they have gone.', pick: () => up('leave', 0) },
    ] : [
      { label: 'Thank you. Really.', pick: () => up('square', 14) },
      ...(this.st.state.cash >= 40 ? [{ label: 'Take this, for your trouble. ($40)', pick: () => { this.st.state.cash -= 40; this.st.emit(); playSfx('coin'); up('square', b.t.honest > 74 ? 18 : 24); } }] : []),
      { label: 'How long was I there?', pick: () => this.show({ speaker: b.first, text: b.t.warmth > 50 ? '"Long enough for a dog to make up its mind about you. I moved you after that."' : '"Long enough. A man was selling tickets."', html: card, choices: [{ label: 'Get up.', pick: () => up('square', 5) }] }) },
      { label: 'Do not touch me.', danger: true, pick: () => up('leave', -16) },
    ];
    this.show({ speaker: b.first, text: q.text + got, html: card, choices });
  }
  private give(n: number): void { this.st.state.cash += n; this.st.save(); this.st.emit(); playSfx('coin'); }

  // ---------------------------------------------------------------- Staff
  works(key: string): boolean { return STAFF.includes(key); }
  /** How they feel about you before you have opened your mouth. */
  greeting(key: string): string {
    if (!this.works(key)) return '';
    const f = this.st.life.people?.[staffSeed(key)]?.f ?? 0;
    return f <= -45 ? 'The smile goes off like a light. "Oh. It is you." ' : f <= -12 ? 'A look, and a small sigh. ' : f >= 40 ? '"There you are! Sit, sit. Or stand. Whatever you like." ' : f >= 12 ? 'A proper smile, not the work one. ' : '';
  }
  chat(key: string, name: string): boolean {
    if (!this.works(key)) return false;
    const b = being(staffSeed(key)), first = name.replace(/ \(.*/, '');
    this.people.open(b, first, { staff: true, does: (a) => {
      if (a === 'leave') return void this.world.say(first, 'Excuse me. I have to go and stand in the back for a minute.');
      this.show({ speaker: first, text: a === 'police' ? 'They have picked up the phone under the counter, and they are looking straight at you.' : 'They come round to your side, open the door, and hold it. "Out. Go on. Come back when you have learned to talk to people."', choices: [{ label: 'Leave.', pick: () => { this.show(null); this.world.beginExit(); if (a === 'police') this.world.crime.commit('warrant', true); } }] });
    } });
    return true;
  }
}
