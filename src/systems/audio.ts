// Synthesized sound (no audio files). Safe in non-browser environments (tests).
export type Sfx =
  | 'ring'
  | 'cuff' | 'zap' | 'radio'
  | 'alarm' | 'beep' | 'drill' | 'glass' | 'pin'
  | 'punch'
  | 'whoosh'
  | 'screech' | 'splash' | 'reel' | 'gull' | 'foghorn'
  | 'shot'
  | 'shot_quiet' | 'whiz' | 'belt' | 'scrape' | 'gasp' | 'cloth'
  | 'shotgun'
  | 'reload' | 'rifle' | 'case' | 'mag_out' | 'rack'
  | 'gavel'
  | 'pothole' | 'burst' | 'cone' | 'breaker'
  | 'firework'
  | 'buy' | 'clink' | 'siren' | 'crash' | 'blackout' | 'thunder' | 'error' | 'coin'
  | 'car_open' | 'car_shut' | 'slide' | 'door_shut' | 'thud' | 'slap' | 'kick' | 'pick' | 'put' | 'throw' | 'clatter'
  | 'click' | 'door' | 'clang' | 'taser' | 'bell' | 'step' | 'cheer' | 'horn';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let to: AudioNode | null = null;
/** Everything goes through your ears on the way out. */
let ears: BiquadFilterNode | null = null;
let dullness = 0;
let volume = 0.8;

export function setVolume(v: number): void {
  volume = v;
  if (master && ctx) master.gain.setTargetAtTime(v, ctx.currentTime, 0.05);
}
let muted = false;
let rainGain: GainNode | null = null;
let ambGain: GainNode | null = null;
let engOsc: OscillatorNode | null = null;
let engGain: GainNode | null = null;
let sirenOsc: OscillatorNode | null = null;
let sirenGain: GainNode | null = null;
let sirenTimer: number | null = null;
let musicTimer: number | null = null;
let musicOn = false;
let unlocked = false;

function getCtx(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  try {
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = volume;
      ears = ctx.createBiquadFilter();
      ears.type = 'lowpass'; ears.frequency.value = 20000; ears.Q.value = 0.4;
      master.connect(ears).connect(ctx.destination);
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

const out = (): AudioNode => to ?? (master as GainNode);

/** Call from any user gesture. Starts the audio engine and the city ambience. */
export function unlockAudio(): void {
  const c = getCtx();
  if (!c) return;
  if (!unlocked) {
    unlocked = true;
    startAmbient();
    playSfx('coin');
  }
}

export function isAudioRunning(): boolean {
  return !!ctx && ctx.state === 'running' && !muted;
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(m: boolean): void {
  muted = m;
  if (m) {
    stopSiren();
    stopMusic();
    if (ctx) void ctx.suspend();
  } else {
    getCtx();
    if (unlocked) startAmbient();
  }
}

function tone(c: AudioContext, freq: number, start: number, dur: number, type: OscillatorType, vol: number, slideTo?: number): void {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, c.currentTime + start);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, c.currentTime + start + dur);
  g.gain.setValueAtTime(0.0001, c.currentTime + start);
  g.gain.exponentialRampToValueAtTime(vol, c.currentTime + start + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
  o.connect(g).connect(out());
  o.start(c.currentTime + start);
  o.stop(c.currentTime + start + dur + 0.05);
}

function noiseBuf(c: AudioContext, dur: number, decay: boolean): AudioBuffer {
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (decay ? 1 - i / len : 1);
  return buf;
}

function noise(c: AudioContext, start: number, dur: number, vol: number, lp: number, hp = 0): void {
  const src = c.createBufferSource();
  src.buffer = noiseBuf(c, dur, true);
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = lp;
  const g = c.createGain();
  g.gain.value = vol;
  let node: AudioNode = src.connect(f);
  if (hp > 0) {
    const h = c.createBiquadFilter();
    h.type = 'highpass';
    h.frequency.value = hp;
    node = node.connect(h);
  }
  node.connect(g).connect(out());
  src.start(c.currentTime + start);
}

/** Where a sound goes, if it is not right in front of you. */
function from(c: AudioContext, vol: number, pan: number, lp = 0): AudioNode {
  const g = c.createGain(); g.gain.value = vol;
  let node: AudioNode = g;
  if (lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; node = node.connect(f); }
  if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); node = node.connect(p); }
  node.connect(out());
  return g;
}
/** Runs some sounds as if they came from `far` metres away on that side. */
function placed(far: number, pan: number, f: (c: AudioContext) => void): void {
  const c = getCtx(); if (!c) return;
  to = from(c, 1 / (1 + (far / 9) ** 2), pan, far > 12 ? Math.max(700, 9000 - far * 130) : 0);
  try { f(c); } finally { to = null; }
}
/** The same sounds, but from over there. */
export function playAt(name: Sfx, far: number, pan = 0): void { placed(far, pan, () => playSfx(name)); }
/** Somebody meeting something, this hard (0 to 1). */
export function thump(k: number, on: 'hard' | 'soft' | 'metal' | 'water', far = 0, pan = 0): void {
  placed(far, pan, (c) => {
    if (on === 'water') { noise(c, 0, 0.35, 0.3 * k, 1400, 250); return; }
    tone(c, 92 - 26 * k, 0, 0.13 + 0.08 * k, 'sine', 0.05 + 0.42 * k, 38); // the weight
    noise(c, 0, 0.05 + 0.05 * k, 0.1 + 0.32 * k, on === 'soft' ? 320 : 850); // the cloth and the ground
    if (on === 'metal') { tone(c, 148, 0.004, 0.2, 'triangle', 0.24 * k, 70); noise(c, 0.006, 0.17, 0.3 * k, 2400, 300); if (k > 0.7) noise(c, 0.02, 0.4, 0.18 * k, 7500, 2600); }
    else if (on === 'hard' && k > 0.45) noise(c, 0.015, 0.16, 0.06 * k, 3200, 900); // and the slide
  });
}

