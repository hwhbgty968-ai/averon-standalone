import { GUNS, type GunId } from '../systems/crime';
import type { GameStore } from '../systems/gameStore';
import { FITTINGS, ITEMS, MAX_KG, carried, careWord, magOf, roomFor, weight, type Fitting, type ItemDef, type ItemId, type Slot } from '../systems/inventory';
import type { CityWorld } from '../world/cityWorld';
import { gunPicture } from '../world/gunplay';

const S = (inner: string): string => `<svg viewBox="0 0 48 48" aria-hidden="true">${inner}</svg>`;
const ICON: Record<ItemId, string> = {
  bandage: S('<circle cx="24" cy="24" r="14" fill="#efe6d8"/><circle cx="24" cy="24" r="5" fill="#b9a98f"/><path d="M36 30l8 9-7 1-6-6z" fill="#efe6d8"/><path d="M14 18a14 14 0 0 1 12-4M13 26a14 14 0 0 0 8 10" stroke="#c9bca6" stroke-width="2" fill="none"/>'),
  medkit: S('<rect x="7" y="14" width="34" height="25" rx="4" fill="#d43d35"/><path d="M18 14v-4h12v4" stroke="#8f231d" stroke-width="3" fill="none"/><path d="M21 19h6v5h5v6h-5v5h-6v-5h-5v-6h5z" fill="#fff"/>'),
  plate: S('<path d="M12 9h24l4 7v19l-6 5H14l-6-5V16z" fill="#4e565f"/><path d="M15 13h18l3 5v15l-4 3H16l-4-3V18z" fill="#6f7a86"/><path d="M15 22h18" stroke="#4e565f" stroke-width="2"/>'),
  bar: S('<path d="M6 18l6-4 26 4 5 5-5 13-27-3-5-5z" fill="#f2a541"/><path d="M13 21l22 3-2 7-21-3z" fill="#fff3da"/><path d="M6 18l6-4 1 19-5-5z" fill="#c97f24"/>'),
  water: S('<path d="M20 5h8v6l4 6v24a3 3 0 0 1-3 3H19a3 3 0 0 1-3-3V17l4-6z" fill="#8fd6ef"/><rect x="19" y="3" width="10" height="5" rx="1.5" fill="#2c7fb8"/><rect x="16" y="23" width="16" height="11" fill="#eefaff"/>'),
  oil: S('<path d="M14 20h14v22H14z" fill="#d9b64a"/><path d="M18 20v-5h6v5M21 15L34 6" stroke="#8c7426" stroke-width="3" fill="none"/><path d="M34 22v20M31 42h6" stroke="#aeb4bb" stroke-width="3"/><path d="M31 16h6v8h-6z" fill="#7d5a34"/>'),
  tyrekit: S('<circle cx="24" cy="24" r="18" fill="#26282c"/><circle cx="24" cy="24" r="9" fill="#9aa2ab"/><circle cx="24" cy="24" r="3" fill="#26282c"/><rect x="30" y="8" width="11" height="8" rx="2" fill="#f2a541" transform="rotate(40 35 12)"/>'),
  jerry: S('<path d="M10 12h21l7 7v23H10z" fill="#c23b31"/><path d="M14 12V7h13v5" stroke="#7d211a" stroke-width="3" fill="none"/><path d="M31 12l7 7h-7z" fill="#7d211a"/><path d="M15 21l18 16M33 21L15 37" stroke="#7d211a" stroke-width="2.5"/>'),
  gloves: S('<path d="M12 43V26l-4-7 3-2 5 6V9h4v11h1V6h4v14h1V7h4v14h1v-9h4v17l-3 14z" fill="#3a4048"/><path d="M13 37h19" stroke="#6f7a86" stroke-width="2.5"/>'),
  mask: S('<path d="M9 22C9 11 15 5 24 5s15 6 15 17v14c0 5-7 8-15 8S9 41 9 36z" fill="#23262b"/><ellipse cx="17.500" cy="21" rx="5" ry="3.600" fill="#d9a988"/><ellipse cx="30.500" cy="21" rx="5" ry="3.600" fill="#d9a988"/><ellipse cx="24" cy="34" rx="5" ry="2.200" fill="#b7705f"/>'),
  burner: S('<rect x="14" y="7" width="20" height="36" rx="4" fill="#30353c"/><rect x="17" y="11" width="14" height="10" rx="1" fill="#9fd3a5"/><path d="M18 26h3M23 26h3M28 26h3M18 31h3M23 31h3M28 31h3M18 36h3M23 36h3M28 36h3" stroke="#aeb4bb" stroke-width="2.600"/><path d="M30 7V2" stroke="#30353c" stroke-width="3"/>'),
  shim: S('<circle cx="16" cy="30" r="9" fill="none" stroke="#9aa2ab" stroke-width="4"/><circle cx="34" cy="30" r="8" fill="none" stroke="#6f7a86" stroke-width="4"/><path d="M8 8l22 13" stroke="#f2d48a" stroke-width="2.500"/>'),
};
const money = (n: number): string => `$${Math.round(n).toLocaleString()}`;

