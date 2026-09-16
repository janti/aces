/**
 * Aircraft type definitions. Combat code must look these up by typeId
 * and must not branch on specific ids such as "sopwith-camel".
 */
import { type AircraftCapabilities } from "@aces/game-core";

export interface AircraftTypeDefinition {
  readonly id: string;
  readonly name: string;
  readonly maxAmmo: number;
  /** Higher = cheaper hard turns. */
  readonly agility: number;
  /** Higher = more stable general-purpose handling. Unused in Milestone 1. */
  readonly stability: number;
  readonly maneuverIds: readonly string[];
}

const SHARED_MANEUVER_IDS: readonly string[] = [
  "straight",
  "gentle-left",
  "gentle-right",
  "hard-left",
  "hard-right",
  "climb",
  "dive",
  "bank-left-dive",
  "bank-right-dive",
  "slip-left",
  "slip-right",
];

export const SOPWITH_CAMEL: AircraftTypeDefinition = {
  id: "sopwith-camel",
  name: "Sopwith Camel",
  maxAmmo: 10,
  agility: 3,
  stability: 1,
  maneuverIds: [...SHARED_MANEUVER_IDS, "tight-left", "tight-right"],
};

export const ALBATROS_DV: AircraftTypeDefinition = {
  id: "albatros-dv",
  name: "Albatros D.V",
  maxAmmo: 10,
  agility: 2,
  stability: 2,
  maneuverIds: SHARED_MANEUVER_IDS,
};

const AIRCRAFT_TYPES: Readonly<Record<string, AircraftTypeDefinition>> = {
  [SOPWITH_CAMEL.id]: SOPWITH_CAMEL,
  [ALBATROS_DV.id]: ALBATROS_DV,
};

export function getAircraftType(typeId: string): AircraftTypeDefinition | undefined {
  return AIRCRAFT_TYPES[typeId];
}

export function getAircraftCapabilities(typeId: string): AircraftCapabilities | undefined {
  const aircraftType = getAircraftType(typeId);
  if (aircraftType === undefined) {
    return undefined;
  }
  return {
    agility: aircraftType.agility,
    maneuverIds: aircraftType.maneuverIds,
  };
}

export function listAircraftTypes(): readonly AircraftTypeDefinition[] {
  return [SOPWITH_CAMEL, ALBATROS_DV];
}
