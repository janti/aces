import type { GameObjects } from "phaser";
import { COLORS, PRESENTATION } from "./presentation-tuning";

interface TrailPoint {
  x: number;
  y: number;
}

/** Short execute-time motion wash so paths read during longer queues. */
export class MotionTrail {
  private readonly points = new Map<string, TrailPoint[]>();

  public constructor(private readonly graphics: GameObjects.Graphics) {}

  public push(aircraftId: string, x: number, y: number): void {
    const max = PRESENTATION.trail.maxPoints;
    const list = this.points.get(aircraftId) ?? [];
    const last = list[list.length - 1];
    if (last !== undefined && Math.hypot(last.x - x, last.y - y) < 2) {
      return;
    }
    list.push({ x, y });
    if (list.length > max) {
      list.shift();
    }
    this.points.set(aircraftId, list);
  }

  public redraw(): void {
    this.graphics.clear();
    for (const list of this.points.values()) {
      if (list.length < 2) {
        continue;
      }
      for (let i = 1; i < list.length; i += 1) {
        const from = list[i - 1];
        const to = list[i];
        if (from === undefined || to === undefined) {
          continue;
        }
        const t = i / (list.length - 1);
        const alpha = PRESENTATION.trail.alphaMin + (PRESENTATION.trail.alphaMax - PRESENTATION.trail.alphaMin) * t;
        this.graphics.lineStyle(PRESENTATION.trail.width, COLORS.ghostStroke, alpha);
        this.graphics.beginPath();
        this.graphics.moveTo(from.x, from.y);
        this.graphics.lineTo(to.x, to.y);
        this.graphics.strokePath();
      }
    }
  }

  public clear(): void {
    this.points.clear();
    this.graphics.clear();
  }
}
