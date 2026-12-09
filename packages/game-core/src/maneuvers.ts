import { createDamageState, type AircraftState, type DamageState } from "./battle";
import { DAMAGE_TUNING, effectiveAgility } from "./combat";
import { getNeighbor, rotateDirection, type Direction, type Hex } from "./hex";
import { ALTITUDE_MAX, ALTITUDE_MIN, clampAltitude, clampEnergy } from "./tuning";

const ZERO_DAMAGE = createDamageState();
const HARD_MANEUVER_IDS = new Set(["hard-left", "hard-right", "tight-left", "tight-right"]);
const PRECISION_MANEUVER_IDS = new Set(["slip-left", "slip-right", "tight-left", "tight-right"]);

type ManeuverAircraft = Pick<AircraftState, "altitude" | "energy"> & {
  damage?: DamageState;
  destroyed?: boolean;
};

export const MANEUVER_TUNING = {
  /** Agility at or above this pays the cheaper hard-turn energy cost (Camel). */
  agileAgilityMin: 3,
  hardTurnEnergyCost: 1,
  hardTurnEnergyCostLowAgility: 2,
} as const;

export interface ManeuverPrimitive {
  rotate: number;
  forward: 0 | 1;
}

/** Data tags — mission/photography logic must use these, never hardcode maneuver ids. */
export type ManeuverTag = "photo-stable";

export interface ManeuverDefinition {
  id: string;
  name: string;
  primitives: readonly ManeuverPrimitive[];
  altitudeDelta: number;
  energyDelta: number;
  energyProfile: "standard" | "hard-turn";
  minAgility: number;
  /** Optional capability tags (e.g. photography-stable flight). */
  tags?: readonly ManeuverTag[];
}


export interface ManeuverStep {
  hex: Hex;
  heading: Direction;
  altitude: number;
  energy: number;
}

export interface ManeuverResult {
  maneuverId: string;
  steps: ManeuverStep[];
  final: ManeuverStep;
  altitudeDelta: number;
  energyDelta: number;
}

export const STRAIGHT: ManeuverDefinition = {
  id: "straight",
  name: "Straight",
  primitives: [
    { rotate: 0, forward: 1 },
    { rotate: 0, forward: 1 },
  ],
  altitudeDelta: 0,
  /** Level flight builds speed back up, so energy is a cycle rather than a one-way drain. */
  energyDelta: 1,
  energyProfile: "standard",
  minAgility: 1,
  /** Level, non-turning path — valid reconnaissance photography pass. */
  tags: ["photo-stable"],
};

export const GENTLE_LEFT: ManeuverDefinition = {
  id: "gentle-left",
  name: "Gentle Left",
  primitives: [
    { rotate: 0, forward: 1 },
    { rotate: -1, forward: 0 },
    { rotate: 0, forward: 1 },
  ],
  altitudeDelta: 0,
  energyDelta: 0,
  energyProfile: "standard",
  minAgility: 1,
};

export const GENTLE_RIGHT: ManeuverDefinition = {
  id: "gentle-right",
  name: "Gentle Right",
  primitives: [
    { rotate: 0, forward: 1 },
    { rotate: 1, forward: 0 },
    { rotate: 0, forward: 1 },
  ],
  altitudeDelta: 0,
  energyDelta: 0,
  energyProfile: "standard",
  minAgility: 1,
};

export const HARD_LEFT: ManeuverDefinition = {
  id: "hard-left",
  name: "Hard Left",
  primitives: [
    { rotate: -1, forward: 0 },
    { rotate: 0, forward: 1 },
    { rotate: -1, forward: 0 },
  ],
  altitudeDelta: 0,
  energyDelta: -1,
  energyProfile: "hard-turn",
  minAgility: 1,
};

export const HARD_RIGHT: ManeuverDefinition = {
  id: "hard-right",
  name: "Hard Right",
  primitives: [
    { rotate: 1, forward: 0 },
    { rotate: 0, forward: 1 },
    { rotate: 1, forward: 0 },
  ],
  altitudeDelta: 0,
  energyDelta: -1,
  energyProfile: "hard-turn",
  minAgility: 1,
};

