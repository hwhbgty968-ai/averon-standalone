import { playSfx } from '../systems/audio';
import { BUYERS, GOODS, HOUSES, POSTS, SHARE, TwentyOne, WORKS, cases, face, goodsOf, has, houseOf, isDry, jobFor, jobPay, lean, load, place, please, postOf, retail, room, sell, slots, standingWith, sum, wholesale, type BuyerId, type DeepSave, type GoodsId, type HouseId, type PostId } from '../systems/deep';
import type { GameStore } from '../systems/gameStore';
import { evidence } from '../systems/justice';
import { finished } from '../systems/saga';
import { SHADY } from '../systems/shady';
import { TIERS } from '../systems/society';
import { callOff } from '../systems/agency';
import type { CityWorld } from '../world/cityWorld';
import type { Gigs } from './gigs';
import type { SceneNode } from './justiceFlow';

interface Host { showScene: (n: SceneNode | null) => void; busy: () => boolean; open: (tab: 'Bag') => void; redraw: () => void; close: () => void }
type Choice = SceneNode['choices'][number];
type Row = (h: string, b?: [string, () => void, string?, boolean?][]) => HTMLElement;
const usd = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const bar = (v: number, hex: string): string => `<u class="un-bar"><s style="width:${Math.max(0, Math.min(100, v))}%;background:${hex}"></s></u>`;
const dealerName = (id: string): string => SHADY.find((q) => q.id === id)?.name ?? id;

/** What each head of a house says to a stranger, somebody they have heard of, a friend, and family. Then the thing they tell people who ask. */
const HEADS: Record<HouseId, { hi: [string, string, string, string]; ask: string; story: string }> = {
  gardeners: {
    hi: ['"Shoes," says Mother Fennel. You look down. "No, they are fine. I only like to see who looks." Behind her, under violet light, something white turns very slowly towards you.',
      '"You again. Good. They grow better with somebody new to listen to." She hands you a watering can, takes it back, and seems satisfied.',
      '"I told them about you," says Fennel. "The white ones. Do not laugh. They have put out a leaf."',
      '"Sit, dear. There is a row of it that is yours. I have put your name on a little stick."'],
    ask: 'How did a botanist end up growing this?',
    story: '"I taught, upstairs. A man in a good suit asked what would happen if you crossed a thing that calms you with a thing that keeps you awake. I said nobody should. He wrote down: possible." She takes off a dead leaf and puts it in her pocket. "Somebody was always going to grow it. I would sooner it was somebody who is ashamed."' },
  ferry: {
    hi: ['"There is no river here," says Captain Osk, standing in front of a river. "If there was one, it would need people who turn up on time. Do you turn up on time?"',
      '"You came back dry," says Osk. "That is the first test. Most people fall in while they are looking at it."',
      '"I have put a seat in the night boat with your name under it," says Osk. "Under it. I am not a sentimental man."',
      '"Sit there," says Osk, pointing at his own chair. "I shall stand. Do not tell anybody I stood."'],
    ask: 'Where does the river go?',
    story: '"Out," says Osk. "My grandfather found it by following a cork. It took him nine days. He came up in the harbour with a beard, a cork, and an idea." He looks at the water with great suspicion. "It has never once taken the same way twice. I respect that in a river."' },
  whisper: {
    hi: ['"Sit where I can see your hands," says Lark, who has not looked up from her knitting. "Lovely. You bite the left ones. You are worried about money, and you came down here with somebody who apologises."',
      '"A man on the fourth floor of City Hall said your name today," says Lark. "He said it twice. The second time he was asking how it was spelled."',
      '"I dropped a stitch when I heard," says Lark. "I do not drop stitches. Tell me what you want to know. I will tell you why you want to know it."',
      '"I am making you a scarf," says Lark. "Do not wear it in the rain. It has names in it."'],
    ask: 'Who listens to you?',
    story: '"Nobody. That is the whole trick." The needles do not stop. "I was a switchboard operator. Forty years of other people\'s good news. One night I plugged two calls into the same hole, by accident, and a war did not start. I have been having accidents ever since."' },
  velvet: {
    hi: ['"A new face," says the Countess. "How brave of it." She has on more pearls than you have ever seen in one place, and at least three of them are real.',
      '"You lose very gracefully," says the Countess. "I mean that. People think it is the winning I watch."',
      '"The high table is yours whenever you like, darling. Bring somebody you would like to see cry."',
      '"I am thinking of retiring," says the Countess. "I think it every Thursday. If I ever mean it, I should like it to be you."'],
    ask: 'Are you really a countess?',
    story: '"I was a hat-check girl," says the Countess, "and one night a real one left her coat and never came back for it. I kept it a year. Then I put it on, to see." She smooths a sleeve that is nearly a hundred years old. "Nobody has ever asked to see anything but the coat."' },
  market: {
    hi: ['"Lost something?" says Tully Brass. "Everybody has. That is what is so beautiful about it as a business." He is wearing four watches, and all of them are right.',
      '"I have got something in for you," says Tully. "I do not know what it is. It has got your sort of LOOK about it."',
      '"You get the first look now," says Tully. "Before the lads. Before my MOTHER. Do not tell her, she is on the next stall."',
      '"There is a stall with your name on it," says Tully. "I had the sign already. It fell off a shop."'],
    ask: 'Where does it all come from?',
    story: '"Lorries," says Tully. "Trams. The backs of taxis. Once, a whole church hall, I still do not know how. This city drops about a ton of things a day and never once looks behind it." He holds a small brass button up to the lamp. "Somebody will come for this. It might take thirty years. I can wait. I have got a stool."' },
};
const TILL: [at: number, text: string][] = [[25, 'We do not say washed. We say rested. Eight per cent, for a friend of the house.'], [0, 'We do not say washed. We say rested. It comes out in the morning looking ten years younger. Fifteen per cent.']];

