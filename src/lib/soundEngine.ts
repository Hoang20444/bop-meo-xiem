"use client";

import type { KnockKind } from "./types";

const MUTE_STORAGE_KEY = "bop-sound-muted";
const KEY_SFX_STORAGE_KEY = "bop-key-sfx-enabled";

// Major Pentatonic (C5–C6): zero semitones so rapid UI interactions never clash
const PENTATONIC_C5 = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5] as const;

/**
 * Cozy, tactile Web Audio acoustic engine tuned for headphones & mobile speakers.
 * Research-backed design:
 *  - Highpass (95 Hz) clears phone-speaker mud
 *  - Gentle tanh soft-clip WaveShaper (4x oversample) adds analog warmth & clarity
 *  - Lowpass (7.8 kHz) trims brittle highs to prevent listener fatigue
 *  - Warm studio convolver reverb + stereo panning for lively spatial feel
 *  - Paul Kellet pink noise + inharmonic wood/brass/kalimba partials
 *  - Sweeping dual-formant kitten meow + breathing-modulated 25 Hz purr
 */
class SketchbookSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private musicDuckBus: GainNode | null = null;
  private musicReverbSend: GainNode | null = null;
  private duckRecoverTimer: number | null = null;
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private keySfxEnabled = true;
  private activeVoices = 0;
  private readonly maxVoices = 26;
  private scheduledTimers: number[] = [];
  private lastMeowVariant = -1;

  constructor() {
    if (typeof window !== "undefined") {
      try {
        this.muted = window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
        this.keySfxEnabled = window.localStorage.getItem(KEY_SFX_STORAGE_KEY) !== "0";
      } catch {
        this.muted = false;
        this.keySfxEnabled = true;
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public isKeySfxEnabled(): boolean {
    return this.keySfxEnabled;
  }

  public setMuted(next: boolean): void {
    this.muted = next;
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(MUTE_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore storage restrictions
      }
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        next ? 0.0001 : 0.88,
        this.ctx.currentTime,
        0.02,
      );
    }
  }

  public setKeySfxEnabled(next: boolean): void {
    this.keySfxEnabled = next;
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(KEY_SFX_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore storage restrictions
      }
    }
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
  }

  public getMusicRouting(): {
    ctx: AudioContext;
    musicBus: GainNode;
    pinkNoiseBuffer: AudioBuffer | null;
  } | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.musicBus) return null;
    return { ctx, musicBus: this.musicBus, pinkNoiseBuffer: this.pinkNoiseBuffer };
  }

  public setMusicGain(linearGain: number, rampSec = 0.08): void {
    if (!this.ctx || !this.musicBus) return;
    const t = this.ctx.currentTime;
    const target = Math.max(0.0001, linearGain);
    this.musicBus.gain.cancelScheduledValues(t);
    this.musicBus.gain.setTargetAtTime(target, t, Math.max(0.015, rampSec / 3));
  }

  /** Smoothly dips music ~-5.5 dB under prominent cat/knock SFX without altering user slider */
  public duckMusic(holdMs = 520): void {
    if (!this.ctx || !this.musicDuckBus || this.muted) return;
    const t = this.ctx.currentTime;
    this.musicDuckBus.gain.cancelScheduledValues(t);
    this.musicDuckBus.gain.setTargetAtTime(0.53, t, 0.035);
    if (this.duckRecoverTimer !== null) {
      window.clearTimeout(this.duckRecoverTimer);
    }
    this.duckRecoverTimer = window.setTimeout(() => {
      this.duckRecoverTimer = null;
      if (!this.ctx || !this.musicDuckBus) return;
      const now = this.ctx.currentTime;
      this.musicDuckBus.gain.cancelScheduledValues(now);
      this.musicDuckBus.gain.setTargetAtTime(1.0, now, 0.16);
    }, holdMs);
  }

  private makeSoftClipCurve(drive = 1.45): Float32Array<ArrayBuffer> {
    const n = 2048;
    const buffer = new ArrayBuffer(n * 4);
    const curve = new Float32Array(buffer);
    const norm = Math.tanh(drive);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / (n - 1) - 1;
      curve[i] = Math.tanh(x * drive) / norm;
    }
    return curve;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;

      const ctx = new AudioCtx();

      // Mobile-clarity + anti-fatigue warmth bus:
      // Highpass(95 Hz) -> WaveShaper(tanh 4x) -> Lowpass(7.8 kHz) -> Compressor -> MasterGain
      const highpass = ctx.createBiquadFilter();
      highpass.type = "highpass";
      highpass.frequency.value = 95;
      highpass.Q.value = 0.707;

      const softClip = ctx.createWaveShaper();
      softClip.curve = this.makeSoftClipCurve(1.42);
      softClip.oversample = "4x";

      const warmthLp = ctx.createBiquadFilter();
      warmthLp.type = "lowpass";
      warmthLp.frequency.value = 7800;
      warmthLp.Q.value = 0.7;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.knee.value = 18;
      compressor.ratio.value = 5.0;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.14;

      const masterGain = ctx.createGain();
      masterGain.gain.value = this.muted ? 0.0001 : 0.88;

      const dryGain = ctx.createGain();
      dryGain.gain.value = 0.94;

      const convolver = ctx.createConvolver();
      convolver.buffer = this.createRoomImpulse(ctx, 0.78);

      const reverbSend = ctx.createGain();
      reverbSend.gain.value = 0.22;

      const musicBus = ctx.createGain();
      musicBus.gain.value = 0.0001;

      const musicDuckBus = ctx.createGain();
      musicDuckBus.gain.value = 1.0;

      const musicReverbSend = ctx.createGain();
      musicReverbSend.gain.value = 0.26;

      dryGain.connect(highpass);
      reverbSend.connect(convolver);
      musicBus.connect(musicDuckBus);
      musicDuckBus.connect(highpass);
      musicDuckBus.connect(musicReverbSend);
      musicReverbSend.connect(convolver);
      convolver.connect(highpass);
      highpass.connect(softClip);
      softClip.connect(warmthLp);
      warmthLp.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      this.ctx = ctx;
      this.dryGain = dryGain;
      this.reverbSend = reverbSend;
      this.musicBus = musicBus;
      this.musicDuckBus = musicDuckBus;
      this.musicReverbSend = musicReverbSend;
      this.masterGain = masterGain;
      this.whiteNoiseBuffer = this.createWhiteNoiseBuffer(ctx, 1.0);
      this.pinkNoiseBuffer = this.createPinkNoiseBuffer(ctx, 1.2);
    }

    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createWhiteNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  /** Paul Kellet 7-stage 1/f pink noise filter for warm wood, paper & breath textures */
  private createPinkNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  /** Soft sunlit studio room impulse response (0.78s exponential decay + gentle LP) */
  private createRoomImpulse(ctx: AudioContext, durationSec: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = Math.pow(1 - t, 3.0) * Math.min(1, i / 110);
        lp = lp * 0.72 + (Math.random() * 2 - 1) * 0.28;
        data[i] = lp * env;
      }
    }
    return buffer;
  }

  private canSpawnVoice(): boolean {
    return this.activeVoices < this.maxVoices && !this.muted;
  }

  private trackVoice(durationSec: number): void {
    this.activeVoices += 1;
    window.setTimeout(
      () => {
        this.activeVoices = Math.max(0, this.activeVoices - 1);
      },
      Math.ceil(durationSec * 1000) + 45,
    );
  }

  private humanize(baseFreq: number, cents = 20): number {
    const offset = (Math.random() * 2 - 1) * cents;
    return baseFreq * Math.pow(2, offset / 1200);
  }

  private connectOutput(node: AudioNode, sendAmount = 0.22, pan = 0): void {
    if (!this.dryGain || !this.reverbSend || !this.ctx) return;
    let out: AudioNode = node;
    if (Math.abs(pan) > 0.01 && typeof this.ctx.createStereoPanner === "function") {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.8, Math.min(0.8, pan));
      node.connect(panner);
      out = panner;
    }
    out.connect(this.dryGain);
    if (sendAmount > 0) {
      const send = this.ctx.createGain();
      send.gain.value = sendAmount;
      out.connect(send);
      send.connect(this.reverbSend);
    }
  }

  /** Helper: warm kalimba tine pluck (triangle + subtle 2.01x overtone + closing LPF) */
  private triggerKalimbaNote(
    freq: number,
    startTime: number,
    peakGain: number,
    decaySec: number,
    pan = 0,
    sendAmount = 0.34,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const f = this.humanize(freq, 8);

    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(f * 1.015, startTime);
    osc.frequency.exponentialRampToValueAtTime(f, startTime + 0.018);

    const over = ctx.createOscillator();
    over.type = "sine";
    over.frequency.setValueAtTime(f * 2.01, startTime);

    const overGain = ctx.createGain();
    overGain.gain.setValueAtTime(0.0001, startTime);
    overGain.gain.linearRampToValueAtTime(peakGain * 0.28, startTime + 0.004);
    overGain.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.min(0.16, decaySec * 0.45));

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(Math.min(5200, f * 3.8), startTime);
    lp.frequency.exponentialRampToValueAtTime(Math.max(420, f * 1.25), startTime + decaySec * 0.8);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);

    osc.connect(lp);
    over.connect(overGain);
    overGain.connect(lp);
    lp.connect(env);
    this.connectOutput(env, sendAmount, pan);

    osc.start(startTime);
    over.start(startTime);
    osc.stop(startTime + decaySec + 0.03);
    over.stop(startTime + Math.min(0.2, decaySec * 0.5) + 0.03);
  }

  /** Helper: short filtered noise burst for wood clicks, felt taps, and breath */
  private triggerNoiseBurst(
    startTime: number,
    durationSec: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number | null,
    Q: number,
    peakGain: number,
    usePink = true,
    sendAmount = 0.14,
    pan = 0,
  ): void {
    const ctx = this.ctx;
    const buf = usePink ? this.pinkNoiseBuffer : this.whiteNoiseBuffer;
    if (!ctx || !buf) return;

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = Q;
    filter.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd !== null) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(60, freqEnd), startTime + durationSec);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.008, durationSec * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    src.connect(filter);
    filter.connect(gain);
    this.connectOutput(gain, sendAmount, pan);

    src.start(startTime);
    src.stop(startTime + durationSec + 0.02);
  }

  /** Creamy PBT mechanical-keyboard "thock" panned left/right for Bongo Cat typing! */
  public playKeyThock(side: "left" | "right" | "both"): void {
    if (!this.keySfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.canSpawnVoice()) return;
    const t = ctx.currentTime;
    this.trackVoice(0.09);

    const pan = side === "left" ? -0.34 : side === "right" ? 0.34 : 0;
    const basePitch = side === "left" ? 196 : side === "right" ? 236 : 180;
    const f = this.humanize(basePitch, 22);

    // Warm maple bottom-out thock
    const thock = ctx.createOscillator();
    const tGain = ctx.createGain();
    thock.type = "sine";
    thock.frequency.setValueAtTime(f * 1.55, t);
    thock.frequency.exponentialRampToValueAtTime(f * 0.72, t + 0.038);

    tGain.gain.setValueAtTime(0.0001, t);
    tGain.gain.linearRampToValueAtTime(side === "both" ? 0.26 : 0.16, t + 0.003);
    tGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.062);

    thock.connect(tGain);
    this.connectOutput(tGain, 0.14, pan);
    thock.start(t);
    thock.stop(t + 0.075);

    // Crisp pink-noise PBT keycap snap
    this.triggerNoiseBurst(
      t,
      0.024,
      "bandpass",
      side === "left" ? 1680 : 1920,
      1100,
      2.6,
      side === "both" ? 0.22 : 0.14,
      true,
      0.09,
      pan,
    );
  }

  /** Cozy Animal Crossing soft cushion / wooden tap for buttons */
  public playButtonClick(down: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canSpawnVoice()) return;
    const t = ctx.currentTime;
    this.trackVoice(0.07);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    const fStart = this.humanize(down ? 210 : 290, 18);
    osc.frequency.setValueAtTime(fStart, t);
    osc.frequency.exponentialRampToValueAtTime(down ? 115 : 390, t + (down ? 0.038 : 0.042));

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(down ? 1400 : 1900, t);
    lp.frequency.exponentialRampToValueAtTime(600, t + 0.045);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(down ? 0.16 : 0.11, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + (down ? 0.05 : 0.055));

    osc.connect(lp);
    lp.connect(gain);
    this.connectOutput(gain, 0.12);
    osc.start(t);
    osc.stop(t + 0.065);

    // Muted pink-noise felt tap for tactile physical feel
    this.triggerNoiseBurst(
      t,
      0.02,
      "bandpass",
      down ? 980 : 1480,
      null,
      1.8,
      down ? 0.09 : 0.06,
      true,
      0.08,
    );
  }

  /** Rising Major Pentatonic marimba pluck while holding down the giant BoopButton */
  public playChargeTick(progress: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canSpawnVoice()) return;
    const t = ctx.currentTime;
    const clamped = Math.max(0, Math.min(1, progress));
    const idx = Math.min(
      PENTATONIC_C5.length - 1,
      Math.floor(clamped * PENTATONIC_C5.length),
    );
    const baseFreq = this.humanize(PENTATONIC_C5[idx], 10);
    this.trackVoice(0.16);

    const fund = ctx.createOscillator();
    fund.type = "sine";
    fund.frequency.setValueAtTime(baseFreq * 1.03, t);
    fund.frequency.exponentialRampToValueAtTime(baseFreq, t + 0.016);

    // Classic marimba 3.98x wood-bar overtone, short decay
    const over = ctx.createOscillator();
    over.type = "sine";
    over.frequency.setValueAtTime(baseFreq * 3.98, t);
    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(0.0001, t);
    oGain.gain.linearRampToValueAtTime(0.028 + clamped * 0.02, t + 0.003);
    oGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.032);

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(2600, t);
    lp.frequency.exponentialRampToValueAtTime(850, t + 0.11);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.09 + clamped * 0.07, t + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.125);

    fund.connect(lp);
    over.connect(oGain);
    oGain.connect(lp);
    lp.connect(env);
    this.connectOutput(env, 0.24);

    fund.start(t);
    over.start(t);
    fund.stop(t + 0.14);
    over.stop(t + 0.045);
  }

  /** Tactile wooden stamp click + short musical hint tailored to each KnockKind */
  public playStampSelect(kind: KnockKind, index: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canSpawnVoice()) return;
    const t = ctx.currentTime;
    const note = PENTATONIC_C5[Math.max(0, Math.min(3, index))];
    const pan = (index - 1.5) * 0.18;
    this.trackVoice(0.16);

    // Subtle wooden stamp seat-click
    this.triggerNoiseBurst(t, 0.022, "bandpass", 1180, 620, 2.2, 0.11, true, 0.08, pan);

    if (kind === "knock") {
      // Tiny hollow wood tap
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(note * 0.72, t);
      osc.frequency.exponentialRampToValueAtTime(note * 0.52, t + 0.042);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
      osc.connect(gain);
      this.connectOutput(gain, 0.18, pan);
      osc.start(t);
      osc.stop(t + 0.09);
    } else if (kind === "meow") {
      // Tiny cute soft chirp hint
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(note * 1.05, t);
      osc.frequency.exponentialRampToValueAtTime(note * 1.42, t + 0.055);
      osc.frequency.exponentialRampToValueAtTime(note * 1.2, t + 0.095);
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 2100;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.105);
      osc.connect(lp);
      lp.connect(gain);
      this.connectOutput(gain, 0.24, pan);
      osc.start(t);
      osc.stop(t + 0.12);
    } else if (kind === "pat") {
      // Elastic tiny bubble blip
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(note * 0.48, t);
      osc.frequency.exponentialRampToValueAtTime(note * 1.02, t + 0.045);
      osc.frequency.exponentialRampToValueAtTime(note * 0.72, t + 0.085);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);
      osc.connect(gain);
      this.connectOutput(gain, 0.2, pan);
      osc.start(t);
      osc.stop(t + 0.11);
    } else {
      // Delicate ceramic kalimba ping
      this.triggerKalimbaNote(note * 1.25, t, 0.1, 0.15, pan, 0.34);
    }
  }

  /** Clean wooden toggle switch */
  public playToggle(on: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canSpawnVoice()) return;
    const t = ctx.currentTime;
    this.trackVoice(0.09);

    const osc = ctx.createOscillator();
    osc.type = "triangle";
    const gain = ctx.createGain();
    if (on) {
      osc.frequency.setValueAtTime(this.humanize(392, 12), t);
      osc.frequency.exponentialRampToValueAtTime(this.humanize(523.25, 12), t + 0.032);
    } else {
      osc.frequency.setValueAtTime(this.humanize(440, 12), t);
      osc.frequency.exponentialRampToValueAtTime(this.humanize(310, 12), t + 0.035);
    }

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1950;

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.13, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + (on ? 0.068 : 0.06));

    osc.connect(lp);
    lp.connect(gain);
    this.connectOutput(gain, 0.16);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  /** Tactile sketchbook/diary page flip rustle */
  public playPaperFlip(opening: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canSpawnVoice()) return;
    const t = ctx.currentTime;
    const dur = opening ? 0.11 : 0.085;
    this.trackVoice(dur + 0.04);

    this.triggerNoiseBurst(
      t,
      dur,
      "bandpass",
      opening ? 1350 : 2400,
      opening ? 2600 : 1150,
      1.5,
      opening ? 0.18 : 0.13,
      true,
      0.14,
    );

    // Whisper-soft low wooden book settle
    const thump = ctx.createOscillator();
    thump.type = "sine";
    thump.frequency.setValueAtTime(opening ? 160 : 135, t + dur * 0.35);
    thump.frequency.exponentialRampToValueAtTime(92, t + dur);
    const tGain = ctx.createGain();
    tGain.gain.setValueAtTime(0.0001, t + dur * 0.35);
    tGain.gain.linearRampToValueAtTime(0.065, t + dur * 0.45);
    tGain.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.02);
    thump.connect(tGain);
    this.connectOutput(tGain, 0.08);
    thump.start(t + dur * 0.35);
    thump.stop(t + dur + 0.03);
  }

  /** Warm two-note pentatonic kalimba chime (C5 -> G5) for save/copy/subscribe success */
  public playSuccessChime(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canSpawnVoice()) return;
    this.duckMusic(420);
    const t = ctx.currentTime;
    this.trackVoice(0.45);
    this.triggerKalimbaNote(PENTATONIC_C5[0], t, 0.13, 0.34, -0.1, 0.36);
    this.triggerKalimbaNote(PENTATONIC_C5[3], t + 0.075, 0.15, 0.38, 0.12, 0.4);
  }

  /** Hollow maple woodblock door knock ("Cốc cốc") with inharmonic 2.15x overtone */
  public playKnock(intensity = 0.42): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canSpawnVoice()) return;
    const level = Math.max(0.2, Math.min(1, intensity));
    const hits = level >= 0.72 ? [0, 0.105] : [0];

    hits.forEach((delay, idx) => {
      const t = ctx.currentTime + delay;
      const gainScale = idx === 0 ? 1 : 0.85;
      // Second knock is +2 semitones brighter for joyful musical feel
      const semiBoost = idx === 1 ? Math.pow(2, 2 / 12) : 1;
      const f0 = this.humanize((295 + level * 48) * semiBoost, 20);
      this.trackVoice(0.18 + delay);

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(2600, t);
      lp.frequency.exponentialRampToValueAtTime(780, t + 0.09);

      const bodyOsc = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      bodyOsc.type = "sine";
      bodyOsc.frequency.setValueAtTime(f0 * 1.45, t);
      bodyOsc.frequency.exponentialRampToValueAtTime(f0, t + 0.022);

      bodyGain.gain.setValueAtTime(0.0001, t);
      bodyGain.gain.linearRampToValueAtTime(0.36 * level * gainScale, t + 0.003);
      bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.115);

      // Inharmonic wooden partial (2.15x) with crisp short decay
      const woodOver = ctx.createOscillator();
      const overGain = ctx.createGain();
      woodOver.type = "triangle";
      woodOver.frequency.setValueAtTime(f0 * 2.15, t);
      overGain.gain.setValueAtTime(0.0001, t);
      overGain.gain.linearRampToValueAtTime(0.14 * level * gainScale, t + 0.002);
      overGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.034);

      bodyOsc.connect(bodyGain);
      bodyGain.connect(lp);
      woodOver.connect(overGain);
      overGain.connect(lp);
      this.connectOutput(lp, 0.3, idx === 0 ? -0.06 : 0.08);

      bodyOsc.start(t);
      woodOver.start(t);
      bodyOsc.stop(t + 0.135);
      woodOver.stop(t + 0.05);

      // Short pink-noise knuckle tap
      this.triggerNoiseBurst(
        t,
        0.024,
        "bandpass",
        950 + level * 260,
        null,
        2.5,
        0.24 * level * gainScale,
        true,
        0.18,
      );
    });
  }

  /** Warm, velvety dual-formant kitten syllable synthesizer (gentle, never shrill) */
  private synthesizeMeowSyllable(
    startTime: number,
    dur: number,
    level: number,
    pitches: [number, number, number],
    peakAt: number,
    f1Sweep: [number, number, number],
    f2Sweep: [number, number, number],
    options: {
      vibratoHz?: number;
      vibratoDepth?: number;
      trillHz?: number;
      trillEndFrac?: number;
      breathLevel?: number;
      pan?: number;
      gainScale?: number;
    } = {},
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.pinkNoiseBuffer) return;
    this.trackVoice(dur + 0.12);

    const t = startTime;
    const [pStart, pPeak, pEnd] = pitches.map((f) => this.humanize(f, 20)) as [
      number,
      number,
      number,
    ];
    const peakT = t + dur * peakAt;
    const endT = t + dur * 0.96;

    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const oscRich = ctx.createOscillator();
    osc.type = "triangle";
    osc2.type = "sine";
    oscRich.type = "sawtooth";

    const schedulePitch = (param: AudioParam) => {
      param.setValueAtTime(pStart, t);
      param.exponentialRampToValueAtTime(pPeak, peakT);
      param.exponentialRampToValueAtTime(pEnd, endT);
    };
    schedulePitch(osc.frequency);
    schedulePitch(osc2.frequency);
    schedulePitch(oscRich.frequency);

    // Pre-soften the subtle sawtooth layer so zero metallic buzz reaches the ear
    const richLp = ctx.createBiquadFilter();
    richLp.type = "lowpass";
    richLp.frequency.value = 1500;
    const richGain = ctx.createGain();
    richGain.gain.value = 0.22;

    // Gentle biological pitch vibrato
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = options.vibratoHz ?? 7.2;
    lfoGain.gain.value = options.vibratoDepth ?? 5.5;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    lfoGain.connect(oscRich.frequency);

    // Wider, gentler vowel formants (no whistling 2.5–3 kHz spike)
    const f1 = ctx.createBiquadFilter();
    f1.type = "bandpass";
    f1.Q.value = 2.4;
    f1.frequency.setValueAtTime(f1Sweep[0], t);
    f1.frequency.exponentialRampToValueAtTime(f1Sweep[1], t + dur * 0.36);
    f1.frequency.exponentialRampToValueAtTime(f1Sweep[2], t + dur);

    const f2 = ctx.createBiquadFilter();
    f2.type = "bandpass";
    f2.Q.value = 2.6;
    f2.frequency.setValueAtTime(f2Sweep[0], t);
    f2.frequency.exponentialRampToValueAtTime(f2Sweep[1], t + dur * 0.4);
    f2.frequency.exponentialRampToValueAtTime(f2Sweep[2], t + dur);

    // Warm master syllable lowpass sweep
    const soften = ctx.createBiquadFilter();
    soften.type = "lowpass";
    soften.Q.value = 0.65;
    soften.frequency.setValueAtTime(1950, t);
    soften.frequency.exponentialRampToValueAtTime(1250, t + dur);

    // Softer pink-noise breathiness
    const breath = ctx.createBufferSource();
    breath.buffer = this.pinkNoiseBuffer;
    const bFilter = ctx.createBiquadFilter();
    bFilter.type = "bandpass";
    bFilter.frequency.value = 1200;
    bFilter.Q.value = 1.2;
    const bGain = ctx.createGain();
    bGain.gain.value = options.breathLevel ?? 0.085;

    const scale = options.gainScale ?? 1.0;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(
      (0.2 + level * 0.08) * scale,
      t + Math.min(0.048, dur * 0.24),
    );
    env.gain.setValueAtTime((0.16 + level * 0.06) * scale, t + dur * 0.56);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const g1 = ctx.createGain();
    g1.gain.value = 0.58;
    const g2 = ctx.createGain();
    g2.gain.value = 0.2;
    const gFund = ctx.createGain();
    gFund.gain.value = 0.48;

    oscRich.connect(richLp);
    richLp.connect(richGain);
    osc.connect(f1);
    osc.connect(f2);
    richGain.connect(f1);
    richGain.connect(f2);
    osc2.connect(gFund);
    f1.connect(g1);
    f2.connect(g2);
    g1.connect(soften);
    g2.connect(soften);
    gFund.connect(soften);
    breath.connect(bFilter);
    bFilter.connect(bGain);
    bGain.connect(soften);

    // Optional soft rolled opening trill (plush "prr-méo~")
    let outNode: AudioNode = env;
    let trillLfo: OscillatorNode | null = null;
    if (options.trillHz && options.trillHz > 0) {
      const trillEnd = t + dur * (options.trillEndFrac ?? 0.42);
      const trillAmp = ctx.createGain();
      trillAmp.gain.value = 0.8;
      trillLfo = ctx.createOscillator();
      trillLfo.type = "sine";
      trillLfo.frequency.value = options.trillHz;
      const trillDepth = ctx.createGain();
      trillDepth.gain.setValueAtTime(0.3, t);
      trillDepth.gain.linearRampToValueAtTime(0.0001, trillEnd);
      const trillFm = ctx.createGain();
      trillFm.gain.setValueAtTime(18, t);
      trillFm.gain.linearRampToValueAtTime(0.0001, trillEnd);
      trillLfo.connect(trillDepth);
      trillDepth.connect(trillAmp.gain);
      trillLfo.connect(trillFm);
      trillFm.connect(osc.frequency);
      trillFm.connect(osc2.frequency);
      trillFm.connect(oscRich.frequency);
      soften.connect(env);
      env.connect(trillAmp);
      outNode = trillAmp;
    } else {
      soften.connect(env);
    }

    this.connectOutput(outNode, 0.34, options.pan ?? 0);

    lfo.start(t);
    osc.start(t);
    osc2.start(t);
    oscRich.start(t);
    breath.start(t);
    trillLfo?.start(t);

    const stopAt = t + dur + 0.04;
    lfo.stop(stopAt);
    osc.stop(stopAt);
    osc2.stop(stopAt);
    oscRich.stop(stopAt);
    breath.stop(stopAt);
    trillLfo?.stop(stopAt);
  }

  /** Varied collection of 6 soft, cozy kitten vocalizations (never repeats back-to-back) */
  public playMeow(intensity = 0.45): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canSpawnVoice() || !this.pinkNoiseBuffer) return;
    const level = Math.max(0.2, Math.min(1, intensity));
    const t = ctx.currentTime;
    const pan = (Math.random() * 2 - 1) * 0.12;

    const pool = level >= 0.72 ? [5, 4, 2] : [0, 1, 2, 3, 4, 5];
    const choices = pool.filter((v) => v !== this.lastMeowVariant);
    const variant = choices[Math.floor(Math.random() * choices.length)] ?? 0;
    this.lastMeowVariant = variant;

    switch (variant) {
      case 0:
        // Classic soft "Méo~"
        this.synthesizeMeowSyllable(
          t,
          0.35 + level * 0.07,
          level,
          [430, 555 + level * 32, 385],
          0.36,
          [680, 960, 560],
          [1750, 1520, 1120],
          { vibratoHz: 7.0, vibratoDepth: 5.5, pan },
        );
        break;
      case 1:
        // Gentle curious "Méo?~" (soft rising question)
        this.synthesizeMeowSyllable(
          t,
          0.3 + level * 0.05,
          level,
          [390, 375, 595 + level * 35],
          0.28,
          [600, 780, 980],
          [1420, 1650, 1850],
          { vibratoHz: 6.8, vibratoDepth: 4.5, breathLevel: 0.08, pan },
        );
        break;
      case 2:
        // Plush greeting "Prr-méo~" (soft 26 Hz trill into warm meow)
        this.synthesizeMeowSyllable(
          t,
          0.39 + level * 0.06,
          level,
          [365, 530 + level * 30, 415],
          0.52,
          [580, 920, 640],
          [1350, 1720, 1280],
          {
            trillHz: 26,
            trillEndFrac: 0.42,
            vibratoHz: 7.5,
            vibratoDepth: 5,
            breathLevel: 0.095,
            pan,
          },
        );
        break;
      case 3:
        // Tiny soft baby "Mew~"
        this.synthesizeMeowSyllable(
          t,
          0.2 + level * 0.04,
          level,
          [515, 635 + level * 30, 535],
          0.38,
          [760, 1020, 820],
          [1820, 1900, 1550],
          { vibratoHz: 7.8, vibratoDepth: 4.5, breathLevel: 0.09, gainScale: 0.86, pan },
        );
        break;
      case 4:
        // Gentle double "Méo méo~"
        this.synthesizeMeowSyllable(
          t,
          0.145,
          level,
          [455, 565, 480],
          0.42,
          [680, 960, 720],
          [1700, 1580, 1340],
          { vibratoHz: 7.2, vibratoDepth: 4.5, gainScale: 0.85, pan: pan - 0.08 },
        );
        this.synthesizeMeowSyllable(
          t + 0.21,
          0.26 + level * 0.06,
          level,
          [410, 530 + level * 28, 370],
          0.36,
          [640, 920, 540],
          [1680, 1480, 1100],
          { vibratoHz: 6.5, vibratoDepth: 6, pan: pan + 0.08 },
        );
        break;
      case 5:
      default:
        // Soft sleepy long "Meoooow~"
        this.synthesizeMeowSyllable(
          t,
          0.5 + level * 0.1,
          level,
          [395, 565 + level * 35, 355],
          0.34,
          [640, 980, 520],
          [1760, 1460, 1060],
          { vibratoHz: 5.8, vibratoDepth: 7.5, breathLevel: 0.095, pan },
        );
        break;
    }
  }

  /** Animal Crossing cushion-pat + elastic bubble pop ("Bộp!") */
  public playPat(intensity = 0.42): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canSpawnVoice()) return;
    const level = Math.max(0.2, Math.min(1, intensity));
    const t = ctx.currentTime;
    this.trackVoice(0.19);

    // Warm felt low thump
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(this.humanize(185 + level * 22, 18), t);
    sub.frequency.exponentialRampToValueAtTime(78, t + 0.085);

    subGain.gain.setValueAtTime(0.0001, t);
    subGain.gain.linearRampToValueAtTime(0.28 * level, t + 0.005);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.105);
    sub.connect(subGain);
    this.connectOutput(subGain, 0.16);
    sub.start(t);
    sub.stop(t + 0.125);

    // Elastic sine bubble pop (210 -> 620 -> 300 Hz)
    const pop = ctx.createOscillator();
    const popGain = ctx.createGain();
    pop.type = "sine";
    const startF = this.humanize(210 + level * 30, 20);
    pop.frequency.setValueAtTime(startF, t + 0.01);
    pop.frequency.exponentialRampToValueAtTime(620 + level * 70, t + 0.048);
    pop.frequency.exponentialRampToValueAtTime(300, t + 0.095);

    popGain.gain.setValueAtTime(0.0001, t + 0.01);
    popGain.gain.linearRampToValueAtTime(0.21 * level, t + 0.018);
    popGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    pop.connect(popGain);
    this.connectOutput(popGain, 0.26);
    pop.start(t + 0.01);
    pop.stop(t + 0.125);

    // Soft fabric puff
    this.triggerNoiseBurst(t, 0.032, "lowpass", 820, 320, 0.8, 0.09 * level, true, 0.12);
  }

  /** Sunny ceramic/brass bicycle bell ("Keng keng!") with +1.2 Hz shimmer detune */
  public playBell(intensity = 0.45): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canSpawnVoice()) return;
    const level = Math.max(0.2, Math.min(1, intensity));
    const rings = level >= 0.72 ? [0, 0.125, 0.25] : [0, 0.125];
    const partials = [
      { ratio: 1.0, gain: 0.2, decay: 0.74 },
      { ratio: 2.756, gain: 0.085, decay: 0.42 },
      { ratio: 5.404, gain: 0.032, decay: 0.18 },
    ];

    rings.forEach((delay, ringIdx) => {
      const t = ctx.currentTime + delay;
      const baseFreq = this.humanize(ringIdx % 2 === 0 ? 1175 : 1318, 10);
      const pan = ringIdx % 2 === 0 ? -0.1 : 0.1;
      this.trackVoice(0.82 + delay);

      partials.forEach((p) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(baseFreq * p.ratio, t);

        const peak = p.gain * (0.55 + level * 0.45);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(peak, t + 0.003);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + p.decay);

        osc.connect(gain);
        this.connectOutput(gain, 0.38, pan);
        osc.start(t);
        osc.stop(t + p.decay + 0.03);
      });

      // Shimmer detune voice (+1.2 Hz gentle beating on fundamental)
      const shimmer = ctx.createOscillator();
      const sGain = ctx.createGain();
      shimmer.type = "sine";
      shimmer.frequency.setValueAtTime(baseFreq + 1.2, t);
      sGain.gain.setValueAtTime(0.0001, t);
      sGain.gain.linearRampToValueAtTime(0.07 * (0.55 + level * 0.45), t + 0.005);
      sGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.68);
      shimmer.connect(sGain);
      this.connectOutput(sGain, 0.4, pan);
      shimmer.start(t);
      shimmer.stop(t + 0.72);

      // Tiny metal striker ping (4200 Hz, 6ms)
      this.triggerNoiseBurst(t, 0.008, "bandpass", 4200, null, 4.5, 0.09 * level, false, 0.15, pan);
    });
  }

  /** Realistic 2-phase (inhale -> exhale) kitten purr with vocal formants & gentle "mrrr~" */
  public playPurr(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canSpawnVoice() || !this.pinkNoiseBuffer) return;
    this.duckMusic(1450);
    const t = ctx.currentTime;
    const dur = 1.48;
    const rateScale = 0.96 + Math.random() * 0.08;
    this.trackVoice(dur + 0.08);

    const scheduleRate = (param: AudioParam) => {
      param.setValueAtTime(26.5 * rateScale, t);
      param.linearRampToValueAtTime(28.0 * rateScale, t + 0.56);
      param.linearRampToValueAtTime(24.5 * rateScale, t + 0.68);
      param.linearRampToValueAtTime(22.0 * rateScale, t + dur);
    };

    // Shared 2-phase rattle LFO (keeps breath noise & murmur locked to glottal pulse)
    const rattleLfo = ctx.createOscillator();
    rattleLfo.type = "sine";
    scheduleRate(rattleLfo.frequency);

    // Master 2-phase breath envelope (inhale -> turnaround dip -> exhale -> fade)
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.78, t + 0.34);
    env.gain.linearRampToValueAtTime(0.22, t + 0.64);
    env.gain.linearRampToValueAtTime(0.9, t + 0.96);
    env.gain.linearRampToValueAtTime(0.58, t + 1.24);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    // Layer A: Glottal vocal-cord pulse -> soft LP -> chest & throat formants
    const glottal = ctx.createOscillator();
    glottal.type = "sawtooth";
    scheduleRate(glottal.frequency);

    const glottalLp = ctx.createBiquadFilter();
    glottalLp.type = "lowpass";
    glottalLp.frequency.value = 1150;
    glottalLp.Q.value = 0.7;

    const chestFormant = ctx.createBiquadFilter();
    chestFormant.type = "bandpass";
    chestFormant.Q.value = 2.6;
    chestFormant.frequency.setValueAtTime(240, t);
    chestFormant.frequency.linearRampToValueAtTime(285, t + 0.45);
    chestFormant.frequency.linearRampToValueAtTime(255, t + 0.85);
    chestFormant.frequency.linearRampToValueAtTime(205, t + dur);
    const chestGain = ctx.createGain();
    chestGain.gain.value = 0.62;

    const throatFormant = ctx.createBiquadFilter();
    throatFormant.type = "bandpass";
    throatFormant.Q.value = 3.2;
    throatFormant.frequency.setValueAtTime(560, t);
    throatFormant.frequency.linearRampToValueAtTime(680, t + 0.45);
    throatFormant.frequency.linearRampToValueAtTime(590, t + 0.85);
    throatFormant.frequency.linearRampToValueAtTime(460, t + dur);
    const throatGain = ctx.createGain();
    throatGain.gain.value = 0.34;

    glottal.connect(glottalLp);
    glottalLp.connect(chestFormant);
    chestFormant.connect(chestGain);
    chestGain.connect(env);
    glottalLp.connect(throatFormant);
    throatFormant.connect(throatGain);
    throatGain.connect(env);

    // Layer B: Synchronous breathy pink-noise air rattle
    const noise = ctx.createBufferSource();
    noise.buffer = this.pinkNoiseBuffer;
    noise.loop = true;

    const noiseBp = ctx.createBiquadFilter();
    noiseBp.type = "bandpass";
    noiseBp.frequency.value = 480;
    noiseBp.Q.value = 1.35;

    const noiseLp = ctx.createBiquadFilter();
    noiseLp.type = "lowpass";
    noiseLp.frequency.value = 1450;

    const breathMod = ctx.createGain();
    breathMod.gain.value = 0.5;
    const breathDepth = ctx.createGain();
    breathDepth.gain.value = 0.42;
    rattleLfo.connect(breathDepth);
    breathDepth.connect(breathMod.gain);

    const breathLevel = ctx.createGain();
    breathLevel.gain.value = 0.42;

    noise.connect(noiseBp);
    noiseBp.connect(noiseLp);
    noiseLp.connect(breathMod);
    breathMod.connect(breathLevel);
    breathLevel.connect(env);

    // Layer C: Whisper-soft happy kitten "mrrr~" inhale murmur
    const murmur = ctx.createOscillator();
    murmur.type = "triangle";
    murmur.frequency.setValueAtTime(this.humanize(310, 18), t + 0.06);
    murmur.frequency.linearRampToValueAtTime(this.humanize(415, 18), t + 0.24);
    murmur.frequency.linearRampToValueAtTime(this.humanize(360, 18), t + 0.48);

    const murmurBp = ctx.createBiquadFilter();
    murmurBp.type = "bandpass";
    murmurBp.frequency.value = 640;
    murmurBp.Q.value = 2.0;

    const murmurGain = ctx.createGain();
    murmurGain.gain.setValueAtTime(0.0001, t);
    murmurGain.gain.setValueAtTime(0.0001, t + 0.06);
    murmurGain.gain.linearRampToValueAtTime(0.055, t + 0.18);
    murmurGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.48);

    const murmurDepth = ctx.createGain();
    murmurDepth.gain.value = 0.032;
    rattleLfo.connect(murmurDepth);
    murmurDepth.connect(murmurGain.gain);

    murmur.connect(murmurBp);
    murmurBp.connect(murmurGain);
    murmurGain.connect(env);

    this.connectOutput(env, 0.1);

    rattleLfo.start(t);
    glottal.start(t);
    noise.start(t);
    murmur.start(t + 0.05);

    rattleLfo.stop(t + dur + 0.04);
    glottal.stop(t + dur + 0.04);
    noise.stop(t + dur + 0.04);
    murmur.stop(t + 0.52);
  }

  /** Adorable happy kitten "prrp!" chirp-trill (rising 480 -> 1060 Hz with 28 Hz trill) */
  public playChirp(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canSpawnVoice()) return;
    const t = ctx.currentTime;
    const dur = 0.125;
    this.trackVoice(dur + 0.06);

    const osc = ctx.createOscillator();
    osc.type = "triangle";
    const startF = this.humanize(480, 22);
    osc.frequency.setValueAtTime(startF, t);
    osc.frequency.exponentialRampToValueAtTime(startF * 2.2, t + dur);

    // Gentle 28 Hz FM throat-trill
    const trill = ctx.createOscillator();
    const trillGain = ctx.createGain();
    trill.frequency.value = 28;
    trillGain.gain.value = 34;
    trill.connect(trillGain);
    trillGain.connect(osc.frequency);

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(2400, t);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.19, t + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(lp);
    lp.connect(env);
    this.connectOutput(env, 0.28);

    trill.start(t);
    osc.start(t);
    trill.stop(t + dur + 0.03);
    osc.stop(t + dur + 0.03);

    // Tiny breathy mouth-open pop
    this.triggerNoiseBurst(t, 0.025, "bandpass", 2800, 1800, 2.2, 0.09, true, 0.12);
  }

  /** Cute elastic lift bubble-squeak + tiny surprised kitten "mép!" chirp */
  public playPickup(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canSpawnVoice()) return;
    const t = ctx.currentTime;
    this.trackVoice(0.22);

    // Elastic rising lift squeak
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(this.humanize(320, 18), t);
    osc.frequency.exponentialRampToValueAtTime(this.humanize(780, 18), t + 0.095);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.17, t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.115);
    osc.connect(env);
    this.connectOutput(env, 0.26);
    osc.start(t);
    osc.stop(t + 0.13);

    // Tiny surprised chirp layered slightly after start
    const cOsc = ctx.createOscillator();
    cOsc.type = "triangle";
    cOsc.frequency.setValueAtTime(this.humanize(640, 20), t + 0.028);
    cOsc.frequency.exponentialRampToValueAtTime(920, t + 0.085);
    cOsc.frequency.exponentialRampToValueAtTime(760, t + 0.13);
    const cLp = ctx.createBiquadFilter();
    cLp.type = "lowpass";
    cLp.frequency.value = 2300;
    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(0.0001, t + 0.028);
    cGain.gain.linearRampToValueAtTime(0.1, t + 0.04);
    cGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.145);
    cOsc.connect(cLp);
    cLp.connect(cGain);
    this.connectOutput(cGain, 0.28);
    cOsc.start(t + 0.028);
    cOsc.stop(t + 0.16);
  }

  /** Soft mochi cushion drop landing + optional playful dizzy shimmer */
  public playDropLand(dizzy = false): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canSpawnVoice()) return;
    this.duckMusic(460);
    const t = ctx.currentTime;
    this.trackVoice(dizzy ? 0.56 : 0.22);

    // Soft felt cushion thump (165 -> 68 Hz)
    const thump = ctx.createOscillator();
    const tGain = ctx.createGain();
    thump.type = "sine";
    thump.frequency.setValueAtTime(this.humanize(165, 16), t);
    thump.frequency.exponentialRampToValueAtTime(68, t + 0.095);
    tGain.gain.setValueAtTime(0.0001, t);
    tGain.gain.linearRampToValueAtTime(0.28, t + 0.005);
    tGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    thump.connect(tGain);
    this.connectOutput(tGain, 0.16);
    thump.start(t);
    thump.stop(t + 0.135);

    // Soft pink-noise puff
    this.triggerNoiseBurst(t, 0.048, "lowpass", 720, 260, 0.8, 0.14, true, 0.14);

    // Tiny elastic mochi rebound pop (240 -> 420 Hz)
    const pop = ctx.createOscillator();
    const pGain = ctx.createGain();
    pop.type = "sine";
    pop.frequency.setValueAtTime(this.humanize(240, 18), t + 0.022);
    pop.frequency.exponentialRampToValueAtTime(420, t + 0.075);
    pGain.gain.setValueAtTime(0.0001, t + 0.022);
    pGain.gain.linearRampToValueAtTime(0.11, t + 0.032);
    pGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.105);
    pop.connect(pGain);
    this.connectOutput(pGain, 0.2);
    pop.start(t + 0.022);
    pop.stop(t + 0.12);

    if (dizzy) {
      // Playful 3-note wobbly kalimba shimmer (E5 -> D5 -> E5) matching @ @ face
      const notes = [659.25, 587.33, 659.25];
      notes.forEach((f, idx) => {
        const nt = t + 0.08 + idx * 0.095;
        this.triggerKalimbaNote(f, nt, 0.09, 0.22, idx === 1 ? 0.18 : -0.18, 0.36);
      });
    }
  }

  /** Cute surprised squeak / boing */
  public playBlep(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canSpawnVoice()) return;
    const t = ctx.currentTime;
    this.trackVoice(0.22);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(this.humanize(340, 20), t);
    osc.frequency.exponentialRampToValueAtTime(760, t + 0.055);
    osc.frequency.exponentialRampToValueAtTime(300, t + 0.145);

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 2100;

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.18, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);

    osc.connect(lp);
    lp.connect(gain);
    this.connectOutput(gain, 0.24);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  /** Cute warm kitten mini-huff ("mừ!") when tail is poked */
  public playGrumpy(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canSpawnVoice()) return;
    const t = ctx.currentTime;
    this.trackVoice(0.22);

    const saw = ctx.createOscillator();
    const tri = ctx.createOscillator();
    saw.type = "sawtooth";
    tri.type = "triangle";
    const startF = this.humanize(330, 18);
    saw.frequency.setValueAtTime(startF, t);
    saw.frequency.exponentialRampToValueAtTime(205, t + 0.15);
    tri.frequency.setValueAtTime(startF, t);
    tri.frequency.exponentialRampToValueAtTime(205, t + 0.15);

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(880, t);
    lp.frequency.exponentialRampToValueAtTime(520, t + 0.16);

    const sGain = ctx.createGain();
    sGain.gain.value = 0.45;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.17, t + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.175);

    saw.connect(sGain);
    sGain.connect(lp);
    tri.connect(lp);
    lp.connect(gain);
    this.connectOutput(gain, 0.14);

    saw.start(t);
    tri.start(t);
    saw.stop(t + 0.19);
    tri.stop(t + 0.19);

    // Tiny pink-noise huff
    this.triggerNoiseBurst(t, 0.075, "bandpass", 1100, 650, 1.8, 0.08, true, 0.1);
  }

  /** Sparkling pentatonic kalimba arpeggio (D5, F#5, A5, D6) with stereo spread */
  public playSparkle(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canSpawnVoice()) return;
    const notes = [587.33, 739.99, 880, 1174.66];
    notes.forEach((f, idx) => {
      const t = ctx.currentTime + idx * 0.058;
      const pan = -0.25 + (idx / (notes.length - 1)) * 0.5;
      this.trackVoice(0.36 + idx * 0.06);
      this.triggerKalimbaNote(f, t, 0.105, 0.28, pan, 0.42);
    });
  }

  /** Whisper-soft stereo-panned paw pad tap while cat roams */
  public playStep(pan = 0): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canSpawnVoice()) return;
    const t = ctx.currentTime;
    this.trackVoice(0.06);

    this.triggerNoiseBurst(t, 0.04, "lowpass", 480, 220, 0.7, 0.075, true, 0.08, pan);

    const pad = ctx.createOscillator();
    pad.type = "sine";
    pad.frequency.setValueAtTime(this.humanize(118, 24), t);
    pad.frequency.exponentialRampToValueAtTime(72, t + 0.032);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.035, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.038);
    pad.connect(gain);
    this.connectOutput(gain, 0.06, pan);
    pad.start(t);
    pad.stop(t + 0.045);
  }

  /** Soft resonant water droplet plink for the cat's daisy-watering animation */
  public playWaterDrop(pan = 0): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.canSpawnVoice()) return;
    const t = ctx.currentTime;
    this.trackVoice(0.18);

    const osc = ctx.createOscillator();
    osc.type = "sine";
    const startF = this.humanize(1100, 35);
    osc.frequency.setValueAtTime(startF, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.09);

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(760, t);
    bp.Q.value = 6.5;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.18, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);

    osc.connect(bp);
    bp.connect(gain);
    this.connectOutput(gain, 0.34, pan);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  public playKind(kind: KnockKind, intensity = 0.42): void {
    this.duckMusic(520);
    switch (kind) {
      case "knock":
        this.playKnock(intensity);
        break;
      case "meow":
        this.playMeow(intensity);
        break;
      case "pat":
        this.playPat(intensity);
        break;
      case "bell":
        this.playBell(intensity);
        break;
    }
  }

  public cancelScheduled(): void {
    for (const id of this.scheduledTimers) {
      window.clearTimeout(id);
    }
    this.scheduledTimers = [];
  }

  public playRhythm(
    kind: KnockKind,
    intensity: number,
    rhythmOffsetsMs: number[],
    onBeat?: (beatIndex: number) => void,
  ): void {
    this.cancelScheduled();
    const offsets = rhythmOffsetsMs.length > 0 ? rhythmOffsetsMs.slice(0, 6) : [0];

    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try {
        const pattern: number[] = [];
        const pulseMs = Math.round(35 + intensity * 55);
        offsets.forEach((off, idx) => {
          if (idx === 0) {
            pattern.push(pulseMs);
          } else {
            const gap = Math.max(40, off - offsets[idx - 1] - pulseMs);
            pattern.push(gap, pulseMs);
          }
        });
        navigator.vibrate(pattern);
      } catch {
        // ignore unsupported vibrate
      }
    }

    offsets.forEach((offset, idx) => {
      const fire = () => {
        this.playKind(kind, intensity);
        onBeat?.(idx);
      };
      if (offset <= 0) {
        fire();
      } else {
        const id = window.setTimeout(fire, offset);
        this.scheduledTimers.push(id);
      }
    });
  }
}

export const soundEngine = new SketchbookSoundEngine();
