import { playAt, playSfx } from '../systems/audio';
import { kerb, pickCell, type Pt } from '../systems/crime';
import type { GameStore } from '../systems/gameStore';
import { SITES } from '../systems/heist';
import { AGAIN, BEA, BOXES, ERRAND, HINTS, LAST, LOCKUP, SHED, SUSPECTS, THORNE, WHY, WICK, botched, did, errandDone, finished, meeting, nextJob, placeFor, tickThread, trust, trustWord, type Thread, type ThreadId } from '../systems/saga';
import { WAYS } from '../systems/society';
import type { CityWorld } from '../world/cityWorld';
import type { Fighter, Step } from '../world/crimeWorld';
import type { Uniform } from '../world/humans';
import { Folk, NINTH_ADDRESS, PLATE } from '../world/folk';
import type { Gigs } from './gigs';
import type { SceneNode } from './justiceFlow';

interface Host { showScene: (n: SceneNode | null) => void; busy: () => boolean }
type Choice = SceneNode['choices'][number];
const COAT = { jacket: '#6b4a2c', pants: '#3a3026', hat: '#4a3524', coat: true, age: 1 }, GREY = { jacket: '#555b64', pants: '#3a3f47', suit: true, age: 0.45 };
const LOOK: Record<ThreadId, { idx: number; wear: Uniform; name: string }> = { wick: { idx: 50, wear: COAT, name: 'Wick' }, thorne: { idx: 43, wear: GREY, name: 'Thorne' } };
const STEEL = WAYS[0];
export interface Card { title: string; text: string; go?: { x: number; z: number; label: string } }

/** An old man who robs one bank, and a woman who does not exist. Nothing tells you they are the way in. */
export class SagaUI {
  private sec = 0;
  /** The robbery, while it is happening. */
  private rob: { f: Fighter; t: number; ring: number; near: number; far: number; bell: boolean } | null = null;
  private leaving: ThreadId[] = [];
  private bank = 0;

  constructor(private ui: Host, private st: GameStore, private world: CityWorld, private gigs: Gigs) {}

  private get cr(): CityWorld['crime'] { return this.world.crime; }
  private thread(id: ThreadId): Thread { return id === 'wick' ? this.st.under.wick : this.st.under.agency.thread; }
  private say(speaker: string, text: string, choices: Choice[], html = ''): void { this.ui.showScene({ speaker, text, choices, html }); }
  private bye(label = 'Leave.', then?: () => void): Choice { return { label, pick: () => { this.ui.showScene(null); then?.(); } }; }
  /** On your feet or at the wheel, in the city, with nobody after you and nothing else on. */
  private free(): boolean {
    const w = this.world, m = w.getMinimapState();
    return !this.ui.busy() && !w.isBusy() && !w.getInteriorInfo() && !w.isJailed() && !m.afloat && !m.flying && !this.cr.wanted.stars && !this.cr.mission && !this.st.job && !this.st.heistOn && !w.hunters.on;
  }

  // ---------------------------------------------------------------- Every frame

  tick(dt: number): void {
    this.gigs.tick(dt);
    if (this.rob) this.running(dt);
    this.sec += dt;
    if (this.sec < 1) return;
    this.sec = 0;
    const free = this.free();
    for (const id of ['wick', 'thorne'] as const) {
      const t = this.thread(id), ev = tickThread(id, t, free);
      if (ev === 'hint') this.hint(id, t);
      if (ev === 'call') this.ring(id, t);
      this.stand(id, t);
    }
    this.phones(free);
    if (free && !this.rob) this.maybe();
    // People who have finished with you walk off once you are not looking
    for (const id of [...this.leaving]) { const p = this.world.playerAt(), at = this.where.get(id); if (!at || Math.hypot(at.x - p.x, at.z - p.z) > 38) { this.world.folk.drop(id); this.leaving.splice(this.leaving.indexOf(id), 1); } }
  }
  private where = new Map<string, Pt>();
  private hint(id: ThreadId, t: Thread): void {
    const h = HINTS[id][t.hints - 1];
    if (!h) return;
    if (h.kind === 'news') { this.st.pushNews('City', h.who, h.text); this.st.toast(h.who, h.text, 'info'); } else this.world.say(h.who, h.text);
    this.st.save();
  }
  private ring(id: ThreadId, t: Thread): void {
    const job = nextJob(id, t), at = meeting(id, t), n = LOOK[id].name;
    playSfx('ring');
    const text = job === 'errand' ? 'Something small. If you are passing.' : (id === 'wick' ? WICK : THORNE)[job as number].call;
    this.st.toast(job === 5 && id === 'wick' ? 'A number you do not know' : n, `"${text}" ${at.name}. It is on your GPS.`, 'success');
    this.world.setGps({ x: at.x, z: at.z, label: job === 5 && id === 'wick' ? 'The lock-up' : `${n} is waiting` });
    this.st.save();
  }
  /** Whoever has rung is standing where they said, even after you close the game and come back. */
  private stand(id: ThreadId, t: Thread): void {
    const f = this.world.folk;
    if (!t.call || this.cr.mission) return;
    if (f.has(id)) { if (!this.leaving.includes(id)) return; f.drop(id); this.leaving.splice(this.leaving.indexOf(id), 1); }
    const at = meeting(id, t), job = nextJob(id, t);
    if (id === 'wick' && job === 5) f.leave(id, 'shoe', at.x, at.z, 'One brown shoe');
    else { f.put(id, { x: at.x, z: at.z, idx: LOOK[id].idx, wear: LOOK[id].wear, label: `Talk to ${LOOK[id].name}` }); if (id === 'thorne' && job === 4) f.leave('files', 'files', at.x + 2.6, at.z, 'Three files'); }
  }
  /** They stay for as long as you are looking. */
  private settle(id: ThreadId, at: Pt): void {
    const f = this.world.folk;
    f.drop(id); f.put(id, { x: at.x, z: at.z, idx: LOOK[id].idx, wear: LOOK[id].wear, label: `Talk to ${LOOK[id].name}` });
    this.where.set(id, at); if (!this.leaving.includes(id)) this.leaving.push(id);
  }
  private beside(id: ThreadId = 'thorne'): Pt { const p = this.world.playerAt(); if (id === 'wick' && Math.hypot(p.x - SHED.x, p.z - SHED.z) < 12) return { x: SHED.x + 0.9, z: SHED.z - 0.6 }; let best: Pt = { x: p.x, z: p.z + 2 }, high = -9; // on the pavement if there is any within a few steps
    for (const r of [2.2, 3, 3.9]) for (let i = 0; i < 12; i++) { const x = p.x + Math.cos(i * 0.524 + 0.3) * r, z = p.z + Math.sin(i * 0.524 + 0.3) * r, y = this.world.floorAt(x, z); if (y < 1.2 && y > high + 0.04 && !this.cr.host.blocked(x, z, 0.45)) { best = { x, z }; high = y; } }
    return best; }

