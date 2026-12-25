import { playSfx } from '../systems/audio';
import { defOf } from '../systems/catalogs';
import { feeling, soul } from '../systems/bonds';
import { blockOf, plain } from '../systems/company';
import { DISTRICT_NAME, type District } from '../systems/cityPlan';
import { ARMOUR_PRICE, CLEAN_PRICE, CONTRACTS, GUARD_PRICE, GUNS, RIVALS, fenceCut, payFor, rankFor } from '../systems/crime';
import type { GameStore } from '../systems/gameStore';
import { evidence } from '../systems/justice';
import { OPS, OP_LEVELS, PERKS, TROUBLE, memberWage, opDef, upgradeOp, type Op } from '../systems/ops';
import { GREYWATER } from '../systems/outlands';
import { CONDUCT, DAY, NIGHT, RIOT_NAME, SCARES, behave, canRiot, daysLeft, inDays, period, toMax, untilNext, type Bout, type Way } from '../systems/prison';
import { INFLUENCE, KNOCK, POT, TIERS, WAYS } from '../systems/society';
import type { CityWorld } from '../world/cityWorld';
import type { Agent, JailNews } from '../world/jail';
import type { Front } from '../world/hideaways';
import { blockMap } from './blockMap';
import type { SceneNode } from './justiceFlow';
import { StopUI } from './stopUI';
import { CardTable, PeopleUI, type Sharp } from './peopleUI';
import { WakeUI } from './wakeUI';
import { InsideUI } from './insideUI';
import { being, memory, type Being } from '../systems/people';
import { lifeOf } from '../systems/chat';
import type { Fighter } from '../world/crimeWorld';
import { feastOn, seasonOf } from '../systems/seasons';

export type UnderTab = 'down' | 'jobs' | 'heists' | 'ops' | 'crew' | 'fence' | 'arms' | 'hire' | 'below';
export interface UnderHost {
  showScene: (n: SceneNode | null) => void;
  busy: () => boolean;
  redraw: () => void;
  openUnder: (tab: UnderTab) => void;
  open: (tab: 'Businesses' | 'Bag' | 'Law') => void;
  heist: { board: (body: HTMLElement) => void } | null;
  close: () => void;
  readonly showing: string | null;
}
type Choice = SceneNode['choices'][number];
const usd = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const safe = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const bar = (v: number, hex: string): string => `<u class="un-bar"><s style="width:${Math.max(0, Math.min(100, v))}%;background:${hex}"></s></u>`;

/** The part of the city that does not have a sign: conversations that count, operations, crew, the people below, and prison. */
export class UnderUI {
  tab: UnderTab = 'jobs';
  private draft: { type: string; name: string; site: string; front: string } | null = null;
  private sec = 0;
  private jail: HTMLElement;
  private alarm: HTMLElement;
  private pull: HTMLElement;
  private stops: StopUI;
  readonly people: PeopleUI;
  readonly wake: WakeUI;
  private table: CardTable;
  readonly inside: InsideUI;
  private night = false;
  private scare = false;
  private guardsWaiting = false;

  constructor(private ui: UnderHost, private st: GameStore, private world: CityWorld, hud: HTMLElement) {
    this.jail = document.createElement('div');
    this.jail.className = 'jail-hud';
    this.jail.style.display = 'none';
    hud.appendChild(this.jail);
    this.alarm = document.createElement('div');
    this.alarm.className = 'jail-warn';
    hud.appendChild(this.alarm);
    this.pull = document.createElement('div');
    this.pull.className = 'jail-warn pull';
    hud.appendChild(this.pull);
    this.people = new PeopleUI((n) => ui.showScene(n), st, () => ({ inside: world.isJailed(), day: st.life.day ?? 0, hour: st.clockTime, wet: world.rain > 0.3, season: seasonOf(st.life.day ?? 0).id, feast: !!feastOn(st.life.day ?? 0), fame: st.crime.rep / 4, wanted: world.crime.wanted.stars > 0, mark: world.marked }), (who, text) => world.say(who, text));
    world.onSlap = () => { if (!st.life.slapped) { st.life.slapped = true; st.toast('Slapped', 'That will show for a couple of minutes. People will ask.', 'warning'); } };
    world.onPinched = (id, kind, what, kg, who) => {
      const pal = /^home:pal_(\d+)/.exec(id);
      if (pal) { const b = being(Number(pal[1])); this.people.think(b, -14); world.say(b.first, `Is that my ${what}? You could have ASKED.`); return; }
      if (kind === 'home' || world.isJailed() || Math.random() > 0.35 + Math.min(0.5, kg / 20)) return; // nobody was looking
      world.say(who, `Oi! That ${what} lives HERE!`);
      window.setTimeout(() => { world.crime.commit('shoplift'); st.toast('Somebody saw', `Walking out with a ${what} counts as stealing it. It is not worth it. It is a ${what}.`, 'warning'); }, 2600);
    };
    this.inside = new InsideUI(ui, st, world, this.people, (a, b, c, d, e, f) => this.bout(a, b, c, d, e, f));
    this.inside.plans = () => this.plans();
    this.wake = new WakeUI((n) => ui.showScene(n), st, world, this.people);
    this.stops = new StopUI((n) => ui.showScene(n), st, world, (b, by) => this.people.think(b, by));
    const beat = world.beat!;
    beat.onClocked = (o, b) => { const n = `Officer ${b.name.split(' ')[1]}`; world.say(n, o.kind === 'speed' ? 'You. In the hurry. Pull over.' : o.kind === 'stolen' ? 'Driver, that car is not yours. Pull over NOW.' : 'Driver, pull over, please. Side of the road.'); };
    beat.onWindow = (o, b) => { if (ui.busy()) return false; this.stops.open(o, b); return true; };
    beat.onFled = () => { if (!world.crime.wanted.stars) world.crime.commit('fled_stop', true); };
    beat.onJoin = (at) => world.crime.join(at);
    beat.onGun = () => { world.crime.commit('brandish', true); };
    world.crime.feel = (seed) => memory(st.life.people ?? {}, seed).f;
    world.crime.onUpset = (b, by) => this.people.think(b, by);
    world.crime.onRing = (f) => st.toast(f.row?.why === 'crash' ? 'They rang the police' : 'Someone rang the police', f.row?.why === 'crash' ? 'You did not settle it, so somebody else will.' : `${f.name ?? 'They'} described you very well.`, 'warning');
    this.table = new CardTable((n) => ui.showScene(n), st, this.people, (n) => { const p = st.under.prison; p.name = Math.max(0, Math.min(100, p.name + n)); });
    world.onJail = (n, a) => this.inTrouble(n, a);
    world.below = { ways: () => st.crime.ways, inside: () => st.crime.inside, knock: () => st.under.ready && !st.crime.rest.knock };
    world.frontLabel = (key) => {
      const o = key.startsWith('op:') ? st.under.op(key.slice(3)) : null;
      if (o) return `Press E — ${o.name}${o.trouble ? ' (somebody is waiting)' : o.safe >= 1 ? ` (${usd(o.safe)} in the safe)` : ''}`;
      if (key.startsWith('pal:')) return `Press E — Knock for ${being(Number(key.slice(4))).first}`;
      return `Press E — ${st.bizName(key.slice(4))}`;
    };
  }
  private say(speaker: string, text: string, choices: Choice[], html = ''): void { this.ui.showScene({ speaker: safe(speaker), text, choices, html }); }
  private bye(label = 'Leave.'): Choice { return { label, pick: () => this.ui.showScene(null) }; }

  // ---------------------------------------------------------------- Talking to people

