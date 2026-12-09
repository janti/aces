import { describe, expect, it } from "vitest";
import { createAircraft, createBattle, getAircraft, type BattleState } from "./battle";
import { oddQOffsetToAxial } from "./board";
import { getNeighbor, hex } from "./hex";
import { PROTOTYPE_MANEUVER_IDS } from "./maneuvers";
import { createRng, createSequenceRng } from "./rng";
import {
  hasCompleteOrders,
  resolveTurn,
  type AircraftCapabilities,
  type GetAircraftCapabilities,
} from "./resolve";
import type { AircraftOrder } from "./orders";
import type { BattleEvent } from "./events";
import { isInForwardArc } from "./firing";

const CAMEL = "sopwith-camel";
const ALBATROS = "albatros-dv";
const ALL_IDS = [...PROTOTYPE_MANEUVER_IDS];

const capabilities: GetAircraftCapabilities = (typeId) => {
  const byType: Record<string, AircraftCapabilities> = {
    [CAMEL]: { agility: 3, maneuverIds: ALL_IDS, maneuversPerTurn: 1 },
    [ALBATROS]: { agility: 2, maneuverIds: ALL_IDS, maneuversPerTurn: 1 },
  };
  return byType[typeId];
};

function battle(overrides: Partial<BattleState> = {}): BattleState {
  return createBattle({
    columns: 12,
    rows: 16,
    seed: 7,
    aircraft: [
      {
        id: "camel-1",
        side: "allied",
        typeId: CAMEL,
        hex: hex(0, 8),
        heading: 0,
        altitude: 2,
        energy: 2,
        ammo: 6,
      },
      {
        id: "albatros-1",
        side: "central",
        typeId: ALBATROS,
        hex: hex(4, 4),
        heading: 3,
        altitude: 3,
        energy: 2,
        ammo: 6,
      },
    ],
    ...overrides,
  });
}

function fourShip(): BattleState {
  return createBattle({
    columns: 12,
    rows: 16,
    seed: 7,
    aircraft: [
      {
        id: "camel-1",
        side: "allied",
        typeId: CAMEL,
        hex: hex(0, 8),
        heading: 0,
        altitude: 2,
        energy: 2,
        ammo: 6,
      },
      {
        id: "camel-2",
        side: "allied",
        typeId: CAMEL,
        hex: hex(6, 8),
        heading: 0,
        altitude: 2,
        energy: 2,
        ammo: 6,
      },
      {
        id: "albatros-1",
        side: "central",
        typeId: ALBATROS,
        hex: hex(2, 4),
        heading: 3,
        altitude: 3,
        energy: 2,
        ammo: 6,
      },
      {
        id: "albatros-2",
        side: "central",
        typeId: ALBATROS,
        hex: hex(8, 4),
        heading: 3,
        altitude: 2,
        energy: 2,
        ammo: 6,
      },
    ],
  });
}

function order(aircraftId: string, maneuverId: string): AircraftOrder {
  return { aircraftId, maneuverIds: [maneuverId] };
}

function craft(
  id: string,
  side: "allied" | "central",
  typeId: string,
  hexPos: ReturnType<typeof hex>,
  heading: 0 | 1 | 2 | 3 | 4 | 5,
  ammo = 6,
) {
  return createAircraft({
    id,
    side,
    typeId,
    hex: hexPos,
    heading,
    altitude: 2,
    energy: 2,
    ammo,
  });
}

function moves(
  events: BattleEvent[],
  stepIndex: number,
  aircraftId: string,
): Extract<BattleEvent, { type: "move" }>[] {
  return events.filter(
    (event): event is Extract<BattleEvent, { type: "move" }> =>
      event.type === "move" && event.stepIndex === stepIndex && event.aircraftId === aircraftId,
  );
}

