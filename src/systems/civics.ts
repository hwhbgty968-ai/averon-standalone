// The Republic of AVERON: presidential elections, policies that change the game, and the state of the city.
// Everyone and every party here is invented.

export type Lever = 'tax' | 'police' | 'transit' | 'health';
/** Each lever runs 0 (minimal) to 4 (maximal). */
export type Policy = Record<Lever, number>;
export const LEVERS: Record<Lever, { label: string; steps: [string, string, string, string, string]; note: string }> = {
  tax: { label: 'Business tax', steps: ['8%', '14%', '20%', '27%', '34%'], note: 'Pays for everything else. Comes out of your company profits too.' },
  police: { label: 'Policing', steps: ['Skeleton crew', 'Light', 'Normal', 'Heavy', 'On every corner'], note: 'More police means safer streets and longer manhunts.' },
  transit: { label: 'Transport and roads', steps: ['$6 metro', '$4 metro', '$3 metro', '$2 metro', 'Free metro'], note: 'Cheaper fares, and more crews out mending the roads.' },
  health: { label: 'Health care', steps: ['Pay in full', 'Mostly private', 'Mixed', 'Subsidised', 'Nearly free'], note: 'Sets what a hospital visit costs you.' },
};
export const TAX_RATES = [0.08, 0.14, 0.2, 0.27, 0.34];
export const FARES = [6, 4, 3, 2, 0];
export const HEALTH_COST = [1.6, 1.25, 1, 0.6, 0.25];
export const MANHUNT = [0.7, 0.85, 1, 1.2, 1.45];

export type DistrictId = 'oldtown' | 'downtown' | 'harbor' | 'campus' | 'suburb' | 'wild';
export const VOTERS: Record<DistrictId, { name: string; size: number; ideal: Policy; care: Policy; wants: string }> = {
  oldtown: { name: 'Old Town', size: 210_000, ideal: { tax: 2, police: 3, transit: 2, health: 2 }, care: { tax: 0.8, police: 1.2, transit: 0.7, health: 0.8 }, wants: 'safe streets and steady shops' },
  downtown: { name: 'Downtown North', size: 260_000, ideal: { tax: 0, police: 2, transit: 3, health: 1 }, care: { tax: 1.6, police: 0.6, transit: 0.8, health: 0.4 }, wants: 'low business tax' },
  harbor: { name: 'Eastside Docklands', size: 190_000, ideal: { tax: 3, police: 1, transit: 2, health: 4 }, care: { tax: 0.6, police: 0.7, transit: 0.5, health: 1.5 }, wants: 'affordable health care' },
  campus: { name: 'Westside Campus', size: 170_000, ideal: { tax: 3, police: 1, transit: 4, health: 3 }, care: { tax: 0.4, police: 0.7, transit: 1.6, health: 0.8 }, wants: 'cheap transport' },
  suburb: { name: 'Green Suburbs', size: 240_000, ideal: { tax: 1, police: 4, transit: 1, health: 3 }, care: { tax: 0.9, police: 1.4, transit: 0.3, health: 0.9 }, wants: 'more police' },
  wild: { name: 'Northern Lakes', size: 90_000, ideal: { tax: 1, police: 1, transit: 3, health: 2 }, care: { tax: 1.1, police: 0.5, transit: 1.1, health: 0.6 }, wants: 'roads, rail and low tax' },
};
export const DISTRICTS = Object.keys(VOTERS) as DistrictId[];

export interface Candidate { id: string; name: string; party: string; color: string; bio: string; plan: Policy }
export const CANDIDATES: Candidate[] = [
  { id: 'marsh', name: 'Helena Marsh', party: 'Harbour Union', color: '#2f8f9d', bio: 'Former dock nurse. Wants free clinics and cheap trains, paid for by business.', plan: { tax: 4, police: 1, transit: 3, health: 4 } },
  { id: 'crane', name: 'Victor Crane', party: 'Enterprise', color: '#d99a2b', bio: 'Built three companies. Wants tax cut to the bone and government out of the way.', plan: { tax: 0, police: 2, transit: 1, health: 1 } },
  { id: 'rell', name: 'Tomas Rell', party: 'Order First', color: '#a63d4a', bio: 'Ex police commissioner. Wants officers on every corner.', plan: { tax: 2, police: 4, transit: 1, health: 2 } },
  { id: 'adeyemi', name: 'Noor Adeyemi', party: 'New Civic', color: '#5b8f3e', bio: 'City planner. Wants free metro and a quieter, greener city.', plan: { tax: 3, police: 1, transit: 4, health: 2 } },
];

