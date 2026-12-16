import { PRESENTATION } from "./presentation-tuning";

export type AudioCue =
  "engine" | "gun" | "impact" | "damage" | "destroyed" | "execute" | "ui" | "undo";

export interface CueOptions {
  /** Stereo position, -1 (left) … 1 (right). */
  pan?: number;
  /** 0–1 loudness hint, e.g. shot quality. */
  intensity?: number;
}

const GUN_URL = "assets/audio/gun-vintage.mp3";
const ENGINE_URL = "assets/audio/engine-loop.mp3";

/**
 * Burst windows measured from gun-vintage.mp3 (onset seconds, burst length).
 * Earlier offsets were guessed and mostly landed on silence or tails.
 */
export const GUN_BURSTS: readonly (readonly [number, number])[] = [
  [0.35, 0.51],
  [1.76, 0.36],
  [2.71, 0.3],
  [4.37, 0.36],
  [8.12, 0.49],
  [8.76, 0.3],
  [9.27, 0.32],
  [11.85, 0.44],
  [12.81, 0.42],
  [17.52, 0.62],
  [18.93, 0.51],
  [19.88, 0.35],
  [21.54, 0.38],
  [25.28, 0.5],
  [27.0, 0.36],
  [29.01, 0.44],
  [29.97, 0.43],
];

/** Clean loop window inside engine-loop.mp3 (skips lead-in silence and a dropout at ~2.1 s); both ends sit on rising zero crossings so the seam does not click. */
export const ENGINE_LOOP: { start: number; end: number } = { start: 2.30034, end: 24.10553 };

/** Source recordings peak around -14 dBFS; bring them up to sit with the synth layers. */
const SAMPLE_NORMALIZE = 3.6;

export function clampPan(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(-1, Math.min(1, value));
}

/** Map a world x position to a gentle stereo pan relative to the camera view. */
export function panForWorldX(x: number, viewLeft: number, viewRight: number, width = 0.7): number {
  const span = viewRight - viewLeft;
  if (span <= 0) {
    return 0;
  }
  const mid = (viewLeft + viewRight) / 2;
  return clampPan(((x - mid) / (span / 2)) * width);
}

const MUTE_KEY = "aces.audio.muted";

function readMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    // storage unavailable
  }
}

interface EngineVoice {
  source: AudioScheduledSourceNode;
  extra: AudioScheduledSourceNode[];
  filter: BiquadFilterNode;
  gain: GainNode;
  tremolo: GainNode;
  /** Sample sources expose playbackRate; synth voices expose oscillator frequency. */
  rate: AudioParam;
  baseRate: number;
}

/**
 * Presentation-only audio, built on a single Web Audio graph:
 * cues → sfx bus ─┐
 * engine ─────────┼→ master → compressor → speakers
 * ambience ───────┘     ↘ reverb send
 * Samples are decoded once into AudioBuffers (no HTMLAudio cloning or seeking),
 * every voice has a real envelope, and synthesized layers fill in until samples load.
 */
export class AudioManager {
  private context: AudioContext | undefined;
  private master: GainNode | undefined;
  private sfx: GainNode | undefined;
  private engineBus: GainNode | undefined;
  private ambienceBus: GainNode | undefined;
  private reverbSend: GainNode | undefined;
  private noise: AudioBuffer | undefined;
  private gunBuffer: AudioBuffer | undefined;
  private engineBuffer: AudioBuffer | undefined;
  private engine: EngineVoice | undefined;
  private ambience: AudioScheduledSourceNode[] = [];
  private loading: Promise<void> | undefined;
  private enabled = false;
  private muted = readMuted();
  /** Effects volume from Options (0–1), on top of the master level and mute. */
  private effectsVolume = 1;
  private engineActive = false;
  private engineDamaged = false;
  private engineThrottle = 0;
  private sputterTimer: number | undefined;
  private rumbleTimer: number | undefined;
  private lastBurst = -1;
  private salt = 0x2f6e2b1;
  private readonly onVisibility = (): void => {
    const ctx = this.context;
    if (ctx === undefined || !this.enabled) {
      return;
    }
    if (document.hidden) {
      void ctx.suspend();
    } else if (!this.muted) {
      void ctx.resume();
    }
  };