describe("hasCompleteOrders", () => {
  it("requires a valid order for every living player aircraft", () => {
    const state = battle();
    expect(hasCompleteOrders(state, "allied", [], capabilities)).toBe(false);
    expect(hasCompleteOrders(state, "allied", [order("camel-1", "straight")], capabilities)).toBe(
      true,
    );
  });

  it("requires orders for both Camels in a 2v2", () => {
    const state = fourShip();
    expect(hasCompleteOrders(state, "allied", [order("camel-1", "straight")], capabilities)).toBe(
      false,
    );
    expect(
      hasCompleteOrders(
        state,
        "allied",
        [order("camel-1", "straight"), order("camel-2", "gentle-left")],
        capabilities,
      ),
    ).toBe(true);
    expect(
      hasCompleteOrders(
        state,
        "allied",
        [
          order("camel-1", "straight"),
          order("camel-2", "gentle-left"),
          order("albatros-1", "dive"),
        ],
        capabilities,
      ),
    ).toBe(true);
  });

  it("requires a full maneuver queue when maneuversPerTurn is greater than one", () => {
    const multi: GetAircraftCapabilities = (typeId) => {
      const base = capabilities(typeId);
      return base === undefined ? undefined : { ...base, maneuversPerTurn: 2 };
    };
    const state = battle();
    expect(hasCompleteOrders(state, "allied", [order("camel-1", "straight")], multi)).toBe(false);
    expect(
      hasCompleteOrders(
        state,
        "allied",
        [{ aircraftId: "camel-1", maneuverIds: ["straight", "gentle-left"] }],
        multi,
      ),
    ).toBe(true);
  });
});

