/**
 * Title-screen theme: a streamed <audio> loop that plays on the menus and
 * briefings, and fades out when a battle starts. Browsers block autoplay until
 * the first tap or key press, so `request()` can be called early and again from
 * any user gesture; it only starts once that is allowed.
 */

const THEME_URL = "assets/audio/title-theme.mp3";

export const TITLE_MUSIC_TUNING = {
  volume: 0.55,
  fadeInMs: 1800,
  fadeOutMs: 1200,
  adjustMs: 250,
  stepMs: 50,
} as const;

/** Volume `t` (0–1) of the way through a fade, eased so it neither jumps nor drags. */
export function fadeVolume(from: number, to: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  const eased = clamped * clamped * (3 - 2 * clamped);
  return from + (to - from) * eased;
}

export class TitleMusic {
  private element: HTMLAudioElement | undefined;
  private wanted = false;
  private muted = false;
  /** Music volume from Options (0–1); the song plays at TITLE_MUSIC_TUNING.volume times this. */
  private level = 1;
  private fadeTimer: number | undefined;

  /** Play when allowed (not muted, and the browser lets it): call on the menus and on user gestures. */
  public request(): void {
    this.wanted = true;
    this.sync();
  }

  /** Fade out and pause: a battle is starting. */
  public stop(): void {
    this.wanted = false;
    this.sync();
  }

  /** Music volume, 0–1 (Options). Zero pauses the song. */
  public setVolume(volume: number): void {
    this.level = Math.max(0, Math.min(1, volume));
    this.sync();
  }

  private target(): number {
    return TITLE_MUSIC_TUNING.volume * this.level;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.sync();
  }

  private audio(): HTMLAudioElement {
    if (this.element === undefined) {
      const element = new Audio(THEME_URL);
      element.loop = true;
      element.preload = "auto";
      element.volume = 0;
      this.element = element;
    }
    return this.element;
  }

  private sync(): void {
    const element = this.audio();
    if (this.wanted && !this.muted && this.level > 0) {
      if (element.paused) {
        element.volume = 0;
        element.play().then(
          () => {
            // A battle may have started while play() was pending.
            if (this.wanted && !this.muted && this.level > 0) {
              this.fadeTo(this.target(), TITLE_MUSIC_TUNING.fadeInMs);
            } else {
              element.pause();
            }
          },
          () => {
            // Autoplay blocked: the next user gesture calls request() again.
          },
        );
      } else {
        // Already playing: follow a volume change (or a repeated request) quickly.
        this.fadeTo(this.target(), TITLE_MUSIC_TUNING.adjustMs);
      }
    } else if (!element.paused) {
      if (this.muted || this.level === 0) {
        window.clearInterval(this.fadeTimer);
        element.pause();
      } else {
        this.fadeTo(0, TITLE_MUSIC_TUNING.fadeOutMs, () => {
          element.pause();
        });
      }
    }
  }

  private fadeTo(target: number, durationMs: number, done?: () => void): void {
    const element = this.audio();
    window.clearInterval(this.fadeTimer);
    const from = element.volume;
    const steps = Math.max(1, Math.round(durationMs / TITLE_MUSIC_TUNING.stepMs));
    let step = 0;
    this.fadeTimer = window.setInterval(() => {
      step += 1;
      element.volume = Math.max(0, Math.min(1, fadeVolume(from, target, step / steps)));
      if (step >= steps) {
        window.clearInterval(this.fadeTimer);
        done?.();
      }
    }, TITLE_MUSIC_TUNING.stepMs);
  }
}
