// Contacts and plain-language intent detection for the texting app.

export interface Contact {
  id: 'mechanic' | 'architect' | 'agent' | 'cab';
  name: string;
  role: string;
  color: string;
  hint: string;
  chips: string[];
}

export const CONTACTS: Contact[] = [
  { id: 'mechanic', name: 'Dave Kowalski', role: 'Mechanic', color: '#f59e0b', hint: 'Fixes your car. Ask for a quote first.', chips: ['Can you fix my car?', 'How much would a repair cost?', 'Do I need insurance?'] },
  { id: 'architect', name: 'Maya Lin', role: 'Architect', color: '#38bdf8', hint: 'Renovates homes you own.', chips: ['Can you make my house nicer?', 'What upgrades do you offer?', 'Add a pool'] },
  { id: 'agent', name: 'Ruth Hale', role: 'Estate Agent', color: '#a78bfa', hint: 'Homes, villas and viewings.', chips: ['What homes are for sale?', 'Show me villas', 'I want the beach villa'] },
  { id: 'cab', name: 'AVERON Cabs', role: 'Taxi', color: '#facc15', hint: 'Tell it where to take you.', chips: ['Take me home', 'Take me to the Business Centre', 'Take me to the pub'] },
];

export const has = (t: string, re: RegExp): boolean => re.test(t.toLowerCase());

export const isYes = (t: string): boolean => has(t, /\b(yes|yeah|yep|yup|ok|okay|sure|go ahead|do it|confirm|deal|please do|sounds good|let'?s do it|book it)\b/);
export const isNo = (t: string): boolean => has(t, /\b(no|nope|nah|cancel|never ?mind|stop|forget it|not now|too much)\b/);

export const wantsRepair = (t: string): boolean => has(t, /(fix|repair|broken|crash|damage|smash|dent|wreck|mechanic|service|my car|how much|quote|cost|price|estimate)/);
export const wantsInsuranceTalk = (t: string): boolean => has(t, /(insur|cover)/);
export const wantsUpgrade = (t: string): boolean => has(t, /(upgrade|renovat|nicer|improv|better|redesign|makeover|extension|solar|garden|pool|gate|statue|decor|design|build|extend|fancier|prettier|my (house|home|villa|place))/);
export const wantsList = (t: string): boolean => has(t, /(list|homes|houses|for sale|available|what do you have|options|show me|villas?|properties|apartments?)/);
export const wantsBuy = (t: string): boolean => has(t, /(buy|purchase|own|want|take|get)/);
export const wantsRent = (t: string): boolean => has(t, /(rent|lease|move in)/);
export const greeting = (t: string): boolean => has(t, /^(hi|hey|hello|yo|sup|good (morning|afternoon|evening))\b/);

/** Which home a message is talking about, by keyword. */
export function matchHome(t: string): string | null {
  const s = t.toLowerCase();
  const table: [RegExp, string][] = [
    [/(shelter)/, 'community_shelter'],
    [/(starter|oakview|studio)/, 'starter_apartment'],
    [/(loft|midtown)/, 'midtown_loft'],
    [/(townhouse|town house|willow)/, 'willow_townhouse'],
    [/(condo|waterfront|emerald)/, 'waterfront_condo'],
    [/(family|maple|detached)/, 'family_house'],
    [/(sovereign|hillside)/, 'hillside_villa'],
    [/(beach|coral)/, 'beach_villa'],
    [/(estate|ashworth|manor|mansion)/, 'grand_estate'],
    [/(villa)/, 'hillside_villa'],
  ];
  for (const [re, id] of table) if (re.test(s)) return id;
  return null;
}

/** Which upgrade level a message is asking about (0 = none named). */
export function matchUpgradeLevel(t: string): number {
  const s = t.toLowerCase();
  if (/(pool|gate|statue|swim)/.test(s)) return 3;
  if (/(extension|extend|solar|driveway|panel)/.test(s)) return 2;
  if (/(garden|hedge|flower|light|lamp|tree)/.test(s)) return 1;
  const m = s.match(/level\s*([123])/);
  return m ? Number(m[1]) : 0;
}
