// The other kind of business: places with no sign, and the people who run them for you. Rules only.

import type { District } from './cityPlan';
import { siteOf, type SiteId } from './company';

export interface OpDef {
  id: string; name: string; blurb: string;
  cost: number;
  /** Dirty cash a minute with a full crew. */
  perMin: number;
  /** How fast people start to notice, 1 is normal. */
  heat: number;
  crew: number;
  rep: number;
  /** How much the safe holds before it has to be emptied. */
  safe: number;
  fit: Partial<Record<District, number>>;
}
export const OPS: OpDef[] = [
  { id: 'racket', name: 'Protection racket', blurb: 'Shops pay you so that nothing happens to them. Mostly nothing was going to.', cost: 3_000, perMin: 420, heat: 1.3, crew: 1, rep: 4, safe: 4_000, fit: { downtown: 1.25, suburb: 0.8 } },
  { id: 'chop', name: 'Chop shop', blurb: 'Cars come in whole and leave as several very good offers.', cost: 6_500, perMin: 760, heat: 1, crew: 1, rep: 8, safe: 7_000, fit: { harbor: 1.3, downtown: 0.75 } },
  { id: 'fights', name: 'Fight club', blurb: 'A basement, a rope and a man who holds the bets.', cost: 9_000, perMin: 980, heat: 0.7, crew: 1, rep: 14, safe: 9_000, fit: { harbor: 1.15, campus: 1.15 } },
  { id: 'papers', name: 'Paper shop', blurb: 'Licences, passports, a doctor\'s note. All of it better than the real thing.', cost: 12_000, perMin: 1_250, heat: 0.75, crew: 1, rep: 22, safe: 12_000, fit: { campus: 1.2, wild: 1.05 } },
  { id: 'smuggle', name: 'Smuggling ring', blurb: 'Things that arrive at night and were never on the ship.', cost: 24_000, perMin: 2_300, heat: 1.15, crew: 2, rep: 30, safe: 22_000, fit: { harbor: 1.4, wild: 1.15, suburb: 0.7 } },
  { id: 'casino', name: 'Back-room casino', blurb: 'No windows, no clocks, and the house has very good manners.', cost: 38_000, perMin: 3_300, heat: 0.9, crew: 2, rep: 45, safe: 32_000, fit: { downtown: 1.3, suburb: 0.8 } },
  { id: 'ember', name: 'Ember house', blurb: 'A lit window at the end of a quiet street. Pays the most, and everybody notices.', cost: 45_000, perMin: 5_200, heat: 2.3, crew: 3, rep: 60, safe: 40_000, fit: { suburb: 1.1, wild: 1.2, downtown: 0.85 } },
  { id: 'bank', name: 'Street bank', blurb: 'Loans for people the banks said no to. The interest is a surprise.', cost: 60_000, perMin: 5_000, heat: 0.8, crew: 3, rep: 80, safe: 55_000, fit: { downtown: 1.15, harbor: 1.05 } },
];
export const opDef = (type: string): OpDef => OPS.find((o) => o.id === type) ?? OPS[0];

export type TroubleKind = 'rivals' | 'skim' | 'knock';
export interface Trouble { kind: TroubleKind; left: number; ask: number; who?: string }
export interface Op {
  id: string; type: string; name: string; site: SiteId;
  level: number; safe: number; heat: number;
  /** Seconds it stays closed after a raid or a beating. */
  shut: number;
  /** A legal business that hides it and washes some of the money. */
  front?: string;
  trouble?: Trouble;
  earned: number;
}

export type Perk = 'locks' | 'books' | 'eyes' | 'wheels' | 'muscle';
export const PERKS: Record<Perk, string> = {
  locks: 'Opens things. Better breakouts.', books: 'Counts things. The place earns 15% more.', eyes: 'Sees things. Attention builds a third slower.',
  wheels: 'Drives. Better breakouts, faster exits.', muscle: 'Hard to see past. Rivals think twice.',
};
export interface Member {
  id: string; name: string; skill: number; loyalty: number; perk: Perk;
  /** Which operation they look after. */
  op?: string;
  /** Seconds they are gone for: locked up, or lying low. */
  away?: number;
  soul?: string;
}
export const memberWage = (m: Member): number => 30 + m.skill * 22; // a minute, straight from the safe
export const OP_LEVELS = 5;
export const upgradeOp = (o: Op): number => Math.round((opDef(o.type).cost * 0.7 * Math.pow(1.7, o.level - 1)) / 100) * 100;
export const safeSize = (o: Op): number => Math.round(opDef(o.type).safe * (1 + (o.level - 1) * 0.5));