export function playSfx(name: Sfx): void {
  const c = getCtx();
  if (!c) return;
  switch (name) {
    case 'whiz': // past your ear
      noise(c, 0, 0.09, 0.5, 9000, 3800); tone(c, 3100, 0, 0.16, 'sine', 0.05, 900);
      break;
    case 'cuff': // the ratchet, tooth by tooth, and then the lock
      for (let i = 0; i < 6; i++) { noise(c, i * 0.032, 0.014, 0.3, 7400, 2600); tone(c, 2900 + i * 130, i * 0.032, 0.014, 'square', 0.045); }
      noise(c, 0.23, 0.05, 0.42, 4200, 900); tone(c, 1500, 0.23, 0.07, 'triangle', 0.16, 900);
      break;
    case 'zap':
      for (let i = 0; i < 15; i++) { noise(c, i * 0.055, 0.02, 0.34, 9000, 2200); tone(c, 120, i * 0.055, 0.028, 'sawtooth', 0.11, 70); }
      break;
    case 'radio': // somebody at the station, saying something nobody could ever make out
      noise(c, 0, 0.05, 0.12, 3600, 1200);
      for (let i = 0; i < 7; i++) tone(c, 520 + ((i * 197) % 340), 0.09 + i * 0.1, 0.07, 'square', 0.028, 420 + ((i * 113) % 260));
      noise(c, 0.84, 0.09, 0.14, 3200, 900);
      break;
    case 'belt':
      noise(c, 0, 0.16, 0.05, 3000, 900); noise(c, 0.2, 0.03, 0.3, 6000, 1800); tone(c, 1900, 0.2, 0.03, 'square', 0.05);
      break;
    case 'scrape':
      noise(c, 0, 0.42, 0.24, 5200, 1500); tone(c, 420, 0, 0.3, 'sawtooth', 0.02, 250);
      break;
    case 'gasp':
      noise(c, 0, 0.3, 0.1, 2300, 700); noise(c, 0.38, 0.5, 0.05, 1200, 300);
      break;
    case 'cloth':
      noise(c, 0, 0.13, 0.07, 1500, 400);
      break;
    case 'buy':
      tone(c, 880, 0, 0.14, 'sine', 0.3);
      tone(c, 1320, 0.1, 0.24, 'sine', 0.26);
      break;
    case 'coin':
      tone(c, 988, 0, 0.09, 'square', 0.12);
      tone(c, 1319, 0.08, 0.2, 'square', 0.12);
      break;
    case 'clink':
      tone(c, 2400, 0, 0.2, 'triangle', 0.2);
      tone(c, 3100, 0.03, 0.16, 'sine', 0.14);
      noise(c, 0, 0.08, 0.15, 6000, 2500);
      break;
    case 'click':
      tone(c, 640, 0, 0.05, 'square', 0.08);
      break;
    case 'door':
      noise(c, 0, 0.18, 0.3, 700);
      tone(c, 180, 0.02, 0.22, 'sine', 0.25, 80);
      tone(c, 1500, 0.2, 0.25, 'sine', 0.12);
      tone(c, 1900, 0.28, 0.3, 'sine', 0.1);
      break;
    case 'car_open': // latch, seal, hinge
      tone(c, 1250, 0, 0.03, 'square', 0.07); noise(c, 0.01, 0.05, 0.3, 2600, 500); noise(c, 0.07, 0.24, 0.09, 900, 200); tone(c, 310, 0.1, 0.16, 'triangle', 0.035, 380);
      break;
    case 'car_shut':
      tone(c, 86, 0, 0.17, 'sine', 0.75, 44); noise(c, 0, 0.07, 0.5, 900); noise(c, 0.03, 0.04, 0.22, 3200, 1200); tone(c, 190, 0.01, 0.07, 'triangle', 0.16, 120);
      break;
    case 'slide':
      noise(c, 0, 0.42, 0.2, 1700, 350); tone(c, 120, 0.05, 0.12, 'sine', 0.2, 70);
      break;
    case 'door_shut':
      tone(c, 120, 0, 0.12, 'sine', 0.3, 66); noise(c, 0, 0.06, 0.26, 1100); tone(c, 900, 0.05, 0.03, 'square', 0.035);
      break;
    case 'thud': // somebody meeting the ground
      tone(c, 74, 0, 0.2, 'sine', 0.8, 34); noise(c, 0, 0.1, 0.42, 520); noise(c, 0.16, 0.12, 0.16, 800, 120);
      break;
    case 'slap':
      noise(c, 0, 0.035, 0.85, 7200, 1300); noise(c, 0.012, 0.1, 0.22, 2600, 700);
      break;
    case 'kick':
      tone(c, 96, 0, 0.16, 'sine', 0.7, 42); noise(c, 0, 0.08, 0.5, 1300);
      break;
    case 'pick':
      noise(c, 0, 0.05, 0.12, 1900, 400); tone(c, 520, 0.03, 0.05, 'triangle', 0.05);
      break;
    case 'put':
      tone(c, 170, 0, 0.07, 'triangle', 0.22, 110); noise(c, 0, 0.05, 0.2, 1600);
      break;
    case 'throw':
      noise(c, 0, 0.2, 0.16, 2000, 500);
      break;
    case 'clatter':
      for (const [t, f] of [[0, 1900], [0.09, 1500], [0.16, 2300], [0.24, 1700]]) { tone(c, f, t, 0.05, 'triangle', 0.09); noise(c, t, 0.03, 0.16, 3600, 900); }
      break;
    case 'ring': // an old telephone, twice
      for (const at of [0, 0.62]) for (let i = 0; i < 9; i++) { tone(c, i % 2 ? 1320 : 1110, at + i * 0.045, 0.06, 'triangle', 0.17); tone(c, i % 2 ? 2640 : 2230, at + i * 0.045, 0.05, 'sine', 0.06); }
      break;
    case 'bell':
      tone(c, 1568, 0, 0.7, 'sine', 0.2);
      tone(c, 2093, 0.01, 0.6, 'sine', 0.12);
      break;
    case 'step':
      noise(c, 0, 0.07, 0.1, 420);
      break;
    case 'clang':
      tone(c, 220, 0, 0.9, 'square', 0.1, 190);
      tone(c, 1320, 0, 0.7, 'triangle', 0.16);
      noise(c, 0, 0.25, 0.3, 5000, 800);
      break;
    case 'taser':
      for (let i = 0; i < 14; i++) tone(c, 90 + (i % 3) * 25, i * 0.04, 0.05, 'sawtooth', 0.14);
      noise(c, 0, 0.6, 0.18, 9000, 2000);
      break;
    case 'cheer':
      noise(c, 0, 1.1, 0.25, 2600, 600);
      break;
    case 'horn':
      tone(c, 330, 0, 0.35, 'sawtooth', 0.1);
      tone(c, 415, 0, 0.35, 'sawtooth', 0.1);
      break;
    case 'siren':
      for (let i = 0; i < 4; i++) {
        tone(c, 700, i * 0.5, 0.25, 'sawtooth', 0.16, 1000);
        tone(c, 1000, i * 0.5 + 0.25, 0.25, 'sawtooth', 0.16, 700);
      }
      break;
    case 'crash':
      noise(c, 0, 0.6, 0.7, 1200);
      tone(c, 120, 0, 0.35, 'square', 0.3, 40);
      break;
    case 'blackout':
      tone(c, 300, 0, 1.4, 'sine', 0.3, 50);
      break;
    case 'thunder':
      noise(c, 0, 2.6, 0.9, 300);
      break;
    case 'pothole':
      tone(c, 74, 0, 0.13, 'sine', 0.6, 36);
      noise(c, 0, 0.07, 0.34, 700);
      noise(c, 0.11, 0.05, 0.2, 1100);
      break;
    case 'burst':
      noise(c, 0, 0.07, 0.75, 2600, 240);
      noise(c, 0.06, 0.9, 0.24, 5200, 1500);
      break;
    case 'cone':
      tone(c, 210, 0, 0.09, 'triangle', 0.3, 110);
      noise(c, 0, 0.05, 0.24, 1700);
      break;
    case 'breaker':
      for (let i = 0; i < 9; i++) noise(c, i * 0.055, 0.03, 0.075, 1500, 260);
      break;
    case 'punch':
      noise(c, 0, 0.09, 0.55, 900);
      tone(c, 130, 0, 0.12, 'sine', 0.4, 55);
      break;
    case 'shot':
      noise(c, 0, 0.16, 0.6, 3200, 200);
      tone(c, 150, 0, 0.12, 'square', 0.28, 45);
      noise(c, 0.05, 0.5, 0.12, 900);
      break;
    case 'shot_quiet':
      noise(c, 0, 0.07, 0.22, 1500, 300);
      break;
    case 'shotgun':
      noise(c, 0, 0.3, 0.8, 2200, 90);
      tone(c, 95, 0, 0.2, 'square', 0.35, 35);
      noise(c, 0.42, 0.06, 0.2, 3500, 900);
      noise(c, 0.55, 0.06, 0.22, 3000, 700);
      break;
    case 'rifle':
      noise(c, 0, 0.12, 0.75, 4200, 260);
      tone(c, 190, 0, 0.09, 'square', 0.3, 50);
      noise(c, 0.04, 0.7, 0.16, 1100);
      break;
    case 'case':
      tone(c, 3400 + Math.random() * 900, 0, 0.05, 'sine', 0.025);
      break;
    case 'mag_out':
      noise(c, 0, 0.05, 0.2, 2600, 800);
      break;
    case 'rack':
      noise(c, 0, 0.07, 0.24, 3400, 900);
      noise(c, 0.5, 0.06, 0.26, 3800, 1100);
      break;
    case 'reload':
      noise(c, 0, 0.05, 0.2, 4000, 1200);
      noise(c, 0.18, 0.06, 0.24, 3000, 900);
      break;
    case 'firework':
      noise(c, 0, 0.7, 0.35, 700);
      noise(c, 0.25, 0.7, 0.1, 6000, 2500);
      break;
    case 'gavel':
      for (const t of [0, 0.32]) { noise(c, t, 0.08, 0.6, 1400); tone(c, 210, t, 0.1, 'sine', 0.4, 110); }
      break;
    case 'splash':
      noise(c, 0, 0.5, 0.4, 1500, 180);
      noise(c, 0.12, 0.7, 0.16, 4200, 900);
      break;
    case 'reel':
      for (let i = 0; i < 6; i++) noise(c, i * 0.055, 0.02, 0.16, 5200, 2200);
      break;
    case 'gull':
      for (const t of [0, 0.28, 0.52]) tone(c, 1150, t, 0.2, 'triangle', 0.05, 760);
      break;
    case 'foghorn':
      tone(c, 92, 0, 1.7, 'sawtooth', 0.16, 88);
      tone(c, 138, 0, 1.7, 'sine', 0.14, 132);
      break;
    case 'screech':
      tone(c, 980, 0, 0.22, 'sawtooth', 0.05, 620);
      noise(c, 0, 0.3, 0.2, 3200, 900);
      break;
    case 'alarm':
      tone(c, 880, 0, 0.42, 'square', 0.05);
      tone(c, 660, 0.46, 0.42, 'square', 0.05);
      break;
    case 'beep':
      tone(c, 1760, 0, 0.07, 'square', 0.07);
      break;
    case 'pin':
      tone(c, 2100, 0, 0.05, 'triangle', 0.16);
      noise(c, 0.02, 0.05, 0.16, 5200, 1800);
      break;
    case 'drill':
      tone(c, 118, 0, 0.5, 'sawtooth', 0.07, 126);
      noise(c, 0, 0.5, 0.1, 5200, 1500);
      break;
    case 'glass':
      noise(c, 0, 0.35, 0.4, 9000, 3000);
      for (const [i, f] of [2600, 3400, 4100, 2900].entries()) tone(c, f, 0.03 + i * 0.05, 0.14, 'sine', 0.07);
      break;
    case 'whoosh':
      noise(c, 0, 0.13, 0.12, 2400, 700);
      break;
    case 'error':
      tone(c, 220, 0, 0.2, 'square', 0.14);
      tone(c, 165, 0.15, 0.28, 'square', 0.14);
      break;
  }
}

