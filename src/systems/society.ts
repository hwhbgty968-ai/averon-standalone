// The people under the city: how they find you, where their doors are, and what they can do.

import { undercroftDoor, type CrimeSave } from './crime';
import { METRO } from './services';

/** What they need to have heard about you. Nobody in the game ever lists these. */
export const EARN = { jobs: 5, stars: 3, fenced: 8_000, rep: 45, whispers: 3 };
/** Everything is in place: they would open the door if you knocked. */
export const ready = (c: CrimeSave): boolean =>
  c.jobs >= EARN.jobs && c.bestStars >= EARN.stars && c.fenced >= EARN.fenced && c.rep >= EARN.rep && c.whispers.length >= EARN.whispers;

const steel = undercroftDoor();
export interface Way { id: string; name: string; x: number; z: number; look: 'none' | 'hut' | 'grate' | 'pump'; found: string }
/** Ways in and out. Each has a small red lamp, and each has to be found. */
export const WAYS: Way[] = [
  { id: 'steel', name: 'The steel door', x: steel.x, z: steel.z, look: 'none', found: 'The front door, if they have one.' },
  { id: 'cellar', name: 'The third step', x: -25, z: 26, look: 'none', found: 'Behind the bar at The Gilded Lion there is a hatch. Marco finds something to polish.' },
  { id: 'metro', name: 'Platform nought', x: METRO[1].x + 9, z: METRO[1].z + 2, look: 'hut', found: 'A maintenance hut that has never been maintained.' },
  { id: 'port', name: 'The pump house', x: 196, z: 204, look: 'pump', found: 'It has not pumped anything since the Flood.' },
  { id: 'grate', name: 'Ropewalk grate', x: 50.2, z: 97, look: 'grate', found: 'Warm air comes up through it, and it smells of onions.' },
];
export const wayOf = (id: string): Way => WAYS.find((w) => w.id === id) ?? WAYS[0];

export const TIERS: [at: number, name: string, means: string][] = [
  [0, 'Guest', 'You may eat. That is all, and it is a lot.'],
  [20, 'Fed', 'They answer when you ask a small favour.'],
  [50, 'Known', 'Your operations draw a quarter less attention. The infirmary is free. If you are ever locked up, they will hear about it.'],
  [100, 'Seated', 'You have a chair at the Long Table. Raids are announced before they happen.'],
  [180, 'Keeper of the Pot', 'The whole city eats where you say. Every business you own is 8% busier.'],
];
export const tier = (standing: number): number => TIERS.reduce((a, t, i) => (standing >= t[0] ? i : a), 0);

export type InfluenceId = 'blind' | 'custom' | 'tip' | 'judge' | 'peace' | 'file' | 'votes' | 'debt';
export interface Influence { id: InfluenceId; name: string; text: string; cost: number; tier: number; sec: number; rest: number }
export const INFLUENCE: Influence[] = [
  { id: 'blind', name: 'Somebody else\'s street', text: 'For six minutes the police look for you half as hard, and nobody notices your operations.', cost: 8, tier: 0, sec: 360, rest: 600 },
  { id: 'custom', name: 'Send them your way', text: 'For six minutes your businesses are 30% busier. Nobody can say who recommended you.', cost: 10, tier: 1, sec: 360, rest: 600 },
  { id: 'tip', name: 'What the cleaners read', text: 'A company\'s news, before the company has it. The share price moves within minutes.', cost: 10, tier: 1, sec: 0, rest: 420 },
  { id: 'judge', name: 'A word with the judge', text: 'Your next sentence is cut in half.', cost: 14, tier: 1, sec: 0, rest: 300 },
  { id: 'peace', name: 'Call off the dogs', text: 'For ten minutes no rival, inspector or thief troubles your operations.', cost: 10, tier: 1, sec: 600, rest: 900 },
  { id: 'file', name: 'Lose a file', text: 'The detectives open the drawer, and the drawer is empty. All evidence against you is gone.', cost: 20, tier: 2, sec: 0, rest: 600 },
  { id: 'votes', name: 'The quiet vote', text: 'During a campaign, a great many people who never vote decide to. For you.', cost: 22, tier: 2, sec: 0, rest: 600 },
  { id: 'debt', name: 'Settle a debt', text: 'Whatever you owe the Varelas, you no longer owe.', cost: 28, tier: 3, sec: 0, rest: 600 },
];

/** Gifts to the pot: money, what it is worth to them, and how long before they would take another. */
export const POT = [{ cost: 500, gain: 2 }, { cost: 3_000, gain: 8 }, { cost: 12_000, gain: 22 }];
export const POT_REST = 240;
export const DEBT = 9_000, DEBT_SEC = 900;

