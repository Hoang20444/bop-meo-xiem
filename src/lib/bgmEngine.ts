"use client";

import { soundEngine } from "./soundEngine";

export type BgmTrackId = "sunny" | "musicbox" | "lofi";

export interface BgmTrackMeta {
  id: BgmTrackId;
  label: string;
  desc: string;
}

export const BGM_TRACKS: BgmTrackMeta[] = [
  { id: "sunny", label: "Nắng sớm", desc: "Kalimba & Marimba dịu nắng" },
  { id: "musicbox", label: "Hộp nhạc", desc: "Chuông sứ ru ngủ kiểu Ghibli" },
  { id: "lofi", label: "Trà chiều", desc: "Rhodes ấm & mưa nhẹ cửa sổ" },
];

const BGM_ENABLED_KEY = "bop-bgm-enabled";
const BGM_TRACK_KEY = "bop-bgm-track";
const BGM_VOLUME_KEY = "bop-bgm-volume";

const DEFAULT_VOLUME = 0.38;
const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD_SEC = 0.14;

/** Convert 0..1 slider to squared perceptual bus gain with gentle headroom under SFX */
function sliderToBusGain(slider01: number): number {
  const v = Math.max(0, Math.min(1, slider01));
  if (v <= 0.005) return 0.0001;
  return v * v * 0.56;
}

// Note helper (Hz)
const N = {
  F2: 87.31,
  G2: 98.0,
  A2: 110.0,
  Bb2: 116.54,
  B2: 123.47,
  C3: 130.81,
  D3: 146.83,
  E3: 164.81,
  F3: 174.61,
  G3: 196.0,
  A3: 220.0,
  Bb3: 233.08,
  B3: 246.94,
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  G4: 392.0,
  A4: 440.0,
  Bb4: 466.16,
  B4: 493.88,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  G5: 783.99,
  A5: 880.0,
  Bb5: 932.33,
  C6: 1046.5,
  D6: 1174.66,
} as const;

interface ChordBar {
  bass: number;
  chord: number[];
  melody: (number | null)[];
  melodyB?: (number | null)[];
}

// 1) Nắng sớm Kalimba — 92 BPM, 8 eighth-notes per bar (4/4)
const SUNNY_BARS: ChordBar[] = [
  {
    bass: N.C3,
    chord: [N.E4, N.G4, N.B4],
    melody: [N.E5, null, N.G5, N.A5, N.G5, null, N.E5, N.D5],
    melodyB: [N.G5, null, N.E5, N.G5, N.C6, null, N.A5, N.G5],
  },
  {
    bass: N.A2,
    chord: [N.C4, N.E4, N.G4],
    melody: [N.C5, null, N.E5, N.G5, N.E5, null, N.D5, N.C5],
    melodyB: [N.E5, null, N.C5, N.E5, N.G5, null, N.E5, null],
  },
  {
    bass: N.F2,
    chord: [N.A3, N.C4, N.E4],
    melody: [N.A4, null, N.C5, N.E5, N.G5, null, N.E5, N.C5],
    melodyB: [N.A5, null, N.G5, N.E5, N.C5, null, N.E5, N.A5],
  },
  {
    bass: N.G2,
    chord: [N.B3, N.D4, N.E4],
    melody: [N.D5, null, N.E5, N.G5, N.D5, null, null, N.B4],
    melodyB: [N.G5, null, N.E5, N.D5, N.B4, null, N.D5, null],
  },
  {
    bass: N.C3,
    chord: [N.E4, N.G4, N.B4],
    melody: [N.E5, null, N.G5, N.C6, N.B4, null, N.G5, N.E5],
  },
  {
    bass: N.E3,
    chord: [N.G3, N.B3, N.D4],
    melody: [N.B4, null, N.D5, N.G5, N.E5, null, N.D5, null],
  },
  {
    bass: N.F2,
    chord: [N.A3, N.C4, N.E4],
    melody: [N.A4, N.C5, N.E5, null, N.G5, null, N.E5, N.D5],
  },
  {
    bass: N.G2,
    chord: [N.C4, N.D4, N.A4],
    melody: [N.D5, null, N.E5, null, N.G5, null, null, null],
  },
];

