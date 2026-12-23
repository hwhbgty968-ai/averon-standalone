/**
 * In-Car Radio Stations & Living City Soundscape (WebAudio synthesizer, zero external files).
 * Supports 5 stations (Off, Synthwave, Sunset Lo-Fi, Midnight Jazz, AVERON Talk/News)
 * plus dynamic coastal ocean surf ambience.
 */

import { isMuted } from './audio';

export type RadioStationId = 'off' | 'synthwave' | 'lofi' | 'jazz' | 'news';

export interface RadioStation {
  id: RadioStationId;
  name: string;
  freq: string;
  tagline: string;
  bpm: number;
}

export const RADIO_STATIONS: RadioStation[] = [
  { id: 'off', name: 'Radio Off', freq: '—', tagline: 'Engine & city ambience only', bpm: 0 },
  { id: 'synthwave', name: 'AVERON Pulse', freq: '98.4 FM', tagline: 'Neon synthwave & night drive', bpm: 108 },
  { id: 'lofi', name: 'Harbour Lo-Fi', freq: '101.7 FM', tagline: 'Warm chill beats & Rhodes', bpm: 78 },
  { id: 'jazz', name: 'Velvet Club', freq: '104.2 FM', tagline: 'Late-night downtown jazz', bpm: 92 },
  { id: 'news', name: 'AVERON Live News', freq: '88.1 AM', tagline: 'Markets, traffic & city bulletins', bpm: 64 },
];

export interface RadioContextSnapshot {
  marketIndex: number;
  wantedStars: number;
  weather: string;
  activeEventName: string | null;
  topHeadline: string | null;
}

const PROG_SYNTH = [
  [220, 261.63, 329.63, 392.0], // Am7
  [174.61, 220, 261.63, 329.63], // Fmaj7
  [130.81, 196.0, 246.94, 329.63], // Cmaj7
  [196.0, 246.94, 293.66, 392.0], // G6
];

const PROG_LOFI = [
  [146.83, 220.0, 261.63, 329.63], // Dm9
  [196.0, 246.94, 293.66, 349.23], // G13
  [130.81, 196.0, 246.94, 293.66], // Cmaj9
  [220.0, 261.63, 329.63, 392.0], // Am7
];

const PROG_JAZZ = [
  [164.81, 196.0, 246.94, 293.66], // Em7
  [220.0, 277.18, 329.63, 392.0], // A7
  [146.83, 220.0, 261.63, 349.23], // Dm7
  [196.0, 246.94, 311.13, 349.23], // G7#5
];

export class RadioSystem {
  private stationIdx = 1; // Default to AVERON Pulse when entering car
  private playing = false;
  private ctx: AudioContext | null = null;
  private radioGain: GainNode | null = null;
  private oceanGain: GainNode | null = null;
  private stepTimer: number | null = null;
  private step = 0;
  private lastBulletinAt = 0;
  private bulletinText = '';
  private onBanner?: (station: RadioStation, subtitle: string) => void;

  public setBannerHandler(fn: (station: RadioStation, subtitle: string) => void): void {
    this.onBanner = fn;
  }

  public getStation(): RadioStation {
    return RADIO_STATIONS[this.stationIdx];
  }

  public getBulletinText(): string {
    return this.bulletinText;
  }

  private ensureAudio(): AudioContext | null {
    if (isMuted() || typeof window === 'undefined') return null;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    try {
      if (!this.ctx) {
        this.ctx = new AC();
        this.radioGain = this.ctx.createGain();
        this.radioGain.gain.value = 0.24;
        this.radioGain.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return this.ctx;
    } catch {
      return null;
    }
  }

  /** Cycle to next station (R key or touch/gamepad button). */
  public nextStation(snapshot?: RadioContextSnapshot): RadioStation {
    this.stationIdx = (this.stationIdx + 1) % RADIO_STATIONS.length;
    const st = this.getStation();
    this.step = 0;
    if (this.playing) this.restartLoop();
    const sub = st.id === 'news' && snapshot ? this.buildBulletin(snapshot) : st.tagline;
    this.bulletinText = sub;
    this.onBanner?.(st, sub);
    return st;
  }

  public setStationById(id: RadioStationId, snapshot?: RadioContextSnapshot): RadioStation {
    const idx = RADIO_STATIONS.findIndex((s) => s.id === id);
    if (idx >= 0) this.stationIdx = idx;
    const st = this.getStation();
    this.step = 0;
    if (this.playing) this.restartLoop();
    const sub = st.id === 'news' && snapshot ? this.buildBulletin(snapshot) : st.tagline;
    this.bulletinText = sub;
    this.onBanner?.(st, sub);
    return st;
  }

  public setInCar(inCar: boolean, snapshot?: RadioContextSnapshot): void {
    if (inCar === this.playing) return;
    this.playing = inCar;
    if (inCar) {
      this.restartLoop();
      const st = this.getStation();
      if (st.id !== 'off') {
        const sub = st.id === 'news' && snapshot ? this.buildBulletin(snapshot) : st.tagline;
        this.bulletinText = sub;
        this.onBanner?.(st, sub);
      }
    } else {
      this.stopLoop();
    }
  }

  public tick(nowMs: number, playerZ: number, snapshot: RadioContextSnapshot): void {
    // Coastal ocean waves ambience near the beach (z > 110)
    const surf = Math.max(0, Math.min(1, (playerZ - 110) / 70));
    this.updateOceanSurf(surf);

    if (!this.playing) return;
    const st = this.getStation();
    if (st.id === 'news' && nowMs - this.lastBulletinAt > 16_000) {
      this.lastBulletinAt = nowMs;
      this.bulletinText = this.buildBulletin(snapshot);
      this.onBanner?.(st, this.bulletinText);
    }
  }

  public buildBulletin(snap: RadioContextSnapshot): string {
    if (snap.wantedStars >= 2) {
      return `BREAKING: Police pursuit active (${snap.wantedStars}★) in downtown AVERON — motorists advised to clear avenues.`;
    }
    if (snap.activeEventName) {
      return `CITY DESK: ${snap.activeEventName} is driving heavy crowds across the district today.`;
    }
    if (snap.weather === 'storm' || snap.weather === 'rain') {
      return `WEATHER: Wet asphalt across AVERON Boulevard — expect slick braking and spray.`;
    }
    if (snap.topHeadline) {
      return `ASX & CITY WIRE: ${snap.topHeadline}`;
    }
    const idxPct = Math.round((snap.marketIndex - 1) * 100);
    const dir = idxPct >= 0 ? `up +${idxPct}%` : `down ${idxPct}%`;
    return `MARKET WATCH: AVERON Dynamic Index trading ${dir} (${snap.marketIndex.toFixed(2)}x).`;
  }

  private updateOceanSurf(level: number): void {
    if (isMuted() || level < 0.02) {
      if (this.oceanGain && this.ctx) this.oceanGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
      return;
    }
    const c = this.ensureAudio();
    if (!c) return;
    if (!this.oceanGain) {
      const len = c.sampleRate * 3;
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        last = last * 0.96 + (Math.random() * 2 - 1) * 0.14;
        d[i] = last;
      }
      const src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 340;
      this.oceanGain = c.createGain();
      this.oceanGain.gain.value = 0;
      src.connect(lp).connect(this.oceanGain).connect(c.destination);
      src.start();
    }
    const wave = 0.55 + 0.45 * Math.sin(performance.now() * 0.0009);
    this.oceanGain.gain.setTargetAtTime(level * 0.18 * wave, c.currentTime, 0.25);
  }

