import { describe, expect, it } from "vitest";
import { coachNote, type TrainingFacts } from "./training";

const base: TrainingFacts = {
  playerToMove: true,
  ownSelected: false,
  movesFlown: 0,
  enemyHitsLost: 0,
  playerHitsLost: 0,
};

describe("coachNote", () => {
  it("walks the first move: select, ghosts, then the picked ghost's meaning", () => {
    expect(coachNote(base).step).toBe("select");
    expect(coachNote({ ...base, ownSelected: true }).step).toBe("ghosts");
    expect(coachNote({ ...base, ownSelected: true, pending: "shoot" }).step).toBe("pick-shoot");
    expect(coachNote({ ...base, ownSelected: true, pending: "danger" }).step).toBe("pick-danger");
    expect(coachNote({ ...base, ownSelected: true, pending: "none" }).step).toBe("pick-none");
  });

  it("explains the enemy's turn, then teaches one rule per move", () => {
    expect(coachNote({ ...base, playerToMove: false, movesFlown: 1 }).step).toBe("enemy-first");
    expect(coachNote({ ...base, playerToMove: false, movesFlown: 4 }).step).toBe("enemy");
    const selected = { ...base, ownSelected: true };
    expect(coachNote({ ...selected, movesFlown: 1 }).step).toBe("lanes");
    expect(coachNote({ ...selected, movesFlown: 2 }).step).toBe("tail");
    expect(coachNote({ ...selected, movesFlown: 3 }).step).toBe("clouds");
    expect(coachNote({ ...base, movesFlown: 2 }).step).toBe("select-again");
  });

  it("reacts to the score once the lessons are done", () => {
    const later = { ...base, ownSelected: true, movesFlown: 5 };
    expect(coachNote(later).step).toBe("hunt");
    expect(coachNote({ ...later, enemyHitsLost: 1 }).step).toBe("ahead");
    expect(coachNote({ ...later, playerHitsLost: 2, enemyHitsLost: 1 }).step).toBe("hurt");
  });

  it("ends with the outcome, whatever else is going on", () => {
    expect(coachNote({ ...base, outcome: "victory", pending: "shoot" }).step).toBe("won");
    expect(coachNote({ ...base, outcome: "defeat" }).step).toBe("lost");
    expect(coachNote({ ...base, outcome: "draw" }).step).toBe("draw");
  });
});