/** The city under the city: five houses, a trade, a school with no roof, and people of yours in buildings that matter. */
export class DeepUI {
  private sec = 0;
  private dressed = '';

  constructor(private ui: Host, private st: GameStore, private world: CityWorld, private gigs: Gigs) {
    st.under.onBurnt = (s) => { const p = postOf(s.post); playSfx('error'); st.toast('One of yours has been found out', `${s.name}, ${p.where}. The desk is empty and the kettle is still warm. It will be ten minutes before anybody else can sit there.`, 'error'); };
  }
  private get d(): DeepSave { return this.st.under.deep; }
  private get day(): number { return this.st.life.day ?? 0; }
  private say(speaker: string, text: string, choices: Choice[], html = ''): void { this.ui.showScene({ speaker, text, choices, html }); }
  private bye(label = 'Leave.', then?: () => void): Choice { return { label, pick: () => { this.ui.showScene(null); then?.(); } }; }
  private keep(): void { this.st.save(); this.st.emit(); }
  private pleased(h: HouseId, by: number): void { const t = please(this.d, h, by); if (t) this.st.toast(houseOf(h).name, `${houseOf(h).head} has decided something about you. ${t}`, 'success'); }

  interact(kind: string, target: string): boolean {
    if (!target.startsWith('ds_')) return false;
    if (kind === 'talk') this.talk(target.slice(3)); else if (kind === 'spot') this.spot(target.slice(3)); else return false;
    return true;
  }
  private spot(id: string): void {
    const st = this.st, d = this.d;
    if (id === 'down') {
      const first = !d.seen; d.seen = true; st.save(); playSfx('door'); this.world.goDeeper(); st.under.seenBy('lair');
      if (first) window.setTimeout(() => st.toast('Downside', 'Nine thousand people live here. Nobody upstairs has ever counted them, because nobody upstairs has ever noticed the stair.', 'success'), 2600);
      return;
    }
    if (id === 'up') { playSfx('door'); this.world.climb(); return; }
    if (id === 'trade') return this.buying();
    if (id === 'map') return this.spies();
    if (id === 'high') return standingWith(d, 'velvet') >= 60 ? this.table(true) : this.say('The high table', 'Green cloth, four chairs, and a lamp that has never been switched off. A very large person moves, without appearing to, so that he is standing in front of it. "Members," he says, quite sadly.', [this.bye('Another night.')], `<div class="un-mood">Needs 60 standing with The Velvet. You have ${Math.floor(standingWith(d, 'velvet'))}.</div>`);
    if (id === 'clock') return this.clockFace();
    if (id === 'boat') return this.boat();
    if (id === 'board') return this.board();
  }
  private talk(k: string): void {
    if (k === 'gardeners' || k === 'ferry' || k === 'whisper' || k === 'velvet' || k === 'market') return this.house(k);
    if (k === 'wick') return this.wick();
    if (k === 'teacher') return this.teacher();
    if (k === 'wash') return this.till();
    if (k === 'cards') return this.table(false);
    if (k === 'bar') return this.bar();
  }

  // ---------------------------------------------------------------- The five houses

