// Starting a company properly, and the meetings that come with running one. No drawing and no saving in here.

import { EMPLOYEE_ROLES } from './catalogs';
import { CITY_CELLS, type ArchId, type Cell, type District } from './cityPlan';
import type { BusinessDef, BusinessEvalResult, OwnedBusiness } from './types';

export type LegalForm = 'sole' | 'ltd';
/** A block of the city, or one of the three streets from before you could pick a block. */
export type SiteId = string;
export type MeetingKind = 'loan' | 'investor' | 'supplier' | 'client' | 'team' | 'landlord' | 'review' | 'buyout';

/** The paperwork behind a business. Ones bought before this existed have none, and run as they always did. */
export interface Company {
  name: string;
  /** What it is, when it was your own idea. */
  trade?: string;
  form: LegalForm;
  site: SiteId;
  /** fitout: builders are in. staffing: waiting for the inspector, who wants to see your team. open: trading. */
  stage: 'fitout' | 'staffing' | 'open';
  left: number;
  loan: number;
  payPerSec: number;
  /** Part of the profit that goes to your investor. */
  share: number;
  /** What you pay for stock and rent against the going rate (1 = normal). */
  goods: number;
  rent: number;
  contracts: { who: string; perSec: number; left: number }[];
}

export interface Plan { name: string; /** What it is, when it was your own idea. */ trade?: string; form: LegalForm; site: SiteId; loan: number; rate: number; invest: number; share: number }

export const FORMS: Record<LegalForm, { name: string; blurb: string; pct: number; min: number }> = {
  sole: { name: 'Sole trader', blurb: 'Quick and cheap. You keep it simple, but nobody can buy a share.', pct: 0.02, min: 20 },
  ltd: { name: 'Limited company', blurb: 'More paperwork. You can take investors, and clients trust you more.', pct: 0.08, min: 60 },
};
export interface Site { name: string; blurb: string; area: string; deposit: number; rent: number; demand: number }
export const SITES: Record<string, Site> = {
  side: { name: 'Side street', blurb: 'Cheap, quiet, and people have to know you are there.', area: 'side', deposit: 0.08, rent: 0.7, demand: 0.84 },
  high: { name: 'High street', blurb: 'Fair rent and steady footfall.', area: 'high', deposit: 0.2, rent: 1.1, demand: 1.06 },
  water: { name: 'Waterfront', blurb: 'The best address in town, and the rent to prove it.', area: 'water', deposit: 0.45, rent: 1.75, demand: 1.26 },
};
/** What each part of the city is like to trade in. */
export const AREAS: Record<District, { blurb: string; deposit: number; rent: number; demand: number }> = {
  downtown: { blurb: 'Everybody walks past. Everybody pays for it.', deposit: 0.4, rent: 1.6, demand: 1.24 },
  harbor: { blurb: 'Cheap floors, big doors, lorries at dawn.', deposit: 0.08, rent: 0.7, demand: 0.9 },
  campus: { blurb: 'Students: always hungry, never early.', deposit: 0.16, rent: 0.95, demand: 1.06 },
  suburb: { blurb: 'Families who come back every week for years.', deposit: 0.12, rent: 0.8, demand: 0.97 },
  wild: { blurb: 'Lakes, day trips and very little rent.', deposit: 0.06, rent: 0.6, demand: 0.84 },
};
/** Some things belong in some places. */
const FIT: Record<string, Partial<Record<District, number>>> = {
  boutique_hotel: { downtown: 1.08, wild: 1.38 }, averon_logistics: { harbor: 1.35, downtown: 0.8 }, builder: { harbor: 1.3, suburb: 1.12, downtown: 0.86 }, garage: { harbor: 1.26, suburb: 1.1 },
  tech_repair_studio: { campus: 1.24 }, corner_coffee_kiosk: { campus: 1.14 }, gym: { campus: 1.14, suburb: 1.08 }, nightclub: { downtown: 1.12, harbor: 1.24, suburb: 0.68 },
  cinema: { suburb: 1.16, campus: 1.1 }, bakery: { suburb: 1.18 }, salon: { suburb: 1.16 }, neighborhood_minimart: { suburb: 1.18 }, clothes: { downtown: 1.12 }, averon_bistro: { downtown: 1.08, wild: 1.12 },
};
/** Blocks that bring their own crowd. */
const PULL: Partial<Record<ArchId, number>> = { mall: 1.12, station: 1.14, stadium: 1.12, market: 1.1, fairground: 1.12, resort: 1.1, zoo: 1.08, forest: 0.86, windmill: 0.84, power: 0.88, containers: 0.92 };
const blocks = new Map(CITY_CELLS.map((c) => [c.id, c]));
export const blockOf = (site: SiteId): Cell | null => blocks.get(site) ?? null;
export function siteOf(site: SiteId, type = ''): Site {
  const c = blocks.get(site);
  if (!c) return SITES[site] ?? SITES.high;
  const a = AREAS[c.district], pull = PULL[c.arch] ?? 1;
  return { name: c.name, blurb: a.blurb, area: c.district, deposit: a.deposit, rent: Math.round(a.rent * (0.6 + pull * 0.4) * 100) / 100, demand: Math.round(a.demand * pull * (FIT[type]?.[c.district] ?? 1) * 100) / 100 };
}

