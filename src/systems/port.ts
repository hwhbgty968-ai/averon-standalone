// Averon Port: what you can sail, catch, carry and where it all is. No graphics in here.

import type { JobLegSpec } from './jobs';

export type OwnBoat = 'skiff' | 'runabout' | 'sail' | 'trawler' | 'yacht';

export interface BoatDeal { id: OwnBoat; name: string; blurb: string; price: number; rent: number; knots: number; hold: number }

/** `hold` is how many fish the cool box takes. Hire is for ten minutes. */
export const BOATS: BoatDeal[] = [
  { id: 'skiff', name: 'Dabchick (wooden skiff)', blurb: 'Fifteen horsepower and a bucket. It floats, mostly.', price: 2_400, rent: 40, knots: 18, hold: 8 },
  { id: 'runabout', name: 'Comet 24 (speedboat)', blurb: 'Twin outboards. Fastest thing in the harbour.', price: 14_000, rent: 120, knots: 46, hold: 12 },
  { id: 'sail', name: 'Halcyon (sailing sloop)', blurb: 'Quiet, steady and good for the soul. Lifts your mood as you sail.', price: 19_500, rent: 110, knots: 16, hold: 12 },
  { id: 'trawler', name: 'Northern Rose (trawler)', blurb: 'Ice hold, winch and nets. Fish bite sooner and sell for more.', price: 26_000, rent: 190, knots: 20, hold: 40 },
  { id: 'yacht', name: 'Seraphine (motor yacht)', blurb: 'Teak, chrome and a flybridge. People will stare.', price: 180_000, rent: 900, knots: 34, hold: 20 },
];
export const HIRE_SEC = 600;
export const ROD_PRICE = 45;
export const FERRY_FARE = 8;

export interface PortSave {
  boats: Partial<Record<OwnBoat, boolean>>;
  active: OwnBoat | null;
  hired: OwnBoat | null;
  hireSec: number;
  rod: boolean;
  hold: Record<string, number>;
  best: Record<string, number>; // heaviest of each kind, kg
  landed: number;
  sold?: number;
  runs: number;
  crates: number;
}

export const newPort = (): PortSave => ({ boats: {}, active: null, hired: null, hireSec: 0, rod: false, hold: {}, best: {}, landed: 0, runs: 0, crates: 0 });

/** The harbour, in world metres. The quay stands on the river; the sea runs south from it. */
export const QUAY = { x0: 95, x1: 245, z0: 176, z1: 236, y: 0.5 };
export const BERTH = { x: 70, z: 238.5, yaw: -Math.PI / 2 };
export const FERRY_BERTH = { x: 250.2, z: 207, yaw: 0 };
export const GULL = { x: -380, z: 620, r: 64 };
export const COVE = { x: 620, z: 700, r: 52 };
export const WRECK = { x: 120, z: 830 };
export const SEA = { minX: -1300, maxX: 1300, minZ: 179, maxZ: 1120 };

export interface PortSpot { id: string; x: number; z: number; r: number; label: string }
export const PORT_SPOTS: PortSpot[] = [
  { id: 'hire', x: 80, z: 172, r: 3.6, label: 'Press E — Boat hire and sales' },
  { id: 'ticket', x: 239, z: 205, r: 3.4, label: 'Press E — Ferry to Gull Island' },
  { id: 'ferryback', x: -349, z: 556, r: 4, label: 'Press E — Ferry back to the city' },
  { id: 'fish1', x: 40, z: 204, r: 4.2, label: 'Press F — Fish off the pier' },
  { id: 'fish2', x: -140, z: 204, r: 4.2, label: 'Press F — Fish off the pier' },
  { id: 'fish3', x: 290, z: 204, r: 4.2, label: 'Press F — Fish off the pier' },
  { id: 'fish4', x: -300, z: 204, r: 4.2, label: 'Press F — Fish off the pier' },
  { id: 'fish5', x: -343, z: 549, r: 3, label: 'Press F — Fish off the jetty' },
];

export interface PortPerson { id: string; idx: number; x: number; z: number; yaw: number; jacket: string; pants: string; hat?: string; pose: 'stand' | 'fold' | 'work' | 'fish' | 'sit' }
export const PORT_PEOPLE: PortPerson[] = [
  { id: 'jo', idx: 37, x: -388, z: 602.95, yaw: Math.PI, jacket: '#c98a1e', pants: '#2c3a4c', pose: 'sit' },
  { id: 'ines', idx: 23, x: 113, z: 199.4, yaw: 0, jacket: '#1c2c4c', pants: '#20242c', hat: '#f4f4f0', pose: 'fold' },
  { id: 'femi', idx: 12, x: 176, z: 207, yaw: 0.5, jacket: '#e8702a', pants: '#2b3648', hat: '#f2c430', pose: 'work' },
  { id: 'rosa', idx: 31, x: 141, z: 186.2, yaw: 0, jacket: '#e9ece8', pants: '#2f5d74', pose: 'work' },
  { id: 'sol', idx: 16, x: 241.6, z: 202, yaw: -0.9, jacket: '#1f7a68', pants: '#1d2430', hat: '#1d2430', pose: 'stand' },
  { id: 'wren', idx: 27, x: 82.6, z: 170, yaw: 0.2, jacket: '#d8b23a', pants: '#2d3a4a', pose: 'stand' },
  { id: 'bram', idx: 8, x: -372.5, z: 611, yaw: 2.4, jacket: '#5b4a3a', pants: '#33383f', hat: '#3a3f46', pose: 'fold' },
  { id: 'kestrel', idx: 35, x: 600, z: 683, yaw: -2.4, jacket: '#1a1c22', pants: '#1a1c22', hat: '#101216', pose: 'fold' },
  { id: 'angler', idx: 18, x: 37.2, z: 203.4, yaw: 0, jacket: '#4c5b3c', pants: '#3b3a34', hat: '#6b5a3c', pose: 'fish' },
];