/** What is on you, what is put away, and what whoever you are standing in front of will sell you. */
export class BagUI {
  constructor(private store: GameStore, private world: CityWorld, private host: { redraw: () => void }) {}

  /** Can you get at the things you have put away? */
  private get atStash(): string | null {
    const i = this.world.getInteriorInfo();
    if (i?.kind === 'home') return 'At home';
    if (i?.kind === 'underworld') return 'Behind Silas\'s counter';
    if (i?.kind === 'downside') return 'Under Tully\'s stool';
    if (i?.kind === 'ninth') return 'In a drawer with no name on it';
    return !i && this.world.byOwnCar() ? 'In the boot of your GT' : null;
  }
  private get shop(): ItemDef['from'][number] | null {
    const k = this.world.getInteriorInfo()?.kind;
    return k === 'store' ? 'store' : k === 'clinic' ? 'clinic' : k === 'underworld' || k === 'downside' ? 'silas' : null;
  }

  render(body: HTMLElement): void {
    const st = this.store, c = st.crime, b = st.bag, kg = weight(b, c), stash = this.atStash, shop = this.shop;
    const root = document.createElement('div');
    root.className = 'inv';
    body.append(root);
    const make = (cls: string, html = '', parent: HTMLElement = root, tag = 'div'): HTMLElement => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; parent.append(e); return e; };
    const act = (parent: HTMLElement, label: string, on: () => void, cls = 'btn dark', off = false): void => { const q = make(cls, label, parent, 'button') as HTMLButtonElement; q.disabled = off; q.onclick = () => { on(); this.host.redraw(); }; };

    make('inv-kg', `<span>Carrying ${kg} kg of ${MAX_KG}</span><i><b class="${kg > 18 ? 'bad' : kg > 11 ? 'mid' : ''}" style="width:${Math.min(100, (kg / MAX_KG) * 100)}%"></b></i><span>${kg > 11 ? 'Slowing you down' : 'Light on your feet'}</span>`);

    // --- In your hands
    const arms = make('inv-guns');
    for (const [slot, key, name] of [['side', 2, 'Sidearm'], ['long', 3, 'Long gun']] as [Slot, number, string][]) {
      const id = b[slot], el = make(`inv-gun${id ? '' : ' none'}`, '', arms);
      make('inv-slot', `<kbd>${key}</kbd>${name}`, el);
      if (!id) { make('inv-empty', slot === 'side' ? 'Nothing on your hip' : 'Nothing on your back', el); continue; }
      const g = GUNS.find((q) => q.id === id)!, care = b.care[id]!;
      el.append(gunPicture(id, care, slot === 'long' ? 300 : 190, 96));
      make('inv-name', `<b>${g.name}</b><span>${this.world.guns.loaded(id)} in the magazine of ${magOf(id, care)}, ${c.guns[id] ?? 0} spare</span>`, el);
      make('inv-care', `<i><b class="${care.wear > 0.65 ? 'bad' : care.wear > 0.35 ? 'mid' : ''}" style="width:${Math.round((1 - care.wear) * 100)}%"></b></i><span>${careWord(care.wear)}</span>`, el);
      const row = make('inv-row', '', el), fits = (Object.keys(FITTINGS) as Fitting[]);
      for (const f of fits) {
        if (care[f]) make('inv-tag', FITTINGS[f].name, row, 'span');
        else if (shop === 'silas') act(row, `${FITTINGS[f].name} ${money(FITTINGS[f].price)}`, () => st.fitGun(id, f));
      }
      if (shop === 'silas') act(row, `${g.pack} rounds ${money(g.ammoPrice)}`, () => st.buyGun(id), 'btn gold', (c.guns[id] ?? 0) >= g.pack * 5);
      if (stash) act(row, 'Put away', () => { if (this.world.guns.gun?.id === id) this.world.selectWeapon(null); st.holster(slot, null); });
    }

