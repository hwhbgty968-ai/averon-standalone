// Evidence, questioning and jury trials. Pure rules: the same inputs always give the same odds.

export type Charge = 'murder' | 'gang_kill' | 'conspiracy' | 'shot_officer' | 'robbery' | 'carjack' | 'assault' | 'theft' | 'evading' | 'escape';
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
};
CHARGES.robbery.label = 'Robbery';
export const MAX_SENTENCE = 260;

export type Proof = 'witness' | 'ballistics' | 'cctv' | 'officer' | 'phone' | 'prints';
/** Each kind of proof has one weak point. Spotting it from the description is how you win at trial. */
export const PROOFS: Record<Proof, { label: string; power: number; weak: Reply; exhibit: string[]; question: string }> = {
  witness: { label: 'Eyewitness', power: 20, weak: 'challenge', question: 'We have someone who watched you do it. Were you there?', exhibit: [
    'A bystander says it was the defendant. They were across the street, and it all took "maybe two seconds".',
    'A shopkeeper picked the defendant out of a line-up. On the night, he admits, he had left his glasses at home.',
  ] },
  ballistics: { label: 'Ballistics', power: 24, weak: 'explain', question: 'Casings from the scene match a gun linked to you. Care to tell me how?', exhibit: [
    'The casings match a gun tied to the defendant. The lab cannot say who was holding it that day.',
  ] },
  cctv: { label: 'CCTV footage', power: 18, weak: 'object', question: 'Camera on the corner shows someone your height, your jacket. That you?', exhibit: [
    'A street camera shows a figure at the scene. The clock on the recording is wrong and nobody logged who handled the tape.',
  ] },
  officer: { label: 'Officer testimony', power: 26, weak: 'concede', question: 'My own officers chased you from the scene. Want to call them liars?', exhibit: [
    'Two officers in uniform saw the defendant run. Their reports agree on every detail, and the jury plainly likes them.',
  ] },
  phone: { label: 'Phone records', power: 16, weak: 'explain', question: 'You called a very interesting number an hour before. What did you talk about?', exhibit: [
    'Records show a call from the defendant to a known criminal. There is no recording of what was said.',
  ] },
  prints: { label: 'Fingerprints', power: 14, weak: 'object', question: 'Your prints were all over that car. Explain that.', exhibit: [
    'Fingerprints lifted from the vehicle. The technician forgot to seal the evidence bag before it reached the lab.',
  ] },
};
export type Reply = 'challenge' | 'object' | 'explain' | 'concede';
export const REPLIES: Record<Reply, string> = {
  challenge: 'Question what the witness could really see',
  object: 'Object: the evidence was mishandled',
  explain: 'Offer another explanation for it',
  concede: 'Do not fight it. Stay respectful',
};

export interface CaseFile {
  charges: Partial<Record<Charge, number>>;
  proof: Partial<Record<Proof, number>>; // strength of each item, 0..1.6
  probe: number; // seconds until detectives come knocking (0 = not running)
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
  if (evidence(c) < 4 && c.probe <= 0) { c.charges = {}; c.proof = {}; } // cold case
  return 'none';
}

// ---------- Interrogation ----------
export type Answer = 'truth' | 'lie' | 'silent';
export interface Interview { evidence: number; trust: number; confessed: boolean; caught: number; lawyer: boolean }
export const newInterview = (c: CaseFile): Interview => ({ evidence: evidence(c), trust: 50, confessed: false, caught: 0, lawyer: false });

/** Up to four questions, strongest proof first. */
export const interviewTopics = (c: CaseFile): Proof[] => (Object.keys(c.proof) as Proof[]).sort((a, b) => PROOFS[b].power * c.proof[b]! - PROOFS[a].power * c.proof[a]!).slice(0, 4);

export function answer(iv: Interview, c: CaseFile, topic: Proof, a: Answer, rnd: () => number = Math.random): 'admitted' | 'believed' | 'caught' | 'silent' {
  if (a === 'silent') return 'silent';
  if (a === 'truth') {
    iv.evidence = Math.min(100, iv.evidence + 9);
    iv.trust = Math.min(100, iv.trust + 14);
    iv.confessed = true;
    return 'admitted';
  }
  // The better the proof, the harder it is to lie about
  if (rnd() < 0.25 + (c.proof[topic] ?? 0) * 0.42) {
    iv.evidence = Math.min(100, iv.evidence + 6);
    iv.trust = Math.max(0, iv.trust - 18);
    iv.caught++;
    return 'caught';
  }
  iv.evidence = Math.max(0, iv.evidence - 8);
  return 'believed';
}

// ---------- Trial ----------
export interface Trial { guilt: number; trust: number; exhibits: Proof[]; lawyer: boolean; jurors: number[] }

/** Twelve jurors, each with their own bar for "beyond reasonable doubt". */
export function openTrial(iv: Interview, c: CaseFile, lawyer: boolean, rnd: () => number = Math.random): Trial {
  const jurors = Array.from({ length: 12 }, () => 34 + (rnd() + rnd() + rnd()) * 14);
  return { guilt: iv.evidence + (iv.confessed ? 12 : 0) + iv.caught * 3 - (lawyer ? 7 : 0), trust: iv.trust, exhibits: interviewTopics(c).slice(0, 3), lawyer, jurors };
}

export function defend(t: Trial, p: Proof, r: Reply): 'strong' | 'weak' | 'backfire' {
  if (PROOFS[p].weak === r) {
    t.guilt -= t.lawyer ? 9 : 7;
    t.trust = Math.min(100, t.trust + 5);
    return 'strong';
  }
  if (r === 'concede') return 'weak';
  if (p === 'officer') {
    t.guilt += 7;
    t.trust -= 8;
    return 'backfire';
  }
  t.guilt += t.lawyer ? 1 : 3;
  return 'weak';
}

export type Closing = 'remorse' | 'innocent' | 'doubt';
export function close(t: Trial, k: Closing): void {
  if (k === 'remorse') t.trust = Math.min(100, t.trust + 25);
  else if (k === 'innocent') t.guilt += t.trust >= 50 ? -7 : 5;
  else t.guilt -= t.guilt < 55 ? 8 : 1;
}

/** true = that juror votes guilty. */
export const vote = (t: Trial): boolean[] => t.jurors.map((bar) => t.guilt > bar);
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