  interact(kind: string, target: string): boolean {
    if (kind !== 'saga') return false;
    if (target === 'wick' || target === 'thorne') { this.meet(target); return true; }
    if (target === 'files') { this.files(); return true; }
    if (target === 'job') return true;
    if (target.startsWith('phone_')) { this.phone(Number(target.slice(6))); return true; }
    if (target === 'plate') { this.plate(); return true; }
    return false;
  }
  private plate(): void {
    const a = this.st.under.agency;
    if (!a.inside) return this.say('A brass plate', 'Weights and Measures. No callers. There is no bell, no letter box and no handle. A typed card behind the glass says CLOSED FOR STOCKTAKING, and a date. The date is a hundred and four years ago.', [this.bye(a.thread.met ? 'Look at your coin. Look at the door.' : 'Walk on.')]);
    if (this.cr.wanted.stars && !this.cr.wanted.searching) { this.st.toast('Not with them watching', 'The door stays exactly as shut as it looks. Lose whoever can see you first.', 'warning'); return; }
    playSfx('door'); this.world.beginEnterNinth();
  }

  // ---------------------------------------------------------------- The bank on Cedar Clock Square

  private maybe(): void {
    const t = this.st.under.wick, h = this.st.clockTime % 24;
    if (t.met || t.rest > 0) return;
    const p = this.world.playerAt(), b = SITES.bank, d = Math.hypot(p.x - b.side.x, p.z - b.side.z);
    // He goes in bank hours. After a while, if you have never been near the place, he runs a little further than usual.
    if (h >= 8 && h < 20 && d > 12 && d < 105) return this.robbery({ x: b.side.x, z: b.side.z + 1.6 }, true);
    if (t.hints >= HINTS.wick.length && !this.world.getMinimapState().driving && p.z > -1900 && p.z < 60 && ++this.bank > 200) { const at = this.cr.hiddenSpot({ x: p.x, z: p.z }, 34); if (at) { this.bank = 0; this.robbery(at, false); } }
  }
  private robbery(at: Pt, bell: boolean): void {
    const f = this.cr.spawn('hostage', at.x, at.z, 'walk', 160, LOOK.wick.idx, COAT), bag = Folk.bag();
    f.goal = { path: [], done: () => {}, there: true, nag: 9 };
    bag.position.set(0.05, 0.92, 0.3); bag.rotation.set(0.1, 0, 0.12); f.h.group.add(bag); bag.name = 'loot';
    this.rob = { f, t: 0, ring: 0, near: 0, far: 0, bell };
    this.world.say(bell ? 'A very loud bell' : 'Somebody running', bell ? 'It is coming from First Averon Bank. A side door bangs open.' : 'Footsteps. An old man in a brown coat comes round the corner with a canvas bag, looking behind him.');
  }
  private running(dt: number): void {
    const r = this.rob!, f = r.f, w = this.world, p = w.playerAt(), b = SITES.bank;
    if (w.isBusy() || this.ui.busy()) return;
    r.t += dt;
    if (r.bell && (r.ring -= dt) <= 0) { r.ring = 0.95; const d = Math.hypot(p.x - b.front.x, p.z - b.front.z); if (d < 130) playAt('alarm', d * 0.22); }
    if (f.mood === 'gone' || f.mood === 'down') { this.rob = null; this.gone(AGAIN.told, 'The old man', 'He gets up, looks at you with real disappointment, and is not there any more. He has left you one glove.'); this.cr.remove(f); return; }
    const d = Math.hypot(f.x - p.x, f.z - p.z), m = w.getMinimapState();
    if (d < 3.6 && (!m.driving || m.speedKmh < 12) && !w.getInteriorInfo()) { f.goal = null; f.mood = 'held'; f.t = 0; f.yaw = Math.atan2(p.x - f.x, p.z - f.z); w.faceTo(f.x, f.z); this.plea(); return; }
    if ((r.near -= dt) <= 0) { r.near = 0.9; this.cr.walk(f, [{ x: p.x, z: p.z }], () => {}, d > 26 ? 5.6 : 4.4); f.mood = 'walk'; }
    if (d > 75) r.far += dt;
    if (r.t > 60 || r.far > 7 || w.getInteriorInfo() || this.cr.mission) { this.rob = null; this.cr.remove(f); this.gone(AGAIN.left, '', ''); }
  }
  private gone(rest: number, who: string, text: string): void {
    const t = this.st.under.wick;
    t.missed++; t.rest = rest;
    if (who) this.world.say(who, text); else this.st.pushNews('Crime', 'First Averon Bank robbed again', 'He queued. He has now been seen leaving by the side door so often that staff have fitted a mat.');
    this.st.save();
  }

