// Who you were, what happened to the Marigold, and the lives of the people you meet.

import { GULL, WRECK } from './port';
import { homeEntrance } from './places';
import { undercroftDoor } from './crime';

export type OriginId = 'dock' | 'heir' | 'medic' | 'runaway';

export interface Origin { id: OriginId; name: string; line: string; past: string; perk: string }

/** Your mother, Jo Carrow, was the engineer on the Marigold. These are the four ways life went after that. */
export const ORIGINS: Origin[] = [
  {
    id: 'dock', name: 'Dock kid', line: 'Rosa from the fish market took you in.',
    past: 'You were six. Rosa found you on the quay the morning after, still holding a flask of tea for your mother. You grew up above the fish market, gutting mackerel before school, and you can still tie a bowline in the dark.',
    perk: 'Your catch sells for 20% more, boat hire is 25% off, and you already own a rod.',
  },
  {
    id: 'heir', name: 'Fallen heir', line: 'Edmund Ashworth raised you, then cut you off.',
    past: 'A black car came for you a week after the funeral. The richest man in Averon made you his ward and never said why. Good schools, cold dinners. On your twenty-first birthday you asked him one question about the Marigold, and by evening your bags were on the drive.',
    perk: 'You kept $1,500 and good manners: everyone you befriend warms to you faster.',
  },
  {
    id: 'medic', name: 'Ex-medic', line: 'Dr. Reyes fostered you. You drove an ambulance for five years.',
    past: 'Dr. Reyes signed the papers the same day she signed the last of the death certificates. You learned to stitch at her kitchen table. You were good at the job, until the night you were four minutes late, and handed in your badge.',
    perk: 'You heal twice as fast and hospital bills are halved.',
  },
  {
    id: 'runaway', name: 'Runaway', line: 'Three care homes, then the street.',
    past: 'They split you from everyone who knew your name. At fifteen you went out of a window with a coat and a tin of coins. A steel door by the docks opened that winter, a woman gave you soup, and nobody asked for papers.',
    perk: 'You know how to move goods: jobs paid in dirty cash pay 15% more.',
  },
];

export interface StorySave {
  origin?: OriginId;
  /** Which step of the main story you are on. */
  step: number;
  /** How many parts of each person's story you have heard, and when you last heard one. */
  heard: Record<string, number>;
  at: Record<string, number>;
  items: string[];
  ending?: Ending;
}
export type Ending = 'truth' | 'money' | 'law';
export const newStory = (): StorySave => ({ step: 0, heard: {}, at: {}, items: [] });

// ---------------------------------------------------------------- The Marigold

export interface Line {
  who: string;
  text: string | ((o: OriginId) => string);
  /** What you can answer. A reply is spoken back before the story moves on. */
  say?: { label: string; reply?: string; end?: Ending }[];
}

export interface StoryStep {
  id: string;
  chapter: number;
  goal: string;
  hint: string;
  /** Somebody to talk to (dialogue key), or a place to go. */
  who?: string;
  at: { x: number; z: number; r?: number; boat?: boolean };
  /** What the button says when you get there. */
  act?: string;
  gives?: string;
  lines: Line[];
  recap: string;
}

export const CHAPTERS = ['The umbrella', 'Eleven minutes of dark', 'What the sea kept', 'The living', 'Seat fourteen'];

const PUB = { x: -25, z: 26 };
const door = undercroftDoor(), estate = homeEntrance('grand_estate');

