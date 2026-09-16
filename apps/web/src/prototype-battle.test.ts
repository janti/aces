import { axialToOddQOffset, hexDistance, isOnBattleBoard, livingAircraft, SPAWN_TUNING } from "@aces/game-core";
import { SOPWITH_CAMEL } from "@aces/game-data";
import { describe, expect, it } from "vitest";
import { createPrototypeBattle } from "./prototype-battle";

describe("createPrototypeBattle", () => {
  it("builds a 1v1 Camel vs Albatros", () => {
    const state = createPrototypeBattle("1v1", 1);
    expect(livingAircraft(state, "allied")).toHaveLength(1);
    expect(livingAircraft(state, "central")).toHaveLength(1);
    expect(state.aircraft.map((aircraft) => aircraft.id)).toEqual(["camel-1", "albatros-1"]);
    expect(state.aircraft.every((aircraft) => aircraft.ammo === SOPWITH_CAMEL.maxAmmo)).toBe(true);
    expect(state.aircraft.every((aircraft) => isInset(aircraft.hex, state.columns, state.rows))).toBe(
      true,
    );
    expect(state.seed).toBe(1);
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
    expect(state.aircraft.every((aircraft) => isInset(aircraft.hex, state.columns, state.rows))).toBe(
      true,
    );
  });

  it("repeats the same start for the same seed", () => {
    expect(createPrototypeBattle("2v2", 9)).toEqual(createPrototypeBattle("2v2", 9));
  });
});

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

function isInset(
  hexPos: { q: number; r: number },
  columns: number,
  rows: number,
): boolean {
  const { col, row } = axialToOddQOffset(hexPos);
  const margin = SPAWN_TUNING.edgeMargin;
  return col >= margin && col < columns - margin && row >= margin && row < rows - margin;
}
