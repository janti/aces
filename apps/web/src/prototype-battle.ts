import {
  createBattle,
  createDuel,
  createRng,
  generateDuelClouds,
  spawnForces,
  type BattleState,
  type DuelState,
  type SpawnMember,
} from "@aces/game-core";
import { ALBATROS_DV, FOKKER_DR1, SOPWITH_CAMEL, SPAD_XIII, getDuelProfile } from "@aces/game-data";
import { BOARD_COLUMNS, BOARD_ROWS } from "./config";

export const SCENARIO_KINDS = ["1v1", "2v2", "4v4"] as const;
export type ScenarioKind = (typeof SCENARIO_KINDS)[number];

export interface ScenarioDefinition {
  readonly kind: ScenarioKind;
  readonly name: string;
  readonly columns: number;
  readonly rows: number;
  /** Allied type ids, in callsign order. */
  readonly allied: readonly string[];
  readonly central: readonly string[];
}

/** Boards grow with the flights, so both sides meet within a few moves. */
export const SCENARIOS: Readonly<Record<ScenarioKind, ScenarioDefinition>> = {
  "1v1": {
    kind: "1v1",
    name: "Duel",
    columns: 16,
    rows: 12,
    allied: [SOPWITH_CAMEL.id],
    central: [ALBATROS_DV.id],
  },
  "2v2": {
    kind: "2v2",
    name: "Patrol",
    columns: 18,
    rows: 13,
    allied: [SOPWITH_CAMEL.id, SPAD_XIII.id],
    central: [ALBATROS_DV.id, FOKKER_DR1.id],
  },
  "4v4": {
    kind: "4v4",
    name: "Squadron",
    columns: 22,
    rows: 15,
    allied: [SOPWITH_CAMEL.id, SOPWITH_CAMEL.id, SOPWITH_CAMEL.id, SPAD_XIII.id],
    central: [ALBATROS_DV.id, ALBATROS_DV.id, ALBATROS_DV.id, FOKKER_DR1.id],
  },
};

export function isScenarioKind(value: string): value is ScenarioKind {
  return (SCENARIO_KINDS as readonly string[]).includes(value);
}

let battleSerial = 0;

/** Fresh seed for a new layout. */
export function nextBattleSeed(): number {
  battleSerial += 1;
  return (Date.now() + battleSerial * 1_000_003) >>> 0;
}

/** Placeholder board shown behind the battle picker. */
export function createEmptyBoard(): BattleState {
  return createBattle({
    columns: BOARD_COLUMNS,
    rows: BOARD_ROWS,
    seed: 1,
    aircraft: [],
  });
}

export function createPrototypeBattle(
  kind: ScenarioKind,
  seed: number = nextBattleSeed(),
): BattleState {
  const scenario = SCENARIOS[kind];
  const rng = createRng(seed);
  // Flights of up to two (a lead and a wingman); bigger sides fly several flights.
  const flights = (side: "allied" | "central", typeIds: readonly string[]) => {
    const members = memberIds(typeIds).map((id, index): SpawnMember => ({
      id,
      side,
      typeId: typeIds[index] ?? "",
      altitude: 2,
      energy: 2,
      ammo: 10,
    }));
    const groups = [];
    for (let index = 0; index < members.length; index += 2) {
      const group = members.slice(index, index + 2);
      groups.push({
        layout: group.length === 1 ? ("scatter" as const) : ("pair" as const),
        members: group,
      });
    }
    return groups;
  };
  return createBattle({
    columns: scenario.columns,
    rows: scenario.rows,
    seed,
    aircraft: spawnForces(
      scenario.columns,
      scenario.rows,
      [...flights("allied", scenario.allied), ...flights("central", scenario.central)],
      rng,
    ),
  });
}

/** Separate stream from the spawn, so cloud layouts do not shift the aircraft. */
const CLOUD_SEED_SALT = 0x9e3779b9;

/** A ready-to-play scenario: aircraft from `createPrototypeBattle`, plus seeded clouds. */
export function createScenarioDuel(kind: ScenarioKind, seed: number = nextBattleSeed()): DuelState {
  const battle = createPrototypeBattle(kind, seed);
  const clouds = generateDuelClouds(battle, createRng((seed ^ CLOUD_SEED_SALT) >>> 0));
  return createDuel(battle, getDuelProfile, clouds);
}

/** Stable ids per type: "sopwith-camel-1", "sopwith-camel-2", "spad-xiii-1". */
function memberIds(typeIds: readonly string[]): string[] {
  const counts = new Map<string, number>();
  return typeIds.map((typeId) => {
    const next = (counts.get(typeId) ?? 0) + 1;
    counts.set(typeId, next);
    return `${typeId}-${String(next)}`;
  });
}
