export type AudioCue =
  | "engine"
  | "gun"
  | "impact"
  | "damage"
  | "destroyed"
  | "execute"
  | "ui";

/**
 * Presentation-only audio. No assets are required; synthesized cues are used
 * when the browser allows audio after a user gesture. Missing/blocked audio
 * is a silent no-op.
 */
export class AudioManager {
  private context: AudioContext | undefined;
  private engine: OscillatorNode | undefined;
  private engineGain: GainNode | undefined;
  private enabled = false;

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
      this.noiseBurst(context, 0.07, 0.08);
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
    const context = this.ensureContext();
    if (context === undefined || !this.enabled) {
      return;
    }
    if (!active) {
      this.stopEngine();
      return;
    }
    if (this.engine === undefined) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "triangle";
      oscillator.frequency.value = damaged ? 72 : 88;
      gain.gain.value = 0.012;
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      this.engine = oscillator;
      this.engineGain = gain;
    }
    if (this.engineGain !== undefined) {
      this.engineGain.gain.value = damaged ? 0.018 : 0.012;
    }
    if (this.engine !== undefined) {
      this.engine.frequency.value = damaged ? 72 : 88;
    }
  }

  public dispose(): void {
    this.stopEngine();
    void this.context?.close();
    this.context = undefined;
    this.enabled = false;
  }

  private stopEngine(): void {
    try {
      this.engine?.stop();
    } catch {
      // already stopped
    }
    this.engine = undefined;
    this.engineGain = undefined;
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

  private noiseBurst(context: AudioContext, gainValue: number, duration: number): void {
    const sampleRate = context.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const buffer = context.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    gain.gain.value = gainValue;
    source.connect(gain);
    gain.connect(context.destination);
    source.start();
  }
}