/** Continuous city bed: low traffic rumble. */
function startAmbient(): void {
  const c = getCtx();
  if (!c || ambGain) return;
  const src = c.createBufferSource();
  src.buffer = noiseBuf(c, 3, false);
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 380;
  ambGain = c.createGain();
  ambGain.gain.value = 0.16;
  src.connect(f).connect(ambGain).connect(out());
  src.start();
}

/** Muffles the city when inside a building. */
export function setIndoors(indoors: boolean): void {
  if (ambGain && ctx) ambGain.gain.linearRampToValueAtTime(indoors ? 0.03 : 0.16, ctx.currentTime + 0.6);
}

const GEARS = [0, 0.13, 0.27, 0.44, 0.64, 1.01];
let engSub: OscillatorNode | null = null;
let engTone: BiquadFilterNode | null = null;
let tyreGain: GainNode | null = null;
let tyreTone: BiquadFilterNode | null = null;
let gear = 1;

/**
 * Engine: `level` 0..1 is speed, `gas` 0..1 the pedal. It climbs through five gears, dropping back at each change, and
 * growls under load (unless `geared` is off). `skid` 0..1 is how hard the tyres are sliding. null = off.
 */
export function setEngine(level: number | null, gas = 0.5, skid = 0, geared = true): void {
  const c = getCtx();
  if (!c) return;
  if (level === null) {
    for (const g of [engGain, tyreGain]) if (g) g.gain.setTargetAtTime(0, c.currentTime, 0.08);
    return;
  }
  if (!engOsc) {
    engOsc = c.createOscillator();
    engOsc.type = 'sawtooth';
    engSub = c.createOscillator();
    engSub.type = 'square';
    engTone = c.createBiquadFilter();
    engTone.type = 'lowpass';
    engTone.Q.value = 2.2;
    engGain = c.createGain();
    engGain.gain.value = 0;
    const low = c.createGain();
    low.gain.value = 0.55;
    engOsc.connect(engTone);
    engSub.connect(low).connect(engTone);
    engTone.connect(engGain).connect(out());
    engOsc.start();
    engSub.start();
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const n = c.createBufferSource();
    n.buffer = buf;
    n.loop = true;
    tyreTone = c.createBiquadFilter();
    tyreTone.type = 'bandpass';
    tyreTone.Q.value = 7;
    tyreGain = c.createGain();
    tyreGain.gain.value = 0;
    n.connect(tyreTone).connect(tyreGain).connect(out());
    n.start();
  }
  const v = Math.min(1, Math.max(0, level));
  while (gear < GEARS.length - 1 && v > GEARS[gear]) gear++;
  while (gear > 1 && v < GEARS[gear - 1] - 0.025) gear--;
  if (!geared) gear = 1; // planes and boats just rev
  const rev = !geared ? v : Math.min(1, Math.max(0, (v - GEARS[gear - 1] * 0.62) / (GEARS[gear] - GEARS[gear - 1] * 0.62)));
  const M = MOTORS[geared ? motorKind : 'sedan'], hz = (34 + rev * 92 + gear * 5) * M.pitch;
  engOsc.frequency.setTargetAtTime(hz, c.currentTime, 0.06);
  engSub!.frequency.setTargetAtTime(hz / 2, c.currentTime, 0.06);
  engTone!.frequency.setTargetAtTime((230 + rev * 620 + gas * 620) / Math.sqrt(M.rough), c.currentTime, 0.08);
  engGain!.gain.setTargetAtTime(0.07 + gas * 0.06 + v * 0.05, c.currentTime, 0.08);
  tyreTone!.frequency.setTargetAtTime(760 + v * 520 + Math.random() * 60, c.currentTime, 0.05);
  tyreGain!.gain.setTargetAtTime(Math.max(0, skid - 0.2) * 0.42, c.currentTime, 0.05);
}

