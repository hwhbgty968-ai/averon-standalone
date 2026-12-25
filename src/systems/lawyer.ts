// The person who does the work: who defends you, what they do between one date and the next, who they find, and how they play it on the day.
// Rules and their words. The prosecution's side of it is in trial.ts and trialLines.ts.
import { ANSWERS, promise, type Hearing, type Promise_, type Worry } from './custody';
import { claim, plain, type Fight } from './defence';
import { arguable, isKilling, type CaseFile } from './justice';
import { being } from './people';
import { ask, bruises, closing, monthsOf, object, past, pick, plead, press, pressOdds, sawStart, setTheory, trap, type Crack, type Docket, type Leg, type Point, type Witness } from './trial';
import { OBJECTIONS, type Closing2, type Kind, type Objection, type Theory } from './trialLines';

type Rnd = () => number;
const clamp = (v: number, a = 0, b = 100): number => Math.max(a, Math.min(b, v));

export type LawyerId = 'pell' | 'reyes' | 'crane';
export interface Lawyer { id: LawyerId; name: string; fee: number; /** 0 to 1: how often they get it right. */ skill: number; /** Witnesses they can turn up. */ finds: number; blurb: string; hello: string }
export const LAWYERS: Record<LawyerId, Lawyer> = {
  pell: { id: 'pell', name: 'Mr. Pell', fee: 0, skill: 0.52, finds: 1, blurb: 'The duty lawyer. Free, kind, and very tired. He has eleven other cases today.', hello: '"Pell. Duty lawyer. I have read your file. I have read some of your file." He has got egg on his tie. "Do not say anything. I will do the talking. That is the only rule."' },
  reyes: { id: 'reyes', name: 'Ms. Reyes', fee: 900, skill: 0.64, finds: 2, blurb: 'Quick, careful, and always on time. She finds people the police did not bother to look for.', hello: '"Reyes. From now on you say nothing to anybody unless I nod." She sits down between you and everybody else. "I will find the witnesses. I will ask the questions. You go home, and you stay out of trouble."' },
  crane: { id: 'crane', name: 'Sir Julian Crane', fee: 25_000, skill: 0.78, finds: 3, blurb: 'The best that money can buy. Prosecutors ask to be moved when they see his name on a list.', hello: '"Do sit down," says Sir Julian, to the policeman. Three assistants come in behind him, carrying boxes. "I do not lose very often. I find it upsets my dinner."' },
};
export const LAWYER_IDS = Object.keys(LAWYERS) as LawyerId[];
/** Cases from before you had a choice had Ms. Reyes, or nobody. */
export const lawyerOf = (d: Docket): Lawyer => LAWYERS[d.by ?? (d.lawyer ? 'reyes' : 'pell')];
export function take(d: Docket, id: LawyerId): void {
  if (LAWYERS[id].skill > lawyerOf(d).skill) d.guilt -= (LAWYERS[id].skill - lawyerOf(d).skill) * 4;
  d.by = id;
  d.lawyer = d.iv.lawyer = id !== 'pell';
}

// ---------- People on your side ----------
/** The fight it came out of, if saying "they started it" is worth saying out loud. */
export const selfDefence = (c: CaseFile, arrests = 0): Fight | null => (arguable(c) && claim(c.fight!, { arrests }) >= 28 ? c.fight! : null);
/** So plain that a good lawyer can have it stopped with one sheet of paper. */
export const droppable = (c: CaseFile, arrests = 0): boolean => arguable(c) && plain(c.fight!, claim(c.fight!, { arrests }));
/** No use to somebody who says that they were there, and had to. */
const ELSEWHERE: AllyKind[] = ['alibi', 'sight', 'memory', 'walls', 'bus', 'camera'];