// ---------------------------------------------------------------- Fishing

export interface Fish { id: string; name: string; kg: [number, number]; price: number; where: ('pier' | 'bay' | 'deep' | 'wreck')[]; night?: boolean; rare: number; fight: number }

/** `price` is per kilo, `rare` is a share of the draw and `fight` how hard it pulls (0..1). */
export const FISH: Fish[] = [
  { id: 'mackerel', name: 'Mackerel', kg: [0.3, 0.9], price: 14, where: ['pier', 'bay', 'deep'], rare: 30, fight: 0.15 },
  { id: 'bass', name: 'Sea bass', kg: [0.8, 3.5], price: 22, where: ['pier', 'bay'], rare: 20, fight: 0.35 },
  { id: 'flounder', name: 'Flounder', kg: [0.5, 2], price: 16, where: ['pier', 'bay'], rare: 18, fight: 0.2 },
  { id: 'cod', name: 'Cod', kg: [2, 9], price: 13, where: ['bay', 'deep'], rare: 20, fight: 0.4 },
  { id: 'squid', name: 'Lantern squid', kg: [0.4, 1.6], price: 38, where: ['pier', 'bay', 'deep'], night: true, rare: 16, fight: 0.3 },
  { id: 'tuna', name: 'Bluefin tuna', kg: [25, 90], price: 11, where: ['deep', 'wreck'], rare: 9, fight: 0.8 },
  { id: 'grouper', name: 'Wreck grouper', kg: [6, 24], price: 21, where: ['wreck'], rare: 26, fight: 0.6 },
  { id: 'conger', name: 'Conger eel', kg: [4, 18], price: 15, where: ['wreck', 'deep'], night: true, rare: 14, fight: 0.65 },
  { id: 'moonfish', name: 'Opah, the moonfish', kg: [30, 70], price: 26, where: ['deep', 'wreck'], night: true, rare: 3, fight: 0.9 },
  { id: 'boot', name: 'An old boot', kg: [0.6, 0.6], price: 1, where: ['pier', 'bay'], rare: 6, fight: 0.05 },
];

export type Water = 'pier' | 'bay' | 'deep' | 'wreck';
export function waterAt(x: number, z: number, afloat: boolean): Water {
  if (!afloat) return 'pier';
  if (Math.hypot(x - WRECK.x, z - WRECK.z) < 90) return 'wreck';
  return z > 420 ? 'deep' : 'bay';
}

export function pickFish(water: Water, hour: number, roll: number): Fish {
  const dark = hour < 5.5 || hour > 19.5;
  const list = FISH.filter((f) => f.where.includes(water) && (!f.night || dark));
  let r = roll * list.reduce((a, f) => a + f.rare, 0);
  for (const f of list) if ((r -= f.rare) <= 0) return f;
  return list[list.length - 1];
}

export type FishPhase = 'idle' | 'waiting' | 'bite' | 'reeling' | 'landed' | 'lost';

/**
 * One cast. Strike when it bites, then hold to reel: too much and the line snaps, too little and it slips the hook.
 * The fish pulls in bursts, so you have to give and take.
 */
export class FishingGame {
  phase: FishPhase = 'idle';
  /** Line tension and how close the fish is, both 0..1. */
  tension = 0.4;
  gained = 0;
  fish: Fish | null = null;
  kg = 0;
  why = '';
  private t = 0;
  private burst = 0;
  private was = false;
  private slackT = 0;

  constructor(private rnd: () => number = Math.random) {}

  cast(water: Water, hour: number, quick = 1): void {
    this.phase = 'waiting';
    this.fish = pickFish(water, hour, this.rnd());
    const u = Math.pow(this.rnd(), 1.7);
    this.kg = Math.round((this.fish.kg[0] + (this.fish.kg[1] - this.fish.kg[0]) * u) * 10) / 10;
    this.t = (2 + this.rnd() * 6) * quick;
    this.tension = 0.4;
    this.gained = 0.05;
    this.was = true;
    this.slackT = 0;
  }

  get active(): boolean { return this.phase === 'waiting' || this.phase === 'bite' || this.phase === 'reeling'; }
  stop(): void { this.phase = 'idle'; }