export type MotorKind = 'sedan' | 'suv' | 'sport' | 'van' | 'bus';
/** What sets one engine apart from another: how high it sits, how rough it is, and how quickly its starter turns. */
const MOTORS: Record<MotorKind, { pitch: number; rough: number; churn: number; bark: number }> = {
  sedan: { pitch: 1, rough: 1, churn: 9.5, bark: 105 }, suv: { pitch: 0.86, rough: 1.15, churn: 8.6, bark: 92 }, sport: { pitch: 1.34, rough: 0.85, churn: 12, bark: 210 },
  van: { pitch: 0.72, rough: 1.4, churn: 7.6, bark: 70 }, bus: { pitch: 0.56, rough: 1.7, churn: 6.2, bark: 56 },
};
let motorKind: MotorKind = 'sedan';
export function setMotor(k: MotorKind): void { motorKind = k; }
/** How long an engine takes to start. A tired one gives up once or twice first; one without its key takes some finding. */
export function crankSecs(hp: number, hot: boolean, rush: boolean, roll = Math.random()): { fails: number; secs: number } {
  const fails = hp < 22 ? 2 : hp < 45 ? (roll < 0.6 ? 1 : 2) : hp < 62 && roll < 0.35 ? 1 : 0;
  return { fails, secs: (hot ? (rush ? 0.55 : 0.95) : 0) + fails * 0.72 + (rush ? 0.42 : 0.62) };
}
/** The starter motor turning it over, any coughs and failures, and the moment it catches. */
export function crank(k: MotorKind, fails: number, hot: boolean, secs: number): void {
  const c = getCtx();
  setMotor(k);
  if (!c) return;
  const M = MOTORS[k], last = secs - fails * 0.72 - (hot ? secs - fails * 0.72 - Math.min(secs - fails * 0.72, 0.62) : 0);
  let t = 0;
  const churn = (from: number, len: number, tired: number): void => {
    const n = Math.max(2, Math.round(len * M.churn * (1 - tired * 0.3)));
    for (let i = 0; i < n; i++) { const at = from + (i / n) * len, f = (118 + (i % 2) * 26) * M.pitch * (1 - tired * (i / n) * 0.35); tone(c, f, at, (len / n) * 0.85, 'sawtooth', 0.12, f * 0.72); noise(c, at, 0.04, 0.13, 1500, 260); }
  };
  tone(c, 1900, 0, 0.025, 'square', 0.045); // key, or two bare wires
  if (hot) { const len = secs - fails * 0.72 - last; for (let i = 0; i < 6; i++) { const at = (i / 6) * len + Math.random() * 0.05; noise(c, at, 0.03, 0.28, 9000, 3500); tone(c, 2600 + Math.random() * 900, at, 0.02, 'square', 0.035); } t += len; }
  for (let i = 0; i < fails; i++) { churn(t, 0.46, 1); tone(c, 70 * M.pitch, t + 0.46, 0.14, 'sawtooth', 0.1, 32); noise(c, t + 0.47, 0.1, 0.18, 700); t += 0.72; }
  churn(t, Math.max(0.2, last - 0.1), 0);
  t = secs - 0.08; // and it catches
  const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter(), T = c.currentTime + t;
  o.type = 'sawtooth'; f.type = 'lowpass'; f.Q.value = 2.4;
  o.frequency.setValueAtTime(30 * M.pitch, T); o.frequency.exponentialRampToValueAtTime(M.bark, T + 0.16); o.frequency.exponentialRampToValueAtTime(39 * M.pitch, T + 0.75);
  f.frequency.setValueAtTime(260, T); f.frequency.exponentialRampToValueAtTime(1500, T + 0.15); f.frequency.exponentialRampToValueAtTime(260, T + 0.75);
  g.gain.setValueAtTime(0.0001, T); g.gain.exponentialRampToValueAtTime(0.26, T + 0.09); g.gain.exponentialRampToValueAtTime(0.0001, T + 0.85);
  o.connect(f).connect(g).connect(out()); o.start(T); o.stop(T + 0.9);
  noise(c, t, 0.3, 0.3, 480); if (k === 'sport') noise(c, t + 0.3, 0.08, 0.3, 1500, 200);
}
/** Turned off: it runs down and ticks. */
export function engineOff(): void {
  const c = getCtx();
  if (!c) return;
  const M = MOTORS[motorKind];
  tone(c, 40 * M.pitch, 0, 0.42, 'sawtooth', 0.11, 18); noise(c, 0.05, 0.3, 0.1, 380);
  for (const t of [0.7, 1.25, 2.1]) tone(c, 3200, t, 0.015, 'sine', 0.02);
}

