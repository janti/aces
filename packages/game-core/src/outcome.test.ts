import { describe, expect, it } from "vitest";
import { createAircraft, createBattle } from "./battle";
import { evaluateBattle } from "./outcome";
import { hex } from "./hex";

function craft(side: "allied" | "central", overrides: Partial<Parameters<typeof createAircraft>[0]> = {}) {
  return createAircraft({
    id: side === "allied" ? "camel-1" : "albatros-1",
    side,
    typeId: side === "allied" ? "sopwith-camel" : "albatros-dv",
    hex: hex(0, 0),
    heading: 0,
    ...overrides,
  });
}

describe("evaluateBattle", () => {
  it("is ongoing while both sides still have an active aircraft", () => {
    const state = createBattle({
      columns: 12,
      rows: 16,
      aircraft: [craft("allied"), craft("central")],
    });
    expect(evaluateBattle(state)).toMatchObject({
      outcome: "ongoing",
      player: "active",
      enemy: "active",
    });
  });

  it("is a victory when the enemy is destroyed and a defeat when the player is", () => {
    const won = createBattle({
      columns: 12,
      rows: 16,
      aircraft: [craft("allied"), craft("central", { destroyed: true })],
    });
    expect(evaluateBattle(won).outcome).toBe("victory");
    expect(evaluateBattle(won).enemy).toBe("destroyed");

    const lost = createBattle({
      columns: 12,
      rows: 16,
      aircraft: [craft("allied", { destroyed: true }), craft("central")],
    });
    expect(evaluateBattle(lost).outcome).toBe("defeat");
    expect(evaluateBattle(lost).player).toBe("destroyed");
  });

  it("counts a board-edge exit as disengagement", () => {
    const fled = createBattle({
      columns: 12,
      rows: 16,
      aircraft: [craft("allied"), craft("central", { disengaged: true })],
    });
    expect(evaluateBattle(fled)).toMatchObject({
      outcome: "victory",
      enemy: "disengaged",
    });
  });

  it("is a draw when neither side remains active", () => {
    const state = createBattle({
      columns: 12,
      rows: 16,
      aircraft: [craft("allied", { destroyed: true }), craft("central", { disengaged: true })],
    });
    expect(evaluateBattle(state).outcome).toBe("draw");
  });

  it("stays ongoing in 2v2 until a whole side is out", () => {
    const state = createBattle({
      columns: 12,
      rows: 16,
      aircraft: [
        craft("allied", { id: "camel-1" }),
        craft("allied", { id: "camel-2", hex: hex(2, 0) }),
        craft("central", { id: "albatros-1", hex: hex(4, 0) }),
        craft("central", { id: "albatros-2", hex: hex(6, 0), destroyed: true }),
      ],
    });
    expect(evaluateBattle(state).outcome).toBe("ongoing");
  });

  it("is a 2v2 victory only after every enemy is destroyed or disengaged", () => {
    const won = createBattle({
      columns: 12,
      rows: 16,
      aircraft: [
        craft("allied", { id: "camel-1" }),
        craft("allied", { id: "camel-2", hex: hex(2, 0), destroyed: true }),
        craft("central", { id: "albatros-1", hex: hex(4, 0), destroyed: true }),
        craft("central", { id: "albatros-2", hex: hex(6, 0), disengaged: true }),
      ],
    });
    expect(evaluateBattle(won)).toMatchObject({ outcome: "victory", player: "active" });
  });

  it("is a 2v2 defeat only after every player aircraft is out", () => {
    const lost = createBattle({
      columns: 12,
      rows: 16,
      aircraft: [
        craft("allied", { id: "camel-1", destroyed: true }),
        craft("allied", { id: "camel-2", hex: hex(2, 0), disengaged: true }),
        craft("central", { id: "albatros-1", hex: hex(4, 0) }),
        craft("central", { id: "albatros-2", hex: hex(6, 0), destroyed: true }),
      ],
    });
    expect(evaluateBattle(lost)).toMatchObject({ outcome: "defeat", enemy: "active" });
  });
});