  /** Nobody tells you this is important. */
  private plea(again = false): void {
    const f = this.rob!.f, t = this.st.under.wick, known = t.missed > 0;
    const off = (rest: number): void => { this.ui.showScene(null); this.rob = null; f.mood = 'flee'; f.t = 0; this.gone(rest, '', ''); };
    this.say('An old man, out of breath', again ? '"Only I do not have very long," he says. Somewhere behind him a car door shuts, and then another one.'
      : `Brown coat, brown hat, brown shoes, and both arms round a canvas bag. ${known ? '"Oh," he says. "It is you. Hello again." ' : ''}He is so sorry to bother you. "Excuse me. Sorry. Which way are YOU going?" Behind him, something is ringing, and ringing, and ringing.`, [
      { label: 'This way. Stay close to me.', pick: () => this.helped(f) },
      { label: 'Did you just rob that bank?', pick: () => this.say('An old man, out of breath', '"I would not say ROB," he says. "I queued." He looks at the bag, and then at you, and there is something in his face that is not fear at all. It looks more like somebody doing a sum. "I can go another way. I would only rather not go alone."', [
        { label: 'Come on, then.', pick: () => this.helped(f) }, { label: 'Not with me.', pick: () => off(AGAIN.left) }]) },
      { label: 'He is over here! ($250 reward)', danger: true, pick: () => { this.st.gain(250); trust(t, -6); this.say('An old man, out of breath', '"Ah," he says. He does not sound angry. He puts his hat straight, tells you to mind how you go, and is round the corner before you have finished pointing. He is a great deal faster than he looks.', [{ label: 'Take the money.', pick: () => off(AGAIN.told) }]); } },
      { label: 'This is not my problem.', pick: () => off(AGAIN.left) },
    ]);
  }
  private helped(f: Fighter): void {
    this.ui.showScene(null);
    this.rob = null;
    f.mood = 'follow'; f.t = 0;
    const k = SHED;
    this.gigs.run('wick0', WICK[0].title, [
      { kind: 'lose', ...k, label: 'Lose the police', hint: 'He is keeping up' },
      { kind: 'goto', ...k, label: `Take him where he is pointing, ${LOCKUP.name}`, onStart: () => this.world.say('The old man', 'Left here. Sorry. No, YOUR left. You are very good at this.') },
    ], {}, () => this.safe(), () => { const t = this.st.under.wick; t.rest = AGAIN.failed; t.missed++; this.st.save(); });
    this.cr.commit('fled_stop', true);
    this.world.say('The old man', 'Thank you. I am terribly sorry. There may be some police.');
  }
  private lose(role: 'hostage' | 'thug'): void { for (const f of [...this.cr.fighters]) if (f.role === role) this.cr.remove(f); }
  private safe(): void {
    const t = this.st.under.wick, at = this.beside('wick');
    this.lose('hostage'); this.settle('wick', at); this.world.faceTo(at.x, at.z);
    const end = (by: number, text: string, cash = 0): void => { if (cash) this.st.addDirty(cash, 'From a canvas bag'); t.met = true; did(t, WICK[0].trust + by); this.st.save(); this.say('Wick', `${text} "I will ring you. I mean, I do not know your number. But I will ring you."`, [this.bye('Eleven times?')]); };
    playSfx('coin');
    this.say('The old man', WICK[0].done, [
      { label: 'Take what he is offering. (about $2,400)', pick: () => end(-2, 'He counts it out on to his knee, in tens, and squares the edges. "That is fair," he says. "You did the walking."', 2400) },
      { label: 'Take a little. (about $400)', pick: () => end(4, '"That is very moderate of you," says Wick, and looks at you for slightly longer than he needs to.', 400) },
      { label: 'Keep it. Who is it for?', pick: () => end(12, 'He stops, with the bag half shut. "Do you know," he says, "in eleven times, nobody has asked me that." He does not answer it. But he has stopped apologising.') },
    ]);
  }

  // ---------------------------------------------------------------- What they ask you to do

