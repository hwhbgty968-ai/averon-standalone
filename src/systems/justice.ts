// Evidence, questioning and jury trials. Pure rules: the same inputs always give the same odds.

export type Charge = 'murder' | 'gang_kill' | 'conspiracy' | 'shot_officer' | 'robbery' | 'carjack' | 'assault' | 'theft' | 'evading' | 'escape' | 'drink';
export const CHARGES: Record<Charge, { label: string; weight: number; sec: number; fine: number }> = {
  murder: { label: 'Murder', weight: 10, sec: 110, fine: 5000 },
  gang_kill: { label: 'Manslaughter', weight: 6, sec: 55, fine: 2000 },
  conspiracy: { label: 'Conspiracy to murder', weight: 7, sec: 65, fine: 3000 },
  shot_officer: { label: 'Attempted murder of an officer', weight: 9, sec: 85, fine: 4000 },
  robbery: { label: 'Armed robbery', weight: 5, sec: 40, fine: 1200 },
  carjack: { label: 'Carjacking', weight: 3, sec: 22, fine: 600 },
  assault: { label: 'Assault', weight: 1, sec: 9, fine: 200 },
  theft: { label: 'Vehicle theft', weight: 1, sec: 9, fine: 250 },
  evading: { label: 'Evading arrest', weight: 1, sec: 12, fine: 300 },
  escape: { label: 'Escaping custody', weight: 5, sec: 45, fine: 1000 },
  drink: { label: 'Drink driving', weight: 1, sec: 9, fine: 300 },
};
CHARGES.robbery.label = 'Robbery';
export const MAX_SENTENCE = 260;

export type Proof = 'witness' | 'ballistics' | 'cctv' | 'officer' | 'phone' | 'prints';
/** How much each kind of proof is worth. Who brings it to court, and what is wrong with it, is in trial.ts. */
export const PROOFS: Record<Proof, { label: string; power: number }> = {
  witness: { label: 'Eyewitness', power: 20 }, ballistics: { label: 'Ballistics', power: 24 }, cctv: { label: 'CCTV footage', power: 18 },
  officer: { label: 'Officer testimony', power: 26 }, phone: { label: 'Phone records', power: 16 }, prints: { label: 'Fingerprints', power: 14 },
};

export interface CaseFile {
  charges: Partial<Record<Charge, number>>;
  proof: Partial<Record<Proof, number>>; // strength of each item, 0..1.6
  probe: number; // seconds until detectives come knocking (0 = not running)
  /** Where and when the worst of it happened, and which of the people standing there will say so in court. */
  at?: { place: string; hour: number; wet: boolean; w: number };
  seen?: number[];
}
export const newCase = (): CaseFile => ({ charges: {}, proof: {}, probe: 0 });

export const evidence = (c: CaseFile): number => Math.min(100, (Object.keys(c.proof) as Proof[]).reduce((n, k) => n + PROOFS[k].power * (c.proof[k] ?? 0), 0));
export const weightOf = (c: CaseFile): number => (Object.keys(c.charges) as Charge[]).reduce((n, k) => n + CHARGES[k].weight * (c.charges[k] ?? 0), 0);
export const isSerious = (c: CaseFile): boolean => weightOf(c) >= 5;
export const isKilling = (c: CaseFile): boolean => !!(c.charges.murder || c.charges.gang_kill || c.charges.conspiracy);

export interface Scene { witnesses: number; cop: boolean; gun: boolean; quiet: boolean; car: boolean; phone: boolean }

/** Write a crime into the file. No witnesses, no officer and no gun means almost nothing to go on. */
export function recordCrime(c: CaseFile, charge: Charge, s: Scene, rnd: () => number = Math.random): void {
  c.charges[charge] = Math.min(4, (c.charges[charge] ?? 0) + 1);
  const add = (p: Proof, v: number): void => { c.proof[p] = Math.min(1.6, (c.proof[p] ?? 0) + v); };
  if (s.witnesses > 0) add('witness', Math.min(1, 0.35 + s.witnesses * 0.12));
  if (s.cop) add('officer', 0.7);
  if (s.gun) add('ballistics', s.quiet ? 0.3 : 0.55);
  if (s.car) add('prints', 0.5);
  if (s.phone) add('phone', 0.8);
  if (rnd() < 0.4) add('cctv', 0.6);
  if ((charge === 'murder' || charge === 'gang_kill' || charge === 'conspiracy') && c.probe <= 0) c.probe = 70 + rnd() * 50;
}

