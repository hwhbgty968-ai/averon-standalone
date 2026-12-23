import { BIOS, currentStep, nextPart, pastKnown, played, type StorySave } from './stories';

export interface DialogueCtx {
  story?: StorySave;
  now?: number;
  habit?: number;
  tipsy: number;
  hunger: number;
  cash: number;
  jailSec: number;
  bail: number;
  points: number;
  hour: number;
  health: number;
  carHealth: number;
  repairCost: number;
  insured: boolean;
  lawsuit: number; // amount, 0 = none
  medCost: number;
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
  jo: {
    name: 'Jo Carrow (Mum)',
    intro: 'Sit, sit. I was just counting them in.',
    topics: [
      { label: 'How is the boat?', reply: 'Vain. She likes a clean deck and a following wind. Do not tell her she is small.' },
      { label: 'Do you ever dream about it?', reply: 'Less. I used to be in the engine room. Now I mostly dream that I have forgotten to buy milk. You have no idea how happy that makes me.' },
      { label: 'I am glad you are here.', reply: 'I counted the boats every night for nineteen years, love. Now I can stop at one.' },
    ],
  },
  ines: {
    name: 'Captain Varga (Harbour master)',
    intro: 'Mind the ropes. If you have a boat and an hour to spare, I have work. If you have neither, admire the view and stay behind the yellow line.',
    topics: [
      { label: 'What is out there?', reply: 'Gull Island and its lighthouse to the south-west. A cove to the east that I officially know nothing about. And the reef to the south, with the Marigold on it. Red buoys on your left going out, green on your right.' },
      { label: 'Any advice at sea?', reply: 'Slow down before you turn. Shallow water is pale water. And if the patrol launch comes alongside, be polite. They are bored, and boredom makes people thorough.' },
    ],
    extra: [{ label: 'Do you have any work for me?', action: 'port_work' }],
  },
  femi: {
    name: 'Femi (Dockhand)',
    intro: 'Careful, that one swings. Welcome to the loud end of the city!',
    topics: [
      { label: 'What does the big ship carry?', reply: 'The Meridian Star? Today it is bicycles, tinned peaches and something in a cold box that nobody will explain. She turns round in two days.' },
      { label: 'Need a hand?', reply: 'Always. Ask Captain Varga for the quayside shift. No boat needed, just legs.' },
    ],
    extra: [{ label: 'Sign me up for a shift.', action: 'port_work' }],
  },
  rosa: {
    name: 'Rosa (Fishmonger)',
    intro: 'Fresh this morning, love. Or are you selling?',
    topics: [
      { label: 'What bites around here?', reply: 'Off the piers, mackerel, bass and flounder. Further out, cod, and tuna if your arms are up to it. Round the wreck there are groupers the size of a dog. And come out at night for lantern squid. They glow.' },
      { label: 'How do I land a big one?', reply: 'Strike when the float goes under. Then hold to reel, and let go when it runs. The line will tell you. Fight it and you lose it. That goes for people too.' },
    ],
    extra: [{ label: 'Buy my catch, or sell me a rod.', action: 'port_market' }],
  },
  sol: {
    name: 'Sol (Ferryman)',
    intro: 'Morning. Or evening. It is all the same tide. Gull Island, is it?',
    topics: [{ label: 'What is on the island?', reply: 'A lighthouse, a cottage, a bench with the best view in Averon, and a man who could use a visitor. Half a minute each way in my hands.' }],
    extra: [{ label: 'One for Gull Island, please ($8).', action: 'ferry' }],
  },
  wren: {
    name: 'Wren (Boat hire)',
    intro: 'Hello! Rowing boat to motor yacht, and I will only laugh at your parking a little.',
    topics: [
      { label: 'Is it hard to drive?', reply: 'W to go, S to slow and back up, A and D to steer. Hold Shift for full throttle. She keeps sliding when you turn, so think early. Press E to step off when you are alongside something.' },
      { label: 'What if I get lost?', reply: 'Look for the cranes. If you can see the cranes, you can get home. If the boat is out of reach, ask me and I will bring her back round.' },
    ],
    extra: [{ label: 'Show me the boats.', action: 'port_boats' }],
  },
  bram: {
    name: 'Bram (Lighthouse keeper)',
    intro: 'Wipe your feet. There is tea, if you do not mind it strong enough to stand on.',
    topics: [{ label: 'May I look around?', reply: 'As long as you like. The bench on the west side is the best seat. Stay off the south rocks when it blows.' }],
    gift: { label: 'Bring him a newspaper ($4)', cost: 4, mood: 8, reply: 'Today\'s! They usually reach me when the news has already sorted itself out. Thank you.' },
  },
  kestrel: {
    name: 'Kestrel',
    intro: 'You were not followed. I checked. Say what you came to say.',
    topics: [
      { label: 'What is this place?', reply: 'A nature reserve. We conserve privacy.' },
      { label: 'What about the patrol?', reply: 'One launch, blue stripe, same loop all night. Keep a good hundred metres from it while you carry anything of mine and it will never know your name.' },
    ],
    extra: [{ label: 'I am looking for quiet work.', action: 'port_work' }],
  },
  angler: {
    name: 'Walter (Angler)',
    intro: 'Shh. You will wake them.',
    topics: [{ label: 'Can I fish here?', reply: 'Of course. Get a rod from Rosa under the red roof, stand at the end of the pier and press F. Then the secret is to want nothing.' }],
  },
};