  public get isMuted(): boolean {
    return this.muted;
  }

  public async unlock(): Promise<void> {
    const context = this.ensureContext();
    if (context === undefined) {
      return;
    }
    if (context.state === "suspended" && !this.muted) {
      try {
        await context.resume();
      } catch {
        return;
      }
    }
    const wasEnabled = this.enabled;
    this.enabled = true;
    if (!wasEnabled) {
      document.addEventListener("visibilitychange", this.onVisibility);
      this.startAmbience();
    }
    this.loading ??= this.loadSamples();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    writeMuted(muted);
    const ctx = this.context;
    if (ctx === undefined || this.master === undefined) {
      return;
    }
    const now = ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(this.masterLevel(), now, 0.05);
    if (!muted && ctx.state === "suspended") {
      void ctx.resume();
    }
  }

  /** Effects volume, 0–1 (Options). */
  public setEffectsVolume(volume: number): void {
    this.effectsVolume = Math.max(0, Math.min(1, volume));
    const ctx = this.context;
    if (ctx === undefined || this.master === undefined) {
      return;
    }
    this.master.gain.cancelScheduledValues(ctx.currentTime);
    this.master.gain.setTargetAtTime(this.masterLevel(), ctx.currentTime, 0.05);
  }

  private masterLevel(): number {
    return this.muted ? 0 : PRESENTATION.audio.master * this.effectsVolume;
  }

  public play(cue: AudioCue, options: CueOptions = {}): void {
    const ctx = this.context;
    if (!this.enabled || ctx === undefined || ctx.state !== "running") {
      return;
    }
    const pan = clampPan(options.pan ?? 0);
    const intensity = Math.max(0, Math.min(1, options.intensity ?? 0.7));
    switch (cue) {
      case "gun":
        this.gun(ctx, pan, intensity);
        return;
      case "impact":
        this.impact(ctx, pan, intensity);
        return;
      case "damage":
        this.damage(ctx, pan);
        return;
      case "destroyed":
        this.explosion(ctx, pan);
        return;
      case "execute":
        this.executeCue(ctx);
        return;
      case "ui":
        this.click(ctx, 2600, PRESENTATION.audio.uiVolume);
        return;
      case "undo":
        this.click(ctx, 1500, PRESENTATION.audio.uiVolume * 0.85);
        return;
      case "engine":
        return;
    }
  }

  /** Throttle 0 = cruising while planning, 1 = full power during execution. */
  public setEngineThrottle(throttle: number): void {
    this.engineThrottle = Math.max(0, Math.min(1, throttle));
    this.applyEngineParams(0.35);
  }

  public setEngine(active: boolean, damaged: boolean): void {
    if (!this.enabled) {
      return;
    }
    this.engineActive = active;
    this.engineDamaged = damaged;
    if (!active) {
      this.stopEngine();
      return;
    }
    this.ensureEngine();
    this.applyEngineParams(0.4);
    this.syncSputter();
  }

  public dispose(): void {
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.stopEngine(true);
    this.stopAmbience();
    void this.context?.close();
    this.context = undefined;
    this.enabled = false;
  }

  // ---------------------------------------------------------------- graph

  private ensureContext(): AudioContext | undefined {
    if (this.context !== undefined) {
      return this.context;
    }
    if (typeof window === "undefined" || window.AudioContext === undefined) {
      return undefined;
    }
    const ctx = new window.AudioContext({ latencyHint: "interactive" });
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 10;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.22;
    const master = ctx.createGain();
    master.gain.value = this.masterLevel();
    master.connect(compressor);
    compressor.connect(ctx.destination);

    const reverb = ctx.createConvolver();
    reverb.buffer = this.makeImpulse(ctx, 1.9, 2.6);
    const reverbSend = ctx.createGain();
    reverbSend.gain.value = PRESENTATION.audio.reverb;
    reverbSend.connect(reverb);
    reverb.connect(master);

    const sfx = ctx.createGain();
    sfx.gain.value = 1;
    sfx.connect(master);
    const engineBus = ctx.createGain();
    engineBus.gain.value = 1;
    engineBus.connect(master);
    const ambienceBus = ctx.createGain();
    ambienceBus.gain.value = PRESENTATION.audio.ambienceVolume;
    ambienceBus.connect(master);

    this.context = ctx;
    this.master = master;
    this.sfx = sfx;
    this.engineBus = engineBus;
    this.ambienceBus = ambienceBus;
    this.reverbSend = reverbSend;
    this.noise = this.makeNoise(ctx, 2.5);
    return ctx;
  }

