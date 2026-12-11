import {
  axialToOddQOffset,
  frontLineRows,
  hexDistance,
  isOnBattleBoard,
  livingAircraft,
  spawnColumnMargin,
  SPAWN_TUNING,
} from "@aces/game-core";
import { SOPWITH_CAMEL } from "@aces/game-data";
import { describe, expect, it } from "vitest";
import {
  createAltitudeDemoBattle,
  createPrototypeBattle,
  isDuelScenario,
} from "./prototype-battle";

describe("createPrototypeBattle", () => {
  it("builds a 1v1 Camel vs Albatros", () => {
    const state = createPrototypeBattle("1v1", 1);
    expect(livingAircraft(state, "allied")).toHaveLength(1);
    expect(livingAircraft(state, "central")).toHaveLength(1);
    expect(state.aircraft.map((aircraft) => aircraft.id)).toEqual(["camel-1", "albatros-1"]);
    expect(state.aircraft.every((aircraft) => aircraft.ammo === SOPWITH_CAMEL.maxAmmo)).toBe(true);
    expect(
      state.aircraft.every((aircraft) => isInset(aircraft.hex, state.columns, state.rows)),
    ).toBe(true);
    expect(state.seed).toBe(1);
    expectFrontFacing(state);
    expectSameStartingAltitude(state);
  });

  it("builds a 2v2 with each side as a pair flight", () => {
    const state = createPrototypeBattle("2v2", 11);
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

  it("builds an altitude demo with ALT 0–4 on the board", () => {
    const state = createAltitudeDemoBattle(1);
    expect(state.aircraft.map((aircraft) => aircraft.altitude)).toEqual([0, 1, 2, 3, 4]);
    expect(
      state.aircraft.every((aircraft) => isOnBattleBoard(aircraft.hex, state.columns, state.rows)),
    ).toBe(true);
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

describe("duel layout", () => {
  it("builds a 1v1 on the smaller duel board", () => {
    const state = createPrototypeBattle("duel", 4);
    expect(state.columns).toBe(16);
    expect(state.rows).toBe(12);
    expect(state.aircraft.map((aircraft) => aircraft.side).sort()).toEqual(["allied", "central"]);
    expect(createPrototypeBattle("duel", 4)).toEqual(state);
  });

  it("builds a 3v3 on the larger air chess board", () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const state = createPrototypeBattle("duel3", seed);
      expect(state.columns).toBe(20);
      expect(state.rows).toBe(14);
      const sides = state.aircraft.map((aircraft) => aircraft.side);
      expect(sides.filter((side) => side === "allied")).toHaveLength(3);
      expect(sides.filter((side) => side === "central")).toHaveLength(3);
    }
    expect(isDuelScenario("duel3")).toBe(true);
    expect(isDuelScenario("2v2")).toBe(false);
  });
});