export const STEPS: StoryStep[] = [
  {
    id: 'umbrella', chapter: 0, who: 'bartender', at: PUB,
    goal: 'Ask Marco about the umbrella', hint: 'He tends bar at The Gilded Lion. Somebody left something there with your name on it.',
    gives: 'Ferry ticket, seat 14',
    lines: [
      { who: 'Marco', text: 'That expensive umbrella nobody claimed? I finally read the tag. It has your name on it. Not a guest name. Yours, full and spelled right.', say: [{ label: 'Who left it?', reply: 'Never saw a face. Wet coat, paid in coins, sat where you can see the door. Gone before I turned round.' }, { label: 'Is this a joke?', reply: 'I joke about the weather and about Dave. Not about this. Look at it.' }] },
      { who: 'Marco', text: 'There was a paper rolled up in the handle. An old ferry ticket. The Marigold, seat fourteen. Dated the night she went down.', say: [{ label: 'My mother was on that ferry.', reply: 'I know. Everyone on this street over forty knows. Nobody says it, that is all.' }] },
      { who: 'The ticket', text: 'On the back, in handwriting you last saw on a lunch box: "Ask who turned off the light."', say: [{ label: 'Keep the ticket.' }] },
      { who: 'Marco', text: 'Tom was on the quay that night. Fifty years on that stool and it is the one story he will not tell. Maybe he will tell you.' },
    ],
    recap: 'Someone left an umbrella for you at The Gilded Lion. In the handle was a ticket for the Marigold, seat fourteen, with your mother\'s writing on it: "Ask who turned off the light."',
  },
  {
    id: 'tom', chapter: 0, who: 'tom', at: PUB,
    goal: 'Show Old Tom the ticket', hint: 'He is in his usual seat at The Gilded Lion.',
    lines: [
      { who: 'Old Tom', text: 'Put that away. No. Give it here. Oh, Jo.', say: [{ label: 'You knew her.', reply: 'She fixed my outboard for a bag of plums. Best engineer this port ever had, and she sang while she worked. Terribly.' }] },
      { who: 'Old Tom', text: 'They told the inquiry she struck a rock. I told them what I heard. I heard a bang first. Then the lights on her went out, and then the rock.', say: [{ label: 'What did the inquiry say?', reply: 'That I had been drinking. I had not. I started that night.' }, { label: 'Why keep quiet for so long?', reply: 'A man in a good coat bought my mortgage the next morning. I never asked him to. I never gave it back, either.' }] },
      { who: 'Old Tom', text: 'And Gull light was dark. Never been dark in a hundred years. Go and see Ines Varga at the harbour. She was the junior on duty. She has had nineteen years to think about it.' },
    ],
    recap: 'Old Tom heard a bang before the Marigold struck, and swears the lighthouse on Gull Island was dark. He was paid to be quiet about it.',
  },
  {
    id: 'ines', chapter: 1, who: 'ines', at: { x: 113, z: 201 },
    goal: 'Speak to Captain Varga at the port', hint: 'She stands outside the harbour office on the quay.',
    lines: [
      { who: 'Captain Varga', text: 'You have her way of standing. I wondered if you would ever walk onto this quay and ask me.', say: [{ label: 'What happened to the log?', reply: 'You are direct. So was she. The log for that night has one page missing, cut with a blade. I reported it. I was moved to night shifts for two years.' }] },
      { who: 'Captain Varga', text: (o) => o === 'dock' ? 'I used to see you on Rosa\'s step, counting boats back in. You always counted one too many. I never knew what to say to you.' : 'I signed her out myself. Forty-one aboard, calm sea, good engine. I have gone over it every night since.', say: [{ label: 'Who could have put out the light?', reply: 'Only the keeper. Bram Tolley. He never came ashore again. Not once in nineteen years.' }] },
      { who: 'Captain Varga', text: 'Sol runs the ferry out to him. Tell Sol it is on my account today.' },
    ],
    recap: 'Captain Varga was the junior officer that night. The page in the harbour log was cut out. Only the lighthouse keeper could have put out the light.',
  },
  {
    id: 'bram', chapter: 1, who: 'bram', at: { x: -371, z: 609 },
    goal: 'Find Bram, the lighthouse keeper', hint: 'Take the ferry from the east side of the quay, or sail to Gull Island yourself.',
    gives: 'A page from the light log',
    lines: [
      { who: 'Bram Tolley', text: 'Nobody comes up this path but the post and the gulls. You are neither. You are Jo Carrow\'s child.', say: [{ label: 'You turned off the light.', reply: 'Yes. Eleven minutes. I have counted them every night since. I count them out loud, so the lamp can hear.' }, { label: 'I only want to understand.', reply: 'Then you are kinder than I have been. Sit down. I turned it off. Eleven minutes.' }] },
      { who: 'Bram Tolley', text: 'The telephone rang. A voice I knew said a launch was bringing something ashore that must not be seen, and that my boy\'s hospital bill was paid. I thought: eleven minutes. What harm is there in eleven minutes?', say: [{ label: 'Whose voice?', reply: 'Ashworth. The old man himself. He does not send people for the worst things. I will give him that.' }] },
      { who: 'Bram Tolley', text: 'I cut nothing out of my own log. Take the page. Time dark, time lit, who called. And if you want to know what was worth it, look in the wreck. She broke her back on the reef south of here, and she has never quite gone under.' },
    ],
    recap: 'Bram darkened the lighthouse for eleven minutes because Edmund Ashworth asked him to. He kept the page that proves it.',
  },
  {
    id: 'wreck', chapter: 2, at: { x: WRECK.x - 15, z: WRECK.z + 9, r: 24, boat: true }, act: 'Search the wreck',
    goal: 'Search the wreck of the Marigold', hint: 'You need a boat. The wreck sits on a reef far to the south. Hire one at the marina.',
    gives: 'A brass locker key',
    lines: [
      { who: 'The Marigold', text: 'She lies on her side, and the tide breathes in and out of her. In the hold the crates are still lashed down. They are not mail. They are packed in oiled paper, and stencilled: E.A. PRIVATE. NO MANIFEST.', say: [{ label: 'Look at the engine room.' }] },
      { who: 'The engine room', text: 'The hull is torn here, and the metal is bent outward. No rock did that. Something in the cargo went off, right beside the place where she worked.', say: [{ label: 'Look for anything of hers.' }] },
      { who: 'The engine room', text: 'Her tool roll hangs on its hook. Every spanner is in its loop. One pocket holds a brass key with a stamped tag: SHED 4, LOCKER 14. The lifeboat rack above it is empty, and the straps were not cut. They were undone. Neatly.', say: [{ label: 'Somebody got off.' }] },
    ],
    recap: 'The Marigold was carrying Ashworth\'s secret cargo, and it blew her side out. Your mother\'s key opens a locker in Shed 4. A lifeboat was launched, neatly, by someone who had time.',
  },
  {
    id: 'femi', chapter: 2, who: 'femi', at: { x: 176, z: 209 },
    goal: 'Ask Femi to open Shed 4', hint: 'He works by the big shed on the quay.',
    gives: 'Her tape',
    lines: [
      { who: 'Femi', text: 'Locker fourteen? My uncle told me never to clear that one. He said somebody would come with a key. I thought he was being poetic.', say: [{ label: 'Open it, please.', reply: 'Together, then. It feels wrong to stand behind you.' }] },
      { who: 'Femi', text: 'A coat. A flask. A tape recorder with one cassette. The batteries are long dead, but look, mine fit.', say: [{ label: 'Press play.' }] },
      { who: 'Jo, on the tape', text: 'This is Jo Carrow, engineer. There are crates in my hold that are not on my sheet, and they are sweating. I have told Mr Ashworth\'s man I will not sail with them. He says if I will not, somebody who does not know will. So I am sailing. If I can keep them cool, everybody gets home.', say: [{ label: 'Keep listening.' }] },
      { who: 'Jo, on the tape', text: 'If this goes wrong I want it known I was not careless. And tell my little one I counted the boats too.' },
      { who: 'Femi', text: 'I am sorry. I did not know her. But my uncle did say a boat came into the cove that night with no lights on. If anybody got off, that is where they went. Smugglers Cove, out east.' },
    ],
    recap: 'On her tape, your mother says she knew the cargo was unstable. She sailed so that nobody else would have to. That night an unlit boat came into Smugglers Cove.',
  },
  {
    id: 'kestrel', chapter: 3, who: 'kestrel', at: { x: 599, z: 681 },
    goal: 'Find whoever keeps Smugglers Cove', hint: 'Sail east. There is a small jetty in a bay on the near side of the island.',
    lines: [
      { who: 'Kestrel', text: 'You tie a good knot for a stranger. Hands where I can see them. What do you want?', say: [{ label: 'The night the Marigold sank.', reply: 'Then you had better come away from the water. Sound carries.' }] },
      { who: 'Kestrel', text: 'My father rowed out. No licence, no lights, no business being there. He brought in nine people. Forty-one aboard, they said on the news, forty-one lost. Nine of them sat in that shack and drank our soup.', say: [{ label: 'Why did nobody say so?', reply: 'Because two men came with a list and a bag of money. They said the living could have a new name each, or no name at all.' }] },
      { who: 'Kestrel', text: 'One of them would not take the money. An engineer, burned hands. She asked over and over about a child on a quay. They told her the child would be safe for exactly as long as she stayed dead.', say: [{ label: 'She is alive.', reply: 'She was alive when she left here. Vesper found her a name. Only Vesper knows it.' }] },
      { who: 'Kestrel', text: 'Go to the steel door by the docks. Do not knock like a customer. Say "nine for soup".' },
    ],
    recap: 'Nine people survived. Your mother was one of them. Ashworth\'s men told her you would be safe only while she stayed dead. Vesper gave her a new name.',
  },
  {
    id: 'vesper', chapter: 3, at: { x: door.x, z: door.z + 3, r: 5 }, act: 'Knock, and say "nine for soup"',
    goal: 'Go to the steel door and say "nine for soup"', hint: 'The Undercroft, in the harbour district. You do not need to be known there for this.',
    lines: [
      { who: 'Vesper, through the slot', text: 'Nobody has said that to me in a long time. Step into the light.', say: [{ label: 'Nine for soup.', reply: 'I heard you. Give me a moment. I am older than I sound.' }] },
      { who: 'Vesper', text: (o) => o === 'runaway' ? 'You were a thin little thing with a tin of coins. I knew who you were the moment you gave your name. I fed you and I told her you were fed. That was all I was allowed to do.' : 'I kept nine names in my head for nineteen years. Eight of them are buried now, under names their children do not know. One is not.', say: [{ label: 'Where is she?', reply: 'Closer than you would like. She left you an umbrella.' }] },
      { who: 'Vesper', text: 'She will not come in while Edmund Ashworth can still hurt you. So that is the last job. You have the log page, the key and the tape. Take them up to the big house and decide what they are worth.' },
    ],
    recap: 'Vesper has kept the secret all this time. Your mother left you the umbrella herself, but she will not come home while Ashworth can still hurt you.',
  },
  {
    id: 'ashworth', chapter: 4, at: { x: estate.x, z: estate.z + 1.5, r: 5 }, act: 'Ring for Edmund Ashworth',
    goal: 'Confront Edmund Ashworth', hint: 'The Ashworth Estate stands in Willow Heights, in the north of the city.',
    lines: [
      { who: 'Edmund Ashworth', text: (o) => o === 'heir' ? 'You came back. I had them keep your room. I know how that sounds. Sit, if you can bear to.' : 'I have been expecting somebody for nineteen years. I thought it would be a policeman. Sit, if you can bear to.', say: [{ label: 'Put the log page on the table.', reply: 'Bram kept it. Good. I always hoped one of us would be braver than I was.' }, { label: 'Play him the tape.', reply: 'Turn it off. Please. No. Leave it on.' }] },
      { who: 'Edmund Ashworth', text: 'It was blasting powder, for the new harbour. Old stock and no permits, and six weeks saved. Six weeks. Thirty-two people. I built a hospital wing with the same hands. It does not come off.', say: [{ label: 'You told my mother I would die.', reply: 'I told her you would be safe. She heard it properly.' }] },
      { who: 'Edmund Ashworth', text: 'You have the page, the key and the tape. There is nothing I can do now that you do not allow. So tell me what happens.', say: [
        { label: 'Everyone hears the truth. All of it.', end: 'truth', reply: 'Yes. I will read it out myself. I would like to say it once in my own voice.' },
        { label: 'You are going to say this to a judge.', end: 'law', reply: 'Then ring them. I will get my coat. I have had it by the door since you were six.' },
        { label: 'Sixty thousand, and I never came here.', end: 'money', reply: 'Of course. I am so sorry. For a moment I thought you were going to be different from me.' },
      ] },
    ],
    recap: '',
  },
  {
    id: 'home', chapter: 4, at: { x: GULL.x - 8, z: GULL.z - 18, r: 6 }, act: 'Sit down beside her',
    goal: 'Go to the bench on Gull Island', hint: 'A note under your door: "The bench by the lighthouse. Bring the umbrella, it always rains there."',
    lines: [
      { who: 'A woman on the bench', text: 'Forty boats out, forty boats in. I still count. I sat here every Sunday, you know. You can see the whole quay from here. I could see you.', say: [{ label: 'Mum.', reply: 'You got so tall. I knew that. I watched it happen from four hundred metres away.' }, { label: 'Say nothing. Sit down.', reply: 'That is all right. We have never been in a hurry on this bench.' }] },
      { who: 'Jo Carrow', text: (o) => ({
        dock: 'Rosa sent me a photograph every birthday, wrapped in fish paper. She never told you, because I begged her not to. Be cross with me, not with her.',
        heir: 'When I heard he had taken you in, I thought it was a threat. Perhaps it was the only decent thing he knew how to do. I could never decide.',
        medic: 'You were in the paper once, carrying a boy out of the river. I read it until it fell apart. You were never late, love. You were the one who came.',
        runaway: 'Vesper told me the winter you turned up at her door. I had my coat on before she finished. She took my hands and said: if you go to that child, you kill that child. I took my coat off. It was the hardest thing I have ever done.',
      })[o], say: [{ label: 'Come home.', reply: 'I would like that. I have no idea where I put my keys.' }] },
      { who: 'Jo Carrow', text: 'There is a boat I have been mending. Slowly, my hands are not what they were. I painted a flower on the stern. I think you should have her. And I think you should let me ride along.' },
    ],
    recap: 'You found her. She had been counting boats from the bench on Gull Island all along.',
  },
];