// 2) Hộp nhạc mèo ngủ — 76 BPM, 6 eighth-notes per bar (3/4 waltz)
const MUSICBOX_BARS: ChordBar[] = [
  {
    bass: N.F3,
    chord: [N.A3, N.C4, N.E4],
    melody: [N.C5, null, N.F5, N.A5, N.G5, null],
    melodyB: [N.A5, null, N.G5, N.F5, N.E5, N.C5],
  },
  {
    bass: N.D3,
    chord: [N.F3, N.A3, N.C4],
    melody: [N.A5, null, N.F5, N.D5, null, N.F5],
    melodyB: [N.F5, null, N.A5, N.C6, null, N.A5],
  },
  {
    bass: N.Bb2,
    chord: [N.D4, N.F4, N.A4],
    melody: [N.G5, null, N.F5, N.D5, N.F5, null],
  },
  {
    bass: N.C3,
    chord: [N.F3, N.G3, N.D4],
    melody: [N.E5, null, N.G5, N.A5, null, null],
  },
  {
    bass: N.F3,
    chord: [N.A3, N.C4, N.E4],
    melody: [N.C6, null, N.A5, N.F5, N.G5, null],
  },
  {
    bass: N.A2,
    chord: [N.C4, N.E4, N.G4],
    melody: [N.A5, null, N.G5, N.E5, null, N.C5],
  },
  {
    bass: N.G2,
    chord: [N.Bb3, N.D4, N.F4],
    melody: [N.D5, null, N.F5, N.G5, N.F5, N.D5],
  },
  {
    bass: N.C3,
    chord: [N.Bb3, N.D4, N.F4],
    melody: [N.E5, null, null, N.C5, null, null],
  },
];

// 3) Trà chiều Lo-fi mưa nhẹ — 72 BPM, 8 eighth-notes per bar (4/4)
const LOFI_BARS: ChordBar[] = [
  {
    bass: N.F2,
    chord: [N.A3, N.C4, N.E4, N.G4],
    melody: [N.C5, null, null, N.E5, null, N.G5, null, null],
    melodyB: [N.E5, null, N.D5, N.C5, null, null, N.G4, null],
  },
  {
    bass: N.E3,
    chord: [N.G3, N.B3, N.D4, N.G4],
    melody: [N.B4, null, null, N.D5, null, null, N.G5, null],
  },
  {
    bass: N.D3,
    chord: [N.F3, N.A3, N.C4, N.E4],
    melody: [N.A4, null, N.C5, null, N.E5, null, N.D5, null],
  },
  {
    bass: N.G2,
    chord: [N.F3, N.A3, N.B3, N.E4],
    melody: [N.D5, null, null, N.B4, null, null, null, null],
  },
  {
    bass: N.C3,
    chord: [N.E3, N.G3, N.B3, N.D4],
    melody: [N.E5, null, null, N.G5, null, N.E5, null, null],
  },
  {
    bass: N.A2,
    chord: [N.G3, N.C4, N.D4, N.E4],
    melody: [N.C5, null, N.D5, null, N.E5, null, null, null],
  },
  {
    bass: N.D3,
    chord: [N.F3, N.A3, N.C4, N.E4],
    melody: [N.F5, null, N.E5, null, N.C5, null, N.A4, null],
  },
  {
    bass: N.G2,
    chord: [N.F3, N.G3, N.B3, N.D4],
    melody: [N.B4, null, null, null, N.G4, null, null, null],
  },
];

/**
 * Sample-accurate procedural acoustic BGM engine routed through SoundEngine's
 * dedicated Music -> MusicDuck -> Master bus (0 KB downloads, infinite cozy loops).
 */