  private how(h: HouseId): string {
    const v = standingWith(this.d, h), q = houseOf(h), next = q.perks.find(([at]) => v < at);
    return `<div class="un-row">${bar(v, q.hex)}<small>${Math.floor(v)} standing</small></div>${q.perks.filter(([at]) => v >= at).map(([, t]) => `<div class="un-mood">✓ ${t}</div>`).join('')}${next ? `<div class="un-mood">At ${next[0]}: ${next[1]}</div>` : ''}`;
  }
  private house(h: HouseId): void {
    const d = this.d, v = standingWith(d, h), q = houseOf(h), t = HEADS[h], i = v >= 100 ? 3 : v >= 60 ? 2 : v >= 25 ? 1 : 0, again = (): void => this.house(h);
    this.say(q.head, t.hi[i], [
      ...(h === 'gardeners' ? [{ label: 'I would like some cases.', pick: () => this.buying() }] : []),
      ...(h === 'whisper' ? [{ label: 'Who do we have, and where?', pick: () => this.spies() }] : []),
      ...(h === 'velvet' ? [{ label: 'I came to play.', pick: () => this.table(v >= 60) }] : []),
      ...(h === 'ferry' ? [{ label: 'I need a boat.', pick: () => this.boat() }] : []),
      ...(h === 'market' ? this.stall(v) : []),
      { label: 'Is there anything you need done?', pick: () => this.work(h) },
      ...(h === 'ferry' && !d.works.includes('dock') ? [{ label: 'This dock is under water.', pick: () => this.pay('dock') }] : []),
      { label: t.ask, pick: () => { if (!d.rest[`story_${h}`] && !this.st.crime.whispers.includes(`deep_${h}`)) { this.st.crime.whispers.push(`deep_${h}`); this.pleased(h, 5); this.keep(); } this.say(q.head, t.story, [{ label: 'Say nothing for a moment.', pick: again }, this.bye('Thank you.')]); } },
      this.bye('Another time.'),
    ], `<div class="un-mood">${q.what}</div>${this.how(h)}`);
  }
  private work(h: HouseId): void {
    const d = this.d, j = jobFor(d, h), q = houseOf(h), wait = Math.ceil(d.rest[`job_${h}`] ?? 0), pay = jobPay(j, standingWith(d, h));
    if (this.gigs.waiting) return this.say(q.head, '"You have something on already. Finish your plate."', [this.bye('True.')], `<div class="un-gift">${this.gigs.waiting.title}. It starts when you are back in the street.</div>`);
    if (wait) return this.say(q.head, `"Not today. Come back in ${clock(wait)}, or thereabouts. We do not really have time down here, only soup."`, [this.bye('Later, then.')]);
    this.say(q.head, j.text, [{ label: `I will do it. (${usd(pay)})`, pick: () => {
      this.ui.showScene(null);
      this.gigs.queue({ id: `h_${h}`, title: j.title, kind: j.kind, from: j.from, to: j.to, thing: h === 'gardeners' ? 'soil' : 'crate', who: j.kind === 'guard' ? 'the guest' : 'the lucky one', win: () => {
        d.jobs++; d.rest[`job_${h}`] = 150; this.pleased(h, j.gain); this.st.under.addStanding(4); this.st.crime.rep += 2; this.st.crime.jobs++;
        this.st.addDirty(pay, `${j.title}. From ${q.name}`); this.st.under.seenBy('job'); this.keep();
      }, lose: () => { d.rest[`job_${h}`] = 60; d.jobs++; this.keep(); } });
      this.st.toast(j.title, 'It starts when you are back in the street.', 'info');
    } }, this.bye('Not this time.')], `<div class="un-gift">+${j.gain} standing with ${q.name}</div>`);
  }
  private stall(v: number): Choice[] {
    const st = this.st, d = this.d, out: Choice[] = [{ label: 'Fittings, masks, things for doors.', pick: () => { this.ui.showScene(null); this.ui.open('Bag'); } }];
    if (st.law.fugitive) out.push({ label: `I need to be somebody else. (${usd(st.nameCost)})`, pick: () => { this.ui.showScene(null); st.newName(); } });
    if (v >= 60 && d.rest.lorry === undefined) out.push({ label: 'What fell off a lorry today?', pick: () => {
      const n = 600 + Math.floor(Math.random() * 1600), what = ['a crate of left shoes. Somebody in Greywater collects them', 'eleven trombones', 'a wedding cake, whole, in a hatbox', 'a sign that says NO SIGNS', 'nine hundred spoons', 'a very good safe, with something in it that rattles'][Math.floor(Math.random() * 6)];
      d.rest.lorry = 480; st.addDirty(n, 'Off a lorry'); this.keep();
      this.say('Tully Brass', `"Today," says Tully, and takes off the cloth. It is ${what}. "I can move that for you by dinner." He counts out ${usd(n)} as though it had already happened.`, [this.bye('Beautiful.')]);
    } });
    return out;
  }

  // ---------------------------------------------------------------- The trade

