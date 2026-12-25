// Two closed doors, and the people who can open them. One goes down, to the city under the city. The other
// belongs to an office that will tell you, quite sincerely, that it does not exist. Neither is ever explained to
// you: somebody needs help in the street, and what you do about it decides the rest. Rules and words only.

import { CITY_CELLS, type ArchId, type Cell } from './cityPlan';
import { kerb, type Pt } from './crime';
import { SITES } from './heist';

export type ThreadId = 'wick' | 'thorne';
export interface Thread {
  /** You helped, and they know your face. */
  met: boolean;
  /** Which piece of work is next. */
  step: number;
  /** 0..100. What you do with other people's money and other people's fear. */
  trust: number;
  /** Seconds until something happens: the next chance to meet, or the next call. */
  rest: number;
  /** How many hints have gone by. */
  hints: number;
  /** Chances you let go past. */
  missed: number;
  /** They have rung, and are waiting somewhere. */
  call: boolean;
  /** Small jobs done while they made up their mind. */
  errands: number;
  /** Things you learned on the way that matter later. */
  notes: string[];
  /** Seconds you have been about without meeting them. */
  age?: number;
}
export const newThread = (rest: number): Thread => ({ met: false, step: 0, trust: 0, rest, hints: 0, missed: 0, call: false, errands: 0, notes: [] });

/** What each piece of work needs them to think of you before they ask. */
export const NEED: Record<ThreadId, number[]> = { wick: [0, 0, 12, 28, 44, 60], thorne: [0, 0, 12, 28, 44] };
export const LAST: Record<ThreadId, number> = { wick: 5, thorne: 4 };
export const FIRST_REST = { wick: 150, thorne: 420 };
/** How long before the same chance comes round again. */
export const AGAIN = { left: 260, told: 420, failed: 90, between: 70 };

export const trustWord = (v: number): string => (v < 12 ? 'Does not know what to make of you' : v < 28 ? 'Thinks you might do' : v < 44 ? 'Has started telling you things' : v < 60 ? 'Trusts you with most of it' : 'Would put a hand in the fire for you');
export function trust(t: Thread, by: number): void { t.trust = Math.max(-20, Math.min(100, t.trust + by)); }
export const finished = (id: ThreadId, t: Thread): boolean => t.met && t.step > LAST[id];
/** The next thing they would ask for, or a small errand if they are not sure of you yet. */
export const nextJob = (id: ThreadId, t: Thread): number | 'errand' | null => (!t.met || finished(id, t) ? null : t.trust < NEED[id][t.step] ? 'errand' : t.step);

/** Once a second. `free` is whether you are somewhere a phone would be welcome. */
export function tickThread(id: ThreadId, t: Thread, free: boolean): 'hint' | 'call' | null {
  if (finished(id, t)) return null;
  if (t.rest > 0) t.rest--;
  if (!t.met) {
    if (free) t.age = (t.age ?? 0) + 1;
    if (free && t.age! >= (HINTS[id][t.hints]?.at ?? Infinity)) { t.hints++; return 'hint'; }
    return null;
  }
  if (!t.call && t.rest <= 0 && free) { t.call = true; return 'call'; }
  return null;
}
/** That piece of work is behind you. */
export function did(t: Thread, by: number): void {
  trust(t, by);
  t.step++;
  t.call = false; t.rest = AGAIN.between;
}
export function errandDone(t: Thread): void { trust(t, 14); t.errands++; t.call = false; t.rest = AGAIN.between; }
export function botched(t: Thread): void { trust(t, -4); t.call = false; t.rest = AGAIN.failed; }

// ---------------------------------------------------------------- What goes round the city before you meet them