describe("resolveTurn", () => {
  it("does not mutate the input BattleState", () => {
    const state = battle();
    const snapshot = JSON.stringify(state);
    resolveTurn(state, [order("camel-1", "straight")], [order("albatros-1", "straight")], createRng(1), capabilities);
    expect(JSON.stringify(state)).toBe(snapshot);
  });

  it("is deterministic for the same orders and seed", () => {
    const state = battle();
    const first = resolveTurn(
      state,
      [order("camel-1", "gentle-right")],
      [order("albatros-1", "climb")],
      createRng(99),
      capabilities,
    );
    const second = resolveTurn(
      state,
      [order("camel-1", "gentle-right")],
      [order("albatros-1", "climb")],
      createRng(99),
      capabilities,
    );
    expect(first.state).toEqual(second.state);
    expect(first.events).toEqual(second.events);
    expect(JSON.parse(JSON.stringify(first.events))).toEqual(first.events);
  });

  it("round-trips a 2v2 turn result through JSON, including after cloning BattleState", () => {
    const state = fourShip();
    const playerOrders = [order("camel-1", "gentle-right"), order("camel-2", "climb")];
    const enemyOrders = [order("albatros-1", "dive"), order("albatros-2", "hard-left")];
    const cloned = JSON.parse(JSON.stringify(state)) as BattleState;
    const first = resolveTurn(state, playerOrders, enemyOrders, createRng(11), capabilities);
    const second = resolveTurn(cloned, playerOrders, enemyOrders, createRng(11), capabilities);
    expect(second).toEqual(first);
    expect(JSON.parse(JSON.stringify(first))).toEqual(first);
    expect(first.state.aircraft.every((aircraft) => typeof aircraft.hex.q === "number")).toBe(true);
    expect(first.events.every((event) => typeof event.type === "string")).toBe(true);
  });

  it("moves both aircraft through synchronized steps", () => {
    const state = battle();
    const { state: next, events } = resolveTurn(
      state,
      [order("camel-1", "straight")],
      [order("albatros-1", "straight")],
      createRng(1),
      capabilities,
    );

    expect(getAircraft(next, "camel-1")?.hex).toEqual(hex(0, 6));
    expect(getAircraft(next, "albatros-1")?.hex).toEqual(hex(4, 6));
    expect(moves(events, 0, "camel-1")[0]?.to).toEqual(hex(0, 7));
    expect(moves(events, 1, "camel-1")[0]?.to).toEqual(hex(0, 6));
    expect(moves(events, 0, "albatros-1")[0]?.to).toEqual(hex(4, 5));
    expect(moves(events, 1, "albatros-1")[0]?.to).toEqual(hex(4, 6));
    expect(events[0]).toEqual({ type: "turn-started", turn: 1 });
    expect(events.at(-1)).toEqual({ type: "turn-ended", turn: 1 });
    expect(next.turn).toBe(2);
    expect(next.phase).toBe("planning");
  });

  it("holds a finished shorter maneuver while a longer one completes", () => {
    const state = battle();
    const { state: next, events } = resolveTurn(
      state,
      [order("camel-1", "climb")],
      [order("albatros-1", "straight")],
      createRng(1),
      capabilities,
    );

    const camelHold = moves(events, 1, "camel-1")[0];
    const albatrosSecond = moves(events, 1, "albatros-1")[0];
    expect(camelHold?.from).toEqual(hex(0, 7));
    expect(camelHold?.to).toEqual(hex(0, 7));
    expect(albatrosSecond?.from).toEqual(hex(4, 5));
    expect(albatrosSecond?.to).toEqual(hex(4, 6));
    expect(getAircraft(next, "camel-1")?.hex).toEqual(hex(0, 7));
    expect(getAircraft(next, "albatros-1")?.hex).toEqual(hex(4, 6));
  });

  it("applies resulting headings after a gentle right", () => {
    const state = battle();
    const { state: next, events } = resolveTurn(
      state,
      [order("camel-1", "gentle-right")],
      [order("albatros-1", "straight")],
      createRng(1),
      capabilities,
    );

    const camel = getAircraft(next, "camel-1");
    expect(camel?.heading).toBe(1);
    expect(camel?.hex).toEqual(getNeighbor(hex(0, 7), 1));
    expect(moves(events, 1, "camel-1")[0]?.heading).toBe(1);
    expect(getAircraft(next, "albatros-1")?.heading).toBe(3);
  });

  it("applies altitude and energy on the last maneuver step", () => {
    const state = battle();
    const { state: next, events } = resolveTurn(
      state,
      [order("camel-1", "climb")],
      [order("albatros-1", "dive")],
      createRng(1),
      capabilities,
    );

    const camel = getAircraft(next, "camel-1");
    const albatros = getAircraft(next, "albatros-1");
    expect(camel).toMatchObject({ altitude: 3, energy: 1, hex: hex(0, 7) });
    expect(albatros).toMatchObject({ altitude: 2, energy: 3, hex: hex(4, 6) });
    expect(moves(events, 0, "camel-1")[0]).toMatchObject({ altitude: 3, energy: 1 });
    expect(moves(events, 0, "albatros-1")[0]).toMatchObject({ altitude: 3, energy: 2 });
    expect(moves(events, 1, "albatros-1")[0]).toMatchObject({ altitude: 2, energy: 3 });
  });

  it("uses the lexicographically smallest id as the collision winner", () => {
    const state = createBattle({
      columns: 12,
      rows: 16,
      seed: 1,
      aircraft: [
        {
          id: "alpha-1",
          side: "allied",
          typeId: CAMEL,
          hex: hex(0, 0),
          heading: 1,
          altitude: 2,
          energy: 2,
          ammo: 6,
        },
        {
          id: "bravo-1",
          side: "central",
          typeId: ALBATROS,
          hex: hex(2, -1),
          heading: 5,
          altitude: 2,
          energy: 2,
          ammo: 6,
        },
      ],
    });

    const { state: next, events } = resolveTurn(
      state,
      [order("alpha-1", "climb")],
      [order("bravo-1", "climb")],
      createRng(1),
      capabilities,
    );

    expect(getAircraft(next, "alpha-1")).toMatchObject({
      hex: hex(1, -1),
      heading: 1,
      altitude: 3,
      energy: 1,
    });
    expect(getAircraft(next, "bravo-1")).toMatchObject({
      hex: hex(2, -1),
      heading: 5,
      altitude: 3,
      energy: 1,
    });
    expect(events.some((event) => event.type === "collision")).toBe(true);
    const collision = events.find((event) => event.type === "collision");
    expect(collision).toMatchObject({
      type: "collision",
      winnerId: "alpha-1",
      displacedIds: ["bravo-1"],
      hex: hex(1, -1),
      altitude: 3,
    });
  });

  it("leaves aircraft in place when a maneuver is illegal", () => {
    const high = createAircraft({
      id: "camel-1",
      side: "allied",
      typeId: CAMEL,
      hex: hex(0, 0),
      heading: 0,
      altitude: 4,
      energy: 0,
      ammo: 6,
    });
    const state = battle({ aircraft: [high] });
    const { state: next, events } = resolveTurn(
      state,
      [order("camel-1", "climb")],
      [],
      createRng(1),
      capabilities,
    );
    expect(getAircraft(next, "camel-1")).toMatchObject({
      hex: hex(0, 0),
      altitude: 4,
      energy: 0,
    });
    expect(events.filter((event) => event.type === "move")).toHaveLength(0);
  });
});