export type Phase = 'term' | 'campaign' | 'vote';
export const PHASE_SEC: Record<Phase, number> = { term: 720, campaign: 330, vote: 110 };
export const DEBATE_AT = 170; // seconds left in the campaign
export const DEPOSIT = 5000;

export interface Civics {
  phase: Phase;
  t: number;
  term: number;
  president: string; // candidate id, 'you', or 'calder' (the caretaker)
  policy: Policy;
  running: boolean;
  plan: Policy; // your own platform
  momentum: Record<string, number>; // per candidate, everywhere
  local: Partial<Record<DistrictId, number>>; // your rallies
  voted: string;
  debated: boolean;
  approval: number;
  economy: number;
  safety: number;
  mood: number;
  bills: number; // unpaid household bills
  days: number;
  changedAt: number; // days since the president last changed policy
  last?: Result;
}
export interface Result { term: number; votes: Record<string, number>; districts: Record<string, string>; winner: string; margin: number }

export const newCivics = (): Civics => ({
  phase: 'campaign', t: 480, term: 1, president: 'calder', policy: { tax: 2, police: 2, transit: 2, health: 2 }, running: false, plan: { tax: 2, police: 2, transit: 2, health: 2 },
  momentum: {}, local: {}, voted: '', debated: false, approval: 50, economy: 55, safety: 55, mood: 55, bills: 0, days: 0, changedAt: 0,
});

export const presidentName = (id: string): string => (id === 'you' ? 'You' : id === 'calder' ? 'Ines Calder (caretaker)' : CANDIDATES.find((c) => c.id === id)?.name ?? id);
export const runners = (c: Civics): { id: string; name: string; party: string; color: string; plan: Policy }[] => [
  ...CANDIDATES, ...(c.running ? [{ id: 'you', name: 'You', party: 'Independent', color: '#ff7f8f', plan: c.plan }] : []),
];

/** Money in against money out. Below zero the economy starts to hurt. */
export const budget = (p: Policy): number => Math.round(p.tax * 26 - (p.police * 9 + p.transit * 8 + p.health * 9) + 2);

const fit = (plan: Policy, d: DistrictId): number => {
  const v = VOTERS[d];
  let s = 0;
  for (const k of Object.keys(plan) as Lever[]) s -= v.care[k] * Math.abs(plan[k] - v.ideal[k]) * 0.42;
  // Voters can count: a wish list nobody pays for costs trust
  return s + Math.min(0, budget(plan)) * 0.012;
};

/** Share of the vote per candidate in one district (adds up to 1). */
export function districtShare(c: Civics, d: DistrictId, record = 0): Record<string, number> {
  const out: Record<string, number> = {};
  let sum = 0;
  for (const r of runners(c)) {
    let u = fit(r.plan, d) + (c.momentum[r.id] ?? 0);
    if (r.id === 'you') u += (c.local[d] ?? 0) - record;
    if (r.id === c.president) u += (c.approval - 50) * 0.022;
    out[r.id] = Math.exp(u);
    sum += out[r.id];
  }
  for (const k of Object.keys(out)) out[k] /= sum;
  return out;
}

export function poll(c: Civics, record = 0): Record<string, number> {
  const out: Record<string, number> = {};
  let n = 0;
  for (const d of DISTRICTS) {
    const s = districtShare(c, d, record);
    for (const k of Object.keys(s)) out[k] = (out[k] ?? 0) + s[k] * VOTERS[d].size;
    n += VOTERS[d].size;
  }
  for (const k of Object.keys(out)) out[k] /= n;
  return out;
}

/** How much a police record puts voters off. */
export const recordPenalty = (arrests: number, evidence: number): number => Math.min(1.6, arrests * 0.12 + evidence * 0.008);

