import { PRESENTATION } from "./presentation-tuning";

export type AudioCue =
  | "engine"
  | "gun"
  | "impact"
  | "damage"
  | "destroyed"
  | "execute"
  | "ui";

const GUN_URL = "assets/audio/gun-vintage.mp3";
const ENGINE_URL = "assets/audio/engine-loop.mp3";
const GUN_STARTS = [0.12, 2.35, 5.05, 8.6, 12.4, 16.1];

/**
 * Presentation-only audio. Prefers licensed sample files; synthesized cues are
 * the fallback when a sample is missing or the browser blocks audio.
 */
export class AudioManager {
  private context: AudioContext | undefined;
  private engine: OscillatorNode | undefined;
  private engineGain: GainNode | undefined;
  private engineSample: HTMLAudioElement | undefined;
  private gunSample: HTMLAudioElement | undefined;
  private enabled = false;
  private samplesReady = false;

  public async unlock(): Promise<void> {
    const context = this.ensureContext();
    if (context === undefined) {
      return;
    }
    if (context.state === "suspended") {
      try {
        await context.resume();
      } catch {
        return;
      }
    }
    this.enabled = context.state === "running";
    this.prepareSamples();
  }

  public play(cue: AudioCue): void {
    if (!this.enabled) {
      return;
    }
    const context = this.ensureContext();
    if (context === undefined) {
      return;
    }
    if (cue === "gun") {
      if (!this.playGunSample()) {
        this.gunBurst(context);
      }
      return;
    }
    if (cue === "impact") {
      this.tone(context, 180, 0.05, 0.06);
      return;
    }
    if (cue === "damage") {
      this.tone(context, 140, 0.06, 0.08);
      return;
    }
    if (cue === "destroyed") {
      this.tone(context, 90, 0.08, 0.18);
      return;
    }
    if (cue === "execute" || cue === "ui") {
      this.tone(context, 420, 0.03, 0.04);
    }
  }

  public setEngine(active: boolean, damaged: boolean): void {
    if (!this.enabled) {
      return;
    }
    if (!active) {
      this.stopEngine();
      return;
    }
    if (this.playEngineSample(damaged)) {
      this.stopSynthEngine();
      return;
    }
    this.startSynthEngine(damaged);
  }

  public dispose(): void {
    this.stopEngine();
    void this.context?.close();
    this.context = undefined;
    this.enabled = false;
  }

  private prepareSamples(): void {
    if (this.samplesReady || typeof Audio === "undefined") {
      return;
    }
    this.gunSample = new Audio(GUN_URL);
    this.gunSample.preload = "auto";
    this.engineSample = new Audio(ENGINE_URL);
    this.engineSample.preload = "auto";
    this.engineSample.loop = true;
    this.samplesReady = true;
  }

  private playGunSample(): boolean {
    if (this.gunSample === undefined || this.gunSample.readyState < 2) {
      return false;
    }
    const shot = this.gunSample.cloneNode(true) as HTMLAudioElement;
    shot.volume = PRESENTATION.audio.gunSampleVolume;
    const index = Math.floor(this.nextVary() * GUN_STARTS.length);
    shot.currentTime = GUN_STARTS[index] ?? 0.12;
    const play = shot.play();
    if (play !== undefined) {
      void play.catch(() => {
        // Autoplay / decode failures fall through to the synthesizer on the next cue.
      });
    }
    window.setTimeout(() => {
      shot.pause();
      shot.src = "";
    }, PRESENTATION.audio.gunSampleDurationMs);
    return true;
  }

  private playEngineSample(damaged: boolean): boolean {
    const sample = this.engineSample;
    if (sample === undefined || sample.readyState < 2) {
      return false;
    }
    sample.playbackRate = damaged ? 0.92 : 1;
    sample.volume = damaged ? PRESENTATION.audio.engineSampleVolume * 1.25 : PRESENTATION.audio.engineSampleVolume;
    if (sample.paused) {
      const play = sample.play();
      if (play === undefined) {
        return false;
      }
      void play.catch(() => {
        this.engineSample = undefined;
      });
    }
    return true;
  }

  private stopEngine(): void {
    this.stopSynthEngine();
    if (this.engineSample !== undefined) {
      this.engineSample.pause();
      this.engineSample.currentTime = 0;
    }
  }

  private stopSynthEngine(): void {
    try {
      this.engine?.stop();
    } catch {
      // already stopped
    }
    this.engine = undefined;
    this.engineGain = undefined;
  }

  private startSynthEngine(damaged: boolean): void {
    const context = this.ensureContext();
    if (context === undefined) {
      return;
    }
    if (this.engine === undefined) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "triangle";
      oscillator.frequency.value = damaged ? 72 : 88;
      gain.gain.value = PRESENTATION.audio.engineVolume;
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      this.engine = oscillator;
      this.engineGain = gain;
    }
    if (this.engineGain !== undefined) {
      this.engineGain.gain.value = damaged ? PRESENTATION.audio.engineVolume * 1.4 : PRESENTATION.audio.engineVolume;
    }
    if (this.engine !== undefined) {
      this.engine.frequency.value = damaged ? 72 : 88;
    }
  }

  private ensureContext(): AudioContext | undefined {
    if (this.context !== undefined) {
      return this.context;
    }
    const Ctor = window.AudioContext;
    if (Ctor === undefined) {
      return undefined;
    }
    this.context = new Ctor();
    return this.context;
  }

  private tone(context: AudioContext, frequency: number, gainValue: number, duration: number): void {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = frequency;
    oscillator.type = "sine";
    gain.gain.value = gainValue;
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + duration);
    oscillator.stop(context.currentTime + duration);
  }

  private gunSalt = 1;

  private gunBurst(context: AudioContext): void {
    const count = PRESENTATION.audio.gunBurstCount;
    const gap = PRESENTATION.audio.gunBurstGap;
    const volume = PRESENTATION.audio.gunVolume;
    for (let i = 0; i < count; i += 1) {
      const vary = 1 + (this.nextVary() - 0.5) * PRESENTATION.audio.variation;
      this.mechanicalClick(context, volume * vary, 0.018, i * gap);
    }
  }

  private nextVary(): number {
    this.gunSalt = (Math.imul(this.gunSalt, 1664525) + 1013904223) >>> 0;
    return this.gunSalt / 4294967296;
  }

  private mechanicalClick(context: AudioContext, gainValue: number, duration: number, delay: number): void {
    const sampleRate = context.sampleRate;
    const length = Math.max(1, Math.floor(sampleRate * duration));
    const buffer = context.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      const t = i / length;
      data[i] = (this.nextVary() * 2 - 1) * (1 - t) * (t < 0.12 ? 1 : 0.45);
    }
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = buffer;
    filter.type = "bandpass";
    filter.frequency.value = 1800;
    filter.Q.value = 0.9;
    gain.gain.value = gainValue;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(context.destination);
    const start = context.currentTime + delay;
    source.start(start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  }
}
