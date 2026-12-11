import type { BattleEvent, ShotQuality } from "@aces/game-core";
import type { GameObjects, Scene } from "phaser";
import type { AircraftView } from "./aircraft-view";
import { COLORS, PRESENTATION, prefersReducedMotion } from "./presentation-tuning";
import { createVisualRng, type VisualRng } from "./visual-rng";

export type CombatPlaybackEvent = Extract<
  BattleEvent,
  { type: "fire" | "hit" | "miss" | "damage" | "destroyed" | "disengaged" }
>;

const QUALITY_LABEL: Record<ShotQuality, string> = {
  snapshot: "SNAPSHOT",
  good: "GOOD SHOT",
  excellent: "EXCELLENT",
};

const QUALITY_COLOR: Record<ShotQuality, number> = {
  snapshot: COLORS.tracerSnapshot,
  good: COLORS.tracerGood,
  excellent: COLORS.tracerExcellent,
};

const COMPONENT_LABEL: Record<string, string> = {
  engine: "ENGINE HIT",
  wings: "WING DAMAGED",
  controls: "CONTROLS DAMAGED",
  pilot: "PILOT HIT",
  observer: "OBSERVER HIT",
};

const QUALITY_TRACER_BONUS: Record<ShotQuality, number> = {
  snapshot: 0,
  good: 2,
  excellent: 4,
};

/** Phaser.BlendModes.ADD without a runtime Phaser import (keeps unit tests headless). */
const BLEND_ADD = 1;
const EFFECT_DEPTH = 9;

interface Point {
  x: number;
  y: number;
}

interface Round {
  delay: number;
  from: Point;
  to: Point;
}

/**
 * Presentation-only combat VFX. Every effect is a short-lived Graphics object that
 * animates itself and is destroyed on completion, so overlapping events never fight
 * over one shared layer.
 */
export class CombatEffects {
  private readonly labels: GameObjects.Text[] = [];
  private visualSeed = 1;
  private salt = 0;

  public constructor(
    private readonly scene: Scene,
    private readonly layer: GameObjects.Graphics,
  ) {}

  public setSeed(seed: number): void {
    this.visualSeed = seed;
  }

  public clear(): void {
    this.layer.clear();
    for (const label of this.labels) {
      this.scene.tweens.add({
        targets: label,
        alpha: 0,
        y: label.y - 8,
        duration: 220,
        ease: "Sine.easeIn",
        onComplete: () => {
          label.destroy();
        },
      });
    }
    this.labels.length = 0;
  }

  /**
   * Tracers from the shooter's nose to the target. `noseAngle` is where the nose points
   * (the shooter yaws onto the target first); without it the guns point straight at the target.
   */
  public playFire(
    from: AircraftView,
    to: AircraftView,
    quality: ShotQuality,
    miss = false,
    noseAngle?: number,
  ): void {
    const rng = this.rng(from.container.x + to.container.y);
    const color = QUALITY_COLOR[quality];
    const x1 = from.container.x;
    const y1 = from.container.y;
    const x2 = to.container.x;
    const y2 = to.container.y;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length = Math.hypot(dx, dy) || 1;
    const ux = dx / length;
    const uy = dy / length;
    const noseX = noseAngle === undefined ? ux : Math.cos(noseAngle);
    const noseY = noseAngle === undefined ? uy : Math.sin(noseAngle);
    const nose: Point = { x: x1 + noseX * 20, y: y1 + noseY * 20 };
    const overshoot = miss ? 70 : 0;
    const spread = quality === "excellent" ? 5 : quality === "good" ? 9 : 15;

    this.muzzleFlash(nose, Math.atan2(noseY, noseX), quality);

    const count = PRESENTATION.combat.tracerCount + QUALITY_TRACER_BONUS[quality];
    const burstWindow = PRESENTATION.combat.fireBurstDuration;
    const rounds: Round[] = [];
    for (let i = 0; i < count; i += 1) {
      const jitter = (rng.next() - 0.5) * 2 * spread * (miss ? 2.2 : 1);
      const px = -uy * jitter;
      const py = ux * jitter;
      rounds.push({
        delay: (i / count) * burstWindow + rng.next() * 18,
        from: { x: nose.x + px * 0.1, y: nose.y + py * 0.1 },
        to: { x: x2 + ux * overshoot + px, y: y2 + uy * overshoot + py },
      });
    }
    this.tracerStream(rounds, color, Math.max(90, Math.min(220, length * 0.55)));
    this.callout((x1 + x2) / 2, (y1 + y2) / 2 - 24, QUALITY_LABEL[quality], "#fff6d8", 15);
  }