  /** One conversation. What you say is remembered. `also` is whatever else you can do with them. */
  talk(id: string, also: () => Choice[] = () => []): void {
    const u = this.st.under, m = u.meet(id);
    if (!m) return;
    const mood = `<div class="un-mood">${feeling(m.v)}</div>`;
    this.say(m.name, m.text, [
      ...m.say.map((label, i) => ({ label, pick: () => {
        const r = u.reply(id, i), v = u.meet(id)!;
        const after = (): void => (r.gift ? this.say(v.name, r.gift.text, [{ label: 'Go on.', pick: () => this.talk(id, also) }, this.bye('Keep that to yourself.')], '<div class="un-gift">Something they do not tell everybody</div>') : this.talk(id, also));
        this.say(v.name, r.text, [{ label: 'Stay a little.', pick: after }, ...(r.gift ? [] : [this.bye('Leave it there.')])], `<div class="un-mood">${feeling(v.v)}</div>`);
      } })),
      ...also(),
      this.bye(m.say.length ? 'Another time.' : 'Leave them to it.'),
    ], mood);
  }
  /** Anybody at all, on any pavement. */
  private passer(): void {
    const cr = this.world.crime, f = cr.greet(), b = f?.b;
    if (!f || !b) return;
    this.world.faceTo(f.x, f.z);
    const met = (memory(this.st.life.people ?? {}, b.seed).met ?? 0) > 0, row = f.mood === 'cross' ? f.row! : null, name = row?.why === 'crash' ? `${b.first}, the other driver` : met ? b.name : b.first;
    const shut = (how: Parameters<typeof cr.settle>[1]): void => { this.ui.showScene(null); cr.settle(f, how); };
    if (!row) return this.people.open(b, name, { street: true, fem: (f.idx ?? 0) % 2 === 1, end: () => cr.settle(f, 'bye'), does: (a) => {
      if (a === 'invite') return this.goRound(f, b);
      if (a === 'rob') { cr.settle(f, 'square'); cr.mug(); return; }
      if (a === 'slap' || a === 'fight') this.world.linger = a === 'slap' ? 2.2 : 0.8;
      cr.settle(f, a);
    } });
    const after = (text: string, how: Parameters<typeof cr.settle>[1], label: string, by: number): void => { this.people.think(b, by); this.say(name, text, [{ label, danger: how === 'fight', pick: () => shut(how) }]); };
    const hot = b.t.temper > 55, chance = (n: number): boolean => Math.random() < n;
    if (row.why === 'crash') {
      const quote = Math.round(row.cost * (b.t.honest < 34 ? 1.8 : 1) / 10) * 10, insured = this.st.life.insured;
      this.say(name, hot ? '"Do you see that? That is a DOOR. It used to be a good one. What are you going to do about it?"' : '"I think it still drives. I am shaking a bit. What do we do now?"', [
        ...(this.st.state.cash >= quote ? [{ label: `Pay for it, here and now. ($${quote.toLocaleString()})`, pick: () => { if (!this.st.payFor(quote, 'Settling a crash')) return; playSfx('coin'); this.st.life.lawsuit = undefined; /* nobody sues over a thing that has been paid for */ after(b.t.honest < 34 ? 'It is counted fast and put away faster. You have a feeling that was more than a door.' : '"Oh. Well. That is decent of you. That is actually decent."', 'square', 'Drive safely.', 25); } }] : []),
        { label: insured ? 'Swap insurance details.' : 'Swap details. (You are not insured.)', pick: () => { if (insured) { after('You both write things on the backs of receipts. It is almost friendly.', 'square', 'Mind how you go.', 12); return; } if (b.t.honest > 50) after('"There is no such company as that," they say, looking it up. "There is no such STREET as that."', 'police', 'Oh.', -15); else after('They put the receipt in a pocket without reading it.', 'square', 'Walk away slowly.', 2); } },
        { label: 'I am so sorry. Are you hurt?', pick: () => { if (chance(0.2 + b.t.warmth / 130 - b.t.temper / 300)) after('"I am all right. I think I am all right." A long breath. "It is only a car. Go on. Go."', 'square', 'Thank you.', 20); else after('"Sorry does not come in door-shaped, does it?"', 'bye', 'Fair.', 4); } },
        { label: 'You pulled out in front of me!', danger: true, pick: () => { if (b.t.nerve < 42) after('"Did I? Oh. Oh no, did I?" They look at the road as if it might tell them.', 'square', 'Drive more carefully.', -8); else if (f.wild) after('Something behind their eyes goes very quiet. They roll up one sleeve, neatly.', 'fight', 'Put your hands up.', -35); else after('"I was PARKED at a RED LIGHT." The phone is already out.', 'police', 'Time to go.', -25); } },
        this.bye('Say nothing.'),
      ]);
      return;
    }
    this.say(name, row.why === 'bump' ? '"You walked straight through me. Like a beaded curtain. I am a PERSON."' : '"I remember what you did. I tell people about it. At parties. I am not invited to many now."', [
      { label: 'You are right. I am sorry.', pick: () => { if (chance(0.35 + b.t.warmth / 160)) after('It takes a while to go in. "Fine. FINE. Thank you."', 'square', 'Go in peace.', 22); else after('"Not good enough."', f.wild ? 'fight' : 'bye', f.wild ? 'Put your hands up.' : 'Leave it.', 3); } },
      ...(this.st.state.cash >= 100 ? [{ label: 'Let me make it right. ($100)', pick: () => { if (!this.st.payFor(100, 'An apology')) return; playSfx('coin'); after(b.t.honest > 74 ? '"I do not want your money. I wanted you to offer it."' : '"...That will do."', 'square', 'No hard feelings.', 30); } }] : []),
      { label: 'Get out of my way.', danger: true, pick: () => (f.wild || b.t.nerve > 55 ? after('"Make me," they say, and hand their phone to a stranger to hold.', 'fight', 'Put your hands up.', -20) : after('They get out of your way. They will be thinking of better answers until Thursday.', 'leave', 'Walk on.', -20)) },
      this.bye('Say nothing.'),
    ]);
  }
  /** You have been asked in. They walk you there, and it is there from then on. */
  private goRound(f: Fighter, b: Being): void {
    const l = this.st.life, pals = (l.pals ??= []);
    let pal = pals.find((v) => v.s === b.seed);
    if (!pal) {
      const at = this.world.homeNear(f.x, f.z, b.seed, [...this.fronts().map((v) => v.site)]);
      if (!at) { this.world.say(b.first, 'Oh, I have left my keys at work. Another day. I mean it.'); this.world.crime.settle(f, 'bye'); return; }
      pal = { s: b.seed, i: f.idx ?? 0, at, lv: Math.floor(b.seed * 7.3) % 3 };
      pals.push(pal);
      if (pals.length > 6) pals.splice(pals.map((v, i) => ({ i, f: memory(l.people ?? {}, v.s).f })).slice(0, -1).sort((x, y) => x.f - y.f)[0].i, 1);
      this.st.save();
    }
    this.world.hide.sync(this.fronts());
    const p = this.world.hide.at(`pal:${b.seed}`), { s, i, lv } = pal;
    if (!p) { this.world.crime.settle(f, 'bye'); return; }
    this.world.setGps({ x: p.x, z: p.z, label: `${b.first}'s place` });
    this.st.toast(`${b.first} has asked you round`, 'Walk with them. You can knock there again whenever you like.', 'success');
    this.world.crime.lead(f, { x: p.x - 0.2, z: p.z - 0.2 }, () => this.world.visit(s, i, b.first, lv, () => { this.world.crime.remove(f); this.world.setGps(null); this.world.say(b.first, 'Shoes on, shoes off, I do not mind. Sit down.'); }));
  }
  /** Knocking on a door you have been asked in at before. */
  private knock(seed: number): void {
    const q = this.st.life.pals?.find((v) => v.s === seed), b = being(seed), f = memory(this.st.life.people ?? {}, seed).f, h = this.st.clockTime % 24;
    if (!q) return;
    playSfx('thud');
    if (f < -8) { this.say('The door', `The curtain moves. ${b.first} looks at you through it, for some time, and then the curtain moves back.`, [this.bye('Go away, then.')]); return; }
    if (h < 7 || h > 23.4) { this.say('The door', 'It is the middle of the night. Somewhere upstairs, somebody turns over.', [this.bye('Come back tomorrow.')]); return; }
    this.world.visit(q.s, q.i, b.first, q.lv, () => this.world.say(b.first, f > 40 ? 'There you are! I was about to eat it all myself.' : 'Oh! Come in, come in. Mind the bicycle.'));
  }
  /** In their front room. */
  private hosted(seed: number): void {
    const b = being(seed), q = this.st.life.pals?.find((v) => v.s === seed), day = this.st.life.day ?? 0, out = (): void => { this.people.think(b, -12); this.world.beginExit(); };
    this.people.open(b, b.first, { atHome: true, fem: (q?.i ?? 0) % 2 === 1, does: (a) => { if (a !== 'invite') { if (a === 'fight') this.world.say(b.first, 'Out of my house. OUT.'); out(); } }, also: () => [
      ...(q && q.ate !== day ? [{ label: 'Stay for something to eat.', pick: () => { q.ate = day; this.st.socialAction({ hunger: 38, mood: 10, energy: 8, label: `Dinner at ${b.first}'s` }); this.people.think(b, 7); this.say(b.first, `It is ${lifeOf(b).food.split(/[.,]/)[0]}. There is far too much of it, and they watch your face for the first bite and pretend not to.`, [{ label: 'It is wonderful.', pick: () => this.hosted(seed) }]); } }] : []),
      { label: 'Look at the photographs.', pick: () => { const l = lifeOf(b), m = memory(this.st.life.people ?? {}, seed); if (!(m.k ?? '').includes('f')) { m.k = `${m.k ?? ''}f`; this.people.think(b, 4); } this.say(b.first, `${l.roots === 'orphan' ? 'There is only one: forty children on some steps, squinting. A finger has rubbed a mark on the glass over the third from the left.' : l.roots === 'foster' ? 'Six different houses, and the same serious child outside every one.' : l.roots === 'silent' ? 'Two boys on a wall. It is turned slightly to face the corner.' : 'A row of them, none quite straight. The same nose, over and over.'} ${l.more}`, [{ label: 'Thank you for telling me.', pick: () => this.hosted(seed) }]); } },
      { label: 'Play cards.', pick: () => this.table.sit([{ b, name: b.first, anger: out }]) },
    ] });
  }
  /** The ones in uniform have names as well, and some of them talk too much. */
  private officer(): void {
    const at = this.world.playerAt(), q = this.world.beat?.officer(at.x, at.z);
    if (!q) return;
    const b = q.b, name = `Officer ${b.name.split(' ')[1]}`, posts = this.world.beat!.posts.filter((p) => !p.busy);
    this.people.open(b, name, { staff: true, does: (a) => { if (a !== 'leave') { this.world.crime.commit('assault', true); } }, also: () => [
      { label: 'Anywhere I should drive slowly today?', pick: () => {
        const f = memory(this.st.life.people ?? {}, b.seed).f, p = posts[(b.seed + (this.st.life.day ?? 0)) % Math.max(1, posts.length)];
        this.say(name, !p ? '"Everywhere. That is the idea."' : f + b.t.warmth > 62 ? `They look both ways. "${p.where}. You did not hear it from me. You heard it from the wind."` : '"Yes. All of it. There are signs."', [{ label: 'Right.', pick: () => this.ui.showScene(null) }]);
      } },
    ] });
  }
  /** Blue lights in the mirror, and how long you have got. */
  private mirror(): void {
    const h = this.ui.busy() ? null : this.world.beat?.hud() ?? null, t = h ? `<b>${Math.ceil(h.left)}</b><span>PULL OVER. ${h.text[0].toUpperCase()}${h.text.slice(1)}</span>` : '';
    if (t === this.pulled) return;
    this.pulled = t; if (t) this.pull.innerHTML = t; this.pull.classList.toggle('on', !!t);
  }
  private pulled = '';
  /** Other people's business: the old man, the streets below, the office with no sign. */
  more: ((kind: string, target: string) => boolean)[] = [];
  /** The page about the streets below the streets. */
  down: (row: (h: string, b?: [string, () => void, string?, boolean?][]) => HTMLElement, t: (a: string, b: string, k?: string) => string) => void = () => {};
  knows(id: string): boolean { return !!soul(id) || this.wake.works(id); }