export type AllyKind = 'start' | 'nurse' | 'before' | 'alibi' | 'sight' | 'friend' | 'worker' | 'memory' | 'walls' | 'doctor' | 'excop' | 'bus' | 'camera';
interface AllyDef {
  /** What the jury is told they are. */
  role: string; power: number; pose: Kind;
  when?: (c: CaseFile, d: Docket) => boolean;
  /** What your lawyer tells you when they turn up. */
  found: string[];
  /** The lawyer asks, they answer. */
  says: [q: string, a: string][][];
  good: [q: string, a: string][]; bad: [q: string, a: string][];
}
export const ALLIES: Record<AllyKind, AllyDef> = {
  start: {
    role: 'somebody who saw how it began', power: 11, pose: 'eye', when: (c) => { const f = selfDefence(c); return !!f && f.saw > 0 && f.first !== 'you'; },
    found: [`I have found somebody who was there before it started. The police only asked them how it finished.`, `There is a person who saw who swung first. They have been telling everybody at work, and now they are going to tell twelve strangers.`],
    says: [
      [[`Who started it?`, `"The other one did. They walked across the road to do it. You do not cross a road by accident."`], [`And what did my client do?`, `"Looked surprised. And then looked busy."`]],
      [[`When did you begin to watch?`, `"When the shouting started. So, before anybody had hit anybody."`], [`And who hit first?`, `The witness points at the photograph of the other one. "That one. I said so to the officer. He wrote down that I was wearing a hat."`]],
    ],
    good: [[`It was very quick, was it not? You could be mistaken.`, `"It was quick," says the witness. "It was not complicated."`], [`Have you ever met the defendant?`, `"No. I have seen them being hit. I would not call that meeting."`]],
    bad: [[`You had a drink in your hand, did you not?`, `"It was somebody else's drink," says the witness. It is not the help that it was meant to be.`], [`Which hand did they swing with?`, `The witness tries one hand, and then the other. "It was one of these," they say.`]],
  },
  nurse: {
    role: 'nurse', power: 7, pose: 'eye', when: (c) => (selfDefence(c)?.took ?? 0) >= 9,
    found: [`The nurse who cleaned you up has kept the photographs. They are not nice to look at. That is what they are for.`],
    says: [
      [[`What did you see when my client came in?`, `"Bruises up both arms. Here, and here. You get those from holding them up in front of your face."`], [`Is that what somebody looks like who started it?`, `"It is what somebody looks like who wanted it to stop."`]],
    ],
    good: [[`People get bruises from hitting things, too, do they not?`, `"On their hands," says the nurse. "Not on the back of their arms. Would you like me to show you?"`]],
    bad: [[`Did the defendant tell you how it happened?`, `"They told me that they had walked into a door," says the nurse. "People do say that." The prosecutor lets it hang there.`]],
  },
  before: {
    role: 'somebody the other one went for last year', power: 6, pose: 'eye', when: (c) => { const f = selfDefence(c); return !!f && (f.gang || f.hot || !!f.nabbed); },
    found: [`You are not the first. I have found the one before you. They have waited a long time for somebody to ring.`],
    says: [
      [[`How do you know the other person in this fight?`, `"I do not. I was waiting for a bus. That was all I had done."`], [`What happened?`, `"I still get the bus from a different stop," says the witness. Nobody in the jury is writing.`]],
    ],
    good: [[`So you have a reason to want them to look bad?`, `"They do not need my help," says the witness.`]],
    bad: [[`Did you report it?`, `"No," says the witness. "Not to anybody. Not until this month." The prosecutor says thank you, and means it.`]],
  },
  alibi: {
    role: 'waiter', power: 9, pose: 'eye', when: (_c, d) => !d.iv.confessed,
    found: [`I have found a waiter who says you were in his restaurant that night. He remembers the tip.`, `There is a man at the bowling alley who says he hired you some shoes at about the right time. He will swear to it.`],
    says: [
      [[`Where was my client at {hour}?`, `"At table six. Complaining about the soup."`], [`How do you remember it so well?`, `"It was very good soup. I was hurt."`]],
      [[`When did you last see my client that night?`, `"When I locked up. I had to ask three times. People get very attached to a corner table."`], [`And where is that from {place}?`, `"Two buses. I know, because I take them."`]],
    ],
    good: [[`You see a hundred customers a night, do you not?`, `"Yes, and one of them left me fifty dollars. I could draw you the note."`], [`How do you know that it was that night?`, `"It was my birthday. Nobody else remembered."`]],
    bad: [[`How much did the defendant's lawyer pay for your taxi today?`, `"I walked," says the witness, much too quickly. It is raining. The witness is dry.`], [`Is this your signature, on a time sheet that says you went home at six?`, `The witness looks at it for a long time. "It is a good copy of it," they say.`]],
  },
  sight: {
    role: 'passer-by', power: 9, pose: 'eye',
    found: [`Good news. There was somebody else on that street, and the police never took their number. They saw a different person.`, `A dog walker rang me. They saw the whole thing from the other side, and they do not think that it was you.`],
    says: [
      [[`Did you see the person who did it?`, `"I was as close to them as I am to you. They had a beard. A big one."`], [`Did you tell the police?`, `"That same night. They said they would ring me back." A look at the clock. "I am still waiting."`]],
      [[`What did you notice about the person who ran?`, `"They ran past my dog. My dog likes everybody. My dog did not like them."`], [`Do you see that person in this room?`, `A long, slow look at every face, and then at yours. "No. That one is much too short."`]],
    ],
    good: [[`It was a long way off, was it not?`, `"I have paced it out. It was six steps. I can do it again for you now, if you like."`], [`Beards can come off, can they not?`, `"Not at that speed," says the witness, and gets a laugh, and it is a kind one.`]],
    bad: [[`Were you wearing your glasses?`, `"I was holding them," says the witness, after a while. "They steam up."`], [`Have you ever asked the defendant for a job?`, `"It was only an email," says the witness. Your lawyer closes their eyes for a moment.`]],
  },
  friend: {
    role: 'an old friend of yours', power: 5, pose: 'eye',
    found: [`I have been on the phone to people who know you. One of them talks well, owns a tie, and actually likes you.`],
    says: [
      [[`How long have you known my client?`, `"Long enough to have lent them money. Long enough to have got it back."`], [`What are they like?`, `"They came out at three in the morning to fix my boiler. They made it worse. But they came."`]],
      [[`Have you ever seen my client hurt somebody?`, `"I have seen them say sorry to a chair."`], [`Why did you come here today?`, `"Because nobody else was going to say it. They are kind. They are an idiot, but they are kind."`]],
    ],
    good: [[`You would say anything for a friend, would you not?`, `"No," says your friend. "I would not even say I like their cooking."`]],
    bad: [[`How much money does the defendant owe you?`, `It is quite a lot. It is said out loud, with the cents.`], [`So the defendant never loses their temper?`, `"Only the once," says your friend. "With the boat." Nobody in the room had known about the boat.`]],
  },
  worker: {
    role: 'somebody who works for you', power: 5, pose: 'eye',
    found: [`Forty people who work for you have written letters. I am going to bring one of them. She is terrifying. The jury will love her.`],
    says: [
      [[`What is it like to work for my client?`, `"We get paid on Fridays. All of it. You would be amazed how rare that is."`], [`Has my client ever asked you to do something wrong?`, `"They asked me to come in on a Sunday, once. I said no. They said fair enough."`]],
    ],
    good: [[`You would lose your job if the defendant went to prison, would you not?`, `"I had three offers last month. I am here because it is true."`]],
    bad: [[`You are being paid for today, are you not?`, `"Only the hours," says the witness. It does not sound the way they wanted it to.`]],
  },
  memory: {
    role: 'professor of memory', power: 7, pose: 'lab', when: (c) => !!c.proof.witness,
    found: [`I have got the professor. She has shown eleven juries that people do not remember what they think they remember.`],
    says: [
      [[`Can a person be certain, and be wrong?`, `The professor shows the jury a short film of a man stealing a bag, then five photographs. Seven of the twelve pick the same one. "He is not any of them," she says.`], [`Why does that happen?`, `"Because a brain would sooner tell you a story than admit that it was looking at a bus."`]],
      [[`How good are we at faces we have seen once?`, `"Who served you your coffee this morning?" says the professor to the jury. "What colour were their eyes?" Twelve people think about it. You can see it land.`], [`Does being sure make somebody more likely to be right?`, `"No. It makes them more likely to be believed."`]],
    ],
    good: [[`You were not there that night, were you?`, `"No," says the professor. "And I am the only witness this week who knows it."`]],
    bad: [[`How many times have you done this for money?`, `"Sixty-one," says the professor. Somebody in the jury whistles, quietly.`]],
  },
  walls: {
    role: 'gun and bullet scientist', power: 7, pose: 'lab', when: (c) => !!c.proof.ballistics,
    found: [`I have had the bullet looked at by somebody who does not work for the police. She used the word "nonsense".`],
    says: [
      [[`Do you agree with the police laboratory?`, `"I agree that it is a bullet." She puts up a picture. "I have matched it to nine guns. One of them was in a museum."`], [`So could it have come from a different gun?`, `"It could have come from most of them."`]],
    ],
    good: [[`Your laboratory is much smaller than ours, is it not?`, `"Yes. We have to look at things properly."`]],
    bad: [[`But one of those nine guns was the defendant's?`, `"Well, yes," says the scientist. "Obviously that one as well."`]],
  },
  doctor: {
    role: 'doctor', power: 6, pose: 'lab', when: (c) => isKilling(c),
    found: [`A doctor has read the hospital notes. She says that the times do not fit, and she is very annoyed about it.`],
    says: [
      [[`When did this really happen?`, `"Two hours earlier than everybody keeps saying. A body is a kind of clock. Nobody asked me what time it said."`], [`How sure are you?`, `"I have done this four thousand times. The police wrote down the time that they arrived."`]],
    ],
    good: [[`The other doctor does not agree with you, does he?`, `"No. I taught him," says the doctor. "I shall be having a word."`]],
    bad: [[`"Two hours, give or take." Give or take how much?`, `"...Two hours," says the doctor.`]],
  },
  excop: {
    role: 'retired police sergeant', power: 6, pose: 'officer', when: (c) => !!(c.proof.prints || c.proof.officer || c.proof.phone),
    found: [`I have got a sergeant. Retired, thirty years. He read how they handled the evidence, and he had to go for a walk.`],
    says: [
      [[`How should this evidence have been kept?`, `"In a bag. With a label. In a locked room." He holds up a photograph. "That is a lunch box."`], [`Whose lunch box?`, `"There was a name on it. I would rather not say, he is sitting over there."`]],
    ],
    good: [[`You left the police on bad terms, did you not?`, `"They gave me a clock," says the sergeant. "It does not work either."`]],
    bad: [[`Did you ever do the same thing yourself, sergeant?`, `He is an honest man, so he thinks about it. "Everybody did," he says. It does not help you.`]],
  },
  bus: {
    role: 'night bus driver', power: 7, pose: 'eye', when: (c, d) => !d.iv.confessed && ((c.at?.hour ?? 22) > 18 || (c.at?.hour ?? 22) < 7),
    found: [`The number nine bus. The driver says you were on it, asleep, with your face on the window. It is not a proud story, but it is a good one.`],
    says: [
      [[`Where was my client when this happened?`, `"Asleep on my bus. Past the end of the line. I drove them all the way back again."`], [`Why did you not wake them up?`, `"They looked like they needed it," says the driver. The whole jury looks at you, and is a bit softer about it.`]],
    ],
    good: [[`All your passengers look the same at night, do they not?`, `"The others do not leave their shoe behind," says the driver. The driver has brought the shoe.`]],
    bad: [[`Does your bus not have a camera?`, `"It does," says the driver. "It shows the seat." It shows the seat. The seat is empty.`]],
  },
  camera: {
    role: 'shopkeeper with a camera of his own', power: 8, pose: 'eye', when: (c) => !!c.proof.cctv,
    found: [`There is a second camera. It is over a shop that sells fish. Nobody asked him for it, and it shows a person who is not you.`],
    says: [
      [[`What does your camera show?`, `"Mostly gulls. But at {hour}, that." It goes up on the screen. It is somebody running, and it is not your coat, and it is not your walk.`], [`Did the police ask you for this?`, `"They asked me for some haddock."`]],
    ],
    good: [[`Your camera's clock could be wrong, could it not?`, `"It is set by the tide," says the shopkeeper. Nobody can think of a question to ask after that.`]],
    bad: [[`Is that not the defendant, there, in the corner?`, `Everybody leans forward. "It could be a gull," says the shopkeeper, without much hope.`]],
  },
};