export interface Hint { at: number; kind: 'news' | 'talk'; who: string; text: string }
export const HINTS: Record<ThreadId, Hint[]> = {
  wick: [
    { at: 60, kind: 'news', who: 'First Averon Bank robbed for the tenth time', text: 'Police say it is the same man. He queued. Staff on Cedar Clock Square describe him as "very polite", and say he always leaves on foot, by the side door.' },
    { at: 200, kind: 'talk', who: 'Two people at a bus stop', text: '"Ten times. The same bank. You would think he would try another one." "Maybe it is not about the money." "It is a BANK, Brian."' },
    { at: 420, kind: 'news', who: 'Bank on Cedar Clock Square fits louder bell', text: 'It should now be heard "from the next street", said the bank. Detectives admit the man seems to get lost each time, and is helped by "somebody who happened to be passing".' },
    { at: 760, kind: 'talk', who: 'Somebody on a phone', text: '"No, Cedar Clock Square. Every few days, in bank hours. If you see an old boy with a canvas bag, be NICE to him. That is all I am saying."' },
  ],
  thorne: [
    { at: 330, kind: 'news', who: 'Phone boxes to be removed, again', text: 'The council says every phone box in the city was disconnected eleven years ago. Residents near the old plaza say one of them still rings.' },
    { at: 700, kind: 'talk', who: 'A street sweeper', text: '"I answered it once. A woman told me the time, my name, and what I had in my left pocket. I do not sweep that side now."' },
    { at: 1100, kind: 'news', who: 'Ministry denies existence of agency nobody had mentioned', text: 'A statement said there is "no Global Secret Agency", and that it "has never been interested in telephone boxes". No question had been asked.' },
  ],
};

// ---------------------------------------------------------------- Where things happen

const FROM: Pt = { x: SITES.bank.front.x, z: SITES.bank.front.z };
const far = (c: Cell, p: Pt): number => Math.hypot(c.cx - p.x, c.cz - p.z);
/** The n-th nearest block of these kinds. The same answer every time, so a meeting stays where it was after a reload. */
export function placeFor(kinds: ArchId[], from: Pt, n: number, min = 120): Cell {
  const l = CITY_CELLS.filter((c) => kinds.includes(c.arch) && far(c, from) >= min).sort((a, b) => far(a, from) - far(b, from));
  return l[n % Math.max(1, Math.min(l.length, 9))];
}
export const LOCKUP: Cell = placeFor(['warehouses', 'containers', 'factory', 'power'], FROM, 0, 160);
/** A low brick lock-up at the side of it, with the shutter half up. */
export const SHED: Pt = { x: LOCKUP.cx + 3, z: LOCKUP.z1 + 2.7 };
/** Where they wait for you, before each piece of work. */
export function meeting(id: ThreadId, t: Thread): Pt & { name: string } {
  const n = t.step + t.errands;
  if (id === 'wick') { const c = t.step === 5 ? LOCKUP : placeFor(['lake', 'forest', 'church', 'market', 'station'], FROM, n, 100); return t.step === 5 ? { ...SHED, name: 'The lock-up' } : { x: c.cx + 9, z: kerb(c).z - 3.5, name: c.name }; }
  const c = placeFor(['library', 'opera', 'museum', 'clock', 'station', 'observatory'], { x: 0, z: -300 }, n + 1, 60);
  return { x: c.cx - 11, z: kerb(c).z - 3.5, name: c.name };
}
/** Telephone boxes nobody has connected to anything. */
export const BOXES: (Pt & { yaw: number })[] = [
  { x: -34, z: -12.9, yaw: 0 }, { x: -118, z: 24.4, yaw: 0 },
  (() => { const c = placeFor(['station'], { x: 112, z: -9 }, 0, 0); return { x: c.cx - 22, z: c.z1 + 1.6, yaw: 0 }; })(),
  (() => { const c = placeFor(['opera'], { x: -93, z: -368 }, 0, 0); return { x: c.cx + 24, z: c.z1 + 1.6, yaw: 0 }; })(),
];
export const nearBox = (x: number, z: number, r: number): (Pt & { yaw: number }) | null => BOXES.find((b) => Math.hypot(b.x - x, b.z - z) < r) ?? null;

// ---------------------------------------------------------------- Wick