/** Looping police siren (chase). */
export function startSiren(): void {
  const c = getCtx();
  if (!c || sirenOsc) return;
  sirenOsc = c.createOscillator();
  sirenOsc.type = 'sawtooth';
  sirenGain = c.createGain();
  sirenGain.gain.value = 0.09;
  sirenOsc.connect(sirenGain).connect(out());
  sirenOsc.start();
  let hi = false;
  const tick = () => {
    if (!sirenOsc || !ctx) return;
    sirenOsc.frequency.linearRampToValueAtTime(hi ? 1000 : 700, ctx.currentTime + 0.45);
    hi = !hi;
  };
  tick();
  sirenTimer = window.setInterval(tick, 450);
}

export function stopSiren(): void {
  if (sirenTimer !== null) window.clearInterval(sirenTimer);
  sirenTimer = null;
  try {
    sirenOsc?.stop();
  } catch {
    /* already stopped */
  }
  sirenOsc = null;
  sirenGain = null;
}

const SCALE = [0, 3, 5, 7, 10, 12, 15];

/** Procedural lounge music for interiors. */
export function startMusic(kind: 'pub' | 'calm' = 'pub'): void {
  const c = getCtx();
  if (!c || musicOn) return;
  musicOn = true;
  let step = 0;
  const root = kind === 'pub' ? 55 : 65.4;
  const beat = kind === 'pub' ? 0.34 : 0.5;
  const play = () => {
    if (!musicOn || !ctx) return;
    const now = step++;
    const bass = root * Math.pow(2, ([0, 0, 5, 5, 7, 7, 3, 3][(now >> 1) % 8]) / 12);
    if (now % 2 === 0) tone(ctx, bass, 0, beat * 1.6, 'triangle', 0.22);
    if (now % 4 === 2) noise(ctx, 0, 0.06, 0.1, 7000, 3000);
    if (Math.random() < 0.55) {
      const n = SCALE[Math.floor(Math.random() * SCALE.length)];
      tone(ctx, root * 4 * Math.pow(2, n / 12), 0, beat * 1.2, 'sine', 0.07);
    }
    musicTimer = window.setTimeout(play, beat * 1000);
  };
  play();
}