  private buying(): void {
    const d = this.d, st = this.st, left = room(d) - cases(d), take = (id: GoodsId, n: number): Choice => {
      const each = wholesale(d, id, this.day), k = Math.min(n, left);
      return { label: `${goodsOf(id).name}: take ${k} for ${usd(each * k)}`, pick: () => { if (k > 0 && st.payDirty(each * k)) { load(d, id, k, each); this.keep(); } this.buying(); } };
    };
    const open = GOODS.filter((g) => standingWith(d, 'gardeners') >= g.trust);
    this.say('The packing table', left > 0 ? 'Everything is by the case, wrapped in seed catalogues. People upstairs open them and learn, by accident, about beans. Dealers in the city will take them off you: Mouse, Tick, Grey and Lou. Each of them wants something different.' : '"You cannot carry any more, dear," says somebody small behind a very large pile. "Go and sell some."', [
      ...(left > 0 ? open.flatMap((g) => [take(g.id, 1), ...(left >= 5 ? [take(g.id, 5)] : [])]) : []),
      this.bye('That will do.'),
    ], `<div class="ds-list">${GOODS.map((g) => (open.includes(g) ? `<p><b>${g.name}</b><span>${g.text}</span><em>${usd(wholesale(d, g.id, this.day))} a case${d.stock[g.id] ? ` · you have ${d.stock[g.id]}` : ''}</em></p>` : `<p class="off"><b>${g.name}</b><span>Not on the table. Fennel does not know you well enough to mention it.</span><em>${g.trust} standing</em></p>`)).join('')}</div><div class="un-mood">Carrying ${cases(d)} of ${room(d)} cases. If the police catch you, they take the lot.</div>`);
  }
  /** What a dealer on a corner says when you turn up with cases. Hooked into their normal conversation. */
  offers(who: string): Choice[] {
    if (!cases(this.d) || !(BUYERS as readonly string[]).includes(who)) return [];
    return [{ label: `I have ${cases(this.d)} case${cases(this.d) > 1 ? 's' : ''} for you.`, pick: () => this.selling(who as BuyerId) }];
  }
  private selling(who: BuyerId, note = ''): void {
    const d = this.d, st = this.st, customs = has(d, 'customs'), name = dealerName(who), got = GOODS.filter((g) => d.stock[g.id] > 0), full = d.full[who] ?? 0;
    if (!got.length) return this.say(name, note || '"Nothing left? Come back when there is."', [this.bye('I will be back.')]);
    const go = (id: GoodsId, n: number): void => {
      const r = sell(d, id, who, n, this.day, customs);
      if (!r.n) return this.selling(who);
      st.addDirty(r.got, `${r.n} case${r.n > 1 ? 's' : ''} of ${goodsOf(id).name}`);
      st.under.street(who, 'bag'); st.under.seenBy('trade', r.n); st.crime.rep += Math.ceil(r.n / 4); this.pleased('gardeners', r.n * 0.5);
      this.world.crime.risk(Math.min(0.5, 0.06 + r.n * 0.035)); this.keep();
      this.selling(who, `"${usd(r.got)}," ${name.split(' ')[0]} says, already looking up the street. ${r.made >= 0 ? `That is ${usd(r.made)} more than you paid.` : `That is ${usd(-r.made)} less than you paid.`}`);
    };
    this.say(name, note || (full > 6 ? '"I am full to the ceiling. I will take it, but I will not pay you for it."' : '"Not here. Well. All right, here. Open the end one."'), [
      ...got.flatMap((g) => { const n = d.stock[g.id]; return [{ label: `Sell 1 ${g.name} (${usd(retail(d, g.id, who, this.day, customs))})`, pick: () => go(g.id, 1) }, ...(n > 1 ? [{ label: `Sell all ${n} ${g.name}. Each one pays a little less`, pick: () => go(g.id, n) }] : [])]; }),
      this.bye('Not at that price.'),
    ], `<div class="ds-list">${got.map((g) => `<p><b>${g.name}</b><span>${isDry(g.id, who, this.day) ? 'They have run out. They are paying anything today.' : `Cost you about ${usd(d.paid[g.id] / d.stock[g.id])} a case`}</span><em>${usd(retail(d, g.id, who, this.day, customs))} for the next one</em></p>`).join('')}</div>${full > 1 ? `<div class="un-mood">Their cupboard is filling up. It empties again over a few minutes.</div>` : ''}`);
  }
  /** Best price in the city for each thing, today. Ansel hears everything. */
  private tipOf(): string {
    return GOODS.filter((g) => standingWith(this.d, 'gardeners') >= g.trust).map((g) => { const best = [...BUYERS].sort((a, b) => retail(this.d, g.id, b, this.day) - retail(this.d, g.id, a, this.day))[0]; return `${g.name}: ${dealerName(best)}, about ${usd(retail(this.d, g.id, best, this.day))}${isDry(g.id, best, this.day) ? ', and they are desperate' : ''}`; }).join('. ');
  }

  // ---------------------------------------------------------------- Spies

