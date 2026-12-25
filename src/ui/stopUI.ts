import { chargeFight } from '../systems/arrest';
import { playSfx } from '../systems/audio';
import type { GameStore } from '../systems/gameStore';
import type { Being } from '../systems/people';
import { hear, type Offence, type Plea } from '../systems/speed';
import type { CityWorld } from '../world/cityWorld';
import type { SceneNode } from './justiceFlow';

const usd = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;
const BRIBE = 300;
const OPEN: Record<Offence['kind'], [string, string]> = {
  speed: ['"Do you know how fast that was? I do. I have it written down."', '"Engine off, please. Do you know why I have stopped you?"'],
  light: ['"What colour was that light? Take your time. There are only three."', '"You went through a red back there. I think you know you did."'],
  wreck: ['"I followed the bits. There is a trail of bits." A torch goes along your bodywork, slowly.', '"Is this... is it all right? The car. It is making a noise like a cat in a bin."'],
  crash: ['"I watched you do that. I was standing RIGHT THERE."', '"That was quite a bang. Everybody still got their knees?"'],
  stolen: ['"Whose car is this?" The way it is asked, they know whose car it is.', '"The computer has gone a funny colour about this plate. Would you like to tell me about it?"'],
};

/** At the side of the road, with a torch in your eyes. */
export class StopUI {
  private pleaded = -1;
  constructor(private show: (n: SceneNode | null) => void, private st: GameStore, private world: CityWorld, private think: (b: Being, by: number) => void) {}

  open(o: Offence, b: Being): void {
    const st = this.st, who = `Officer ${b.name.split(' ')[1]}`, hard = b.t.temper > 55, day = st.life.day ?? 0, drunk = st.life.tipsy >= 40;
    const end = (how: 'done' | 'fled' | 'arrest'): void => { this.show(null); this.world.beat!.settle(how); if (how === 'arrest') this.world.crime.bust(); };
    const run = { label: 'Drive off.', danger: true, pick: () => end('fled') };
    if (drunk) {
      this.show({ speaker: who, text: '"Before anything else." They lean in, and lean out again. "How many have you had? Do not say two. Everybody says two."', choices: [
        { label: 'More than two.', pick: () => { const r = st.policeComply(); this.show(null); this.world.beat!.settle(r.arrested ? 'arrest' : 'done'); if (r.arrested) this.world.cuff((f) => { chargeFight(st.crime.case, f); this.world.onCharged('drink driving', 0); }, 1, (e) => chargeFight(st.crime.case, e)); } }, run] });
      return;
    }
    const plead = (p: Plea): void => {
      const v = hear(b, o, p, this.pleaded === day);
      if (p === 'sob') this.pleaded = day;
      if (p === 'bribe') { if (st.crime.dirty >= BRIBE) st.crime.dirty -= BRIBE; else st.state.cash -= BRIBE; playSfx('coin'); st.emit(); }
      this.think(b, v.out === 'warning' ? 4 : p === 'fair' ? 6 : -4);
      const paid = v.out === 'ticket';
      this.show({ speaker: who, text: v.text, html: paid ? `<div class="ticket"><b>AVERON CITY TRAFFIC</b><span>${st.plate}</span><p>${o.text[0].toUpperCase()}${o.text.slice(1)}</p><p>Fine <em>${usd(v.fine)}</em></p><p>Licence <em>${v.points ? `+${v.points} point${v.points > 1 ? 's' : ''}` : 'no points'}</em></p></div>` : '', choices: [
        v.out === 'arrest' ? { label: 'Put your hands on the wheel.', danger: true, pick: () => end('arrest') } : { label: paid ? 'Take the ticket.' : 'Thank you, officer.', pick: () => { if (paid) st.ticket(v.fine, v.points, o.text); end('done'); } },
        ...(v.out === 'arrest' ? [run] : []),
      ] });
    };
    if (o.kind === 'stolen') {
      this.show({ speaker: who, text: OPEN.stolen[hard ? 0 : 1], choices: [{ label: 'It is my cousin\'s.', pick: () => plead('lie') }, { label: 'All right. You have got me.', pick: () => end('arrest') }, run] });
      return;
    }
    this.show({ speaker: who, text: `${OPEN[o.kind][hard ? 0 : 1]}${o.kmh ? ` The gun says ${o.kmh}. The sign says ${o.limit}.` : ''}`, choices: [
      { label: 'Fair enough. That was me.', pick: () => plead('fair') },
      { label: o.kind === 'speed' ? 'That cannot be right.' : 'I do not think I did.', pick: () => plead('doubt') },
      { label: 'My mother is in hospital.', pick: () => plead('sob') },
      ...(st.crime.dirty >= BRIBE || st.state.cash >= BRIBE ? [{ label: `I think you dropped this. (${usd(BRIBE)})`, danger: true, pick: () => plead('bribe') }] : []),
      run,
    ] });
  }
}