export function getTalkTree(key: string, ctx: DialogueCtx): DialogueTree | null {
  if (key === 'officer') return officerTree(ctx);
  if (key === 'sergeant') return sergeantTree(ctx);
  if (key === 'guard') return guardTree(ctx);
  if (key === 'paramedic') return paramedicTree(ctx);
  if (key === 'firefighter') return firefighterTree(ctx);
  if (key === 'lawyer') return lawyerTree(ctx);
  if (key === 'dispatch') return dispatchTree(ctx);
  if (key === 'mechanic') return mechanicTree(ctx);
  const t = TALKS[key];
  if (!t) return null;
  const tree: DialogueTree = {};
  const drunk = ctx.tipsy >= 70 && t.introDrunk;
  const startChoices: DialogueChoice[] = [];
  const step = ctx.story ? currentStep(ctx.story) : null;
  if (step?.who === key) startChoices.push({ label: `★ ${step.goal}`, action: 'story' });
  if (t.service) startChoices.push({ label: t.service, action: 'menu' });
  if (ctx.story && BIOS[key]) {
    const n = nextPart(ctx.story, key, ctx.now ?? Date.now());
    if (n !== null) {
      startChoices.push({ label: BIOS[key].ask[n], action: 'bio', next: 'bio' });
      tree.bio = { speaker: t.name, text: BIOS[key].parts[n], choices: [{ label: n === 2 ? 'Thank you for telling me.' : 'Go on, another time.', next: 'start' }, bye] };
    }
  }
  t.topics.forEach((tp, i) => {
    startChoices.push({ label: tp.label, next: `t${i}` });
    tree[`t${i}`] = { speaker: t.name, text: tp.reply, choices: [{ label: 'Anything else?', next: 'start' }, bye] };
  });
  if (t.gift) {
    startChoices.push({ label: t.gift.label, action: 'gift', arg: 0, next: 'gift' });
    tree['gift'] = { speaker: t.name, text: t.gift.reply, choices: [{ label: 'Anything else?', next: 'start' }, bye] };
  }
  for (const c of t.extra ?? []) startChoices.push(c);
  if (key === 'doctor' && (ctx.habit ?? 0) > 5) startChoices.push({ label: 'I want to stop using. ($300)', action: 'detox' });
  startChoices.push(bye);
  let intro = drunk ? t.introDrunk! : t.intro;
  if (key === 'rosa' && ctx.story && pastKnown(ctx.story)) {
    intro = 'There you are. You are thin. Wash your hands and tell me what you have caught.';
    if (played(ctx.story, 'vesper')) {
      startChoices.splice(-1, 0, { label: 'You sent her photographs.', next: 'rosaKnew' });
      tree['rosaKnew'] = { speaker: t.name, text: 'I sent photographs to a steel door, once a year. I never asked who opened them. If I had asked, somebody might have told me, and then I would have had to lie to you. I am a terrible liar, love. So I gutted fish.', choices: [{ label: 'Come here, Rosa.', next: 'start' }, bye] };
    }
  }
  tree['start'] = { speaker: t.name, text: intro, choices: startChoices };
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

function paramedicTree(ctx: DialogueCtx): DialogueTree {
  return {
    start: {
      speaker: 'Paramedic Dana',
      text: ctx.health < 40 ? "You took a hard knock. Sit down, let me look at you. I'd recommend a full check-up." : "Are you alright? Let me check you over, nothing looks too serious.",
      choices: [
        { label: 'Quick first aid (free, +15 health)', action: 'first_aid', next: 'start' },
        { label: `Full hospital check-up ($${ctx.medCost}, big health boost)`, action: 'hospital', next: 'start' },
        { label: "I'm fine, thanks.", action: 'close' },
      ],
    },
  };
}

function firefighterTree(ctx: DialogueCtx): DialogueTree {
  return {
    start: {
      speaker: 'Firefighter Cole',
      text: 'Fire is out. Nobody else was hurt. Please keep clear of the vehicle until it cools down.',
      choices: [
        { label: 'Thank you so much.', next: 'thanks' },
        { label: 'Is the car salvageable?', next: 'car' },
      ],
    },
    thanks: { speaker: 'Firefighter Cole', text: "All in a day's work. Drive carefully out there.", choices: [bye] },
    car: {
      speaker: 'Firefighter Cole',
      text: ctx.carHealth <= 0 ? "Honestly? That's a write-off. A mechanic can rebuild it, but it will cost." : `It's at ${Math.round(ctx.carHealth)}%. A mechanic can fix it up.`,
      choices: [{ label: 'Thanks.', action: 'close' }],
    },
  };
}

function lawyerTree(ctx: DialogueCtx): DialogueTree {
  const choices: DialogueChoice[] = [];
  if (ctx.lawsuit > 0) {
    choices.push({ label: `Fight the $${ctx.lawsuit.toLocaleString()} lawsuit ($700 retainer)`, action: 'lawsuit_lawyer', next: 'start' });
    choices.push({ label: `Just pay it ($${ctx.lawsuit.toLocaleString()})`, action: 'lawsuit_pay', next: 'start' });
  }
  if (ctx.jailSec > 0) choices.push({ label: 'Get my sentence cut ($900)', action: 'lawyer_arrest', next: 'start' });
  choices.push({ label: 'What can you do for me?', next: 'info' });
  choices.push({ label: 'Goodbye.', action: 'close' });
  return {
    start: {
      speaker: 'Ms. Reyes (Attorney)',
      text: ctx.lawsuit > 0 ? `I've read the claim. They want $${ctx.lawsuit.toLocaleString()}. Ignore it and the court adds 50%. How do you want to play this?` : ctx.jailSec > 0 ? 'I hear you are in custody. I can speak to the judge.' : 'Reyes and Partners. No active cases against you right now. Keep it that way.',
      choices,
    },
    info: {
      speaker: 'Ms. Reyes (Attorney)',
      text: 'Lawsuits: I take a $700 retainer, then I usually settle for about a third, and sometimes get it thrown out. Criminal cases: $900 and I halve your sentence. Insurance helps with crashes too.',
      choices: [{ label: 'Understood.', next: 'start' }, bye],
    },
  };
}

function mechanicTree(ctx: DialogueCtx): DialogueTree {
  return {
    start: {
      speaker: 'Joe (Mechanic)',
      text: ctx.carHealth >= 99 ? 'Your ride looks perfect. Come back when you scratch it.' : `Car is at ${Math.round(ctx.carHealth)}%. ${ctx.carHealth <= 0 ? "It's a wreck, but I can rebuild it. " : ''}Repairs will be $${ctx.repairCost.toLocaleString()}${ctx.insured ? ' (insurance covers 80%)' : ''}.`,
      choices: [
        { label: `Repair my car ($${ctx.repairCost.toLocaleString()})`, action: 'repair', next: 'start' },
        { label: ctx.insured ? 'I am insured already.' : 'Tell me about insurance', next: 'ins' },
        bye,
      ],
    },
    ins: {
      speaker: 'Joe (Mechanic)',
      text: ctx.insured ? 'Good. AVERON Mutual pays 80% of repairs and 60% of hospital bills.' : 'AVERON Mutual: $600 once. Then they pay 80% of repairs, 60% of hospital bills. Worth it if you drive like you do.',
      choices: ctx.insured ? [{ label: 'Back', next: 'start' }, bye] : [{ label: 'Buy insurance ($600)', action: 'insure', next: 'start' }, { label: 'Back', next: 'start' }, bye],
    },
  };
}

function dispatchTree(ctx: DialogueCtx): DialogueTree {
  return {
    start: {
      speaker: 'Emergency Dispatch',
      text: 'AVERON emergency services. What do you need?',
      choices: [
        { label: 'Ambulance (a medic comes to you)', action: 'call_ambulance' },
        { label: 'Mechanic: repair or insure my car', next: 'mech' },
        { label: ctx.lawsuit > 0 ? `Lawyer: I have a $${ctx.lawsuit.toLocaleString()} lawsuit` : 'Lawyer', next: 'law' },
        { label: 'Never mind.', action: 'close' },
      ],
    },
    mech: { speaker: 'Emergency Dispatch', text: 'Putting you through to Joe.', choices: [{ label: 'Talk to Joe', action: 'open_mechanic' }] },
    law: { speaker: 'Emergency Dispatch', text: 'Putting you through to Reyes and Partners.', choices: [{ label: 'Talk to Ms. Reyes', action: 'open_lawyer' }] },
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
        { label: 'Call my lawyer ($900, halves the sentence)', action: 'lawyer_arrest', next: 'start' },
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