  private meet(id: ThreadId): void {
    const t = this.thread(id), job = nextJob(id, t), n = LOOK[id].name;
    if (!t.call) return this.idle(id, t);
    if (job === null) return;
    if (id === 'thorne' && job === 4) return this.files();
    const err = this.gigs.cannot(), e = ERRAND[id], ch = job === 'errand' ? null : (id === 'wick' ? WICK : THORNE)[job];
    const go = (): void => { this.ui.showScene(null); if (err) { this.st.toast(n, err, 'warning'); return; } this.begin(id, t, job); };
    this.say(id === 'wick' && job === 5 ? 'The lock-up' : n, ch ? ch.ask : e.text, [
      { label: job === 5 ? 'Go and get him.' : id === 'wick' ? 'Leave it with me.' : 'All right.', pick: go },
      ...(id === 'wick' && t.step >= 1 && job !== 5 && !t.notes.includes('why') ? [{ label: 'Why always that bank?', pick: () => { t.notes.push('why'); trust(t, 5); this.st.save(); this.say('Wick', WHY, [{ label: 'And the envelopes, the soup, all of it?', pick: () => this.meet(id) }, { label: 'I see.', pick: () => this.meet(id) }]); } }] : []),
      ...(id === 'thorne' && !t.notes.includes('gsa') ? [{ label: 'Who do you work for?', pick: () => { t.notes.push('gsa'); this.st.save(); this.say('Thorne', '"The Global Secret Agency. It does not exist, and I would be grateful if you stopped saying so in the street." You had not said anything. "The police arrive afterwards. We are what arrives before. You will never see us unless we want something, or you have done something interesting. Try not to be interesting."', [{ label: 'Go on.', pick: () => this.meet(id) }]); } }] : []),
      this.bye('Not today.'),
    ], ch?.plan ? `<div class="un-gift">${ch.plan}</div>` : '');
  }
  private idle(id: ThreadId, t: Thread): void {
    const n = LOOK[id].name;
    this.say(n, id === 'wick' ? ['"I am only getting my breath," says Wick. "You go on. I will be along. I am always along."', '"You walk very quietly," says Wick. "I mean it as a compliment. Down home it is the highest one there is."'][t.step % 2] : ['"You are still here," says Thorne. "That is either loyalty or a poor sense of time."', '"Do not wave," says Thorne. "I can see you were about to."'][t.step % 2], [this.bye('Go.')], `<div class="un-mood">${trustWord(t.trust)}</div>`);
  }
  private failed(id: ThreadId): (why: string) => void { return () => { const t = this.thread(id); botched(t); this.world.folk.drop(id); this.world.folk.drop('files'); this.st.save(); }; }
  private finish(id: ThreadId, step: number, by: number, text: string, more: Choice[] = []): void {
    const t = this.thread(id), ch = (id === 'wick' ? WICK : THORNE)[step], at = this.beside(id);
    this.settle(id, at); this.world.faceTo(at.x, at.z);
    did(t, by); this.st.crime.rep += 3;
    if (ch.pay) { if (id === 'wick') this.st.addDirty(ch.pay, 'From Wick'); else this.st.gain(ch.pay); }
    this.st.save(); this.st.emit();
    this.say(LOOK[id].name, text, more.length ? more : [this.bye(id === 'wick' ? 'Look after yourself.' : 'Go.')], `<div class="un-gift">${trustWord(t.trust)}</div>`);
  }

