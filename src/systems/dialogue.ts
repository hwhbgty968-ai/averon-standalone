export interface DialogueCtx {
  tipsy: number;
  hunger: number;
  cash: number;
  jailSec: number;
  bail: number;
  points: number;
  hour: number;
}

export interface DialogueChoice {
  label: string;
  next?: string; // node id
  action?: string; // 'close' | 'menu' | 'taxi' | 'round' | 'gift' | 'comply' | 'flee' | 'bail' | 'clearpoint' | 'meal' | 'water' | 'sleep'
  arg?: number;
  random?: string[]; // pick a random node id
}

export interface DialogueNode {
  speaker: string;
  text: string;
  choices: DialogueChoice[];
}

export type DialogueTree = Record<string, DialogueNode>;

interface Talk {
  name: string;
  intro: string;
  introDrunk?: string;
  topics: { label: string; reply: string }[];
  service?: string; // label of the "open menu" choice
  gift?: { label: string; cost: number; mood: number; tipsy?: number; reply: string };
  extra?: DialogueChoice[];
}

const bye: DialogueChoice = { label: 'Catch you later.', action: 'close' };

const TALKS: Record<string, Talk> = {
  bartender: {
    name: 'Marco (Bartender)',
    intro: "Evening! What'll it be?",
    introDrunk: "Easy there, friend. You're looking a bit wobbly. Water? Or I can call you a taxi.",
    service: 'Show me the menu',
    topics: [
      { label: 'Heard any news?', reply: "They say there's a new stadium out east and the river boats are doing night cruises. Also someone left a very expensive umbrella here. Nobody claimed it." },
      { label: 'Busy tonight?', reply: "Always is on a weekend. Pool table never stops, and Dave hasn't bought a round since March." },
    ],
    gift: { label: 'Buy the bar a round ($60)', cost: 60, mood: 14, tipsy: 8, reply: "The whole bar cheers! You've made some friends tonight." },
    extra: [
      { label: 'A glass of water, please.', action: 'water' },
      { label: 'Call me a taxi ($30).', action: 'taxi' },
    ],
  },
  tom: {
    name: 'Old Tom (Regular)',
    intro: "Ah, a new face. Sit down, sit down. Fifty years I've been coming to this pub.",
    topics: [
      { label: 'What was the city like?', reply: "Just fields and one road, back when. Folk laughed when Averon said he'd build a skyline. Nobody's laughing now." },
      { label: 'Any advice for a business owner?', reply: "Look after your people and look after yourself. Money doesn't work if you're skint of sleep, lad. Eat, rest, then work." },
    ],
    gift: { label: 'Buy Tom a pint ($12)', cost: 12, mood: 6, tipsy: 6, reply: "Cheers! You're a gent. Never drink and drive, mind. The police round here are sharp." },
  },
  mia: {
    name: 'Mia (Student)',
    intro: "Oh hi! Sorry, I'm cramming. Business studies. Are you actually running a company?",
    topics: [
      { label: "What's your dream job?", reply: 'Honestly? Running a cafe by the river. Small, cosy, great coffee.' },
      { label: 'Any tips for exams?', reply: "Sleep. Everyone thinks all-nighters work. They don't. Sleep, then a big breakfast." },
    ],
    gift: { label: 'Buy Mia a lemonade ($6)', cost: 6, mood: 8, reply: "Aw, thanks! I'll remember this. If I ever need an internship..." },
  },
  dave: {
    name: 'Dave (Pool shark)',
    intro: 'Fancy a game? Loser buys the next round. Not that I ever lose.',
    topics: [
      { label: 'Teach me a trick shot.', reply: "Chalk the cue, bend your knees, and never look at the cue ball when you shoot. Look at the target." },
      { label: 'Why do you play so much?', reply: "It's calming. Between you and me, it beats staring at a spreadsheet." },
    ],
    extra: [{ label: "Let's play a friendly game.", action: 'pool' }],
  },
  priya: {
    name: 'Priya (Pool player)',
    intro: "Don't mind Dave, he talks a big game. I'm the one winning.",
    topics: [
      { label: 'Are you a local?', reply: "Born in Averon Heights. Moved away, came back. This city grows on you." },
      { label: 'Best pub snack?', reply: "The bar snacks, obviously. They soak up the drinks, so you can enjoy a few more safely." },
    ],
    gift: { label: 'Buy Priya a soda ($5)', cost: 5, mood: 6, reply: "You're sweet. Thanks!" },
  },
  bouncer: {
    name: 'Big Ken (Bouncer)',
    intro: 'Evening. Keep it civil and we will get along fine.',
    introDrunk: "You've had enough, mate. I'll let you stay if you slow down. If you're driving home, I'm calling the police myself.",
    topics: [
      { label: 'Ever have trouble here?', reply: "Not much. A few people who can't handle their drink. The cops are quick to arrive on this strip." },
      { label: "What's the worst that can happen?", reply: "Blackout, wallet gone, hangover. Or a night in the cells if you drive. I've seen it all." },
    ],
  },
  host: {
    name: 'Giulia (Host)',
    intro: "Buongiorno! Welcome to Bella Cucina. Table for one?",
    service: 'Order food',
    topics: [{ label: "What's good here?", reply: "The truffle pasta is our pride. If you're in a rush, garlic bread and a pizza." }],
  },
  chef: {
    name: 'Chef Luca',
    intro: "Hey! Out of my kitchen. Unless you're here to compliment the pasta.",
    topics: [
      { label: 'Compliment the pasta.', reply: "Ah! A man of taste. Fresh egg dough, every morning at five." },
      { label: 'Any secret ingredient?', reply: "Patience. And a little bit of butter. Okay, a lot of butter." },
    ],
  },
  diner: {
    name: 'Mr. Okafor (Diner)',
    intro: 'The steak here is wonderful. I come every Friday.',
    topics: [{ label: 'Recommend a dessert?', reply: 'Tiramisu. Always the tiramisu.' }],
    gift: { label: 'Pay for his coffee ($8)', cost: 8, mood: 6, reply: 'How kind! Good luck with your business, young person.' },
  },
  cashier: {
    name: 'Cashier',
    intro: 'Hi there! What can I get you?',
    service: 'Show me what you have',
    topics: [{ label: 'Any deals?', reply: "Meal deals, energy drinks, and the hangover remedy is popular on weekend mornings. No judgement." }],
  },
  kid: {
    name: 'Little Sam (Kid)',
    intro: 'I want nuggets! Mum says only one box.',
    topics: [{ label: 'What is your favourite?', reply: 'Dinosaur nuggets! They roar.' }],
  },
  shopper: {
    name: 'Linda (Shopper)',
    intro: 'Hmm, so many cereals. Do you know which one is healthy?',
    topics: [{ label: 'Try the oats.', reply: 'Good call. And the energy drinks are a trap, by the way. Too much caffeine.' }],
  },
  receptionist: {
    name: 'Nurse Kaur',
    intro: 'Welcome to City Clinic. Feeling alright?',
    service: 'See what treatments are available',
    topics: [{ label: 'Any health tips?', reply: 'Eat regularly, sleep eight hours, drink water. Alcohol and fast food add up fast.' }],
  },
  doctor: {
    name: 'Dr. Reyes',
    intro: 'Burning the candle at both ends? It shows.',
    topics: [
      { label: 'How do I recover from a hangover?', reply: "Water, food, rest. The remedy at the mart helps a bit, but only time and sleep fix it properly." },
      { label: "What's the worst thing for health?", reply: "Skipping meals, skipping sleep, and drink driving. Doing all three is a hospital visit waiting to happen." },
    ],
  },
  concierge: {
    name: 'Henri (Concierge)',
    intro: 'Welcome to the Grand Averon Hotel. How may I assist?',
    service: 'View rooms and rates',
    topics: [{ label: 'Anything to do around here?', reply: 'The river boardwalk at sunset is lovely. And the pub on the strip has live music on weekends.' }],
  },
};