  private state(id: PostId): string {
    const d = this.d, s = d.spies.find((q) => q.post === id), burnt = d.rest[`burnt_${id}`];
    return s ? `${s.name} · ${s.cover > 60 ? 'nobody suspects' : s.cover > 30 ? 'one person has started to wonder' : 'in real danger'}` : burnt ? `Burnt. Empty for another ${clock(burnt)}` : `Nobody yet · ${usd(postOf(id).cost)}`;
  }
  private spies(): void {
    const d = this.d, n = d.spies.length;
    this.say('Lark\'s wall', n ? 'A map of the city, all of it, in wool. Where you have somebody there is a small brass pin, and the wool around it is warm.' : 'A map of the city, all of it, in wool. There are a great many brass pins. None of them are yours yet. "Everybody in a high place has a chair," says Lark. "Somebody has to dust it."', [
      ...POSTS.map((p) => ({ label: `${p.name}, ${p.where}. ${has(d, p.id) ? 'Yours' : this.state(p.id).replace('Nobody yet · ', '')}`, pick: () => this.post(p.id, true) })), this.bye('Look at it a little longer.')],
      `<div class="un-gift">${n} of ${slots(d)} ${slots(d) === 1 ? 'spy' : 'spies'} placed</div>${slots(d) < 6 ? '<div class="un-mood">Work for The Whisperers and Lark will trust you with more.</div>' : ''}`);
  }
  private post(id: PostId, here: boolean): void {
    const d = this.d, p = postOf(id), s = d.spies.find((q) => q.post === id), tier = this.st.under.tier, back = (): void => (here ? this.spies() : this.ui.showScene(null));
    if (s) {
      const wait = Math.ceil(d.rest[`ask_${id}`] ?? 0);
      return this.say(s.name, `${p.name}, ${p.where}. ${p.text}`, [
        { label: wait ? `${p.ask.name}. (Not again for ${clock(wait)})` : `${p.ask.name}. ${p.ask.text}`, pick: () => { if (wait) return this.post(id, here); this.ask(id); } },
        { label: 'Bring them home, while they still can.', pick: () => { d.spies = d.spies.filter((q) => q !== s); this.keep(); this.say(s.name, 'They are down the stair by evening, with one bag and a pot plant. "I had started to quite like the job," they say. Half of what you paid comes back with them.', [{ label: 'Welcome home.', pick: back }]); this.st.addDirty(Math.round(p.cost / 2), 'Unspent'); } },
        { label: 'Leave them to it.', pick: back },
      ], `<div class="un-row">${bar(s.cover, s.cover > 60 ? '#5ad18a' : s.cover > 30 ? '#ffb347' : '#ff6a5a')}<small>how well they are hidden</small></div><div class="un-mood">Asking for something costs them some of it. It comes back slowly. Below a third, somebody may find them out.</div>`);
    }
    const why = d.rest[`burnt_${id}`] ? `The chair is still warm. Wait ${clock(d.rest[`burnt_${id}`])}` : tier < p.tier ? `For ${TIERS[p.tier][1]} and above, at the Long Table` : d.spies.length >= slots(d) ? 'Lark will not trust you with another yet' : '';
    this.say('Lark', `"${p.name}, ${p.where}," says Lark. "I know a person. I always know a person." The needles click twice. "${p.people[0].startsWith('Somebody') ? 'You will not get a name. Neither did I.' : 'They would need a new coat, a reference, and something to live on.'}"`, [
      { label: why || `Put somebody there. (${usd(p.cost)})`, pick: () => { if (why) return this.post(id, here); if (!this.st.payDirty(p.cost)) return this.post(id, here); const q = place(d, id); this.pleased('whisper', 6); this.keep(); if (q) this.say('Lark', `"${q.name}," says Lark, and pushes in a pin. "Starts on Monday. It is already Monday." ${p.text}`, [{ label: 'Good.', pick: back }]); } },
      { label: 'Not yet.', pick: back },
    ], `<div class="un-gift">${p.text}</div><div class="un-mood">You can also ask them, now and then: ${p.ask.name.toLowerCase()}.</div>`);
  }
  /** One favour, and what it costs them. */
  private ask(id: PostId): void {
    const d = this.d, st = this.st, w = this.world, cr = w.crime, a = st.under.agency, p = postOf(id), s = d.spies.find((q) => q.post === id);
    const no = id === 'control' && !cr.wanted.stars ? 'Nobody is looking for you.' : id === 'control' && !cr.wanted.searching ? 'Not while they can see you. Get round a corner first.' : id === 'court' && evidence(st.crime.case) <= 0 ? 'There is nothing in the drawer.' : id === 'hall' && st.crime.dirty < 100 ? 'There is nothing to put through it.' : id === 'herald' && a.eye < 5 ? 'There is no story. That is the best kind.' : id === 'gsa' && !a.hunt && a.eye < 30 ? 'They are not very interested in you. Leave it that way.' : '';
    if (!s || no) { st.toast(p.name, no, 'info'); return; }
    if (!lean(d, id)) return;
    if (id === 'control') cr.clearHeat();
    if (id === 'herald') a.eye = Math.max(0, a.eye - 28);
    if (id === 'customs') st.addDirty(5200 + Math.floor(Math.random() * 1800), 'PIANO, this way up');
    if (id === 'court') for (const k of Object.keys(st.crime.case.proof) as (keyof typeof st.crime.case.proof)[]) st.crime.case.proof[k] = (st.crime.case.proof[k] ?? 0) * 0.5;
    if (id === 'hall') { const n = Math.min(15_000, st.crime.dirty); st.crime.dirty -= n; st.gain(n); }
    if (id === 'gsa') { w.hunters.stop(); callOff(a, 30); }
    playSfx('beep'); this.keep(); this.ui.redraw();
    if (this.ui.busy()) this.say(s.name, p.ask.text, [this.bye('Thank you. Be careful.')], `<div class="un-row">${bar(s.cover, s.cover > 60 ? '#5ad18a' : s.cover > 30 ? '#ffb347' : '#ff6a5a')}<small>how well they are hidden</small></div>`);
    st.toast(p.ask.name, p.ask.text, 'success');
  }

  // ---------------------------------------------------------------- What the city needs