  private async loadSamples(): Promise<void> {
    const ctx = this.context;
    if (ctx === undefined || typeof fetch === "undefined") {
      return;
    }
    const decode = async (url: string): Promise<AudioBuffer | undefined> => {
      try {
        const response = await fetch(url);
        if (!response.ok) {
          return undefined;
        }
        return await ctx.decodeAudioData(await response.arrayBuffer());
      } catch {
        return undefined;
      }
    };
    const [gun, engine] = await Promise.all([decode(GUN_URL), decode(ENGINE_URL)]);
    this.gunBuffer = gun;
    this.engineBuffer = engine;
    if (engine !== undefined && this.engineActive) {
      // Swap the synth placeholder for the recording with a short crossfade.
      this.stopEngine();
      this.ensureEngine();
      this.applyEngineParams(0.6);
    }
  }

  /** Output chain for one voice: gain → panner → sfx bus (+ optional reverb send). */
  private voice(ctx: AudioContext, pan: number, reverb = 0): GainNode {
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    gain.connect(panner);
    panner.connect(this.sfx ?? ctx.destination);
    if (reverb > 0 && this.reverbSend !== undefined) {
      const send = ctx.createGain();
      send.gain.value = reverb;
      panner.connect(send);
      send.connect(this.reverbSend);
    }
    return gain;
  }

  private noiseSource(ctx: AudioContext): AudioBufferSourceNode {
    const source = ctx.createBufferSource();
    source.buffer = this.noise ?? this.makeNoise(ctx, 1);
    return source;
  }

  private envelope(
    param: AudioParam,
    when: number,
    peak: number,
    attack: number,
    decay: number,
  ): void {
    param.cancelScheduledValues(when);
    param.setValueAtTime(0.0001, when);
    param.linearRampToValueAtTime(peak, when + attack);
    param.exponentialRampToValueAtTime(0.0001, when + attack + decay);
  }

  // ---------------------------------------------------------------- cues

  private gun(ctx: AudioContext, pan: number, intensity: number): void {
    const now = ctx.currentTime + 0.005;
    const volume = PRESENTATION.audio.gunVolume * (0.75 + intensity * 0.35);
    if (this.gunBuffer !== undefined) {
      this.gunSample(ctx, this.gunBuffer, now, pan, volume);
      // Body under the old optical recording, which is thin in the lows.
      this.gunThumps(ctx, now, pan, volume * 0.55, 5, 0.085);
      return;
    }
    this.gunThumps(ctx, now, pan, volume, 7, 0.072);
  }

  private gunSample(
    ctx: AudioContext,
    buffer: AudioBuffer,
    when: number,
    pan: number,
    volume: number,
  ): void {
    let index = Math.floor(this.vary() * GUN_BURSTS.length);
    if (index === this.lastBurst) {
      index = (index + 1 + Math.floor(this.vary() * (GUN_BURSTS.length - 1))) % GUN_BURSTS.length;
    }
    this.lastBurst = index;
    const burst = GUN_BURSTS[index] ?? GUN_BURSTS[0];
    if (burst === undefined) {
      return;
    }
    const [onset, length] = burst;
    const maxLength = PRESENTATION.audio.gunMaxSeconds;
    const play = Math.min(length, maxLength) + 0.14;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 0.94 + this.vary() * 0.12;
    const highpass = ctx.createBiquadFilter();
    highpass.type = "highpass";
    highpass.frequency.value = 140;
    const presence = ctx.createBiquadFilter();
    presence.type = "peaking";
    presence.frequency.value = 2400;
    presence.gain.value = 3;
    const out = this.voice(ctx, pan, 0.18);
    const g = out.gain;
    const peak = volume * SAMPLE_NORMALIZE;
    g.setValueAtTime(0, when);
    g.linearRampToValueAtTime(peak, when + 0.004);
    g.setValueAtTime(peak, when + play - 0.1);
    g.exponentialRampToValueAtTime(0.0001, when + play);
    source.connect(highpass);
    highpass.connect(presence);
    presence.connect(out);
    source.start(when, Math.max(0, onset - 0.015), play + 0.05);
  }