export function getTalkTree(key: string, ctx: DialogueCtx): DialogueTree | null {
  if (key === 'officer') return officerTree(ctx);
  if (key === 'sergeant') return sergeantTree(ctx);
  if (key === 'guard') return guardTree(ctx);
  const t = TALKS[key];
  if (!t) return null;
  const tree: DialogueTree = {};
  const drunk = ctx.tipsy >= 70 && t.introDrunk;
  const startChoices: DialogueChoice[] = [];
  if (t.service) startChoices.push({ label: t.service, action: 'menu' });
  t.topics.forEach((tp, i) => {
    startChoices.push({ label: tp.label, next: `t${i}` });
    tree[`t${i}`] = { speaker: t.name, text: tp.reply, choices: [{ label: 'Anything else?', next: 'start' }, bye] };
  });
  if (t.gift) {
    startChoices.push({ label: t.gift.label, action: 'gift', arg: 0, next: 'gift' });
    tree['gift'] = { speaker: t.name, text: t.gift.reply, choices: [{ label: 'Anything else?', next: 'start' }, bye] };
  }
  for (const c of t.extra ?? []) startChoices.push(c);
  startChoices.push(bye);
  tree['start'] = { speaker: t.name, text: drunk ? t.introDrunk! : t.intro, choices: startChoices };
  return tree;
}

