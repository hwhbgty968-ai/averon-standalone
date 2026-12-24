// Who people are. Everybody in the city is somebody: a name, a job, two words their friends would use, and five numbers that
// decide what they do when you are kind to them, rude to them, or on fire. The same person is the same person tomorrow.
import { BAD_MOODS, FIRST, FLAT_MOODS, GOOD_MOODS, JOBS, LAST, WORDS } from './peopleData';

export interface Traits { temper: number; nerve: number; warmth: number; honest: number; talk: number }
/** Names that mostly go one way. Everybody else's could belong to anybody. */
const SHE = new Set('Aaliyah|Abigail|Adriana|Alexa|Allison|Alondra|Amanda|Amber|Angela|Angelica|Anne|Ashlyn|Audrey|Autumn|Ava|Avril|Briana|Brianna|Brooke|Camila|Caroline|Cassandra|Chelsea|Christina|Consuelo|Danielle|Delaney|Destiny|Diamond|Ellie|Emerald|Esme|Faby|Gabriella|Gabrielle|Gayle|Grace|Hadley|Haley|Haruka|Harumi|Heaven|Heile|Hitomi|Hope|India|Ivy|Jada|Jade|Jennifer|Jillian|June|Karina|Kathryn|Katie|Kaylee|Kendall|Kiara|Laura|Laurie|Layla|Leslie|Liliana|Lillian|Lily|Lindy|Lucy|Lynn|Mackenzie|Makenzie|Maren|Maria|Mariah|Marlee|Martine|May|Melissa|Meredith|Mia|Miranda|Mitsuki|Molly|Mya|Nakia|Natalia|Natsuki|Nikki|Nilla|Oma|Orla|Paige|Raven|Robyn|Saffron|Samantha|Sarah|Shelley|Sierra|Sophia|Terra|Tiffany|Tomomi|Valeria|Vanessa|Viky|Vivian|Willow|Zoey|Aala|Aleksa|Lahja'.split('|'));
const HE = new Set('Alan|Alejandro|Andres|Andrew|Andy|Antonio|Asher|Aston|Brady|Brandon|Brayden|Brendan|Brody|Bryan|Bryson|Caleb|Carlos|Cesar|Chase|Christian|Colin|Colton|Connor|Cooper|Cyril|Dalton|Daniel|Darnel|Derek|Devin|Dominic|Edgar|Edwin|Eleazar|Eli|Eric|Ethan|Evan|Gael|Harrison|Helgi|Hossein|Hunter|Isaac|Ivan|Jack|Jackson|Jaden|Jalen|James|Jeremy|Joey|Jorge|Josiah|Juan|Kaleb|Keegan|Kevin|Kyle|Leonardo|Levi|Lincoln|Logan|Luca|Lucas|Luis|Luke|Maddox|Madox|Marco|Mario|Maxwell|Miguel|Nicholas|Niko|Nolan|Oscar|Patrick|Randy|Rylan|Ryu|Sean|Shane|Spencer|Stephen|Tanner|Tyler|Wesley|William|Willie|Wyatt|Yeray|Zain|Amit|Eser|Micah'.split('|'));
const HERS = FIRST.filter((n) => !HE.has(n)), HIS = FIRST.filter((n) => !SHE.has(n));
/** The seeds of people met on the street and on the wings. Staff are named by whoever hired them. */
const street = (seed: number): boolean => seed < 200000;
/** The same rule the bodies are made by; the wings of Greywater are all men. */
export const womanly = (seed: number): boolean => seed % 2 === 1 && !(seed >= 9000 && seed < 10000) && !(seed >= 7000 && seed < 7200);
export interface Being { seed: number; first: string; name: string; job: string; words: [string, string]; t: Traits }
/** `you` is the name you gave them, `k` what they have told you about themselves. */
export interface Memory { f: number; met: number; day: number; grudge?: boolean; you?: string; k?: string }
export type PeopleSave = Record<number, Memory>;
const KEEP = 90;

