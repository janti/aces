import type { BattleEvent, ShotQuality } from "@aces/game-core";
import type { GameObjects, Scene } from "phaser";
import type { AircraftView } from "./aircraft-view";
import { COLORS, PRESENTATION } from "./presentation-tuning";
import { createVisualRng } from "./visual-rng";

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
};

export class CombatEffects {
  private readonly labels: GameObjects.Text[] = [];
  private visualSeed = 1;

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
      label.destroy();
    }
    this.labels.length = 0;
  }

  public playFire(
    from: AircraftView,
    to: AircraftView,
    quality: ShotQuality,
    miss = false,
  ): void {
    const rng = createVisualRng(this.visualSeed + Math.round(from.container.x + to.container.y));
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
    const overshoot = miss ? 22 : 0;

    this.layer.fillStyle(COLORS.muzzle, 0.95);
    this.layer.fillCircle(x1 + ux * 16, y1 + uy * 16, PRESENTATION.combat.muzzleRadius);

    for (let i = 0; i < PRESENTATION.combat.tracerCount; i += 1) {
      const jitter = (rng.next() - 0.5) * 10;
      const px = -uy * jitter;
      const py = ux * jitter;
      const endX = x2 + ux * overshoot + px;
      const endY = y2 + uy * overshoot + py;
      this.layer.lineStyle(1.6, color, 0.85 - i * 0.12);
      this.layer.lineBetween(x1 + ux * 12 + px * 0.2, y1 + uy * 12 + py * 0.2, endX, endY);
    }

    this.callout((x1 + x2) / 2, (y1 + y2) / 2 - 20, QUALITY_LABEL[quality], "#fff6d8");
  }

  public playMiss(target: AircraftView): void {
    this.layer.lineStyle(1.5, 0x9aa094, 0.7);
    this.layer.strokeCircle(target.container.x, target.container.y, 18);
    this.callout(target.container.x, target.container.y - 30, "MISS", "#d5ddd6");
  }

  public playHit(target: AircraftView): void {
    const x = target.container.x;
    const y = target.container.y;
    this.layer.fillStyle(COLORS.hitFlash, 0.7);
    this.layer.fillCircle(x, y, 7);
    this.layer.lineStyle(1.6, 0xffe8b8, 0.65);
    this.layer.strokeCircle(x, y, 13);
    this.layer.fillStyle(0xd8c090, 0.8);
    this.layer.fillCircle(x + 7, y - 5, 2.2);
    this.layer.fillCircle(x - 6, y + 4, 1.7);
    this.layer.fillCircle(x + 3, y + 7, 1.4);
    this.playDebris(target, 3);
  }

  public playDamage(target: AircraftView, component: string): void {
    this.callout(
      target.container.x,
      target.container.y + 24,
      COMPONENT_LABEL[component] ?? component.toUpperCase(),
      "#e8a060",
    );
    if (component === "wings") {
      this.playDebris(target, 6);
    }
  }

  public playDestroyed(target: AircraftView): void {
    this.layer.fillStyle(0xe8a060, 0.55);
    this.layer.fillCircle(target.container.x, target.container.y, 14);
    this.layer.fillStyle(0xe07030, 0.7);
    this.layer.fillTriangle(
      target.container.x,
      target.container.y - 10,
      target.container.x - 5,
      target.container.y + 6,
      target.container.x + 5,
      target.container.y + 6,
    );
    this.callout(target.container.x, target.container.y - 26, "CRITICAL", "#ffd7a0");
  }

  private playDebris(target: AircraftView, count: number): void {
    const rng = createVisualRng(this.visualSeed + Math.round(target.container.x * 3 + target.container.y));
    for (let i = 0; i < count; i += 1) {
      const angle = rng.next() * Math.PI * 2;
      const dist = 8 + rng.next() * 14;
      const x = target.container.x + Math.cos(angle) * dist;
      const y = target.container.y + Math.sin(angle) * dist;
      this.layer.fillStyle(i % 2 === 0 ? 0xc4b48a : 0x8a7860, 0.75);
      this.layer.fillRect(x, y, 2 + rng.next() * 3, 1.4 + rng.next() * 2);
    }
  }

  private callout(x: number, y: number, text: string, color: string): void {
    this.labels.push(
      this.scene.add
        .text(x, y, text, {
          fontFamily: "Georgia, Times New Roman, serif",
          fontSize: "13px",
          color,
          stroke: "#1b1208",
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setDepth(12),
    );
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