    // --- In your bag
    const cols = make('inv-cols'), bag = make('inv-pile', '<h4>In your bag</h4>', cols), grid = make('inv-grid', '', bag), has = ITEMS.filter((i) => (b.items[i.id] ?? 0) > 0);
    for (const i of has) this.tile(grid, i, b.items[i.id]!, b.worn.includes(i.id), (row) => {
      if (i.wear) act(row, b.worn.includes(i.id) ? 'Take off' : 'Put on', () => st.wearItem(i.id), b.worn.includes(i.id) ? 'btn gold' : 'btn dark');
      else if (i.use) act(row, i.use, () => this.world.useItem(i.id), 'btn dark');
      if (stash) act(row, 'Put away', () => st.moveItem(i.id, 'stash'));
    });
    if (!has.length) make('inv-empty', 'Empty pockets. Q-Mart sells the useful things.', grid);

    // --- Put away
    const away = GUNS.filter((g) => c.guns[g.id] !== undefined && !carried(b).includes(g.id)), kept = ITEMS.filter((i) => (b.stash[i.id] ?? 0) > 0);
    const store = make('inv-pile', `<h4>Put away</h4><p>${stash ? `${stash}.` : 'Police cannot take what is put away. You get at it from your car boot, your home, or Silas.'}</p>`, cols), g2 = make('inv-grid', '', store);
    for (const g of away) {
      const el = make('inv-item gun', '', g2);
      el.append(gunPicture(g.id, b.care[g.id], 132, 52));
      make('', `<b>${g.name}</b><span>${careWord(b.care[g.id]?.wear ?? 0)}, ${c.guns[g.id]} rounds</span>`, el);
      if (stash) act(make('inv-row', '', el), 'Carry', () => { if (this.world.guns.gun?.slot === g.slot) this.world.selectWeapon(null); st.holster(g.slot, g.id); }, 'btn dark');
    }
    for (const i of kept) this.tile(g2, i, b.stash[i.id]!, false, (row) => { if (stash) act(row, 'Take', () => st.moveItem(i.id, 'bag'), 'btn dark', roomFor(b, c, i.id) < 1); });
    if (!away.length && !kept.length) make('inv-empty', 'Nothing put away.', g2);

    // --- For sale here
    if (shop) {
      const sell = make('inv-pile wide', `<h4>${{ store: 'On the shelves', clinic: 'From the pharmacy', silas: 'Under Silas\'s counter' }[shop]}</h4>`), g3 = make('inv-grid', '', sell);
      for (const i of ITEMS.filter((q) => q.from.includes(shop))) this.tile(g3, i, 0, false, (row) => act(row, `Buy ${money(i.price)}`, () => st.buyItem(i.id, shop === 'silas'), 'btn gold', roomFor(b, c, i.id) < 1), true);
    }
  }

  private tile(parent: HTMLElement, i: ItemDef, n: number, on: boolean, buttons: (row: HTMLElement) => void, full = false): void {
    const el = document.createElement('div');
    el.className = `inv-item${on ? ' on' : ''}`;
    el.innerHTML = `${ICON[i.id]}<div><b>${i.name}${n > 1 ? ` <em>${n}</em>` : ''}</b><span>${full || !i.use ? i.blurb : i.blurb.split('. ').slice(-1)[0]}</span></div>`;
    const row = document.createElement('div');
    row.className = 'inv-row';
    buttons(row);
    el.append(row);
    parent.append(el);
  }

  /** The strip at the bottom of the screen: what each number key does. */
  strip(): string {
    const b = this.store.bag, cur = this.world.guns.gun?.id ?? null, items = b.items, heal: ItemId | null = items.bandage ? 'bandage' : items.medkit ? 'medkit' : null;
    const cell = (k: number, on: boolean, html: string): string => `<div class="${on ? 'on' : ''}"><kbd>${k}</kbd>${html}</div>`;
    const name = (id: GunId | null): string => (id ? GUNS.find((g) => g.id === id)!.name : '');
    return [
      b.side || b.long ? cell(1, !cur, 'Hands') : '', b.side ? cell(2, cur === b.side, name(b.side)) : '', b.long ? cell(3, cur === b.long, name(b.long)) : '',
      heal ? cell(4, false, `${heal === 'bandage' ? 'Bandage' : 'First aid'} ${items[heal]}`) : '', items.plate ? cell(5, false, `Plate ${items.plate}`) : '',
    ].join('');
  }
}