  public playMiss(target: AircraftView): void {
    const x = target.container.x;
    const y = target.container.y;
    const ring = this.effect();
    this.animate(ring, 320, (t) => {
      ring.clear();
      ring.lineStyle(2, 0xd5ddd6, 0.7 * (1 - t));
      ring.strokeCircle(x, y, 18 + t * 14);
    });
    this.callout(x, y - 34, "MISS", "#d5ddd6", 14);
  }

  public playHit(target: AircraftView, quality: ShotQuality = "good"): void {
    const x = target.container.x;
    const y = target.container.y;
    const rng = this.rng(x * 5 + y * 3);
    const flash =
      PRESENTATION.combat.hitFlashRadius +
      (quality === "excellent" ? 6 : quality === "good" ? 2 : 0);

    const glow = this.effect(true);
    this.animate(glow, 260, (t) => {
      const ease = 1 - (1 - t) * (1 - t);
      glow.clear();
      glow.fillStyle(0xffe8b0, 0.85 * (1 - t));
      glow.fillCircle(x, y, flash * (0.6 + ease * 0.7));
      glow.fillStyle(0xffffff, 0.9 * (1 - t) * (1 - t));
      glow.fillCircle(x, y, flash * 0.4);
      glow.lineStyle(2.5 * (1 - t) + 0.5, 0xfff1c2, 0.8 * (1 - t));
      glow.strokeCircle(x, y, flash + 6 + ease * 22);
    });

    const sparks = PRESENTATION.combat.hitSparkCount + (quality === "excellent" ? 6 : 0);
    const dirs = Array.from({ length: sparks }, () => ({
      angle: rng.next() * Math.PI * 2,
      reach: 16 + rng.next() * 30,
      width: 1.2 + rng.next() * 1.2,
      warm: rng.next() < 0.5,
    }));
    const sparkGfx = this.effect(true);
    this.animate(sparkGfx, 340, (t) => {
      const ease = 1 - Math.pow(1 - t, 3);
      sparkGfx.clear();
      for (const spark of dirs) {
        const head = spark.reach * ease;
        const tail = Math.max(0, head - 9);
        const cx = Math.cos(spark.angle);
        const cy = Math.sin(spark.angle);
        sparkGfx.lineStyle(spark.width, spark.warm ? 0xffc070 : 0xfff0c8, 1 - t);
        sparkGfx.lineBetween(x + cx * tail, y + cy * tail, x + cx * head, y + cy * head);
      }
    });

    this.debris(target, quality === "excellent" ? 9 : 5, rng);
    this.callout(x, y - 36, "HIT!", "#ffe8b8", 16);
  }

  public playDamage(target: AircraftView, component: string, amount = 1): void {
    const label = COMPONENT_LABEL[component] ?? component.toUpperCase();
    const text = amount > 1 ? `${label} +${String(amount)}` : label;
    const x = target.container.x;
    const y = target.container.y;
    this.callout(x, y + 28, text, "#ffb070", 14);
    const rng = this.rng(x * 7 + y);
    if (component === "wings") {
      this.debris(target, 10, rng);
    }
    if (component === "engine") {
      const burst = this.effect(true);
      this.animate(burst, 420, (t) => {
        burst.clear();
        burst.fillStyle(0xe07030, 0.7 * (1 - t));
        burst.fillCircle(x - 6, y + 4, 5 + t * 9);
        burst.fillStyle(0xffd27a, 0.9 * (1 - t));
        burst.fillCircle(x - 6, y + 3, 2.5 + t * 3);
      });
    }
    if (component === "pilot" || component === "observer") {
      const ring = this.effect();
      this.animate(ring, 380, (t) => {
        ring.clear();
        ring.lineStyle(2, 0xb54a3c, 0.8 * (1 - t));
        ring.strokeCircle(x, y, 10 + t * 16);
      });
    }
  }