  private pay(id: string, back?: () => void): void {
    const w = WORKS.find((q) => q.id === id)!, d = this.d, st = this.st, done = d.works.includes(id), tier = st.under.tier, shut = back ?? ((): void => this.ui.showScene(null));
    if (done) return this.say(w.name, w.after, [{ label: 'Look at it for a while.', pick: shut }]);
    this.say(w.name, w.text, [
      { label: tier < w.tier ? `For ${TIERS[w.tier][1]} and above` : `Pay for it. (${usd(w.cost)})`, pick: () => {
        if (tier < w.tier) return shut();
        if (!st.payDirty(w.cost)) return this.pay(id, back);
        d.works.push(id); st.under.addStanding(w.gain); st.crime.rep += 4; if (id === 'dock') this.pleased('ferry', 25); this.keep(); this.dress(); playSfx(id === 'clock' ? 'bell' : 'cheer');
        this.say(w.name, w.after, [{ label: 'Say nothing. Smile.', pick: shut }], `<div class="un-gift">+${w.gain} standing below${id === 'dock' ? '. Room for twelve more cases' : ''}</div>`);
      } }, { label: 'Not today.', pick: shut }]);
  }
  private board(): void {
    const d = this.d, left = WORKS.filter((w) => !d.works.includes(w.id));
    this.say('The notice board', left.length ? 'Lost: one glove. Found: one glove (different). Choir, Tuesdays, bring a chair. And, in better handwriting, a list headed THINGS WE COULD DO WITH.' : 'Lost: one glove. Found: one glove (different). The list headed THINGS WE COULD DO WITH has been crossed out, item by item, and at the bottom somebody has written: thank you. Then, in a child\'s writing: AND A SLIDE.', [
      ...left.map((w) => ({ label: `${w.name}. (${usd(w.cost)})`, pick: () => this.pay(w.id, () => this.board()) })),
      ...HOUSES.filter((h) => !d.rest[`job_${h.id}`]).slice(0, 2).map((h) => ({ label: `A card: "Help wanted. Ask for ${h.head}."`, pick: () => this.work(h.id) })),
      this.bye('Pin the glove back up.')]);
  }
  private clockFace(): void {
    if (!this.d.works.includes('clock')) return this.pay('clock');
    this.say('The clock', 'It is right. It is right all day. People walk past it slowly, on purpose, and some of them have started being on time.', [this.bye('Set your watch.')]);
  }
  private boat(): void {
    const d = this.d, st = this.st, v = standingWith(d, 'ferry'), cr = this.world.crime, wait = Math.ceil(d.rest.boat ?? 0), fare = v >= 25 ? 0 : 150, hot = cr.wanted.stars > 0;
    this.say('The night boat', `It is long and black and sits very low. ${hot ? v >= 60 ? '"Lie down flat," says Osk, "and put the sack over you. It was onions. They do not search onions."' : '"Not with them after you," says Osk. "I would do it for a friend."' : '"It goes under the wall and comes up by the quay," says Osk. "Keep your hands in."'}`, [
      ...(hot && v < 60 ? [] : [{ label: wait ? `Go. (Back in ${clock(wait)})` : hot ? 'Lie down under the sack.' : `Take it to the harbour.${fare ? ` (${usd(fare)})` : ''}`, pick: () => {
        if (wait) return this.boat();
        if (fare && !st.payDirty(fare)) return;
        this.ui.showScene(null); d.rest.boat = hot ? 240 : 20; playSfx('splash');
        this.world.surfaceAt(150, 170, 'THE NIGHT BOAT', () => { if (hot) { cr.clearHeat(); st.toast('Gone', 'By the time they had searched the onions, you were eating one.', 'success'); } });
      } }]),
      this.bye('Stay on dry land.')]);
  }

  // ---------------------------------------------------------------- People you meet

