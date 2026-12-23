// What people think of you. Every conversation happens once, and they remember how you answered.

export type Gift = 'whisper' | 'recruit' | 'cartel' | 'guard' | 'phone' | `door:${string}`;
export interface Beat { ask: string; say: [label: string, reply: string, change: number][] }
export interface Earned { at: number; text: string; gives: Gift }
export interface Soul {
  id: string; name: string;
  /** Their real name, once they trust you with it. */
  real?: string;
  beats: Beat[];
  earned: Earned[];
  /** What they say when there is nothing new, by how they feel about you: cold, neutral, warm. */
  idle: [string, string, string];
}

export const SOULS: Soul[] = [
  {
    id: 'bartender', name: 'Marco',
    beats: [
      { ask: 'Slow night. You ever just sit in a place and not want anything from it?', say: [
        ['All the time. That is why I come here.', 'He pours two, and drinks one. "Then you are a regular. That is a legal term."', 13],
        ['Time is money, Marco.', '"So people tell me. They tell me from that stool, for hours."', -4],
        ['What do you want from it?', '"Eight good fingers and an honest till. I would settle for the till."', 8]] },
      { ask: 'Dave has not paid his tab since March. The owner wants me to bar him. What would you do?', say: [
        ['Bar him. Rules are rules.', '"Yes. That is what I would do too, if I had never met him."', -6],
        ['Let him wash glasses until it is paid.', 'Marco laughs properly. "He will break forty of them. Fine. Forty glasses is cheaper than Dave with nowhere to go."', 14],
        ['Put it on mine.', '"No. That is kind, but then he owes you instead of me, and you are scarier."', 8]] },
      { ask: 'Two men were in, asking who drinks here. Good coats. Not police. I said I only know people by their beer.', say: [
        ['Did they ask about me?', '"They asked about everyone. That is how you ask about one person."', 6],
        ['You should have told them. Easier life.', 'He wipes the same spot for a long time. "I had an easy life once. It was very dull and somebody else paid for it."', -12],
        ['Thank you for saying nothing.', '"Saying nothing is most of the job. The rest is carrying."', 13]] },
    ],
    earned: [{ at: 26, gives: 'whisper', text: 'He lowers his voice. "That hatch that took my fingers? It is not a beer cellar. The steps go down further than any beer needs to. On Sundays I leave a pot of soup on the third step. On Mondays the pot is clean." He goes back to polishing. "I never look. That is the arrangement."' }],
    idle: ['"What can I get you." It is not really a question.', '"The usual, or are you being interesting tonight?"', 'Your drink is on the bar before you sit down.'],
  },
  {
    id: 'sergeant', name: 'Sgt. Brooks',
    beats: [
      { ask: 'Forty years I have done this desk. Do you know what people say most?', say: [
        ['"It was not me."', '"That is second. First is \'can I ring my mum\'. Any age."', 9],
        ['I do not care.', '"No. That is third."', -9],
        ['"Is there a toilet?"', 'A snort gets out before it can be stopped. "Down the hall. It does not flush. Put it in your statement."', 12]] },
      { ask: 'New lad brought in a boy for stealing bread. Actual bread. I have to write it up.', say: [
        ['Write it up. It is the law.', '"Yes." The pen does not move. "It is, isn\'t it."', -5],
        ['What bread? I do not see any bread.', 'The Sergeant looks at the loaf, then at you, then takes a very large bite of the evidence.', 14],
        ['I will pay for it.', '"Two dollars forty. There. Case closed. Best clear-up rate in the district."', 11]] },
      { ask: 'You are not the worst that comes through here. I have been trying to work out what you are.', say: [
        ['A businessperson.', '"They all say that. Usually faster."', 0],
        ['Somebody who is trying.', '"Hm. Well. Trying is a thing you can see on a person. Mostly it looks like being tired."', 12],
        ['Rich enough to be polite to.', '"There is the door. It is the one with the draught."', -14]] },
    ],
    earned: [{ at: 28, gives: 'whisper', text: '"I will say a thing, and then I will not have said it. There is a door in the harbour district we do not have a file on. Not \'closed file\'. No file. I went looking for it in \'98, and in the morning there was a bowl of soup on this desk. Still hot. Nobody had come in." The Sergeant straightens some papers that were already straight. "I stopped looking."' }],
    idle: ['"Take a number." There is no machine.', '"Behaving? Keep it up."', '"Kettle is on. You did not get that from me."'],
  },
  {
    id: 'l1', name: 'Hooded stranger', real: 'Finch',
    beats: [
      { ask: '...You are still here. People do not usually stay after the first "...".', say: [
        ['I have nowhere to be.', 'A pause. "Same." It seems to cost something.', 11],
        ['What are you hiding?', 'The hood turns to the wall. "From that question, mostly."', -10],
        ['Hold out half a sandwich.', 'It is gone before you see a hand. "Cheese," says the hood. "Good."', 14]] },
      { ask: 'I can open that door. And that one. And yours. I am not showing off. It is just that nobody ever asks.', say: [
        ['Teach me.', '"No. But I will tell you which locks are lying. All the shiny ones."', 9],
        ['That is a crime.', '"So is the price of them."', -4],
        ['Why do you not?', '"I did. Once. There was a kid asleep inside. I made her bed and left." The hood shrugs. "Lost the taste."', 13]] },
      { ask: 'Somebody is going to ask you about me. A man with a clean car. What will you say?', say: [
        ['It depends what he pays.', '"Yeah," says the hood, very quietly. "It does, doesn\'t it."', -18],
        ['That I met nobody.', '"That is my name, you know. Nobody. No. It is Finch. There. Now you have got something on me."', 15],
        ['Who is he?', '"My brother. He is a good person. That is the trouble."', 7]] },
    ],
    earned: [{ at: 32, gives: 'recruit', text: '"If you ever need a door opened, or shut behind you. I am not good with groups. But I would try yours." Finch holds out a hand, notices the glove has no fingers, and holds it out anyway.' }],
    idle: ['The hood does not turn round.', '"..." It is a friendlier "..." than before.', '"Alright," says Finch. From Finch, that is a speech.'],
  },
  {
    id: 'l2', name: 'Man by the barrel', real: 'Mr Abel',
    beats: [
      { ask: 'You may stand. The barrel is warm on this side. I managed a branch, you know. Thirty staff. A plant in every window.', say: [
        ['What happened?', '"I approved a loan for a man I felt sorry for. Then another. Then nine more. Do you know, seven of them paid it back? It was not enough. But seven!"', 13],
        ['Sure you did.', '"Ask me the compound interest on anything. Go on. No? No. They never do."', -9],
        ['Were they nice plants?', 'His face opens like a window. "Ferns. Difficult. I talked to them."', 11]] },
      { ask: 'I still do the books. In my head. For everyone on this street. Would you like to hear yours?', say: [
        ['Go on.', '"You spend like somebody who expects to be found out. Put a tenth away. You will sleep." It is, annoyingly, true.', 12],
        ['Mind your own business.', '"I had one. That is exactly the problem."', -7],
        ['Only if it is good news.', '"It is never good news. It is only news. The good is what you do on Monday."', 7]] },
      { ask: 'They came round with blankets. I gave mine to the lad with the shakes. I am regretting it, between ourselves.', say: [
        ['Give him your coat.', 'He puts it on without a word, does up every button, and stands like a man with thirty staff.', 16],
        ['That was stupid.', '"Yes. I am not good at the other thing."', -6],
        ['Give him $50.', '"I shall enter it as a loan." He writes your name on the wall, small and neat, with the date.', 10]] },
    ],
    earned: [
      { at: 24, gives: 'whisper', text: '"I do one more set of books," he says to the fire. "For a kitchen. It has fed this city\'s hungry since the Long Flood, and it has never once been in the red, and it is not on any map. I have never seen it. The ledger comes to me under a brick, and it is always exactly right. Do you understand how frightening that is?"' },
      { at: 40, gives: 'recruit', text: '"You will need somebody to count. Everybody thinks they need somebody to hit people. They need somebody to count." He straightens a tie he is not wearing. "I could start Monday."' }],
    idle: ['He looks through you, as banks do.', '"Good evening. Warm side is free."', '"My dear friend. You are in the black this week. I checked."'],
  },
  {
    id: 'l3', name: 'Woman on lookout', real: 'Wren',
    beats: [
      { ask: 'You walk like you own the street. You do not. Want to know how I can tell?', say: [
        ['How?', '"Owners look down. For the litter. You look at the windows. You are counting exits. Good."', 12],
        ['I might buy it.', '"Then I will charge you rent for standing on it. Nice try."', 4],
        ['Get out of my way.', 'One whistle. Every shutter in the alley closes. "I was not in it," she says.', -13]] },
      { ask: 'Two patrols an hour. Then none for forty minutes. Why, do you think?', say: [
        ['The bakery on Kiln Lane.', 'She stares. "Fresh batch at ten. It took me a month to work that out. A month!"', 15],
        ['Somebody is paying them.', '"You think too much of them. It is doughnuts."', 6],
        ['Luck?', '"There is no such thing. There is only who was watching."', -4]] },
      { ask: 'I whistled last winter and one of ours did not run. He was listening to music. I think about the music.', say: [
        ['It was not your fault.', '"No. But it was my whistle."', 9],
        ['What was the song?', 'She hums eight bars of something bright and silly, and gets to the end of it. "Nobody asked me that before."', 16],
        ['He should have paid attention.', 'She turns away. "Nice shoes," she says. It is not a compliment.', -15]] },
    ],
    earned: [
      { at: 26, gives: 'whisper', text: '"There are five places in this city where I do not whistle. Not because it is safe. Because somebody else is already watching, and they are better than me." She holds up five fingers and folds them in, one by one. "Red lamp. No sign. If you are ever sent for, wipe your feet."' },
      { at: 38, gives: 'recruit', text: '"I am sick of watching corners for people who cannot spell my name. It is Wren. With a W. You would want somebody watching yours?"' }],
    idle: ['A short whistle. You are being announced, and not kindly.', '"All clear. For now."', '"I have got your back. I have got everyone\'s back, it is literally the job. But yours first."'],
  },
  {
    id: 'l4', name: 'Man in a long coat', real: 'Corvin',
    beats: [
      { ask: 'You came back. Most take the advice. It was good advice.', say: [
        ['I am not most people.', '"Everybody says that. In the same voice, too. It is quite moving."', -2],
        ['What was the advice again?', '"Go home." He considers you. "Have you got one? That is where people usually get stuck."', 9],
        ['I wanted to hear more of it.', '"Then here is the second piece. Never sit with your back to somebody who is being generous."', 12]] },
      { ask: 'Tell me something true. It does not have to be big. I collect them.', say: [
        ['I am scared most of the time.', 'He nods slowly and touches a pocket, as if putting it away. "That is a good one. I will look after it."', 16],
        ['The sky is blue.', '"It is black. It is night." He sighs. "You are not taking this seriously."', -6],
        ['You first.', '"I have never been in love, and I tell people it was a choice. There. Your turn is owed."', 10]] },
      { ask: 'If you found a door that nobody had told you about. What is the first thing you do?', say: [
        ['Kick it in.', '"And there it is," he says sadly. "They will be so disappointed."', -16],
        ['Knock.', '"Yes." He seems to stand a little straighter. "You would be amazed how few get that one."', 15],
        ['Ask who it is for.', '"Oh, very good. That is better than the right answer."', 18]] },
    ],
    earned: [{ at: 26, gives: 'whisper', text: '"When the river came up, ninety years ago, the city shut its doors. All of them. So people went down instead. Somebody had a pot. Somebody had an onion. When the water dropped, the city opened its doors again, and some of them found they no longer wanted to come up." He turns up his collar. "They are not criminals, whatever you have heard. They are what is left when you never forget who shut the door."' }],
    idle: ['He lets the silence do the work.', '"Still free, the advice. Still the same."', '"They speak well of you. No. I will not say who."'],
  },
  {
    id: 'l5', name: 'Twitchy lad', real: 'Pip',
    beats: [
      { ask: 'Do you hear buzzing? Like a fridge, but in the sky? No? Okay. Is that worse?', say: [
        ['It is the street light.', 'He looks up. He looks at you. "It\'s the LIGHT." You have never seen anybody so relieved.', 14],
        ['They are listening to you.', 'He is gone for four minutes. When he comes back he will not stand near you.', -15],
        ['I hear it too.', '"You do? Okay. Okay! What does it say?" "Nothing. It is a light." "Oh, thank God."', 11]] },
      { ask: 'I can drive. Everyone laughs. But I can really drive. I just cannot do the standing still parts.', say: [
        ['Show me some time.', '"Yeah?" His foot is already tapping an invisible clutch. "Yeah. I will. You will not even be sick."', 14],
        ['With those hands?', 'He puts them in his pockets. "They stop when I drive. That is sort of the point."', -9],
        ['What do you drive?', '"Anything. I drove a milk float down the museum steps. Did not spill any. Well. Some."', 10]] },
      { ask: 'My gran thinks I work in an office. I send her pictures of other people\'s desks.', say: [
        ['Tell her the truth.', '"She is ninety-one. She has got a shelf for the pictures."', 2],
        ['Take one at mine.', 'He sits at your desk, very straight, holding a stapler. He sends it. He looks at the reply for a long time.', 18],
        ['That is pathetic.', '"Yeah," he says. "She frames them."', -18]] },
    ],
    earned: [{ at: 30, gives: 'recruit', text: '"If you need a driver, I would be really good at it. I would be SO good at it. I will not talk. Well. I will talk. But I will be driving."' }],
    idle: ['He sees you, and crosses to the other side of the park.', '"Hey. Hey hey hey."', '"Boss! Gran says hello. She thinks you are Human Resources."'],
  },
  {
    id: 'mouse', name: 'Mouse',
    beats: [
      { ask: 'You buy, you go. That is how it works. You are still standing there.', say: [
        ['I need work, not a bag.', '"Work I can do. Pays better than the bag, and you keep your teeth."', 10],
        ['Why do they call you Mouse?', '"Because I am enormous. It is a joke. It was funnier when I was small."', 12],
        ['Maybe I am police.', '"Then you are the first one who ever bought tea."', -6]] },
      { ask: 'Somebody has been ringing the tip line. Somebody with money for shoes like yours.', say: [
        ['It was not me.', 'Mouse looks at you for as long as it takes. "Okay," he says. "Then it was not you."', 6],
        ['What would you do to them?', '"Me? Nothing. I would just stop knowing them. That is worse than you think, out here."', 8],
        ['Good for them.', '"Right," says Mouse, and turns his back, which is large.', -15]] },
    ],
    earned: [{ at: 14, gives: 'phone', text: 'He drops something into your pocket without seeming to move. A cheap phone with one number in it. "Someone will ring that who has proper work. If they ask, I am taller."' }],
    idle: ['"Nope."', '"Buying, working or loitering? Loitering is extra."', '"My favourite customer. Do not tell the others. There are no others."'],
  },
  {
    id: 'grey', name: 'Grey',
    beats: [
      { ask: 'You stand too close. People who stand too close want something, or have never been hit.', say: [
        ['Step back.', '"Good. Now we can talk."', 11],
        ['Which do you think?', '"I think you are about to find out." He does not smile. Then, slightly, he does.', 5],
        ['Step closer.', 'You hear the click before you see the hand. "Brave," says Grey. "I go to a lot of funerals for brave."', -14]] },
      { ask: 'I work for people from over the county line. They do not have a phone number. They have a memory.', say: [
        ['I pay what I owe.', '"Everybody does. The question is with what." But he writes something down.', 13],
        ['I am not afraid of them.', '"No. You have not met them."', -4],
        ['How do I meet them?', '"You do something for them in a place where they cannot do it themselves. Prison, usually."', 9]] },
    ],
    earned: [{ at: 20, gives: 'cartel', text: '"If you ever find yourself inside, and it looks long, ask for a man called Bishop. Tell him Grey says you stand at the right distance. The Varelas do not do favours. They do debts. But they always, always open the door first."' }],
    idle: ['He is looking at your hands.', '"Speak."', '"You. Fine. Stand there."'],
  },
  {
    id: 'lou', name: 'Lou the Plate',
    beats: [
      { ask: 'Guess how many plates I have changed. Go on. Nobody ever guesses high enough.', say: [
        ['A thousand.', '"Four thousand, two hundred and six. I keep the old ones. My wife says we have a very metal garage."', 9],
        ['Eleven.', 'Lou laughs until he has to hold the wall. "Eleven! Eleven. I am telling my wife."', 14],
        ['I do not want to know.', '"Smart. Dull, but smart."', 2]] },
      { ask: 'I did an ambulance once. They had not paid the lease, so it was going to be taken back. New plates, new life. I hear it is still out there.', say: [
        ['You did a good thing.', '"I did a crime," says Lou happily. "It just had a good thing inside."', 13],
        ['How much did you charge?', '"Nothing." He looks shifty. "Do not spread that around."', 9],
        ['That is fraud.', '"So is the lease, if you read it."', -8]] },
    ],
    earned: [{ at: 20, gives: 'whisper', text: '"I got one plate I never fitted," Lou says, and shows you. It has no number, only a soup spoon, stamped into the metal. "Fellow leaves it with me every spring. Says: if a car comes with this on it, you never saw a car. In thirty years it has come by twice. Both times, next day, a judge retired."' }],
    idle: ['"Shop is shut." It is not a shop.', '"Your car has a very forgettable face. I mean that nicely."', '"Eleven!" says Lou, and slaps your back.'],
  },
  // ---------------------------------------------------------------- Inside
  {
    id: 'hale', name: 'Officer Hale',
    beats: [
      { ask: 'Rule one: I am not your friend. Rule two: I am the closest thing you have got. Questions?', say: [
        ['What is rule three?', '"Do not ask what rule three is." A corner of the mouth moves.', 11],
        ['I want a lawyer.', '"You had one. That is how you got here."', 0],
        ['You will regret this.', '"I regret the shoes. The rest is fine." It goes in a notebook.', -14]] },
      { ask: 'My daughter asked what I do. I said I look after people who are having a bad time. She said, do they know?', say: [
        ['Some of us do.', 'The officer looks at the floor for a bit. "I will tell her that."', 15],
        ['You lock us up.', '"That too." There is not much heat in it.', -3],
        ['How old is she?', '"Six. She wants to be a horse."', 11]] },
      { ask: 'There is a fight planned in the yard. I am not asking who. I am asking you what day.', say: [
        ['Tell him the day.', '"Right. Nobody told me. It came to me in a dream." The yard hears about it anyway.', 4],
        ['Say nothing.', '"No," says Hale. "I would not have either." It might be respect.', 8],
        ['Ask what it is worth.', '"It is worth somebody\'s eye. Get out of my sight."', -16]] },
    ],
    earned: [{ at: 26, gives: 'guard', text: '"I do the late check myself on Tuesdays and Fridays, and I am very slow with keys. That is not information. I just have bad knees." You notice that from now on searches seem to skip your cell.' }],
    idle: ['"Back behind the line."', '"Eat something. You look like a coat hanger."', '"Six years old and she can already whinny. It is uncanny."'],
  },
  {
    id: 'tomasz', name: 'Tomasz',
    beats: [
      { ask: 'You sit there, that is my seat. You do not sit there, I have nobody to play chess. It is a problem.', say: [
        ['Sit down and play.', 'He beats you in nineteen moves and is delighted. "Terrible! Again tomorrow."', 15],
        ['Move him.', 'He is a very large person, and he does not move. The room gets quiet.', -12],
        ['I do not know how.', '"This is a horse. It goes round corners. You are welcome."', 11]] },
      { ask: 'I am here because I drove a car. The car had two men and a bank in it. Nobody asked me what I thought about the bank.', say: [
        ['What did you think?', '"That it was a bad bank! Eighteen per cent! But still."', 13],
        ['You knew.', '"Yes." He puts a pawn down very gently. "I knew. You are right."', 6],
        ['You got caught. That is the crime.', '"No," says Tomasz. "The crime was the lady who fainted."', -7]] },
      { ask: 'Someone put your name on a list. For a beating. I can stand next to you at dinner. I am very hard to see past.', say: [
        ['I would owe you.', '"No, no. You would pass the salt."', 14],
        ['I can look after myself.', '"Yes, yes. Everybody can. I will stand here for no reason, then."', 5],
        ['Whose list?', '"If I tell you, you do something stupid, and then who do I play with?"', 9]] },
    ],
    earned: [{ at: 32, gives: 'recruit', text: '"When we are both outside, I drive for somebody, or I drive for you. I prefer you. You are so bad at chess that you must be honest."' }],
    idle: ['He is studying the board. There is nobody in the other chair, and it is not for you.', '"You look tired. Sit. Lose."', '"My friend! I have invented an opening. You will hate it."'],
  },
  {
    id: 'bishop', name: 'Bishop',
    beats: [
      { ask: 'They bring me my own tea. Have you wondered why?', say: [
        ['You are somebody.', '"I am nobody. I am simply never surprised." He pours you a cup.', 11],
        ['You are paying them.', '"I have never paid anyone in my life. People pay me attention."', 7],
        ['I do not care about tea.', '"Then you will not mind watching me drink it."', -8]] },
      { ask: 'The Varelas had a shipment stopped last week. Someone with your sort of business could have helped. Would they?', say: [
        ['If the terms were clear.', '"There. That is a sentence with a spine in it."', 14],
        ['Never.', '"I admire that. We buried a man I admired in March."', -6],
        ['What was in it?', '"Oranges." He holds your eye. "Say it back to me." "Oranges." "Good."', 9]] },
    ],
    earned: [{ at: 18, gives: 'cartel', text: '"I have asked about you, and the answers were interesting. If you would like to leave early, tell me. A wall will fall down. Later, someone will bring you a bill. You will pay it. That is the whole contract, and I advise you to read it twice."' }],
    idle: ['He does not look up from his tea.', '"Good afternoon. If it is afternoon."', '"The offer is always the same. So is the bill."'],
  },
  {
    id: 'fenn', name: 'Old Fenn',
    beats: [
      { ask: 'I wash the floors. Forty-four years. You learn a floor. This one is hollow, by the third dryer.', say: [
        ['Hollow how?', '"Like a drum with somebody in it." The mop goes on, in time.', 10],
        ['You should tell a guard.', '"I did, in my first year. He said he would look into it." A dry little laugh. "He looked into it. He works there now."', 5],
        ['Forty-four years for what?', '"For staying." You do not understand that until much later.', 12]] },
      { ask: 'You are hungry. Not dinner hungry. Here. It is only soup.', say: [
        ['Drink it. Say thank you.', 'It is onion. It tastes of somebody\'s kitchen. Fenn takes back the bowl with both hands, and bows.', 16],
        ['What is in it?', '"An onion. And ninety years."', 8],
        ['Pour it out.', 'Fenn watches it go down the drain. "They will hear about that," the old voice says, without any anger at all.', -25]] },
    ],
    earned: [{ at: 24, gives: 'whisper', text: '"They came for me, my second winter. Opened the floor like a tin. Lantern, ladder, the lot. I sent them away. Somebody has to be here to listen at the drum." Fenn wrings out the mop. "If they would come for me, they might come for you. It depends what they have heard."' }],
    idle: ['The mop goes round your feet as if you were furniture.', '"Mind the wet."', 'Fenn knocks twice on the floor with the mop. After a moment, something knocks back.'],
  },
];