/** People who join because of who you are to them, not what you pay. */
export const FRIENDS: Record<string, { name: string; skill: number; perk: Perk }> = {
  l1: { name: 'Finch', skill: 4, perk: 'locks' }, l2: { name: 'Mr Abel', skill: 3, perk: 'books' }, l3: { name: 'Wren', skill: 4, perk: 'eyes' },
  l5: { name: 'Pip', skill: 3, perk: 'wheels' }, tomasz: { name: 'Tomasz', skill: 5, perk: 'muscle' },
};
const FIRST = ['Danny', 'Rook', 'Sully', 'Marta', 'Benno', 'Ivo', 'Tess', 'Cal', 'Yusuf', 'Nadia', 'Griff', 'Lena', 'Otis', 'Priya', 'Vince', 'Kit'];
const TAG = ['Two Coats', 'the Kettle', 'No Change', 'Sundays', 'the Lamp', 'Halfpenny', 'the Third', 'Bad Knee', 'Whispers', 'the Vicar', 'Long Lunch', 'Matches'];
export interface Hopeful extends Member { fee: number }
export function hopefuls(rep: number, seed: number): Hopeful[] {
  let s = Math.floor(seed) * 9301 + 49297;
  const r = (): number => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  return [0, 1, 2].map((i) => {
    const skill = Math.min(5, 1 + Math.floor(r() * (1.6 + Math.min(rep, 120) / 40)));
    const name = `${FIRST[Math.floor(r() * FIRST.length)]} ${TAG[Math.floor(r() * TAG.length)]}`;
    return { id: `h${Math.floor(seed)}_${i}`, name, skill, loyalty: 30 + Math.floor(r() * 18), perk: (Object.keys(PERKS) as Perk[])[Math.floor(r() * 5)], fee: 350 + skill * 420 };
  });
}

export interface OpsWorld {
  crew: Member[];
  /** 0 to 1: less attention from friends in low places. */
  cover: number;
  /** No trouble from anybody while this is set. */
  peace: boolean;
  /** Raids come with a warning: the safe is empty when they arrive. */
  warned: boolean;
  /** What a front can wash each second. */
  wash: (biz: string) => number;
  rnd: () => number;
}
export type OpEvent =
  | { type: 'raid'; op: Op; lost: number; warned: boolean; caught?: Member }
  | { type: 'trouble'; op: Op }
  | { type: 'hit'; op: Op; lost: number }
  | { type: 'full'; op: Op }
  | { type: 'gone'; m: Member; took: number };

export const crewOf = (o: Op, crew: Member[]): Member[] => crew.filter((m) => m.op === o.id && !m.away);
/** What it earns each second with whoever turned up today. */
export function opRate(o: Op, crew: Member[]): number {
  const d = opDef(o.type), team = crewOf(o, crew);
  if (!team.length || o.shut > 0) return 0;
  const place = d.fit[siteOf(o.site).area as District] ?? 1;
  const skill = team.reduce((a, m) => a + 0.7 + m.skill * 0.12, 0) / team.length;
  return (d.perMin / 60) * place * (1 + (o.level - 1) * 0.4) * Math.min(1, team.length / d.crew) * skill * (team.some((m) => m.perk === 'books') ? 1.15 : 1);
}
export function heatRate(o: Op, crew: Member[], cover: number): number {
  if (o.shut > 0 || !crewOf(o, crew).length) return -0.12;
  const eyes = crewOf(o, crew).some((m) => m.perk === 'eyes') ? 0.66 : 1;
  return 0.11 * opDef(o.type).heat * (1 + (o.level - 1) * 0.15) * eyes * (o.front ? 0.5 : 1) * (1 - cover);
}