  private wick(): void {
    const st = this.st, d = this.d, w = st.under.wick, again = (): void => this.wick();
    this.say('Wick', d.jobs || d.works.length ? '"They were talking about you in the soup queue," says Wick. "I listened, because I am nosy. It was all good. I was so proud I had to go and stand somewhere else."' : '"There," says Wick. He waves a hand at all of it: the lamps, the river, the washing. "I did say it was only a little further."', [
      { label: 'Who should I meet?', pick: () => this.say('Wick', '"Oh, everybody. Fennel, if you want something to sell. Osk has the boats. Lark knows what you had for breakfast. The Countess will take your money, and she will do it beautifully. And Tully, for anything you have ever lost." He counts them on his fingers and has one finger left over. "And me. I am generally about."', [{ label: 'And who is in charge?', pick: () => this.say('Wick', '"In charge?" He tries the words as if they were foreign food. "There is a table. Whoever is sitting at it is in charge of the table."', [{ label: 'I see.', pick: again }]) }, { label: 'Thank you.', pick: again }]) },
      { label: 'Did you find out who sold you?', pick: () => this.say('Wick', '"I did," says Wick. "He was ever so sorry. He had a little girl who was ill, and they had offered him a doctor." He turns his hat round once. "So we got her a doctor. He sits with us at supper now. He cannot look at me. I expect he will, one of these days. I pass him the bread."', [{ label: 'You are better than I am.', pick: again }]) },
      { label: 'Do you still rob that bank?', pick: () => this.say('Wick', '"Tuesdays," says Wick. "I would only fret, otherwise. They have a new girl on the desk. She is very nervous, so I bring her a bun."', [{ label: 'Of course you do.', pick: again }]) },
      ...(st.under.agency.inside && !w.notes.includes('grey') ? [{ label: 'There is something I should tell you. About the ninth floor.', pick: () => { w.notes.push('grey'); st.under.agency.doubt = Math.max(0, st.under.agency.doubt - 15); st.save(); this.say('Wick', 'He listens to all of it. "I know," he says. "You have had a coin in your left pocket since the spring. You walk round it." He pats your arm. "She was fed here once, you know. The grey one. She was nine. Had two bowls. I do not think she would hurt us. I think it is the only reason we are still here."', [{ label: 'You knew.', pick: again }]); } }] : []),
      this.bye('I will see you at supper.')]);
  }
  private teacher(): void {
    const d = this.d, st = this.st, roof = d.works.includes('school'), k = 'school_read';
    this.say('Miss Ode', roof ? '"We have a ROOF," say thirty-one children, before Miss Ode can. "It is a real one. It does not do anything. That is how you know."' : 'There are thirty-one children and nineteen chairs, and it is raining, indoors, on the ones at the back. "We have a visitor," says Miss Ode. "Who can tell me what we say?" There is a pause. "Shut the DOOR," says somebody.', [
      ...(roof ? [] : [{ label: 'About this roof.', pick: () => this.pay('school', () => this.teacher()) }]),
      ...(d.rest[k] ? [] : [{ label: 'Read them something.', pick: () => { d.rest[k] = 400; st.under.addStanding(3); st.socialAction({ mood: 14, label: 'Story time' }); this.keep(); this.say('Miss Ode', 'It is a book about a bear. You do the bear\'s voice. Somewhere around page nine you realise that all thirty-one of them have stopped moving, and that a very large man with a crowbar has come in and sat down at the back.', [{ label: 'The end.', pick: () => this.ui.showScene(null) }, { label: 'Do the voice again.', pick: () => this.teacher() }]); } }]),
      { label: 'What do they want to be?', pick: () => this.say('Miss Ode', '"Pim wants to be a window. We are working on it. Two of them want to be you." She looks at you over her glasses for a moment. "Do bear that in mind."', [{ label: 'I will.', pick: () => this.teacher() }]) },
      this.bye('Back to fractions.')]);
  }
  private till(): void {
    const st = this.st, n = st.crime.dirty, fee = standingWith(this.d, 'velvet') >= 25 ? 0.08 : 0.15, get = Math.round(n * (1 - fee));
    this.say('The cashier', `"${TILL.find(([at]) => standingWith(this.d, 'velvet') >= at)![1]}"`, [
      ...(n >= 20 ? [{ label: `All of it. ${usd(n)} in, ${usd(get)} out`, pick: () => { st.crime.fenced += n; st.crime.dirty = 0; st.state.cash = Math.round((st.state.cash + get) * 100) / 100; if (n >= 4000) st.under.seenBy('wash', Math.min(3, n / 9000)); this.pleased('velvet', Math.min(5, n / 4000)); this.keep(); playSfx('buy'); this.say('The cashier', `${usd(get)}, in an envelope, with a receipt from a hat shop. It is a real hat shop. You have apparently bought a great many hats.`, [this.bye('They suit me.')]); } }] : []),
      this.bye(n >= 20 ? 'Let me think about it.' : 'I have nothing to rest.')], `<div class="un-gift">${usd(n)} dirty</div>`);
  }
  private bar(): void {
    const st = this.st, d = this.d;
    this.say('Ansel', '"What will it be?" The shelf behind Ansel has forty bottles on it, and thirty-eight of them are water. Nobody has ever found out which.', [
      { label: 'Surprise me. ($30)', pick: () => { if (!st.payDirty(30)) return; st.socialAction({ mood: 10, tipsy: 12, label: 'Something in a glass' }); this.say('Ansel', Math.random() < 0.8 ? 'It is water. It is the best water you have ever had, and you hear yourself say so out loud.' : 'It is not water. It is absolutely not water. When you can see again, Ansel is writing something down, pleased.', [{ label: 'Another time.', pick: () => this.bar() }, this.bye('Goodness.')]); } },
      { label: 'Who is paying what, upstairs?', pick: () => this.say('Ansel', '"I only repeat it because nobody believes a barman." He wipes the same spot three times.', [{ label: 'And you never said a word.', pick: () => this.bar() }], `<div class="un-gift">${this.tipOf()}.</div>`) },
      ...(d.spies.length ? [{ label: 'Any word from my people?', pick: () => this.say('Ansel', d.spies.some((s) => s.cover < 30) ? '"One of them has started ordering doubles," says Ansel. "I would leave that one alone for a bit, if I were you."' : '"They are well. They complain about the coffee. If they ever stop complaining about the coffee, worry."', [{ label: 'Thank you.', pick: () => this.bar() }], `<div class="un-mood">${d.spies.map((s) => `${s.name}: ${Math.round(s.cover)}% hidden`).join('<br>')}</div>`) }] : []),
      this.bye('Just the one.')]);
  }

  // ---------------------------------------------------------------- Twenty-one

  private table(high: boolean): void {
    const st = this.st, bets = high ? [2_000, 8_000, 20_000] : [50, 250, 1_000], open = (n: number): void => { if (!st.payDirty(n)) return this.table(high); this.hand(new TwentyOne(), n, high); };
    this.say(high ? 'The high table' : 'Twenty-one', high ? 'The lamp comes down a little. Somebody takes your coat. Somebody else puts a glass by your hand, and it is exactly the right one.' : 'Get closer to twenty-one than the house, without going over. The house stops at seventeen. A picture card is ten, an ace is one or eleven.', [
      ...bets.map((n) => ({ label: `Bet ${usd(n)}`, pick: () => open(n) })), this.bye('Watch for a while.')]);
  }
  private hand(g: TwentyOne, bet: number, high: boolean): void {
    const card = (c: number | null): string => (c === null ? '<i class="ds-card back"></i>' : `<i class="ds-card${c % 2 ? ' red' : ''}">${face(c)}</i>`), who = high ? 'The high table' : 'Twenty-one';
    const html = `<div class="ds-hand"><span>House ${g.over ? sum(g.house) : ''}</span>${(g.over ? g.house : [g.house[0], null]).map(card).join('')}</div><div class="ds-hand"><span>You ${sum(g.mine)}</span>${g.mine.map(card).join('')}</div>`;
    if (!g.over) return this.say(who, `${usd(bet)} on the cloth.`, [{ label: 'Another card.', pick: () => { g.hit(); playSfx('click'); this.hand(g, bet, high); } }, { label: 'Stand.', pick: () => { g.stand(); playSfx('click'); this.hand(g, bet, high); } }], html);
    const back = Math.round(bet * g.pays), win = back - bet;
    if (back) this.st.crime.dirty += back;
    if (win <= 0) this.pleased('velvet', Math.min(6, bet / 700)); else this.pleased('velvet', Math.min(2, bet / 3000));
    playSfx(win > 0 ? 'cheer' : win < 0 ? 'error' : 'coin'); this.keep();
    this.say(who, win > 0 ? `${g.pays === 2.5 ? 'Twenty-one, straight off. ' : ''}"The house is delighted for you," says the dealer, in the voice of a house that is not. ${usd(back)} comes back.` : win === 0 ? 'The same. "Nobody has been hurt," says the dealer, and gives you your money back.' : sum(g.mine) > 21 ? '"Too many," says the dealer, kindly, and takes it all away.' : '"So close," says the dealer. The dealer has said it before.', [{ label: 'Again.', pick: () => this.table(high) }, this.bye('Walk away.')], html);
  }