export function getTalkGift(key: string): { cost: number; mood: number; tipsy?: number; label: string } | null {
  const g = TALKS[key]?.gift;
  return g ? { cost: g.cost, mood: g.mood, tipsy: g.tipsy, label: TALKS[key].name } : null;
}

function officerTree(ctx: DialogueCtx): DialogueTree {
  const drunk = ctx.tipsy >= 40;
  return {
    start: {
      speaker: 'Officer Hale',
      text: drunk
        ? "License and registration. I can smell it from here. Have you been drinking, sir? Step out of the vehicle slowly."
        : 'License and registration please. You were all over the road.',
      choices: [
        { label: "Sorry officer, I'll comply.", action: 'comply' },
        { label: 'Floor it!', action: 'flee' },
      ],
    },
  };
}

function sergeantTree(ctx: DialogueCtx): DialogueTree {
  return {
    start: {
      speaker: 'Sgt. Brooks',
      text: ctx.points > 0 ? `You have ${ctx.points} license point${ctx.points > 1 ? 's' : ''} on file. I can enrol you in a safe driving course.` : 'Your record is clean. Keep it that way.',
      choices: [
        { label: 'Enrol in the course ($350, -1 point)', action: 'clearpoint' },
        { label: 'What happens if I drink and drive?', next: 'info' },
        bye,
      ],
    },
    info: {
      speaker: 'Sgt. Brooks',
      text: 'A fine, points on your license, and at three points your car is impounded. Run from us and it gets a lot worse: you will be arrested and sent down to the cells. Take a taxi.',
      choices: [{ label: 'Understood.', next: 'start' }, bye],
    },
  };
}

function guardTree(ctx: DialogueCtx): DialogueTree {
  const inCell = ctx.jailSec > 0;
  if (!inCell) {
    return {
      start: { speaker: 'Officer Hale', text: 'Keep out of the cell block, citizen.', choices: [bye] },
    };
  }
  return {
    start: {
      speaker: 'Officer Hale',
      text: `You've got ${ctx.jailSec} seconds left on your sentence. Behave and nothing else will be added.`,
      choices: [
        { label: `Pay bail ($${ctx.bail})`, action: 'bail' },
        { label: 'Can I get something to eat?', action: 'meal', next: 'meal' },
        { label: "I'll serve my time.", action: 'close' },
      ],
    },
    meal: {
      speaker: 'Officer Hale',
      text: "Prison stew. It's not gourmet but it's food.",
      choices: [bye],
    },
  };
}

export const GOSSIP: string[] = [
  'They say the stock market is going to hit a new high before the end of the week.',
  'Some tycoon got caught drink driving last night. Ended up in the cells.',
  'The new stadium out east is hosting a big match soon.',
];