export const CLIMB: ManeuverDefinition = {
  id: "climb",
  name: "Climb",
  primitives: [{ rotate: 0, forward: 1 }],
  altitudeDelta: 1,
  energyDelta: -1,
  energyProfile: "standard",
  minAgility: 1,
};

export const DIVE: ManeuverDefinition = {
  id: "dive",
  name: "Dive",
  primitives: [
    { rotate: 0, forward: 1 },
    { rotate: 0, forward: 1 },
  ],
  altitudeDelta: -1,
  energyDelta: 1,
  energyProfile: "standard",
  minAgility: 1,
};

export const BANK_LEFT_DIVE: ManeuverDefinition = {
  id: "bank-left-dive",
  name: "Diving Left",
  primitives: [
    { rotate: -1, forward: 1 },
    { rotate: 0, forward: 1 },
  ],
  altitudeDelta: -1,
  energyDelta: 1,
  energyProfile: "standard",
  minAgility: 1,
};

export const BANK_RIGHT_DIVE: ManeuverDefinition = {
  id: "bank-right-dive",
  name: "Diving Right",
  primitives: [
    { rotate: 1, forward: 1 },
    { rotate: 0, forward: 1 },
  ],
  altitudeDelta: -1,
  energyDelta: 1,
  energyProfile: "standard",
  minAgility: 1,
};

export const SLIP_LEFT: ManeuverDefinition = {
  id: "slip-left",
  name: "Sideslip Left",
  primitives: [
    { rotate: -1, forward: 1 },
    { rotate: 1, forward: 1 },
  ],
  altitudeDelta: 0,
  energyDelta: 0,
  energyProfile: "standard",
  minAgility: 1,
};

export const SLIP_RIGHT: ManeuverDefinition = {
  id: "slip-right",
  name: "Sideslip Right",
  primitives: [
    { rotate: 1, forward: 1 },
    { rotate: -1, forward: 1 },
  ],
  altitudeDelta: 0,
  energyDelta: 0,
  energyProfile: "standard",
  minAgility: 1,
};

export const TIGHT_LEFT: ManeuverDefinition = {
  id: "tight-left",
  name: "Tight Left",
  primitives: [
    { rotate: -2, forward: 1 },
    { rotate: 0, forward: 1 },
  ],
  altitudeDelta: 0,
  energyDelta: -1,
  energyProfile: "standard",
  minAgility: 3,
};

export const TIGHT_RIGHT: ManeuverDefinition = {
  id: "tight-right",
  name: "Tight Right",
  primitives: [
    { rotate: 2, forward: 1 },
    { rotate: 0, forward: 1 },
  ],
  altitudeDelta: 0,
  energyDelta: -1,
  energyProfile: "standard",
  minAgility: 3,
};

/** Three hexes dead ahead: a fast, stable type running in a straight line (duel profiles). */
export const FULL_THROTTLE: ManeuverDefinition = {
  id: "full-throttle",
  name: "Full Throttle",
  primitives: [
    { rotate: 0, forward: 1 },
    { rotate: 0, forward: 1 },
    { rotate: 0, forward: 1 },
  ],
  altitudeDelta: 0,
  energyDelta: 0,
  energyProfile: "standard",
  minAgility: 1,
};

/** Half loop and roll out: one hex on, reversed heading, one level higher (duel profiles). */
export const IMMELMANN: ManeuverDefinition = {
  id: "immelmann",
  name: "Immelmann",
  primitives: [
    { rotate: 0, forward: 1 },
    { rotate: 3, forward: 0 },
  ],
  altitudeDelta: 1,
  energyDelta: -2,
  energyProfile: "standard",
  minAgility: 1,
};

export const PROTOTYPE_MANEUVERS: readonly ManeuverDefinition[] = [
  STRAIGHT,
  GENTLE_LEFT,
  GENTLE_RIGHT,
  HARD_LEFT,
  HARD_RIGHT,
  CLIMB,
  DIVE,
  BANK_LEFT_DIVE,
  BANK_RIGHT_DIVE,
  SLIP_LEFT,
  SLIP_RIGHT,
  TIGHT_LEFT,
  TIGHT_RIGHT,
  FULL_THROTTLE,
  IMMELMANN,
];