export function stopMusic(): void {
  musicOn = false;
  if (musicTimer !== null) window.clearTimeout(musicTimer);
  musicTimer = null;
}

/** Crowd murmur (short bursts) for pubs and restaurants. */
export function playMurmur(): void {
  const c = getCtx();
  if (!c) return;
  noise(c, 0, 1.2, 0.18, 1400, 300);
}

/** Soft rain hiss, volume 0..1 (0 stops it). */
export function setRainSound(level: number): void {
  const c = getCtx();
  if (!c) return;
  if (!rainGain) {
    const src = c.createBufferSource();
    src.buffer = noiseBuf(c, 2, false);
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 3200;
    f.Q.value = 0.4;
    rainGain = c.createGain();
    rainGain.gain.value = 0;
    src.connect(f).connect(rainGain).connect(out());
    src.start();
  }
  rainGain.gain.linearRampToValueAtTime(Math.max(0, Math.min(1, level)) * 0.4, c.currentTime + 1.5);
}

/** One footstep: what it lands on, and how hard. */
export function stepOn(on: 'stone' | 'wet' | 'grass' | 'wood' | 'floor', k: number): void {
  const c = getCtx();
  if (!c) return;
  const v = 0.35 + k * 0.65, r = 0.92 + Math.random() * 0.16;
  if (on === 'grass') { noise(c, 0, 0.12, 0.06 * v, 2100 * r, 700); noise(c, 0.03, 0.09, 0.035 * v, 900 * r, 200); return; }
  if (on === 'wood') { tone(c, 128 * r, 0, 0.09, 'sine', 0.11 * v, 80); noise(c, 0, 0.04, 0.05 * v, 1300 * r, 240); return; }
  tone(c, 92 * r, 0, 0.055, 'sine', 0.085 * v, 58);
  noise(c, 0, 0.035, (on === 'floor' ? 0.035 : 0.055) * v, 2700 * r, on === 'floor' ? 500 : 900);
  noise(c, 0.045, 0.05, 0.026 * v, 3600 * r, 1300); // the ball of the foot, after the heel
  if (on === 'wet') noise(c, 0.02, 0.13, 0.05 * v, 5200 * r, 1900);
}