  // ---------------------------------------------------------------- Once a second

  dress(): void {
    const d = this.d, sig = `${d.works.join()}|${finished('wick', this.st.under.wick)}|${this.world.getInteriorInfo()?.kind}`;
    if (sig === this.dressed) return;
    this.dressed = sig;
    this.world.dressRoom('downside', d.works, finished('wick', this.st.under.wick) ? [] : ['ds_wick']);
  }
  tick(dt: number): void {
    this.sec += dt;
    if (this.sec < 1) return;
    this.sec = 0;
    const c = this.st.crime;
    if (!c.deep) return;
    this.dress();
    if (c.deep.day === this.day) return;
    const first = c.deep.day < 0, kin = HOUSES.filter((h) => standingWith(c.deep!, h.id) >= 100);
    c.deep.day = this.day;
    if (first || !kin.length) return;
    const n = kin.length * SHARE;
    this.st.addDirty(n, kin.length > 1 ? 'Envelopes' : 'An envelope');
    this.st.toast(kin.length > 1 ? 'Envelopes under the door' : 'An envelope under the door', `${kin.map((h) => h.name).join(', ')}. ${usd(n)}, and a pressed flower.`, 'success');
  }
  /** Everything you were carrying, when they catch you. */
  lost(n: number): void { if (n) this.st.toast('They took the cases', `${n} of them. Somewhere a sergeant is learning about beans.`, 'error'); }

  // ---------------------------------------------------------------- On your telephone

  render(row: Row, t: (a: string, b: string, k?: string) => string): void {
    const d = this.d, inHere = this.world.getInteriorInfo()?.kind === 'downside';
    if (this.gigs.waiting) row(t(this.gigs.waiting.title, 'It starts when you are back in the street.'), [['Leave it', () => { this.gigs.waiting = null; }, 'danger']]);
    row(t('What you are carrying', `${cases(d)} of ${room(d)} cases. ${GOODS.filter((g) => d.stock[g.id]).map((g) => `${d.stock[g.id]} ${g.name}`).join(', ') || 'Buy them from Mother Fennel, down the long stair, and sell them to dealers in the city.'}`, cases(d) ? 'If the police catch you, they take the lot.' : ''),
      cases(d) ? BUYERS.map((b) => [`Find ${dealerName(b).split(' ')[0]}`, () => { const p = SHADY.find((q) => q.id === b)!; this.world.setGps({ x: p.x, z: p.z, label: p.name }); this.ui.close(); }] as [string, () => void]) : []);
    for (const h of HOUSES) { const v = standingWith(d, h.id), next = h.perks.find(([at]) => v < at); row(`<div class="uw-t">${h.name} <span class="co-lv">${h.head}</span></div><div class="uw-b">${h.what}</div><div class="un-row">${bar(v, h.hex)}<small>${Math.floor(v)}${next ? `. At ${next[0]}: ${next[1]}` : '. Family.'}</small></div>`); }
    row(`<div style="font-size:14px;font-weight:800">Spies: ${d.spies.length} of ${slots(d)}</div><div class="uw-b">You place them with Lark, down there. You can ask them for things from anywhere.</div>`);
    for (const p of POSTS) {
      const s = d.spies.find((q) => q.post === p.id), wait = Math.ceil(d.rest[`ask_${p.id}`] ?? 0);
      if (s) row(`<div class="uw-t">${p.name}, ${p.where}</div><div class="uw-b">${s.name}. ${p.text}</div><div class="un-row">${bar(s.cover, s.cover > 60 ? '#5ad18a' : s.cover > 30 ? '#ffb347' : '#ff6a5a')}<small>how well they are hidden</small></div>`, [[wait ? `Not for ${clock(wait)}` : p.ask.name, () => this.ask(p.id), 'gold', wait > 0]]);
      else row(t(`${p.name}, ${p.where}`, p.text, this.state(p.id)), inHere ? [['Talk to Lark', () => this.post(p.id, true)]] : []);
    }
    for (const w of WORKS) row(t(w.name, d.works.includes(w.id) ? w.after : w.text, d.works.includes(w.id) ? '' : `${usd(w.cost)}, at the notice board`));
  }
}
