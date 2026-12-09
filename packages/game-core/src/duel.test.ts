import { describe, expect, it } from "vitest";
import { createBattle, getAircraft, type AircraftDraft } from "./battle";
import {
  activeDuelAircraftId,
  applyDuelMove,
  createDuel,
  duelActivationOrder,
  duelGunLaneHexes,
  duelMoveOptions,
  isInDuelGunLane,
  type DuelProfile,
  type GetDuelProfile,
} from "./duel";
import { hex, hexDistance, type Direction } from "./hex";
import { ENERGY_MAX } from "./tuning";

const TURNER: DuelProfile = {
  maneuverIds: [
    "straight",
    "gentle-left",
    "gentle-right",
    "hard-left",
    "hard-right",
    "tight-right",
  ],
  agility: 3,
  hitPoints: 3,
  gunRange: 3,
  gunEdgeRange: 1,
};
const STABLE: DuelProfile = {
  maneuverIds: [
    "straight",
    "gentle-left",
    "gentle-right",
    "hard-left",
    "hard-right",
    "full-throttle",
  ],
  agility: 2,
  hitPoints: 3,
  gunRange: 4,
  gunEdgeRange: 1,
};
const PROFILES: Record<string, DuelProfile> = { turner: TURNER, stable: STABLE };
const getProfile: GetDuelProfile = (typeId) => PROFILES[typeId];

function plane(
  id: string,
  side: AircraftDraft["side"],
  q: number,
  r: number,
  heading: Direction,
  overrides: Partial<AircraftDraft> = {},
): AircraftDraft {
  return {
    id,
    side,
    typeId: side === "allied" ? "turner" : "stable",
    hex: hex(q, r),
    heading,
    altitude: 2,
    ...overrides,
  };
}

function duel(...aircraft: AircraftDraft[]) {
  return createDuel(createBattle({ columns: 12, rows: 12, seed: 7, aircraft }), getProfile);
}

describe("duel setup", () => {
  it("gives each aircraft its profile hit points and full energy", () => {
    const state = duel(plane("c", "allied", 6, 6, 0), plane("a", "central", 6, 0, 3));
    expect(state.hits).toEqual({ c: 3, a: 3 });
    expect(state.battle.aircraft.every((aircraft) => aircraft.energy === ENERGY_MAX)).toBe(true);
    expect(state.round).toBe(1);
  });

  it("alternates the first mover by round when nobody has an advantage", () => {
    const state = duel(plane("c", "allied", 6, 6, 0), plane("a", "central", 6, 0, 3));
    expect(state.order).toEqual(["c", "a"]);
    expect(duelActivationOrder({ ...state, round: 2 })).toEqual(["a", "c"]);
  });

  it("lets the aircraft sitting on a tail move last", () => {
    // Camel two hexes behind an Albatros flying away from it.
    const state = duel(plane("c", "allied", 6, 6, 0), plane("a", "central", 6, 4, 0));
    expect(state.order).toEqual(["a", "c"]);
    expect(activeDuelAircraftId(state)).toBe("a");
  });

  it("gives the higher aircraft the initiative", () => {
    const state = duel(
      plane("c", "allied", 2, 6, 0, { altitude: 3 }),
      plane("a", "central", 9, 0, 3, { altitude: 2 }),
    );
    expect(state.order).toEqual(["a", "c"]);
  });
});

describe("duel gun lane", () => {
  it("covers the nose line to the gun range and the cone edge only within the edge range", () => {
    const origin = hex(0, 0);
    expect(isInDuelGunLane(origin, 0, hex(0, -3), 1)).toBe(true);
    expect(isInDuelGunLane(origin, 0, hex(0, -4), 1)).toBe(false);
    expect(isInDuelGunLane(origin, 0, hex(0, -4), 1, 4)).toBe(true);
    expect(isInDuelGunLane(origin, 0, hex(1, -1), 1)).toBe(true);
    expect(isInDuelGunLane(origin, 0, hex(2, -2), 1)).toBe(false);
    expect(isInDuelGunLane(origin, 0, hex(2, -2), 2)).toBe(true);
    expect(isInDuelGunLane(origin, 0, hex(0, 1), 3)).toBe(false);
    expect(isInDuelGunLane(origin, 0, origin, 3)).toBe(false);
  });

  it("lists 5 lane hexes for a nimble type and 6 for a long-reaching gun platform", () => {
    const pose = { hex: hex(4, 4), heading: 2 as Direction };
    expect(duelGunLaneHexes(pose, TURNER)).toHaveLength(5);
    expect(duelGunLaneHexes(pose, STABLE)).toHaveLength(6);
    for (const target of duelGunLaneHexes(pose, STABLE)) {
      expect(hexDistance(pose.hex, target)).toBeLessThanOrEqual(4);
    }
  });
});