const hash = (n: number, k: number): number => { let h = Math.imul(n + 1, 374761393) ^ Math.imul(k + 7, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const at = <T>(list: readonly T[], r: number): T => list[Math.floor(r * list.length) % list.length];
const clamp = (v: number, a = 0, b = 100): number => Math.max(a, Math.min(b, v));
const KEYS = Object.keys(WORDS), cache = new Map<number, Being>();

export function being(seed: number): Being {
  const had = cache.get(seed);
  if (had) return had;
  const a = at(KEYS, hash(seed, 3));
  // The second word has to be one the same person could also be: shy people are not also boisterous
  let b = a;
  for (let i = 0; i < 24 && b === a; i++) { const q = at(KEYS, hash(seed, 20 + i)); if (q !== a && WORDS[q].every((v, j) => v * WORDS[a][j] > -2)) b = q; }
  if (b === a) b = KEYS[(KEYS.indexOf(a) + 1) % KEYS.length];
  const v = (j: number): number => clamp(Math.round(50 + WORDS[a][j] * 15 + WORDS[b][j] * 9 + (hash(seed, 40 + j) - 0.5) * 16));
  const first = at(street(seed) ? (womanly(seed) ? HERS : HIS) : FIRST, hash(seed, 1)), who: Being = { seed, first, name: `${first} ${at(LAST, hash(seed, 2))}`, job: at(JOBS, hash(seed, 4)), words: [a, b], t: { temper: v(0), nerve: v(1), warmth: v(2), honest: v(3), talk: v(4) } };
  cache.set(seed, who);
  return who;
}

/** How they are today. Warm, even-tempered people have more good days, and rain is nobody's friend. */
export function moodOf(b: Being, day: number, gloom = 0): { word: string; v: number } {
  const r = hash(b.seed, 100 + day), v = (b.t.warmth - b.t.temper) / 200 + r - 0.5 - gloom * 0.25;
  const word = at(v > 0.16 ? GOOD_MOODS : v < -0.16 ? BAD_MOODS : FLAT_MOODS, hash(b.seed, 200 + day));
  return { word, v };
}
/** Weather, time of year and holidays all get into people. */
export const gloomOf = (c: Scene): number => (c.wet ? 1 : 0) + (c.season === 'winter' ? 0.35 : c.season === 'spring' ? -0.4 : 0) - (c.feast ? 1 : 0);
export const an = (w: string): string => `${/^[aeiou]/i.test(w) ? 'an' : 'a'} ${w}`;

export function memory(s: PeopleSave, seed: number): Memory { return s[seed] ?? { f: 0, met: 0, day: -1 }; }
export function remember(s: PeopleSave, seed: number, by: number, day: number): Memory {
  const m = (s[seed] ??= { f: 0, met: 0, day });
  m.f = clamp(m.f + by, -100, 100); m.day = day;
  if (m.f <= -45) m.grudge = true; else if (m.f > -10) delete m.grudge;
  const all = Object.keys(s);
  if (all.length > KEEP) { // the ones you barely know go first
    const out = all.filter((k) => +k !== seed).sort((a, b) => Math.abs(s[+a].f) - Math.abs(s[+b].f) || s[+a].day - s[+b].day)[0];
    delete s[+out];
  }
  return m;
}
export const opinion = (f: number): string => (f <= -45 ? 'Cannot stand you' : f <= -12 ? 'Does not like you' : f < 12 ? 'No opinion of you yet' : f < 40 ? 'Likes you' : 'A friend');

export type Act = 'hello' | 'day' | 'job' | 'praise' | 'insult' | 'joke' | 'sorry' | 'gift' | 'rumour' | 'bye';
export interface Scene { inside?: boolean; day: number; hour: number; wet: boolean; season: string; feast?: boolean; fame: number; wanted: boolean; rumours: string[]; /** Somebody has left a handprint on you. */ mark?: boolean }
export interface Answer { text: string; by: number; does?: 'fight' | 'leave' | 'police' }

const HELLO = {
  warm: ['"Hello, you. Lovely to see a face pointing upwards."', '"Oh, hi! Do I know you? No? Well, now I do."', '"Hello! Mind the kerb, it moves."'],
  cold: ['"What."', '"I gave at the office."', 'A long look at your shoes. "Yes?"', '"If this is about a survey, no."'],
  shy: ['"Oh. Hello. Um. Hello."', 'A small wave, mostly with one finger.', '"Were you talking to me? Sorry. Hi."'],
  mad: ['"Not today. I mean it. NOT today."', '"Do I look like I want a chat?"', '"You have got about four seconds."'],
  friend: ['"There you are! I was telling someone about you. Nice things. Mostly."', '"My favourite tycoon! How is the empire?"', '"You! Come here. No, not that close."'],
  grudge: ['"Oh no. No, no. Not you."', '"I remember you. I have a drawing of you at home. It is not flattering."', '"You have got some nerve."'],
  fame: ['"You are off the news! You are shorter."', '"Wait. Are you... you ARE."'],
};
const DAYS_GOOD = ['"Honestly? Good. I found a chair in the street and it has all its legs."', '"Cannot complain. I have tried. Nothing came out."', '"Really good, thank you for asking. Nobody asks."', '"I got the last pastry. The LAST one. I am walking on air."'];
const DAYS_BAD = ['"My landlord has put the rent up and the ceiling down."', '"I have been on hold since Tuesday."', '"Somebody sat on my lunch. With eye contact."', '"I would rather not. I would rather not any of it."'];
const DAYS_MID = ['"It is a day. It has a middle, and I think this is it."', '"Same as yesterday, with different socks."', '"Ask me at six."'];
const JOBQ = [(j: string) => `"I am ${an(j)}. Somebody has to be. I drew the short straw and then I had to measure it."`, (j: string) => `"${an(j).replace(/^a/, 'A')}. Eleven years. You would be amazed what people will say in front of ${an(j)}."`, (j: string) => `"I trained as ${an(j)}. I also work as ${an(j)}. People forget to do both."`, (j: string) => `"${an(j).replace(/^a/, 'A')}, for my sins. I looked it up, it is not even for my worst sins."`];
const INSIDE = [(j: string) => `"I was ${an(j)}. A very good one. That turned out to be the problem."`, () => '"Nothing. Nobody in here did anything, ask them. I, however, did quite a lot."', (j: string) => `"The judge said ${an(j)} had no business knowing how to open a safe. I said it was a hobby."`, (j: string) => `"Eleven years as ${an(j)}, and one bad afternoon. It was a very bad afternoon."`];
const PRAISE = { warm: ['"That is a very nice thing to say. I am going to be unbearable all day."', '"Oh, stop. No, do not stop."'], cold: ['"What are you selling?"', '"Hm." But the corner of the mouth moves.'], shy: ['A deep blush, from the collar up. "Thank you. I have to go and think about that."'] };
const HURT = ['"Wow. All right." They look like they are going to think about that at three in the morning.', '"My therapist is going to love you."', '"That was unkind, and also not very good."'];
const RAGE = ['"Say that again." It is not a question. They have put their bag down.', '"Right! RIGHT!" The coat is coming off.', '"I have had a DAY," they say, very quietly, and make a fist.'];
const JOKES_OK = ['They laugh so suddenly that a pigeon leaves.', '"That is terrible. I am telling everybody."', 'A snort. An actual snort.'];
const JOKES_NO = ['"I do not get it." You explain it. It gets worse.', 'Silence. Somewhere a door closes.', '"Is there more, or was that it?"'];
const SORRY_OK = ['"Well. All right. It takes something to say that."', '"Apology accepted. I am still going to tell the story, though."'];
const SORRY_NO = ['"No."', '"You are sorry you ran into me."', '"Put it in writing. In blood. YOUR blood."'];
const FEAR = ['"You are the one they are looking for. I have not seen you. I have never seen anybody."', '"Please just take the bag."'];
const pick = (l: readonly string[], r: number): string => l[Math.floor(r * l.length) % l.length];

/** What they say, how much it changes what they think of you, and whether they do something about it. */
export function answerTo(b: Being, m: Memory, act: Act, c: Scene, rnd: () => number = Math.random): Answer {
  const { temper, nerve, warmth, honest, talk } = b.t, mood = moodOf(b, c.day, gloomOf(c)), r = rnd(), cross = temper - 50 + (mood.v < -0.16 ? 14 : 0) - m.f * 0.3;
  if (act === 'hello') {
    if (c.wanted) return nerve > 72 && honest > 55 ? { text: '"I know exactly who you are, and I am dialling."', by: -8, does: 'police' } : { text: pick(FEAR, r), by: -4, does: 'leave' };
    if (m.grudge) return { text: pick(HELLO.grudge, r), by: 0 };
    if (m.f >= 30) return { text: pick(HELLO.friend, r), by: 0 };
    if (cross > 34) return { text: pick(HELLO.mad, r), by: 0 };
    if (c.fame > 60 && r < 0.4) return { text: pick(HELLO.fame, rnd()), by: 1 };
    return { text: pick(nerve < 32 || talk < 28 ? HELLO.shy : warmth >= 50 ? HELLO.warm : HELLO.cold, r), by: 0 };
  }
  if (act === 'day') {
    const text = `${pick(mood.v > 0.16 ? DAYS_GOOD : mood.v < -0.16 ? DAYS_BAD : DAYS_MID, r)}${talk > 66 ? ` ${SEASON_TALK[c.season] ?? ''}` : ''}`;
    return { text: warmth < 26 && m.f < 12 ? '"Fine." The word shuts like a drawer.' : text, by: warmth > 40 ? 5 : 2 };
  }
  if (act === 'job' && c.inside) return { text: talk < 24 ? '"Things." You wait. "More than one thing."' : INSIDE[Math.floor(r * INSIDE.length)](b.job), by: 4 };
  if (act === 'job') return { text: talk < 24 ? `"${b.job[0].toUpperCase()}${b.job.slice(1)}." You wait. That was all of it.` : JOBQ[Math.floor(r * JOBQ.length)](b.job), by: 3 };
  if (act === 'praise') return warmth < 34 && r < 0.5 ? { text: pick(PRAISE.cold, rnd()), by: 3 } : { text: pick(nerve < 32 ? PRAISE.shy : PRAISE.warm, r), by: honest > 80 ? 4 : 8 };
  if (act === 'joke') { const ok = r < 0.3 + warmth / 200 + (mood.v > 0 ? 0.15 : 0); return { text: pick(ok ? JOKES_OK : JOKES_NO, rnd()), by: ok ? 9 : -3 }; }
  if (act === 'insult') {
    if (cross > 12 && nerve > 46) return { text: pick(RAGE, r), by: -30, does: 'fight' };
    return { text: pick(HURT, r), by: -22, does: nerve < 40 ? 'leave' : undefined };
  }
  if (act === 'sorry') { const ok = r < 0.25 + warmth / 130 - temper / 400; return { text: pick(ok ? SORRY_OK : SORRY_NO, rnd()), by: ok ? 20 : 1 }; }
  if (act === 'gift') return honest > 74 && m.f < 20 ? { text: '"No, thank you. I would only wonder what it was for." They mean it kindly.', by: 5 } : { text: warmth > 45 ? '"For me? Really? You have no idea what this week has been."' : 'It is counted, twice, and it goes in a pocket. "Ta."', by: 16 };
  if (act === 'rumour') {
    if (!c.rumours.length || (talk < 34 && m.f < 12)) return { text: '"I mind my own business. You should try it. It is quiet in there."', by: 0 };
    const s = pick(c.rumours, r);
    return honest < 30 && rnd() < 0.5 ? { text: `"I heard the mayor is three children in a coat." A wink. You are fairly sure that is not true.`, by: 1 } : { text: `${talk > 60 ? '"You did not hear this from me. Well, you did. ' : '"'}${s}"`, by: 2 };
  }
  return { text: warmth > 50 ? '"Look after yourself."' : '"Right."', by: 0 };
}
const SEASON_TALK: Record<string, string> = {
  spring: '"And the blossom is out! It gets in my tea, but still."', summer: '"This heat, though. My bicycle seat is a griddle."', autumn: '"I like it when the leaves come down. You can finally see what everybody is up to."', winter: '"It is the cold I mind. I have worn two hats since Monday."',
};
/** Will this person swing back? Step in? Ring the police? */
export const swings = (b: Being, f = 0): boolean => b.t.temper + b.t.nerve - f * 0.3 > 112;
export const stepsIn = (b: Being): boolean => b.t.nerve > 68 && b.t.honest + b.t.warmth > 104;
export const rings = (b: Being): boolean => b.t.honest > 52 && b.t.nerve > 30;