export function countVotes(c: Civics, record: number, rnd: () => number = Math.random): Result {
  const votes: Record<string, number> = {};
  const districts: Record<string, string> = {};
  for (const d of DISTRICTS) {
    const s = districtShare(c, d, record);
    const turnout = 0.56 + rnd() * 0.16;
    let best = '';
    let bv = -1;
    let sum = 0;
    const raw: Record<string, number> = {};
    for (const k of Object.keys(s)) { raw[k] = s[k] * (0.93 + rnd() * 0.14); sum += raw[k]; } // polls are never quite right
    for (const k of Object.keys(raw)) {
      const v = Math.round((raw[k] / sum) * VOTERS[d].size * turnout);
      votes[k] = (votes[k] ?? 0) + v;
      if (v > bv) { bv = v; best = k; }
    }
    districts[d] = best;
  }
  if (c.voted) votes[c.voted] = (votes[c.voted] ?? 0) + 1;
  const order = Object.keys(votes).sort((a, b) => votes[b] - votes[a]);
  return { term: c.term, votes, districts, winner: order[0], margin: votes[order[0]] - votes[order[1]] };
}

export type CivicEvent = 'none' | 'campaign' | 'debate' | 'vote' | 'result';

/** One second of public life. */
export function tickCivics(c: Civics, record: number, rnd: () => number = Math.random): CivicEvent {
  c.t -= 1;
  if (c.phase === 'campaign') {
    if (Math.round(c.t) % 12 === 0) for (const r of CANDIDATES) c.momentum[r.id] = Math.max(-0.7, Math.min(0.7, (c.momentum[r.id] ?? 0) + (rnd() - 0.5) * 0.12));
    if (Math.round(c.t) === DEBATE_AT && !c.debated) { c.debated = true; return 'debate'; }
  }
  if (c.t > 0) return 'none';
  if (c.phase === 'term') {
    Object.assign(c, { phase: 'campaign', t: PHASE_SEC.campaign, term: c.term + 1, momentum: {}, local: {}, voted: '', debated: false, running: c.president === 'you' });
    if (c.president === 'you') c.plan = { ...c.policy };
    return 'campaign';
  }
  if (c.phase === 'campaign') { c.phase = 'vote'; c.t = PHASE_SEC.vote; return 'vote'; }
  const r = countVotes(c, record, rnd);
  c.last = r;
  const same = r.winner === c.president;
  c.president = r.winner;
  c.policy = r.winner === 'you' ? { ...c.plan } : { ...CANDIDATES.find((k) => k.id === r.winner)!.plan };
  if (!same) c.approval = 52 + Math.min(14, (r.margin / 1_160_000) * 60);
  Object.assign(c, { phase: 'term', t: PHASE_SEC.term, running: false, changedAt: 0 });
  return 'result';
}

/** Once a game day: the city drifts toward whatever its policies produce. */
export function dailyDrift(c: Civics, playerCrime: number): void {
  const p = c.policy;
  const bal = budget(p);
  const to = (now: number, goal: number, k = 0.22): number => Math.max(0, Math.min(100, now + (goal - now) * k));
  c.economy = to(c.economy, 62 - p.tax * 6 + p.transit * 4 + Math.min(0, bal) * 0.5);
  c.safety = to(c.safety, 34 + p.police * 14 - playerCrime);
  c.mood = to(c.mood, 26 + p.health * 8 + p.transit * 6 + c.economy * 0.12 + c.safety * 0.1);
  let like = 0;
  let n = 0;
  for (const d of DISTRICTS) { like += (fit(p, d) + 4.2) * VOTERS[d].size; n += VOTERS[d].size; }
  c.approval = to(c.approval, Math.max(5, Math.min(95, (like / n) * 14 + (c.economy + c.safety + c.mood) / 3 * 0.45)), 0.3);
  c.days++;
  c.changedAt++;
}

export const giveMomentum = (c: Civics, id: string, v: number): void => { c.momentum[id] = Math.max(-0.9, Math.min(1.3, (c.momentum[id] ?? 0) + v)); };
export const rally = (c: Civics, d: DistrictId, v: number): void => { c.local[d] = Math.max(-0.6, Math.min(1.4, (c.local[d] ?? 0) + v)); };