describe("duel moves and fire", () => {
  it("fires and always hits when a move ends with the enemy in the lane; a tail shot does 2", () => {
    const state = duel(plane("c", "allied", 6, 6, 0), plane("a", "central", 6, 1, 0));
    const { state: after, events } = applyDuelMove(state, "c", "straight", getProfile);
    expect(getAircraft(after.battle, "c")?.hex).toEqual(hex(6, 4));
    expect(events.filter((event) => event.type === "move")).toHaveLength(2);
    expect(events).toContainEqual(
      expect.objectContaining({
        type: "fire",
        shooterId: "c",
        targetId: "a",
        quality: "excellent",
      }),
    );
    expect(events).toContainEqual(expect.objectContaining({ type: "hit", shooterId: "c" }));
    expect(after.hits.a).toBe(1);
    expect(events.some((event) => event.type === "miss")).toBe(false);
  });

  it("makes a head-on pass hurt both aircraft", () => {
    const state = duel(plane("c", "allied", 6, 6, 0), plane("a", "central", 6, 1, 3));
    const { state: after, events } = applyDuelMove(state, "c", "straight", getProfile);
    expect(
      events
        .filter((event) => event.type === "fire")
        .map((event) => event.type === "fire" && event.shooterId),
    ).toEqual(["c", "a"]);
    expect(after.hits).toEqual({ c: 2, a: 2 });
  });

  it("blocks shots across two altitude levels", () => {
    const state = duel(
      plane("c", "allied", 6, 6, 0, { altitude: 0 }),
      plane("a", "central", 6, 1, 3, { altitude: 2 }),
    );
    const { events } = applyDuelMove(state, "c", "straight", getProfile);
    expect(events.some((event) => event.type === "fire")).toBe(false);
  });

  it("destroys an aircraft at zero hit points and finishes the duel", () => {
    const start = duel(plane("c", "allied", 6, 6, 0), plane("a", "central", 6, 1, 0));
    start.hits.a = 2;
    const { state, events } = applyDuelMove(start, "c", "straight", getProfile);
    expect(events).toContainEqual(expect.objectContaining({ type: "destroyed", aircraftId: "a" }));
    expect(getAircraft(state.battle, "a")?.destroyed).toBe(true);
    expect(state.battle.phase).toBe("finished");
    expect(activeDuelAircraftId(state)).toBeUndefined();
  });

  it("hands the move to the next aircraft and recomputes order each round", () => {
    const state = duel(plane("c", "allied", 2, 8, 0), plane("a", "central", 9, 0, 3));
    const first = applyDuelMove(state, "c", "straight", getProfile).state;
    expect(activeDuelAircraftId(first)).toBe("a");
    const second = applyDuelMove(first, "a", "straight", getProfile).state;
    expect(second.round).toBe(2);
    expect(second.battle.turn).toBe(2);
    expect(activeDuelAircraftId(second)).toBe("a");
  });

  it("rejects moves out of turn and illegal maneuvers", () => {
    const state = duel(plane("c", "allied", 6, 6, 0), plane("a", "central", 6, 0, 3));
    expect(() => applyDuelMove(state, "a", "straight", getProfile)).toThrow();
    expect(() => applyDuelMove(state, "c", "full-throttle", getProfile)).toThrow();
  });

  it("never ends a move on an occupied hex at the same altitude", () => {
    const state = duel(plane("c", "allied", 6, 6, 0), plane("a", "central", 6, 4, 3));
    const ids = duelMoveOptions(state, "c", getProfile).map((option) => option.maneuverId);
    expect(ids).not.toContain("straight");
  });

  it("only offers paths off the board when nothing else is legal", () => {
    // Top row, nose pointing off the map.
    const nimble = duel(plane("c", "allied", 6, -3, 0), plane("a", "central", 2, 6, 3));
    const nimbleOptions = duelMoveOptions(nimble, "c", getProfile);
    expect(nimbleOptions.length).toBeGreaterThan(0);
    expect(nimbleOptions.every((option) => !option.leavesBoard)).toBe(true);
    expect(nimbleOptions.map((option) => option.maneuverId)).toContain("tight-right");

    const boxed = createDuel(
      createBattle({
        columns: 12,
        rows: 12,
        aircraft: [
          plane("c", "allied", 6, -3, 0, { typeId: "stable" }),
          plane("a", "central", 2, 6, 3),
        ],
      }),
      getProfile,
    );
    const boxedOptions = duelMoveOptions(boxed, "c", getProfile);
    expect(boxedOptions.length).toBeGreaterThan(0);
    expect(boxedOptions.every((option) => option.leavesBoard)).toBe(true);
    const { state, events } = applyDuelMove(boxed, "c", "straight", getProfile);
    expect(events).toContainEqual(expect.objectContaining({ type: "disengaged", aircraftId: "c" }));
    expect(state.battle.phase).toBe("finished");
  });

  it("is deterministic and does not mutate the input state", () => {
    const state = duel(plane("c", "allied", 6, 6, 0), plane("a", "central", 6, 1, 3));
    const snapshot = JSON.stringify(state);
    const a = applyDuelMove(state, "c", "gentle-left", getProfile);
    const b = applyDuelMove(state, "c", "gentle-left", getProfile);
    expect(JSON.stringify(state)).toBe(snapshot);
    expect(a).toEqual(b);
  });
});