  private begin(id: ThreadId, t: Thread, job: number | 'errand'): void {
    const g = this.gigs, w = this.world, cr = this.cr, lose = this.failed(id), home = SHED;
    w.setGps(null);
    if (job === 'errand') {
      const e = ERRAND[id];
      w.folk.drop(id);
      g.build({ id: `${id}_e`, title: e.title, kind: 'fetch', from: e.from, to: e.to, thing: id === 'wick' ? 'soil' : 'case', win: () => { errandDone(t); const at = this.beside(); this.settle(id, at); this.st.save(); this.say(LOOK[id].name, e.done, [this.bye('Any time.')], `<div class="un-gift">${trustWord(t.trust)}</div>`); }, lose });
      return;
    }
    if (id === 'thorne') return this.thorne(t, job, lose);
    if (job === 1) {
      const c = placeFor(['market', 'houses', 'apartments', 'school'], w.playerAt(), 2, 150), k = kerb(c);
      w.folk.drop('wick');
      g.run('wick1', WICK[1].title, [
        { kind: 'goto', ...k, label: `Look behind the skip, ${c.name}`, onStart: () => w.folk.leave('job', 'bag', k.x + 1, k.z - 3.5, 'A canvas bag'), onDone: () => { cr.allow(0); w.folk.drop('job'); this.bagged(t); } },
        { kind: 'goto', ...home, label: `Bring it to the lock-up, ${LOCKUP.name}` },
      ], { time: 260, late: 'Somebody with a broom got there first.' }, () => {
        const took = t.notes.includes('skim') ? 1 : t.notes.includes('all') ? 2 : 0;
        this.finish('wick', 1, took === 2 ? -4 : took === 1 ? 6 : WICK[1].trust + 6, `${WICK[1].done} ${took === 2 ? '"It is very light," says Wick, after a while. He folds the empty bag in half, and in half again. "You must have needed it badly. I hope it helped."' : took ? '"It is a little lighter than it was," he says. He does not sound cross. "Never mind. You will have had a reason. Next time, tell me the reason. I like a reason."' : '"Eleven thousand, two hundred and six," says Wick, without opening it. "You did not even do the zip up. You wanted me to know that you had looked." He seems, for the first time, completely at ease.'}`);
      }, lose);
    } else if (job === 2) {
      const c = placeFor(['apartments', 'houses'], w.playerAt(), 1, 140), k = kerb(c);
      w.folk.drop('wick');
      g.run('wick2', WICK[2].title, [
        { kind: 'goto', ...k, label: `Bea lives at ${c.name}`, onDone: () => window.setTimeout(() => this.bea(t), 60) },
        { kind: 'wait', ...k, label: 'Speak to Bea', quiet: true },
        { kind: 'goto', ...home, label: `Tell him how it went, ${LOCKUP.name}` },
      ], {}, () => {
        const how = t.notes.find((q) => q.startsWith('bea_')) ?? 'bea_scare';
        this.finish('wick', 2, how === 'bea_truth' ? 26 : how === 'bea_nice' ? 18 : -8, how === 'bea_truth' ? 'He unrolls the drawing and looks at it for a long time. "She has given me a chin," says Wick. He rolls it up again as though it might wake. "You told her about the street. Nobody has told anybody about the street in thirty years."' : how === 'bea_nice' ? '"Three months," says Wick. "Behind. At the bank. That she works AT." He laughs until he has to hold the wall. "Thank you. You did that the kind way. It costs more, and it is always cheaper."' : '"She will be frightened of the stairs now," says Wick. He does not raise his voice. "I would sooner she had drawn the whole of me, with the address on. Do not do that again on my account. Please."');
      }, lose);
    } else if (job === 3) this.doors(t, lose, home);
    else if (job === 4) {
      const c = placeFor(['station', 'market', 'library', 'museum'], w.playerAt(), 1, 90), k = { x: c.cx + 8, z: kerb(c).z - 3.5 };
      let f: Fighter | null = null;
      const tail: Step = { kind: 'tail', ...k, near: 7, far: 58, label: 'Follow the grey shoes', who: null };
      w.folk.drop('wick');
      g.run('wick4', WICK[4].title, [
        { kind: 'goto', x: k.x - 18, z: k.z, label: `He said near ${c.name}`, onDone: () => { f = g.person(k, 18, 'walk', { jacket: '#3d4148', pants: '#2a2c31' }); tail.who = f; cr.walk(f, g.stroll(c, 2), () => { const at = f!; w.hunters.park(); cr.next(); cr.remove(at); }, 2.1); w.say('Wick, on the telephone', 'That one. No, do not LOOK. Well, look, but like a person.'); } },
        tail,
        { kind: 'goto', ...home, label: `Tell Wick what you saw, ${LOCKUP.name}`, onStart: () => { this.st.under.seenBy('seen'); this.st.toast('A black car', 'The door opens from the inside. There is no number on it. Before it shuts, somebody in the back looks straight at you, and writes something down.', 'warning'); } },
      ], {}, () => this.finish('wick', 4, WICK[4].trust, WICK[4].done), lose);
    } else this.sold(t, lose);
  }
  private bagged(t: Thread): void {
    const go = (note: string, cash: number): void => { t.notes = t.notes.filter((q) => !['skim', 'all', 'clean'].includes(q)); t.notes.push(note); this.ui.showScene(null); if (cash) this.st.addDirty(cash, 'Out of the other bag'); this.st.save(); };
    window.setTimeout(() => this.say('The other bag', 'It is where he said. The zip is broken. It is full of money, in rubber bands, and on top there is a list in very careful handwriting. It is all first names. Next to each one is an amount, and next to some of them: shoes. Glasses. New teeth (bottom).', [
      { label: 'Close it, and carry it carefully.', pick: () => go('clean', 0) },
      { label: 'Take $1,500. He would never know.', pick: () => go('skim', 1500) },
      { label: 'Take all of it. ($11,206)', danger: true, pick: () => go('all', 11206) },
    ]), 60);
  }
  private bea(t: Thread): void {
    const done = (note: string, text: string, label: string): void => { t.notes.push(note); this.st.save(); this.say('Bea', text, [{ label, pick: () => { this.ui.showScene(null); this.cr.next(); } }]); };
    this.say('Bea', BEA.text, [{ label: 'It is about the drawing.', pick: () => this.say('Bea', BEA.nice, [
      { label: 'Pay the three months. ($600)', pick: () => { if (!this.st.payFor(600, 'Three months, for Bea')) return this.bea(t); done('bea_nice', 'She counts it twice, not because she does not trust you, but because she is a cashier. "I might have got the nose wrong," says Bea. "And the ears. And I think he was quite a short man, actually. With a beard."', 'I thought he might be.'); } },
      ...(t.notes.includes('why') ? [{ label: 'Tell her why he does it.', pick: () => done('bea_truth', BEA.truth, 'It is a very good likeness.') }] : []),
      { label: 'Tell her what happens to people who draw.', danger: true, pick: () => done('bea_scare', BEA.scare, 'Good.') },
    ]) }]);
  }
  /** Three calls, all by hand. */
  private doors(t: Thread, lose: (why: string) => void, home: Pt): void {
    const w = this.world, cr = this.cr, from = w.playerAt(), at = [placeFor(['houses', 'apartments'], from, 1, 160)];
    for (let i = 0; i < 2; i++) { const l = at[at.length - 1]; at.push(pickCell(['houses', 'apartments', 'church', 'school'], { x: l.cx, z: l.cz }, 180, 480)); }
    const steps: Step[] = []; let f: Fighter;
    at.forEach((c, i) => {
      const k = kerb(c), door = { x: c.cx, z: c.z1 + 2 };
      steps.push({ kind: 'drive', ...k, label: `${['First', 'Second', 'Last'][i]} door, ${c.name}` });
      steps.push({ kind: 'wait', ...door, label: 'Keep the engine running', hint: 'He is only a minute', onStart: () => {
        const p = w.playerAt(); let back = false;
        f.h.group.visible = true; if (Math.hypot(f.x - p.x, f.z - p.z) > 6) { f.x = p.x + 2.2; f.z = p.z - 1.4; }
        const ret = (): void => { if (back) return; back = true; w.say('Wick', ['She has had the baby. Goodness. I only brought the one envelope.', 'He made me take a jar of something. I think it is plums. I THINK.', 'Nobody in. I put it under the cat.'][i]); f.mood = 'follow'; f.t = 0; cr.next(); };
        cr.walk(f, [door], () => this.gigs.after(2.4, () => { const q = w.playerAt(); cr.walk(f, [{ x: q.x + 1.6, z: q.z }], ret, 3.4); }), 3.2);
        this.gigs.after(15, ret);
      } });
    });
    steps.push({ kind: 'drive', ...home, label: `Back to the lock-up, ${LOCKUP.name}` });
    let far = Math.hypot(from.x - at[0].cx, from.z - at[0].cz) + Math.hypot(at[2].cx - home.x, at[2].cz - home.z); for (let i = 0; i < 2; i++) far += Math.hypot(at[i].cx - at[i + 1].cx, at[i].cz - at[i + 1].cz);
    w.folk.drop('wick');
    const p = this.beside(); f = cr.spawn('hostage', p.x, p.z, 'follow', 160, LOOK.wick.idx, COAT);
    this.gigs.run('wick3', WICK[3].title, steps, { time: 150 + far / 6.5, clean: '"Not with those about," says Wick, looking at the blue lights. He gets out at the corner, apologises to the car, and is gone.', late: '"They will have gone to bed," says Wick. "It is not the money. I do like to see them take it."' }, () => { this.lose('hostage'); this.finish('wick', 3, WICK[3].trust, WICK[3].done); }, lose);
  }
  /** Somebody down there sold him. */
  private sold(t: Thread, lose: (why: string) => void): void {
    const w = this.world, cr = this.cr, c = placeFor(['containers', 'warehouses', 'factory', 'harbor'], { x: LOCKUP.cx, z: LOCKUP.cz }, 2, 180), k = kerb(c), at = { x: c.cx, z: c.z1 + 1.4 }, home = { x: STEEL.x, z: STEEL.z + 3.6 };
    let f: Fighter | null = null;
    w.folk.drop('wick');
    this.gigs.run('wick5', WICK[5].title, [
      { kind: 'goto', x: k.x + 26, z: k.z, label: `The name on the wall: ${c.name}`, onDone: () => { for (let i = 0; i < 4; i++) { const q = cr.spawn('thug', at.x + (i - 1.5) * 2.8, at.z + (i % 2 ? 1.8 : 0.3), 'idle', i === 1 ? 70 : 42); if (i === 1) cr.arm(q); } f = cr.spawn('hostage', at.x, at.z - 0.4, 'held', 160, LOOK.wick.idx, COAT); w.say('Wick', 'Oh, you should not have come. I am so glad you came.'); } },
      { kind: 'fight', ...at, label: 'Get them away from him' },
      { kind: 'free', ...at, label: 'Hold F to untie him', onDone: () => { if (f) { f.mood = 'follow'; f.t = 0; } w.say('Wick', 'I have only the one shoe. Do you mind? It is not far. It is never as far as people think.'); } },
      { kind: 'goto', ...home, label: 'Where he is pointing' },
    ], {}, () => {
      const inside = this.st.crime.inside;
      this.lose('hostage');
      if (inside) this.st.under.addStanding(30); else this.st.under.trusted();
      this.finish('wick', 5, WICK[5].trust, inside ? '"Somebody at our own table sold me," says Wick. He has one shoe on and he is holding the other. "I shall be polite about it. Not today." Then he sees which door you have brought him to, and how you are standing in front of it, and he begins, slowly, to laugh. "You already LIVE here. You let me go on about it for weeks." He takes your arm. "Have you been down the long stair? Come and find me. I shall buy you an onion."' : WICK[5].done);
      this.st.toast(inside ? 'The long stair' : 'A red lamp', inside ? 'Wick will be at the bottom of it. Everybody down there has heard what you did.' : 'You have walked past this door before. Everybody has. Knock.', 'success');
    }, lose);
  }

