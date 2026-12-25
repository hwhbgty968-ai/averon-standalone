// The Global Secret Agency. It has no sign, no telephone number and no opinion about itself. The police want to
// know what you did. The Agency wants to know what you are going to do. Rules only: how they come to notice you,
// what they do about it, and what you are allowed to ask for once you belong to them.

import { newThread, FIRST_REST, type Thread } from './saga';

export type Notice = 'murder' | 'gang' | 'officer' | 'heist' | 'breakout' | 'trade' | 'raid' | 'spy' | 'stars' | 'seen' | 'agent' | 'wash' | 'job' | 'lair';
/** What makes them look up, how much, and how they would write it down. */
export const NOTICE: Record<Notice, { eye: number; line: string }> = {
  murder: { eye: 7, line: 'Somebody is dead, and the subject was the last to speak to them.' },
  gang: { eye: 2.5, line: 'Is thinning out the local gangs. Not for us.' },
  officer: { eye: 9, line: 'Shot a police officer. The police are upset. We are interested.' },
  heist: { eye: 15, line: 'Took something heavy out of a building that does not lose things.' },
  breakout: { eye: 20, line: 'Left prison without signing for their shoes.' },
  trade: { eye: 1.1, line: 'Moves cases about at night, and is always paid in cash.' },
  raid: { eye: 3, line: 'An address was raided. The subject had been a visitor.' },
  spy: { eye: 13, line: 'A person in a trusted post turned out to be somebody else\'s.' },
  stars: { eye: 5, line: 'Half the city\'s police could not find them. We found them in six minutes.' },
  seen: { eye: 12, line: 'Watched one of our cars, on a Tuesday, for eleven seconds.' },
  agent: { eye: 6, line: 'Put one of ours in hospital.' },
  wash: { eye: 2, line: 'Has more money than reasons.' },
  job: { eye: 2, line: 'Does work for people with no address.' },
  lair: { eye: 1.5, line: 'Went into a wall by the harbour and came out of a pub.' },
};

export interface AgencySave {
  /** 0..100: how interested they are. */
  eye: number;
  /** The last few lines in your file. */
  file: string[];
  /** Seconds of a hunt still to run, and which team they are on. */
  hunt: number;
  wave: number;
  /** How many times they have had you in the chair. */
  taken: number;
  /** Hunts you walked away from. */
  slipped: number;
  thread: Thread;
  /** The lift has stopped for you. */
  inside: boolean;
  /** What you have done for them, and what they owe you for it. */
  merit: number;
  credit: number;
  rest: Record<string, number>;
  on: Record<string, number>;
  /** 0..100: how sure each side is that you also belong to the other. */
  doubt: number;
  read: string[];
  /** Your own people, in other people's buildings. */
  assets: string[];
  jobs: number;
  /** What you chose, the day both of them asked. */
  side?: 'gsa' | 'below' | 'both';
}
export const newAgency = (): AgencySave => ({ eye: 0, file: [], hunt: 0, wave: 0, taken: 0, slipped: 0, thread: newThread(FIRST_REST.thorne), inside: false, merit: 0, credit: 0, rest: {}, on: {}, doubt: 0, read: [], assets: [], jobs: 0 });

export const BANDS: [at: number, name: string, means: string][] = [
  [0, 'Nobody', 'There is no file. There are only two million people in this city with no file.'],
  [25, 'Noted', 'Somebody has written your name on a card, and put the card in a drawer.'],
  [50, 'Watched', 'You are being followed. They are quite good at it.'],
  [75, 'Hunted', 'They have stopped being curious.'],
];
export const band = (eye: number): number => BANDS.reduce((a, b, i) => (eye >= b[0] ? i : a), 0);
export const HUNT_AT = 75;
/** Lose them for this long and the cars go home. */
export const COLD = 42;
export const WAVES = 3;