describe("firing during resolveTurn", () => {
  it("fires when the target crosses the arc mid-maneuver but is outside it at the end", () => {
    const state = battle({
      aircraft: [
        craft("camel-1", "allied", CAMEL, hex(0, 6), 0),
        craft("albatros-1", "central", ALBATROS, hex(0, 3), 3),
      ],
    });

    const { state: next, events } = resolveTurn(
      state,
      [order("camel-1", "straight")],
      [order("albatros-1", "straight")],
      createRng(3),
      capabilities,
    );

    const fires = events.filter((event): event is Extract<BattleEvent, { type: "fire" }> => event.type === "fire");
    expect(
      fires.filter((event) => event.stepIndex === 0).map((event) => event.shooterId),
    ).toEqual(["albatros-1", "camel-1"]);

    const camel = getAircraft(next, "camel-1");
    const albatros = getAircraft(next, "albatros-1");
    expect(camel?.hex).toEqual(hex(0, 4));
    expect(albatros?.hex).toEqual(hex(0, 5));
    expect(camel && albatros && isInForwardArc(camel.hex, camel.heading, albatros.hex)).toBe(false);
    expect(fires.some((event) => event.shooterId === "camel-1" && event.stepIndex === 1)).toBe(false);
  });

  it("consumes ammo when firing and does not fire without ammo", () => {
    const loaded = battle({
      aircraft: [
        craft("camel-1", "allied", CAMEL, hex(0, 6), 0),
        craft("albatros-1", "central", ALBATROS, hex(0, 3), 3),
      ],
    });
    const withAmmo = resolveTurn(
      loaded,
      [order("camel-1", "straight")],
      [order("albatros-1", "straight")],
      createRng(4),
      capabilities,
    );
    expect(withAmmo.events.some((event) => event.type === "fire" && event.shooterId === "camel-1")).toBe(
      true,
    );
    expect(getAircraft(withAmmo.state, "camel-1")?.ammo).toBe(5);

    const empty = battle({
      aircraft: [
        craft("camel-1", "allied", CAMEL, hex(0, 6), 0, 0),
        craft("albatros-1", "central", ALBATROS, hex(0, 3), 3),
      ],
    });
    const withoutAmmo = resolveTurn(
      empty,
      [order("camel-1", "straight")],
      [order("albatros-1", "straight")],
      createRng(4),
      capabilities,
    );
    expect(withoutAmmo.events.some((event) => event.type === "fire" && event.shooterId === "camel-1")).toBe(
      false,
    );
    expect(getAircraft(withoutAmmo.state, "camel-1")?.ammo).toBe(0);
  });

  it("does not fire at a target behind the shooter", () => {
    const state = battle({
      aircraft: [
        craft("camel-1", "allied", CAMEL, hex(2, 6), 0),
        craft("albatros-1", "central", ALBATROS, hex(2, 8), 0),
      ],
    });
    const { events } = resolveTurn(
      state,
      [order("camel-1", "straight")],
      [order("albatros-1", "straight")],
      createRng(5),
      capabilities,
    );
    expect(events.some((event) => event.type === "fire" && event.shooterId === "camel-1")).toBe(false);
  });

  it("can fire on multiple synchronized steps and orders fire events deterministically", () => {
    const state = battle({
      aircraft: [
        craft("camel-1", "allied", CAMEL, hex(0, 8), 0),
        craft("albatros-1", "central", ALBATROS, hex(0, 5), 0),
      ],
    });
    const first = resolveTurn(
      state,
      [order("camel-1", "straight")],
      [order("albatros-1", "straight")],
      createSequenceRng([0.99]),
      capabilities,
    );
    const second = resolveTurn(
      state,
      [order("camel-1", "straight")],
      [order("albatros-1", "straight")],
      createSequenceRng([0.99]),
      capabilities,
    );

    const fires = first.events.filter(
      (event): event is Extract<BattleEvent, { type: "fire" }> => event.type === "fire",
    );
    expect(fires.map((event) => event.stepIndex)).toEqual([0, 1]);
    expect(fires.every((event) => event.shooterId === "camel-1" && event.targetId === "albatros-1")).toBe(
      true,
    );
    expect(first.events).toEqual(second.events);
  });
});

