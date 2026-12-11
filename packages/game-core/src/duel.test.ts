import { describe, expect, it } from "vitest";
import { createBattle, getAircraft, type AircraftDraft } from "./battle";
import {
  applyDuelMove,
  createDuel,
  duelMovableAircraft,
  duelMovesInARow,
  duelNextReplyTargets,
  duelReachHexes,
  duelReplyTargets,
  duelSideToMove,
  duelGunLaneHexes,
  duelMoveOptions,
  duelShots,
  generateDuelClouds,
  isDuelLineClear,
  isInDuelGunLane,
  type DuelProfile,
  type GetDuelProfile,
} from "./duel";
import { hex, hexDistance, hexLine, type Direction } from "./hex";
import { createRng } from "./rng";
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

function movable(state: ReturnType<typeof duel>): string[] {
  return duelMovableAircraft(state).map((aircraft) => aircraft.id);
}

function duel(...aircraft: AircraftDraft[]) {
  return createDuel(createBattle({ columns: 12, rows: 12, seed: 7, aircraft }), getProfile);
}

function cloudyDuel(clouds: { q: number; r: number }[], ...aircraft: AircraftDraft[]) {
  return createDuel(
    createBattle({ columns: 12, rows: 12, seed: 7, aircraft }),
    getProfile,
    clouds.map((cell) => hex(cell.q, cell.r)),
  );
}

