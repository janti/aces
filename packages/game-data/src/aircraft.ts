/**
 * Aircraft type definitions. Combat code must look these up by typeId
 * and must not branch on specific ids such as "sopwith-camel".
 */
import {
  DAMAGE_COMPONENTS,
  type AircraftCapabilities,
  type DamageComponent,
  type WeaponMountDefinition,
} from "@aces/game-core";

export interface AircraftTypeDefinition {
  readonly id: string;
  readonly name: string;
  readonly maxAmmo: number;
  /** Rear-flexible ammo; 0 when the type has no rear mount. */
  readonly maxRearAmmo: number;
  /** Higher = cheaper hard turns. */
  readonly agility: number;
  /** Higher = more stable general-purpose / recon handling. */
  readonly stability: number;
  readonly maneuverIds: readonly string[];
  /** Full maneuvers queued per planning turn (Camel 3, Albatros/R.E.8 2). */
  readonly maneuversPerTurn: number;
  readonly weaponMounts: readonly WeaponMountDefinition[];
  readonly damageComponents: readonly DamageComponent[];
  /** Soft tags for missions (e.g. reconnaissance). Never branch combat on typeId. */
  readonly tags: readonly string[];
}

const FIGHTER_MANEUVER_IDS: readonly string[] = [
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

/** Slower two-seater set: no tight turns; hard turns remain but cost more via low agility. */
const RECON_MANEUVER_IDS: readonly string[] = [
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

const FIGHTER_FORWARD: WeaponMountDefinition = {
  id: "forward-fixed",
  kind: "forward_fixed",
  arc: "forward",
  ammoPool: "primary",
};

const RE8_FORWARD: WeaponMountDefinition = {
  id: "forward-vg",
  kind: "forward_fixed",
  arc: "forward",
  ammoPool: "primary",
};

const RE8_REAR: WeaponMountDefinition = {
  id: "rear-lewis",
  kind: "rear_flexible",
  arc: "rear",
  ammoPool: "rear",
  requiresObserver: true,
};

const FIGHTER_DAMAGE: readonly DamageComponent[] = [...DAMAGE_COMPONENTS];
const TWO_SEATER_DAMAGE: readonly DamageComponent[] = [...DAMAGE_COMPONENTS, "observer"];

export const SOPWITH_CAMEL: AircraftTypeDefinition = {
  id: "sopwith-camel",
  name: "Sopwith Camel",
  maxAmmo: 10,
  maxRearAmmo: 0,
  agility: 3,
  stability: 1,
  maneuverIds: [...FIGHTER_MANEUVER_IDS, "tight-left", "tight-right"],
  maneuversPerTurn: 3,
  weaponMounts: [FIGHTER_FORWARD],
  damageComponents: FIGHTER_DAMAGE,
  tags: ["fighter"],
};

export const ALBATROS_DV: AircraftTypeDefinition = {
  id: "albatros-dv",
  name: "Albatros D.V",
  maxAmmo: 10,
  maxRearAmmo: 0,
  agility: 2,
  stability: 2,
  maneuverIds: FIGHTER_MANEUVER_IDS,
  maneuversPerTurn: 2,
  weaponMounts: [FIGHTER_FORWARD],
  damageComponents: FIGHTER_DAMAGE,
  tags: ["fighter"],
};

/**
 * Royal Aircraft Factory R.E.8 — two-seat reconnaissance.
 * Lower agility than fighters; pilot + observer; forward Vickers + rear Lewis.
 */
export const RE8: AircraftTypeDefinition = {
  id: "re8",
  name: "R.E.8",
  maxAmmo: 6,
  maxRearAmmo: 8,
  agility: 1,
  stability: 3,
  maneuverIds: RECON_MANEUVER_IDS,
  maneuversPerTurn: 2,
  weaponMounts: [RE8_FORWARD, RE8_REAR],
  damageComponents: TWO_SEATER_DAMAGE,
  tags: ["reconnaissance", "two-seater"],
};

const AIRCRAFT_TYPES: Readonly<Record<string, AircraftTypeDefinition>> = {
  [SOPWITH_CAMEL.id]: SOPWITH_CAMEL,
  [ALBATROS_DV.id]: ALBATROS_DV,
  [RE8.id]: RE8,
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
    maneuversPerTurn: aircraftType.maneuversPerTurn,
    weaponMounts: aircraftType.weaponMounts,
    damageComponents: aircraftType.damageComponents,
  };
}

export function listAircraftTypes(): readonly AircraftTypeDefinition[] {
  return [SOPWITH_CAMEL, ALBATROS_DV, RE8];
}

export function aircraftHasTag(typeId: string, tag: string): boolean {
  return getAircraftType(typeId)?.tags.includes(tag) === true;
}