export const soul = (id: string): Soul | undefined => SOULS.find((s) => s.id === id);

export interface Bond { v: number; beat: number; got: Gift[]; at: number }
export type BondSave = Record<string, Bond>;
export const bondOf = (b: BondSave, id: string): Bond => (b[id] ??= { v: 0, beat: 0, got: [], at: 0 });
export const nameOf = (s: Soul, b: Bond): string => (s.real && b.v >= 24 ? s.real : s.name);

/** Seconds of your time before they have something new to say. */
export const TALK_GAP = 75;
export const nextBeat = (b: BondSave, id: string, now: number): Beat | null => {
  const s = soul(id), q = bondOf(b, id);
  if (!s || q.beat >= s.beats.length || q.v <= -25 || (q.beat > 0 && now - q.at < TALK_GAP)) return null;
  return s.beats[q.beat];
};
export function answer(b: BondSave, id: string, pick: number, now: number): string {
  const s = soul(id)!, q = bondOf(b, id), a = s.beats[q.beat].say[pick];
  q.v = Math.max(-100, Math.min(100, q.v + a[2]));
  q.beat++;
  q.at = now;
  return a[1];
}
/** Something they decide to give you. Each one happens once. */
export function earn(b: BondSave, id: string): Earned | null {
  const s = soul(id), q = bondOf(b, id), e = s?.earned.find((x) => q.v >= x.at && !q.got.includes(x.gives));
  if (!e) return null;
  q.got.push(e.gives);
  return e;
}
export const nudge = (b: BondSave, id: string, by: number): void => { const q = bondOf(b, id); q.v = Math.max(-100, Math.min(100, q.v + by)); };
export const idleLine = (s: Soul, b: Bond): string => s.idle[b.v <= -10 ? 0 : b.v < 22 ? 1 : 2];
export const feeling = (v: number): string => (v <= -25 ? 'Wants nothing to do with you' : v <= -10 ? 'Does not like you' : v < 10 ? 'Has not made up their mind' : v < 24 ? 'Warming to you' : v < 45 ? 'Trusts you' : 'Would go a long way for you');
/** Best score still possible, for the tests: nobody's gift may be out of reach. */
export const ceiling = (s: Soul): number => s.beats.reduce((a, q) => a + Math.max(...q.say.map((x) => x[2])), 0);
