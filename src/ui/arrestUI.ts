import { keyFor } from '../systems/keys';
import type { ArrestHud, ArrestScene } from '../world/arrest';

const SAY: Record<ArrestHud['at'], string> = {
  grab: 'They have got hold of you', down: 'They are putting you down', pin: 'They have got you pinned', cuff: 'The cuffs are going on', held: 'They are holding you',
  walk: 'They are walking you to the car', load: 'They are putting you in the car', back: 'Kick the door out', loose: 'Working the cuffs loose',
};
/** How nearly out of it you are, and what to do about it. The buttons work with a mouse or a thumb as well. */
export class ArrestUI {
  private el = document.createElement('div');
  private title: HTMLElement; private bar: HTMLElement; private keys: HTMLElement;
  private said = '';
  constructor(root: HTMLElement, private bust: () => ArrestScene) {
    this.el.className = 'fight-free interactive';
    this.el.innerHTML = '<b></b><div class="ff-bar"><i></i></div><div class="ff-keys"></div>';
    [this.title, this.bar, this.keys] = ['b', 'i', '.ff-keys'].map((q) => this.el.querySelector(q) as HTMLElement);
    this.el.addEventListener('pointerdown', (e) => {
      const what = (e.target as HTMLElement).closest('button')?.dataset.do;
      if (!what) return;
      e.preventDefault(); e.stopPropagation();
      if (what === 'kick') this.bust().kick(); else this.bust().pull(what === 'left' ? -1 : 1);
    });
    root.appendChild(this.el);
  }
  update(h: ArrestHud | null, touch: boolean): void {
    this.el.style.display = h ? 'block' : 'none';
    document.body.classList.toggle('nicked', !!h && h.slip === null);
    if (!h) return;
    const loose = h.slip !== null, full = loose ? h.slip! : h.grip;
    this.bar.style.width = `${Math.round(full * 100)}%`;
    this.el.classList.toggle('stun', h.stun); this.el.classList.toggle('near', full > 0.7);
    this.el.classList.toggle('nokick', !h.kick); this.el.classList.toggle('loose', loose);
    const k = (id: string): string => (touch ? '' : `<kbd>${keyFor(id)}</kbd>`), key = `${h.at}|${h.stun}|${touch}|${loose}|${h.cuffs}`;
    if (key === this.said) return;
    this.said = key;
    this.title.textContent = h.stun ? 'TASERED' : SAY[h.at];
    this.keys.innerHTML = loose ? ''
      : `<button data-do="left">${k('left')}Struggle</button><button data-do="right">${k('right')}Struggle</button><button data-do="kick" class="kick">${k('kick')}Kick</button>`;
  }
}