  // ---------------------------------------------------------------- Telephones

  private phones(free: boolean): void {
    const t = this.st.under.agency.thread, f = this.world.folk, p = this.world.playerAt();
    if (t.met || t.rest > 0 || !free) { if (f.ringing >= 0 && !this.ui.busy()) f.ringing = -1; return; }
    let best = -1, bd = 90;
    BOXES.forEach((b, i) => { const d = Math.hypot(b.x - p.x, b.z - p.z); if (d < bd) { bd = d; best = i; } });
    if (best >= 0 && f.ringing < 0) this.world.say('Somewhere close', 'A telephone is ringing. People are walking round it as if it were a puddle.');
    f.ringing = best;
  }
  private phone(i: number): void {
    const f = this.world.folk, t = this.st.under.agency.thread;
    if (f.ringing !== i) return this.say('A telephone', t.met ? 'Nothing. Then, very faintly, somebody turning a page.' : 'It is dead. The cord is cut, quite neatly, about a hand below the receiver. It has been like that for years.', [this.bye('Hang up.')]);
    f.ringing = -1;
    playSfx('click');
    this.say('The telephone', '"Do not look round," says a man\'s voice. He sounds like somebody reading from a card. "You are wearing what you are wearing. It does not matter who this is. There is a woman in a grey coat, two streets from where you are standing, and she has about two minutes. Nobody else is close enough. You will not be thanked."', [
      { label: 'Where?', pick: () => this.wrongNumber(t) },
      { label: 'The cord on this phone is cut.', pick: () => this.say('The telephone', '"Yes," says the voice. "One minute fifty."', [{ label: 'Where is she?', pick: () => this.wrongNumber(t) }, { label: 'Hang up.', pick: () => hang() }]) },
      { label: 'Wrong number.', pick: () => hang() },
    ]);
    const hang = (): void => { this.ui.showScene(null); t.rest = AGAIN.left; t.missed++; this.st.save(); };
  }
  private wrongNumber(t: Thread): void {
    const w = this.world, cr = this.cr, p = w.playerAt(), c = placeFor(['apartments', 'market', 'warehouses', 'hotel', 'library', 'tower'], p, 1, 90), k = kerb(c), at = { x: c.cx + 6, z: c.z1 + 2 };
    let f: Fighter | null = null;
    this.ui.showScene(null);
    const err = this.gigs.cannot(); if (err) { this.st.toast('The telephone', err, 'warning'); t.rest = 60; return; }
    this.gigs.run('thorne0', THORNE[0].title, [
      { kind: 'goto', x: k.x + 18, z: k.z, label: `A woman in a grey coat, ${c.name}`, onStart: () => { f = cr.spawn('hostage', at.x, at.z, 'held', 200, LOOK.thorne.idx, GREY); for (let i = 0; i < 3; i++) cr.spawn('thug', at.x + (i - 1) * 2.4, at.z + 1.7 + (i % 2) * 0.8, 'idle', 40); }, onDone: () => { cr.allow(0); for (const q of cr.fighters) if (q.role === 'thug') q.mood = 'fight'; } },
      { kind: 'fight', ...at, label: 'Three of them' },
      { kind: 'goto', x: at.x, z: at.z, label: 'See if she is all right' },
    ], { time: 165, late: 'When you get there, there is a grey glove on the ground, and nobody to give it to.' }, () => {
      void f; this.lose('hostage');
      t.met = true;
      this.finish('thorne', 0, THORNE[0].trust, THORNE[0].done, [
        { label: 'What is the coin for?', pick: () => this.say('Thorne', '"When I want you it will be warm," says Thorne. "When you are in trouble, put it on the table. They will all hear that it is wrong." She is already looking at something behind you. "You will find you cannot spend it. People try."', [this.bye('Keep it.')]) }, this.bye('You are welcome.')]);
    }, () => { t.rest = AGAIN.failed; t.missed++; this.st.save(); });
  }