  public playDestroyed(target: AircraftView): void {
    const x = target.container.x;
    const y = target.container.y;
    const rng = this.rng(x * 11 + y * 13);
    const reduced = prefersReducedMotion();

    const shock = this.effect();
    this.animate(shock, 520, (t) => {
      const ease = 1 - Math.pow(1 - t, 2);
      shock.clear();
      shock.lineStyle(4 * (1 - t) + 0.5, 0xfff1c2, 0.75 * (1 - t));
      shock.strokeCircle(x, y, 14 + ease * 70);
    });

    const blobs = Array.from({ length: 7 }, () => ({
      ox: (rng.next() - 0.5) * 26,
      oy: (rng.next() - 0.5) * 26,
      r: 9 + rng.next() * 12,
      delay: rng.next() * 0.25,
    }));
    const fire = this.effect(true);
    this.animate(fire, reduced ? 200 : 820, (t) => {
      fire.clear();
      for (const blob of blobs) {
        const local = Math.max(0, Math.min(1, (t - blob.delay) / (1 - blob.delay)));
        if (local <= 0) {
          continue;
        }
        const grow = 1 - Math.pow(1 - local, 2);
        const fade = 1 - local;
        const r = blob.r * (0.5 + grow * 1.1);
        const cx = x + blob.ox * (0.6 + grow);
        const cy = y + blob.oy * (0.6 + grow) - grow * 10;
        fire.fillStyle(0xc4501c, 0.55 * fade);
        fire.fillCircle(cx, cy, r);
        fire.fillStyle(0xf09030, 0.75 * fade * fade);
        fire.fillCircle(cx, cy, r * 0.68);
        fire.fillStyle(0xfff0b0, 0.95 * fade * fade * fade);
        fire.fillCircle(cx, cy, r * 0.35);
      }
    });

    this.debris(target, 16, rng, 1.8);
    this.callout(x, y - 32, "CRITICAL", "#ffd7a0", 17);
  }

  // ---------------------------------------------------------------- pieces

  private muzzleFlash(at: Point, angle: number, quality: ShotQuality): void {
    const size =
      PRESENTATION.combat.muzzleRadius + (quality === "excellent" ? 4 : quality === "good" ? 2 : 0);
    const flash = this.effect(true);
    const flickers = 4;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    this.animate(flash, PRESENTATION.combat.fireBurstDuration, (t) => {
      flash.clear();
      const phase = (t * flickers) % 1;
      const pulse = (1 - phase) * (1 - t * 0.5);
      if (pulse <= 0.05) {
        return;
      }
      const len = size * (0.9 + pulse * 0.8);
      const wide = size * 0.42 * pulse;
      flash.fillStyle(0xffb050, 0.55 * pulse);
      flash.fillCircle(at.x, at.y, size * 0.75 * pulse + 2);
      flash.fillStyle(COLORS.muzzle, 0.95 * pulse);
      flash.fillTriangle(
        at.x - sin * wide,
        at.y + cos * wide,
        at.x + sin * wide,
        at.y - cos * wide,
        at.x + cos * len,
        at.y + sin * len,
      );
      flash.fillStyle(0xffffff, pulse);
      flash.fillCircle(at.x, at.y, size * 0.28 * pulse + 1);
    });
  }

  /** Each round is a glowing streak that flies from the muzzle to its end point. */
  private tracerStream(rounds: readonly Round[], color: number, flightMs: number): void {
    const gfx = this.effect(true);
    const lastDelay = rounds.reduce((max, round) => Math.max(max, round.delay), 0);
    const total = lastDelay + flightMs + 40;
    const streak = 26;
    this.animate(gfx, total, (_t, elapsed) => {
      gfx.clear();
      for (const round of rounds) {
        const local = (elapsed - round.delay) / flightMs;
        if (local < 0 || local > 1.15) {
          continue;
        }
        const p = Math.min(1, local);
        const dx = round.to.x - round.from.x;
        const dy = round.to.y - round.from.y;
        const len = Math.hypot(dx, dy) || 1;
        const hx = round.from.x + dx * p;
        const hy = round.from.y + dy * p;
        const back = Math.min(streak, len * p);
        const tx = hx - (dx / len) * back;
        const ty = hy - (dy / len) * back;
        const fade = local > 1 ? 1 - (local - 1) / 0.15 : 1;
        gfx.lineStyle(5, color, 0.22 * fade);
        gfx.lineBetween(tx, ty, hx, hy);
        gfx.lineStyle(1.8, 0xfff6d8, 0.95 * fade);
        gfx.lineBetween(tx, ty, hx, hy);
      }
    });
  }

