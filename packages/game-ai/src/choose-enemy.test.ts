import {
  availableManeuvers,
  calculateManeuverPath,
  createBattle,
  createRng,
  evaluateFiringOpportunity,
  getManeuver,
  hex,
  isOnBattleBoard,
  oddQOffsetToAxial,
} from "@aces/game-core";
import { ALBATROS_DV, SOPWITH_CAMEL, getAircraftType } from "@aces/game-data";
import { describe, expect, it } from "vitest";
import {
  AI_CONSERVE_AMMO_AT,
  aiFireDiscipline,
  chooseEnemyOrders,
  createAiRng,
  planEnemyTurn,
} from "./choose-enemy";
import { tuningForDifficulty } from "./difficulty";
import { scoreManeuverPath } from "./score";

const ALBATROS = {
  id: "albatros-1",
  side: "central" as const,
  typeId: ALBATROS_DV.id,
  ammo: 6,
};

const CAMEL = {
  id: "camel-1",
  side: "allied" as const,
  typeId: SOPWITH_CAMEL.id,
  ammo: 6,
};

describe("chooseEnemyOrders", () => {
  it("always returns a legal order for each living enemy aircraft", () => {
    const state = headOnState();
    const orders = chooseEnemyOrders(state);
    expect(orders).toHaveLength(1);
    const aircraft = state.aircraft.find((entry) => entry.id === "albatros-1");
    const aircraftType = getAircraftType(ALBATROS_DV.id);
    expect(aircraft).toBeDefined();
    expect(aircraftType).toBeDefined();
    if (aircraft === undefined || aircraftType === undefined) {
      return;
    }
    const legal = availableManeuvers(aircraft, aircraftType.agility, aircraftType.maneuverIds);
    expect(orders[0]?.maneuverIds).toHaveLength(aircraftType.maneuversPerTurn);
    expect(legal.map((maneuver) => maneuver.id)).toContain(orders[0]?.maneuverIds[0]);
  });

  it("prefers Straight when it is legal and no foe is nearby", () => {
    const state = createBattle({
      columns: 12,
      rows: 16,
      aircraft: [
        {
          ...ALBATROS,
          // Facing open sky (north, mid-board) so edge look-ahead stays quiet.
          hex: { q: 4, r: 6 },
          heading: 0,
          altitude: 3,
          energy: 2,
        },
      ],
    });
    expect(chooseEnemyOrders(state)).toEqual([
      { aircraftId: "albatros-1", maneuverIds: ["straight", "straight"], fireDiscipline: "any" },
    ]);
  });

  it("switches to aimed fire discipline when ammo runs low", () => {
    expect(aiFireDiscipline(10)).toBe("any");
    expect(aiFireDiscipline(AI_CONSERVE_AMMO_AT)).toBe("aimed");
    expect(aiFireDiscipline(0)).toBe("aimed");
  });

  it("prefers an obvious firing opportunity over irrelevant movement", () => {
    const state = createBattle({
      columns: 12,
      rows: 16,
      aircraft: [
        {
          ...ALBATROS,
          hex: hex(4, 6),
          heading: 0,
          altitude: 2,
          energy: 2,
        },
        {
          ...CAMEL,
          hex: hex(4, 3),
          heading: 3,
          altitude: 2,
          energy: 2,
        },
      ],
    });
    const plan = planEnemyTurn(state, "central", createRng(1));
    const chosen = plan.orders[0]?.maneuverIds[0];
    expect(chosen).toBeDefined();
    expect(chosen).not.toBe("hard-left");
    expect(chosen).not.toBe("hard-right");
    expect(pathHasShot(state, chosen ?? "straight")).toBe(true);

    const fire = plan.debug[0]?.candidates.find((candidate) => candidate.maneuverId === chosen);
    const turnAway = plan.debug[0]?.candidates.find((candidate) => candidate.maneuverId === "hard-left");
    expect(fire).toBeDefined();
    expect(turnAway).toBeDefined();
    expect((fire?.breakdown.fire ?? 0) > 0).toBe(true);
    expect((fire?.score ?? 0) > (turnAway?.score ?? 0)).toBe(true);
  });

  it("avoids flying off the board when a legal turn stays on it", () => {
    const state = createBattle({
      columns: 12,
      rows: 16,
      aircraft: [
        {
          ...ALBATROS,
          hex: oddQOffsetToAxial(5, 0),
          heading: 0,
          altitude: 2,
          energy: 2,
        },
        {
          ...CAMEL,
          hex: oddQOffsetToAxial(5, 10),
          heading: 0,
          altitude: 2,
          energy: 2,
        },
      ],
    });
    const orders = chooseEnemyOrders(state, "central", createRng(3));
    expect(orders).toHaveLength(1);
    const maneuverId = orders[0]?.maneuverIds[0] ?? "";
    expect(maneuverId).not.toBe("straight");
    expect(maneuverId).not.toBe("climb");
    expect(maneuverStaysOnBoard(state, maneuverId)).toBe(true);
  });

  it("does not fly a wingman off the map while a teammate is still fighting", () => {
    const state = createBattle({
      columns: 12,
      rows: 16,
      aircraft: [
        {
          ...ALBATROS,
          hex: oddQOffsetToAxial(5, 0),
          heading: 0,
          altitude: 2,
          energy: 2,
        },
        {
          ...ALBATROS,
          id: "albatros-2",
          hex: oddQOffsetToAxial(6, 8),
          heading: 0,
          altitude: 2,
          energy: 2,
        },
        {
          ...CAMEL,
          hex: oddQOffsetToAxial(5, 12),
          heading: 0,
          altitude: 2,
          energy: 2,
        },
      ],
    });
    const orders = chooseEnemyOrders(state, "central", createRng(3));
    const edgeOrder = orders.find((order) => order.aircraftId === "albatros-1");
    expect(edgeOrder).toBeDefined();
    expect(edgeOrder?.maneuverIds[0]).not.toBe("straight");
    expect(edgeOrder?.maneuverIds[0]).not.toBe("climb");
    expect(maneuverStaysOnBoard(state, edgeOrder?.maneuverIds[0] ?? "", "albatros-1")).toBe(true);
  });

  it("repeats the same decision for the same seed and state", () => {
    const state = headOnState(7);
    const first = chooseEnemyOrders(state, "central", createRng(7));
    const second = chooseEnemyOrders(state, "central", createRng(7));
    const viaBattleSeed = chooseEnemyOrders({ ...state, seed: 7, turn: 1 });
    expect(first).toEqual(second);
    expect(chooseEnemyOrders(state, "central", createAiRng(state))).toEqual(viaBattleSeed);
  });

  it("can vary among near-equal maneuvers when the seed changes", () => {
    const base = closingOutOfRangeState();
    const chosen = new Set<string>();
    for (let seed = 1; seed <= 40; seed += 1) {
      const orders = chooseEnemyOrders(base, "central", createRng(seed));
      const maneuverId = orders[0]?.maneuverIds[0];
      if (maneuverId !== undefined) {
        chosen.add(maneuverId);
      }
    }
    expect(chosen.size).toBeGreaterThan(1);
  });

  it("returns a legal order for every living enemy in a 2v2", () => {
    const state = parallelPairsState();
    const orders = chooseEnemyOrders(state, "central", createRng(4));
    expect(orders).toHaveLength(2);
    expect(new Set(orders.map((order) => order.aircraftId))).toEqual(
      new Set(["albatros-1", "albatros-2"]),
    );
    for (const order of orders) {
      const aircraft = state.aircraft.find((entry) => entry.id === order.aircraftId);
      const aircraftType = getAircraftType(ALBATROS_DV.id);
      expect(aircraft).toBeDefined();
      expect(aircraftType).toBeDefined();
      if (aircraft === undefined || aircraftType === undefined) {
        continue;
      }
      const legal = availableManeuvers(aircraft, aircraftType.agility, aircraftType.maneuverIds);
      expect(order.maneuverIds).toHaveLength(aircraftType.maneuversPerTurn);
      expect(legal.map((maneuver) => maneuver.id)).toContain(order.maneuverIds[0]);
    }
  });

  it("splits focus when each enemy has a clearly better local target", () => {
    const state = parallelPairsState();
    const plan = planEnemyTurn(state, "central", createRng(4));
    const targets = plan.debug.map((entry) => entry.primaryTargetId);
    expect(targets).toHaveLength(2);
    expect(new Set(targets)).toEqual(new Set(["camel-1", "camel-2"]));
  });

  it("easy AI scores simple paths above fancy ones when nobody is shooting", () => {
    const state = createBattle({
      columns: 12,
      rows: 16,
      aircraft: [
        {
          ...ALBATROS,
          hex: { q: 4, r: 6 },
          heading: 3,
          altitude: 3,
          energy: 2,
        },
      ],
    });
    const aircraft = state.aircraft[0];
    const aircraftType = getAircraftType(ALBATROS_DV.id);
    expect(aircraft).toBeDefined();
    expect(aircraftType).toBeDefined();
    if (aircraft === undefined || aircraftType === undefined) {
      return;
    }
    const straight = getManeuver("straight");
    const tight = getManeuver("hard-left");
    expect(straight).toBeDefined();
    expect(tight).toBeDefined();
    if (straight === undefined || tight === undefined) {
      return;
    }
    const easy = tuningForDifficulty(1);
    const straightPath = calculateManeuverPath(aircraft, straight, aircraftType.agility);
    const tightPath = calculateManeuverPath(aircraft, tight, aircraftType.agility);
    expect(straightPath).toBeDefined();
    expect(tightPath).toBeDefined();
    if (straightPath === undefined || tightPath === undefined) {
      return;
    }
    const simple = scoreManeuverPath(state, aircraft, straightPath, [], easy);
    const fancy = scoreManeuverPath(state, aircraft, tightPath, [], easy);
    expect(simple.breakdown.style).toBeGreaterThan(fancy.breakdown.style);
    expect(simple.score).toBeGreaterThan(fancy.score);
  });

  it("ace AI penalizes sitting in a shot more than easy AI", () => {
    const state = createBattle({
      columns: 12,
      rows: 16,
      aircraft: [
        {
          ...ALBATROS,
          hex: hex(4, 6),
          heading: 0,
          altitude: 2,
          energy: 2,
        },
        {
          ...CAMEL,
          hex: hex(4, 8),
          heading: 0,
          altitude: 2,
          energy: 2,
        },
      ],
    });
    const aircraft = state.aircraft[0];
    const aircraftType = getAircraftType(ALBATROS_DV.id);
    const straight = getManeuver("straight");
    expect(aircraft).toBeDefined();
    expect(aircraftType).toBeDefined();
    expect(straight).toBeDefined();
    if (aircraft === undefined || aircraftType === undefined || straight === undefined) {
      return;
    }
    const path = calculateManeuverPath(aircraft, straight, aircraftType.agility);
    expect(path).toBeDefined();
    if (path === undefined) {
      return;
    }
    const foes = state.aircraft.filter((entry) => entry.side === "allied");
    const easy = scoreManeuverPath(state, aircraft, path, foes, tuningForDifficulty(1));
    const ace = scoreManeuverPath(state, aircraft, path, foes, tuningForDifficulty(5));
    expect(ace.breakdown.danger).toBeLessThan(easy.breakdown.danger);
  });

  it("both enemies pile onto the last living Camel", () => {
    const state = createBattle({
      columns: 12,
      rows: 16,
      aircraft: [
        {
          ...CAMEL,
          id: "camel-1",
          hex: hex(2, 4),
          heading: 3,
          altitude: 2,
          energy: 2,
          destroyed: true,
        },
        {
          ...CAMEL,
          id: "camel-2",
          hex: hex(5, 5),
          heading: 3,
          altitude: 2,
          energy: 2,
        },
        {
          ...ALBATROS,
          id: "albatros-1",
          hex: hex(3, 8),
          heading: 0,
          altitude: 2,
          energy: 2,
        },
        {
          ...ALBATROS,
          id: "albatros-2",
          hex: hex(7, 8),
          heading: 0,
          altitude: 2,
          energy: 2,
        },
      ],
    });
    const plan = planEnemyTurn(state, "central", createRng(4));
    expect(plan.debug).toHaveLength(2);
    expect(plan.debug.every((entry) => entry.primaryTargetId === "camel-2")).toBe(true);
    expect(plan.debug.every((entry) => (entry.candidates.find((candidate) => candidate.maneuverId === entry.chosenManeuverId)?.breakdown.focus ?? 0) > 0)).toBe(true);
  });
});