/** What makes them more or less interested than they would be in anybody else. */
export interface Cover { spy?: boolean; blind?: boolean; press?: boolean }
export function notice(a: AgencySave, what: Notice, c: Cover = {}, k = 1): number {
  const was = band(a.eye), by = NOTICE[what].eye * k * (c.spy ? 0.5 : 1) * (a.inside ? 0.45 : 1) * (a.on.blind ? 0.25 : 1);
  a.eye = Math.min(100, a.eye + by);
  if (a.file[0] !== NOTICE[what].line) a.file = [NOTICE[what].line, ...a.file.filter((l) => l !== NOTICE[what].line)].slice(0, 7);
  if (a.inside && ['trade', 'job', 'lair', 'spy', 'raid'].includes(what)) a.doubt = Math.min(100, a.doubt + by * 0.8);
  return band(a.eye) - was;
}
export type AgencyEvent = 'hunt' | 'cold' | 'quiet' | 'doubt';
/** Once a second. `wild` is whether they could get at you at all right now. */
export function tickAgency(a: AgencySave, wild: boolean, c: Cover = {}): AgencyEvent | null {
  for (const r of [a.rest, a.on]) for (const k of Object.keys(r)) if ((r[k] -= 1) <= 0) delete r[k];
  const was = band(a.eye);
  if (!a.hunt) a.eye = Math.max(0, a.eye - 0.03 * (c.press ? 1.6 : 1) * (a.eye >= HUNT_AT ? 0.3 : 1));
  a.doubt = Math.max(0, a.doubt - 0.006);
  if (a.doubt >= 100 && !a.side) return 'doubt';
  if (a.eye >= HUNT_AT && !a.hunt && !a.rest.lull && wild) { a.hunt = 1; a.wave = 0; return 'hunt'; }
  return band(a.eye) < was && band(a.eye) < 2 ? 'quiet' : null;
}
/** They have lost you, or run out of people for the day. */
export function shakeOff(a: AgencySave, how: 'lost' | 'beaten'): void { a.hunt = 0; a.wave = 0; a.slipped++; a.eye = how === 'lost' ? 48 : 38; a.rest.lull = 300; }
export function callOff(a: AgencySave, to = 20): void { a.hunt = 0; a.wave = 0; a.eye = Math.min(a.eye, to); a.rest.lull = 240; }

// ---------------------------------------------------------------- The chair

export type Answer = 'silent' | 'name' | 'offer' | 'badge';
export interface Outcome { text: string; eye: number; cash: number; health: number; standing: number }
export function inTheChair(a: AgencySave, how: Answer, dirty: number): Outcome {
  a.taken++; a.hunt = 0; a.wave = 0; a.rest.lull = 360;
  const o: Outcome = how === 'silent' ? { text: 'They leave the light on. Somebody comes in every hour and moves your chair two inches to the left. On the second day they open the door, and it opens on to a car park you know. Your money is lighter. Nobody has asked you anything at all.', eye: 22, cash: Math.round(dirty * 0.6), health: 38, standing: 6 }
    : how === 'name' ? { text: 'You give them a name. It is written down without any hurry. They bring you tea, and it is very good tea, and that is the worst part of it. They drive you home. They know the way.', eye: 0, cash: 0, health: 80, standing: -26 }
    : how === 'offer' ? { text: '"People do not apply," says the voice. There is a silence, in which something is weighed. "There is a telephone box that has not worked for eleven years. If it rings, and you happen to be passing, you might pick it up."', eye: 30, cash: Math.round(dirty * 0.3), health: 60, standing: 0 }
    : { text: 'You put the coin on the table. It is the wrong weight, and everybody in the room can hear that it is. The light goes off. "You might have said," says the voice, a little hurt.', eye: 12, cash: 0, health: 80, standing: 0 };
  a.eye = o.eye;
  if (how === 'offer' && !a.thread.met) { a.thread.rest = 0; a.thread.hints = Math.max(a.thread.hints, 1); }
  return o;
}

// ---------------------------------------------------------------- Once you belong to them

export const GRADES: [at: number, name: string, means: string][] = [
  [0, 'A visitor', 'You have a coin, a chair and no name badge. Nobody has a name badge.'],
  [30, 'Field', 'They tell you what the job is. Sometimes they tell you why.'],
  [80, 'Senior field', 'The police find it hard to remember your face. Your file is thinner than it was.'],
  [160, 'Section head', 'You have a door. Two people stand outside it, and will go where you go.'],
  [280, 'Number Two', 'There is no Number One. There is a chair, and it is always warm.'],
];
export const grade = (merit: number): number => GRADES.reduce((a, g, i) => (merit >= g[0] ? i : a), 0);

export type PowerId = 'wipe' | 'close' | 'blind' | 'team' | 'listen' | 'papers' | 'car' | 'lights';
export interface Power { id: PowerId; name: string; text: string; cost: number; grade: number; sec: number; rest: number }
export const POWERS: Power[] = [
  { id: 'car', name: 'A black car', text: 'It will be at the kerb when you go up. It is fast, it is dull, and it has no number to report.', cost: 4, grade: 0, sec: 0, rest: 180 },
  { id: 'wipe', name: 'It was somebody else', text: 'Every police officer looking for you is told to stop, by a person they do not feel able to argue with.', cost: 9, grade: 1, sec: 0, rest: 360 },
  { id: 'listen', name: 'Listen in', text: 'Two directors are on the telephone. A share price is about to find out what they said.', cost: 8, grade: 1, sec: 0, rest: 420 },
  { id: 'team', name: 'Two quiet people', text: 'Two agents go where you go for six minutes. They are armed, and they do not chat.', cost: 10, grade: 1, sec: 360, rest: 500 },
  { id: 'close', name: 'Close the file', text: 'Your card goes back in the drawer. They stop being interested in you, whatever you have done.', cost: 14, grade: 2, sec: 0, rest: 600 },
  { id: 'lights', name: 'Turn the cameras round', text: 'For six minutes the police look for you half as hard. Every camera in the city is studying a wall.', cost: 10, grade: 2, sec: 360, rest: 600 },
  { id: 'papers', name: 'Lose the paperwork', text: 'Whatever evidence there is against you is now a matter of national security, and nobody may look at it.', cost: 20, grade: 2, sec: 0, rest: 700 },
  { id: 'blind', name: 'Look at somebody else', text: 'For eight minutes nothing you do is noticed upstairs. Not even by the people paid to notice.', cost: 12, grade: 3, sec: 480, rest: 600 },
];