// ---------- Talking to voters ----------
export interface Question { ask: string; lever: Lever; good: [string, string, string] } // answers: more, same, less
export const QUESTIONS: Question[] = [
  { lever: 'police', ask: 'My shop was robbed twice this month. What will you do about it?', good: ['Double the patrols on your street.', 'Back the officers we have.', 'Fund youth clubs, not more police.'] },
  { lever: 'health', ask: 'My mother\'s hospital bill was more than her rent. Is that right?', good: ['No. I will make care close to free.', 'We will cap the worst bills.', 'Competition will bring prices down.'] },
  { lever: 'tax', ask: 'I employ nine people. Every year you lot take more. Why should I vote for you?', good: ['Because those taxes keep your city running.', 'I will hold tax exactly where it is.', 'I will cut it, starting on day one.'] },
  { lever: 'transit', ask: 'The bus took an hour today. Do you even use public transport?', good: ['Free metro, new lines, on day one.', 'We fix what we have first.', 'Most people drive. I will fix the roads.'] },
];

/** An answer lands if it matches both what the room wants and what your own platform says. */
export function judgeAnswer(c: Civics, d: DistrictId, q: Question, pick: 0 | 1 | 2): number {
  const stance = [4, 2, 0][pick];
  const room = 1 - Math.abs(VOTERS[d].ideal[q.lever] - stance) / 2.4;
  const honest = Math.abs(c.plan[q.lever] - stance) > 2 ? -0.45 : 0.05; // saying the opposite of your own leaflet
  return Math.round((room * 0.3 * (0.6 + VOTERS[d].care[q.lever] * 0.5) + honest * 0.35) * 100) / 100;
}

// ---------- Life in office ----------
export interface Decision { text: string; options: { label: string; fx: Partial<Record<'economy' | 'safety' | 'mood' | 'approval', number>>; say: string }[] }
export const DECISIONS: Decision[] = [
  { text: 'Metro drivers are threatening to strike at midnight unless they get a raise.', options: [{ label: 'Give them the raise', fx: { mood: 6, economy: -5, approval: 3 }, say: 'Trains run on time. The treasury winces.' }, { label: 'Let them strike', fx: { mood: -7, economy: 3, approval: -4 }, say: 'The platforms are empty and so is your inbox of friends.' }] },
  { text: 'A storm has flooded homes along the Northern Lakes.', options: [{ label: 'Send emergency funds', fx: { mood: 7, economy: -6, approval: 6 }, say: 'You are photographed carrying sandbags. It plays well.' }, { label: 'Ask charities to help', fx: { mood: -6, approval: -6 }, say: 'They do their best. People notice you did not.' }] },
  { text: 'A foreign car maker wants to build a plant in the Docklands, if you waive its taxes.', options: [{ label: 'Take the deal', fx: { economy: 8, mood: -3, approval: 2 }, say: 'Two thousand jobs, and some angry letters.' }, { label: 'Same rules for everyone', fx: { economy: -2, approval: 3, mood: 2 }, say: 'They build it anyway, but smaller.' }] },
  { text: 'Police want permission to put cameras on every corner.', options: [{ label: 'Approve it', fx: { safety: 9, mood: -6 }, say: 'Crime falls. So do the number of people who wave at you.' }, { label: 'Refuse', fx: { safety: -3, mood: 5, approval: 1 }, say: 'Students throw you a small party.' }] },
  { text: 'The stadium wants public money for a new roof before the final.', options: [{ label: 'Pay for it', fx: { mood: 8, economy: -5 }, say: 'It rains during the final. You are a hero.' }, { label: 'Not a priority', fx: { mood: -5, economy: 2 }, say: 'It rains during the final.' }] },
  { text: 'A newspaper has found that your minister gave a contract to her brother.', options: [{ label: 'Fire her today', fx: { approval: 5, economy: -1 }, say: 'Swift. The story dies by Thursday.' }, { label: 'Defend her', fx: { approval: -10 }, say: 'The story does not die by Thursday.' }] },
];

/** Daily household costs: power, water, internet and council charge. */
export const dailyBill = (homeValue: number, c: Civics): number => Math.round(14 + Math.sqrt(Math.max(0, homeValue)) * 0.09 * (0.8 + c.policy.tax * 0.1));