  private stopLoop(): void {
    if (this.stepTimer !== null) {
      window.clearInterval(this.stepTimer);
      this.stepTimer = null;
    }
  }

  private restartLoop(): void {
    this.stopLoop();
    const st = this.getStation();
    if (st.id === 'off' || typeof window === 'undefined') return;
    const msPerEighth = Math.round((60_000 / Math.max(40, st.bpm)) / 2);
    this.stepTimer = window.setInterval(() => this.playBeat(st.id), msPerEighth);
  }

  private playBeat(id: RadioStationId): void {
    if (isMuted() || !this.playing) return;
    const c = this.ensureAudio();
    if (!c || !this.radioGain) return;
    const t = c.currentTime;
    const bar = Math.floor(this.step / 8) % 4;
    const beat = this.step % 8;
    this.step++;

    if (id === 'news') {
      // Subtle newsroom stinger pulse every 8 beats
      if (beat === 0) this.playNote(c, 523.25, t, 0.12, 'triangle', 0.08);
      if (beat === 1) this.playNote(c, 659.25, t, 0.14, 'triangle', 0.07);
      return;
    }

    const prog = id === 'synthwave' ? PROG_SYNTH : id === 'lofi' ? PROG_LOFI : PROG_JAZZ;
    const chord = prog[bar];

    // Warm chord pad on beat 0
    if (beat === 0) {
      const wave: OscillatorType = id === 'synthwave' ? 'sawtooth' : 'triangle';
      const dur = id === 'synthwave' ? 1.5 : 1.9;
      for (const freq of chord) {
        this.playNote(c, freq, t, dur, wave, id === 'synthwave' ? 0.045 : 0.055, id === 'synthwave' ? 900 : 1200);
      }
    }

    // Bass pulse
    if (id === 'synthwave' && (beat % 2 === 0)) {
      this.playNote(c, chord[0] * 0.5, t, 0.22, 'sawtooth', 0.11, 420);
    } else if (id === 'lofi' && (beat === 0 || beat === 5)) {
      this.playNote(c, chord[0] * 0.5, t, 0.45, 'sine', 0.13);
    } else if (id === 'jazz' && (beat % 2 === 0)) {
      const walk = chord[(beat / 2) % chord.length] * 0.5;
      this.playNote(c, walk, t, 0.28, 'triangle', 0.1);
    }

    // Lead/arp sparkle
    if (id === 'synthwave' && (beat === 2 || beat === 4 || beat === 6 || beat === 7)) {
      const n = chord[(beat + bar) % chord.length] * 2;
      this.playNote(c, n, t, 0.16, 'triangle', 0.06, 1800);
    } else if (id === 'lofi' && (beat === 3 || beat === 6)) {
      const n = chord[(beat + 1) % chord.length] * 2;
      this.playNote(c, n, t, 0.34, 'sine', 0.05);
    } else if (id === 'jazz' && (beat === 1 || beat === 4 || beat === 7)) {
      const n = chord[(beat + bar) % chord.length] * 2;
      this.playNote(c, n, t, 0.22, 'sine', 0.055);
    }
  }

  private playNote(
    c: AudioContext,
    freq: number,
    start: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    cutoff = 2400
  ): void {
    if (!this.radioGain) return;
    const o = c.createOscillator();
    const f = c.createBiquadFilter();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, start);
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff, start);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(f).connect(g).connect(this.radioGain);
    o.start(start);
    o.stop(start + dur + 0.04);
  }
}
