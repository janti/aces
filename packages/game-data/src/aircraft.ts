/**
 * Aircraft type definitions. Combat code must look these up by typeId
 * and must not branch on specific ids such as "sopwith-camel".
 */
import {
  DAMAGE_COMPONENTS,
  type AircraftCapabilities,
  type DamageComponent,
  type DuelProfile,
  type WeaponMountDefinition,
} from "@aces/game-core";

export interface AircraftTypeDefinition {
  readonly id: string;
  readonly name: string;
  /** Short name for tight UI text ("Camel", "Dr.I"). */
  readonly shortName: string;
  /** One-line role shown on the aircraft card. */
  readonly role: string;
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
  /** Duel ("air chess") traits; omitted for types that do not fly duels. */
  readonly duel?: DuelTraits;
}

/** Duel-mode traits. Agility comes from the type itself. */
export type DuelTraits = Omit<DuelProfile, "agility">;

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
  shortName: "Camel",
  role: "Turn fighter: hard turns both ways, tight right",
  maxAmmo: 10,
  maxRearAmmo: 0,
  agility: 3,
  stability: 1,
  maneuverIds: [...FIGHTER_MANEUVER_IDS, "tight-left", "tight-right"],
  maneuversPerTurn: 3,
  weaponMounts: [FIGHTER_FORWARD],
  damageComponents: FIGHTER_DAMAGE,
  tags: ["fighter"],
  duel: {
    // The turn fighter: hard turns both ways, and the rotary's torque gives a tight right only.
    maneuverIds: [
      "straight",
      "gentle-left",
      "gentle-right",
      "hard-left",
      "hard-right",
      "tight-right",
      "climb",
      "dive",
      "immelmann",
    ],
    hitPoints: 3,
    gunRange: 3,
    gunEdgeRange: 2,
  },
};

export const ALBATROS_DV: AircraftTypeDefinition = {
  id: "albatros-dv",
  name: "Albatros D.V",
  shortName: "Albatros",
  role: "Energy fighter: full throttle and diving turns",
  maxAmmo: 10,
  maxRearAmmo: 0,
  agility: 2,
  stability: 2,
  maneuverIds: FIGHTER_MANEUVER_IDS,
  maneuversPerTurn: 2,
  weaponMounts: [FIGHTER_FORWARD],
  damageComponents: FIGHTER_DAMAGE,
  tags: ["fighter"],
  duel: {
    // The energy fighter: fast in a straight line and in the dive, wide turns only.
    maneuverIds: [
      "straight",
      "full-throttle",
      "gentle-left",
      "gentle-right",
      "climb",
      "dive",
      "bank-left-dive",
      "bank-right-dive",
      "immelmann",
    ],
    hitPoints: 3,
    gunRange: 3,
    gunEdgeRange: 2,
  },
};

/**
 * SPAD XIII: the fast diver. Full throttle, diving turns and the Immelmann,
 * but no level turns at all: it fights by running, diving and reversing.
 */
export const SPAD_XIII: AircraftTypeDefinition = {
  id: "spad-xiii",
  name: "SPAD XIII",
  shortName: "SPAD",
  role: "Fast diver: full throttle and diving turns, no level turns",
  maxAmmo: 10,
  maxRearAmmo: 0,
  agility: 2,
  stability: 3,
  maneuverIds: FIGHTER_MANEUVER_IDS,
  maneuversPerTurn: 2,
  weaponMounts: [FIGHTER_FORWARD],
  damageComponents: FIGHTER_DAMAGE,
  tags: ["fighter"],
  duel: {
    maneuverIds: [
      "straight",
      "full-throttle",
      "climb",
      "dive",
      "bank-left-dive",
      "bank-right-dive",
      "immelmann",
    ],
    hitPoints: 3,
    gunRange: 3,
    gunEdgeRange: 2,
  },
};

/**
 * Fokker Dr.I triplane: turns tighter than anything else both ways, but it is
 * slow and cannot dive, and its guns reach only two hexes down the nose.
 */
export const FOKKER_DR1: AircraftTypeDefinition = {
  id: "fokker-dr1",
  name: "Fokker Dr.I",
  shortName: "Dr.I",
  role: "Triplane dogfighter: tight turns both ways, short guns, no dive",
  maxAmmo: 10,
  maxRearAmmo: 0,
  agility: 3,
  stability: 1,
  maneuverIds: [...FIGHTER_MANEUVER_IDS, "tight-left", "tight-right"],
  maneuversPerTurn: 3,
  weaponMounts: [FIGHTER_FORWARD],
  damageComponents: FIGHTER_DAMAGE,
  tags: ["fighter"],
  duel: {
    maneuverIds: [
      "straight",
      "gentle-left",
      "gentle-right",
      "hard-left",
      "hard-right",
      "tight-left",
      "tight-right",
      "climb",
      "immelmann",
    ],
    hitPoints: 3,
    gunRange: 2,
    gunEdgeRange: 2,
  },
};

/**
 * Royal Aircraft Factory R.E.8 — two-seat reconnaissance.
 * Lower agility than fighters; pilot + observer; forward Vickers + rear Lewis.
 */
export const RE8: AircraftTypeDefinition = {
  id: "re8",
  name: "R.E.8",
  shortName: "R.E.8",
  role: "Two-seat reconnaissance",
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
  [SPAD_XIII.id]: SPAD_XIII,
  [FOKKER_DR1.id]: FOKKER_DR1,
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

/** Duel profile for a type, or undefined when the type has no duel traits. */
export function getDuelProfile(typeId: string): DuelProfile | undefined {
  const aircraftType = getAircraftType(typeId);
  if (aircraftType?.duel === undefined) {
    return undefined;
  }
  return { ...aircraftType.duel, agility: aircraftType.agility };
}

export function listAircraftTypes(): readonly AircraftTypeDefinition[] {
  return [SOPWITH_CAMEL, ALBATROS_DV, SPAD_XIII, FOKKER_DR1, RE8];
}

export function aircraftHasTag(typeId: string, tag: string): boolean {
  return getAircraftType(typeId)?.tags.includes(tag) === true;
}
