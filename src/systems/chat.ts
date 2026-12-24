// Talking in your own words. You type, this works out what you meant, and whoever you are talking to answers as themselves:
// with their own past, their own temper, and a memory of what you said a minute ago. It all runs on the player's own machine.
import { FIRST } from './peopleData';
import { an, answerTo, gloomOf, moodOf, type Answer, type Being, type Memory, type Scene } from './people';

const hash = (n: number, k: number): number => { let h = Math.imul(n + 1, 374761393) ^ Math.imul(k + 7, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const at = <T>(l: readonly T[], r: number): T => l[Math.floor(r * l.length) % l.length];
const wordHash = (s: string): number => { let h = 7; for (const c of s) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0; return h % 100000; };
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

// ---------------------------------------------------------------- Where they come from
export type Roots = 'orphan' | 'foster' | 'gran' | 'mum' | 'dad' | 'big' | 'only' | 'rich' | 'boat' | 'farm' | 'fair' | 'silent' | 'twin' | 'plain';
export interface Life { roots: Roots; family: string; more: string; from: string; love: 'single' | 'married' | 'divorced' | 'widowed' | 'seeing' | 'tangled'; partner: string; kids: number; hobby: string; dream: string; fear: string; secret: string; food: string; pet: string; hurt: boolean }
const ROOTS: Record<Roots, { w: number; hurt?: boolean; family: string[]; more: string[] }> = {
  orphan: { w: 9, hurt: true, family: ['"No family. I grew up in the children\'s home on Cannery Street. Forty beds, one bath."', '"There is no family. There was a home for orphans, and there was me in it, and then I was eighteen."', '"I am an orphan. You can put your face back to normal, I have had a long time to get used to it."'], more: ['"I used to pick a window on the bus and decide that was my house. I still know which one."', '"I found the file once. It had my weight in it, and the weather. That was all anybody wrote down."', '"The cook there taught me to read off flour bags. I would call that a mother, if I had to call something one."'] },
  foster: { w: 7, hurt: true, family: ['"I had six foster families by the time I was eleven. I can pack a bag in four minutes."', '"Foster homes. Some were kind. One had a piano. I liked the one with the piano."'], more: ['"I kept a key from every house. None of them open anything now. They make a nice noise."', '"The last ones kept me. I did not unpack for a year, in case. Then she bought me a chest of drawers."'] },
  gran: { w: 8, family: ['"My grandmother brought me up. She was four foot ten, and buses stopped for her."', '"My gran. She raised me, and three pigeons, and she was fairest to the pigeons."'], more: ['"My parents were always about to come back. She never said a word against them. She just laid the table for two."', '"She left me a tin of buttons and the last word in every argument."'] },
  mum: { w: 10, family: ['"Just me and my mum. She had two jobs, and she came to every school play in the wrong uniform."', '"My mum brought me up. My dad went out for something and is, technically, still out."'], more: ['"She used to say we were not poor, we were early."', '"I ring her on Sundays. She tells me who has died, and then she asks if I am eating."'] },
  dad: { w: 6, family: ['"My dad raised me by himself. He learned to do plaits from a library book about rope."', '"It was me and my father, and a lot of beans."'], more: ['"He never said he was proud. He told the man at the garage, though, and the man at the garage told me."', '"He still cuts my toast into triangles. I am a grown adult. I let him."'] },
  big: { w: 12, family: ['"I am one of seven. I was nineteen before I had a hot bath."', '"Big family. Five of us in two beds. I still sleep like a folded shirt."', '"Four brothers, two sisters, one bathroom. I can be ready in ninety seconds."'], more: ['"At Christmas we eat in shifts. There was once an argument about a potato that lasted until March."', '"You never have to wonder what they think of you. They ring up and say it."'] },
  only: { w: 8, family: ['"Only child. My parents looked at me and decided that would do."', '"Just the three of us. It was very quiet. I had a friend called Mr Lamp."'], more: ['"They are getting on now. I go round and fix the television. It is never broken."'] },
  rich: { w: 5, family: ['"We had money. Eleven bedrooms and nobody in them. I was mostly raised by a man called Pike, who did the garden."', '"My family has a building named after it. I have not been invited in since I took this job."'], more: ['"Pike left me his spade. My father left me a letter from a lawyer. I know which one I kept."'] },
  boat: { w: 8, family: ['"We came over on a boat when I was nine. My mother held my hand so hard that I can still feel it when it rains."', '"We are not from here. Four of us, two suitcases, and one of the suitcases was my uncle\'s hat collection."'], more: ['"My first word here was \'queue\'. It has been very useful."', '"I dream in the old language. In the dreams I am much funnier."'] },
  farm: { w: 8, family: ['"I grew up on a farm, out past the hills. My parents, my sister, and four hundred opinions about rain."', '"Out in the country. Cows on three sides, and my aunt on the fourth."'], more: ['"I came here for one weekend. I still have the return ticket."', '"I miss the dark. You do not get proper dark here. You get orange."'] },
  fair: { w: 4, family: ['"My parents had a travelling fair. I was born behind the coconuts."', '"We moved every ten days. Dodgems. I learned to walk on something that was going round."'], more: ['"I can guess your weight. I will not, because I like you."', '"I have never lost at the ring toss. The rings are smaller than the bottles, that is why. You did not hear that from me."'] },
  silent: { w: 6, hurt: true, family: ['"I have a brother. We have not spoken for nine years. It was about a ladder."', '"There is a family. I am not in it at the moment."'], more: ['"It was never about the ladder."', '"I write him a card every year. I have nine of them in a drawer."'] },
  twin: { w: 4, family: ['"I am a twin. The other one is taller, and will not stop mentioning it."', '"Two of us, identical, same haircut until we were fourteen. One of us once sat the other one\'s exam. I am not saying which."'], more: ['"When one of us is ill the other gets a headache. It is not magic, it is that they ring me up and complain."'] },
  plain: { w: 13, family: ['"Mum, dad, a sister, a dog. We were so ordinary that people used to come and look."', '"They are fine. They live near the park. They worry about my coat."', '"Two parents, still married, still arguing about the same map."'], more: ['"Nothing terrible ever happened to us. I spent years feeling bad about it, and then I stopped."'] },
};
const FROM = ['the flats behind the harbour', 'two streets from here, and I got lost twice on the way', 'the far side of the river', 'a town you would only know if your car had broken down in it', 'the north side, before it was nice', 'over the hills. You can see it from the top of the wheel, if you know where to be sad', 'a lot of places. We moved whenever the rent did', 'here. Born in the clinic, four streets over', 'the coast. I still check the tide, and there is no reason to'];
const HOBBY = ['paint boats. Just the boats. The sea is too hard', 'restore old radios. I have eleven, and all of them get the same station', 'swim in the bay before work, every day, even now', 'collect lost gloves. Only left ones, it turns out', 'play the accordion, and I have the neighbours to prove it', 'do crosswords in pen', 'grow chillies on the fire escape', 'go to auctions and do not buy anything', 'keep bees on the roof. The landlord thinks they are pigeons', 'write letters to the newspaper. They have asked me to stop', 'run. Mostly away from things, my sister says', 'build ships in bottles. The first one took me two years, and it was upside down', 'sing in a choir. I am the quiet one at the back holding it together', 'fix bicycles for children and pretend it was easy', 'play chess in the park against a man I have never beaten', 'bake bread. It is the only thing I am patient with', 'photograph doors', 'learn a new language every year, badly', 'watch planes land', 'dance. Properly, with shoes'];
const DREAM = ['open a tiny restaurant with four tables, and be rude to critics', 'see snow fall on the sea', 'buy my mum a house with stairs. She has always wanted stairs', 'own a boat, and give it a terrible name', 'write one book that somebody steals from a library', 'be on the news, once, for something good', 'live somewhere I can hear nobody', 'finish something. Anything. I have nine half-jumpers', 'drive across the whole country with the windows down', 'find the person who returned my wallet in the winter of the big storm and buy them dinner', 'learn to fly one of those little yellow planes', 'sleep until I wake up', 'have a door with my name on it, the right way up', 'go back, one day, and show them', 'be the sort of person who has a good coat'];
const FEAR = ['geese', 'being forgotten. And moths', 'lifts. I will take the stairs, thank you, I will take ANY stairs', 'the phone ringing after midnight', 'deep water. You cannot see what is thinking down there', 'turning into my father. I made a noise getting out of a chair last week', 'clowns, and anybody who says they are not a clown', 'running out of time. And running, actually', 'balloons, just before they pop', 'the dark, a bit. Do not tell anyone', 'dentists. Lovely people. Drills', 'that everybody else was given instructions', 'birds indoors'];
const SECRET = ['I once kept a wallet I found. I have been leaving ten dollars in other people\'s coats ever since', 'I tell people I have read it. I have never read it. Any of it', 'I still have a door key to somebody who asked for it back', 'I won the lottery once. Four hundred dollars. I never told a soul, and I ate very well for a week', 'I am not really allergic to cats. I just do not like her cat', 'I voted for the other one', 'I ring the speaking clock when I am lonely. He has a nice voice', 'I failed the exam. I have the certificate because my cousin has a printer', 'I saw who broke the window at the church. It was the vicar', 'I practise conversations in the shower. This one is going better than usual', 'I wrote to somebody every week for a year, and never posted one'];
const FOOD = ['dumplings', 'cold pizza, standing up', 'my gran\'s fish soup', 'anything with too much chilli', 'toast. I know. But GOOD toast', 'mangoes, over a sink', 'a proper roast on the wrong day', 'noodles at two in the morning', 'cheese that other people have complained about', 'burnt sausages. On purpose', 'lentils. I am a very exciting person'];
const PET = ['', '', '', 'a cat called Tax', 'a very old dog called Usain', 'two goldfish. I say two', 'a one-eyed cat called Admiral', 'a tortoise. He will outlive me, and he knows it', 'a parrot that does an impression of my ex', 'a rescue greyhound who is afraid of running', 'three hens and a grudge against a fourth', 'a rabbit called Consequences', 'a lizard named after my old boss'];
const lives = new Map<number, Life>();
/** One person's whole story, the same every time you ask. */
export function lifeOf(b: Being): Life {
  const had = lives.get(b.seed);
  if (had) return had;
  const s = b.seed, keys = Object.keys(ROOTS) as Roots[], sum = keys.reduce((n, k) => n + ROOTS[k].w, 0);
  let r = hash(s, 301) * sum, roots: Roots = 'plain';
  for (const k of keys) { r -= ROOTS[k].w; if (r <= 0) { roots = k; break; } }
  const q = hash(s, 303), love: Life['love'] = q < 0.3 ? 'single' : q < 0.56 ? 'married' : q < 0.68 ? 'divorced' : q < 0.75 ? 'widowed' : q < 0.9 ? 'seeing' : 'tangled';
  const kids = love === 'married' || love === 'divorced' || love === 'widowed' ? Math.floor(hash(s, 305) * 4) : hash(s, 305) < 0.12 ? 1 : 0;
  const l: Life = { roots, hurt: !!ROOTS[roots].hurt, family: at(ROOTS[roots].family, hash(s, 307)), more: at(ROOTS[roots].more, hash(s, 309)), from: at(FROM, hash(s, 311)), love, partner: at(FIRST, hash(s, 313)), kids, hobby: at(HOBBY, hash(s, 315)), dream: at(DREAM, hash(s, 317)), fear: at(FEAR, hash(s, 319)), secret: at(SECRET, hash(s, 321)), food: at(FOOD, hash(s, 323)), pet: at(PET, hash(s, 325)) };
  lives.set(s, l);
  return l;
}
/** What goes on their card once they have told you. */
const FACT: Record<string, (l: Life) => string> = {
  f: (l) => ({ orphan: 'Grew up in an orphanage, no family', foster: 'Grew up in foster homes', gran: 'Raised by their grandmother', mum: 'Raised by their mum', dad: 'Raised by their dad', big: 'From a very big family', only: 'An only child', rich: 'Grew up rich, and mostly alone', boat: 'Came here on a boat at nine', farm: 'Grew up on a farm', fair: 'Born into a travelling fair', silent: 'Does not speak to their brother', twin: 'Has a twin', plain: 'Has an ordinary, happy family' })[l.roots],
  l: (l) => ({ single: 'Single', married: `Married to ${l.partner}`, divorced: 'Divorced', widowed: `Lost ${l.partner}`, seeing: `Seeing ${l.partner}`, tangled: 'Love life: complicated' })[l.love] + (l.kids ? `, ${l.kids} child${l.kids > 1 ? 'ren' : ''}` : ''),
  d: (l) => `Wants to ${l.dream.split(/[.,]/)[0]}`, a: (l) => `Afraid of ${l.fear.split(/[.,]/)[0]}`, p: (l) => (l.pet ? `Has ${l.pet.split('.')[0]}` : 'No pets'), e: (l) => `Loves ${l.food.split(/[.,]/)[0]}`,
};
export const factsOf = (b: Being, known = ''): string[] => [...known].map((k) => FACT[k]?.(lifeOf(b))).filter((v): v is string => !!v);

// ---------------------------------------------------------------- Reading what you typed
export type Topic = 'low' | 'crude' | 'rob' | 'threat' | 'sorry' | 'insult' | 'hush' | 'myname' | 'name' | 'bye' | 'thanks' | 'how' | 'job' | 'family' | 'love' | 'kids' | 'dream' | 'fear' | 'hobby' | 'food' | 'pet' | 'secret' | 'from' | 'age' | 'live' | 'visit' | 'mine' | 'drink' | 'flirt' | 'praise' | 'joke' | 'rumour' | 'weather' | 'where' | 'borrow' | 'gift' | 'ofme' | 'who' | 'real' | 'time' | 'police' | 'life' | 'yes' | 'no' | 'why' | 'more' | 'laugh' | 'hello' | 'like' | 'fav' | 'ever' | 'can' | 'think' | 'iam' | 'ilike' | 'ask' | 'say';
export interface Heard { topic: Topic; word: string; n: number; harsh: number; ask: boolean }
const HARD = 'bitch|bastard|asshole|arsehole|dickhead|prick|twat|wanker|slut|whore|slag|cunt|motherfucker|scum|worthless|disgusting|cow|pig|hag|witch';
const RUDE = `${HARD}|stupid|idiot|moron|dumb|dumbass|ugly|fat|loser|pathetic|trash|garbage|rubbish|freak|creep|clown|jerk|coward|liar|useless|horrible|awful|gross|smelly|muppet|donkey|rat|weirdo|psycho|nobody|failure|joke|hideous|lazy|fool|brat|toad|imbecile|cretin|numpty`;
const MILD = 'boring|annoying|silly|weird|old|short|slow|rude|mean|bad|dull|odd';
const NICE = 'nice|kind|beautiful|pretty|handsome|smart|clever|cool|funny|amazing|great|lovely|gorgeous|cute|strong|brave|awesome|brilliant|wonderful|sweet|stylish|fun|interesting|good|the best|special|legend|star|perfect|adorable|charming|talented|fantastic';
const JUNK = new Set('a an the of to in on at for and or but so if is are was were be been am i you he she it we they me my your his her its our their this that these those do does did have has had will would can could should shall may might must not no yes what who where when why how which with from by as about just really very quite then than there here too also some any all out up down off over into get got go going gone want like know think say said tell told make made let please ok okay well um uh oh hey hi hello man mate dude bro ever even still much many more most lot lots bit thing things stuff one two something anything nothing someone anyone people'.split(' '));
/** Tidies up the way people really type. */
export function tidy(raw: string): string {
  let s = ` ${raw.toLowerCase().replace(/[\u2018\u2019`]/g, '\'').replace(/(.)\1{2,}/g, '$1').replace(/[^a-z0-9'$?\s-]/g, ' ')} `;
  const swap: [RegExp, string][] = [[/\bu\b/g, 'you'], [/\bur\b/g, 'your'], [/\br\b/g, 'are'], [/\b(wat|wut|wht)\b/g, 'what'], [/\b(im|i'm)\b/g, 'i am'], [/\b(youre|you're|ur a)\b/g, 'you are'], [/\b(whats|what's)\b/g, 'what is'], [/\b(wheres|where's)\b/g, 'where is'], [/\b(whos|who's)\b/g, 'who is'], [/\b(hows|how's)\b/g, 'how is'], [/\b(dont|don't)\b/g, 'do not'], [/\b(cant|can't|cannot)\b/g, 'can not'], [/\b(isnt|isn't)\b/g, 'is not'], [/\b(arent|aren't)\b/g, 'are not'], [/\b(didnt|didn't)\b/g, 'did not'], [/\bwanna\b/g, 'want to'], [/\bgonna\b/g, 'going to'], [/\bgimme\b/g, 'give me'], [/\b(plz|pls)\b/g, 'please'], [/\b(thx|ty|tysm|cheers)\b/g, 'thanks'], [/\b(i'll|ill)\b/g, 'i will'], [/\b(you've|youve)\b/g, 'you have'], [/\b(i've|ive)\b/g, 'i have'], [/\b(let's|lets)\b/g, 'let us'], [/\bfavorite\b/g, 'favourite'], [/\bmom\b/g, 'mum'], [/\bstfu\b/g, 'shut up'], [/\bgtfo\b/g, 'get lost'], [/\bcya\b/g, 'see you'], [/\bidk\b/g, 'i do not know'], [/\babout you\b/g, 'about you']];
  for (const [a, b] of swap) s = s.replace(a, b);
  return s.replace(/'s\b/g, '').replace(/'/g, '').replace(/\s+/g, ' ').trim();
}
const thingIn = (s: string): string => { const l = s.replace(/[?$]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !JUNK.has(w)); return l.slice(-2).join(' ').slice(0, 28); };
const RULES: [Topic, RegExp][] = [
  ['low', /\b(kill|hurt|harm) (myself|my self)\b|\bwant to die\b|\bend my life\b|\bsuicid|\bno reason to live\b/],
  ['crude', /\b(sex|sexy time|naked|nudes?|boobs?|tits|horny|undress|strip for|sleep with (me|you)|in bed with|your body|shag|make out)\b/],
  ['rob', /\b(give|hand)( over)? ?(me)? (all )?(your|the) (money|cash|wallet|phone|bag|watch)\b|\bthis is a (robbery|stick ?up)\b|\bempty your pockets\b/],
  ['threat', /\b(kill|stab|shoot|punch|hit|slap|beat|hurt|smash|destroy|end|fight|batter|knock)\b.{0,12}\b(you|your|ya)\b|\bfight me\b|\byou are dead\b|\bwatch your back\b|\b(drop dead|go die|want a fight)\b/],
  ['sorry', /\b(sorry|apologi[sz]e|apologies|forgive|my bad|did not mean)\b/],
  ['hush', /\b(shut up|go away|get lost|piss off|fuck off|fuck you|screw you|bugger off|leave me alone|get out of my (way|face)|i hate you|you suck|you stink|you smell|bite me|move it|up yours)\b/],
  ['myname', /\b(my name is|call me|they call me|name is|names)\s+([a-z][a-z-]{1,13})\b/],
  ['name', /\b(what is your name|your name|who are you|what do (they|people) call you|what are you called)\b/],
  ['real', /\b(are you (a |an )?(robot|bot|ai|npc|real|human|computer|program)|is this (a game|real)|you are (a |an )?(robot|bot|ai|npc))\b/],
  ['how', /\b(how are you|how you doing|how are things|how is it going|how is your day|how do you feel|how have you been|you ok|are you (ok|okay|alright|all right|well)|you good|wyd|what is up|sup|what are you doing|what is new)\b/],
  ['visit', /\b(can|could|may) i (come|visit|see|go)\b.*\b(over|in|round|yours|your|home|house|place|flat)\b|\b(go|come|back) to your(s| (place|house|home|flat))|\binvite me\b|\bshow me your (house|home|place)\b|\bvisit you\b|\bhang ?out at yours\b/],
  ['mine', /\b(come|go|back) (over )?(to|see|round) (my|mine)\b|\bcome (over|home with me)\b|\bmy (place|house|flat)\b/],
  ['live', /\bwhere (do|are) you (live|living|stay)\b|\b(your|you have a) (house|home|flat|address)\b|\bdo you live\b/],
  ['family', /\b(famil(y|ies)|parents?|mum|mother|dad|father|brothers?|sisters?|siblings?|childhood|grow up|grew up|raised|upbringing|orphan|background|your (story|past|life)|about (you|yourself)|grandparents?|gran|grandmother)\b/],
  ['kids', /\b(kids?|children|son|daughter|a parent)\b/],
  ['love', /\b(married|single|boyfriend|girlfriend|husband|wife|partner|dating|relationship|seeing (anyone|someone)|in love|divorced|crush)\b/],
  ['from', /\b(where (are|do) you (from|come from)|where were you born|you from (here|round|around)|are you local|from around here)\b/],
  ['job', /\b(what do you do|your job|do you work|work do you|for a living|your work|occupation|are you (at )?work|profession|like your job|what are you in for|why are you (in )?here|what did you do)\b/],
  ['dream', /\b(dreams?|goals?|ambitions?|wish|want to be|biggest hope|your future|bucket list)\b/],
  ['fear', /\b(afraid|scared|scares|fears?|frightened|phobia|terrif\w+)\b/],
  ['secret', /\b(secrets?|confess|confession|never told|embarrassing)\b/],
  ['hobby', /\bwhat do you (like|love|enjoy)( (to do|doing))?( for fun)?$|\b(hobby|hobbies|for fun|free time|spare time|weekends?|into anything|interests)\b/],
  ['pet', /\b(pets?|a dog|a cat|dogs|cats|animals?)\b/],
  ['food', /\b(hungry\?|eat|food|favourite (food|meal|dinner)|breakfast|lunch|dinner|cook)\b/],
  ['age', /\b(how old|your age|when is your birthday|your birthday)\b/],
  ['drink', /\b(get|grab|want|buy you|go for|fancy|like)\b.{0,10}\b(coffee|drink|tea|beer|pint)\b/],
  ['gift', /\b(here is|take|have|this is for you|i will give you|give you|gift|present|keep the)\b.*(\$ ?\d+|\d+ ?(dollars|bucks|quid)|money|cash|this|gift|present)|\bget yourself something\b/],
  ['borrow', /\b(can i (have|borrow)|lend me|give me|spare)\b.*(\$|\bmoney|cash|change|dollars?|bucks|a loan)/],
  ['joke', /\b(joke|knock knock|why did the|walks into a bar|make me laugh|something funny|pun)\b/],
  ['rumour', /\b(rumou?rs?|gossip|news|heard anything|hear anything|what is happening|going on|any tips|word on the street)\b/],
  ['weather', /\b(weather|rain(ing|y)?|snow(ing|y)?|cold out|sunny|hot (out|today)|cold today|freezing|nice day|lovely day|storm)\b/],
  ['where', /\b(where is|how do i get to|which way|directions?|looking for (the|a)|nearest|where can i)\b/],
  ['ofme', /\b(do you (like|hate|trust|remember) me|think (of|about) me|are we friends|be (my|your) friend|friends with)\b/],
  ['who', /\b(do you know who i am|know me|recogni[sz]e me|heard of me|i am famous)\b/],
  ['time', /\b(what time|the time|what day is|what is the date)\b/],
  ['police', /\b(police|cops?|feds|officers?|prison|jail|arrested)\b/],
  ['life', /\b(meaning of life|believe in god|point of (it|life|anything)|afterlife|happy with your life|what matters|are you happy)\b/],
  ['flirt', /\b(i love you|love you|marry me|kiss|date me|go out with me|your number|on a date|hot stuff|you are (hot|sexy|fit)|hey (beautiful|gorgeous|sexy|handsome)|flirt|be mine|cuddle|hug)\b/],
];
/** What was that? */
export function read(raw: string): Heard {
  const s = tidy(raw), ask = /\?/.test(raw) || /^(do|does|did|are|is|was|were|have|has|can|could|would|will|what|who|where|when|why|how|which)\b/.test(s), q = s.replace(/\?/g, '').trim(), words = q.split(' ').filter(Boolean).length;
  const got = (topic: Topic, word = '', harsh = 0): Heard => ({ topic, word, harsh, ask, n: Number(/\$? ?(\d{1,6})/.exec(q)?.[1] ?? 0) });
  if (!q) return got('say');
  const self = /\b(i am|i feel|i was|am i|my)\b/.test(q), not = /\b(not|never|is not|are not)\b/.test(q);
  for (const [t, re] of RULES.slice(0, 5)) { const m = re.exec(q); if (m && !(t === 'threat' && /\bdo not|will not|never\b/.test(q))) return got(t, m[0]); }
  const hush = RULES[5][1].exec(q); if (hush) return got('hush', hush[0], /fuck|piss|screw|hate/.test(hush[0]) ? 2 : 1);
  const rude = new RegExp(`\\b(${RUDE})s?\\b`).exec(q), aimed = /\b(you|your|yourself)\b/.test(q) || (words <= 3 && !ask);
  if (rude && aimed && !(self && !/\byou\b/.test(q)) && !not && !(rude[1] === 'joke' && !/you are (a|such)/.test(q))) return got('insult', rude[1], new RegExp(`^(${HARD})$`).test(rude[1]) ? 3 : 2);
  const love = RULES.find((r) => r[0] === 'flirt')![1].exec(q); if (love) return got('flirt', love[0]);
  const mild = new RegExp(`\\byou are (?:so |very |really |a bit |too |just |such a |a )*(${MILD})\\b`).exec(q); if (mild && !not) return got('insult', mild[1], 1);
  const kind = new RegExp(`\\b(?:you are|you look|you seem|your \\w+ (?:is|are|looks?))\\b.{0,14}\\b(${NICE})\\b`).exec(q) ?? /\bi (?:really )?(?:like|love) your ([a-z]+)/.exec(q) ?? /\b(?:nice|lovely|great|cool|good) (hat|coat|hair|shoes|smile|eyes|jacket|shirt|bag|dress|face|voice|glasses|outfit)\b/.exec(q);
  if (kind && !/\b(are you|do you)\b/.test(q)) return not ? got('insult', `not ${kind[1]}`, 1) : got('praise', kind[1]);
  if (rude && not && aimed) return got('praise', `not ${rude[1]}`);
  let m = /\b(?:favourite|best) ([a-z]+)/.exec(q); if (m && ask && !/food|meal|dinner/.test(m[1])) return got('fav', m[1]);
  m = /^what\b/.test(q) ? null : /\bdo you (?:like|love|enjoy|hate) (?!me\b|your job)(.+)/.exec(q); if (m) return got('like', m[1].split(' ').slice(0, 3).join(' '));
  for (const [t, re] of RULES.slice(6)) { const hit = re.exec(q); if (hit) return got(t, t === 'myname' ? hit[2] : hit[0]); }
  if (/\b(bye|goodbye|see you|see ya|later|got to go|have to go|good night|farewell|take care|i am off)\b/.test(q)) return got('bye');
  if (/\b(thanks|thank you|appreciate it|much obliged)\b/.test(q)) return got('thanks');
  if (/^(yes|yeah|yep|yup|sure|ok|okay|of course|definitely|absolutely|please|go on|why not|i would love to|sounds good|alright|all right|fine|deal|let us( go)?)\b|^i (do|am|would|will)$/.test(q) && words <= 6) return got('yes');
  if (/^(no|nope|nah|never|not really|no thanks|maybe later|not (now|today)|i do not|i am not)\b/.test(q) && words <= 6) return got('no');
  if (/^(why|how come|why not|what for|what do you mean|really|seriously|is that so|huh|what|pardon|excuse me)$/.test(q)) return got('why');
  if (/^(and|tell me more|go on|more|what (else|happened)|then what|and then|carry on|and you|what about you|you)\b.{0,8}$/.test(q)) return got('more');
  if (/^(lol|lmao|ha(ha)*h?|hehe|rofl|heh|funny|that is funny)\b/.test(q)) return got('laugh');
  if (/^(hi|hey|hello|hiya|yo|good (morning|afternoon|evening|day)|howdy|greetings|alright|oi|hola|excuse me)\b/.test(q) && words <= 5) return got('hello');
  m = /\bwhat do you think (?:of|about) (.+)/.exec(q) ?? /\b(?:thoughts|opinion) on (.+)/.exec(q); if (m) return got('think', m[1].split(' ').slice(0, 4).join(' '));
  m = /\b(?:have you ever|did you ever) (.+)/.exec(q); if (m) return got('ever', m[1].split(' ').slice(0, 5).join(' '));
  m = /^(?:can|could|would|will) you (.+)/.exec(q); if (m) return got('can', m[1].split(' ').slice(0, 5).join(' '));
  m = /\bi (?:really |just )?(?:like|love|enjoy|want|need|have|hate|miss|got) (?:a |an |the |to |some )?(.+)/.exec(q); if (m) return got('ilike', m[1].split(' ').slice(0, 3).join(' '));
  m = /\bi (?:am|feel) (?:so |very |really |a bit |feeling |a |an )*(\w+)/.exec(q); if (m) return got('iam', m[1]);
  return got(ask ? 'ask' : 'say', thingIn(q));
}
/** Which of these did they mean, if any? For people who already have something particular to say. */
export function matchChoice(raw: string, labels: string[]): number {
  const set = (s: string): Set<string> => new Set(tidy(s).replace(/[?$]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !JUNK.has(w)).map((w) => w.replace(/(ing|ed|s)$/, ''))), mine = set(raw);
  if (!mine.size) return -1;
  let best = -1, top = 0.49;
  labels.forEach((l, i) => { const q = set(l); let n = 0; for (const w of mine) if (q.has(w)) n++; const v = n / Math.max(1, Math.min(mine.size, q.size)); if (v > top) { top = v; best = i; } });
  return best;
}

// ---------------------------------------------------------------- Answering
export interface Chat { said: Topic[]; rude: number; waiting: 'name' | 'home' | 'day' | 'like' | null; last: Topic | null; asked: number; home: boolean; about: string }
export const newChat = (): Chat => ({ said: [], rude: 0, waiting: null, last: null, asked: 0, home: false, about: '' });
export type Deed = NonNullable<Answer['does']> | 'slap' | 'invite' | 'rob' | 'bye';
export interface Reply { text: string; by: number; does?: Deed; cost?: number; learn?: string; you?: string; treat?: boolean }
export interface Speaker { b: Being; m: Memory & { you?: string; k?: string }; fem: boolean; staff?: boolean; atHome?: boolean }
const KEEP_TO_MYSELF = ['"That is a long one. Ask me when I know your name."', '"We have only just met. I will tell you about the weather, if you like."', 'They look at something behind you. "Maybe another time."'];
const AGAIN = ['"You asked me that. Are you all right?"', '"Same answer as before. I have not changed much since."', '"Did you write that down the first time?"'];
const COLD_SHORT = ['"Mm."', '"If you say so."', '"Right."', 'A shrug with one shoulder. They are saving the other one.'];
const ASK_BACK: [Chat['waiting'], string][] = [['name', '"What do they call you, anyway?"'], ['day', '"And you? How is your day going?"'], ['like', '"What do you do for fun, when you are not talking to strangers?"']];

/** One line from you, one answer from them. */
export function converse(w: Speaker, raw: string, c: Scene, t: Chat, rnd: () => number = Math.random): Reply {
  const { b, m } = w, l = lifeOf(b), h = read(raw), T = b.t, mood = moodOf(b, c.day, gloomOf(c)), r = rnd(), pick = (x: readonly string[]): string => at(x, rnd());
  const again = t.said.includes(h.topic), warm = T.warmth >= 45, trust = m.f + t.said.length * 3 + (T.talk - 50) / 4 + (T.warmth - 50) / 4, was = t.waiting;
  t.waiting = null;
  const done = (text: string, by: number, more: Partial<Reply> = {}): Reply => {
    t.last = h.topic; if (!t.said.includes(h.topic)) t.said.push(h.topic);
    let say = text;
    const after = m.f + by, free = !more.does && !w.staff && !c.inside && !w.atHome;
    if (free && !t.home && after >= 24 && T.warmth > 36 && t.said.length > 2 && by > 0 && rnd() < 0.55) { t.home = true; t.waiting = 'home'; say += ' "Listen, I am only round the corner. Do you want to come in for a cup of tea?"'; }
    else if (!more.does && by > 0 && t.asked < 3 && T.talk > 38 && rnd() < 0.42) { const a = ASK_BACK.filter((q) => !(q[0] === 'name' && m.you))[t.asked % (m.you ? 2 : 3)]; if (a) { t.asked++; t.waiting = a[0]; say += ` ${a[1]}`; } }
    return { text: say, by, ...more };
  };
  const tell = (key: string, text: string, by: number, deep = 0): Reply => {
    if (again) return done(`${pick(AGAIN)}`, 0);
    if (trust < deep) return done(pick(KEEP_TO_MYSELF), 1);
    if (T.warmth < 24 && m.f < 10) return done(`${text.split(/(?<=[.?!])\s/)[0].replace(/"?$/, '"')}`, by - 1, key ? { learn: key } : {});
    return done(text, by, key ? { learn: key } : {});
  };
  // Something they asked you first
  if (was === 'home' && h.topic === 'yes') return done(pick(['"Good. It is this way. Mind the third step, it is not really a step."', '"Come on then. I will put the kettle on. Do not look at the hallway."']), 6, { does: 'invite' });
  if (was === 'home' && h.topic === 'no') return done('"No, no. Of course. Another time." They look at their shoes, but only briefly.', -1);
  if (was === 'name' && ['say', 'ask', 'iam', 'ilike'].includes(h.topic)) { const n = /^(?:i am |it is |its )?([a-z][a-z-]{1,13})\b/.exec(tidy(raw))?.[1]; if (n && !JUNK.has(n)) return named(n); }
  if (was === 'day' && ['say', 'iam', 'yes', 'no', 'how', 'ilike', 'praise'].includes(h.topic)) { const bad = /\b(bad|awful|terrible|sad|tired|rubbish|horrible|not (good|great|well)|no|lonely|stressed)\b/.test(tidy(raw)); return done(bad ? (warm ? '"Oh, I am sorry. Some days you just have to get to the end of and shut the door on."' : '"Hm. Same."') : (warm ? '"Good. I am glad. Somebody ought to be having one."' : '"Well. Do not spread it around."'), 5); }
  if (was === 'like' && ['say', 'ilike', 'iam', 'hobby'].includes(h.topic)) return done(hash(b.seed, wordHash(h.word)) > 0.5 ? `"${cap(h.word || 'that')}? Really? My cousin was the same. We never got them back."` : `"I have always wanted to try ${h.word || 'that'}. I have always wanted other people to go first."`, 5);
  function named(n: string): Reply { const N = cap(n); return done(m.you === N ? `"I know. You said, ${N}."` : warm ? `"${N}. That is a good name. You look like ${an(N)}." They say it once more, quietly, so as to keep it.` : `"${N}. Fine. I will probably forget it." They will not.`, 6, { you: N }); }

  const act = (a: Parameters<typeof answerTo>[2]): Answer => answerTo(b, m, a, c, rnd);
  switch (h.topic) {
    case 'low': return done('They stop, put down whatever they were holding, and look at you properly. "Hey. I am glad you said that out loud. Please do not carry it by yourself. Tell somebody you trust, today, or ring a helpline, they are there all night and they are kind. I will stand here with you until you do."', 6);
    case 'hello': { if (c.mark && !again && rnd() < 0.6) return done(pick(['"What happened to your FACE? That is a whole hand."', 'They look at your cheek, and count the fingers. "Who did you say what to?"', '"Somebody has signed you."']), 0); if (again) return done(pick(['"Hello again. Still me."', '"We did this bit."', '"Hello. Hello. Yes?"']), 0); const a = act('hello'); return done(m.you && !a.does && m.f > 6 ? `${a.text} "${m.you}, isn't it?"` : a.text, a.by, { does: a.does }); }
    case 'how': { if (again) return done(pick(AGAIN), 0); const a = act('day'); return done(a.text, a.by); }
    case 'myname': return JUNK.has(h.word) ? done('"That is not a name, that is a noise."', 0) : named(h.word);
    case 'name': return again ? done(`"Still ${b.first}."`, 0) : done(warm ? `"${b.name}. ${b.first} will do."` : `"${b.first}. Why, who is asking?"`, 3);
    case 'job': { if (again) return done(pick(AGAIN), 0); const a = act('job'); return done(a.text, a.by); }
    case 'family': return again && !t.about.includes('f') ? (t.about += 'f', done(l.more, 8, { learn: 'f' })) : again ? done('"You know more about it than my dentist does now."', 1) : tell('f', l.hurt ? `${warm ? 'It takes them a moment. ' : ''}${l.family}` : l.family, l.hurt ? 9 : 6, l.hurt ? 6 : -30);
    case 'from': return tell('', `"${cap(l.from)}."`, 4);
    case 'love': return tell('l', ({ single: '"Single. I had a plant. Even the plant left."', married: `"Married. ${l.partner}. ${Math.floor(4 + hash(b.seed, 331) * 22)} years. We have one argument, and we just keep adding to it."`, divorced: '"Divorced. We are much better at it than we were at being married."', widowed: `"I was married. ${l.partner} died, a few winters ago." They turn a ring round, once. "It is all right. I like it when people ask."`, seeing: `"I am seeing someone. ${l.partner}. It is new. I have bought a second towel."`, tangled: '"It is complicated. There is a spreadsheet."' })[l.love], l.love === 'widowed' ? 8 : 4, l.love === 'widowed' ? 4 : -20);
    case 'kids': return tell('l', l.kids ? `"${['', 'One. It feels like more', 'Two. They have formed an alliance', 'Three. I have not finished a sentence since'][l.kids]}. ${at(FIRST, hash(b.seed, 333))} is the ${l.kids > 1 ? 'loud one' : 'name'}."` : warm ? '"No children. I am an excellent aunt or uncle to several people who are not related to me."' : '"No."', 4);
    case 'dream': return tell('d', `"Do not laugh. I want to ${l.dream}."`, 7, -6);
    case 'fear': return tell('a', `"${cap(l.fear)}."`, 5, -10);
    case 'secret': return tell('', `They check over one shoulder, and then the other. "${l.secret}."`, 9, 20);
    case 'hobby': return tell('', `"I ${l.hobby}."`, 6);
    case 'food': return tell('e', `"${cap(l.food)}. Every time. I would not even look at a menu."`, 5);
    case 'pet': return tell('p', l.pet ? `"I have ${l.pet}."` : '"No pets. I had a spider, but it was not an arrangement we had discussed."', 5);
    case 'age': return done(pick(['"Old enough to know better. Young enough to do it anyway."', '"I stopped counting when it stopped being good news."', '"Guess. No, do not guess."']), 1);
    case 'live': return w.atHome ? done('"Here. You are standing on it."', 1) : done(m.f > 14 ? '"Just round the corner. Blue door, it sticks. You should come by."' : '"Near enough. Not near enough to say."', m.f > 14 ? 3 : -2);
    case 'visit': if (w.atHome) return done('"You are IN my house."', 1); if (w.staff || c.inside) return done(c.inside ? '"You live forty feet from me. I can hear you snore."' : '"I am working. And no."', 0); return m.f >= 18 && T.warmth > 24 ? done(pick(['"You know what? Yes. Come on. It is not far."', '"I was hoping somebody would ask. The kettle has been bored."']), 5, { does: 'invite' }) : done(m.f < -8 ? '"I would sooner invite the damp."' : '"I have known you for four minutes. Buy me a coffee first."', m.f < -8 ? -4 : -1);
    case 'mine': return done(m.f >= 30 ? '"I would like that. Not today, I look like this. But ask me again."' : '"That is what the man in the documentary said."', m.f >= 30 ? 3 : -3);
    case 'drink': return m.f < -10 ? done('"With YOU?"', -1) : again ? done('"Another one? I will be awake until Thursday."', 0) : done(pick(['"Go on, then." You walk to the van on the corner and back. It is terrible coffee. It is quite nice, having it with somebody.', '"I would love one." They blow on it for a long time, and tell you about a cup they had once in a station.']), 11, { cost: 12, treat: true });
    case 'gift': { const n = Math.max(5, Math.min(h.n || 40, 5000)); if (T.honest > 74 && m.f < 20) return done('"No, thank you. I would only wonder what it was for." They mean it kindly.', 5); return done(n >= 500 ? `They count it. They count it again. "Is this... ${n >= 2000 ? 'are you being followed?' : 'real?'}" It goes away very slowly, in case you change your mind.` : warm ? '"For me? Really? You have no idea what this week has been."' : 'It is counted, twice, and it goes in a pocket. "Ta."', Math.min(34, 8 + Math.round(Math.sqrt(n) * 1.1)), { cost: n }); }
    case 'borrow': return done(m.f > 35 ? '"I have got nine dollars and a voucher. You can have the voucher."' : c.fame > 40 ? '"YOU want money? From ME? You are on the side of a bus!"' : '"I was about to ask you."', -2);
    case 'joke': { const a = act('joke'); return done(again ? '"One is a joke. Two is a cry for help."' : a.text, again ? -1 : a.by); }
    case 'rumour': { const a = act('rumour'); return done(a.text, a.by); }
    case 'weather': return done(c.wet ? (warm ? '"I like it when it comes down like this. Everybody runs, and nobody gets anywhere drier."' : '"It is wet. Well spotted."') : ({ winter: '"Cold enough to see what you are saying."', summer: '"I have stuck to three chairs today."', spring: '"It has turned, hasn\'t it? You can smell it. That, or the harbour."', autumn: '"Lovely light. Everything looks like it is being remembered."' }[c.season] ?? '"Mustn\'t grumble. I will, though."'), 3);
    case 'where': return done(warm ? `"${cap(h.word.split(' ').slice(-1)[0] || 'that')}? Look on your map, that is what I do. Then I go the other way, and I find it."` : '"Do I look like a sign?"', 1);
    case 'thanks': return done(warm ? '"Any time. Well. Not ANY time."' : '"Do not mention it. Really."', 3);
    case 'ofme': return done(m.f > 35 ? '"You are one of my favourite people, and I do not have a long list."' : m.f > 10 ? '"I think you are all right. I have not worked out what you want yet."' : m.f < -10 ? '"I think about you as little as I can."' : '"I do not know you well enough to have gone off you."', m.f > 10 ? 4 : 1);
    case 'who': return done(c.fame > 45 ? '"Everybody knows who you are. My MOTHER knows who you are, and she thinks it is still last year."' : m.you ? `"You are ${m.you}. You told me."` : '"Should I?"', 1);
    case 'real': return done(pick(['"I have a mortgage and a bad knee. Would anybody make that up?"', '"I pinched myself this morning, and I said a word. So yes."', '"I sometimes feel as if I only exist when somebody is looking at me. But that is just this street."']), 2);
    case 'time': return done(`"${Math.floor(c.hour)} o'clock, or near enough. This watch was a gift from somebody who did not like me."`, 1);
    case 'police': return done(c.wanted ? '"I have not seen anything. I did not see you. Who said that?"' : T.honest > 60 ? '"They do their best. I would not want the job. The hats alone."' : '"Keep your voice down when you say that word."', 1);
    case 'life': return done(warm ? '"I think it is mostly turning up. And soup. Turning up with soup, if you can."' : '"Forty-two buses, and none of them yours."', 5);
    case 'laugh': return done(T.warmth > 40 ? 'They laugh too, a beat late, and it surprises both of you.' : '"What? What is funny?"', T.warmth > 40 ? 3 : 0);
    case 'sorry': { if (m.f > -6 && !t.rude) return done('"What for? What have you done?"', 1); const a = act('sorry'); if (a.by > 5) t.rude = 0; return done(a.text, a.by); }
    case 'praise': { if (again && t.said.filter((q) => q === 'praise').length && r < 0.4) return done('"All right, that is two. What do you want?"', 1); const a = act('praise'), x = h.word.replace(/^the /, 'the '); return done(/^not /.test(h.word) ? `"${cap(h.word)}. I will have it put on a cushion."` : warm ? (/^(hat|coat|hair|shoes|smile|eyes|jacket|shirt|bag|dress|face|voice|glasses|outfit)$/.test(x) ? `"My ${x}? Oh! It is only old. But thank you. I am going to go home and look at my ${x} now."` : r < 0.5 ? `"${cap(x)}! Me?" They stand up slightly straighter for the rest of the conversation.` : a.text) : a.text, a.by); }
    case 'flirt': if (w.staff) return done('"I am at work." But they check their reflection in something.', 0); return m.f >= 16 && T.warmth > 34 && l.love !== 'married' && l.love !== 'seeing' ? done(pick(['They go pink from the collar up. "Do you talk to everybody like this? Do not answer that."', '"Careful. I might believe you."']), 7) : l.love === 'married' || l.love === 'seeing' ? done(`"That is very sweet. ${l.partner} is bigger than you."`, 0) : t.said.includes('flirt') ? done('"I said no, nicely. That was the nice one."', -10, T.nerve > 40 && w.fem ? { does: 'slap' } : { does: 'leave' }) : done('"Steady. You do not even know my surname."', -3);
    case 'crude': t.rude += 2; return done(w.fem ? '"I BEG your pardon?"' : '"Absolutely not. No. Goodbye."', -30, { does: w.staff ? 'leave' : w.fem && T.nerve > 18 ? 'slap' : 'leave' });
    case 'rob': return T.nerve > 66 ? done('"No." They seem to be as surprised by it as you are.', -35, { does: T.temper > 45 ? 'fight' : 'police' }) : done('"All right. ALL RIGHT. Please do not."', -45, { does: w.staff || c.inside ? 'leave' : 'rob' });
    case 'threat': t.rude += 2; return T.temper + T.nerve > 104 ? done(pick(['"Go on, then."', '"I grew up with four brothers," they say, putting their bag down. "Pick a hand."']), -35, { does: 'fight' }) : T.honest > 55 && T.nerve > 34 ? done('They already have the phone to their ear. "Yes, hello. Police, please."', -35, { does: 'police' }) : done('They back away with both hands up, and then they are not backing away, they are running.', -35, { does: 'leave' });
    case 'hush': case 'insult': return offend(h);
    case 'like': { const x = h.word || 'it', y = hash(b.seed, wordHash(x)); return done(y > 0.66 ? `"I LOVE ${x}. Do not start me off, I have a bus at six."` : y > 0.36 ? `"${cap(x)}? I can take it or leave it. I usually take it."` : `"No. ${cap(x)} and I had a falling out, a long time ago."`, 4); }
    case 'fav': { const x = h.word, y = (l0: string[]): string => at(l0, hash(b.seed, wordHash(x))); return done(`"${/colou?r/.test(x) ? y(['Green. The dark one, like a bottle', 'Yellow. People are rude about yellow', 'Blue, but only in the evening', 'Red. My gran said red was for people with something to say']) : /song|music|band/.test(x) ? y(['Anything with a trumpet that sounds sorry', 'Whatever was playing the night I moved here', 'I like the quiet bit before the song starts']) : /film|movie|show/.test(x) ? y(['The one with the train. They nearly meet', 'I like the old ones, where they talk fast and nobody gets wet', 'Anything where the dog is all right']) : /place|spot/.test(x) ? y(['The end of the pier, in the rain', 'The top deck, at the front', 'The laundrette. It is warm, and nobody asks']) : /season|time/.test(x) ? y(['Autumn. It is the only one that tidies up after itself', 'Early. Before anybody has had an idea']) : y([`I have never ranked them. I might start with a list`, `You cannot ask me to choose a ${x}. The others would find out`, `The first one. It is always the first ${x}`])}."`, 4); }
    case 'think': { const x = h.word || 'that', y = hash(b.seed, wordHash(x)); return done(T.talk < 28 ? `"${cap(x)}." They consider it. "No."` : y > 0.6 ? `"${cap(x)}? I am in favour. I would vote for ${x}."` : y > 0.3 ? `"I used to have a strong opinion about ${x}. Then I met some."` : `"I do not trust ${x}. I could not tell you why. It is a feeling I get in the elbows."`, 3); }
    case 'ever': { const y = hash(b.seed, wordHash(h.word)); return done(y > 0.6 ? '"Once. There were witnesses. There is a photograph, and it is not in my possession."' : y > 0.3 ? '"Not yet. Ask me at the weekend."' : '"Never. And I have had offers."', 4); }
    case 'can': return done(warm && m.f > 20 ? `"For you? I will give it a go. No promises, and mind your eyes."` : pick([`"I could. I am choosing not to, and it feels wonderful."`, '"I can not even do my own, love."', '"Is this for a television programme?"']), 1);
    case 'iam': { const x = h.word; return done(/sad|lonely|tired|lost|scared|broke|sick|ill|hurt|stressed|upset|depressed|bored|cold|hungry/.test(x) ? (warm ? `"${cap(x)}? Oh, love. Have you eaten? It does not fix it, but it takes the edge off."` : `"Who isn't ${x}?"`) : /happy|good|great|fine|rich|famous|excited|well/.test(x) ? (warm ? `"Good! ${cap(x)} suits you."` : `"${cap(x)}. Must be nice."`) : `"${cap(x)}, are you? I would not have said so. But I would not have said anything, normally."`, 4); }
    case 'ilike': return done(hash(b.seed, wordHash(h.word)) > 0.5 ? `"${cap(h.word)}? Me too. I do not meet many of us."` : `"${cap(h.word)}. Each to their own. Mine is in the shed."`, 4);
    case 'yes': return done(warm ? '"That is the spirit. I have forgotten what we were agreeing about."' : '"Good. Fine."', 1);
    case 'no': return done(warm ? '"Fair enough. I like a person who knows their mind."' : '"Suit yourself."', 0);
    case 'why': case 'more': if (t.last === 'family' && !t.about.includes('f')) { t.about += 'f'; return done(l.more, 8, { learn: 'f' }); } if (t.last === 'dream') return done('"Because I told somebody I would, once, and they laughed, and I have been meaning to win that argument ever since."', 5); if (t.last === 'love' && l.kids) return done(`"There is ${l.kids > 1 ? 'the children' : 'our kid'}, too. ${at(FIRST, hash(b.seed, 333))}. Draws on everything."`, 5, { learn: 'l' }); if (t.last === 'fear') return done('"I was six. There was an incident. I would like to leave it there."', 3); return done(T.talk > 45 ? `"Well, since you ask. I ${l.hobby}. That is most of it, really."` : '"That was all of it."', 3);
    case 'bye': return done(m.f > 24 ? `"Look after yourself${m.you ? `, ${m.you}` : ''}. I mean it."` : warm ? '"Look after yourself."' : '"Right."', 1, { does: 'bye' });
    default: {
      const x = h.word;
      if (T.warmth < 28 && m.f < 10 && r < 0.6) return done(pick(COLD_SHORT), 0);
      if (!x) return done(pick(['"Say that again, slower, as if I were a dog."', '"I heard all of those words."', 'They tilt their head, politely, like a person looking at modern art.']), 0);
      const y = hash(b.seed, wordHash(x));
      return done(h.ask ? (y > 0.5 ? `"${cap(x)}? You are asking the wrong person. I once got lost in a lift."` : `"That is a very good question. ${cap(x)}. I am going to think about that at the worst possible time."`)
        : y > 0.75 ? `"${cap(x)}! You are the second person to say that to me this week."` : y > 0.5 ? `"I knew somebody who was all about ${x}. Lovely funeral."` : y > 0.25 ? `"${cap(x)}," they repeat, nodding, like somebody tasting soup.` : `"I will be honest, you lost me at ${x}. But I am enjoying it."`, 2);
    }
  }
  /** Nobody has to stand there and take it. */
  function offend(q: Heard): Reply {
    const n = ++t.rude, x = q.word, anger = T.temper + q.harsh * 16 + n * 20 - m.f * 0.35 + (mood.v < -0.16 ? 12 : 0), by = -10 - q.harsh * 7;
    const echo = q.topic === 'insult' ? [`"${cap(x)}." They say it back to you, slowly, to see how you like it.`, `"${cap(x)}? Is that the best you have got?"`, `"Did you just call me ${/^(boring|annoying|silly|weird|old|short|slow|rude|mean|bad|dull|odd|stupid|dumb|ugly|fat|pathetic|worthless|disgusting|useless|horrible|awful|gross|smelly|hideous|lazy|not .*)$/.test(x) ? x : an(x)}?"`] : ['"Excuse me?"', '"What did you say to me?"', '"Say that again. Go on."'];
    if (w.staff) return n > 2 ? done('"That is enough. We are finished here."', by, { does: 'leave' }) : done(pick(['"I get called worse before breakfast."', '"I am going to pretend you did not say that. Once."']), by);
    if (q.harsh === 1 && n === 1 && anger < 96) return done(pick(echo), by);
    if (w.fem && !c.inside) {
      if (T.nerve > 20 || n > 1) return done(pick(echo), by - 6, { does: 'slap' });
      return done('Her face does something small and terrible. She does not say anything at all. She just goes.', by - 6, { does: 'leave' });
    }
    if (anger > 100 && T.nerve > 44) return done(pick(['"Right! RIGHT!" The coat is coming off.', '"I have had a DAY," they say, very quietly, and make a fist.', `${pick(echo)} The bag goes down on the pavement.`]), by - 8, { does: 'fight' });
    if (anger > 92 && T.nerve > 34 && !c.inside) return done(pick(echo), by - 6, { does: 'slap' });
    if (n > 2 || T.nerve < 34) return done(pick(['"I do not have to listen to this." And they do not.', '"I hope somebody is kind to you today. I am not going to be."']), by, { does: 'leave' });
    return done(r < 0.5 ? pick(echo) : pick(['"Wow. All right." They look like they are going to think about that at three in the morning.', '"That was unkind, and also not very good."']), by);
  }
}