class CozyBgmEngine {
  private enabled = true;
  private track: BgmTrackId = "sunny";
  private volume = DEFAULT_VOLUME;

  private running = false;
  private pausedForHidden = false;
  private schedulerId: number | null = null;
  private nextNoteTime = 0;
  private step = 0;
  private phraseCount = 0;

  private rainSrc: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private switchTimer: number | null = null;

  constructor() {
    if (typeof window !== "undefined") {
      try {
        const savedEnabled = window.localStorage.getItem(BGM_ENABLED_KEY);
        if (savedEnabled === "0") this.enabled = false;

        const savedTrack = window.localStorage.getItem(BGM_TRACK_KEY);
        if (
          savedTrack === "sunny" ||
          savedTrack === "musicbox" ||
          savedTrack === "lofi"
        ) {
          this.track = savedTrack;
        }

        const rawVol = window.localStorage.getItem(BGM_VOLUME_KEY);
        if (rawVol !== null) {
          const parsed = Number(rawVol);
          if (Number.isFinite(parsed)) {
            this.volume = Math.max(0, Math.min(1, parsed));
          }
        }
      } catch {
        // ignore storage errors
      }
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getTrack(): BgmTrackId {
    return this.track;
  }

  public getVolume(): number {
    return this.volume;
  }

  public startIfEnabled(): void {
    if (!this.enabled || this.pausedForHidden) return;
    if (this.running) {
      soundEngine.setMusicGain(sliderToBusGain(this.volume), 0.35);
      return;
    }
    const routing = soundEngine.getMusicRouting();
    if (!routing) return;
    if (routing.ctx.state === "suspended") {
      routing.ctx
        .resume()
        .then(() => {
          if (this.enabled && !this.pausedForHidden && !this.running) {
            this.startIfEnabled();
          }
        })
        .catch(() => {});
      return;
    }
    if (routing.ctx.state !== "running") return;

    this.running = true;
    this.step = 0;
    this.phraseCount = 0;
    this.nextNoteTime = routing.ctx.currentTime + 0.08;

    soundEngine.setMusicGain(sliderToBusGain(this.volume), 1.4);
    if (this.track === "lofi") {
      this.startRainBed();
    }

    if (this.schedulerId !== null) window.clearInterval(this.schedulerId);
    this.schedulerId = window.setInterval(() => this.tick(), LOOKAHEAD_MS);
  }

  public stop(fadeSec = 0.25): void {
    if (this.switchTimer !== null) {
      window.clearTimeout(this.switchTimer);
      this.switchTimer = null;
    }
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
    this.running = false;
    soundEngine.setMusicGain(0.0001, fadeSec);
    this.stopRainBed(fadeSec);
  }

  public pauseForHidden(): void {
    if (!this.running) return;
    this.pausedForHidden = true;
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
    this.running = false;
    soundEngine.setMusicGain(0.0001, 0.18);
    this.stopRainBed(0.18);
  }

  public resumeFromVisible(): void {
    this.pausedForHidden = false;
    if (this.enabled) {
      this.startIfEnabled();
    }
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    this.persist();
    if (next) {
      this.pausedForHidden = false;
      soundEngine.unlock();
      this.startIfEnabled();
    } else {
      this.stop(0.28);
    }
  }

  public setTrack(nextTrack: BgmTrackId): void {
    const changed = this.track !== nextTrack;
    this.track = nextTrack;
    this.enabled = true;
    this.pausedForHidden = false;
    this.persist();
    soundEngine.unlock();

    if (!this.running) {
      this.startIfEnabled();
      return;
    }
    if (!changed) return;

    if (this.switchTimer !== null) window.clearTimeout(this.switchTimer);
    soundEngine.setMusicGain(0.0001, 0.16);
    this.stopRainBed(0.16);

    this.switchTimer = window.setTimeout(() => {
      this.switchTimer = null;
      if (!this.enabled || this.pausedForHidden) return;
      const routing = soundEngine.getMusicRouting();
      if (!routing) return;
      this.step = 0;
      this.phraseCount = 0;
      this.nextNoteTime = routing.ctx.currentTime + 0.06;
      soundEngine.setMusicGain(sliderToBusGain(this.volume), 0.7);
      if (this.track === "lofi") {
        this.startRainBed();
      }
    }, 170);
  }

  public setVolume(slider01: number): void {
    this.volume = Math.max(0, Math.min(1, slider01));
    this.persist();
    if (this.running && this.enabled && !this.pausedForHidden) {
      soundEngine.setMusicGain(sliderToBusGain(this.volume), 0.06);
    }
  }

  private persist(): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(BGM_ENABLED_KEY, this.enabled ? "1" : "0");
      window.localStorage.setItem(BGM_TRACK_KEY, this.track);
      window.localStorage.setItem(BGM_VOLUME_KEY, String(this.volume));
    } catch {
      // ignore storage errors
    }
  }