describe("hits and component damage", () => {
  function duel() {
    return battle({
      aircraft: [
        craft("camel-1", "allied", CAMEL, hex(0, 6), 0),
        craft("albatros-1", "central", ALBATROS, hex(0, 3), 3),
      ],
    });
  }

  it("repeats identical combat results for the same seed", () => {
    const state = duel();
    const first = resolveTurn(
      state,
      [order("camel-1", "straight")],
      [order("albatros-1", "straight")],
      createRng(11),
      capabilities,
    );
    const second = resolveTurn(
      state,
      [order("camel-1", "straight")],
      [order("albatros-1", "straight")],
      createRng(11),
      capabilities,
    );
    expect(first.state).toEqual(second.state);
    expect(first.events).toEqual(second.events);
    expect(first.events.some((event) => event.type === "fire")).toBe(true);
    const combat = first.events.filter(
      (event) =>
        event.type === "fire" ||
        event.type === "hit" ||
        event.type === "miss" ||
        event.type === "damage" ||
        event.type === "destroyed",
    );
    expect(combat.length).toBeGreaterThan(0);
    expect(JSON.parse(JSON.stringify(first.events))).toEqual(first.events);
  });

  it("can produce different combat results for different seeds", () => {
    const state = duel();
    const baseline = resolveTurn(
      state,
      [order("camel-1", "straight")],
      [order("albatros-1", "straight")],
      createRng(1),
      capabilities,
    );
    let foundDifference = false;
    for (let seed = 2; seed <= 80; seed += 1) {
      const other = resolveTurn(
        state,
        [order("camel-1", "straight")],
        [order("albatros-1", "straight")],
        createRng(seed),
        capabilities,
      );
      if (JSON.stringify(other.events) !== JSON.stringify(baseline.events)) {
        foundDifference = true;
        break;
      }
    }
    expect(foundDifference).toBe(true);
  });

  it("applies component damage from a forced hit", () => {
    const { state, events } = resolveTurn(
      duel(),
      [order("camel-1", "straight")],
      [order("albatros-1", "straight")],
      createSequenceRng([0, 0.99, 0]),
      capabilities,
    );
    expect(events.map((event) => event.type).filter((type) => type !== "move")).toContain("hit");
    expect(events.some((event) => event.type === "damage")).toBe(true);
    const camelDamage = getAircraft(state, "albatros-1")?.damage;
    const albatrosDamage = getAircraft(state, "camel-1")?.damage;
    expect(
      (camelDamage?.engine ?? 0) +
        (camelDamage?.wings ?? 0) +
        (camelDamage?.controls ?? 0) +
        (camelDamage?.pilot ?? 0) +
        (albatrosDamage?.engine ?? 0) +
        (albatrosDamage?.wings ?? 0) +
        (albatrosDamage?.controls ?? 0) +
        (albatrosDamage?.pilot ?? 0),
    ).toBeGreaterThan(0);
  });

  it("emits fire then miss, or fire then hit then damage", () => {
    const miss = resolveTurn(
      duel(),
      [order("camel-1", "straight")],
      [order("albatros-1", "straight")],
      createSequenceRng([0.99]),
      capabilities,
    );
    const missTypes = miss.events.map((event) => event.type);
    const missFire = missTypes.indexOf("fire");
    expect(missTypes[missFire]).toBe("fire");
    expect(missTypes[missFire + 1]).toBe("miss");

    const hit = resolveTurn(
      duel(),
      [order("camel-1", "straight")],
      [order("albatros-1", "straight")],
      createSequenceRng([0, 0.99, 0]),
      capabilities,
    );
    const hitTypes = hit.events.map((event) => event.type);
    const hitFire = hitTypes.indexOf("fire");
    expect(hitTypes.slice(hitFire, hitFire + 3)).toEqual(["fire", "hit", "damage"]);
  });

  it("does not let a destroyed aircraft move or fire", () => {
    const wrecked = createAircraft({
      id: "albatros-1",
      side: "central",
      typeId: ALBATROS,
      hex: hex(0, 3),
      heading: 3,
      altitude: 2,
      energy: 2,
      ammo: 6,
      destroyed: true,
    });
    const state = battle({
      aircraft: [craft("camel-1", "allied", CAMEL, hex(0, 6), 0), wrecked],
    });
    const { state: next, events } = resolveTurn(
      state,
      [order("camel-1", "straight")],
      [order("albatros-1", "straight")],
      createRng(1),
      capabilities,
    );
    expect(events.some((event) => event.type === "move" && event.aircraftId === "albatros-1")).toBe(
      false,
    );
    expect(events.some((event) => event.type === "fire" && event.shooterId === "albatros-1")).toBe(
      false,
    );
    expect(getAircraft(next, "albatros-1")?.hex).toEqual(hex(0, 3));
    expect(getAircraft(next, "camel-1")?.hex).toEqual(hex(0, 4));
  });

  it("stops a destroyed aircraft from acting after a catastrophic hit", () => {
    const state = battle({
      aircraft: [
        craft("camel-1", "allied", CAMEL, hex(0, 8), 0),
        craft("albatros-1", "central", ALBATROS, hex(0, 5), 0),
      ],
    });
    const { state: next, events } = resolveTurn(
      state,
      [order("camel-1", "straight")],
      [order("albatros-1", "straight")],
      createSequenceRng([0, 0]),
      capabilities,
    );
    expect(events.some((event) => event.type === "destroyed" && event.aircraftId === "albatros-1")).toBe(
      true,
    );
    expect(getAircraft(next, "albatros-1")?.destroyed).toBe(true);
    expect(
      events.some(
        (event) => event.type === "fire" && event.shooterId === "albatros-1",
      ),
    ).toBe(false);
    expect(
      events.some(
        (event) =>
          event.type === "move" && event.aircraftId === "albatros-1" && event.stepIndex === 1,
      ),
    ).toBe(false);
    expect(
      events.some(
        (event) => event.type === "fire" && event.shooterId === "camel-1" && event.stepIndex === 1,
      ),
    ).toBe(false);
  });

  it("lets engine damage prevent climb during the next resolve", () => {
    const damaged = createAircraft({
      id: "camel-1",
      side: "allied",
      typeId: CAMEL,
      hex: hex(0, 0),
      heading: 0,
      altitude: 2,
      energy: 3,
      ammo: 6,
      damage: { engine: 2, wings: 0, controls: 0, pilot: 0 },
    });
    const state = battle({ aircraft: [damaged] });
    const { state: next, events } = resolveTurn(
      state,
      [order("camel-1", "climb")],
      [],
      createRng(1),
      capabilities,
    );
    expect(getAircraft(next, "camel-1")).toMatchObject({
      hex: hex(0, 0),
      altitude: 2,
      energy: 3,
    });
    expect(events.filter((event) => event.type === "move")).toHaveLength(0);
  });

  it("disengages an aircraft that flies off the board and can end the match", () => {
    const state = battle({
      aircraft: [
        craft("camel-1", "allied", CAMEL, oddQOffsetToAxial(2, 12), 0),
        craft("albatros-1", "central", ALBATROS, oddQOffsetToAxial(5, 0), 0),
      ],
    });
    const { state: next, events } = resolveTurn(
      state,
      [order("camel-1", "straight")],
      [order("albatros-1", "straight")],
      createRng(1),
      capabilities,
    );
    expect(events.some((event) => event.type === "disengaged" && event.aircraftId === "albatros-1")).toBe(
      true,
    );
    expect(getAircraft(next, "albatros-1")?.disengaged).toBe(true);
    expect(next.phase).toBe("finished");
  });

  it("marks the battle finished after a catastrophic kill", () => {
    const state = battle({
      aircraft: [
        craft("camel-1", "allied", CAMEL, hex(0, 8), 0),
        craft("albatros-1", "central", ALBATROS, hex(0, 5), 0),
      ],
    });
    const { state: next } = resolveTurn(
      state,
      [order("camel-1", "straight")],
      [order("albatros-1", "straight")],
      createSequenceRng([0, 0]),
      capabilities,
    );
    expect(getAircraft(next, "albatros-1")?.destroyed).toBe(true);
    expect(next.phase).toBe("finished");
    expect(next.turn).toBe(1);
  });
});