function headOnState(seed = 1) {
  return createBattle({
    columns: 12,
    rows: 16,
    seed,
    aircraft: [
      {
        ...ALBATROS,
        hex: hex(4, 8),
        heading: 0,
        altitude: 2,
        energy: 2,
      },
      {
        ...CAMEL,
        hex: hex(4, 4),
        heading: 3,
        altitude: 2,
        energy: 2,
      },
    ],
  });
}

function parallelPairsState() {
  return createBattle({
    columns: 12,
    rows: 16,
    aircraft: [
      {
        ...CAMEL,
        id: "camel-1",
        hex: hex(2, 4),
        heading: 3,
        altitude: 2,
        energy: 2,
      },
      {
        ...CAMEL,
        id: "camel-2",
        hex: hex(8, 4),
        heading: 3,
        altitude: 2,
        energy: 2,
      },
      {
        ...ALBATROS,
        id: "albatros-1",
        hex: hex(2, 7),
        heading: 0,
        altitude: 2,
        energy: 2,
      },
      {
        ...ALBATROS,
        id: "albatros-2",
        hex: hex(8, 7),
        heading: 0,
        altitude: 2,
        energy: 2,
      },
    ],
  });
}

function closingOutOfRangeState() {
  return createBattle({
    columns: 12,
    rows: 16,
    aircraft: [
      {
        ...ALBATROS,
        hex: oddQOffsetToAxial(6, 10),
        heading: 0,
        altitude: 2,
        energy: 2,
      },
      {
        ...CAMEL,
        hex: oddQOffsetToAxial(6, 4),
        heading: 3,
        altitude: 2,
        energy: 2,
      },
    ],
  });
}

