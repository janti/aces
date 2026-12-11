import {
  axialToOddQOffset,
  frontLineRows,
  hexDistance,
  isOnBattleBoard,
  livingAircraft,
  spawnColumnMargin,
  SPAWN_TUNING,
} from "@aces/game-core";
import { FOKKER_DR1, getDuelProfile, SOPWITH_CAMEL, SPAD_XIII } from "@aces/game-data";
import { describe, expect, it } from "vitest";
import {
  createPrototypeBattle,
  createScenarioDuel,
  SCENARIO_KINDS,
  SCENARIOS,
} from "./prototype-battle";

describe("createPrototypeBattle", () => {
  it("builds a 1v1 Camel vs Albatros", () => {
    const state = createPrototypeBattle("1v1", 1);
    expect(livingAircraft(state, "allied")).toHaveLength(1);
    expect(livingAircraft(state, "central")).toHaveLength(1);
    expect(state.aircraft.map((aircraft) => aircraft.id)).toEqual([
      "sopwith-camel-1",
      "albatros-dv-1",
    ]);
    expect(state.columns).toBe(16);
    expect(state.rows).toBe(12);
    expect(state.aircraft.every((aircraft) => aircraft.ammo === SOPWITH_CAMEL.maxAmmo)).toBe(true);
    expect(
      state.aircraft.every((aircraft) => isInset(aircraft.hex, state.columns, state.rows)),
    ).toBe(true);
    expect(state.seed).toBe(1);
    expectFrontFacing(state);
    expectSameStartingAltitude(state);
  });

  it("builds a 2v2 with each side as a mixed pair flight", () => {
    const state = createPrototypeBattle("2v2", 11);
    expect(state.aircraft.map((aircraft) => aircraft.typeId)).toContain(SPAD_XIII.id);
    expect(state.aircraft.map((aircraft) => aircraft.typeId)).toContain(FOKKER_DR1.id);
    const camels = livingAircraft(state, "allied");
    const enemies = livingAircraft(state, "central");
    expect(camels).toHaveLength(2);
    expect(enemies).toHaveLength(2);
    expectPair(camels);
    expectPair(enemies);
    expect(
      state.aircraft.every((aircraft) => isOnBattleBoard(aircraft.hex, state.columns, state.rows)),
    ).toBe(true);
    expect(
      state.aircraft.every((aircraft) => isInset(aircraft.hex, state.columns, state.rows)),
    ).toBe(true);
    expectFrontFacing(state);
    expectSameStartingAltitude(state);
  });

  it("repeats the same start for the same seed", () => {
    expect(createPrototypeBattle("2v2", 9)).toEqual(createPrototypeBattle("2v2", 9));
  });
});

function expectSameStartingAltitude(state: ReturnType<typeof createPrototypeBattle>): void {
  const altitudes = state.aircraft.map((aircraft) => aircraft.altitude);
  expect(new Set(altitudes).size).toBe(1);
}

function expectFrontFacing(state: ReturnType<typeof createPrototypeBattle>): void {
  const front = frontLineRows(state.rows);
  for (const aircraft of state.aircraft) {
    const { row } = axialToOddQOffset(aircraft.hex);
    if (aircraft.side === "allied") {
      expect(row).toBeGreaterThan(front.southTrench);
      expect(SPAWN_TUNING.alliedHeadings).toContain(aircraft.heading);
    } else {
      expect(row).toBeLessThan(front.northTrench);
      expect(SPAWN_TUNING.centralHeadings).toContain(aircraft.heading);
    }
  }
}

function expectPair(aircraft: ReturnType<typeof livingAircraft>): void {
  const first = aircraft[0];
  const second = aircraft[1];
  expect(first).toBeDefined();
  expect(second).toBeDefined();
  if (first === undefined || second === undefined) {
    return;
  }
  expect(hexDistance(first.hex, second.hex)).toBe(2);
  expect(first.heading).toBe(second.heading);
}

function isInset(hexPos: { q: number; r: number }, columns: number, rows: number): boolean {
  const { col, row } = axialToOddQOffset(hexPos);
  const colMargin = spawnColumnMargin(columns);
  const rowMargin = SPAWN_TUNING.edgeMargin;
  return (
    col >= colMargin && col < columns - colMargin && row >= rowMargin && row < rows - rowMargin
  );
}

describe("scenario roster", () => {
  it("builds every scenario on its own board with a flyable roster", () => {
    for (const kind of SCENARIO_KINDS) {
      for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
        const state = createPrototypeBattle(kind, seed);
        const scenario = SCENARIOS[kind];
        expect(state.columns).toBe(scenario.columns);
        expect(state.rows).toBe(scenario.rows);
        expect(livingAircraft(state, "allied")).toHaveLength(scenario.allied.length);
        expect(livingAircraft(state, "central")).toHaveLength(scenario.central.length);
        expect(state.aircraft.every((aircraft) => getDuelProfile(aircraft.typeId))).toBeTruthy();
        expect(new Set(state.aircraft.map((aircraft) => aircraft.id)).size).toBe(
          state.aircraft.length,
        );
      }
    }
  });

  it("adds one more fighter per side in the squadron battle", () => {
    const state = createPrototypeBattle("4v4", 3);
    const allied = livingAircraft(state, "allied").map((aircraft) => aircraft.typeId);
    const central = livingAircraft(state, "central").map((aircraft) => aircraft.typeId);
    expect(allied.filter((id) => id === SOPWITH_CAMEL.id)).toHaveLength(3);
    expect(allied).toContain(SPAD_XIII.id);
    expect(central).toContain(FOKKER_DR1.id);
    expect(central).toHaveLength(4);
  });
});

describe("createScenarioDuel", () => {
  it("adds seeded clouds clear of the aircraft without moving them", () => {
    for (const kind of SCENARIO_KINDS) {
      const duel = createScenarioDuel(kind, 77);
      expect(duel.clouds.length).toBeGreaterThan(0);
      expect(createScenarioDuel(kind, 77).clouds).toEqual(duel.clouds);
      expect(duel.battle.aircraft.map((aircraft) => aircraft.hex)).toEqual(
        createPrototypeBattle(kind, 77).aircraft.map((aircraft) => aircraft.hex),
      );
      for (const aircraft of duel.battle.aircraft) {
        expect(
          duel.clouds.some((cell) => cell.q === aircraft.hex.q && cell.r === aircraft.hex.r),
        ).toBe(false);
      }
    }
  });
});