/** One second of every operation. Returns the clean money that came out of the fronts, and what went wrong. */
export function tickOps(ops: Op[], w: OpsWorld): { washed: number; events: OpEvent[] } {
  const events: OpEvent[] = [];
  let washed = 0;
  for (const m of w.crew) if (m.away && (m.away -= 1) <= 0) { delete m.away; m.loyalty = Math.max(0, m.loyalty - 6); }
  for (const o of ops) {
    const team = crewOf(o, w.crew), cap = safeSize(o);
    if (o.shut > 0) o.shut -= 1;
    const made = opRate(o, w.crew), was = o.safe;
    const wages = made > 0 ? team.reduce((a, m) => a + memberWage(m), 0) / 60 : 0;
    o.safe = Math.max(0, Math.min(cap, o.safe + made - wages));
    o.earned += Math.max(0, o.safe - was);
    if (was < cap && o.safe >= cap) events.push({ type: 'full', op: o });
    // Nobody stays loyal to a safe that is always empty, or to one that is always full
    for (const m of team) m.loyalty = Math.max(0, Math.min(100, m.loyalty + (o.safe > 0 ? 0.012 : -0.05)));
    if (o.front && o.safe > 0) {
      const q = Math.min(o.safe, w.wash(o.front));
      o.safe -= q;
      washed += q * 0.85;
    }
    o.heat = Math.max(0, Math.min(100, o.heat + heatRate(o, w.crew, w.cover)));

    if (o.trouble && (o.trouble.left -= 1) <= 0) {
      const lost = ignored(o);
      events.push({ type: 'hit', op: o, lost });
    }
    if (made <= 0) continue;
    if (o.heat > 60 && w.rnd() < ((o.heat - 60) / 40) / 150) {
      const lost = w.warned ? 0 : Math.round(o.safe);
      if (!w.warned) o.safe = 0;
      o.shut = w.warned ? 45 : 120;
      o.heat = 15;
      delete o.trouble;
      const caught = !w.warned && team.length && w.rnd() < 0.5 ? team[Math.floor(w.rnd() * team.length)] : undefined;
      if (caught) caught.away = 300;
      events.push({ type: 'raid', op: o, lost, warned: w.warned, caught });
    } else if (!o.trouble && !w.peace && w.rnd() < 1 / 420) {
      const sly = team.find((m) => m.loyalty < 40), kind: TroubleKind = sly && w.rnd() < 0.5 ? 'skim' : o.heat > 40 && w.rnd() < 0.5 ? 'knock' : 'rivals';
      o.trouble = { kind, left: 120, ask: Math.round((opDef(o.type).perMin * (1.2 + w.rnd())) / 50) * 50, who: kind === 'skim' ? sly!.id : undefined };
      events.push({ type: 'trouble', op: o });
    }
  }
  for (const m of [...w.crew]) if (m.loyalty <= 3 && !m.away && m.op) {
    const o = ops.find((q) => q.id === m.op), took = Math.round((o?.safe ?? 0) * 0.6);
    if (o) o.safe -= took;
    w.crew.splice(w.crew.indexOf(m), 1);
    events.push({ type: 'gone', m, took });
  }
  return { washed, events };
}

/** You did nothing, and it happened anyway. */
export function ignored(o: Op): number {
  const lost = Math.round(o.safe * 0.7);
  const kind = o.trouble?.kind;
  o.safe -= lost;
  if (kind === 'rivals') o.shut = 60;
  if (kind === 'knock') o.heat = Math.min(100, o.heat + 30);
  delete o.trouble;
  return lost;
}