function pathHasShot(state: ReturnType<typeof createBattle>, maneuverId: string): boolean {
  const aircraft = state.aircraft.find((entry) => entry.id === "albatros-1");
  const foe = state.aircraft.find((entry) => entry.id === "camel-1");
  const aircraftType = getAircraftType(ALBATROS_DV.id);
  const maneuver = getManeuver(maneuverId);
  if (aircraft === undefined || foe === undefined || aircraftType === undefined || maneuver === undefined) {
    return false;
  }
  const path = calculateManeuverPath(aircraft, maneuver, aircraftType.agility);
  if (path === undefined) {
    return false;
  }
  return path.steps.some((step) => {
    const pose = {
      ...aircraft,
      hex: step.hex,
      heading: step.heading,
      altitude: step.altitude,
      energy: step.energy,
    };
    return evaluateFiringOpportunity(pose, foe) !== null;
  });
}

function maneuverStaysOnBoard(
  state: ReturnType<typeof createBattle>,
  maneuverId: string,
  aircraftId = "albatros-1",
): boolean {
  const aircraft = state.aircraft.find((entry) => entry.id === aircraftId);
  const aircraftType = getAircraftType(ALBATROS_DV.id);
  const maneuver = getManeuver(maneuverId);
  if (aircraft === undefined || aircraftType === undefined || maneuver === undefined) {
    return false;
  }
  const path = calculateManeuverPath(aircraft, maneuver, aircraftType.agility);
  if (path === undefined) {
    return false;
  }
  return path.steps.every((step) => isOnBattleBoard(step.hex, state.columns, state.rows));
}