/** What there is to know. Each piece is told once, by one person, when they think you are ready. */
export interface Tale { id: string; who: string; tier: number; title: string; text: string[]; after?: string }
export const TALES: Tale[] = [
  { id: 'flood', who: 'cook', tier: 0, title: 'The Long Flood', text: [
    '"Ninety years ago the river came up and stayed up for eleven weeks. The city shut its doors. Not out of wickedness. Out of arithmetic. There was not enough, so they decided who there was not enough for."',
    '"People came down here because the tunnels were higher than the streets. Work that out. Somebody had a pot. Somebody had an onion. That is the whole of our founding, and I will not hear a grander one."'] },
  { id: 'lamps', who: 'doctor', tier: 1, title: 'Why the lamps are red', text: [
    '"The fever year. The city said it came from below. It came from the hospital, in fact, I have the records, but by then they had bricked up three of our doors."',
    '"There were people behind them. We dug for four days, by red light, so as not to spoil our eyes. Now every door has a lamp. It does not mean danger. It means: somebody is digging."'] },
  { id: 'names', who: 'quill', tier: 1, title: 'The wall', text: [
    '"Every person who ever ate here and had nowhere else to be written down. Nine thousand, one hundred and eleven. I do the lettering. My mother did it before me, and her A\'s were better."',
    '"You will notice there are no dates of death. People ask. We tell them we did not notice that they left."'] },
  { id: 'offices', who: 'quill', tier: 2, title: 'Who runs the city', text: [
    '"Four presidents owe us their chair, and two of them lost it when they forgot. We have never held an office. We have never wanted one. An office has a door, and sooner or later the person inside it shuts it."',
    '"It is not power, what we have. It is that every floor in Averon is washed by somebody, and every bin is emptied, and every car is parked. They all have to eat."'] },
  { id: 'doors', who: 'vesper', tier: 2, title: 'What a door is for', text: [
    '"You think I sell work. I sell doors. Out of a marriage, out of a name, out of the country. Two hundred and six people walk about up there under names I chose for them."',
    '"I give every one of them the same rule. Never look for the person you were. They all break it. They stand across the road from their own houses in the rain. I have started keeping umbrellas by the door."'] },
  { id: 'nine', who: 'vesper', tier: 3, after: 'vesper', title: 'Nine for soup', text: [
    '"The night the ferry went down, somebody rang the kitchen bell nine times. It had not been rung since the Flood. We put the pot back on. Nobody asked who they were, because nobody ever has."',
    '"In the morning a man in a good coat came to buy our silence. The Cook gave him a bowl of soup and told him he could have the silence for nothing, and that it would cost him everything. It took nineteen years. She is very patient."'] },
  { id: 'arithmetic', who: 'cook', tier: 3, after: 'bram', title: 'The man who did the arithmetic', text: [
    '"The order to shut the doors in the Flood had a signature on it. Quill has it, in a drawer, wrapped in a cloth. Ashworth. The grandfather. He built the harbour wall afterwards, and put a plaque on it."',
    '"I do not hate them. I have watched three of them grow old. Each of them has spent his whole life building something enormous in front of a door."'] },
  { id: 'onion', who: 'cook', tier: 4, title: 'The onion', text: [
    '"I was six. I had walked a long way, and I had one onion in my coat, and I was not going to tell anybody. You know what it is to be six and on your own. I can always tell."',
    '"I told them. I put it in the pot. I have been waiting ninety years for somebody to hand this to." It is a ladle, worn thin as a leaf along one edge. "It is not a reward. You will have to get up very early."'] },
];
export const nextTale = (who: string, standing: number, told: string[], played: (id: string) => boolean): Tale | null =>
  TALES.find((t) => t.who === who && !told.includes(t.id) && tier(standing) >= t.tier && (!t.after || played(t.after))) ?? null;

/** What the slot asks, the first time you knock. Only one answer is a question. */
export const KNOCK = {
  text: 'The slot slides back. Two eyes, older than you expected, and the smell of something that has been cooking for a very long time. "Well?"',
  answers: [
    { label: 'I have money.', ok: false, reply: '"So does everyone who should not come in." The slot shuts, quite gently.' },
    { label: 'Who is it for?', ok: true, reply: 'A long breath. Bolts begin to move, more of them than you would think a door could hold. "For whoever the city shut out," says the voice. "Wipe your feet."' },
    { label: 'I was invited.', ok: false, reply: '"You were given a spoon," says the voice. "It is not the same. Come back when you have thought about it."' },
    { label: 'Open up, or I will break it down.', ok: false, reply: 'You hear somebody laugh, and then somebody else, and then what must be forty people. The slot shuts.' },
  ],
};
export const SPOON = 'There is something in your coat that was not there this morning. A soup spoon, old and very clean. Somebody has scratched a few words along the handle: "Harbour side. Red lamp. We have heard enough."';
