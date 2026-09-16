import type { DamageState } from "@aces/game-core";
import type { GameObjects, Scene } from "phaser";
import { headingRotation } from "./aircraft-art";
import type { AircraftView } from "./aircraft-view";
import { COLORS, PRESENTATION, prefersReducedMotion } from "./presentation-tuning";

interface Puff {
  graphic: GameObjects.Graphics;
  age: number;
  life: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  aircraftId: string;
}

/** 0 = none, 1–3 = thin to modest trail. Capped so wrecks do not become a chimney. */
export function smokeSeverity(damage: DamageState | undefined, wrecked: boolean): number {
  if (wrecked) {
    return 3;
  }
  const total =
    (damage?.engine ?? 0) + (damage?.wings ?? 0) + (damage?.controls ?? 0) + (damage?.pilot ?? 0);
  if (total <= 0) {
    return 0;
  }
  if (total === 1) {
    return 1;
  }
  if (total <= 3) {
    return 2;
  }
  return 3;
}

export class SmokeSystem {
  private readonly puffs: Puff[] = [];
  private readonly spawnAccum = new Map<string, number>();

  public constructor(private readonly scene: Scene) {}

  public update(
    deltaMs: number,
    views: ReadonlyMap<string, AircraftView>,
    damageOf: (id: string) => DamageState | undefined,
    wrecked: ReadonlySet<string>,
  ): void {
    for (const [id, view] of views) {
      const severity = smokeSeverity(damageOf(id), wrecked.has(id) || view.destroying);
      if (severity <= 0) {
        continue;
      }
      this.spawn(view, deltaMs, severity, id);
    }

    for (let i = this.puffs.length - 1; i >= 0; i -= 1) {
      const puff = this.puffs[i];
      if (puff === undefined) {
        continue;
      }
      puff.age += deltaMs;
      const t = puff.age / puff.life;
      puff.x += (puff.vx * deltaMs) / puff.life;
      puff.y += (puff.vy * deltaMs) / puff.life;
      puff.graphic.setPosition(puff.x, puff.y);
      puff.graphic.setAlpha(Math.max(0, 0.48 * (1 - t)));
      puff.graphic.setScale(1 + t * 0.7);
      if (puff.age >= puff.life) {
        puff.graphic.destroy();
        this.puffs.splice(i, 1);
      }
    }
  }

  public burst(view: AircraftView, id: string, severity: number): void {
    if (prefersReducedMotion() || severity <= 0) {
      return;
    }
    const count = PRESENTATION.smoke.hitBurst;
    for (let i = 0; i < count; i += 1) {
      this.addPuff(view, id, Math.max(1, severity), 8 + i * 5);
    }
  }

  public clear(): void {
    for (const puff of this.puffs) {
      puff.graphic.destroy();
    }
    this.puffs.length = 0;
    this.spawnAccum.clear();
  }

  private spawn(view: AircraftView, deltaMs: number, severity: number, id: string): void {
    const interval =
      severity >= 3
        ? PRESENTATION.smoke.spawnMsHeavy
        : severity === 2
          ? PRESENTATION.smoke.spawnMsMid
          : PRESENTATION.smoke.spawnMsLight;
    const owned = this.puffs.filter((puff) => puff.aircraftId === id).length;
    if (owned >= PRESENTATION.smoke.maxPuffsPerAircraft) {
      return;
    }
    const previous = this.spawnAccum.get(id);
    if (previous === undefined) {
      this.spawnAccum.set(id, 0);
      this.addPuff(view, id, severity, 12 + severity * 3);
      return;
    }
    const next = previous + deltaMs;
    if (next < interval) {
      this.spawnAccum.set(id, next);
      return;
    }
    this.spawnAccum.set(id, next - interval);
    this.addPuff(view, id, severity, 12 + severity * 3);
  }

  private addPuff(view: AircraftView, id: string, severity: number, tail: number): void {
    const heading = headingRotation(view.heading);
    const graphic = this.scene.add.graphics().setDepth(2.8);
    const color = severity >= 3 ? COLORS.smokeHeavy : COLORS.smoke;
    graphic.fillStyle(color, 0.72);
    graphic.fillCircle(0, 0, 4.2 + severity * 1.25);
    const puff: Puff = {
      graphic,
      age: 0,
      life: PRESENTATION.smoke.lifeMs,
      x: view.container.x - Math.cos(heading) * tail,
      y: view.container.y - Math.sin(heading) * tail,
      vx: -Math.cos(heading) * PRESENTATION.smoke.trail,
      vy: -Math.sin(heading) * PRESENTATION.smoke.trail - PRESENTATION.smoke.lift,
      aircraftId: id,
    };
    graphic.setPosition(puff.x, puff.y);
    this.puffs.push(puff);
  }
}