export interface Chapter { title: string; call: string; ask: string; plan: string; done: string; pay: number; trust: number }
export const WICK: Chapter[] = [
  { title: 'Which way are you going?', call: '', ask: '', plan: '', pay: 0, trust: 16,
    done: 'He sits down on an upturned crate and gets his breath back in stages. "Wick," he says. "It is not a name. It is what is left when the rest has burned down." He puts the bag on the floor between you, open, as if it were a sandwich he was willing to share. "I rob one bank. The same bank. That was eleven."' },
  { title: 'The other bag', call: 'There were two bags. I am rather embarrassed about the second one.', pay: 0, trust: 18,
    ask: '"I put it down for one moment, behind a skip, because there was a policeman and I wanted both hands for looking innocent." He studies his shoes. "I would go myself. But my drawing is up in the window of every shop on that street. It is a very good drawing."',
    plan: 'Fetch it, and bring it to the lock-up. He does not say how much is in it.',
    done: 'He does not open it. He holds it for a moment, the way a grocer holds a melon.' },
  { title: 'Window four', call: 'Somebody at the bank can draw. Could you come and be sensible with me?', pay: 0, trust: 0,
    ask: '"Her name is Bea. Window four. She was very calm. I said sorry and she said no, you are fine. And then she gave the police my whole FACE, from memory, with the ears right." He turns his hat round in his hands. "I do not want her troubled. I want her to be less good at drawing."',
    plan: 'Go and speak to Bea. How you do it is up to you, and he will hear about it.',
    done: '' },
  { title: 'Three doors', call: 'Do you have a car? A dull one. I have three calls to make and they are all by hand.', pay: 900, trust: 18,
    ask: '"Three doors. I am a minute at each. You stay in the car, you keep it running, and you drive as if your mother were asleep in the back." He shows you the bag. It is full of envelopes, and every envelope has a first name on it.',
    plan: 'Drive him to three doors. No police, no noise, and the evening is not long.',
    done: '"You did not ask what was in the envelopes," says Wick. "People always ask by the second door." He looks at the empty bag. "There is a pot. It has been on for ninety years. It takes a great deal of soup to keep a city that nobody admits is there. I do the shopping."' },
  { title: 'Grey shoes', call: 'I am being followed by somebody who is not a policeman. I would like a second opinion.', pay: 700, trust: 18,
    ask: '"Police look at you. This one looks at where you have just been. Nine days. Always the grey shoes." He is not sorry about anything, today. It makes him look older. "I am going to go for a walk. When I have gone, they will go somewhere too. I should like to know where."',
    plan: 'Follow the person in the grey shoes. Not too close, and do not lose them.',
    done: '"A black car with no number." Wick shuts his eyes. "Then it is them. The Global Secret Agency. The GSA. There is no such thing, they will tell you so themselves. The police want to arrest you. Those people want to have always known where you were." He takes your arm, which he has not done before. "They will have seen you too. I am sorry. I mean that one."' },
  { title: 'Sold', call: 'This is not Wick. We have him, and his umbrella. He says you will not come. We said we would ask.', pay: 0, trust: 30,
    ask: 'There is nobody at the lock-up. The door is open, and there is one brown shoe in the middle of the floor, on its side. On the wall somebody has chalked the name of a yard.',
    plan: 'Get him back, and get him home. He has never told you where home is.',
    done: '"Somebody at our own table sold me," says Wick. He has one shoe on and he is holding the other. "I shall be polite about it. Not today." You are standing in front of a steel door you must have walked past a hundred times. There is a small red lamp over it. "They will ask you one thing. Do not tell them you have money. Everybody tells them they have money." He puts his hand flat on the door, as if it were a horse. "I have told them about you since the first day. Go on. Knock."' },
];
/** What he says when you ask him about it, after the first time. You will want to have asked. */
export const WHY = '"My wife kept a bakery on the old quay. The bank called the loan in, the week after the flood wall went up, and sold the street to the man who built the wall. Forty families. It is all still in there, you know. It is the same money. I have just been taking it out again, a bag at a time." He considers this. "I am about a third of the way."';
export const BEA = {
  text: 'Bea has a cardigan, a cat, and a pencil behind her ear. There are drawings all the way up the stairs. "You are not from the police," she says. "They do not wipe their feet." She does not shut the door, but she does not open it any further.',
  nice: '"I do not want trouble for him. He held the door for me, on the way out. With the alarm going." She looks at the cat. "But I am three months behind, and there is a reward."',
  truth: 'You tell her about the bakery, and the street, and the forty families. She listens to all of it. Then she goes and gets the drawing. "I work there nine hours a day," says Bea. "Nobody ever told me whose it was." She gives it to you rolled up, with a ribbon. "He can keep it. It is his good side."',
  scare: 'You say it quietly, which is worse. She nods a great many times. The cat has gone under something. By the time you reach the street, she has rung the police and told them she made it all up.',
};

// ---------------------------------------------------------------- Thorne