describe("2v2 resolution", () => {
  it("moves all four aircraft on the same synchronized steps", () => {
    const { events } = resolveTurn(
      fourShip(),
      [order("camel-1", "straight"), order("camel-2", "straight")],
      [order("albatros-1", "straight"), order("albatros-2", "straight")],
      createRng(1),
      capabilities,
    );
    for (const id of ["camel-1", "camel-2", "albatros-1", "albatros-2"]) {
      expect(moves(events, 0, id)).toHaveLength(1);
      expect(moves(events, 1, id)).toHaveLength(1);
    }
  });

  it("can produce firing opportunities between both hostile pairs", () => {
    const state = battle({
      aircraft: [
        craft("camel-1", "allied", CAMEL, hex(0, 6), 0),
        craft("camel-2", "allied", CAMEL, hex(6, 6), 0),
        craft("albatros-1", "central", ALBATROS, hex(0, 3), 3),
        craft("albatros-2", "central", ALBATROS, hex(6, 3), 3),
      ],
    });
    const { events } = resolveTurn(
      state,
      [order("camel-1", "straight"), order("camel-2", "straight")],
      [order("albatros-1", "straight"), order("albatros-2", "straight")],
      createSequenceRng([0.99]),
      capabilities,
    );
    const fires = events.filter((event): event is Extract<BattleEvent, { type: "fire" }> => event.type === "fire");
    const stepZero = fires.filter((event) => event.stepIndex === 0);
    expect(new Set(stepZero.map((event) => event.shooterId))).toEqual(
      new Set(["camel-1", "camel-2", "albatros-1", "albatros-2"]),
    );
    expect(stepZero.some((event) => event.shooterId === "camel-1" && event.targetId === "albatros-1")).toBe(
      true,
    );
    expect(stepZero.some((event) => event.shooterId === "camel-2" && event.targetId === "albatros-2")).toBe(
      true,
    );
  });

  it("stops a destroyed aircraft mid-turn while the others keep flying", () => {
    const state = battle({
      aircraft: [
        craft("camel-1", "allied", CAMEL, hex(0, 8), 0),
        craft("albatros-1", "central", ALBATROS, hex(0, 5), 0),
        craft("camel-2", "allied", CAMEL, hex(6, 10), 3),
        craft("albatros-2", "central", ALBATROS, hex(6, 2), 0),
      ],
    });
    const { state: next, events } = resolveTurn(
      state,
      [order("camel-1", "straight"), order("camel-2", "straight")],
      [order("albatros-1", "straight"), order("albatros-2", "straight")],
      createSequenceRng([0, 0]),
      capabilities,
    );
    expect(events.some((event) => event.type === "destroyed" && event.aircraftId === "albatros-1")).toBe(
      true,
    );
    expect(getAircraft(next, "albatros-1")?.destroyed).toBe(true);
    expect(
      events.some(
        (event) =>
          event.type === "move" && event.aircraftId === "albatros-1" && event.stepIndex === 1,
      ),
    ).toBe(false);
    expect(moves(events, 1, "camel-1")).toHaveLength(1);
    expect(moves(events, 1, "camel-2")).toHaveLength(1);
    expect(moves(events, 1, "albatros-2")).toHaveLength(1);
    expect(getAircraft(next, "camel-2")?.destroyed).toBe(false);
    expect(getAircraft(next, "albatros-2")?.destroyed).toBe(false);
    expect(next.phase).toBe("planning");
  });
});