  private startRainBed(): void {
    const routing = soundEngine.getMusicRouting();
    if (!routing || !routing.pinkNoiseBuffer || this.rainSrc) return;
    const { ctx, musicBus, pinkNoiseBuffer } = routing;

    const src = ctx.createBufferSource();
    src.buffer = pinkNoiseBuffer;
    src.loop = true;

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 880;
    bp.Q.value = 0.55;

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 2100;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.setTargetAtTime(0.036, ctx.currentTime, 0.35);

    src.connect(bp);
    bp.connect(lp);
    lp.connect(gain);
    gain.connect(musicBus);
    src.start(ctx.currentTime);

    this.rainSrc = src;
    this.rainGain = gain;
  }

  private stopRainBed(fadeSec = 0.2): void {
    const src = this.rainSrc;
    const gain = this.rainGain;
    this.rainSrc = null;
    this.rainGain = null;
    if (!src || !gain) return;
    const routing = soundEngine.getMusicRouting();
    if (!routing) {
      try {
        src.stop();
      } catch {
        // ignore
      }
      return;
    }
    const t = routing.ctx.currentTime;
    try {
      gain.gain.cancelScheduledValues(t);
      gain.gain.setTargetAtTime(0.0001, t, Math.max(0.03, fadeSec / 3));
      src.stop(t + fadeSec + 0.12);
    } catch {
      // ignore already stopped
    }
  }

  private tick(): void {
    if (!this.running || !this.enabled || this.pausedForHidden) return;
    const routing = soundEngine.getMusicRouting();
    if (!routing || routing.ctx.state !== "running") return;

    const { ctx, musicBus, pinkNoiseBuffer } = routing;
    if (this.nextNoteTime < ctx.currentTime - 0.1) {
      this.nextNoteTime = ctx.currentTime + 0.04;
    }

    while (this.nextNoteTime < ctx.currentTime + SCHEDULE_AHEAD_SEC) {
      this.scheduleStep(ctx, musicBus, pinkNoiseBuffer, this.nextNoteTime, this.step);
      const eighthSec = this.getEighthDuration();
      this.nextNoteTime += eighthSec;
      const stepsPerBar = this.track === "musicbox" ? 6 : 8;
      this.step += 1;
      if (this.step >= stepsPerBar * 8) {
        this.step = 0;
        this.phraseCount += 1;
      }
    }
  }

  private getEighthDuration(): number {
    const bpm = this.track === "sunny" ? 92 : this.track === "musicbox" ? 76 : 72;
    return 60 / bpm / 2;
  }