  /** Everything the prompt can point at that belongs here. */
  interact(kind: string, target = ''): boolean {
    if (this.more.some((f) => f(kind, target))) return true;
    if (kind === 'undercroft') { this.door(target); return true; }
    if (kind === 'front') { this.front(target); return true; }
    if (kind === 'bus') { playSfx('door'); this.world.teleportPlayer(35, 24); this.st.toast('The Greywater bus', 'Nobody on it looks at anybody. It stops outside the police station, which feels pointed.', 'info'); return true; }
    if (kind === 'jail') { this.wing(target); return true; }
    if (kind !== 'talk') return false;
    if (target === 'ped') { this.passer(); return true; }
    if (target === 'cop') { this.officer(); return true; }
    if (target.startsWith('pal_')) { this.hosted(Number(target.slice(4))); return true; }
    if (target.startsWith('soul_')) { this.inmate(target.slice(5)); return true; }
    if (target.startsWith('black_')) return this.inside.spot(target);
    if (target.startsWith('jail_')) { this.staff(target.slice(5)); return true; }
    if (target.startsWith('uw_')) { this.belowTalk(target.slice(3)); return true; }
    return false;
  }

  // ---------------------------------------------------------------- Doors

  private door(id: string): void {
    const c = this.st.crime, u = this.st.under;
    if (c.inside) {
      if (this.world.crime.wanted.stars && !this.world.crime.wanted.searching) { this.st.toast('Not with them watching', 'Lose whoever can see you first. You would not lead them down there.', 'warning'); return; }
      if (!c.ways.includes(id)) u.findWay(id);
      playSfx('door');
      this.world.beginEnterUndercroft(id);
      return;
    }
    playSfx('clang');
    this.say('The slot in the door', KNOCK.text, KNOCK.answers.map((a) => ({ label: a.label, pick: () => {
      if (!a.ok) { c.rest.knock = 60; playSfx('clang'); this.say('The slot in the door', a.reply, [this.bye('Step back.')]); return; }
      this.say('The slot in the door', a.reply, [{ label: 'Wipe your feet.', pick: () => { this.ui.showScene(null); u.welcome(); playSfx('door'); this.world.beginEnterUndercroft('steel'); this.st.toast('The Undercroft', 'It goes on for much further than it should.', 'success'); } }]);
    } })));
  }

  private front(key: string): void {
    const st = this.st;
    if (key.startsWith('pal:')) return this.knock(Number(key.slice(4)));
    if (key.startsWith('biz:')) {
      const id = key.slice(4), b = st.state.businesses[id];
      if (b && !st.crime.rest[`v_${id}`] && (b.co?.stage ?? 'open') === 'open') { st.crime.rest[`v_${id}`] = 240; b.staffMorale = Math.min(100, b.staffMorale + 5); st.toast(st.bizName(id), 'You came in yourself. Everybody stands up a little straighter. Morale +5.', 'success'); }
      this.ui.open('Businesses');
      return;
    }
    const o = st.under.op(key.slice(3));
    if (!o) return;
    const team = st.crime.crew.filter((m) => m.op === o.id && !m.away);
    this.say(o.name, o.shut > 0 ? 'The shutter is down and there is tape across the door.' : team.length ? `${safe(team[0].name)} lets you in without a word, looks up and down the street, and lets the shutter down again.` : 'It is dark, and the only thing moving is you. Nobody is running this place.', [
      ...(o.trouble ? [{ label: `Deal with it: ${TROUBLE[o.trouble.kind].title.toLowerCase()}`, danger: true, pick: () => this.trouble(o) }] : []),
      ...(o.safe >= 1 ? [{ label: `Empty the safe (${usd(o.safe)})`, pick: () => { const n = st.under.collect(o.id); this.say(o.name, `${usd(n)}, in elastic bands. ${team.length ? 'They are glad you came yourself.' : ''}`, [this.bye('Out the back.')]); } }] : []),
      { label: 'See how it is doing.', pick: () => { this.ui.showScene(null); this.ui.openUnder('ops'); } },
      this.bye(),
    ]);
  }
  private trouble(o: Op): void {
    if (!o.trouble) return this.ui.showScene(null);
    const t = TROUBLE[o.trouble.kind], who = this.st.crime.crew.find((m) => m.id === o.trouble!.who)?.name ?? 'somebody';
    this.say(t.title, safe(t.text(o, who)), t.answers(o).map((a, i) => ({ label: `${a.label}. ${a.note}`, pick: () => { const r = this.st.under.settleTrouble(o.id, i); playSfx(r?.good ? 'coin' : 'error'); this.say(t.title, safe(r?.text ?? ''), [this.bye('Good to know.')]); } })));
  }

  // ---------------------------------------------------------------- Below