export interface Ally { id: AllyKind; seed: number; /** Which of the things they say. */ i: number; done?: boolean; ok?: boolean }
const usable = (d: Docket, c: CaseFile): AllyKind[] => (Object.keys(ALLIES) as AllyKind[]).filter((k) => (ALLIES[k].when?.(c, d) ?? true) && !(ELSEWHERE.includes(k) && selfDefence(c)) && !(d.mine ?? []).some((a) => a.id === k));
/** Somebody turns up who is prepared to stand in that box for you. A better lawyer finds a better somebody. */
export function find(d: Docket, c: CaseFile, mem: string[], rnd: Rnd = Math.random): Ally | null {
  const l = lawyerOf(d), can = usable(d, c);
  if (!can.length || (d.mine ?? []).length >= (d.minor ? 1 : l.finds)) return null;
  const fresh = can.filter((k) => !mem.includes(`ally:${k}`)), pool = (fresh.length > 1 ? fresh : can).sort((a, b) => ALLIES[b].power - ALLIES[a].power);
  const id = can.includes('start') && rnd() < 0.45 + l.skill * 0.5 ? 'start' : pool[Math.min(pool.length - 1, Math.floor(rnd() * pool.length * (1.25 - l.skill * 0.6)))];
  mem.push(`ally:${id}`);
  const saw = id === 'start' ? c.fight!.seen.find((n) => !d.list.some((w) => w.seed === n)) : undefined;
  const a: Ally = { id, seed: saw ?? 10_000 + Math.floor(rnd() * 180_000), i: pick(mem, `ally.${id}`, ALLIES[id].says, rnd) };
  (d.mine ??= []).push(a);
  return a;
}
export const allyName = (a: Ally): string => being(a.seed).name;
/** Nobody walks into court with nobody, unless there was nobody to find. */
export function ready(d: Docket, c: CaseFile, mem: string[], rnd: Rnd = Math.random): void { while (!d.minor && (d.mine ?? []).length < lawyerOf(d).finds && find(d, c, mem, rnd)); }
/** In the box for you: your lawyer first, and then the prosecutor has a go. */
export function speak(d: Docket, a: Ally, rnd: Rnd = Math.random, f?: Fight | null): { ok: boolean; line: [string, string] } {
  const def = ALLIES[a.id], ok = rnd() < 0.42 + lawyerOf(d).skill * 0.46, l = ok ? def.good : def.bad;
  a.done = true; a.ok = ok;
  if (ok && f && a.id === 'start') sawStart(d, f); else if (ok && f && a.id === 'nurse') bruises(d, f); else if (ok && f && a.id === 'before') past(d, f);
  else d.guilt += ok ? -def.power * 0.5 : def.power * 0.35; // juries know who called them
  d.trust = clamp(d.trust + (ok ? 4 : -4));
  return { ok, line: l[Math.floor(rnd() * l.length) % l.length] };
}