export interface Assignment { id: string; title: string; text: string; grade: number; pay: number; merit: number; kind: 'watch' | 'tail' | 'raid' | 'guard' | 'plant' | 'fetch' }
export const ASSIGNMENTS: Assignment[] = [
  { id: 'door', title: 'Look at a door', kind: 'watch', grade: 0, pay: 700, merit: 8, text: 'Somebody goes in at eight and comes out at eight, and is never in there. Find out which door is lying.' },
  { id: 'fetch', title: 'Lost property', kind: 'fetch', grade: 0, pay: 800, merit: 8, text: 'A briefcase was left on purpose. Collect it before the person it was left for, and do not be interesting.' },
  { id: 'shoes', title: 'A person walking home', kind: 'tail', grade: 0, pay: 1100, merit: 10, text: 'Follow. Do not catch up. Nobody has ever been caught by us; they are simply where we expected.' },
  { id: 'wire', title: 'Three small microphones', kind: 'plant', grade: 1, pay: 1500, merit: 13, text: 'One under a bench, one in a bin, one behind a poster about recycling. Hold still while you do it.' },
  { id: 'raid', title: 'A very short meeting', kind: 'raid', grade: 1, pay: 2600, merit: 17, text: 'Five people are meeting in a yard to buy something that should not have a price. End the meeting.' },
  { id: 'witness', title: 'The accountant', kind: 'guard', grade: 2, pay: 3400, merit: 20, text: 'He knows where all of it went. So do the people outside his house. Bring him in, in one piece, by whichever road they are not on.' },
];

export type AssetId = 'below' | 'press' | 'bank' | 'police';
/** Their own people in other people's buildings. The Agency does it too, and calls it something nicer. */
export const ASSETS: { id: AssetId; name: string; text: string; cost: number; grade: number }[] = [
  { id: 'police', name: 'The desk sergeant', text: 'Reads every report before it is filed. Officers take a quarter longer to agree on what you look like.', cost: 12, grade: 1 },
  { id: 'press', name: 'The night editor', text: 'Cuts two lines from every story. People upstairs lose interest in you half as fast again.', cost: 12, grade: 1 },
  { id: 'bank', name: 'The auditor', text: 'Signs things. Your legal businesses keep 5% more of what they take.', cost: 18, grade: 2 },
  { id: 'below', name: 'The one with the lantern', text: 'Somebody under the city who writes to you. You will hear about a raid on your own places before it happens.', cost: 24, grade: 3 },
];

export interface Paper { id: string; grade: number; title: string; text: string[] }
/** The archive. None of it is true, says a note on the door. */
export const PAPERS: Paper[] = [
  { id: 'start', grade: 0, title: 'File 1: Weights and Measures', text: [
    'The office was founded to check that a pound was a pound. In its ninth year an inspector noticed that every scale in the harbour was wrong by the same amount, in the same direction, on the same day.',
    'He did not report it. He wrote it on a card, and put the card in a drawer. Everything since then has been the drawer.'] },
  { id: 'soup', grade: 1, title: 'File 88: The soup', text: [
    'There are people under the city. We have known since the flood. We have a map of eleven doors, nine of which they have bricked up since, out of politeness.',
    'It has been proposed fourteen times that they be removed. Each time, somebody on the committee turns out to have been fed by them once. We suspect it is the same bowl.'] },
  { id: 'marigold', grade: 2, title: 'File 214: Eleven minutes', text: [
    'We knew the light would go out. It was on a card. The officer on duty wrote "query: why eleven" and went to supper.',
    'Forty-one names are listed on the back. It is the only file in the building that somebody dusts.'] },
  { id: 'one', grade: 4, title: 'File 0: Number One', text: [
    'There has never been one. The first inspector left the chair empty, so that people would be careful what they said near it. It has worked for a hundred and four years.',
    'You are the only living person who has read this. The one before you put the kettle on, sat down on the floor, and laughed until somebody came.'] },
];