  private tales(who: string, name: string, back: () => void): Choice[] {
    const t = this.st.under.tale(who);
    if (!t) return [];
    const page = (i: number): void => this.say(name, t.text[i], [i < t.text.length - 1 ? { label: 'Go on.', pick: () => page(i + 1) } : { label: 'Say nothing for a moment.', pick: () => { this.st.under.heard(t); back(); } }], `<div class="un-gift">${t.title}</div>`);
    return [{ label: `Ask: ${t.title.toLowerCase().replace(/^the ledger/, 'the ledger')}`, pick: () => page(0) }];
  }
  private belowTalk(k: string): void {
    const st = this.st, u = st.under, c = st.crime, again = (): void => this.belowTalk(k);
    if (k === 'arms') return this.ui.openUnder('arms');
    if (k === 'crew') return this.ui.openUnder('hire');
    if (k === 'fence') return this.ui.openUnder('fence');
    if (k === 'bar') {
      const hot = [...c.ops].sort((x, y) => y.heat - x.heat)[0], wait = Math.ceil(c.rest.juno ?? 0);
      return this.say('Juno', ['"Tea, or the other thing? The other thing is also tea, but we do not discuss it."', '"Mind the step. There is no step. It tells me who is drunk."', '"Detectives drink on the other side of that wall. I leave the pipe uncapped. Terrible draught. Lovely acoustics."'][u.now % 3], [
        { label: 'Tea, please.', pick: () => { st.socialAction({ mood: 8, energy: 8, label: 'Tea' }); this.say('Juno', 'It arrives in a jam jar, too hot, with the spoon standing up in it. "On the house. Everything is on the house. We have no idea whose house it is."', [{ label: 'Stay a while.', pick: again }, this.bye('Thank you.')]); } },
        ...(wait ? [] : [{ label: 'What are they saying next door?', pick: () => {
          c.rest.juno = 240;
          if (hot && hot.heat > 8) { hot.heat = Math.max(0, hot.heat - 25); this.say('Juno', safe(`"They were saying ${hot.name}. Twice." She dries a jar. "So I leaned on the pipe and had a loud chat about a place across town. They wrote it all down. Bless them." They will be looking elsewhere for a while.`), [{ label: 'I owe you.', pick: again }]); }
          else { this.say('Juno', '"Nothing about you. I listened to the end, and one of them is getting divorced." She looks almost disappointed. "Keep it that way."', [{ label: 'I will try.', pick: again }]); }
          st.save(); st.emit();
        } }]),
        { label: 'How did you end up down here?', pick: () => this.say('Juno', '"I had a bar upstairs, with a licence and a view. A man in a good suit wanted the building. One night there was a fire, and in the morning there was a very good suit." She puts the jar down exactly where it was. "People ask if I miss the view."', [
          { label: 'Do you?', pick: () => { if (!c.whispers.includes('juno')) { c.whispers.push('juno'); u.addStanding(3); } this.say('Juno', '"Every day about five o\'clock. Then somebody comes in cold." She slides you the jar. She seems to have decided something about you.', [{ label: 'Drink it.', pick: again }]); } },
          { label: 'What was his name?', pick: () => this.say('Juno', '"No," says Juno, quite kindly. "You would do something about it. Then I would have to like you."', [{ label: 'Fair enough.', pick: again }]) }]) },
        this.bye('Keep the jar warm.')]);
    }
    if (k === 'vesper') return this.say('Vesper', ['"You look like somebody who found a door. Sit. What do you need?"', '"I had a cat on this chair a moment ago. Mind the cat."', '"Everybody down here owes somebody something. It is how we know we are related."'][u.now % 3], [
      ...this.tales('vesper', 'Vesper', again),
      { label: 'I need work.', pick: () => { this.ui.showScene(null); this.ui.openUnder('jobs'); } },
      { label: 'I need a favour.', pick: () => { this.ui.showScene(null); this.ui.openUnder('below'); } },
      { label: 'Are there other ways in?', pick: () => { const w = WAYS.find((q) => !c.ways.includes(q.id)); this.say('Vesper', w ? { cellar: '"Marco keeps a hatch behind the bar. He has never once asked. Ask him about soup."', metro: `"Ride to the end of a platform and look for a hut with nothing wrong with it. ${'The second station has one.'}"`, port: '"There is a pump house on the quay, east side. It pumps nothing. It is very well guarded for something that pumps nothing."', grate: '"On Ropewalk the pavement is warm. Dogs sleep there. Follow the dogs."', steel: '"The front. You know the front."' }[w.id]! : '"You know them all. There are people born here who do not know them all."', [{ label: 'And something else.', pick: again }, this.bye('Thank you.')]); } },
      this.bye('Mind the cat.')]);
    if (k === 'cook') return this.say('The Cook', '"Sit. Eat. Then you can tell me what is wrong." There is a bowl in your hands before you have worked out how.', [
      { label: 'Eat.', pick: () => { st.socialAction({ hunger: 70, energy: 10, mood: 10, label: 'Soup' }); this.say('The Cook', 'It tastes like somebody was expecting you. "More salt," she says, to nobody, and goes back to the pot.', [{ label: 'Stay.', pick: again }, this.bye('Thank you.')]); } },
      ...this.tales('cook', 'The Cook', again), ...this.potChoices(again), this.bye('Later, I promise.')]);
    if (k === 'quill') return this.say('Quill', '"Do not lean on that. It is 1931." The pen does not stop.', [...this.tales('quill', 'Quill', again), { label: 'Is my name on the wall?', pick: () => this.say('Quill', u.tier >= 3 ? 'The pen stops, finally. "Third column from the left, near the bottom. I used the good ink."' : '"Do you have somewhere else to be written down?" You think about that for a while. "Then not yet," says Quill, not unkindly.', [{ label: 'Go and look.', pick: () => this.ui.showScene(null) }]) }, this.bye('I will not lean on anything.')]);
    const fee = u.tier >= 2 ? 0 : 120;
    this.say('Dr. Sorrel', '"Tongue out. Not for medical reasons, I just want to see if you do as you are told."', [
      { label: fee ? `Patch me up (${usd(fee)})` : 'Patch me up', pick: () => { if (fee && !st.payDirty(fee)) return; st.life.health = 100; st.life.hangoverSec = 0; st.save(); st.emit(); playSfx('buy'); this.say('Dr. Sorrel', 'It hurts exactly as much as you were told it would. "There. Good as you ever were, which I am not going to comment on."', [this.bye('Thank you, doctor.')]); } },
      ...this.tales('doctor', 'Dr. Sorrel', again), this.bye('I feel better already.')]);
  }
  private potChoices(back: () => void): Choice[] {
    const u = this.st.under, w = u.potWait();
    return w ? [] : POT.map((p, i) => ({ label: `Put ${usd(p.cost)} in the pot. ${['A round of soup.', 'Meat until Thursday.', 'A winter.'][i]}`, pick: () => { u.feedPot(i); back(); } }));
  }
  private pot(): void {
    const w = this.st.under.potWait();
    this.say('The pot', `It is the size of a small car, and it has not been cold for ninety years. ${w ? `It is full. Come back in ${clock(w)}.` : 'Somebody has left a tin next to it. There is no label on the tin. There does not need to be.'}`, [...this.potChoices(() => this.pot()), this.bye('Breathe in.')]);
  }
  private pit(): void {
    const st = this.st, c = st.crime, wait = Math.ceil(c.rest.pit ?? 0), hp = st.life.health;
    if (wait || hp < 35) { this.say('The pit', wait ? `"Not you again," says Kane. "Give them ${clock(wait)} to find their teeth."` : '"Look at the state of you," says Kane. "Go and see Sorrel."', [this.bye('Fair.')]); return; }
    const bet = (n: number): Choice => ({ label: n ? `Fight, and bet ${usd(n)} on yourself` : 'Fight for nothing', pick: () => {
      if (n && !st.payDirty(n)) return;
      this.bout('The pit', 'Hit when the light is in the gold. The stronger you are, the wider it gets.', 'Hit', 5, 0.15 + st.under.strength * 0.0016, (b) => {
        const won = b.hits >= 3;
        c.rest.pit = 150;
        st.life.health = Math.max(8, st.life.health - (won ? 10 : 24));
        if (won) { st.under.addStanding(4); c.rep += 1; if (n) st.addDirty(n * 2, 'The pit pays out'); }
        st.life.strength = Math.min(100, st.under.strength + (won ? 1 : 0.4));
        st.save(); st.emit(); playSfx(won ? 'cheer' : 'error');
        this.say('Kane', won ? '"Well," says Kane, over the noise. "I did not have money on that. I should have."' : 'You look at the ceiling for a while. It is a very good ceiling. "You will get the hang of it," Kane says. "The floor, I mean."', [this.bye(won ? 'Take a bow.' : 'Get up.')]);
      });
    } });
    this.say('The pit', 'Sawdust, rope, and two hundred people who all have an opinion. Kane looks you over. "Five exchanges. Three of them have to be yours."', [bet(0), bet(300), bet(1500), this.bye('Watch from the side.')]);
  }

  // ---------------------------------------------------------------- A game of timing