// ---------- The time in between ----------
/** Seconds of your life before the first day of the trial, and between one day and the next. */
export const GAP = { minor: 240, first: 480, killing: 600, saga: 180, between: 330 };
/** It goes faster inside, or it feels as if somebody ought to make it. */
export const INSIDE = 0.6;
export interface Task { at: number; kind: 'delay' | 'find' | 'notes' | 'motion' | 'offer' | 'bill' | 'chat'; text?: string }
export interface Wait { total: number; months: number; /** The day it started on. */ from: number; tasks: Task[]; legs: Leg[] }
export const CHATS = [
  `I had coffee with the prosecutor. She paid. That worries me.`, `Do not post anything. Do not wave at anybody. If you must buy a hat, buy a quiet one.`, `I walked the whole route last night, at the right time, in the right shoes. I have some questions for their witness.`,
  `The jury list came today. There are two librarians and a man who trains owls. I like owls.`, `I have read all nine boxes. I would like the last four days of my life back.`, `Somebody from the papers rang. I told them that you were asleep. Be asleep.`,
  `Detective Okafor smiled at me in the lift. I am going to read the file again.`, `Get a haircut before the trial. Not a new one. The same one, but shorter.`,
];
export const BILLS = [`The court has asked for some papers from your businesses. I have sent them all of them. In no order.`, `Your trial has been mentioned in parliament. They got your name wrong, which is the best thing that has happened this month.`];
export function gapFor(d: Docket, killing: boolean, out: boolean): number {
  const s = d.minor ? GAP.minor : d.sit ? GAP.between : (killing ? GAP.killing : GAP.first) + (d.saga ? GAP.saga : 0);
  return Math.round(s * (out ? 1 : INSIDE));
}
/** Everything your lawyer is going to get done before the next date, and when you will hear about it. */
export function plan(d: Docket, legs: Leg[], c: CaseFile, today: number, out: boolean, mem: string[], rnd: Rnd = Math.random): Wait {
  const l = lawyerOf(d), total = gapFor(d, isKilling(c), out), months = monthsOf(legs), todo: Omit<Task, 'at'>[] = [];
  if (!d.minor && !d.prep.investigator && rnd() < 0.25 + l.skill * 0.8) todo.push({ kind: 'notes' });
  if (!d.minor && !d.prep.motion && rnd() < 0.2 + l.skill * 0.7) todo.push({ kind: 'motion' });
  const want = d.minor ? 1 : l.finds - (d.mine ?? []).length;
  for (let i = 0; i < want; i++) todo.push({ kind: 'find' });
  if (!d.minor && !d.offer && rnd() < 0.55) todo.push({ kind: 'offer' });
  todo.push({ kind: 'chat', text: CHATS[pick(mem, 'chat', CHATS, rnd)] });
  if (!d.minor && rnd() < 0.4) todo.push({ kind: 'bill', text: BILLS[pick(mem, 'bill', BILLS, rnd)] });
  // Bad news about the date comes in the order it happened. Everything else comes when it is done
  for (let i = todo.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [todo[i], todo[j]] = [todo[j], todo[i]]; }
  const tasks: Task[] = todo.map((t, i) => ({ ...t, at: Math.round(total * (0.08 + ((i + 0.5) / todo.length) * 0.62)) }));
  let m = 0;
  legs.forEach((g, i) => { if (i < legs.length - 1) { m += g.m; tasks.push({ kind: 'delay', text: g.text, at: Math.round(total * Math.min(0.7, m / Math.max(1, months))) }); } });
  return { total, months, from: today, tasks: tasks.sort((a, b) => a.at - b.at), legs };
}
/** What has happened by now. `left` is what the clock says until the next date. */
export function due(w: Wait, left: number): Task[] {
  const gone = w.total - left, out: Task[] = [];
  while (w.tasks.length && w.tasks[0].at <= gone) out.push(w.tasks.shift()!);
  return out;
}
/** Which day of the calendar it ought to be. A whole year can go by while you are waiting, a month at a time. */
export const dayAt = (w: Wait, left: number): number => w.from + Math.floor((w.months * clamp(w.total - left, 0, w.total)) / Math.max(1, w.total));