  /** Synth rounds: a sharp crack plus a low chest thump per round. */
  private gunThumps(
    ctx: AudioContext,
    when: number,
    pan: number,
    volume: number,
    rounds: number,
    gap: number,
  ): void {
    for (let i = 0; i < rounds; i += 1) {
      const t = when + i * gap * (0.92 + this.vary() * 0.16);
      const level = volume * (0.8 + this.vary() * 0.3) * (i === 0 ? 1.15 : 1);
      const crack = this.noiseSource(ctx);
      const band = ctx.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = 1700 + this.vary() * 900;
      band.Q.value = 0.9;
      const crackGain = this.voice(ctx, pan, 0.12);
      this.envelope(crackGain.gain, t, level * 0.9, 0.0015, 0.035);
      crack.connect(band);
      band.connect(crackGain);
      crack.start(t, this.vary() * 2, 0.05);

      const thump = ctx.createOscillator();
      thump.type = "sine";
      thump.frequency.setValueAtTime(150, t);
      thump.frequency.exponentialRampToValueAtTime(52, t + 0.06);
      const thumpGain = this.voice(ctx, pan * 0.6);
      this.envelope(thumpGain.gain, t, level * 0.8, 0.002, 0.07);
      thump.connect(thumpGain);
      thump.start(t);
      thump.stop(t + 0.09);
    }
  }

  /** Rounds tearing through fabric and spars: a quick cluster of ticks plus a wooden knock. */
  private impact(ctx: AudioContext, pan: number, intensity: number): void {
    const now = ctx.currentTime + 0.01;
    const volume = PRESENTATION.audio.impactVolume;
    const ticks = 3 + Math.round(intensity * 4);
    for (let i = 0; i < ticks; i += 1) {
      const t = now + this.vary() * 0.16;
      const src = this.noiseSource(ctx);
      const band = ctx.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = 2600 + this.vary() * 2400;
      band.Q.value = 2.2;
      const out = this.voice(ctx, pan + (this.vary() - 0.5) * 0.2, 0.08);
      this.envelope(out.gain, t, volume * (0.6 + this.vary() * 0.5), 0.001, 0.025);
      src.connect(band);
      band.connect(out);
      src.start(t, this.vary() * 2, 0.04);
    }
    const knock = ctx.createOscillator();
    knock.type = "triangle";
    knock.frequency.setValueAtTime(320, now);
    knock.frequency.exponentialRampToValueAtTime(120, now + 0.08);
    const knockGain = this.voice(ctx, pan);
    this.envelope(knockGain.gain, now, volume * 0.55, 0.002, 0.09);
    knock.connect(knockGain);
    knock.start(now);
    knock.stop(now + 0.12);
  }

  /** Structural damage: a splintering crunch with a distorted groan. */
  private damage(ctx: AudioContext, pan: number): void {
    const now = ctx.currentTime + 0.02;
    const volume = PRESENTATION.audio.damageVolume;
    const src = this.noiseSource(ctx);
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.setValueAtTime(3200, now);
    lowpass.frequency.exponentialRampToValueAtTime(380, now + 0.28);
    lowpass.Q.value = 3;
    const out = this.voice(ctx, pan, 0.2);
    this.envelope(out.gain, now, volume, 0.004, 0.3);
    src.connect(lowpass);
    lowpass.connect(out);
    src.start(now, this.vary() * 2, 0.36);

    const groan = ctx.createOscillator();
    groan.type = "sawtooth";
    groan.frequency.setValueAtTime(140, now);
    groan.frequency.exponentialRampToValueAtTime(62, now + 0.22);
    const shaper = ctx.createWaveShaper();
    shaper.curve = this.distortionCurve(18);
    const groanFilter = ctx.createBiquadFilter();
    groanFilter.type = "lowpass";
    groanFilter.frequency.value = 900;
    const groanGain = this.voice(ctx, pan);
    this.envelope(groanGain.gain, now, volume * 0.45, 0.01, 0.24);
    groan.connect(shaper);
    shaper.connect(groanFilter);
    groanFilter.connect(groanGain);
    groan.start(now);
    groan.stop(now + 0.3);
  }