export const PROTOTYPE_MANEUVER_IDS: readonly string[] = PROTOTYPE_MANEUVERS.map(
  (maneuver) => maneuver.id,
);

export function getManeuver(id: string): ManeuverDefinition | undefined {
  return PROTOTYPE_MANEUVERS.find((maneuver) => maneuver.id === id);
}

export function maneuverHasTag(maneuver: ManeuverDefinition, tag: ManeuverTag | string): boolean {
  return maneuver.tags?.includes(tag as ManeuverTag) === true;
}

/** True when every id resolves and carries `tag` (empty list ⇒ false). */
export function maneuversAllHaveTag(
  maneuverIds: readonly string[],
  tag: ManeuverTag | string,
): boolean {
  if (maneuverIds.length === 0) {
    return false;
  }
  return maneuverIds.every((id) => {
    const maneuver = getManeuver(id);
    return maneuver !== undefined && maneuverHasTag(maneuver, tag);
  });
}

export function resolveEnergyDelta(
  maneuver: ManeuverDefinition,
  agility: number,
  damage: DamageState = ZERO_DAMAGE,
): number {
  const usableAgility = effectiveAgility(agility, damage);
  let delta =
    maneuver.energyProfile === "hard-turn"
      ? usableAgility >= MANEUVER_TUNING.agileAgilityMin
        ? -MANEUVER_TUNING.hardTurnEnergyCost
        : -MANEUVER_TUNING.hardTurnEnergyCostLowAgility
      : maneuver.energyDelta;
  if (delta < 0 && damage.engine >= DAMAGE_TUNING.engineEnergyPenaltyLevel) {
    delta -= 1;
  }
  return delta;
}

export function isManeuverLegal(
  aircraft: ManeuverAircraft,
  maneuver: ManeuverDefinition,
  agility: number,
): boolean {
  if (aircraft.destroyed === true) {
    return false;
  }
  const damage = aircraft.damage ?? ZERO_DAMAGE;
  const usableAgility = effectiveAgility(agility, damage);
  if (usableAgility < maneuver.minAgility) {
    return false;
  }
  if (maneuver.altitudeDelta > 0 && aircraft.altitude >= ALTITUDE_MAX) {
    return false;
  }
  if (maneuver.altitudeDelta < 0 && aircraft.altitude <= ALTITUDE_MIN) {
    return false;
  }
  if (
    maneuver.altitudeDelta > 0 &&
    damage.engine >= DAMAGE_TUNING.engineClimbBlockLevel
  ) {
    return false;
  }
  if (
    damage.wings >= DAMAGE_TUNING.wingsHardManeuverBlockLevel &&
    HARD_MANEUVER_IDS.has(maneuver.id)
  ) {
    return false;
  }
  if (
    damage.controls >= DAMAGE_TUNING.controlsTurnBlockLevel &&
    hasHeadingChange(maneuver)
  ) {
    return false;
  }
  if (
    damage.controls >= DAMAGE_TUNING.controlsPrecisionBlockLevel &&
    PRECISION_MANEUVER_IDS.has(maneuver.id)
  ) {
    return false;
  }
  const energyDelta = resolveEnergyDelta(maneuver, agility, damage);
  if (energyDelta < 0 && aircraft.energy < -energyDelta) {
    return false;
  }
  return true;
}

export function availableManeuvers(
  aircraft: ManeuverAircraft,
  agility: number,
  allowedIds: readonly string[],
  catalog: readonly ManeuverDefinition[] = PROTOTYPE_MANEUVERS,
): ManeuverDefinition[] {
  return catalog.filter(
    (maneuver) => allowedIds.includes(maneuver.id) && isManeuverLegal(aircraft, maneuver, agility),
  );
}

export type ManeuverPose = Pick<AircraftState, "hex" | "heading" | "altitude" | "energy"> & {
  damage?: DamageState;
  destroyed?: boolean;
};