export const ENDING_TEXT: Record<Ending, string> = {
  truth: 'Edmund Ashworth read all thirty-two names aloud on the steps of City Hall. The city stood in the rain and listened.',
  law: 'Edmund Ashworth walked into the police station in his good coat and did not come out. The inquiry was reopened, and Old Tom was the first witness.',
  money: 'You took the money. Nobody was told. Somewhere in the city a phone rang, and a woman was told it was finally safe. She did not ask what it had cost.',
};

export const currentStep = (s: StorySave): StoryStep | null => (s.origin ? STEPS[s.step] ?? null : null);

// ---------------------------------------------------------------- Everybody else

export interface Bio { name: string; role: string; where: string; ask: [string, string, string]; parts: [string, string, string]; thanks: string }

/** Three parts each. The next part comes a little later, once they have got used to you. */
export const BIOS: Record<string, Bio> = {
  bartender: {
    name: 'Marco Bellini', role: 'Bartender, The Gilded Lion', where: 'The Gilded Lion',
    ask: ['How did you end up behind a bar?', 'You said you used to play?', 'Did you ever go back to it?'],
    parts: [
      'By accident. I was a pianist. Hotels, cruise ships, one awful wedding on a barge. The old owner needed someone to hold the bar for ten minutes while he moved his car. That was twenty-two years ago. He really did have trouble parking.',
      'I was good, too. I had a place at the conservatory. Then my left hand got caught in a cellar hatch, right there by your feet. Two fingers never closed properly again. I can carry four pints with them. I cannot play Chopin.',
      'My niece found out last year. She wrote me a piece for eight fingers. Eight! It is called "The Hatch". I play it after closing, when only Tom is left. He claims it is dreadful. He has never once left before the end.',
    ],
    thanks: 'He slides a coaster over. On the back, in pencil, are the first four bars.',
  },
  tom: {
    name: 'Old Tom', role: 'Regular, The Gilded Lion', where: 'The Gilded Lion',
    ask: ['What did you do before the pub?', 'Were you ever married, Tom?', 'Why do you always sit in that seat?'],
    parts: [
      'I drove a rivet gun. The big bridge on the river road, I put in every rivet on the east side. When the wind is right I can hear it humming. Nobody believes me. My knees believe me.',
      'Forty-one years, to Peg. She ran the ticket office at the ferry. Sold every ticket with a joke, and the same joke, mind. She sold thirty-two tickets one evening in October and never told a joke again. She went two winters after. The doctor said heart.',
      'Because from here you can see the door and the clock and nobody can see your face. Peg used to finish at six. At six I look at the door. I know. I know she won\'t. But it would be rude not to look.',
    ],
    thanks: 'He gives you one bridge rivet, polished smooth from years in a pocket.',
  },
  mia: {
    name: 'Mia Farrow-Lin', role: 'Student', where: 'The Gilded Lion',
    ask: ['Why business studies?', 'What does your family think?', 'So is the cafe going to happen?'],
    parts: [
      'Because I failed at being a dancer. Not dramatically. I just got to seventeen and everyone else kept getting better. Nobody tells you what to do with the feeling after that. So I picked the course with the shortest queue.',
      'Mum drives a night bus and thinks I am going to run a bank. She keeps a photo of me in the cab, in a borrowed blazer. I have not told her about the cafe. I practise telling her in the mirror. The mirror takes it badly.',
      'I told her. On the bus, at two in the morning, after everyone got off. She parked at the depot, turned round in her seat and said: "Do you know how many drivers want a decent coffee at five a.m.?" She has drawn a floor plan. It is better than mine.',
    ],
    thanks: 'She hands you a loyalty card for a cafe that does not exist yet. It already has one stamp.',
  },
  bouncer: {
    name: 'Kenneth "Big Ken" Adeyemi', role: 'Bouncer', where: 'The Gilded Lion',
    ask: ['Were you always in security?', 'What happened with the boxing?', 'Do you miss it?'],
    parts: [
      'No. Heavyweight. Nineteen fights, eighteen wins. My mum has a scrapbook. She cut out the photographs where I look angry, so it is mostly adverts and my left shoulder.',
      'Number nineteen. I won it. The other fellow, Curtis, did not wake up for three days. I sat in the corridor the whole time with my hands still wrapped. When he opened his eyes he asked who won. I told him he did.',
      'Curtis runs the youth gym on the river road now. I am there Tuesdays. I teach the kids to get out of the way. That is the whole lesson: get out of the way, go home, have your tea. You would be amazed how many need telling.',
    ],
    thanks: 'He shows you how to stand. "Feet apart. Now nobody can move you." It works on more than fights.',
  },
  chef: {
    name: 'Luca Moretti', role: 'Chef, Bella Cucina', where: 'Bella Cucina',
    ask: ['Who taught you to cook?', 'Did you train in Italy?', 'Does anyone else know?'],
    parts: [
      'My grandmother. She cooked with her back to you so you could not see the measurements. I learned everything by listening. I still know when the garlic is ready with my eyes shut.',
      'Listen. Come closer. I have never been to Italy. My name is Luke Morton. I am from two streets behind the power station. My grandmother was from there too. She got the recipes from a prisoner of war she used to wave to over a fence.',
      'Giulia knew on the first day. She let me do the accent for six years. Last week she put two plane tickets on the pass, under an order for table nine, and said: "Come and meet the family you made up." I have not slept since.',
    ],
    thanks: 'He writes the ragu down for you. All of it. One line just says: "wait until it stops arguing".',
  },
  doctor: {
    name: 'Dr. Amara Reyes', role: 'Doctor, City Clinic', where: 'City Clinic',
    ask: ['Do you ever take a day off?', 'What made you a doctor?', 'What do you do with all of it?'],
    parts: [
      'I took one in spring. I spent it reorganising the supply cupboard. My sister, the lawyer, says I am incapable of joy. She billed me for the call.',
      'I was a junior the night of the Marigold. They told us to prepare forty-one beds. We made them up and stood beside them, and by morning not one had been used. I still make a bed very carefully. I think I am still waiting for somebody to need it.',
      'I plant things. There is a strip behind the clinic that used to be a car park. One plant for each one I could not help. People think it must be a sad place. It is the loudest garden in the city. Bees everywhere. You should see it in June.',
    ],
    thanks: 'She gives you a cutting in a yoghurt pot. "Water it when you remember to look after yourself."',
  },
  ines: {
    name: 'Captain Ines Varga', role: 'Harbour master', where: 'Port of Averon',
    ask: ['How long have you run this harbour?', 'Did you ever have your own ship?', 'What would you do differently?'],
    parts: [
      'Eleven years in charge. Thirty in all. I started by painting that yellow line you are standing on. If you look closely, it bends near the third bollard. A gull landed on my brush. I have never let anyone straighten it.',
      'One. The Northern Rose, before she was for hire. I took her through the ice twice. Then my daughter was born, and I found I kept looking behind me instead of ahead. A captain who looks behind her should be ashore. So here I am.',
      'I would have shouted. That night. I saw the page was cut and I filled in a form. I raise my voice now. Young officers think I am fierce. I am only nineteen years late.',
    ],
    thanks: 'She unpins a small brass anchor from her collar and pins it on yours.',
  },
  femi: {
    name: 'Femi Okoro', role: 'Dockhand', where: 'Port of Averon',
    ask: ['Do you like the work?', 'What do you write in that notebook?', 'Have you shown anybody?'],
    parts: [
      'I love it. Do you know what is in that blue one? Forty thousand rubber ducks. The red one is one single piano. Every box is a secret, and I am the only person who gets to be nosy about all of them.',
      'You noticed that. Everything I guess is inside before I see the sheet. And then what the person was like who sent it. It got a bit long. It is a novel now. Six hundred pages. The piano has a very sad childhood.',
      'I left it on the crane by mistake. The operator read all of it during a night shift and radioed down on the open channel, crying, to ask whether the piano gets home. The whole port heard. Now everyone wants to know. So now I have to finish it.',
    ],
    thanks: 'He tears out a page for you. You are in it. You are carrying something heavy, and you are doing fine.',
  },
  rosa: {
    name: 'Rosa Quintero', role: 'Fishmonger', where: 'Port of Averon',
    ask: ['How long have you had the stall?', 'Is it a family business?', 'Do you still have the letters?'],
    parts: [
      'Since the roof was a sheet. My hands have smelled of mackerel for thirty years. I met my husband because of it. He was a cat person, and he said it was fate.',
      'It was going to be. Mateo wanted the sea, not the stall. He went off on a container ship at nineteen with my good knife. He writes from everywhere. He never writes when he is ill, so I count the weeks between, and then I know.',
      'All in the ice box, the dry one. Two hundred and six. Last month one came with no stamp. I turned round and he was standing at the counter with a beard, holding my knife. He had sharpened it. He asked if I had any mackerel. I threw one at him.',
    ],
    thanks: 'She gives you the good corner of the ice box. "For your catch. Nobody else touches that corner."',
  },
  sol: {
    name: 'Solomon Pike', role: 'Ferryman', where: 'Port of Averon',
    ask: ['Do you ever get bored of the same crossing?', 'Why do you sound the horn halfway?', 'What do you tell them?'],
    parts: [
      'Nine thousand crossings, and no two the same colour. My brother went off and saw forty countries. He came home and asked me what I had seen. I said: the same water, nine thousand times. He is the one who went quiet.',
      'That is where she turned, the Marigold, before the light went out. I took over her route the year after. Nobody else would. People said it was bad luck. I thought: thirty-two people are on that route already. Somebody ought to say good morning.',
      'Weather, mostly. Football. Whose baby was born. I read them the crossword on Sundays. I asked the vicar once if that was mad. She asked if she could come along. She does the down clues.',
    ],
    thanks: 'He lets you pull the horn next time. It is louder than you expect, and then it is exactly right.',
  },
  wren: {
    name: 'Wren Castellan', role: 'Boat hire', where: 'The marina',
    ask: ['How did you get into boats?', 'You are not from here, are you?', 'Will you go back?'],
    parts: [
      'I stole one. Borrowed it, says my lawyer. I was fourteen and I wanted to see where the river stopped. It doesn\'t, as it turns out. They found me two days later, sunburnt, extremely happy and out of biscuits.',
      'I am from the valley they flooded for the reservoir. My house is still there. My school is, too. On a calm day you can row over the top of the clock tower and look down at the time. It says ten past four. It always will.',
      'I row out once a year with the others. We drop flowers over the streets we used to live in. Then we have a picnic and argue about whose garden was best. It was ours. I have a map if you ever want to see it.',
    ],
    thanks: 'Wren gives you a compass that points a little west of north. "Toward home. Well, toward my home."',
  },
  bram: {
    name: 'Bram Tolley', role: 'Lighthouse keeper', where: 'Gull Island',
    ask: ['What do you do out here all day?', 'What happened to your son?', 'Would you ever come ashore?'],
    parts: [
      'The lamp has been automatic for ten years. I still get up at four to light it. I stand beside the machine while it does my job, and I say "well done". One of us needs to hear it.',
      'Daniel. The bill was paid, and he lived. He is forty now. He asked me once how we ever found the money, and I told him. I thought he had a right to know what he cost. He has not been back. I leave the porch light on. That one is not automatic.',
      'A boat came last Sunday. A man I did not know at first, and a small girl with my ears. She asked if the lamp gets lonely. I said it used to. She has decided she is going to be a keeper. She starts in the summer. She has already told me what I am doing wrong.',
    ],
    thanks: 'He gives you the spare key to the lamp room. "So that somebody can always put it on."',
  },
  kestrel: {
    name: 'Kestrel', role: 'Keeper of the cove', where: 'Smugglers Cove',
    ask: ['Is Kestrel your real name?', 'Why stay out here?', 'Do you sleep all right?'],
    parts: [
      'No. My real one is Dorothy. If you repeat that, I will sink your boat. I will do it politely, because I was raised well, but I will do it.',
      'My father moved whisky and cigarettes. Nothing with a trigger. That was his rule. I kept the cove, and I kept the rule. Vesper thinks I am sentimental. Vesper has a cat called Duchess, so I will not be taking notes from her.',
      'I hear oars. My father heard them until he died. Nine in the boat, and it could have taken ten. He always said that. There was somebody\'s hand, and he had to row. I keep a bigger boat now. I hope I never need it. I check it every night.',
    ],
    thanks: 'She teaches you the signal: two short, one long. The cove will always answer it.',
  },
  angler: {
    name: 'Walter Finch', role: 'Angler', where: 'The west pier',
    ask: ['Caught anything today?', 'Then why do you keep coming?', 'Does it ever answer?'],
    parts: [
      'Not today. Not since March, if I am honest. Between you and me, there is no hook on it. Do not tell the fellow with the green hat. He has been copying my technique.',
      'I was a judge. Thirty years of deciding. One morning I could not choose between marmalade and jam, and I sat on the kitchen floor and laughed until my wife rang somebody. Out here nobody needs me to decide a thing. The float goes up. The float goes down.',
      'It did once. A bottle, with a letter from a little girl, ages old, asking the sea whether it had seen her dad. I am a judge. I know how to find people. It took me two years. He was four towns away and thought she had forgotten him. So yes. I would say it does.',
    ],
    thanks: 'He gives you his lucky float. It has never caught a thing, and he is very proud of that.',
  },
};

/** Minutes before somebody is ready to say more. */
export const PART_WAIT_MS = 75_000;

export function nextPart(s: StorySave, key: string, now: number): number | null {
  const b = BIOS[key], n = s.heard[key] ?? 0;
  if (!b || n >= 3) return null;
  return n > 0 && now - (s.at[key] ?? 0) < PART_WAIT_MS ? null : n;
}

export const storiesHeard = (s: StorySave): number => Object.values(s.heard).reduce((a, b) => a + b, 0);