  /** Fuel tank going up: blast, sub drop, rolling tail, then falling debris. */
  private explosion(ctx: AudioContext, pan: number): void {
    const now = ctx.currentTime + 0.01;
    const volume = PRESENTATION.audio.destroyVolume;

    const blast = this.noiseSource(ctx);
    const blastFilter = ctx.createBiquadFilter();
    blastFilter.type = "lowpass";
    blastFilter.frequency.setValueAtTime(4200, now);
    blastFilter.frequency.exponentialRampToValueAtTime(160, now + 1.4);
    const shaper = ctx.createWaveShaper();
    shaper.curve = this.distortionCurve(6);
    const blastGain = this.voice(ctx, pan, 0.55);
    blastGain.gain.setValueAtTime(0.0001, now);
    blastGain.gain.linearRampToValueAtTime(volume, now + 0.008);
    blastGain.gain.exponentialRampToValueAtTime(volume * 0.35, now + 0.25);
    blastGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);
    blast.connect(shaper);
    shaper.connect(blastFilter);
    blastFilter.connect(blastGain);
    blast.start(now, 0, 1.9);

    const sub = ctx.createOscillator();
    sub.type = "sine";
    sub.frequency.setValueAtTime(95, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.9);
    const subGain = this.voice(ctx, pan * 0.4);
    this.envelope(subGain.gain, now, volume * 1.1, 0.006, 0.95);
    sub.connect(subGain);
    sub.start(now);
    sub.stop(now + 1);