  private debris(target: AircraftView, count: number, rng: VisualRng, force = 1): void {
    const x = target.container.x;
    const y = target.container.y;
    const pieces = Array.from({ length: count }, (_, i) => ({
      angle: rng.next() * Math.PI * 2,
      reach: (14 + rng.next() * 26) * force,
      spin: (rng.next() - 0.5) * 12,
      w: 2.5 + rng.next() * 4,
      h: 1.4 + rng.next() * 2.2,
      color: i % 3 === 0 ? 0x5a4a38 : i % 2 === 0 ? 0xc4b48a : 0x8a7860,
    }));
    const gfx = this.effect();
    this.animate(gfx, 620 * Math.sqrt(force), (t) => {
      const ease = 1 - Math.pow(1 - t, 2);
      gfx.clear();
      for (const piece of pieces) {
        const px = x + Math.cos(piece.angle) * piece.reach * ease;
        // Fall away from the viewer: slight downward drift reads as dropping toward the ground.
        const py = y + Math.sin(piece.angle) * piece.reach * ease + t * t * 14 * force;
        const rot = piece.spin * t;
        const c = Math.cos(rot);
        const s = Math.sin(rot);
        const hw = piece.w / 2;
        const hh = piece.h / 2;
        gfx.fillStyle(piece.color, 0.95 * (1 - t * t));
        gfx.fillTriangle(
          px - c * hw + s * hh,
          py - s * hw - c * hh,
          px + c * hw + s * hh,
          py + s * hw - c * hh,
          px + c * hw - s * hh,
          py + s * hw + c * hh,
        );
        gfx.fillTriangle(
          px - c * hw + s * hh,
          py - s * hw - c * hh,
          px + c * hw - s * hh,
          py + s * hw + c * hh,
          px - c * hw - s * hh,
          py - s * hw + c * hh,
        );
      }
    });
  }

  private callout(x: number, y: number, text: string, color: string, size: number): void {
    const label = this.scene.add
      .text(x, y, text, {
        fontFamily: "Georgia, Times New Roman, serif",
        fontSize: `${String(size)}px`,
        fontStyle: "bold",
        color,
        stroke: "#1b1208",
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setDepth(12)
      .setAlpha(0)
      .setScale(0.6);
    this.labels.push(label);
    this.scene.tweens.add({
      targets: label,
      alpha: 1,
      scale: 1,
      y: y - 12,
      duration: 220,
      ease: "Back.easeOut",
    });
  }

  // ---------------------------------------------------------------- helpers

  private effect(additive = false): GameObjects.Graphics {
    const gfx = this.scene.add.graphics().setDepth(EFFECT_DEPTH);
    if (additive) {
      gfx.setBlendMode(BLEND_ADD);
    }
    return gfx;
  }

  /** Drive a self-destroying Graphics redraw over `duration` ms. */
  private animate(
    gfx: GameObjects.Graphics,
    duration: number,
    draw: (t: number, elapsedMs: number) => void,
  ): void {
    const span = prefersReducedMotion() ? Math.min(duration, 160) : duration;
    const proxy = { t: 0 };
    draw(0, 0);
    this.scene.tweens.add({
      targets: proxy,
      t: 1,
      duration: span,
      ease: "Linear",
      onUpdate: () => {
        draw(proxy.t, proxy.t * duration);
      },
      onComplete: () => {
        gfx.destroy();
      },
    });
  }

  private rng(mix: number): VisualRng {
    this.salt += 1;
    return createVisualRng(this.visualSeed + Math.round(mix) + this.salt * 7919);
  }
}

export function isCombatPlaybackEvent(event: BattleEvent): event is CombatPlaybackEvent {
  return (
    event.type === "fire" ||
    event.type === "hit" ||
    event.type === "miss" ||
    event.type === "damage" ||
    event.type === "destroyed" ||
    event.type === "disengaged"
  );
}