// ---------- Speaking for you at the bail hearing ----------
export const SAID_VOWS: Record<Promise_, string> = {
  ties: `My client has a home here, and a payroll, and people who depend on both. Take the passport.`, curfew: `My client will wear a tag, and be indoors from eleven until five.`, unarmed: `My client will not carry a weapon. Search them on the way out, if it helps.`,
  honest: `Mistakes have been made before, and paid for. I am asking the court to look at today.`, away: `My client will not go near a single one of the witnesses. I will see to that myself.`, insist: `This is a waste of everybody's time.`,
};
export interface Turn { worry: Worry; vow: Promise_; back: 'good' | 'fine' | 'bad' }
export function pleadBail(d: Docket, h: Hearing, rnd: Rnd = Math.random): Turn[] {
  const l = lawyerOf(d), out: Turn[] = [];
  for (const worry of h.worries) {
    const right = rnd() < 0.5 + l.skill * 0.5, vow: Promise_ = right ? ANSWERS[worry] : !h.curfew ? 'curfew' : !h.unarmed ? 'unarmed' : 'ties';
    out.push({ worry, vow, back: promise(h, worry, vow) });
  }
  return out;
}

// ---------- On the day ----------
/** Keep them, or send them home. A good lawyer can read a face; a tired one is guessing. */
export const keeps = (d: Docket, lean: number, left: number, rnd: Rnd = Math.random): boolean => !left || (rnd() < 0.5 + lawyerOf(d).skill * 0.5 ? lean >= 0 : rnd() < 0.6);
/** The prosecution has had all this time to get ready as well. */
const READY = 15;
export function theoryFor(d: Docket, f: Fight | null = null, arrests = 0): Theory {
  d.guilt += READY;
  if (f) { plead(d, f, arrests); return 'defence'; }
  const t: Theory = d.iv.confessed ? 'reason' : d.iv.evidence > 78 ? 'reason' : d.iv.evidence < 55 && !(d.mine ?? []).some((a) => a.id === 'sight' || a.id === 'alibi' || a.id === 'bus') ? 'doubt' : 'other';
  setTheory(d, t);
  return t;
}
/** Up, or not. The odd one gets through, and now and then somebody objects to nothing at all. */
export function rise(d: Docket, w: Witness, rnd: Rnd = Math.random): { o: Objection | null; r: ReturnType<typeof object> } {
  const s = lawyerOf(d).skill, all = Object.keys(OBJECTIONS) as Objection[];
  const o = w.slip ? (rnd() < 0.3 + s * 0.65 ? w.slip[0] : null) : rnd() < 0.12 - s * 0.1 ? all[Math.floor(rnd() * all.length) % all.length] : null;
  return { o, r: object(d, w, o) };
}
export interface Cross { asked: { p: Point; hit: boolean }[]; trapped: boolean; press?: { won: Crack | null } }
/** Your lawyer asks. Knowing where the holes are helps, and so does being good at it. */
export function cross(d: Docket, w: Witness, rnd: Rnd = Math.random): Cross {
  const l = lawyerOf(d), out: Cross = { asked: [], trapped: false }, knows = Math.min(0.95, l.skill + (d.prep.investigator ? 0.12 : 0));
  if (w.gone) return out;
  for (let n = 2; n > 0; n--) {
    const weak = w.pts.filter((p) => p.weak && !p.asked), sound = w.pts.filter((p) => !p.weak && !p.asked);
    if (!weak.length && (rnd() < knows || !sound.length)) break; // knows when to sit down
    if (!out.trapped && rnd() < 0.14 - l.skill * 0.14) { trap(d); out.trapped = true; continue; }
    const p = weak.length && (rnd() < knows || !sound.length) ? weak[0] : sound[0];
    out.asked.push({ p, hit: ask(d, w, p) === 'hit' });
  }
  if (w.hits && pressOdds(w) > 0.78 - l.skill * 0.12) out.press = { won: press(d, w, rnd) };
  return out;
}
/** Whether they want you up there. Usually, no. */
export const advises = (d: Docket): boolean => d.trust >= 66 && !d.iv.caught && !d.iv.confessed;
export function lastWord(d: Docket): { k: Closing2; ok: boolean } {
  const hits = d.list.reduce((n, w) => n + w.hits, 0), k: Closing2 = d.theory === 'defence' ? ((d.claim ?? 0) >= 25 ? 'fear' : hits >= 5 ? 'gaps' : 'heart') : d.theory === 'reason' && d.iv.confessed ? 'sorry' : hits >= 5 ? 'gaps' : d.trust >= 58 && !d.iv.confessed ? 'innocent' : d.trust >= 55 ? 'heart' : 'gaps';
  return { k, ok: closing(d, k) };
}
export const pleaFor = (d: Docket, firms: number): keyof typeof MERCY => (lawyerOf(d).skill > 0.6 && d.trust >= 50 ? 'sorry' : firms ? 'work' : 'hard');