export const THORNE: Chapter[] = [
  { title: 'Wrong number', call: '', ask: '', plan: '', pay: 0, trust: 16,
    done: '"There is no such thing as the Global Secret Agency," she says, bleeding tidily on to a handkerchief. "You would not believe how much work that is." She has a grey coat, one glove, and a look that has already been through your pockets. "Thorne. You came because a telephone told you to. Either you are very stupid or I have been looking for you for some time." She puts a coin in your hand. It is the wrong weight.' },
  { title: 'The tin', call: 'Your coin will be warm. That means I would like a word.', pay: 800, trust: 16,
    ask: '"There is a tobacco tin taped under a ledge. I want it. I cannot fetch it, because I am being watched by people I trained." She does not look round. "You will be followed. You will not run, because people who run have something. You will simply not be where they expected."',
    plan: 'Collect the tin and bring it to the flat. No police, and be quick.',
    done: '' },
  { title: 'A dull forty seconds', call: 'Bring a coat. We are going to look at a door.', pay: 900, trust: 18,
    ask: '"Ninety per cent of this work is looking at a door. The other ten is wishing you were still looking at the door." She gives you an address. "Somebody inside my office is selling it, a page at a time. The buyer comes out of there. I want to know what is in his hand."',
    plan: 'Find somewhere you can see the door from, stand still, and keep looking. Not too close.',
    done: '"A blue envelope," says Thorne. "Good. Only one of our floors has blue envelopes." It is the first time she has looked pleased. It lasts about as long as you would expect.' },
  { title: 'The long way home', call: 'He is on the move, and he has seen my face. He has not seen yours.', pay: 1100, trust: 18,
    ask: '"The courier. Watch his hands, not his face. Faces are what they practise." She buttons the one glove. "He will meet somebody. I do not need you to stop them. I need you to be a person walking home."',
    plan: 'Follow the courier to whoever he is meeting. Do not crowd him.',
    done: '"She signed for it," you tell her. "With her left hand." Thorne stops writing. "Say that again," she says, and then, quite quietly, "I had hoped it would be somebody I disliked."' },
  { title: 'Three people I would trust with my life', call: 'I know who I think it is. I would like to know who you think it is.', pay: 2500, trust: 30,
    ask: 'Three files on a park bench, held down with a stone. "One of these has sold eleven of my people. You have seen what I have seen. I am going to look at the ducks. When I turn round, hand me one."',
    plan: '', done: '"Yes," says Thorne. She holds the file for a while. "Yes. I was rather hoping you would argue." Then she gives you an address, a floor number, and the other glove. "Weights and Measures. Use the lift. It has eight buttons. Press nothing, and wait."' },
];
export interface Suspect { id: string; name: string; job: string; text: string; guilty?: boolean; wrong: string }
/** The answer was in what you watched: a blue envelope, a left hand, a woman. */
export const SUSPECTS: Suspect[] = [
  { id: 'aldous', name: 'Aldous Finch', job: 'Records, seventh floor', text: 'Twenty-six years. Files everything in blue envelopes, because he bought nine thousand of them. Left-handed. Has not left the building since spring.', wrong: '"Aldous sleeps under his desk," says Thorne. "You watched somebody walk down a street. And you said SHE."' },
  { id: 'mercy', name: 'Mercy Vane', job: 'Records, seventh floor', text: 'Nine years. Does the evening post run, on her own, and offered to. Writes a beautiful hand. In the staff photograph the pen is in her left.', guilty: true, wrong: '' },
  { id: 'ilse', name: 'Ilse Brandt', job: 'Doors, second floor', text: 'Fourteen years. Travels a great deal, spends more than she earns, lies about both. Shakes hands, and shoots, with the right.', wrong: '"Ilse is having an affair with a dentist," says Thorne. "We all know. The second floor uses white envelopes, and she could not sign her name with her left hand if you paid her."' },
];

/** Something small, while they decide about you. */
export const ERRAND: Record<ThreadId, { title: string; text: string; from: string; to: string; done: string }> = {
  wick: { title: 'Something small', text: '"It is only onions," says Wick. "Forty kilos of onions. The man who sells them does not like stairs, and the people who want them do not like being seen buying forty kilos of onions."', from: 'Collect the onions', to: 'Leave them where he said', done: '"You smell of onions," says Wick, with real warmth. "So does everybody I like."' },
  thorne: { title: 'A newspaper', text: '"Buy a newspaper. Leave it somewhere else." Thorne does not explain. "If I told you what it was for, you would do it differently."', from: 'Buy the newspaper', to: 'Leave it on the wall', done: '"You folded it the way I asked," says Thorne. "You would be surprised."' },
};
export const HOME_DOOR = 'steel';