  private connectPanned(
    ctx: AudioContext,
    node: AudioNode,
    dest: AudioNode,
    pan: number,
  ): void {
    if (Math.abs(pan) > 0.01 && typeof ctx.createStereoPanner === "function") {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-0.7, Math.min(0.7, pan));
      node.connect(p);
      p.connect(dest);
      return;
    }
    node.connect(dest);
  }

  private playKalimba(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    peak: number,
    decay: number,
    pan: number,
  ): void {
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq * 1.01, time);
    osc.frequency.exponentialRampToValueAtTime(freq, time + 0.016);

    const over = ctx.createOscillator();
    over.type = "sine";
    over.frequency.setValueAtTime(freq * 2.01, time);
    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(0.0001, time);
    oGain.gain.linearRampToValueAtTime(peak * 0.25, time + 0.005);
    oGain.gain.exponentialRampToValueAtTime(0.0001, time + Math.min(0.18, decay * 0.45));

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(Math.min(4400, freq * 3.2), time);
    lp.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.2), time + decay * 0.8);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, time + decay);

    osc.connect(lp);
    over.connect(oGain);
    oGain.connect(lp);
    lp.connect(env);
    this.connectPanned(ctx, env, dest, pan);

    osc.start(time);
    over.start(time);
    osc.stop(time + decay + 0.04);
    over.stop(time + decay + 0.04);
  }

  private playMarimba(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    peak: number,
    decay: number,
    pan: number,
  ): void {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, time);

    const over = ctx.createOscillator();
    over.type = "sine";
    over.frequency.setValueAtTime(freq * 4, time);
    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(0.0001, time);
    oGain.gain.linearRampToValueAtTime(peak * 0.14, time + 0.003);
    oGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, time + decay);

    osc.connect(env);
    over.connect(oGain);
    oGain.connect(env);
    this.connectPanned(ctx, env, dest, pan);

    osc.start(time);
    over.start(time);
    osc.stop(time + decay + 0.04);
    over.stop(time + 0.06);
  }

  private playCelesta(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    peak: number,
    decay: number,
    pan: number,
  ): void {
    const f1 = ctx.createOscillator();
    f1.type = "sine";
    f1.frequency.setValueAtTime(freq, time);

    const f2 = ctx.createOscillator();
    f2.type = "sine";
    f2.frequency.setValueAtTime(freq * 2.0 + 0.8, time);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, time);
    g2.gain.linearRampToValueAtTime(peak * 0.22, time + 0.005);
    g2.gain.exponentialRampToValueAtTime(0.0001, time + decay * 0.65);

    const f3 = ctx.createOscillator();
    f3.type = "sine";
    f3.frequency.setValueAtTime(freq * 3.01, time);
    const g3 = ctx.createGain();
    g3.gain.setValueAtTime(0.0001, time);
    g3.gain.linearRampToValueAtTime(peak * 0.09, time + 0.004);
    g3.gain.exponentialRampToValueAtTime(0.0001, time + decay * 0.35);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.007);
    env.gain.exponentialRampToValueAtTime(0.0001, time + decay);

    f1.connect(env);
    f2.connect(g2);
    g2.connect(env);
    f3.connect(g3);
    g3.connect(env);
    this.connectPanned(ctx, env, dest, pan);

    f1.start(time);
    f2.start(time);
    f3.start(time);
    f1.stop(time + decay + 0.04);
    f2.stop(time + decay + 0.04);
    f3.stop(time + decay + 0.04);
  }

  private playRhodesChord(
    ctx: AudioContext,
    dest: AudioNode,
    notes: number[],
    time: number,
    peak: number,
    duration: number,
  ): void {
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(1450, time);
    lp.frequency.exponentialRampToValueAtTime(520, time + duration);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.045);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    lp.connect(env);
    env.connect(dest);

    notes.forEach((f, idx) => {
      const o1 = ctx.createOscillator();
      o1.type = "sine";
      o1.frequency.setValueAtTime(f * (idx % 2 === 0 ? 1.001 : 0.999), time);
      const o2 = ctx.createOscillator();
      o2.type = "triangle";
      o2.frequency.setValueAtTime(f, time);
      const g2 = ctx.createGain();
      g2.gain.value = 0.24;

      o1.connect(lp);
      o2.connect(g2);
      g2.connect(lp);
      o1.start(time + idx * 0.014);
      o2.start(time + idx * 0.014);
      o1.stop(time + duration + 0.05);
      o2.stop(time + duration + 0.05);
    });
  }

  private playFeltBass(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    peak: number,
    decay: number,
  ): void {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, time);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.022);
    env.gain.exponentialRampToValueAtTime(0.0001, time + decay);

    osc.connect(env);
    env.connect(dest);
    osc.start(time);
    osc.stop(time + decay + 0.04);
  }

  private playBrushShaker(
    ctx: AudioContext,
    dest: AudioNode,
    pinkBuf: AudioBuffer | null,
    time: number,
    peak: number,
  ): void {
    if (!pinkBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = pinkBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 2800;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.065);
    src.connect(hp);
    hp.connect(env);
    env.connect(dest);
    src.start(time);
    src.stop(time + 0.08);
  }

  private scheduleStep(
    ctx: AudioContext,
    dest: AudioNode,
    pinkBuf: AudioBuffer | null,
    time: number,
    step: number,
  ): void {
    const useVarB = this.phraseCount % 2 === 1;

    if (this.track === "sunny") {
      const barIdx = Math.floor(step / 8);
      const beat = step % 8;
      const bar = SUNNY_BARS[barIdx];
      const melList = useVarB && bar.melodyB ? bar.melodyB : bar.melody;
      const mel = melList[beat];

      if (beat === 0 || beat === 4) {
        this.playFeltBass(ctx, dest, bar.bass, time, 0.22, 0.72);
      }
      if (beat % 2 === 0) {
        const chNote = bar.chord[(beat / 2) % bar.chord.length];
        this.playMarimba(ctx, dest, chNote, time, 0.11, 0.36, beat === 2 ? 0.22 : -0.22);
      }
      if (mel) {
        const pan = ((beat % 4) - 1.5) * 0.18;
        this.playKalimba(ctx, dest, mel, time, 0.24, 0.62, pan);
      }
      return;
    }

    if (this.track === "musicbox") {
      const barIdx = Math.floor(step / 6);
      const beat = step % 6;
      const bar = MUSICBOX_BARS[barIdx];
      const melList = useVarB && bar.melodyB ? bar.melodyB : bar.melody;
      const mel = melList[beat];

      if (beat === 0) {
        this.playRhodesChord(ctx, dest, [bar.bass, ...bar.chord], time, 0.095, 2.25);
      }
      if (mel) {
        const pan = Math.sin(step * 0.7) * 0.32;
        this.playCelesta(ctx, dest, mel, time, 0.18, 1.45, pan);
      }
      return;
    }

    // lofi: 72 BPM warm Rhodes + felt sub-bass + soft brushed shaker
    const barIdx = Math.floor(step / 8);
    const beat = step % 8;
    const bar = LOFI_BARS[barIdx];
    const melList = useVarB && bar.melodyB ? bar.melodyB : bar.melody;
    const mel = melList[beat];

    if (beat === 0) {
      this.playRhodesChord(ctx, dest, bar.chord, time, 0.19, 3.0);
      this.playFeltBass(ctx, dest, bar.bass, time, 0.25, 1.8);
    } else if (beat === 4) {
      this.playFeltBass(ctx, dest, bar.bass * 1.5, time, 0.14, 1.2);
    }
    if (beat === 2 || beat === 6) {
      this.playBrushShaker(ctx, dest, pinkBuf, time, 0.075);
    }
    if (mel) {
      const pan = ((beat % 3) - 1) * 0.2;
      this.playKalimba(ctx, dest, mel, time, 0.14, 0.9, pan);
    }
  }
}

export const bgmEngine = new CozyBgmEngine();