export const LOAN_SEC = 1800;
/** How long the builders need, in seconds. */
export const fitoutSec = (def: BusinessDef): number => Math.round(30 + Math.min(90, Math.log10(def.foundCost / 500) * 34));

/** `total` is due when you sign. `team` is the smallest team that can open the doors, paid as you hire them. */
export interface Costs { fitout: number; deposit: number; legal: number; total: number; team: number }
export function startCosts(def: BusinessDef, form: LegalForm, site: SiteId): Costs {
  const legal = Math.max(FORMS[form].min, Math.round(def.foundCost * FORMS[form].pct));
  const deposit = Math.round(def.foundCost * siteOf(site).deposit);
  const team = def.roleSlots.reduce((a, q) => a + (q.required ? q.minCount * (EMPLOYEE_ROLES.find((e) => e.id === q.roleId)?.hireCost ?? 0) : 0), 0);
  return { fitout: def.foundCost, deposit, legal, total: def.foundCost + deposit + legal, team };
}

/** Names people type, without anything the page would read as formatting. */
export const plain = (s: string): string => s.replace(/\s*&\s*/g, ' and ').replace(/[<>"]/g, '').trim().slice(0, 28);

export function newCompany(def: BusinessDef, p: Plan): Company {
  return {
    name: plain(p.name) || def.name, ...(p.trade ? { trade: plain(p.trade) } : {}), form: p.form, site: p.site, stage: 'fitout', left: fitoutSec(def),
    loan: Math.round(p.loan * (1 + p.rate)), payPerSec: (p.loan * (1 + p.rate)) / LOAN_SEC, share: p.share, goods: 1, rent: 1, contracts: [],
  };
}

/** What a business takes in a normal second when it is running well. Deals are sized against this. */
export const typicalSales = (def: BusinessDef, level = 1): number => (def.baseDemandPerMin * def.unitPrice * Math.pow(def.revPerLevelMult, level - 1)) / 60;

// ---------------------------------------------------------------- Meetings

export interface Meeting { id: number; kind: MeetingKind; biz: string; left: number; prep?: boolean }
export interface Board { diary: Meeting[]; next: number; seq: number; attended: number; missed: number; last?: MeetingKind;
  /** Seconds until a bank or an investor who said no will see you again. */
  refused: Partial<Record<MeetingKind, number>> }
export const newBoard = (): Board => ({ diary: [], next: 40, seq: 1, attended: 0, missed: 0, refused: {} });
/** How long an invitation stays open. */
export const DIARY_SEC = 240;

export interface Guest { name: string; role: string; cares: string; seat: number }
export const GUESTS: Record<MeetingKind, Guest> = {
  loan: { name: 'Priya Nair', role: 'Business lending, Averon Central Bank', cares: 'She lends to people who know their own numbers. Never ask her for more than you need.', seat: 0 },
  investor: { name: 'Helena Marsh', role: 'Marsh Capital', cares: 'She backs people with a plan to grow. She hates being flattered.', seat: 1 },
  supplier: { name: 'Dmitri Halloran', role: 'Northgate Supplies', cares: 'He wants regular orders and to be paid on time. Threats annoy him.', seat: 2 },
  client: { name: 'Yuki Tanaka', role: 'City Events', cares: 'She has been let down before. Promise only what your team can deliver.', seat: 3 },
  team: { name: 'Sam Oduya', role: 'Speaking for your staff', cares: 'Sam wants to be listened to first, and paid second.', seat: 4 },
  landlord: { name: 'Gerald Finch-Hatton', role: 'Your landlord', cares: 'He would rather have a tenant who stays than a few more dollars.', seat: 5 },
  review: { name: 'Beatrix Cole', role: 'Your accountant', cares: 'She already knows the answer to every question she asks. Do not guess.', seat: 6 },
  buyout: { name: 'Victor Lindqvist', role: 'Lindqvist Group', cares: 'He opens low. He respects people who can walk away.', seat: 7 },
};
export const TITLES: Record<MeetingKind, string> = {
  loan: 'Bank loan', investor: 'Investor pitch', supplier: 'Supplier talks', client: 'New contract', team: 'Staff meeting', landlord: 'Rent review', review: 'Quarterly review', buyout: 'Buyout offer',
};

/** The true state of the business when you sit down. Answers are judged against it. */
export interface Facts {
  name: string; form: LegalForm; margin: number; profit: number; sales: number; rep: number; morale: number; supply: number;
  staffed: boolean; spare: number; cash: number; need: number; others: number; record: number; level: number; loan: number;
}

export interface Answer { label: string; reply: string; score: number }
export interface Round { ask: string; answers: Answer[] }
export interface MeetingState { kind: MeetingKind; facts: Facts; trust: number; rounds: Round[]; at: number }

const usd = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;
const pct = (n: number): string => `${Math.round(n * 100)}%`;

/** Where they stand before you say anything. */
export function openingTrust(kind: MeetingKind, f: Facts, prep = false): number {
  let t = 42 + (prep ? 10 : 0) - Math.min(15, f.record * 5);
  if (kind === 'loan' || kind === 'investor') t += Math.min(12, f.others * 5) + (f.cash >= f.need * 0.5 ? 6 : f.cash < f.need * 0.15 ? -6 : 0);
  else if (kind === 'team') t += (f.morale - 60) * 0.3;
  else t += (f.rep - 60) * 0.25 + (f.profit > 0 ? 4 : -4);
  if (kind === 'client' && f.form === 'ltd') t += 6;
  return Math.max(10, Math.min(75, Math.round(t)));
}

/** Three rounds each. The right answer depends on your figures, so the same reply is not always the good one. */
export function roundsFor(kind: MeetingKind, f: Facts): Round[] {
  const good = f.margin > 0.18, busy = f.spare < 0.12, happy = f.morale >= 70, known = f.rep >= 65;
  switch (kind) {
    case 'loan': return [
      { ask: `So, ${f.name}. It costs ${usd(f.need)} to open. Why should it work here?`, answers: [
        { label: 'I have costed the rent, wages and stock. Here is the month that worries me.', reply: 'You brought the bad month with you. Most people hide it.', score: 14 },
        { label: 'Everybody I have asked says they would come.', reply: 'Your friends are very kind. They are not a forecast.', score: -6 },
        { label: f.others ? 'I already run a business in this city.' : 'I will work every hour there is.', reply: f.others ? 'I looked it up before you sat down. It helps.' : 'I believe you. Hours do not repay loans, though.', score: f.others ? 12 : 2 },
      ] },
      { ask: `How much of your own money is going in? I can see ${usd(f.cash)} in your name.`, answers: [
        { label: 'A real share of it. If it hurts you, it hurts me first.', reply: f.cash >= f.need * 0.25 ? 'Good. That is the sentence I need in the file.' : 'With that balance? Let us stay truthful, shall we.', score: f.cash >= f.need * 0.25 ? 14 : -10 },
        { label: 'Not much. That is why I am here, and I would rather say so.', reply: 'Honest. It makes it harder, but honest I can work with.', score: f.cash >= f.need * 0.25 ? 0 : 9 },
        { label: 'Does that matter?', reply: 'It is the only thing that matters.', score: -12 },
      ] },
      { ask: 'And if the first months are quiet, who gets paid?', answers: [
        { label: 'Staff, then you, then rent, then me.', reply: 'In that order. Yes.', score: 14 },
        { label: 'It will not be quiet.', reply: 'It is always quiet.', score: -9 },
        { label: 'I would come and tell you before you had to ring me.', reply: 'You would be the first this year.', score: 9 },
      ] },
    ];
    case 'investor': return [
      { ask: `I have read the page on ${f.name}. Tell me what is not on the page.`, answers: [
        { label: 'What goes wrong first, and what I do that morning.', reply: 'Finally. An adult.', score: 13 },
        { label: 'I have followed your work for years. You are an inspiration.', reply: 'I am a chequebook. Carry on.', score: -9 },
        { label: 'One site to prove it, then a second.', reply: 'Second sites are where people come undone. But I like the direction.', score: 10 },
      ] },
      { ask: 'Who else does this in Averon, and why do you beat them?', answers: [
        { label: 'Nobody does this.', reply: 'I walked past two on the way here.', score: -11 },
        { label: 'Three do. They close when people finish work. I will not.', reply: 'You went and looked at their doors. Good.', score: 14 },
        { label: 'We will be cheaper.', reply: 'Then so will they, by Thursday.', score: -3 },
      ] },
      { ask: 'If I put money in, what do you want from me apart from the money?', answers: [
        { label: 'Your phone number, for the day I am about to make a mistake.', reply: 'That is the cheapest thing I own, and nobody asks for it.', score: 13 },
        { label: 'Nothing. I would rather be left alone.', reply: 'Then get a loan.', score: -6 },
        { label: 'Introductions to two suppliers. I have the names here.', reply: 'You did your homework on my address book. Fine.', score: 10 },
      ] },
    ];
    case 'supplier': return [
      { ask: `You want a better price. ${f.supply < 30 ? 'I see your shelves are nearly empty.' : 'Everybody does.'} Why should I?`, answers: [
        { label: 'Because I will order every week, on a fixed day.', reply: 'A fixed day. I could kiss you. I will not.', score: 14 },
        { label: 'Because I can go somewhere else tomorrow.', reply: 'The door is behind you. It sticks a little.', score: f.sales > 40 ? 2 : -10 },
        { label: 'Could you? As a favour?', reply: 'I have a brother for favours.', score: -4 },
      ] },
      { ask: 'What about payment? I have been waiting ninety days on some of these people.', answers: [
        { label: 'Seven days. In writing.', reply: f.cash > f.sales * 60 ? 'I checked, and I believe you.' : 'With your bank balance? Brave. But all right.', score: f.cash > f.sales * 60 ? 14 : 3 },
        { label: 'Thirty days, like everybody else.', reply: f.cash > f.sales * 60 ? 'Like everybody else says. Fine.' : 'Sensible, with your balance. I would rather a slow yes than a fast lie.', score: f.cash > f.sales * 60 ? 4 : 11 },
        { label: 'When I can.', reply: 'That is what the ninety-day people said.', score: -13 },
      ] },
      { ask: 'And if my van is late one morning?', answers: [
        { label: 'Ring me at six and I will open with what I have.', reply: 'You would be surprised how rare that is.', score: 11 },
        { label: 'Then I take it off the bill.', reply: 'Hm. That is fair. I do not enjoy it, but it is fair.', score: 3 },
        { label: 'It had better not be.', reply: 'It is a van. In traffic.', score: -8 },
      ] },
    ];
    case 'client': return [
      { ask: `We have a run of events and need somebody like ${f.name}. Are you too busy for us?`, answers: [
        { label: busy ? 'Nearly. I would hire before I said yes.' : 'We have room. I can show you the rota.', reply: busy ? 'Thank you. The last people said "no problem".' : 'A rota. Printed. Lovely.', score: 14 },
        { label: 'Never too busy for you.', reply: busy ? 'I counted the queue on my way in.' : 'That is sweet. It is not an answer.', score: busy ? -12 : -2 },
        { label: 'What would the first week look like?', reply: 'Heavy, then steady. It is a good question.', score: 9 },
      ] },
      { ask: `People say your work is ${known ? 'reliable' : 'a bit up and down'}. Is that fair?`, answers: [
        { label: known ? 'It is. Ask any of these three customers.' : 'It was. Here is what we changed.', reply: known ? 'I already rang one. She was glowing.' : 'All right. I would sooner hear that from you than find out.', score: 13 },
        { label: 'People talk.', reply: 'They do. To me, mostly.', score: -8 },
        { label: known ? 'We are the best in the city.' : 'That is not fair at all.', reply: known ? 'Everybody I meet is the best in the city.' : 'Hm. I have it in two emails.', score: known ? -2 : -11 },
      ] },
      { ask: 'If something breaks on the night, what do I do?', answers: [
        { label: 'Ring me. Not an office. Me.', reply: 'Give me the number now, please.', score: 13 },
        { label: 'It is all in the contract.', reply: 'The contract will not be standing in a field with two hundred guests.', score: -7 },
        { label: 'We bring a spare of everything.', reply: 'I am going to write that on a wall.', score: 11 },
      ] },
    ];
    case 'team': return [
      { ask: happy ? 'People are mostly all right, you know. They asked me to say that first.' : 'I will be straight with you. People are tired, and two of them are looking at other jobs.', answers: [
        { label: 'Before I say anything: what is the worst part of the day?', reply: 'The last hour. Nobody has ever asked that. The last hour, every day.', score: 14 },
        { label: 'Everybody is tired, Sam.', reply: 'Right. I will tell them you said so.', score: happy ? -5 : -13 },
        { label: 'Tell me names.', reply: 'No.', score: -9 },
      ] },
      { ask: `They have seen the queue, and they can guess we are ${f.profit > 0 ? 'making money' : 'not making money'}. They would like to be told.`, answers: [
        { label: f.profit > 0 ? 'We are. Here is the figure, and here is where it goes.' : 'We are losing money. Here is the figure, and here is my plan.', reply: 'You could have heard a pin drop out there. They will respect that.', score: 13 },
        { label: 'That is not for staff to worry about.', reply: 'They worry anyway. Now they worry and guess.', score: -10 },
        { label: f.profit > 0 ? 'We only just get by.' : 'We are doing brilliantly.', reply: 'Sam looks at the floor. Sam has seen the till.', score: -13 },
      ] },
      { ask: 'Last thing. If somebody has an idea, where does it go?', answers: [
        { label: 'Ten minutes, every Monday, standing up, with me.', reply: 'Standing up. So it stays ten minutes. Clever.', score: 12 },
        { label: 'There is a box by the door.', reply: 'There is. It has a sandwich in it.', score: -5 },
        { label: 'To you, and you get paid extra for it.', reply: 'Well. I came in here for them. But thank you.', score: 9 },
      ] },
    ];
    case 'landlord': return [
      { ask: 'Rents on your street are up, I am afraid. I had a figure in mind.', answers: [
        { label: 'So did I. Here is what the place next door really pays.', reply: 'You asked them? Goodness. People do not usually ask them.', score: 14 },
        { label: 'I cannot afford a cent more.', reply: good ? 'I had lunch there yesterday, dear boy. I had to queue.' : 'No. I did wonder. It looked quiet.', score: good ? -10 : 8 },
        { label: 'What figure?', reply: 'A round one.', score: 0 },
      ] },
      { ask: 'And do you see yourself staying?', answers: [
        { label: 'Five years, if we agree today.', reply: 'Five. My wife would like five. We could plan a holiday.', score: 14 },
        { label: 'I am looking at other places.', reply: 'Are you. Well. One does.', score: -4 },
        { label: 'Month by month suits me.', reply: 'It does not suit the roof.', score: -7 },
      ] },
      { ask: 'There is the matter of the back wall. It lets in a little weather.', answers: [
        { label: 'I will fix it, and you hold the rent.', reply: 'You will fix it? Yourself? Done.', score: 13 },
        { label: 'That is your wall.', reply: 'Technically. Yes. Technically.', score: 3 },
        { label: 'A little? There is a fern.', reply: 'He laughs until he has to sit down. He was already sitting down.', score: 8 },
      ] },
    ];
    case 'review': return [
      { ask: `Quick one. Out of every dollar ${f.name} takes, how much do you keep?`, answers: [
        { label: `About ${Math.max(0, Math.round(f.margin * 100))} cents.`, reply: 'To the cent. You read your own accounts. I may cry.', score: 15 },
        { label: `About ${Math.max(5, Math.round(f.margin * 100) + 24)} cents.`, reply: 'I wish. That is before wages, tax and sadness.', score: -9 },
        { label: 'I would have to check.', reply: 'Better than guessing. Check weekly, not when I visit.', score: 3 },
      ] },
      { ask: f.loan > 0 ? `You still owe the bank ${usd(f.loan)}. Does it keep you up at night?` : 'No debt. Nice and tidy. Is that a plan, or an accident?', answers: [
        { label: f.loan > 0 ? 'It is paid down every second, and I leave it alone.' : 'A plan. I will borrow when there is something to build.', reply: 'Exactly right.', score: 12 },
        { label: f.loan > 0 ? 'I was going to stop paying for a bit.' : 'What is debt?', reply: 'I am going to pretend my hearing aid is off.', score: -13 },
        { label: 'I try not to think about it.', reply: 'That is what I am for. But do try.', score: -3 },
      ] },
      { ask: 'And these receipts in the shoebox. Is that a hot tub?', answers: [
        { label: 'That one is mine. Take it out.', reply: 'Thank you. You have just saved us both a letter.', score: 12 },
        { label: 'Staff wellbeing.', reply: 'It is delivered to your home address.', score: -10 },
        { label: 'What would you do?', reply: 'Take it out, claim the van instead. There we are.', score: 9 },
      ] },
    ];
    case 'buyout': return [
      { ask: `I like ${f.name}. I would like it more if it were mine. Is it for sale?`, answers: [
        { label: 'Everything is. Not everything is cheap.', reply: 'Ha. All right. We are going to get along.', score: 12 },
        { label: 'Yes! How much?', reply: 'You have just cost yourself a boat.', score: -12 },
        { label: 'No. But you came all this way, so talk.', reply: 'He sits back down, and he looks happier.', score: 14 },
      ] },
      { ask: good ? 'The books are strong. I assume you would claim they get stronger.' : 'The books are thin, if I may say so.', answers: [
        { label: good ? 'They do. Here are the last three months.' : 'They are. You are buying the corner, the team and the name.', reply: good ? 'Annoying. Good, but annoying.' : 'That is a better answer than the books.', score: 13 },
        { label: 'Your people must have read them wrong.', reply: 'My people do not read things wrong. They would not dare.', score: -8 },
        { label: 'Name another corner like it.', reply: 'He looks out of the window for a while.', score: 9 },
      ] },
      { ask: 'My offer is good until I finish this coffee.', answers: [
        { label: 'Then have another one. I will get it.', reply: 'He starts laughing and puts the cup down.', score: 14 },
        { label: 'All right, all right.', reply: 'He drinks faster.', score: -11 },
        { label: 'Say nothing.', reply: 'The clock is very loud. He adds a little.', score: 11 },
      ] },
    ];
  }
}

export function openMeeting(kind: MeetingKind, facts: Facts, prep = false): MeetingState {
  const rounds = roundsFor(kind, facts).map((q) => ({ ask: q.ask, answers: q.answers.map((a) => ({ a, k: Math.random() })).sort((x, y) => x.k - y.k).map((x) => x.a) }));
  return { kind, facts, trust: openingTrust(kind, facts, prep), rounds, at: 0 };
}
export function speak(m: MeetingState, i: number): Answer {
  const a = m.rounds[m.at].answers[i];
  m.trust = Math.max(0, Math.min(100, m.trust + a.score));
  m.at++;
  return a;
}

// ---------------------------------------------------------------- What they put on the table

export type Deal =
  | { type: 'loan'; amount: number; rate: number }
  | { type: 'invest'; amount: number; share: number }
  | { type: 'goods'; factor: number }
  | { type: 'rent'; factor: number }
  | { type: 'contract'; perSec: number; sec: number; who: string }
  | { type: 'morale'; gain: number; bonus: number }
  | { type: 'tax'; cut: number }
  | { type: 'sale'; price: number }
  | { type: 'none' };
export interface Offer { deal: Deal; says: string; terms: string; yes: string }

/** Needs at least this much trust before they will make a real offer. */
export const TRUST_NEEDED = 50;

/** `ask` is the share of the start-up cost you asked for (loans and investors). */
export function offerFor(m: MeetingState, def: BusinessDef, biz: OwnedBusiness | null, ask = 0.6, worth = def.baseValuation): Offer {
  const t = m.trust, f = m.facts, k = Math.max(0, Math.min(1, (t - TRUST_NEEDED) / 40)), sales = typicalSales(def, biz?.level ?? 1);
  const no = (says: string): Offer => ({ deal: { type: 'none' }, says, terms: '', yes: 'Thank you for your time.' });
  switch (m.kind) {
    case 'loan': {
      if (t < TRUST_NEEDED + (ask - 0.4) * 40) return no('I cannot take this one upstairs. Ask for less, or come back when more of the money is yours. I mean that: come back.');
      const rate = Math.round((0.22 - k * 0.14) * 100) / 100, amount = Math.round(f.need * ask);
      return { deal: { type: 'loan', amount, rate }, says: 'I can do this. Read it before you sign it. Nobody ever does.', terms: `${usd(amount)} now, at ${pct(rate)}. You pay back ${usd(amount * (1 + rate))} over thirty minutes of trading.`, yes: 'Sign for the loan.' };
    }
    case 'investor': {
      if (t < TRUST_NEEDED + (ask - 0.4) * 30) return no('It is a no today. It is not a no to you. Get it open, show me a good month, and ring again.');
      const share = Math.round((ask * 0.5 - k * 0.12) * 100) / 100, amount = Math.round(f.need * ask);
      return { deal: { type: 'invest', amount, share: Math.max(0.08, share) }, says: 'I am in. I do not get paid until you do, so please get paid.', terms: `${usd(amount)} for ${pct(Math.max(0.08, share))} of the profit, for as long as you own it. Nothing to pay back.`, yes: 'Shake hands.' };
    }
    case 'supplier': {
      if (t < TRUST_NEEDED) return no('Same price as before. No hard feelings. Mind the forklift on your way out.');
      const factor = Math.round((0.95 - k * 0.13) * 100) / 100;
      return { deal: { type: 'goods', factor }, says: 'All right. This price, and if anybody asks, you beat me up.', terms: `Stock costs ${pct(1 - factor)} less than the going rate.`, yes: 'Deal.' };
    }
    case 'client': {
      if (t < TRUST_NEEDED) return no('I am going to go with somebody else this time. Thank you for being nice about it.');
      const perSec = Math.round(sales * (0.1 + k * 0.12) * (f.staffed ? 1 : 0.6) * 100) / 100, sec = 300;
      return { deal: { type: 'contract', perSec, sec, who: 'City Events' }, says: 'You have it. Please do not make me regret my lovely spreadsheet.', terms: `${usd(perSec * 60)} a minute, on top of your normal sales, for ${sec / 60} minutes.`, yes: 'Sign the contract.' };
    }
    case 'team': {
      const bonus = Math.max(20, Math.round(sales * 12)), gain = Math.round(t >= TRUST_NEEDED ? 10 + k * 20 : 4);
      return { deal: { type: 'morale', gain, bonus }, says: t >= TRUST_NEEDED ? 'That is more than they expected. If there were a little something in the envelope this week, I would not be the one to stop you.' : 'I will pass it on. It would land better with something in the envelope.', terms: `A bonus for everybody costs ${usd(bonus)}. Morale goes up by ${gain}.`, yes: `Pay the bonus (${usd(bonus)}).` };
    }
    case 'landlord': {
      const factor = Math.round((t < TRUST_NEEDED ? 1.12 : 1 - k * 0.18) * 100) / 100;
      return factor > 1
        ? { deal: { type: 'rent', factor }, says: 'Then it is the round figure, I am afraid. It is only business.', terms: `Your rent goes up to ${pct(factor)} of the going rate.`, yes: 'So be it.' }
        : { deal: { type: 'rent', factor }, says: 'Let us call it a gentlemen\'s agreement, and also write it down.', terms: factor < 1 ? `Your rent drops to ${pct(factor)} of the going rate.` : 'Your rent stays at the going rate.', yes: 'Sign the lease.' };
    }
    case 'review': {
      const cut = Math.round((t < TRUST_NEEDED ? 0.05 : 0.15 + k * 0.35) * 100) / 100;
      return { deal: { type: 'tax', cut }, says: t < TRUST_NEEDED ? 'I found a little. I would find more if you opened your post.' : 'I found some things you forgot to claim. It is all legal. I checked twice, because I am me.', terms: `The tax you owe right now drops by ${pct(cut)}.`, yes: 'File it.' };
    }
    case 'buyout': {
      if (t < 35) return no('He finishes his coffee, puts on his gloves, and wishes you a pleasant winter.');
      const price = Math.round(worth * (0.85 + Math.max(0, (t - 35) / 65) * 0.75));
      return { deal: { type: 'sale', price }, says: 'My final number. I have written it down, so that neither of us has to say it.', terms: `${usd(price)} for the whole business, staff included. Anything owed to the bank is paid out of it.`, yes: 'Sell the business.' };
    }
  }
}

/** Which meeting makes sense next for this business. `roll` is 0 to 1. */
export function nextKind(biz: OwnedBusiness, ev: BusinessEvalResult | undefined, last: MeetingKind | null, roll: number): MeetingKind {
  const co = biz.co, w: [MeetingKind, number][] = [
    ['team', biz.staffMorale < 60 ? 5 : 2],
    ['supplier', (co?.goods ?? 1) > 0.95 ? 3 : 1],
    ['client', ev && !ev.missingRequiredRoles.length && !(co?.contracts.length) ? 4 : 0.5],
    ['landlord', (co?.rent ?? 1) > 0.98 ? 2 : 0.7],
    ['review', 2],
    ['buyout', biz.totalEarned > 0 ? 0.8 : 0],
  ];
  const pool = w.filter(([k, n]) => k !== last && n > 0), sum = pool.reduce((a, [, n]) => a + n, 0);
  let r = roll * sum;
  for (const [k, n] of pool) if ((r -= n) < 0) return k;
  return pool[pool.length - 1][0];
}