  // ---------------------------------------------------------------- Thorne

  private thorne(t: Thread, job: number, lose: (why: string) => void): void {
    const w = this.world, cr = this.cr, g = this.gigs, p = w.playerAt(), back = pickCell(['library', 'museum', 'opera', 'station'], p, 160, 420), kb = kerb(back);
    w.folk.drop('thorne');
    if (job === 1) {
      const c = placeFor(['clock', 'market', 'lake', 'church'], p, 2, 170), k = kerb(c); let f: Fighter | null = null, cold = 0;
      const check = (): void => { if (!cr.mission || cr.mission.id !== 'thorne1' || cr.mission.i !== 1) return; const q = w.playerAt(), d = f && f.mood !== 'gone' ? Math.hypot(f.x - q.x, f.z - q.z) : 99; cold = d > 44 || (d > 24 && !cr.host.lineClear(f!.x, f!.z, q.x, q.z, 1.4)) ? cold + 0.5 : 0; if (cold >= 4) { if (f) { f.mood = 'stroll'; f.t = 0; } cr.next(); } else g.after(0.5, check); };
      g.run('thorne1', THORNE[1].title, [
        { kind: 'goto', ...k, label: `Under the ledge, ${c.name}`, onStart: () => w.folk.leave('job', 'tin', k.x + 0.8, k.z - 3.5, 'A tobacco tin'), onDone: () => { w.folk.drop('job'); window.setTimeout(() => this.tin(t), 60); } },
        { kind: 'wait', ...k, quiet: true, label: 'Somebody is following you. Lose them', hint: 'Get out of their sight, and stay out of it', onStart: () => { const at = cr.hiddenSpot({ x: k.x, z: k.z }, 26) ?? { x: k.x + 24, z: k.z }; f = cr.spawn('agent', at.x, at.z, 'shadow', 70); g.after(3, check); } },
        { kind: 'goto', ...kb, label: `Take it to the flat, ${back.name}` },
      ], { time: 330, clean: 'Blue lights. "I said uninteresting," says a voice in your ear, and hangs up.', late: 'The light in the flat is off. She has gone.' }, () => this.finish('thorne', 1, t.notes.includes('looked') ? 8 : 22, t.notes.includes('looked') ? 'She weighs the tin in her hand, and looks at the lid. "You opened it," says Thorne. "They all open it. It is a photograph of my sister." She puts it away. "I would have, too. But now I know something about you, and you know something about me, and only one of us did it on purpose."' : 'She turns the tin over. There is a hair across the lid, and it is not broken. Thorne looks at it, and then at you, and then does something with her face that must once have been a smile. "Eleven years," she says. "Do you know how many people have not opened it?"'), lose);
    } else if (job === 2) {
      const c = placeFor(['hotel', 'apartments', 'opera', 'houses'], p, 2, 150), door = { x: c.cx, z: c.z1 + 1.6 }, k = kerb(c);
      g.run('thorne2', THORNE[2].title, [
        { kind: 'goto', x: k.x + 26, z: k.z, label: `The door is at ${c.name}` },
        { kind: 'watch', ...door, near: 8, far: 30, sec: 40, label: 'Look at the door', hint: 'Stand still, and keep looking', onStart: () => g.after(26, () => { const f = g.person({ x: door.x, z: door.z + 0.6 }, 12, 'walk', { jacket: '#4a4438', pants: '#2a2824', hat: '#2a2620' }); cr.walk(f, g.stroll(c, 1), () => { f.mood = 'stroll'; f.t = 0; }, 1.6); w.say('The door', 'A man comes out. There is an envelope in his hand, and it is blue.'); }) },
        { kind: 'goto', ...kb, label: `Tell Thorne, ${back.name}` },
      ], {}, () => { if (!t.notes.includes('blue')) t.notes.push('blue'); this.finish('thorne', 2, THORNE[2].trust, THORNE[2].done); }, lose);
    } else {
      const c = placeFor(['station', 'market', 'museum', 'library'], p, 2, 110), k = { x: c.cx + 8, z: kerb(c).z - 3.5 }; let f: Fighter | null = null, she: Fighter | null = null;
      const tail: Step = { kind: 'tail', ...k, near: 7, far: 55, label: 'Follow the courier', who: null };
      g.run('thorne3', THORNE[3].title, [
        { kind: 'goto', x: k.x - 18, z: k.z, label: `He leaves from ${c.name}`, onDone: () => {
          f = g.person(k, 12, 'walk', { jacket: '#4a4438', pants: '#2a2824', hat: '#2a2620' }); tail.who = f;
          const path = g.stroll(c, 2), end = path[path.length - 1] ?? k; she = g.person({ x: end.x + 1.5, z: end.z }, 31, 'walk', { jacket: '#2f4a6a', pants: '#22262e' });
          cr.walk(f, path, () => { const a = f!, b = she!; w.say('A woman in a blue coat', 'She takes the envelope, and signs for it on her knee. With her left hand.'); cr.next(); this.gigs.after(5, () => { a.mood = b.mood = 'stroll'; a.t = b.t = 0; }); }, 2.1);
        } }, tail,
        { kind: 'goto', ...kb, label: `Tell Thorne what you saw, ${back.name}` },
      ], {}, () => { if (!t.notes.includes('left')) t.notes.push('left'); this.finish('thorne', 3, THORNE[3].trust, THORNE[3].done); }, lose);
    }
  }
  private tin(t: Thread): void {
    this.say('A tobacco tin', 'It weighs almost nothing. Something slides about in it when you tip it. There is a single hair laid across the join of the lid.', [
      { label: 'Put it in your pocket. Leave the lid alone.', pick: () => this.ui.showScene(null) },
      { label: 'Open it.', pick: () => { if (!t.notes.includes('looked')) t.notes.push('looked'); this.st.save(); this.say('A tobacco tin', 'A photograph. Two girls on a harbour wall, squinting at the sun, holding one ice cream between them. On the back, in pencil: "before".', [{ label: 'Shut it again.', pick: () => this.ui.showScene(null) }]); } },
    ]);
  }
  private files(): void {
    const t = this.st.under.agency.thread, ch = THORNE[4];
    if (nextJob('thorne', t) !== 4) return;
    const read = (): void => this.say('Three files', 'The ducks are being very interesting. Thorne has not turned round.', [
      ...SUSPECTS.map((s) => ({ label: `Read about ${s.name}.`, pick: () => this.say(s.name, s.text, [{ label: `Hand her ${s.name.split(' ')[0]}'s file.`, danger: true, pick: () => {
        if (!s.guilty) { trust(t, -5); this.st.save(); return this.say('Thorne', s.wrong, [{ label: 'Look again.', pick: read }]); }
        const a = this.st.under.agency;
        a.inside = true; a.eye = Math.min(a.eye, 10); a.hunt = 0;
        this.world.folk.drop('files');
        this.finish('thorne', 4, ch.trust, ch.done, [this.bye('The ninth floor.', () => { this.world.setGps({ x: PLATE.x, z: PLATE.z + 1.6, label: 'Weights and Measures' }); this.st.toast('Weights and Measures', `A green door with a brass plate, ${NINTH_ADDRESS}. You must have walked past it a hundred times.`, 'success'); })]);
      } }, { label: 'Put it back.', pick: read }], `<div class="un-gift">${s.job}</div>`) })),
      { label: 'What did I actually see?', pick: () => this.say('What you saw', `A man came out of a door with an envelope in his hand. ${t.notes.includes('blue') ? 'The envelope was blue.' : ''} He took it to a woman in the street. ${t.notes.includes('left') ? 'She signed for it with her left hand.' : ''}`, [{ label: 'The files.', pick: read }]) },
      this.bye('Not yet.'),
    ]);
    this.say('Thorne', ch.ask, [{ label: 'Pick up the files.', pick: read }, this.bye('Come back later.')]);
  }