/** 0 hears everything; 1 is under water. */
export function setEars(k: number): void {
  if (!ctx || !ears || Math.abs(k - dullness) < 0.004) return;
  dullness = k;
  ears.frequency.setTargetAtTime(k < 0.01 ? 20000 : 9000 * Math.pow(0.035, k), ctx.currentTime, 0.09);
}
/** Your own heart. Goes straight out: nothing muffles it. */
export function heartbeat(k: number, rate: number): void {
  const c = getCtx();
  if (!c || !master) return;
  const g = c.createGain();
  g.gain.value = volume * Math.min(1, k) * 0.85; g.connect(c.destination);
  const was = to; to = g;
  try { const gap = Math.min(0.3, 17 / rate); tone(c, 62, 0, 0.13, 'sine', 0.5, 38); tone(c, 52, gap, 0.16, 'sine', 0.34, 32); } finally { to = was; }
}
/** In through the nose and out through the mouth, or neither if you have been running. */
export function breathe(k: number): void {
  const c = getCtx();
  if (!c) return;
  noise(c, 0, 0.34 - k * 0.12, 0.018 + k * 0.03, 2600, 900);
  noise(c, 0.46 - k * 0.16, 0.42 - k * 0.12, 0.022 + k * 0.045, 1500, 350);
}
/** The whine that is left when something has been much too loud. */
export function ringOut(k: number): void {
  const c = getCtx();
  if (!c || !master) return;
  const o = c.createOscillator(), g = c.createGain(), t = c.currentTime, len = 1.6 + k * 2.2;
  o.type = 'sine'; o.frequency.value = 4350; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.03 * k * volume, t + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + len + 0.05);
}
/** Through your hands, if you are holding something that can. */
export function rumble(k: number, ms: number): void {
  if (muted || typeof navigator === 'undefined' || !navigator.getGamepads) return;
  for (const p of navigator.getGamepads()) {
    const m = (p as unknown as { vibrationActuator?: { playEffect?: (t: string, o: object) => Promise<unknown> } } | null)?.vibrationActuator;
    void m?.playEffect?.('dual-rumble', { duration: Math.min(400, ms), strongMagnitude: Math.min(1, k), weakMagnitude: Math.min(1, k * 0.7) }).catch(() => {});
  }
}