// ---------- What it sounds like ----------
export const OPENED: Record<Theory, string[]> = {
  defence: [`"They will tell you what my client did," says {law}. "I am going to ask every one of them about the ten seconds before that. Listen for the ten seconds."`, `"My client did not go looking for this," says {law}. "It came across the road, and it was swinging. The question is what you would have done. You have all day to answer it. My client had one second."`],
  other: [`"Somebody did this," says {law}. "It was not the person in that chair. Watch the witnesses, and ask yourselves what they could really see."`, `{Law} walks all the way along the jury before saying anything. "You are going to hear from people who are sure. I would like you to notice how many of them are right."`],
  doubt: [`"I do not have to tell you who did it," says {law}. "I do not have to tell you anything. They have to prove it, and I do not think that they can."`, `{Law} holds up the prosecution's file, and then lets go of it. It lands. "It is heavy," says {law}. "That is not the same thing as being true."`],
  reason: [`"We will not waste your time by pretending," says {law}. "Something terrible happened. But it was not the thing on that piece of paper, and the difference matters."`],
};
export const CLOSED: Record<Closing2, [well: string, badly: string]> = {
  fear: [`"It is noisy, and somebody you have never met is coming at you," says {law}. "You have got one second. What would you have done?" Nobody answers, because nobody is supposed to. You can hear all twelve of them thinking about it.`, `"What would you have done?" asks {law}. You can see one or two of them deciding that they would have done something else.`],
  gaps: [`{Law} takes them through it: every "maybe", every "about", every drawer that was not locked. It takes an hour. Two of the jury have stopped writing, and are just nodding.`, `{Law} goes through the holes, one by one. There are not as many of them as there were in the car on the way here.`],
  heart: [`{Law} puts the notes down, and just talks to them. You can see which of them look back at you. It is more than you thought.`, `{Law} puts the notes down, and just talks to them. One of them looks at the clock.`],
  innocent: [`"My client did not do this," says {law}, and does not say much else, and does not have to. It is very quiet.`, `"My client did not do this," says {law}. Somebody in the front row breathes out through their nose.`],
  sorry: [`{Law} turns round, and says it to the family and not to the jury. The judge puts down the pen to listen.`, `{Law} turns round, and says it to the family. They look at the floor.`],
};
export const MERCY: Record<'sorry' | 'work' | 'hard', { k: number; says: string }> = {
  sorry: { k: 0.84, says: `{Law} nods at you, and you stand up and say that you are sorry. It is a short speech. You do not look up until the end of it. "Thank you," says the judge.` },
  work: { k: 0.88, says: `{Law} hands up forty letters from people who work for you. One of them is in crayon. The judge reads that one twice.` },
  hard: { k: 0.9, says: `{Law} tells the judge about the life that you came from. You had not planned for anybody to know most of it. The stenographer stops typing for a moment, and then has to catch up.` },
};
/** At the police station, when it is as plain as that. */
export const STOPPED = [`{Law} puts one sheet of paper on the table, and turns it round. "This is {who}, who saw all of it. They hit my client. My client stopped them. Would you like to read it out in front of a judge, or shall I?" The detective reads it, and shuts the file.`, `"Before you start," says {law}, "I have been on the phone to {who}, who you have also been on the phone to." It goes quiet. "So we both know who hit first. We are going home."`];
export const ASIDES = {
  won: [`{Law} sits down and writes one word on a pad, and turns it so that you can see. It says "Good".`, `{Law} does not smile. {Law} straightens a pen. You are starting to learn what that means.`, `"Better than I hoped," says {law}, without moving their lips.`, `{Law} sits down, very slowly, so that everybody has time to notice.`],
  some: [`"Some of that landed," says {law} quietly. "Not all of it."`, `{Law} sits back down and crosses out half a page.`, `"I have had worse mornings," says {law}.`],
  lost: [`"That one hurt," says {law}, looking straight ahead. "Do not look like it hurt."`, `{Law} sits down, and drinks a whole glass of water.`, `"Never mind," says {law}. It is not a very good sign when they say that.`],
};
export const STAY_DOWN = [`"You are not going up there," says {law}. "They do not have to like you. They only have to not be sure. If you go up, she gets to ask you things."`, `"You sit there, and you look like somebody who is listening," says {law}. "Every innocent person I ever put on the stand came down looking guilty."`];
export const GET_UP = `"I do not often say this," says {law}. "They like you. I can see it. If you want to go up there and tell them yourself, I will not stop you."`;
export const voiced = (t: string, l: Lawyer): string => t.replace(/\{law\}/g, l.name).replace(/\{Law\}/g, l.name);
