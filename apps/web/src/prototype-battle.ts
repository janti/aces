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
  const roster = (typeIds: readonly string[]) =>
    memberIds(typeIds).map((id, index) => ({ id, typeId: typeIds[index] ?? "" }));
  return createRosterBattle(
    scenario.columns,
    scenario.rows,
    roster(scenario.allied),
    roster(scenario.central),
    seed,
  );
}

export interface RosterEntry {
  readonly id: string;
  readonly typeId: string;
}

/** Board size for the bigger side: the scenario boards, so fights stay as close. */
export function boardForFlightSize(size: number): { columns: number; rows: number } {
  if (size <= 1) {
    return { columns: SCENARIOS["1v1"].columns, rows: SCENARIOS["1v1"].rows };
  }
  if (size === 2) {
    return { columns: SCENARIOS["2v2"].columns, rows: SCENARIOS["2v2"].rows };
  }
  if (size === 3) {
    return { columns: 20, rows: 14 };
  }
  return { columns: SCENARIOS["4v4"].columns, rows: SCENARIOS["4v4"].rows };
}

/** Spawn two sides from explicit rosters, in flights of up to two (a lead and a wingman). */
export function createRosterBattle(
  columns: number,
  rows: number,
  allied: readonly RosterEntry[],
  central: readonly RosterEntry[],
  seed: number,
): BattleState {
  const rng = createRng(seed);
  const flights = (side: "allied" | "central", roster: readonly RosterEntry[]) => {
    const members = roster.map((entry): SpawnMember => ({
      id: entry.id,
      side,
      typeId: entry.typeId,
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
    columns,
    rows,
    seed,
    aircraft: spawnForces(
      columns,
      rows,
      [...flights("allied", allied), ...flights("central", central)],
      rng,
    ),
  });
}

/** Separate stream from the spawn, so cloud layouts do not shift the aircraft. */
const CLOUD_SEED_SALT = 0x9e3779b9;

/** A ready-to-play scenario: aircraft from `createPrototypeBattle`, plus seeded clouds. */
export function createScenarioDuel(kind: ScenarioKind, seed: number = nextBattleSeed()): DuelState {
  return withClouds(createPrototypeBattle(kind, seed));
}

/** Duel state for a spawned battle, with seeded clouds from the battle's seed. */
export function withClouds(battle: BattleState): DuelState {
  const clouds = generateDuelClouds(battle, createRng((battle.seed ^ CLOUD_SEED_SALT) >>> 0));
  return createDuel(battle, getDuelProfile, clouds);
}

/** Stable ids per type: "sopwith-camel-1", "sopwith-camel-2", "spad-xiii-1". */
export function memberIds(typeIds: readonly string[]): string[] {
  const counts = new Map<string, number>();
  return typeIds.map((typeId) => {
    const next = (counts.get(typeId) ?? 0) + 1;
    counts.set(typeId, next);
    return `${typeId}-${String(next)}`;
  });
}
