// Tiny synthesized sound effects (no audio files). Safe in non-browser environments (tests).
export type Sfx = 'buy' | 'clink' | 'siren' | 'crash' | 'blackout' | 'thunder' | 'error' | 'coin';

let ctx: AudioContext | null = null;
let muted = false;
let rainGain: GainNode | null = null;

function getCtx(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  try {
    if (!ctx) ctx = new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

export function isMuted(): boolean {
  return muted;
}
export function setMuted(m: boolean): void {
  muted = m;
  if (rainGain && ctx) rainGain.gain.value = 0;
}

function tone(c: AudioContext, freq: number, start: number, dur: number, type: OscillatorType, vol: number, slideTo?: number): void {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, c.currentTime + start);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, c.currentTime + start + dur);
  g.gain.setValueAtTime(0.0001, c.currentTime + start);
  g.gain.exponentialRampToValueAtTime(vol, c.currentTime + start + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
  o.connect(g).connect(c.destination);
  o.start(c.currentTime + start);
  o.stop(c.currentTime + start + dur + 0.05);
}

function noise(c: AudioContext, start: number, dur: number, vol: number, lp: number): void {
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = lp;
  const g = c.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(c.destination);
  src.start(c.currentTime + start);
}

export function playSfx(name: Sfx): void {
  const c = getCtx();
  if (!c) return;
  switch (name) {
    case 'buy':
      tone(c, 880, 0, 0.12, 'sine', 0.12);
      tone(c, 1320, 0.09, 0.2, 'sine', 0.1);
      break;
    case 'coin':
      tone(c, 988, 0, 0.08, 'square', 0.05);
      tone(c, 1319, 0.07, 0.18, 'square', 0.05);
      break;
    case 'clink':
      tone(c, 2400, 0, 0.18, 'triangle', 0.08);
      tone(c, 3100, 0.02, 0.14, 'sine', 0.05);
      break;
    case 'siren':
      for (let i = 0; i < 4; i++) {
        tone(c, 700, i * 0.5, 0.25, 'sawtooth', 0.05, 1000);
        tone(c, 1000, i * 0.5 + 0.25, 0.25, 'sawtooth', 0.05, 700);
      }
      break;
    case 'crash':
      noise(c, 0, 0.5, 0.35, 900);
      tone(c, 120, 0, 0.3, 'square', 0.12, 40);
      break;
    case 'blackout':
      tone(c, 300, 0, 1.2, 'sine', 0.12, 50);
      break;
    case 'thunder':
      noise(c, 0, 2.4, 0.5, 260);
      break;
    case 'error':
      tone(c, 220, 0, 0.18, 'square', 0.06);
      tone(c, 165, 0.14, 0.25, 'square', 0.06);
      break;
  }
}

/** Soft rain hiss, volume 0..1 (0 stops it). */
export function setRainSound(level: number): void {
  const c = getCtx();
  if (!c) return;
  if (!rainGain) {
    const len = c.sampleRate * 2;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 3200;
    f.Q.value = 0.4;
    rainGain = c.createGain();
    rainGain.gain.value = 0;
    src.connect(f).connect(rainGain).connect(c.destination);
    src.start();
  }
  rainGain.gain.linearRampToValueAtTime(Math.max(0, Math.min(1, level)) * 0.12, c.currentTime + 1.5);
}