/** The worst thing you did is the one they will all be asked about. */
export function placeCrime(c: CaseFile, charge: Charge, at: { place: string; hour: number; wet: boolean }, people: number[]): void {
  const w = CHARGES[charge].weight;
  if (!c.at || w >= c.at.w) { c.at = { ...at, w }; c.seen = [...people, ...(c.seen ?? [])]; } else c.seen = [...(c.seen ?? []), ...people];
  c.seen = [...new Set(c.seen)].slice(0, 4);
}

/** Trails go cold while you stay free: a little every second. */
export function coolCase(c: CaseFile, dt: number): 'none' | 'summons' {
  for (const k of Object.keys(c.proof) as Proof[]) {
    c.proof[k] = (c.proof[k] ?? 0) - dt * 0.0009;
    if ((c.proof[k] ?? 0) <= 0.03) delete c.proof[k];
  }
  if (c.probe > 0) {
    c.probe -= dt;
    if (c.probe <= 0) {
      c.probe = 0;
      if (evidence(c) >= 18) return 'summons';
    }
  }
  if (evidence(c) < 4 && c.probe <= 0) { c.charges = {}; c.proof = {}; delete c.at; delete c.seen; } // cold case
  return 'none';
}

// ---------- Interrogation ----------
export type Answer = 'truth' | 'lie' | 'silent';
export interface Interview { evidence: number; trust: number; confessed: boolean; caught: number; lawyer: boolean }
export const newInterview = (c: CaseFile): Interview => ({ evidence: evidence(c), trust: 50, confessed: false, caught: 0, lawyer: false });

export function answer(iv: Interview, c: CaseFile, topic: Proof | 'any', a: Answer, rnd: () => number = Math.random): 'admitted' | 'believed' | 'caught' | 'silent' {
  if (a === 'silent') return 'silent';
  if (a === 'truth') {
    iv.evidence = Math.min(100, iv.evidence + (topic === 'any' ? 5 : 8));
    iv.trust = Math.min(100, iv.trust + 12);
    iv.confessed = true;
    return 'admitted';
  }
  // The better the proof, the harder it is to lie about
  if (rnd() < (topic === 'any' ? 0.38 : 0.25 + (c.proof[topic] ?? 0) * 0.42)) {
    iv.evidence = Math.min(100, iv.evidence + 5);
    iv.trust = Math.max(0, iv.trust - 14);
    iv.caught++;
    return 'caught';
  }
  iv.evidence = Math.max(0, iv.evidence - (topic === 'any' ? 3 : 7));
  return 'believed';
}

// ---------- Verdict and sentence ----------
export type Verdict = 'guilty' | 'acquitted' | 'hung';
export const verdictOf = (v: boolean[]): Verdict => {
  const g = v.filter(Boolean).length;
  return g >= 10 ? 'guilty' : g <= 5 ? 'acquitted' : 'hung';
};

/** Seconds inside and the fine. The judge goes lighter on people who were honest or sorry, and on plea deals. */
export function sentence(c: CaseFile, trust: number, plea: boolean): { sec: number; fine: number } {
  let sec = 0;
  let fine = 0;
  for (const k of Object.keys(c.charges) as Charge[]) {
    const n = c.charges[k] ?? 0;
    sec += CHARGES[k].sec * (1 + (n - 1) * 0.5);
    fine += CHARGES[k].fine * n;
  }
  const k = (plea ? 0.6 : 1) * (1.2 - trust * 0.004);
  return { sec: Math.round(Math.min(MAX_SENTENCE, Math.max(30, sec * k))), fine: Math.round(fine * (plea ? 0.7 : 1)) };
}

export const chargeList = (c: CaseFile): string => (Object.keys(c.charges) as Charge[]).sort((a, b) => CHARGES[b].weight - CHARGES[a].weight).map((k) => `${CHARGES[k].label}${(c.charges[k] ?? 0) > 1 ? ` (${c.charges[k]} counts)` : ''}`).join(', ');