export interface Answer { label: string; note: string; do: (o: Op, crew: Member[], rnd: () => number) => { text: string; pay?: number; good: boolean } }
export const TROUBLE: Record<TroubleKind, { title: string; text: (o: Op, who: string) => string; answers: (o: Op) => Answer[] }> = {
  rivals: {
    title: 'Visitors',
    text: (o) => `Four men are standing in ${o.name} admiring the ceiling. They would like $${o.trouble!.ask.toLocaleString()}, and they would like it monthly.`,
    answers: (o) => [
      { label: `Pay them ($${o.trouble!.ask.toLocaleString()})`, note: 'They leave. They will remember that you pay.', do: () => ({ text: 'They counted it twice and complimented the ceiling again.', pay: o.trouble!.ask, good: true }) },
      { label: 'Throw them out', note: 'Your people against theirs.', do: (q, crew, rnd) => {
        const team = crewOf(q, crew), power = team.reduce((a, m) => a + m.skill * (m.perk === 'muscle' ? 1.8 : 1), 0);
        if (rnd() < Math.min(0.92, 0.25 + power * 0.09)) { for (const m of team) m.loyalty = Math.min(100, m.loyalty + 8); return { text: 'It took ninety seconds and one chair. Your people are walking taller.', good: true }; }
        const m = team[0]; if (m) m.away = 180;
        q.shut = 60;
        return { text: `It went badly.${m ? ` ${m.name} needs a few days off.` : ''} The place is shut while someone finds the door.`, good: false };
      } },
      { label: 'Offer them a drink', note: 'Costs less than either. Works on some people.', do: (q, _c, rnd) => (rnd() < 0.55 ? { text: 'It turns out one of them went to school with your cousin. They leave with a bottle and a story.', pay: 120, good: true } : { text: 'They drank it, broke the glass, and took what was on the table.', pay: Math.round(q.trouble!.ask * 0.6), good: false }) },
    ],
  },
  skim: {
    title: 'The count is off',
    text: (o, who) => `The safe at ${o.name} is $${o.trouble!.ask.toLocaleString()} light, three weeks running. It is always ${who}'s week.`,
    answers: () => [
      { label: 'Ask them why', note: 'It might be a good reason.', do: (q, crew) => {
        const m = crew.find((x) => x.id === q.trouble!.who); if (m) m.loyalty = Math.min(100, m.loyalty + 30);
        return { text: `A sick kid, a bad landlord, and too proud to ask. ${m?.name ?? 'They'} cannot look at you, and then does. That is somebody you can rely on now.`, good: true };
      } },
      { label: 'Take it out of their share', note: 'Fair, and cold.', do: (q, crew) => {
        const m = crew.find((x) => x.id === q.trouble!.who); if (m) m.loyalty = Math.max(0, m.loyalty - 12);
        q.safe += q.trouble!.ask;
        return { text: 'The money comes back. Something else does not.', good: true };
      } },
      { label: 'Send them away', note: 'Everybody will hear about it.', do: (q, crew) => {
        const i = crew.findIndex((x) => x.id === q.trouble!.who), n = crew[i]?.name ?? 'They'; if (i >= 0) crew.splice(i, 1);
        for (const m of crewOf(q, crew)) m.loyalty = Math.max(0, m.loyalty - 5);
        return { text: `${n} left without a coat. The others are being very careful with the change.`, good: false };
      } },
    ],
  },
  knock: {
    title: 'A knock at the door',
    text: (o) => `An inspector is outside ${o.name}. He says he is here about the drains. He is not wearing the right shoes for drains.`,
    answers: (o) => [
      { label: `An envelope ($${Math.round(o.trouble!.ask * 0.7).toLocaleString()})`, note: 'He forgets the address.', do: (q) => { q.heat = Math.max(0, q.heat - 45); return { text: 'The drains, he says, are magnificent.', pay: Math.round(q.trouble!.ask * 0.7), good: true }; } },
      { label: 'Shut up shop for a while', note: 'No income for two minutes, and it blows over.', do: (q) => { q.shut = 120; q.heat = Math.max(0, q.heat - 60); return { text: 'He finds an empty room and a woman mopping it. She has never mopped before, and it shows, but there is no law about that.', good: true }; } },
      { label: 'Tell him to come back with a warrant', note: 'He might not. He might.', do: (q, _c, rnd) => { if (rnd() < 0.5) { q.heat = Math.max(0, q.heat - 15); return { text: 'He goes away to find one, and somebody gives him a promotion instead.', good: true }; } q.heat = Math.min(100, q.heat + 35); return { text: '"Gladly," he says, and writes the address down in capital letters.', good: false }; } },
    ],
  },
};