  // ---------------------------------------------------------------- The journal

  /** What you know about the two of them. Never what they are for. */
  cards(): Card[] {
    const out: Card[] = [], w = this.st.under.wick, a = this.st.under.agency.thread, b = SITES.bank.front;
    if (!w.met && (w.hints || w.missed)) out.push({ title: 'The most robbed bank in the city', text: 'First Averon Bank, on Cedar Clock Square. The same polite old man, again and again, always in bank hours, always out by the side door. Everybody seems to think somebody helps him.', go: { x: b.x + 22, z: b.z + 8, label: 'Cedar Clock Square' } });
    if (w.met) out.push(finished('wick', w) ? { title: 'Wick', text: 'He robs one bank, for forty families and a pot of soup. He would put a hand in the fire for you.' } : { title: `Wick: ${w.call ? 'waiting for you' : 'he will ring'}`, text: `${trustWord(w.trust)}. ${w.step} of ${LAST.wick + 1} things done for him.${w.call ? '' : ' He is in no hurry. He never is.'}`, ...(w.call ? { go: this.spot('wick', w) } : {}) });
    if (!a.met && a.hints) out.push({ title: 'A telephone that rings', text: 'Four phone boxes in the city have been dead for eleven years. People say one of them still rings. There is one by the old plaza.', go: { x: BOXES[0].x, z: BOXES[0].z, label: 'The phone box by the plaza' } });
    if (a.met) out.push(finished('thorne', a) ? { title: 'Thorne', text: 'Works for an agency that does not exist, on a floor that is not there. So do you.', go: { x: PLATE.x, z: PLATE.z + 1.6, label: 'Weights and Measures' } } : { title: `Thorne: ${a.call ? 'your coin is warm' : 'your coin is cold'}`, text: `${trustWord(a.trust)}. ${a.step} of ${LAST.thorne + 1} things done for her.`, ...(a.call ? { go: this.spot('thorne', a) } : {}) });
    return out;
  }
  private spot(id: ThreadId, t: Thread): { x: number; z: number; label: string } { const m = meeting(id, t); return { x: m.x, z: m.z, label: id === 'wick' && t.step === 5 ? 'The lock-up' : `${LOOK[id].name} is waiting` }; }
}
