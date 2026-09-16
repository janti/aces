import {
  createBattle,
  createRng,
  spawnForces,
  type BattleState,
} from "@aces/game-core";
import { ALBATROS_DV, SOPWITH_CAMEL } from "@aces/game-data";
import { BOARD_COLUMNS, BOARD_ROWS } from "./config";

export const SCENARIO_KINDS = ["1v1", "2v2"] as const;
export type ScenarioKind = (typeof SCENARIO_KINDS)[number];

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

export function createPrototypeBattle(kind: ScenarioKind, seed: number = nextBattleSeed()): BattleState {
  const rng = createRng(seed);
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
      members: [albatros("albatros-1", 3)],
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
      members: [albatros("albatros-1", 3), albatros("albatros-2")],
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

function albatros(id: string, altitude = 2) {
  return {
    id,
    side: "central" as const,
    typeId: ALBATROS_DV.id,
    altitude,
    energy: 2,
    ammo: ALBATROS_DV.maxAmmo,
  };
}