  private bout(title: string, text: string, verb: string, rounds: number, width: number, done: (b: Bout) => void): void {
    let n = 0, hits = 0, t = 0, last = performance.now(), dead = false, hold = 0, mid = 0.5;
    const place = (): void => { mid = 0.24 + Math.random() * 0.52; };
    const finish = (): void => { dead = true; window.removeEventListener('keydown', key, true); done({ hits, of: rounds }); };
    const press = (): void => {
      if (dead || hold > 0) return;
      const p = 0.5 - Math.cos(t) * 0.5, ok = Math.abs(p - mid) < width / 2 + 0.01;
      if (ok) hits++;
      n++;
      hold = 0.42;
      playSfx(ok ? 'punch' : 'whoosh');
      const m = document.querySelector<HTMLElement>('.bout'), dots = document.querySelectorAll('.bout-dots i');
      m?.classList.add(ok ? 'ok' : 'no');
      dots[n - 1]?.classList.add(ok ? 'ok' : 'no');
    };
    const key = (e: KeyboardEvent): void => { if (e.code !== 'Space') return; e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) press(); };
    window.addEventListener('keydown', key, true);
    place();
    this.say(title, text, [{ label: `${verb} (Space)`, pick: press }], `<div class="bout"><b style="left:${(mid - width / 2) * 100}%;width:${width * 100}%"></b><i></i></div><div class="bout-dots">${'<i></i>'.repeat(rounds)}</div>`);
    const step = (now: number): void => {
      if (dead) return;
      const m = document.querySelector<HTMLElement>('.bout');
      if (!m) { finish(); return; } // the scene was taken away
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (hold > 0) { hold -= dt; if (hold <= 0) { if (n >= rounds) { finish(); return; } m.classList.remove('ok', 'no'); place(); const z = m.querySelector('b')!; z.style.left = `${(mid - width / 2) * 100}%`; } } else t += dt * (2.5 + n * 0.45);
      m.querySelector('i')!.style.left = `${(0.5 - Math.cos(t) * 0.5) * 100}%`;
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ---------------------------------------------------------------- Prison

  private inmate(id: string): void {
    const st = this.st, u = st.under, l = st.life;
    this.talk(id, () => {
      if (id === 'hale') return [
        ...(l.noBail ? [] : [{ label: `Post bail (${usd(st.getBailCost())})`, pick: () => { if (st.payBail()) { this.ui.showScene(null); this.world.releaseFromJail(); } } }]),
        ...(l.lawyerUsed ? [] : [{ label: 'Call my lawyer ($900). She might halve it.', pick: () => { st.lawyerForArrest(); this.inmate(id); } }]),
      ];
      if (id === 'bishop' && u.odds('cartel') > 0 && !u.prison.plan) return [{ label: 'I would like to leave early.', pick: () => this.agree('cartel') }];
      if (id === 'fenn' && u.odds('below') > 0 && !u.prison.plan) return [{ label: 'Knock back.', pick: () => this.agree('below') }];
      return [];
    });
  }
  private agree(w: Way): void {
    this.st.under.plan(w);
    this.say({ crew: 'A folded note', cartel: 'Bishop', below: 'Old Fenn', alone: 'You' }[w], {
      crew: 'It goes out in the laundry, folded into a pillowcase. The answer comes back at dinner, under your bread: one word. "Tonight."',
      cartel: '"Good. Tonight, then. Sleep in your shoes." He turns his cup a quarter of the way round. "You will hear from us about the rest."',
      below: 'You knock three times. Fenn listens with his head on one side. After a while something taps, a long way down. "They are putting the pot on," he says. "Tonight."',
      alone: 'You look at the drain, and at the fence, and at the dog. The dog looks at you. "Tonight," you tell it.',
    }[w], [this.bye('Act normal.')]);
  }
  private plans(): void {
    const u = this.st.under, p = u.prison, loyal = this.st.crime.crew.filter((m) => m.loyalty >= 55 && !m.away).length;
    if (p.plan) { this.say('Tonight', 'It is arranged. All you have to do is be in your cell at lock-up, and look bored.', [this.bye('Look bored.')]); return; }
    const odds = (w: Way): string => { const q = u.odds(w); return q >= 0.85 ? 'It should work.' : q >= 0.6 ? 'Better than even.' : q >= 0.35 ? 'Risky.' : 'A terrible idea.'; };
    this.say('Leaving early', `You have ${inDays(this.st.life.jailSec ?? 0)} left. Being caught adds two more, somewhere quieter. Who do you know?`, [
      ...(u.odds('crew') > 0 ? [{ label: `Get word to your crew. ${odds('crew')}`, pick: () => this.agree('crew') }] : []),
      ...(u.odds('cartel') > 0 ? [{ label: `Ask for Bishop's people. ${odds('cartel')} They will send a bill.`, pick: () => this.agree('cartel') }] : []),
      ...(u.odds('below') > 0 ? [{ label: 'Knock three times on the floor.', pick: () => this.agree('below') }] : []),
      { label: `Go alone. ${odds('alone')}`, danger: true, pick: () => this.agree('alone') },
      { label: 'Do it myself, on foot (L).', pick: () => { this.ui.showScene(null); this.ui.open('Law'); } },
      this.bye('Not yet.'),
    ], u.odds('crew') <= 0 ? `<div class="un-mood">Your own people would come for you, if you had three who were loyal enough. You have ${loyal}.</div>` : '');
  }
  private staff(k: string): void {
    const u = this.st.under, now = period(u.prison.clock).id;
    if (k === 'foreman') return this.say('The foreman', now === 'work' ? '"Three presses, one rule. Straight. You can sort washing if you would rather, it is the other door."' : '"Come back when the bell says work. The presses are locked, and so is the biscuit tin."', [this.bye('Straight. Got it.')]);
    if (k === 'cook') return this.say('Dessert', now === 'meal' ? '"Stew or no stew. That is the menu."' : '"Kitchen is shut. Bell says when." He leans over. "They call me Dessert because I am never served."', [...(now === 'meal' ? [{ label: 'Stew.', pick: () => this.say('Dessert', u.eat(), [this.bye('Thank you.')]) }] : []), this.bye('Very good.')]);
    this.say('Mrs Ola', now === 'yard' ? '"Pick a bench. Knees soft, back flat, and if you drop it on yourself I will be very disappointed in both of you."' : '"Gym opens after lunch. If you want to be useful, breathe."', [this.bye('Breathe.')]);
  }
  /** Things in rooms that are ours. Returns false for anything else. */
  spot(id: string): boolean {
    const st = this.st, u = st.under;
    if (this.more.some((f) => f('spot', id))) return true;
    if (id.startsWith('gate_')) {
      const w = id.slice(5);
      if (!st.crime.ways.includes(w)) u.findWay(w);
      playSfx('door');
      this.world.leaveBy(w);
      return true;
    }
    if (id === 'hatch') { if (st.crime.inside) this.door('cellar'); return true; }
    if (id === 'pot') { this.pot(); return true; }
    if (id === 'pit') { this.pit(); return true; }
    if (id === 'names') { this.say('The wall', 'Nine thousand names, in white paint, in two people\'s handwriting. No dates. Somebody has left a child\'s mitten at the foot of it, and somebody else has put a stone on the mitten so that it does not blow away.', [this.bye('Read a few.')]); return true; }
    if (id === 'table') { this.ui.openUnder('below'); return true; }
    if (id === 'ward') { this.belowTalk('doctor'); return true; }
    if (!st.life.prison || !this.world.isJailed()) return id.startsWith('black_') || id.startsWith('row_') || ['max_bunk', 'jail_plan', 'max_plan'].includes(id);
    if (this.inside.spot(id)) return true;
    const p = u.prison, now = period(p.clock);
    if (id === 'bunk' || id === 'max_bunk') {
      if (now.id !== 'lock' || p.plan) { st.socialAction({ energy: 8, label: 'Rest' }); st.toast('Your bunk', p.plan && now.id === 'lock' ? 'You lie there with your shoes on.' : 'You count the cracks. There is one that looks like a horse.', 'info'); return true; }
      const s = Math.min(untilNext(p.clock), (st.life.jailSec ?? 1) - 1);
      p.clock += s; st.life.jailSec = Math.max(1, (st.life.jailSec ?? 1) - s);
      st.socialAction({ energy: 45, mood: 2, label: 'Sleep' });
      st.toast('Morning', `${inDays(st.life.jailSec)} left. Somebody is singing, badly, two doors down.`, 'info');
      return true;
    }
    if (id === 'jail_plan' || id === 'max_plan') { this.plans(); return true; }
    const at = (slot: string, what: string): boolean => { if (now.id === slot) return true; st.toast(what, `Not now. The bell says: ${now.name.toLowerCase()}.`, 'info'); return false; };
    if (id === 'jail_work' || id === 'jail_wash') {
      const wash = id === 'jail_wash';
      if (at('work', wash ? 'Laundry' : 'Workshop')) this.bout(wash ? 'Laundry' : 'Workshop', wash ? 'Two hundred sheets. Fold when the light is in the gold.' : 'Pull the press when the light is in the gold. Straight plates come off your sentence.', wash ? 'Fold' : 'Press', 6, 0.17, (b) => { const m = u.work(b); this.say(wash ? 'Old Fenn' : 'The foreman', m, [this.bye('Back to it.')]); });
      return true;
    }
    if (id === 'jail_cards') { const j = this.world.jail; this.table.sit(this.sharps((j?.inmates ?? []).filter((a) => a.doing !== 'down' && a.doing !== 'fight' && Math.hypot(a.x + 4, a.z - 9.6) < 11))); return true; }
    if (id === 'jail_eat') { if (at('meal', 'Canteen')) this.say('Dessert', u.eat(), [...this.inside.save(), this.bye('Thank you.')]); return true; }
    if (id === 'jail_gym' || id === 'jail_yard') { if (at('yard', 'Gym')) this.bout(id === 'jail_gym' ? 'Bench press' : 'The yard', id === 'jail_gym' ? 'Push when the light is in the gold.' : 'Let go of the ball when the light is in the gold.', id === 'jail_gym' ? 'Push' : 'Shoot', 6, 0.16 + u.strength * 0.0006, (b) => this.say('Mrs Ola', u.train(b), [this.bye('Water.')])); return true; }
    return false;
  }
  private yardTrouble(): void {
    const u = this.st.under, s = SCARES[u.prison.scares++ % SCARES.length], friend = u.likes('tomasz');
    playSfx('whoosh');
    this.say(s.who, s.text, [
      { label: 'Fight.', danger: true, pick: () => { this.ui.showScene(null); this.world.jail?.pickOn(s.who.startsWith('Three') ? 3 : 1); } },
      { label: 'Talk to them.', pick: () => { u.talkDown(); this.say(s.who, s.talk, [this.bye('Eat your lunch.')]); } },
      ...(friend ? [{ label: 'Look at Tomasz.', pick: () => { u.talkDown(); this.say('Tomasz', 'He gets up. It takes a while, there is a lot of him. "Is there a problem with the chess?" he says. There is no problem with the chess.', [this.bye('Pass him the salt.')]); } }] : []),
      { label: 'Give them what they want.', pick: () => { u.backDown(); this.bye().pick(); } },
    ]);
  }
  /** Out, and they know it. Waits until you are really standing in the street. */
  private outside = false;
  private hue(): void {
    if (!this.outside || this.world.isBusy() || this.world.getInteriorInfo()) return;
    this.outside = false;
    this.world.crime.commit('warrant', true);
    this.st.toast('Escaped', 'They have your picture on every screen. Lose them, then buy a new name from Silas.', 'error');
    this.world.say('Every radio in the city', 'One short at Greywater. I repeat, one short. The pillow had a hat on.');
  }

  // ---------------------------------------------------------------- Doing as you please, inside

  private hits = new Map<string, number>();
  private struck = 0;
  /** What the guards write down, and what the wing says about it. */
  private inTrouble(n: JailNews, a?: Agent): void {
    const st = this.st, u = st.under, l = st.life, j = this.world.jail;
    if (!j || !l.prison) return;
    const p = u.prison, name = (by: number): void => { p.name = Math.max(0, Math.min(100, p.name + by)); }, now = performance.now(), fresh = !!a && now - (this.hits.get(a.id) ?? -1e9) > 20_000;
    if (a && (n === 'hitInmate' || n === 'hitGuard')) this.hits.set(a.id, now);
    if (n === 'ignored') { behave(p, CONDUCT.ignored); st.toast('In the book', 'You did not go, and somebody wrote it down. Your conduct drops.', 'info'); }
    else if (n === 'obeyed') behave(p, CONDUCT.slow);
    else if (n === 'hitInmate' && fresh) { behave(p, CONDUCT.inmate); name(2); if (a) this.people.think(a.b, -25); }
    else if (n === 'beatInmate') { this.inside.floored(a); name(6); st.toast(`${a?.name ?? 'They'} went down`, 'People move their trays for you after that.', 'info'); }
    else if (n === 'hitGuard' && fresh) { behave(p, CONDUCT.guard); name(8); this.struck = 1; if (a) this.people.think(a.b, -50); st.toast('You hit a guard', 'The wing has stopped talking. They are all coming.', 'error'); }
    else if (n === 'beatGuard') { name(14); l.jailSec = (l.jailSec ?? 0) + DAY; this.struck = 2; st.toast(`${a?.name ?? 'A guard'} is on the floor`, 'One more day on your sentence, and a name nobody here will forget.', 'error'); }
    else if (n === 'loose') { behave(p, CONDUCT.shove); name(3); st.toast('Loose', 'You pulled free. Now what?', 'info'); }
    else if (n === 'riotOver') { behave(p, CONDUCT.riot); this.struck = 2; st.toast('It is over', 'Helmets, shields, and a lot of sweeping up. Everybody is looking at you.', 'warning'); j.hunt(); }
    else if (n === 'dragged') {
      const night = period(p.clock).id === 'lock', bad = this.struck > 0;
      behave(p, CONDUCT.dragged);
      j.calm();
      if (bad) { this.struck = 0; toMax(p, 1); l.jailSec = (l.jailSec ?? 0) + DAY; st.toast('The block', 'You raised your hands to a guard. One extra day, somewhere quieter.', 'error'); st.save(); return; } // the bell walks you there
      j.escort(night ? 'cell' : 'wl', { rough: true, by: a, lines: night ? ['We ask nicely. We do ask nicely.', 'Every night, somebody. Every night.'] : ['On the line, like everybody else.'], then: () => this.world.say(a?.name ?? 'A guard', j.after()) });
    }
    st.save();
  }
  /** Somebody on the wing, or a way off it. */
  private wing(id: string): void {
    const j = this.world.jail, u = this.st.under;
    if (id !== 'skip' && !id.startsWith('warder') && !j) return;
    if (id === 'skip') { this.world.skipLead(); return; }
    if (id.startsWith('warder')) { const g = this.world.black?.guards.find((q) => q.id === id); if (!g) return; this.world.black!.chat = g; this.world.faceIn(g.x, g.z); this.people.open(g.b, g.name, { staff: true, end: () => { this.world.black!.chat = null; }, does: () => { this.world.black!.chat = null; behave(u.prison, CONDUCT.shove); } }); return; }
    if (id === 'slip') {
      this.st.startBreak(false);
      this.st.escaped(false, 0, 0);
      this.outside = true;
      this.world.leaveGetaway(GREYWATER.x + 26, GREYWATER.z + GREYWATER.d / 2 + 15.5);
      this.world.freed('OUT', { x: GREYWATER.x + 20, z: GREYWATER.z + GREYWATER.d / 2 + 14 });
      return;
    }
    const a = j?.folk.find((q) => q.id === id);
    if (!a || !j) return;
    j.chat = a;
    this.world.faceIn(a.x, a.z);
    const p = u.prison, close = j.inmates.filter((q) => q !== a && q.doing !== 'down' && Math.hypot(q.x - a.x, q.z - a.z) < 5);
    this.people.open(a.b, a.name, {
      staff: a.kind === 'guard',
      also: () => (a.kind === 'guard'
        ? [{ label: 'Refuse to move.', danger: true, pick: () => { this.ui.showScene(null); this.world.say(a.name, 'Oh, it is going to be one of THOSE days.'); behave(p, CONDUCT.shove); } }]
        : [
          ...this.inside.also(a),
          ...(['free', 'meal', 'yard'].includes(period(p.clock).id) && !p.plan ? [{ label: canRiot(p) ? 'Say the word. Start a riot.' : `Talk about a riot. (They do not know you well enough: ${Math.round(p.name)} of ${RIOT_NAME})`, danger: true, pick: () => { if (canRiot(p)) { this.ui.showScene(null); j.startRiot(); this.st.toast('Riot', 'Every guard has their hands full. The red door by the gym is standing open.', 'warning'); } else { this.people.think(a.b, -2); this.say(a.name, '"You? You have been here five minutes. Win something. Hit somebody. Then come and talk to me about furniture."', [this.bye('Fair.')]); } } }] : []),
          ...(close.length ? [{ label: 'Fancy a game of cards?', pick: () => this.table.sit(this.sharps([a, ...close])) }] : []),
        ]),
      does: (d) => { if (d === 'fight') j.provoke(a); else if (a.kind === 'guard') j.hunt(); },
    });
  }
  private sharps(l: Agent[]): Sharp[] { return l.map((a) => ({ b: a.b, name: a.name, anger: () => this.world.jail?.provoke(a) })); }
  /** What they are about to do to you, in big letters. */
  private warn(): void {
    const j = this.world.jail, on = this.world.isJailed() && !this.world.inBlack && this.world.getInteriorInfo()?.kind === 'prison' && !!j && !this.ui.busy(), touch = document.body.classList.contains('touch-on');
    if (j?.chat && !this.ui.busy()) j.chat = null;
    const t = !on ? '' : j!.riot > 0 ? `<b>RIOT</b><span>${Math.ceil(j!.riot)}s until the helmets arrive. The red door is open</span>` : j!.heat === 'warned' ? `<b>${Math.ceil(j!.warnLeft)}</b><span>They want you ${j!.slot === 'lock' ? 'in your cell' : j!.slot === 'work' ? 'at work' : 'on the line'}. Go, or do not</span>` : j!.heat === 'hunted' ? '<b>!</b><span>They are coming for you. Run, fight, or put your hands down</span>' : j!.heat === 'held' ? `<b>HELD</b><span>${touch ? 'Tap the punch button' : 'Press Q'} to pull free</span>` : '';
    if (t !== this.warned) { this.warned = t; this.alarm.innerHTML = t; this.alarm.className = `jail-warn${t ? ' on' : ''}${j && (j.heat === 'hunted' || j.heat === 'held') ? ' bad' : ''}`; }
  }
  private warned = '';

  private nightfall(): void {
    const u = this.st.under, w = u.prison.plan ?? 'alone', n = NIGHT[w];
    playSfx('whoosh');
    this.say('After lights out', n.text, [{ label: n.go, pick: () => {
      const r = u.breakout();
      this.say('After lights out', r.ok ? n.win : n.lose, [{ label: r.ok ? 'Go.' : 'Hands where they can see them.', pick: () => {
        this.ui.showScene(null);
        if (!r.ok) return;
        if (w === 'below') { this.world.vanish('below'); return; }
        const to = w === 'crew' ? { x: 153, z: 48 } : { x: GREYWATER.x + 20, z: GREYWATER.z + GREYWATER.d / 2 + 14 };
        this.world.vanish(to);
        if (w !== 'crew') this.world.leaveGetaway(to.x + 6, to.z + 1.5);
        this.outside = true;
      } }]);
    } }]);
  }

  // ---------------------------------------------------------------- Every frame

  tick(dt: number): void {
    this.warn();
    this.mirror();
    this.hue();
    this.sec += dt;
    if (this.sec < 1) return;
    this.sec = 0;
    const st = this.st, c = st.crime, u = st.under, inside = (st.life.jailSec ?? 0) > 0;
    if (u.tick() && !inside) this.world.crime.ambush();
    this.world.crime.strength = u.strength;
    this.world.hide.sync(this.fronts());
    document.body.classList.toggle('in-jail', inside);
    if (inside) this.jailSecond(); else this.jail.style.display = 'none';
    if (this.ui.showing === 'Underworld') {
      for (const o of c.ops) {
        const el = document.querySelector<HTMLElement>(`[data-op="${o.id}"]`);
        if (el) el.innerHTML = this.meters(o);
      }
      const sig = this.sig();
      if (sig !== this.drawn && !['co-name'].includes(document.activeElement?.id ?? '')) this.ui.redraw();
    }
  }
  private fronts(): Front[] {
    const st = this.st, out: Front[] = [];
    for (const b of Object.values(st.state.businesses)) if (b.co && blockOf(b.co.site)) out.push({ key: `biz:${b.id}`, site: b.co.site, name: b.co.name, sub: b.co.trade || st.typeName(b.id), accent: '', kind: 'shop', big: (defOf(b.id)?.foundCost ?? 0) >= 11_000, state: b.co.stage === 'open' ? 'open' : 'building' });
    for (const o of st.crime.ops) out.push({ key: `op:${o.id}`, site: o.site, name: o.name, sub: '', accent: '', kind: 'op', state: o.shut > 0 ? 'shut' : 'open' });
    for (const p of st.life.pals ?? []) out.push({ key: `pal:${p.s}`, site: p.at, name: being(p.s).first, sub: '', accent: '', kind: 'home', state: 'open' });
    return out;
  }
  private jailSecond(): void {
    const st = this.st, u = st.under;
    if (!this.world.isJailed() || this.world.getInteriorInfo()?.kind !== 'prison') return;
    const ticked = !this.ui.busy() && !this.world.led; let bell = false;
    if (ticked) for (const e of u.tickInside()) {
      if (e === 'bell') bell = true; // the clock waits while somebody is talking to you
      if (e === 'bell') { const q = period(u.prison.clock); playSfx('bell'); if (!u.prison.max) st.toast(q.name, `${q.where}. ${q.text}`, 'info'); }
      if (e === 'night') this.night = true;
      if (e === 'trouble') this.scare = true;
    }
    this.inside.second(ticked, bell);
    const p = u.prison, q = period(p.clock);
    if (!(this.ui.busy() && this.world.inBlack)) this.world.jailTime(q.id, p.max);
    if (q.id === 'roll' && this.night) { this.night = false; delete p.plan; st.toast('You were not in your cell', 'Whoever came for you found an empty bunk, and went home again.', 'warning'); }
    if (!this.ui.busy() && !this.world.isBusy()) {
      if (this.night && (p.max || this.world.jail?.zone === 'cell')) { this.night = this.scare = false; this.nightfall(); } else if (this.scare) { this.scare = false; this.yardTrouble(); }
    }
    this.jail.style.display = '';
    this.jail.innerHTML = `<b>${p.row ? 'Death row' : p.black ? 'Blackmere' : p.max ? 'The block' : q.name}</b><span>${p.black ? (q.id === 'yard' ? `Your hour outside, ${untilNext(p.clock)}s` : p.row ? 'In your cell' : `Until they look at your file: ${clock(p.maxLeft)}`) : p.max ? `Back to the wing in ${clock(p.maxLeft)}` : `${q.where}, ${untilNext(p.clock)}s`}</span>${p.row ? '' : `<em>${daysLeft(st.life.jailSec ?? 0)} day${daysLeft(st.life.jailSec ?? 0) === 1 ? '' : 's'} left</em>`}${this.inside.hud()}<i>Conduct ${bar(p.conduct, p.conduct < 35 ? '#ff6a5a' : '#5ad18a')}</i><i>Strength ${bar(u.strength, '#ffb347')}</i><i>Your name ${bar(p.name, '#ff8fb1')}</i>`;
  }

  // ---------------------------------------------------------------- The panel

  private drawn = '';
  private sig(): string { const c = this.st.crime; return `${c.ops.map((o) => `${o.id}${o.trouble?.kind ?? ''}${o.shut > 0}${o.level}`).join()}|${c.crew.map((m) => `${m.id}${!!m.away}`).join()}|${c.face}|${!!c.debt}`; }

  private meters(o: Op): string {
    const u = this.st.under;
    return `<span>Safe</span><b>${usd(o.safe)} of ${usd(u.size(o))}</b><span>Makes a minute</span><b>${usd(u.rate(o))}</b><span>Attention</span><b>${bar(o.heat, o.heat > 60 ? '#ff6a5a' : o.heat > 35 ? '#ffb347' : '#5ad18a')}</b>${o.shut > 0 ? `<span>Shut for</span><b>${clock(o.shut)}</b>` : ''}${o.trouble ? `<span class="un-red">They will wait</span><b class="un-red">${clock(o.trouble.left)}</b>` : ''}`;
  }

  render(body: HTMLElement): void {
    const st = this.st, c = st.crime, u = st.under, cr = this.world.crime, inside = ['underworld', 'downside'].includes(this.world.getInteriorInfo()?.kind ?? '');
    this.drawn = this.sig();
    const row = (html: string, btns: [string, () => void, string?, boolean?][] = []): HTMLElement => {
      const d = document.createElement('div');
      d.className = 'card card-row';
      d.innerHTML = `<div style="flex:1;min-width:230px">${html}</div>`;
      for (const [label, on, cls, off] of btns) { const b = document.createElement('button'); b.className = `btn ${cls ?? ''}`; b.textContent = label; b.disabled = !!off; b.onclick = () => { on(); if (this.ui.showing === 'Underworld') this.ui.redraw(); }; d.appendChild(b); }
      body.appendChild(d);
      return d;
    };
    const t = (a: string, b: string, k = ''): string => `<div class="uw-t">${a}</div><div class="uw-b">${b}</div>${k ? `<div class="uw-k">${k}</div>` : ''}`;
    if (!c.contact) { row(t('Nothing here', 'You would know if there was.')); return; }
    const tabs: [UnderTab, string][] = inside ? [['jobs', 'Vesper: work'], ['heists', 'Heists'], ['below', 'The Long Table'], ['arms', 'Silas: guns'], ['hire', 'Kane: hired help'], ['fence', 'Marlow: fence']] : [['jobs', 'Work'], ['heists', 'Heists'], ['ops', 'Operations'], ['crew', 'Your crew'], ['fence', 'Fence'], ...(c.inside ? [['below', 'The Undercroft'] as [UnderTab, string]] : [])];
    if (c.deep?.seen) tabs.splice(1, 0, ['down', 'Downside']);
    if (!tabs.some(([k]) => k === this.tab)) this.tab = 'jobs';
    const nav = document.createElement('div');
    nav.className = 'uw-nav';
    for (const [k, l] of tabs) { const b = document.createElement('button'); b.className = k === this.tab ? 'on' : ''; b.textContent = l; b.onclick = () => { this.tab = k; this.draft = null; this.ui.redraw(); }; nav.appendChild(b); }
    body.appendChild(nav);
    const ev = Math.round(evidence(c.case));
    row(`<div style="font-size:15px;font-weight:800">${rankFor(c.rep)}</div><div class="uw-b">${c.rep} respect · ${c.jobs} jobs · ${c.escapes} escapes · ${c.busts} arrests · <span style="color:#ffd27a">${usd(c.dirty)} dirty</span></div>${ev > 0 ? `<div class="uw-k">Police file: ${ev}% of what they need. Lie low and it cools.</div>` : ''}`);
    if (c.debt) row(t('You owe the Varelas', `${usd(c.debt.sum)}, within ${clock(c.debt.left)}. After that they add to it, and send people.`), [['Pay them', () => u.payDebt(), 'danger']]);

    if (this.tab === 'down') this.down(row, t);
    else if (this.tab === 'heists') this.ui.heist?.board(body);
    else if (this.tab === 'jobs') {
      if (cr.mission) row(t(`On a job: ${cr.mission.title}`, ''), [['Walk away', () => cr.fail('You walked away.'), 'danger']]);
      for (const k of CONTRACTS) {
        const locked = c.rep < k.rep;
        row(t(k.title, k.brief, k.risk), [[locked ? `Needs ${k.rep} respect` : `Take it (${usd(payFor(k, c.rep))})`, () => {
          if (inside) { st.toast('Vesper', 'Step outside and call it in from your phone. Never talk details in here.', 'info'); return; }
          const err = this.world.isJailed() ? 'Not from in here.' : st.job ? 'Finish your shift first.' : st.heistOn ? 'You have a heist on. One thing at a time.' : cr.start(k.id);
          if (err) st.toast('Not now', err, 'warning');
          if (cr.mission) this.ui.close();
        }, '', locked || !!cr.mission]]);
      }
    } else if (this.tab === 'ops') this.renderOps(body, row, t);
    else if (this.tab === 'crew') this.renderCrew(body, row, t);
    else if (this.tab === 'fence') {
      const cut = Math.max(0.06, fenceCut(c.rep) - (inside ? 0.08 : 0));
      row(t('Turn dirty cash into clean cash', `${inside ? 'Marlow' : 'A runner'} keeps ${Math.round(cut * 100)}%.${!inside && c.inside ? ' It is cheaper in person.' : ''}`), [['Fence it', () => { st.fenceDirty(inside ? 0.08 : 0); }, '', c.dirty <= 0 || cr.wanted.stars > 0]]);
      row(t('How to lose the police', 'Crimes only count if someone sees them. Break line of sight and leave the blue circle, or change cars where no officer can see you: they keep hunting the old one. Speeding past them, getting too close, or taking a car from its driver gives you away.'));
    } else if (this.tab === 'arms') {
      for (const g of GUNS) { const n = c.guns[g.id]; row(t(g.name + (n !== undefined ? ` · ${n} spare rounds` : ''), g.blurb), [[n !== undefined ? `${g.pack} rounds ($${g.ammoPrice})` : `Buy (${usd(g.price)})`, () => st.buyGun(g.id), '', n !== undefined && n >= g.pack * 5]]); }
      row(t('Body armour', `Soaks most of each hit until it wears out. Yours: ${Math.round(c.armour)}%`), [[`Fit it ($${ARMOUR_PRICE})`, () => st.buyArmour(), '', c.armour >= 100]]);
      if (st.law.fugitive) row(t('A new name', 'Papers, a haircut and a different date of birth. Police stop looking for you.'), [[`Buy (${usd(st.nameCost)})`, () => { st.newName(); }, 'gold']]);
      row(t('Fittings and supplies', 'Suppressors, sights, long magazines, plates, masks and things for other people\'s doors.'), [['Open inventory', () => this.ui.open('Bag')]]);
      row(t('Clean my guns', 'New barrels. Wipes the ballistics evidence from your file.'), [[`Clean ($${CLEAN_PRICE})`, () => st.cleanGuns(), '', !c.case.proof.ballistics]]);
    } else if (this.tab === 'hire') {
      const left = Math.ceil(cr.guardsLeft);
      row(t('Bodyguards', left > 0 ? `With you for another ${left}s.` : 'Two armed people at your side for 5 minutes. They fight gangs, not police.'), [[`Hire (${usd(GUARD_PRICE)})`, () => { if (st.hireGuards()) { this.guardsWaiting = true; st.toast('Kane', 'They will meet you outside.', 'success'); } }, '', left > 0 || this.guardsWaiting]]);
      for (const r of RIVALS) { const h = c.hits.find((q) => q.id === r.id); row(t(r.name + (c.gone[r.id] ? ' (successor)' : ''), r.blurb, `About ${Math.round(r.chance * 100)}% to succeed. If it fails, they come for you. Leaves phone records.`), [[h ? `In motion (${h.at}s)` : `Send a hitman (${usd(st.hitPrice(r.id))})`, () => st.orderHit(r.id), 'danger', !!h]]); }
    } else this.renderBelow(inside, row, t);
  }

  private renderBelow(inside: boolean, row: (h: string, b?: [string, () => void, string?, boolean?][]) => HTMLElement, t: (a: string, b: string, k?: string) => string): void {
    const c = this.st.crime, u = this.st.under, next = TIERS[u.tier + 1];
    row(`<div class="uw-t">${TIERS[u.tier][1]} · ${c.favour} favour</div><div class="uw-b">${TIERS[u.tier][2]}</div>${next ? `<div class="un-row">${bar(((c.standing - TIERS[u.tier][0]) / (next[0] - TIERS[u.tier][0])) * 100, '#ffb347')}<small>${next[1]} at ${next[0]}</small></div>` : ''}<div class="uw-k">You are trusted for what you put in: work for Vesper, money in the pot, rounds in the pit, listening.</div>`);
    for (const q of INFLUENCE) {
      const on = Math.ceil(c.on[q.id] ?? 0), why = u.cannot(q.id);
      row(t(q.name, q.text, on ? `Happening now, ${clock(on)} left` : ''), [[on ? 'Arranged' : !inside ? 'Ask in person' : why || `Ask (${q.cost} favour)`, () => u.ask(q.id), 'gold', !inside || !!why || !!on]]);
    }
    for (const w of WAYS) if (c.ways.includes(w.id)) row(t(w.name, w.found), [['Set GPS', () => { this.world.setGps({ x: w.x, z: w.z + 2, label: w.name }); this.ui.close(); }]]);
  }

  private renderOps(body: HTMLElement, row: (h: string, b?: [string, () => void, string?, boolean?][]) => HTMLElement, t: (a: string, b: string, k?: string) => string): void {
    const st = this.st, c = st.crime, u = st.under;
    if (this.draft) return this.renderDraft(body, this.draft);
    for (const o of c.ops) {
      const d = opDef(o.type), b = blockOf(o.site), team = c.crew.filter((m) => m.op === o.id);
      const el = row(`<div class="uw-t">${safe(o.name)} <span class="co-lv">Level ${o.level}</span></div><div class="uw-b">${d.name}, ${b?.name ?? ''}${b ? `, ${DISTRICT_NAME[b.district]}` : ''}. ${team.length ? `Run by ${team.map((m) => safe(m.name) + (m.away ? ' (away)' : '')).join(', ')}.` : ''}</div>${team.length < d.crew ? `<div class="uw-k">Needs ${d.crew} of your people to run properly. Give somebody the job under Your crew.</div>` : ''}<div class="co-books" data-op="${o.id}">${this.meters(o)}</div>`, [
        ...(o.trouble ? [[TROUBLE[o.trouble.kind].title, () => this.trouble(o), 'danger'] as [string, () => void, string]] : []),
        ['Send a runner (keeps 10%)', () => { u.collect(o.id, true); }, '', o.safe < 1],
        [o.level >= OP_LEVELS ? 'As big as it gets' : `Expand (${usd(upgradeOp(o))})`, () => u.expand(o.id), '', o.level >= OP_LEVELS],
        ['Show me where', () => { const p = this.world.hide.at(`op:${o.id}`); if (p) this.world.setGps({ ...p, label: o.name }); this.ui.close(); }],
        ['Sell up', () => u.closeOp(o.id)],
      ]);
      const s = this.fronts2(o.front ?? '');
      s.onchange = () => u.setFront(o.id, s.value);
      el.appendChild(s);
    }
    const head = document.createElement('div');
    head.innerHTML = `<h3 class="co-h">Set something up</h3><div class="uw-b">You name it and pick the block. It makes dirty cash, which waits in the safe until you or a runner fetch it. A legal business as a front halves the attention and washes some of the money.</div>`;
    body.append(head);
    const g = document.createElement('div');
    g.className = 'co-pick co-types';
    for (const d of OPS) {
      const b = document.createElement('button'), locked = c.rep < d.rep;
      b.disabled = locked;
      b.innerHTML = `<b>${d.name}</b><span>${d.blurb}</span><em>${locked ? `Needs ${d.rep} respect` : `${usd(d.cost)}, about ${usd(d.perMin)} a minute`}</em>`;
      b.onclick = () => { this.draft = { type: d.id, name: '', site: '', front: '' }; this.ui.redraw(); document.querySelector('.panel-body')?.scrollTo(0, 0); };
      g.append(b);
    }
    body.append(g);
    void t;
  }
  private fronts2(cur: string): HTMLSelectElement {
    const s = document.createElement('select');
    s.className = 'text-input';
    s.setAttribute('aria-label', 'Front');
    for (const [v, n] of [['', 'No front'], ...Object.keys(this.st.state.businesses).map((id) => [id, `Behind ${this.st.bizName(id)}`])]) { const o = document.createElement('option'); o.value = v; o.textContent = n; o.selected = v === cur; s.append(o); }
    return s;
  }
  private renderDraft(body: HTMLElement, p: { type: string; name: string; site: string; front: string }): void {
    const st = this.st, d = opDef(p.type), card = document.createElement('div'), place = blockOf(p.site);
    card.className = 'card';
    card.innerHTML = `<div class="uw-t">${d.name}</div><div class="uw-b">${d.blurb}</div><label class="co-l" for="co-name">What do people call it?</label>`;
    const name = document.createElement('input'), go = document.createElement('button');
    Object.assign(name, { id: 'co-name', className: 'text-input', maxLength: 28, value: p.name, placeholder: 'Only say it out loud indoors', autocomplete: 'off' });
    const ready = (): void => { const w = !plain(p.name) ? 'Give it a name first' : !p.site ? 'Pick a block first' : ''; go.disabled = !!w; go.textContent = w || `Set it up (${usd(d.cost)})`; };
    name.oninput = () => { p.name = name.value; ready(); };
    name.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') name.blur(); };
    card.append(name);
    const l = document.createElement('div');
    l.innerHTML = `<div class="co-l">Where?</div>${place ? `<div class="uw-t">${place.name}, ${DISTRICT_NAME[place.district]}</div><div class="uw-b">${((n) => (n > 1.02 ? `Good for this: ${Math.round((n - 1) * 100)}% more.` : n < 0.98 ? `Not ideal: ${Math.round((1 - n) * 100)}% less.` : 'As good as anywhere.'))(d.fit[place.district] ?? 1)}</div>` : ''}`;
    const fit = (k: District): number => Math.max(0, Math.min(1, ((d.fit[k] ?? 1) - 0.65) / 0.7));
    l.append(blockMap({ picked: p.site, taken: st.takenBlocks(), you: this.world.playerAt(), suits: (q) => fit(q.district), on: (q) => { p.site = q.id; this.ui.redraw(); } }));
    card.append(l);
    const f = document.createElement('div');
    f.innerHTML = '<div class="co-l">Hidden behind</div>';
    const s = this.fronts2(p.front);
    s.onchange = () => { p.front = s.value; };
    f.append(s);
    const act = document.createElement('div'), back = document.createElement('button');
    act.className = 'co-act';
    go.className = 'btn emerald'; back.className = 'btn dark'; back.textContent = 'Back';
    go.onclick = () => { const w = st.under.openOp(p.type, p.name, p.site, p.front); if (w) st.toast('Not yet', w, 'warning'); else { this.draft = null; playSfx('coin'); } this.ui.redraw(); };
    back.onclick = () => { this.draft = null; this.ui.redraw(); };
    act.append(go, back);
    card.append(f, act);
    body.append(card);
    ready();
  }

  private renderCrew(body: HTMLElement, row: (h: string, b?: [string, () => void, string?, boolean?][]) => HTMLElement, t: (a: string, b: string, k?: string) => string): void {
    const c = this.st.crime, u = this.st.under;
    if (!c.crew.length) row(t('Nobody yet', 'You can pay strangers. The better way is to be somebody people want to work for: talk to the ones who stand around in alleys at night, and mean it.'));
    for (const m of c.crew) {
      const el = row(`<div class="uw-t">${safe(m.name)}</div><div class="uw-b">Skill ${m.skill} of 5. ${PERKS[m.perk]} Takes ${usd(memberWage(m))} a minute from the safe.</div><div class="un-row">${bar(m.loyalty, m.loyalty < 30 ? '#ff6a5a' : m.loyalty < 55 ? '#ffb347' : '#5ad18a')}<small>Loyalty ${Math.round(m.loyalty)}</small></div>${m.away ? `<div class="uw-k">Away for ${clock(m.away)}</div>` : ''}`, [
        [`Bonus (${usd(u.bonusCost(m))})`, () => u.bonus(m.id), '', m.loyalty >= 100],
        ['Let go', () => u.letGo(m.id)],
      ]);
      const s = document.createElement('select');
      s.className = 'text-input';
      s.setAttribute('aria-label', 'Where they work');
      for (const [v, n] of [['', 'No job'], ...c.ops.map((o) => [o.id, `Runs ${o.name}`])]) { const o = document.createElement('option'); o.value = v; o.textContent = n; o.selected = v === (m.op ?? ''); s.append(o); }
      s.onchange = () => u.assign(m.id, s.value);
      el.insertBefore(s, el.children[1]);
    }
    const h = document.createElement('h3');
    h.className = 'co-h';
    h.textContent = 'Looking for work this week';
    body.append(h);
    for (const p of u.hopefuls) row(t(safe(p.name), `Skill ${p.skill} of 5. ${PERKS[p.perk]}`), [[`Take them on (${usd(p.fee)})`, () => u.recruit(p), '', c.crew.length >= 14]]);
  }

  /** Bodyguards join once you are back on the street. */
  meetGuards(): void {
    if (!this.guardsWaiting || this.world.getInteriorInfo() || this.world.isBusy()) return;
    this.guardsWaiting = false;
    this.world.crime.hireGuards(300);
  }
}