    for (let i = 0; i < 9; i += 1) {
      const t = now + 0.35 + this.vary() * 1.1;
      const src = this.noiseSource(ctx);
      const band = ctx.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = 900 + this.vary() * 2600;
      band.Q.value = 4;
      const out = this.voice(ctx, pan + (this.vary() - 0.5) * 0.5, 0.3);
      this.envelope(out.gain, t, volume * 0.22 * (1 - i / 12), 0.002, 0.06);
      src.connect(band);
      band.connect(out);
      src.start(t, this.vary() * 2, 0.08);
    }
  }

  /** Throttle lever clack + the engine opening up. */
  private executeCue(ctx: AudioContext): void {
    this.click(ctx, 900, PRESENTATION.audio.uiVolume * 1.4);
    const now = ctx.currentTime;
    const src = this.noiseSource(ctx);
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.setValueAtTime(300, now);
    band.frequency.exponentialRampToValueAtTime(1400, now + 0.45);
    band.Q.value = 1.4;
    const out = this.voice(ctx, 0, 0.1);
    this.envelope(out.gain, now, PRESENTATION.audio.uiVolume * 0.9, 0.12, 0.4);
    src.connect(band);
    band.connect(out);
    src.start(now, this.vary() * 2, 0.6);
  }

  private click(ctx: AudioContext, frequency: number, volume: number): void {
    const now = ctx.currentTime;
    const src = this.noiseSource(ctx);
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = frequency;
    band.Q.value = 3.5;
    const out = this.voice(ctx, 0);
    this.envelope(out.gain, now, volume, 0.001, 0.03);
    src.connect(band);
    band.connect(out);
    src.start(now, this.vary() * 2, 0.05);

    const body = ctx.createOscillator();
    body.type = "sine";
    body.frequency.setValueAtTime(frequency / 6, now);
    body.frequency.exponentialRampToValueAtTime(frequency / 10, now + 0.04);
    const bodyGain = this.voice(ctx, 0);
    this.envelope(bodyGain.gain, now, volume * 0.6, 0.001, 0.045);
    body.connect(bodyGain);
    body.start(now);
    body.stop(now + 0.06);
  }

  // ---------------------------------------------------------------- engine

  private ensureEngine(): void {
    const ctx = this.context;
    if (ctx === undefined || this.engine !== undefined || this.engineBus === undefined) {
      return;
    }
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 1400;
    filter.Q.value = 0.7;
    const tremolo = ctx.createGain();
    tremolo.gain.value = 1;
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    filter.connect(tremolo);
    tremolo.connect(gain);
    gain.connect(this.engineBus);

    const extra: AudioScheduledSourceNode[] = [];
    let source: AudioScheduledSourceNode;
    let rate: AudioParam;
    let baseRate: number;
    if (this.engineBuffer !== undefined) {
      const sample = ctx.createBufferSource();
      sample.buffer = this.engineBuffer;
      sample.loop = true;
      sample.loopStart = ENGINE_LOOP.start;
      sample.loopEnd = Math.min(ENGINE_LOOP.end, this.engineBuffer.duration - 0.05);
      sample.connect(filter);
      sample.start(ctx.currentTime, ENGINE_LOOP.start + this.vary() * 8);
      source = sample;
      rate = sample.playbackRate;
      baseRate = 1;
    } else {
      // Rotary-engine placeholder: buzzy fundamental pulsed at the cylinder firing rate.
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = 74;
      const sub = ctx.createOscillator();
      sub.type = "square";
      sub.frequency.value = 37;
      const subGain = ctx.createGain();
      subGain.gain.value = 0.35;
      sub.connect(subGain);
      subGain.connect(filter);
      osc.connect(filter);
      const pulse = ctx.createOscillator();
      pulse.frequency.value = 17;
      const pulseDepth = ctx.createGain();
      pulseDepth.gain.value = 0.35;
      pulse.connect(pulseDepth);
      pulseDepth.connect(tremolo.gain);
      osc.start();
      sub.start();
      pulse.start();
      extra.push(sub, pulse);
      source = osc;
      rate = osc.frequency;
      baseRate = 74;
      filter.frequency.value = 520;
    }
    this.engine = { source, extra, filter, gain, tremolo, rate, baseRate };
  }

  private applyEngineParams(smoothing: number): void {
    const ctx = this.context;
    const voice = this.engine;
    if (ctx === undefined || voice === undefined || !this.engineActive) {
      return;
    }
    const now = ctx.currentTime;
    const throttle = this.engineThrottle;
    const sample = this.engineBuffer !== undefined;
    const damagedRate = this.engineDamaged ? 0.84 : 1;
    const rate = voice.baseRate * (0.93 + throttle * 0.12) * damagedRate;
    const volume =
      (sample
        ? PRESENTATION.audio.engineSampleVolume * SAMPLE_NORMALIZE
        : PRESENTATION.audio.engineVolume) *
      (0.7 + throttle * 0.45) *
      (this.engineDamaged ? 1.15 : 1);
    const cutoff = sample ? 1100 + throttle * 2200 : 420 + throttle * 380;
    voice.rate.setTargetAtTime(rate, now, smoothing);
    voice.gain.gain.setTargetAtTime(volume, now, smoothing);
    voice.filter.frequency.setTargetAtTime(
      this.engineDamaged ? cutoff * 0.7 : cutoff,
      now,
      smoothing,
    );
  }

  private stopEngine(immediate = false): void {
    this.clearSputter();
    const ctx = this.context;
    const voice = this.engine;
    this.engine = undefined;
    if (ctx === undefined || voice === undefined) {
      return;
    }
    const now = ctx.currentTime;
    const fade = immediate ? 0.01 : 0.35;
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setTargetAtTime(0.0001, now, fade / 4);
    for (const node of [voice.source, ...voice.extra]) {
      try {
        node.stop(now + fade + 0.05);
      } catch {
        // already stopped
      }
    }
  }

  private syncSputter(): void {
    if (!this.engineDamaged) {
      this.clearSputter();
      return;
    }
    if (this.sputterTimer !== undefined) {
      return;
    }
    const tick = (): void => {
      this.sputterTimer = window.setTimeout(tick, 140 + this.vary() * 420);
      const ctx = this.context;
      const voice = this.engine;
      if (ctx === undefined || voice === undefined || !this.engineDamaged) {
        return;
      }
      // Misfire: a short dip in the engine level, sometimes with a backfire pop.
      const now = ctx.currentTime;
      const g = voice.tremolo.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(1, now);
      g.linearRampToValueAtTime(0.25 + this.vary() * 0.3, now + 0.02);
      g.linearRampToValueAtTime(1, now + 0.09 + this.vary() * 0.08);
      if (this.vary() < 0.22) {
        const pop = this.noiseSource(ctx);
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 700;
        const out = this.voice(ctx, 0);
        this.envelope(out.gain, now + 0.02, PRESENTATION.audio.engineSputterVolume, 0.002, 0.07);
        pop.connect(lp);
        lp.connect(out);
        pop.start(now + 0.02, this.vary() * 2, 0.1);
      }
    };
    tick();
  }

  private clearSputter(): void {
    if (this.sputterTimer !== undefined) {
      window.clearTimeout(this.sputterTimer);
      this.sputterTimer = undefined;
    }
  }

  // ---------------------------------------------------------------- ambience

  /** Wind over the wings plus the occasional distant barrage from the front line. */
  private startAmbience(): void {
    const ctx = this.context;
    if (ctx === undefined || this.ambienceBus === undefined || this.ambience.length > 0) {
      return;
    }
    const wind = this.noiseSource(ctx);
    wind.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 520;
    band.Q.value = 0.6;
    const gust = ctx.createOscillator();
    gust.frequency.value = 0.09;
    const gustDepth = ctx.createGain();
    gustDepth.gain.value = 260;
    gust.connect(gustDepth);
    gustDepth.connect(band.frequency);
    const swell = ctx.createOscillator();
    swell.frequency.value = 0.053;
    const swellDepth = ctx.createGain();
    swellDepth.gain.value = 0.35;
    const level = ctx.createGain();
    level.gain.value = 0.65;
    swell.connect(swellDepth);
    swellDepth.connect(level.gain);
    wind.connect(band);
    band.connect(level);
    level.connect(this.ambienceBus);
    wind.start();
    gust.start();
    swell.start();
    this.ambience = [wind, gust, swell];
    this.scheduleRumble();
  }

  private scheduleRumble(): void {
    this.rumbleTimer = window.setTimeout(
      () => {
        this.distantRumble();
        this.scheduleRumble();
      },
      5000 + this.vary() * 9000,
    );
  }

  private distantRumble(): void {
    const ctx = this.context;
    if (ctx === undefined || ctx.state !== "running" || this.ambienceBus === undefined) {
      return;
    }
    const now = ctx.currentTime;
    const shells = 1 + Math.floor(this.vary() * 3);
    for (let i = 0; i < shells; i += 1) {
      const t = now + i * (0.3 + this.vary() * 0.7);
      const src = this.noiseSource(ctx);
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 140 + this.vary() * 90;
      const panner = ctx.createStereoPanner();
      panner.pan.value = (this.vary() - 0.5) * 1.6;
      const gain = ctx.createGain();
      this.envelope(gain.gain, t, 1.6 + this.vary(), 0.03, 1.6);
      src.connect(lp);
      lp.connect(gain);
      gain.connect(panner);
      panner.connect(this.ambienceBus);
      src.start(t, this.vary() * 0.5, 1.8);
    }
  }

  private stopAmbience(): void {
    if (this.rumbleTimer !== undefined) {
      window.clearTimeout(this.rumbleTimer);
      this.rumbleTimer = undefined;
    }
    for (const node of this.ambience) {
      try {
        node.stop();
      } catch {
        // already stopped
      }
    }
    this.ambience = [];
  }

  // ---------------------------------------------------------------- buffers

  private makeNoise(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Gently pinked noise: brighter than brown, less hissy than white.
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = this.vary() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.2;
    }
    return buffer;
  }

  private makeImpulse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel += 1) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < length; i += 1) {
        data[i] = (this.vary() * 2 - 1) * Math.pow(1 - i / length, decay);
      }
    }
    return buffer;
  }

  private distortionCurve(amount: number): Float32Array<ArrayBuffer> {
    const samples = 1024;
    const curve = new Float32Array(samples);
    for (let i = 0; i < samples; i += 1) {
      const x = (i * 2) / samples - 1;
      curve[i] = ((1 + amount) * x) / (1 + amount * Math.abs(x));
    }
    return curve;
  }

  /** Local presentation salt — never touches game-core RNG. */
  private vary(): number {
    this.salt = (Math.imul(this.salt, 1664525) + 1013904223) >>> 0;
    return this.salt / 4294967296;
  }
}
