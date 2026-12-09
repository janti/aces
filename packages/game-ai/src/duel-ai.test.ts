import { describe, expect, it } from "vitest";
import {
  activeDuelAircraftId,
  applyDuelMove,
  createBattle,
  createDuel,
  createRng,
  getAircraft,
  hex,
  type AircraftDraft,
} from "@aces/game-core";
import { ALBATROS_DV, SOPWITH_CAMEL, getDuelProfile } from "@aces/game-data";
import { chooseDuelMove, duelAiSettings, evaluateDuel } from "./duel-ai";

function duel(aircraft: AircraftDraft[]) {
  return createDuel(createBattle({ columns: 16, rows: 12, seed: 3, aircraft }), getDuelProfile);
}

const camel = (q: number, r: number, heading: AircraftDraft["heading"]): AircraftDraft => ({
  id: "camel-1",
  side: "allied",
  typeId: SOPWITH_CAMEL.id,
  hex: hex(q, r),
  heading,
  altitude: 2,
});
const albatros = (q: number, r: number, heading: AircraftDraft["heading"]): AircraftDraft => ({
  id: "albatros-1",
  side: "central",
  typeId: ALBATROS_DV.id,
  hex: hex(q, r),
  heading,
  altitude: 2,
});

describe("duel AI", () => {
  it("takes a free tail shot when one is on offer", () => {
    // The Albatros sits on the Camel's tail, so the Camel moves first and cannot shake it.
    const start = duel([camel(8, 1, 0), albatros(8, 5, 0)]);
    expect(activeDuelAircraftId(start)).toBe("camel-1");
    const state = applyDuelMove(start, "camel-1", "straight", getDuelProfile).state;
    expect(activeDuelAircraftId(state)).toBe("albatros-1");
    const choice = chooseDuelMove(state, getDuelProfile, duelAiSettings(3));
    expect(choice).toBeDefined();
    const { events } = applyDuelMove(state, "albatros-1", choice?.maneuverId ?? "", getDuelProfile);
    expect(events).toContainEqual(
      expect.objectContaining({ type: "fire", shooterId: "albatros-1" }),
    );
  });

  it("is deterministic for the same state, settings and seed", () => {
    const state = duel([camel(4, 8, 0), albatros(11, -2, 3)]);
    const a = chooseDuelMove(state, getDuelProfile, duelAiSettings(2), createRng(9));
    const b = chooseDuelMove(state, getDuelProfile, duelAiSettings(2), createRng(9));
    expect(a).toEqual(b);
  });

  it("scores a lost hit point against the side that lost it", () => {
    const state = duel([camel(4, 8, 0), albatros(11, -2, 3)]);
    const hurt = { ...state, hits: { ...state.hits, "camel-1": 1 } };
    expect(evaluateDuel(hurt, "allied", getDuelProfile)).toBeLessThan(
      evaluateDuel(state, "allied", getDuelProfile),
    );
  });

  it("plays a whole duel to a finish without illegal moves", () => {
    let state = duel([camel(4, 8, 0), albatros(11, -2, 3)]);
    const rng = createRng(5);
    for (let ply = 0; ply < 200 && state.battle.phase !== "finished"; ply += 1) {
      const id = activeDuelAircraftId(state);
      const choice = chooseDuelMove(state, getDuelProfile, duelAiSettings(2), rng);
      expect(id).toBeDefined();
      expect(choice).toBeDefined();
      state = applyDuelMove(state, id ?? "", choice?.maneuverId ?? "", getDuelProfile).state;
    }
    expect(state.battle.phase).toBe("finished");
    const survivors = ["camel-1", "albatros-1"].filter(
      (id) => getAircraft(state.battle, id)?.destroyed === false,
    );
    expect(survivors.length).toBeLessThanOrEqual(1);
  });
});
