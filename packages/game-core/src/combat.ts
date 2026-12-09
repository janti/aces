import {
  DAMAGE_COMPONENTS,
  type AircraftState,
  type DamageComponent,
  type DamageState,
} from "./battle";
import type { DamageEvent, DestroyedEvent, DestroyedReason, HitEvent, MissEvent } from "./events";
import type { ShotQuality } from "./firing";
import type { SeededRng } from "./rng";
import { clampComponentDamage } from "./tuning";

/** Central hit and damage numbers. HUD must not show these as the primary readout. */
export const DAMAGE_TUNING = {
  hitChance: {
    snapshot: 0.35,
    good: 0.65,
    excellent: 0.85,
  },
  damageAmount: {
    snapshot: 1,
    good: 1,
    excellent: 2,
  },
  catastrophicChance: {
    snapshot: 0,
    good: 0.05,
    excellent: 0.15,
  },
  engineEnergyPenaltyLevel: 1,
  engineClimbBlockLevel: 2,
  wingsAgilityPenaltyPerLevel: 1,
  wingsHardManeuverBlockLevel: 2,
  controlsPrecisionBlockLevel: 1,
  controlsTurnBlockLevel: 2,
  pilotDestroyLevel: 2,
} as const;

export function wouldHit(quality: ShotQuality, roll: number): boolean {
  return roll < DAMAGE_TUNING.hitChance[quality];
}

export function wouldDestroyCatastrophically(quality: ShotQuality, roll: number): boolean {
  return roll < DAMAGE_TUNING.catastrophicChance[quality];
}

export function effectiveAgility(baseAgility: number, damage: DamageState): number {
  return Math.max(1, baseAgility - damage.wings * DAMAGE_TUNING.wingsAgilityPenaltyPerLevel);
}

export interface ShotMeta {
  shooterId: string;
  stepIndex: number;
}

/**
 * Applies one shot to a living target using the RNG sequence:
 * hit roll, then catastrophic roll, then component index.
 * Mutates `target`. Caller emits the preceding FireEvent.
 * `damageComponents` limits which stations can be hit (fighters omit observer).
 */
export function resolveShot(
  target: AircraftState,
  quality: ShotQuality,
  rng: SeededRng,
  meta: ShotMeta,
  damageComponents: readonly DamageComponent[] = DAMAGE_COMPONENTS,
): Array<HitEvent | MissEvent | DamageEvent | DestroyedEvent> {
  if (target.destroyed) {
    return [];
  }

  if (!wouldHit(quality, rng.next())) {
    return [
      {
        type: "miss",
        shooterId: meta.shooterId,
        targetId: target.id,
        quality,
        stepIndex: meta.stepIndex,
      },
    ];
  }

  const events: Array<HitEvent | DamageEvent | DestroyedEvent> = [
    {
      type: "hit",
      shooterId: meta.shooterId,
      targetId: target.id,
      quality,
      stepIndex: meta.stepIndex,
    },
  ];

  if (wouldDestroyCatastrophically(quality, rng.next())) {
    target.destroyed = true;
    events.push(destroyedEvent(target.id, "catastrophic", meta.stepIndex));
    return events;
  }

  const pool = damageComponents.length > 0 ? damageComponents : DAMAGE_COMPONENTS;
  const component = pool[rng.nextInt(pool.length)] ?? "engine";
  const before = target.damage[component];
  const after = clampComponentDamage(before + DAMAGE_TUNING.damageAmount[quality]);
  target.damage = { ...target.damage, [component]: after };
  events.push({
    type: "damage",
    aircraftId: target.id,
    component,
    amount: after - before,
    total: { ...target.damage },
    stepIndex: meta.stepIndex,
  });

  if (target.damage.pilot >= DAMAGE_TUNING.pilotDestroyLevel) {
    target.destroyed = true;
    events.push(destroyedEvent(target.id, "pilot", meta.stepIndex));
  }

  return events;
}

function destroyedEvent(
  aircraftId: string,
  reason: DestroyedReason,
  stepIndex: number,
): DestroyedEvent {
  return { type: "destroyed", aircraftId, reason, stepIndex };
}
