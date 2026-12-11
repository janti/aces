import {
  createAircraft,
  createBattle,
  createRng,
  oddQOffsetToAxial,
  spawnForces,
  type BattleState,
} from "@aces/game-core";
import { ALBATROS_DV, SOPWITH_CAMEL } from "@aces/game-data";
import { BOARD_COLUMNS, BOARD_ROWS } from "./config";

export type DebugBattleKind = "altitude" | "combat";

export const SCENARIO_KINDS = ["1v1", "2v2", "duel", "duel3"] as const;

/** Duel ("air chess") board: smaller, so the two aircraft meet within a few moves. */
export const DUEL_BOARD = { columns: 16, rows: 12 } as const;
/** 3v3 air chess: room for two flights of three without crowding. */
export const DUEL3_BOARD = { columns: 20, rows: 14 } as const;
export type ScenarioKind = (typeof SCENARIO_KINDS)[number];

/** Air chess scenarios use the alternating duel rules instead of simultaneous turns. */
export function isDuelScenario(kind: ScenarioKind | undefined): boolean {
  return kind === "duel" || kind === "duel3";
}

let battleSerial = 0;

/** Fresh seed for a new layout. Combat still uses BattleState.seed. */
export function nextBattleSeed(): number {
  battleSerial += 1;
  return (Date.now() + battleSerial * 1_000_003) >>> 0;
}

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
  const rng = createRng(seed);
  if (kind === "duel" || kind === "duel3") {
    const board = kind === "duel" ? DUEL_BOARD : DUEL3_BOARD;
    const forces = kind === "duel" ? oneVOneForces() : threeVThreeForces();
    return createBattle({
      columns: board.columns,
      rows: board.rows,
      seed,
      aircraft: spawnForces(board.columns, board.rows, forces, rng),
    });
  }
  const aircraft =
    kind === "2v2"
      ? spawnForces(BOARD_COLUMNS, BOARD_ROWS, twoVTwoForces(), rng)
      : spawnForces(BOARD_COLUMNS, BOARD_ROWS, oneVOneForces(), rng);
  return createBattle({
    columns: BOARD_COLUMNS,
    rows: BOARD_ROWS,
    seed,
    aircraft,
  });
}

function oneVOneForces() {
  return [
    {
      layout: "scatter" as const,
      members: [camel("camel-1")],
    },
    {
      layout: "scatter" as const,
      members: [albatros("albatros-1")],
    },
  ];
}

function twoVTwoForces() {
  return [
    {
      layout: "pair" as const,
      members: [camel("camel-1"), camel("camel-2")],
    },
    {
      layout: "pair" as const,
      members: [albatros("albatros-1"), albatros("albatros-2")],
    },
  ];
}

function threeVThreeForces() {
  return [
    {
      layout: "pair" as const,
      members: [camel("camel-1"), camel("camel-2"), camel("camel-3")],
    },
    {
      layout: "pair" as const,
      members: [albatros("albatros-1"), albatros("albatros-2"), albatros("albatros-3")],
    },
  ];
}

function camel(id: string) {
  return {
    id,
    side: "allied" as const,
    typeId: SOPWITH_CAMEL.id,
    altitude: 2,
    energy: 2,
    ammo: SOPWITH_CAMEL.maxAmmo,
  };
}

function albatros(id: string) {
  return {
    id,
    side: "central" as const,
    typeId: ALBATROS_DV.id,
    altitude: 2,
    energy: 2,
    ammo: ALBATROS_DV.maxAmmo,
  };
}

/** Debug-only layout: five aircraft at ALT 0–4, spaced on the board. */
export function createAltitudeDemoBattle(seed = 1): BattleState {
  return createBattle({
    columns: BOARD_COLUMNS,
    rows: BOARD_ROWS,
    seed,
    aircraft: [0, 1, 2, 3, 4].map((altitude) =>
      createAircraft({
        id:
          altitude % 2 === 0 ? `camel-alt-${String(altitude)}` : `albatros-alt-${String(altitude)}`,
        side: altitude % 2 === 0 ? "allied" : "central",
        typeId: altitude % 2 === 0 ? SOPWITH_CAMEL.id : ALBATROS_DV.id,
        hex: oddQOffsetToAxial(8 + altitude * 2, 11),
        heading: 0,
        altitude,
        energy: 2,
        ammo: 10,
      }),
    ),
  });
}

/** Debug-only head-on pair for presentation combat playback. */
export function createCombatFeelDemoBattle(seed = 1): BattleState {
  return createBattle({
    columns: BOARD_COLUMNS,
    rows: BOARD_ROWS,
    seed,
    aircraft: [
      createAircraft({
        id: "camel-1",
        side: "allied",
        typeId: SOPWITH_CAMEL.id,
        hex: oddQOffsetToAxial(14, 12),
        heading: 0,
        altitude: 2,
        energy: 2,
        ammo: SOPWITH_CAMEL.maxAmmo,
      }),
      createAircraft({
        id: "albatros-1",
        side: "central",
        typeId: ALBATROS_DV.id,
        hex: oddQOffsetToAxial(14, 3),
        heading: 3,
        altitude: 2,
        energy: 2,
        ammo: ALBATROS_DV.maxAmmo,
      }),
    ],
  });
}