export function calculateManeuverPath(
  aircraft: ManeuverPose,
  maneuver: ManeuverDefinition,
  agility: number,
): ManeuverResult | undefined {
  if (!isManeuverLegal(aircraft, maneuver, agility)) {
    return undefined;
  }

  const energyDelta = resolveEnergyDelta(maneuver, agility, aircraft.damage ?? ZERO_DAMAGE);
  const finalAltitude = clampAltitude(aircraft.altitude + maneuver.altitudeDelta);
  const finalEnergy = clampEnergy(aircraft.energy + energyDelta);

  let currentHex = { q: aircraft.hex.q, r: aircraft.hex.r };
  let currentHeading = aircraft.heading;
  const steps: ManeuverStep[] = [];

  for (const [index, primitive] of maneuver.primitives.entries()) {
    if (primitive.rotate !== 0) {
      currentHeading = rotateDirection(currentHeading, primitive.rotate);
    }
    if (primitive.forward === 1) {
      currentHex = getNeighbor(currentHex, currentHeading);
    }
    const isLast = index === maneuver.primitives.length - 1;
    steps.push({
      hex: { q: currentHex.q, r: currentHex.r },
      heading: currentHeading,
      altitude: isLast ? finalAltitude : aircraft.altitude,
      energy: isLast ? finalEnergy : aircraft.energy,
    });
  }

  const final = steps[steps.length - 1];
  if (final === undefined) {
    return undefined;
  }

  return {
    maneuverId: maneuver.id,
    steps,
    final,
    altitudeDelta: finalAltitude - aircraft.altitude,
    energyDelta: finalEnergy - aircraft.energy,
  };
}

/**
 * Chains full maneuvers end-to-end. Each id must be legal at the pose after prior segments.
 * Returns undefined if the queue is empty or any segment is illegal / unknown.
 */
export function calculateManeuverQueuePath(
  aircraft: ManeuverPose,
  maneuverIds: readonly string[],
  agility: number,
  allowedIds: readonly string[],
): ManeuverResult | undefined {
  if (maneuverIds.length === 0) {
    return undefined;
  }

  let pose = copyManeuverPose(aircraft);
  const steps: ManeuverStep[] = [];
  const startAltitude = aircraft.altitude;
  const startEnergy = aircraft.energy;

  for (const id of maneuverIds) {
    if (!allowedIds.includes(id)) {
      return undefined;
    }
    const maneuver = getManeuver(id);
    if (maneuver === undefined) {
      return undefined;
    }
    const segment = calculateManeuverPath(pose, maneuver, agility);
    if (segment === undefined) {
      return undefined;
    }
    steps.push(...segment.steps);
    pose = copyManeuverPose({
      hex: { q: segment.final.hex.q, r: segment.final.hex.r },
      heading: segment.final.heading,
      altitude: segment.final.altitude,
      energy: segment.final.energy,
      ...(aircraft.damage !== undefined ? { damage: aircraft.damage } : {}),
      ...(aircraft.destroyed !== undefined ? { destroyed: aircraft.destroyed } : {}),
    });
  }

  const final = steps[steps.length - 1];
  if (final === undefined) {
    return undefined;
  }

  return {
    maneuverId: maneuverIds.join("+"),
    steps,
    final,
    altitudeDelta: final.altitude - startAltitude,
    energyDelta: final.energy - startEnergy,
  };
}

function copyManeuverPose(source: ManeuverPose): ManeuverPose {
  const pose: ManeuverPose = {
    hex: { q: source.hex.q, r: source.hex.r },
    heading: source.heading,
    altitude: source.altitude,
    energy: source.energy,
  };
  if (source.damage !== undefined) {
    pose.damage = source.damage;
  }
  if (source.destroyed !== undefined) {
    pose.destroyed = source.destroyed;
  }
  return pose;
}

function hasHeadingChange(maneuver: ManeuverDefinition): boolean {
  return maneuver.primitives.some((primitive) => primitive.rotate !== 0);
}
