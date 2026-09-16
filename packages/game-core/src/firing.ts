import type { AircraftState } from "./battle";
import {
  hex,
  hexAdd,
  hexDistance,
  hexEquals,
  hexSubtract,
  rotateHex,
  type Direction,
  type Hex,
} from "./hex";

export const FIRING_TUNING = {
  /** Maximum hex distance for a useful shot. */
  maxRange: 3,
  /** |altitude shooter − target| above this yields no opportunity. */
  maxAltitudeDelta: 1,
  /**
   * Hex directions included on each side of heading.
   * 1 = 120° forward arc (heading and heading ± 1).
   */
  arcHalfWidth: 1,
  centerBonus: 1,
  tailBonus: 2,
  sideBonus: 1,
  altitudePenalty: 1,
  snapshotMaxScore: 1,
  goodMaxScore: 3,
  /** Abstract ammo consumed per firing opportunity. */
  ammoPerShot: 1,
} as const;

export type ShotQuality = "snapshot" | "good" | "excellent";
export type AttackAngle = "center" | "edge";
export type TargetAspect = "nose" | "side" | "tail";

export interface FiringContext {
  readonly stepIndex?: number;
}

export interface FiringOpportunity {
  shooterId: string;
  targetId: string;
  range: number;
  altitudeDelta: number;
  attackAngle: AttackAngle;
  targetAspect: TargetAspect;
  quality: ShotQuality;
}

const ORIGIN = hex(0, 0);

/**
 * Whether `to` lies in the shooter's forward hex cone.
 * After rotating so heading is North, the 120° arc is `r <= 0` and `q + r <= 0`.
 */
export function isInForwardArc(from: Hex, heading: Direction, to: Hex): boolean {
  if (hexEquals(from, to)) {
    return false;
  }
  const local = toLocalOffset(from, heading, to);
  return isLocalForwardCone(local);
}

/** Hexes in range 1..maxRange inside the forward arc. Phaser only renders these. */
export function firingArcHexes(from: Hex, heading: Direction): Hex[] {
  const hexes: Hex[] = [];
  const max = FIRING_TUNING.maxRange;
  for (let q = -max; q <= max; q += 1) {
    for (let r = -max; r <= max; r += 1) {
      const local = hex(q, r);
      const range = hexDistance(ORIGIN, local);
      if (range < 1 || range > max || !isLocalForwardCone(local)) {
        continue;
      }
      hexes.push(hexAdd(from, rotateHex(local, heading)));
    }
  }
  return hexes.sort(compareHex);
}

export function evaluateFiringOpportunity(
  shooter: AircraftState,
  target: AircraftState,
  context: FiringContext = {},
): FiringOpportunity | null {
  void context;
  if (shooter.destroyed || shooter.disengaged || target.destroyed || target.disengaged) {
    return null;
  }
  if (shooter.id === target.id || shooter.side === target.side) {
    return null;
  }

  const range = hexDistance(shooter.hex, target.hex);
  if (range < 1 || range > FIRING_TUNING.maxRange) {
    return null;
  }
  if (!isInForwardArc(shooter.hex, shooter.heading, target.hex)) {
    return null;
  }

  const altitudeDelta = Math.abs(shooter.altitude - target.altitude);
  if (altitudeDelta > FIRING_TUNING.maxAltitudeDelta) {
    return null;
  }

  const attackAngle = classifyAttackAngle(shooter.hex, shooter.heading, target.hex);
  const targetAspect = classifyTargetAspect(shooter.hex, target.hex, target.heading);
  const quality = shotQuality(range, attackAngle, targetAspect, altitudeDelta);

  return {
    shooterId: shooter.id,
    targetId: target.id,
    range,
    altitudeDelta,
    attackAngle,
    targetAspect,
    quality,
  };
}

export function evaluateFiringOpportunities(
  shooter: AircraftState,
  aircraft: readonly AircraftState[],
  context: FiringContext = {},
): FiringOpportunity[] {
  const opportunities: FiringOpportunity[] = [];
  for (const target of aircraft) {
    const opportunity = evaluateFiringOpportunity(shooter, target, context);
    if (opportunity !== null) {
      opportunities.push(opportunity);
    }
  }
  return opportunities;
}

const QUALITY_RANK: Record<ShotQuality, number> = {
  snapshot: 1,
  good: 2,
  excellent: 3,
};

/** One shot per shooter: best quality, then closest, then target id. */
export function pickBestFiringOpportunity(
  opportunities: readonly FiringOpportunity[],
): FiringOpportunity | undefined {
  const ranked = [...opportunities].sort((a, b) => {
    const qualityDiff = QUALITY_RANK[b.quality] - QUALITY_RANK[a.quality];
    if (qualityDiff !== 0) {
      return qualityDiff;
    }
    if (a.range !== b.range) {
      return a.range - b.range;
    }
    return a.targetId.localeCompare(b.targetId);
  });
  return ranked[0];
}

function toLocalOffset(from: Hex, heading: Direction, to: Hex): Hex {
  return rotateHex(hexSubtract(to, from), -heading);
}

function isLocalForwardCone(local: Hex): boolean {
  if (hexEquals(local, ORIGIN)) {
    return false;
  }
  return local.r <= 0 && local.q + local.r <= 0;
}

function isLocalRearCone(local: Hex): boolean {
  if (hexEquals(local, ORIGIN)) {
    return false;
  }
  return local.r >= 0 && local.q + local.r >= 0;
}

function classifyAttackAngle(from: Hex, heading: Direction, to: Hex): AttackAngle {
  const local = toLocalOffset(from, heading, to);
  return local.q === 0 ? "center" : "edge";
}

/** Where the shooter sits relative to the target's nose/side/tail. */
export function classifyTargetAspect(
  shooterHex: Hex,
  targetHex: Hex,
  targetHeading: Direction,
): TargetAspect {
  const local = toLocalOffset(targetHex, targetHeading, shooterHex);
  if (isLocalForwardCone(local)) {
    return "nose";
  }
  if (isLocalRearCone(local)) {
    return "tail";
  }
  return "side";
}

function shotQuality(
  range: number,
  attackAngle: AttackAngle,
  aspect: TargetAspect,
  altitudeDelta: number,
): ShotQuality {
  let score = FIRING_TUNING.maxRange - range;
  if (attackAngle === "center") {
    score += FIRING_TUNING.centerBonus;
  }
  if (aspect === "tail") {
    score += FIRING_TUNING.tailBonus;
  } else if (aspect === "side") {
    score += FIRING_TUNING.sideBonus;
  }
  if (altitudeDelta > 0) {
    score -= FIRING_TUNING.altitudePenalty;
  }
  if (score <= FIRING_TUNING.snapshotMaxScore) {
    return "snapshot";
  }
  if (score <= FIRING_TUNING.goodMaxScore) {
    return "good";
  }
  return "excellent";
}

function compareHex(a: Hex, b: Hex): number {
  if (a.q !== b.q) {
    return a.q - b.q;
  }
  return a.r - b.r;
}