describe("fixed guns and fire discipline", () => {
  function duel(camelHeading: 0 | 1, albatrosHex: ReturnType<typeof hex>, albatrosHeading: 0 | 1 | 3) {
    return battle({
      aircraft: battle().aircraft.map((aircraft) =>
        aircraft.id === "camel-1"
          ? { ...aircraft, heading: camelHeading }
          : { ...aircraft, hex: albatrosHex, heading: albatrosHeading, altitude: 2 },
      ),
    });
  }

  function camelFireSteps(events: readonly BattleEvent[]): number[] {
    return events
      .filter((event): event is Extract<BattleEvent, { type: "fire" }> => event.type === "fire")
      .filter((event) => event.shooterId === "camel-1")
      .map((event) => event.stepIndex);
  }

  it("does not fire nose guns on a step where the shooter only pivots", () => {
    const start = hex(0, 8);
    const ahead = getNeighbor(getNeighbor(start, 1), 1);
    const state = duel(0, ahead, 1);
    const result = resolveTurn(
      state,
      [{ aircraftId: "camel-1", maneuverIds: ["hard-right"] }],
      [{ aircraftId: "albatros-1", maneuverIds: ["straight"] }],
      createSequenceRng([0.99]),
      capabilities,
    );
    // Step 0 of a hard right is a rotation in place: the target is dead ahead but no shot.
    expect(camelFireSteps(result.events)).not.toContain(0);
  });

  it("holds snapshot fire under aimed discipline but still takes good shots", () => {
    const state = duel(0, hex(0, 3), 3);
    const run = (discipline: "any" | "aimed") =>
      camelFireSteps(
        resolveTurn(
          state,
          [{ aircraftId: "camel-1", maneuverIds: ["straight"], fireDiscipline: discipline }],
          [{ aircraftId: "albatros-1", maneuverIds: ["straight"] }],
          createSequenceRng([0.99]),
          capabilities,
        ).events,
      );
    expect(run("any")).toContain(0);
    expect(run("aimed")).not.toContain(0);
    expect(run("aimed")).toContain(1);
  });

  it("does not spend ammo on a held snapshot", () => {
    const state = duel(0, hex(0, 3), 3);
    const result = resolveTurn(
      state,
      [{ aircraftId: "camel-1", maneuverIds: ["straight"], fireDiscipline: "aimed" }],
      [{ aircraftId: "albatros-1", maneuverIds: ["straight"] }],
      createSequenceRng([0.99]),
      capabilities,
    );
    const shots = camelFireSteps(result.events).length;
    expect(getAircraft(result.state, "camel-1")?.ammo).toBe(6 - shots);
  });
});