  tick(dt: number, hold: boolean): FishPhase {
    const press = hold && !this.was;
    this.was = hold;
    if (this.phase === 'waiting') {
      this.t -= dt;
      if (press) return this.lose('You reeled in before anything bit.');
      if (this.t <= 0) { this.phase = 'bite'; this.t = 1.6; }
    } else if (this.phase === 'bite') {
      this.t -= dt;
      if (press) { this.phase = 'reeling'; this.t = 0; }
      else if (this.t <= 0) return this.lose('Too slow. It took the bait and left.');
    } else if (this.phase === 'reeling') {
      const f = this.fish!.fight;
      this.t -= dt;
      if (this.t <= 0) { this.burst = this.burst > 0 ? 0 : f * (0.5 + this.rnd() * 0.5); this.t = this.burst ? 0.5 + this.rnd() * 0.8 : 0.9 + this.rnd() * 1.4; }
      this.tension += ((hold ? 0.42 + f * 0.16 : -0.5) + this.burst * 0.75) * dt;
      const good = this.tension > 0.3 && this.tension < 0.85;
      this.gained += (hold && good ? 0.24 - f * 0.12 : hold ? 0.05 : -0.035 - this.burst * 0.06) * dt;
      this.gained = Math.max(0, this.gained);
      this.slackT = this.tension <= 0.02 ? this.slackT + dt : 0;
      this.tension = Math.max(0, this.tension);
      if (this.tension >= 1) return this.lose('Snap! Too much strain on the line.');
      if (this.slackT > 1.3) return this.lose('The line went slack and it slipped the hook.');
      if (this.gained >= 1) this.phase = 'landed';
    }
    return this.phase;
  }

  private lose(why: string): FishPhase { this.why = why; return (this.phase = 'lost'); }
}

/** Weight in the hold, by kind. The market pays less for the same fish over and over. */
export function catchValue(hold: Record<string, number>, bonus = 1): number {
  let v = 0;
  for (const [id, kg] of Object.entries(hold)) {
    const f = FISH.find((q) => q.id === id);
    if (f) v += f.price * (kg <= 40 ? kg : 40 + (kg - 40) * 0.6);
  }
  return Math.round(v * bonus * 100) / 100;
}

// ---------------------------------------------------------------- Work

export interface PortRun {
  id: string; name: string; who: string; blurb: string;
  pay: number; time: number; energy: number;
  boat: boolean; night?: boolean; dirty?: boolean;
  legs: JobLegSpec[];
}

const sea = (label: string, x: number, z: number, r = 16): JobLegSpec => ({ label, x, z, hold: 0, r });

export const RUNS: PortRun[] = [
  {
    id: 'port_crates', name: 'Quayside shift', who: 'Femi', blurb: 'Check containers off the ship and into Shed 4. No boat needed.', pay: 130, time: 150, energy: 9, boat: false,
    legs: [
      { label: 'Sign for the container by the crane', x: 170, z: 226, hold: 3 },
      { label: 'Tally the stack at the east yard', x: 224, z: 208, hold: 3 },
      { label: 'Put it away at Shed 4', x: 196, z: 204.5, hold: 3 },
      { label: 'Hand the sheet to the harbour office', x: 116, z: 200.5, hold: 2 },
    ],
  },
  {
    id: 'port_mail', name: 'Island mail', who: 'Captain Varga', blurb: 'Take the post out to the lighthouse on Gull Island.', pay: 240, time: 260, energy: 6, boat: true,
    legs: [sea('Pass the harbour mouth buoy', 20, 300), sea('Bring the mail alongside the Gull Island jetty', -330, 548, 20)],
  },
  {
    id: 'port_survey', name: 'Buoy round', who: 'Captain Varga', blurb: 'Check the lamps on all four channel buoys.', pay: 280, time: 300, energy: 7, boat: true,
    legs: [sea('Check the north buoy', -160, 340), sea('Check the west buoy', -520, 430), sea('Check the deep buoy', 60, 640), sea('Check the east buoy', 420, 420)],
  },
  {
    id: 'port_salvage', name: 'Salvage call', who: 'Captain Varga', blurb: 'A container broke up in the swell. Bring in what still floats.', pay: 420, time: 320, energy: 10, boat: true,
    legs: [sea('Haul in the first pallet', 260, 560, 12), sea('Haul in the second pallet', 380, 760, 12), sea('Haul in the last pallet', 180, 900, 12), sea('Land it all at the quay', 80, 246, 14)],
  },
  {
    id: 'port_night', name: 'Quiet cargo', who: 'Kestrel', blurb: 'After dark: from the cove to the old west pier. Keep clear of the patrol launch.', pay: 1500, time: 300, energy: 12, boat: true, night: true, dirty: true,
    legs: [sea('Load up at Smugglers Cove', 590, 652, 22), sea('Slip in beside the old west pier', -292, 214, 14)],
  },
];

export const isNight = (hour: number): boolean => hour >= 20 || hour < 5;

/** Buoys that mark the channel, also used by the buoy round. */
export const BUOYS: { x: number; z: number; red: boolean }[] = [
  { x: 20, z: 300, red: true }, { x: -160, z: 340, red: false }, { x: -520, z: 430, red: true }, { x: 60, z: 640, red: false }, { x: 420, z: 420, red: true }, { x: 90, z: 300, red: false },
];
