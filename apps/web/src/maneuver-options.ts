import {
  ALTITUDE_MAX,
  ALTITUDE_MIN,
  DAMAGE_TUNING,
  calculateManeuverPath,
  effectiveAgility,
  getManeuver,
  isManeuverLegal,
  resolveEnergyDelta,
  type AircraftState,
  type ManeuverDefinition,
  type ManeuverResult,
} from "@aces/game-core";

const HARD_MANEUVER_IDS = new Set(["hard-left", "hard-right", "tight-left", "tight-right"]);
const PRECISION_MANEUVER_IDS = new Set(["slip-left", "slip-right", "tight-left", "tight-right"]);

/** Screen-space slots: 0° = right, 90° = down, matching the spec diagram. */
export const MANEUVER_SLOTS: Readonly<Record<string, { ring: 0 | 1; angleDeg: number; icon: string; short: string }>> = {
  climb: { ring: 1, angleDeg: -90, icon: "△", short: "CLIMB" },
  "tight-left": { ring: 1, angleDeg: -140, icon: "↺", short: "TIGHT L" },
  "tight-right": { ring: 1, angleDeg: -40, icon: "↻", short: "TIGHT R" },
  "hard-left": { ring: 1, angleDeg: 180, icon: "↶", short: "HARD L" },
  "hard-right": { ring: 1, angleDeg: 0, icon: "↷", short: "HARD R" },
  "gentle-left": { ring: 0, angleDeg: -150, icon: "↖", short: "GENTLE L" },
  "gentle-right": { ring: 0, angleDeg: -30, icon: "↗", short: "GENTLE R" },
  "slip-left": { ring: 1, angleDeg: 150, icon: "⟵", short: "SLIP L" },
  "slip-right": { ring: 1, angleDeg: 30, icon: "⟶", short: "SLIP R" },
  "bank-left-dive": { ring: 1, angleDeg: 120, icon: "↙", short: "DIVE L" },
  "bank-right-dive": { ring: 1, angleDeg: 60, icon: "↘", short: "DIVE R" },
  straight: { ring: 0, angleDeg: 90, icon: "↑", short: "STRAIGHT" },
  dive: { ring: 1, angleDeg: 90, icon: "▽", short: "DIVE" },
  "full-throttle": { ring: 0, angleDeg: 90, icon: "⇑", short: "FULL" },
  immelmann: { ring: 1, angleDeg: -90, icon: "↻", short: "IMMELMANN" },
};

export interface ManeuverOption {
  definition: ManeuverDefinition;
  result: ManeuverResult | undefined;
  blocked: string | undefined;
}

export function maneuverSlot(id: string): { ring: 0 | 1; angleDeg: number; icon: string; short: string } {
  return MANEUVER_SLOTS[id] ?? { ring: 0, angleDeg: 0, icon: "•", short: id.toUpperCase() };
}

export function listManeuverOptions(
  aircraft: AircraftState,
  agility: number,
  allowedIds: readonly string[],
): ManeuverOption[] {
  const options: ManeuverOption[] = [];
  for (const id of allowedIds) {
    const definition = getManeuver(id);
    if (definition === undefined) {
      continue;
    }
    const blocked = maneuverBlockedReason(aircraft, definition, agility);
    const result =
      blocked === undefined ? calculateManeuverPath(aircraft, definition, agility) : undefined;
    options.push({ definition, result, blocked });
  }
  return options;
}

export function maneuverBlockedReason(
  aircraft: AircraftState,
  maneuver: ManeuverDefinition,
  agility: number,
): string | undefined {
  if (isManeuverLegal(aircraft, maneuver, agility)) {
    return undefined;
  }
  if (aircraft.destroyed) {
    return "DESTROYED";
  }
  const usableAgility = effectiveAgility(agility, aircraft.damage);
  if (usableAgility < maneuver.minAgility) {
    return "CONTROLS DAMAGED";
  }
  if (maneuver.altitudeDelta > 0 && aircraft.altitude >= ALTITUDE_MAX) {
    return "ALTITUDE LIMIT";
  }
  if (maneuver.altitudeDelta < 0 && aircraft.altitude <= ALTITUDE_MIN) {
    return "ALTITUDE LIMIT";
  }
  if (maneuver.altitudeDelta > 0 && aircraft.damage.engine >= DAMAGE_TUNING.engineClimbBlockLevel) {
    return "ENGINE DAMAGED";
  }
  if (aircraft.damage.wings >= DAMAGE_TUNING.wingsHardManeuverBlockLevel && HARD_MANEUVER_IDS.has(maneuver.id)) {
    return "WINGS DAMAGED";
  }
  if (aircraft.damage.controls >= DAMAGE_TUNING.controlsTurnBlockLevel && hasHeadingChange(maneuver)) {
    return "CONTROLS DAMAGED";
  }
  if (
    aircraft.damage.controls >= DAMAGE_TUNING.controlsPrecisionBlockLevel &&
    PRECISION_MANEUVER_IDS.has(maneuver.id)
  ) {
    return "CONTROLS DAMAGED";
  }
  const energyDelta = resolveEnergyDelta(maneuver, agility, aircraft.damage);
  if (energyDelta < 0 && aircraft.energy < -energyDelta) {
    return "LOW ENERGY";
  }
  return "UNAVAILABLE";
}

function hasHeadingChange(maneuver: ManeuverDefinition): boolean {
  return maneuver.primitives.some((primitive) => primitive.rotate !== 0);
}