describe("duel setup", () => {
  it("gives each aircraft its profile hit points and full energy", () => {
    const state = duel(plane("c", "allied", 6, 6, 0), plane("a", "central", 6, 0, 3));
    expect(state.hits).toEqual({ c: 3, a: 3 });
    expect(state.battle.aircraft.every((aircraft) => aircraft.energy === ENERGY_MAX)).toBe(true);
    expect(state.round).toBe(1);
  });

  it("starts with the allied side to move", () => {
    const state = duel(plane("c", "allied", 6, 6, 0), plane("a", "central", 6, 0, 3));
    expect(duelSideToMove(state)).toBe("allied");
    expect(movable(state)).toEqual(["c"]);
  });

  it("ignores position: sitting on a tail or above does not change the order", () => {
    // Albatros two hexes behind and above the Camel.
    const state = duel(
      plane("c", "allied", 6, 4, 0, { altitude: 2 }),
      plane("a", "central", 6, 6, 0, { altitude: 3 }),
    );
    expect(duelSideToMove(state)).toBe("allied");
    expect(movable(state)).toEqual(["c"]);
  });

  it("lets the side to move pick any unmoved aircraft, alternating sides", () => {
    let state = duel(
      plane("c1", "allied", 2, 8, 0),
      plane("c2", "allied", 5, 8, 0),
      plane("a1", "central", 2, 0, 3),
      plane("a2", "central", 9, 0, 3),
    );
    expect(movable(state)).toEqual(["c1", "c2"]);
    // Allies choose to fly c2 first.
    state = applyDuelMove(state, "c2", "straight", getProfile).state;
    expect(duelSideToMove(state)).toBe("central");
    expect(movable(state)).toEqual(["a1", "a2"]);
    state = applyDuelMove(state, "a2", "straight", getProfile).state;
    expect(movable(state)).toEqual(["c1"]);
    expect(() => applyDuelMove(state, "c2", "straight", getProfile)).toThrow();
    state = applyDuelMove(state, "c1", "straight", getProfile).state;
    state = applyDuelMove(state, "a1", "straight", getProfile).state;
    // Round over: everyone moved, the allies (who did not move last) start again.
    expect(state.round).toBe(2);
    expect(duelSideToMove(state)).toBe("allied");
    expect(movable(state)).toEqual(["c1", "c2"]);
  });

  it("lets the larger side fly its remaining aircraft in a row", () => {
    let state = duel(
      plane("c1", "allied", 2, 8, 0),
      plane("c2", "allied", 5, 8, 0),
      plane("a1", "central", 9, 0, 3),
    );
    state = applyDuelMove(state, "c1", "straight", getProfile).state;
    state = applyDuelMove(state, "a1", "straight", getProfile).state;
    expect(duelSideToMove(state)).toBe("allied");
    expect(movable(state)).toEqual(["c2"]);
    state = applyDuelMove(state, "c2", "straight", getProfile).state;
    // New round: central moved before c2's extra move, so the turn alternates to central.
    expect(state.round).toBe(2);
    expect(duelSideToMove(state)).toBe("central");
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
    expect(duelSideToMove(state)).toBeUndefined();
    expect(duelMovableAircraft(state)).toEqual([]);
  });

  it("hands the move to the next aircraft and keeps alternating into the next round", () => {
    const state = duel(plane("c", "allied", 2, 8, 0), plane("a", "central", 9, 0, 3));
    const first = applyDuelMove(state, "c", "straight", getProfile).state;
    expect(movable(first)).toEqual(["a"]);
    const second = applyDuelMove(first, "a", "straight", getProfile).state;
    expect(second.round).toBe(2);
    expect(second.battle.turn).toBe(2);
    expect(movable(second)).toEqual(["c"]);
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

describe("duel reply hints", () => {
  it("names the aircraft the side to move could hit, and only those", () => {
    // Albatros 3 hexes ahead of the Camel's nose; a second Camel far away.
    const state = duel(
      plane("c1", "allied", 6, 4, 0),
      plane("c2", "allied", 1, 11, 0),
      plane("a", "central", 6, 0, 3),
    );
    const afterCamel = applyDuelMove(state, "c2", "straight", getProfile).state;
    expect(duelSideToMove(afterCamel)).toBe("central");
    const targets = duelReplyTargets(afterCamel, getProfile);
    expect(targets.has("c1")).toBe(true);
    expect(targets.has("c2")).toBe(false);
  });

  it("reaches every lane hex the next mover could cover, and nothing behind it", () => {
    const state = duel(plane("c", "allied", 6, 10, 0), plane("a", "central", 6, 2, 3));
    const reach = duelReachHexes(state, "central", getProfile);
    const keys = new Set(reach.map((cell) => `${String(cell.q)},${String(cell.r)}`));
    // Straight down the nose after one or more hexes forward.
    expect(keys.has("6,5")).toBe(true);
    // Never its own tail.
    expect(keys.has("6,1")).toBe(false);
    expect(reach.length).toBeGreaterThan(9);
  });
});

describe("moves in a row", () => {
  it("is one move per turn while both sides have unmoved aircraft", () => {
    const state = duel(plane("c", "allied", 6, 6, 0), plane("a", "central", 6, 0, 3));
    expect(duelMovesInARow(state)).toBe(1);
  });

  it("counts the outnumbering side's remaining moves once the other side has flown", () => {
    let state = duel(
      plane("c", "allied", 2, 10, 0),
      plane("a1", "central", 2, 0, 3),
      plane("a2", "central", 6, 0, 3),
      plane("a3", "central", 10, 0, 3),
    );
    state = applyDuelMove(state, "c", "straight", getProfile).state;
    // The lone Camel has flown: the three Albatroses fly back to back.
    expect(duelSideToMove(state)).toBe("central");
    expect(duelMovesInARow(state)).toBe(3);
    state = applyDuelMove(state, "a1", "straight", getProfile).state;
    expect(duelSideToMove(state)).toBe("central");
    expect(duelMovesInARow(state)).toBe(2);
  });

  it("warns about the enemy's next turn even when the player moves again first", () => {
    // Two Camels vs one Albatros that has already flown this round.
    let state = duel(
      plane("c1", "allied", 1, 11, 0),
      plane("c2", "allied", 6, 5, 0),
      plane("a", "central", 6, 0, 3),
    );
    state = applyDuelMove(state, "c1", "straight", getProfile).state;
    state = applyDuelMove(state, "a", "straight", getProfile).state;
    expect(duelSideToMove(state)).toBe("allied");
    expect(duelMovesInARow(state)).toBe(1);
    // c2 is now within the Albatros's reach for its next move (in the new round).
    expect(duelNextReplyTargets(state, "allied", getProfile).has("c2")).toBe(true);
    expect(duelNextReplyTargets(state, "allied", getProfile).has("c1")).toBe(false);
  });
});

describe("duel clouds", () => {
  // Allied turner at (5,6) facing north; central plane 2 hexes up its nose line.
  const shooter = () => plane("a1", "allied", 5, 6, 0);
  const target = () => plane("c1", "central", 5, 4, 0);

  it("draws straight hex lines with both ends included", () => {
    expect(hexLine(hex(0, 0), hex(0, -3))).toEqual([hex(0, 0), hex(0, -1), hex(0, -2), hex(0, -3)]);
    expect(hexLine(hex(2, 2), hex(2, 2))).toEqual([hex(2, 2)]);
  });

  it("fires on a clear nose line", () => {
    const state = cloudyDuel([], shooter(), target());
    expect(duelShots(state, getProfile).map((shot) => shot.targetId)).toContain("c1");
  });

  it("does not fire through, into or out of a cloud", () => {
    const through = cloudyDuel([{ q: 5, r: 5 }], shooter(), target());
    expect(duelShots(through, getProfile)).toEqual([]);
    const into = cloudyDuel([{ q: 5, r: 4 }], shooter(), target());
    expect(duelShots(into, getProfile)).toEqual([]);
    const outOf = cloudyDuel([{ q: 5, r: 6 }], shooter(), target());
    expect(duelShots(outOf, getProfile)).toEqual([]);
  });

  it("lets a shot past a cloud when one line along a hex edge is clear", () => {
    // (0,0) to (1,-2) runs along the edge between (0,-1) and (1,-1).
    const clouds = [hex(0, -1)];
    expect(isDuelLineClear(clouds, hex(0, 0), hex(1, -2))).toBe(true);
    expect(isDuelLineClear([hex(0, -1), hex(1, -1)], hex(0, 0), hex(1, -2))).toBe(false);
  });

  it("cuts hidden hexes out of the drawn gun lane", () => {
    const pose = { hex: hex(5, 6), heading: 0 as Direction };
    const open = duelGunLaneHexes(pose, TURNER);
    const cloudy = duelGunLaneHexes(pose, TURNER, [hex(5, 5)]);
    expect(cloudy.some((cell) => cell.q === 5 && cell.r <= 5)).toBe(false);
    expect(cloudy.length).toBeLessThan(open.length);
    expect(duelGunLaneHexes(pose, TURNER, [hex(5, 6)])).toEqual([]);
  });

  it("makes a move that starts in cloud end outside it", () => {
    const clouds = [hex(5, 6), hex(5, 5), hex(4, 5), hex(6, 4), hex(4, 6), hex(6, 5)];
    const state = cloudyDuel(clouds, shooter(), plane("c1", "central", 9, 1, 3));
    const options = duelMoveOptions(state, "a1", getProfile);
    expect(options.length).toBeGreaterThan(0);
    for (const option of options) {
      expect(
        clouds.some(
          (cell) => cell.q === option.result.final.hex.q && cell.r === option.result.final.hex.r,
        ),
      ).toBe(false);
    }
    const outside = cloudyDuel(
      clouds,
      plane("a1", "allied", 5, 9, 0),
      plane("c1", "central", 9, 1, 3),
    );
    expect(duelMoveOptions(outside, "a1", getProfile).length).toBe(
      duelMoveOptions(
        duel(plane("a1", "allied", 5, 9, 0), plane("c1", "central", 9, 1, 3)),
        "a1",
        getProfile,
      ).length,
    );
  });

  it("keeps clouds through moves and clones", () => {
    const state = cloudyDuel([{ q: 2, r: 2 }], shooter(), plane("c1", "central", 9, 1, 3));
    const option = duelMoveOptions(state, "a1", getProfile)[0];
    expect(option).toBeDefined();
    const next = applyDuelMove(state, "a1", option?.maneuverId ?? "", getProfile).state;
    expect(next.clouds).toEqual([hex(2, 2)]);
  });

  it("generates the same small banks from the same seed, clear of aircraft", () => {
    const battle = createBattle({
      columns: 18,
      rows: 13,
      seed: 1,
      aircraft: [plane("a1", "allied", 4, 9, 0), plane("c1", "central", 12, -3, 3)],
    });
    const first = generateDuelClouds(battle, createRng(42));
    const second = generateDuelClouds(battle, createRng(42));
    expect(first).toEqual(second);
    expect(first.length).toBeGreaterThanOrEqual(4);
    for (const cell of first) {
      for (const aircraft of battle.aircraft) {
        expect(hexDistance(cell, aircraft.hex)).toBeGreaterThan(2);
      }
    }
  });
});
