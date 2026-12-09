import { describe, expect, it } from "vitest";
import { createAircraft } from "./battle";
import { DIRECTIONS, getNeighbor, hex, rotateDirection } from "./hex";
import {
  CLIMB,
  DIVE,
  GENTLE_LEFT,
  GENTLE_RIGHT,
  HARD_LEFT,
  HARD_RIGHT,
  SLIP_LEFT,
  STRAIGHT,
  TIGHT_LEFT,
  availableManeuvers,
  calculateManeuverPath,
  isManeuverLegal,
  resolveEnergyDelta,
} from "./maneuvers";
import { ALTITUDE_MAX, ALTITUDE_MIN, ENERGY_MAX } from "./tuning";

const CAMEL_AGILITY = 3;
const ALBATROS_AGILITY = 2;
const ALL_IDS = [
  "straight",
  "gentle-left",
  "gentle-right",
  "hard-left",
  "hard-right",
  "climb",
  "dive",
];

function plane(overrides: Partial<Parameters<typeof createAircraft>[0]> = {}) {
  return createAircraft({
    id: "test",
    side: "allied",
    typeId: "sopwith-camel",
    hex: hex(0, 0),
    heading: 0,
    altitude: 2,
    energy: 2,
    ammo: 6,
    ...overrides,
  });
}

describe("straight movement", () => {
  it("moves two hexes forward without turning and regains energy", () => {
    const aircraft = plane({ heading: 0 });
    const path = calculateManeuverPath(aircraft, STRAIGHT, CAMEL_AGILITY);
    expect(path?.steps).toHaveLength(2);
    expect(path?.steps[0]).toMatchObject({ hex: hex(0, -1), heading: 0, altitude: 2, energy: 2 });
    expect(path?.final).toMatchObject({ hex: hex(0, -2), heading: 0, altitude: 2, energy: 3 });
  });

  it("advances two hexes along every heading and keeps that heading", () => {
    for (const heading of DIRECTIONS) {
      const path = calculateManeuverPath(plane({ heading }), STRAIGHT, CAMEL_AGILITY);
      expect(path?.final.heading).toBe(heading);
      expect(path?.final.hex).toEqual(getNeighbor(getNeighbor(hex(0, 0), heading), heading));
    }
  });
});

describe("gentle turns", () => {
  it("curves left: forward, rotate CCW, forward", () => {
    const aircraft = plane({ heading: 0 });
    const path = calculateManeuverPath(aircraft, GENTLE_LEFT, CAMEL_AGILITY);
    expect(path?.steps[0]?.hex).toEqual(hex(0, -1));
    expect(path?.steps[1]).toMatchObject({ hex: hex(0, -1), heading: 5 });
    expect(path?.final?.heading).toBe(5);
    expect(path?.final?.hex).toEqual(getNeighbor(hex(0, -1), 5));
  });

  it("curves right: forward, rotate CW, forward", () => {
    const aircraft = plane({ heading: 0 });
    const path = calculateManeuverPath(aircraft, GENTLE_RIGHT, CAMEL_AGILITY);
    expect(path?.steps[0]?.hex).toEqual(hex(0, -1));
    expect(path?.steps[1]).toMatchObject({ hex: hex(0, -1), heading: 1 });
    expect(path?.final?.heading).toBe(1);
    expect(path?.final?.hex).toEqual(getNeighbor(hex(0, -1), 1));
  });
});

describe("hard turns", () => {
  it("turns tighter than a gentle turn", () => {
    const aircraft = plane({ heading: 0 });
    const hard = calculateManeuverPath(aircraft, HARD_LEFT, CAMEL_AGILITY);
    const gentle = calculateManeuverPath(aircraft, GENTLE_LEFT, CAMEL_AGILITY);
    expect(hard?.final.heading).toBe(4);
    expect(hard?.final.hex).toEqual(hex(-1, 0));
    expect(hard?.final.energy).toBe(1);
    expect(gentle?.final.hex).not.toEqual(hard?.final.hex);
  });
});

describe("rotation from all six headings", () => {
  it("gentle right changes heading by +1 from every start heading", () => {
    for (const heading of DIRECTIONS) {
      const aircraft = plane({ heading });
      const path = calculateManeuverPath(aircraft, GENTLE_RIGHT, CAMEL_AGILITY);
      expect(path?.steps[0]?.hex).toEqual(getNeighbor(hex(0, 0), heading));
      expect(path?.final.heading).toBe(rotateDirection(heading, 1));
    }
  });

  it("gentle left changes heading by -1 from every start heading", () => {
    for (const heading of DIRECTIONS) {
      const path = calculateManeuverPath(plane({ heading }), GENTLE_LEFT, CAMEL_AGILITY);
      expect(path?.final.heading).toBe(rotateDirection(heading, -1));
    }
  });
});

describe("climb and dive", () => {
  it("climb moves one hex, gains altitude, spends energy", () => {
    const path = calculateManeuverPath(plane({ altitude: 2, energy: 2 }), CLIMB, CAMEL_AGILITY);
    expect(path?.steps).toHaveLength(1);
    expect(path?.final).toMatchObject({
      hex: hex(0, -1),
      heading: 0,
      altitude: 3,
      energy: 1,
    });
    expect(path?.altitudeDelta).toBe(1);
    expect(path?.energyDelta).toBe(-1);
  });

  it("dive moves two hexes, loses altitude, gains energy", () => {
    const path = calculateManeuverPath(plane({ altitude: 2, energy: 1 }), DIVE, CAMEL_AGILITY);
    expect(path?.final).toMatchObject({
      hex: hex(0, -2),
      heading: 0,
      altitude: 1,
      energy: 2,
    });
  });
});

describe("altitude and energy limits", () => {
  it("rejects climb at max altitude or without energy", () => {
    expect(isManeuverLegal(plane({ altitude: ALTITUDE_MAX, energy: 3 }), CLIMB, CAMEL_AGILITY)).toBe(
      false,
    );
    expect(isManeuverLegal(plane({ altitude: 2, energy: 0 }), CLIMB, CAMEL_AGILITY)).toBe(false);
    expect(calculateManeuverPath(plane({ altitude: ALTITUDE_MAX }), CLIMB, CAMEL_AGILITY)).toBeUndefined();
  });

  it("rejects dive at minimum altitude", () => {
    expect(isManeuverLegal(plane({ altitude: ALTITUDE_MIN, energy: 1 }), DIVE, CAMEL_AGILITY)).toBe(
      false,
    );
    expect(calculateManeuverPath(plane({ altitude: ALTITUDE_MIN }), DIVE, CAMEL_AGILITY)).toBeUndefined();
  });

  it("clamps dive energy at the maximum", () => {
    const path = calculateManeuverPath(
      plane({ altitude: 2, energy: ENERGY_MAX }),
      DIVE,
      CAMEL_AGILITY,
    );
    expect(path?.final.energy).toBe(ENERGY_MAX);
    expect(path?.energyDelta).toBe(0);
  });
});

describe("hard-turn energy requirement", () => {
  it("costs 1 energy for high agility and 2 for lower agility", () => {
    expect(resolveEnergyDelta(HARD_RIGHT, CAMEL_AGILITY)).toBe(-1);
    expect(resolveEnergyDelta(HARD_RIGHT, ALBATROS_AGILITY)).toBe(-2);
  });

  it("rejects a hard turn without enough energy", () => {
    const tired = plane({ energy: 0 });
    expect(calculateManeuverPath(tired, HARD_LEFT, CAMEL_AGILITY)).toBeUndefined();
    expect(calculateManeuverPath(plane({ energy: 1 }), HARD_LEFT, ALBATROS_AGILITY)).toBeUndefined();
    expect(calculateManeuverPath(plane({ energy: 1 }), HARD_LEFT, CAMEL_AGILITY)?.final.energy).toBe(
      0,
    );
  });
});

describe("aircraft-specific availability", () => {
  it("offers Camel a hard turn at 1 energy, but not the Albatros", () => {
    const lowEnergy = plane({ energy: 1, altitude: 2 });
    const camelIds = availableManeuvers(lowEnergy, CAMEL_AGILITY, ALL_IDS).map((m) => m.id);
    const albatrosIds = availableManeuvers(lowEnergy, ALBATROS_AGILITY, ALL_IDS).map((m) => m.id);
    expect(camelIds).toContain("hard-left");
    expect(camelIds).toContain("hard-right");
    expect(albatrosIds).not.toContain("hard-left");
    expect(albatrosIds).not.toContain("hard-right");
    expect(albatrosIds).toContain("straight");
  });

  it("gives Camel tight turns that Albatros cannot fly", () => {
    const aircraft = plane({ energy: 2 });
    expect(calculateManeuverPath(aircraft, TIGHT_LEFT, CAMEL_AGILITY)?.final.heading).toBe(4);
    expect(calculateManeuverPath(aircraft, TIGHT_LEFT, ALBATROS_AGILITY)).toBeUndefined();
  });

  it("sideslips left while restoring the original heading", () => {
    const path = calculateManeuverPath(plane({ heading: 0 }), SLIP_LEFT, CAMEL_AGILITY);
    expect(path?.final.heading).toBe(0);
    expect(path?.final.hex).toEqual(hex(-1, -1));
    expect(path?.steps[0]?.heading).toBe(5);
  });

  it("round-trips a maneuver definition through JSON", () => {
    expect(JSON.parse(JSON.stringify(STRAIGHT))).toEqual(STRAIGHT);
  });
});

describe("component damage and maneuvers", () => {
  it("makes engine damage spend extra energy and can block climb", () => {
    const strained = plane({ energy: 1, damage: { engine: 1, wings: 0, controls: 0, pilot: 0 } });
    expect(isManeuverLegal(strained, CLIMB, CAMEL_AGILITY)).toBe(false);
    expect(resolveEnergyDelta(CLIMB, CAMEL_AGILITY, strained.damage)).toBe(-2);

    const wreckedEngine = plane({
      energy: 3,
      damage: { engine: 2, wings: 0, controls: 0, pilot: 0 },
    });
    expect(isManeuverLegal(wreckedEngine, CLIMB, CAMEL_AGILITY)).toBe(false);
    expect(isManeuverLegal(wreckedEngine, STRAIGHT, CAMEL_AGILITY)).toBe(true);
  });

  it("makes wing damage reduce agility and can ban hard turns", () => {
    const bent = plane({
      energy: 1,
      damage: { engine: 0, wings: 1, controls: 0, pilot: 0 },
    });
    expect(isManeuverLegal(bent, HARD_LEFT, CAMEL_AGILITY)).toBe(false);
    expect(resolveEnergyDelta(HARD_LEFT, CAMEL_AGILITY, bent.damage)).toBe(-2);

    const shredded = plane({
      energy: 3,
      damage: { engine: 0, wings: 2, controls: 0, pilot: 0 },
    });
    expect(isManeuverLegal(shredded, HARD_LEFT, CAMEL_AGILITY)).toBe(false);
    expect(isManeuverLegal(shredded, TIGHT_LEFT, CAMEL_AGILITY)).toBe(false);
    expect(isManeuverLegal(shredded, STRAIGHT, CAMEL_AGILITY)).toBe(true);
  });

  it("makes control damage restrict slips, tight turns, then all turning", () => {
    const sticky = plane({
      damage: { engine: 0, wings: 0, controls: 1, pilot: 0 },
    });
    expect(isManeuverLegal(sticky, SLIP_LEFT, CAMEL_AGILITY)).toBe(false);
    expect(isManeuverLegal(sticky, TIGHT_LEFT, CAMEL_AGILITY)).toBe(false);
    expect(isManeuverLegal(sticky, GENTLE_LEFT, CAMEL_AGILITY)).toBe(true);

    const jammed = plane({
      damage: { engine: 0, wings: 0, controls: 2, pilot: 0 },
    });
    expect(isManeuverLegal(jammed, GENTLE_LEFT, CAMEL_AGILITY)).toBe(false);
    expect(isManeuverLegal(jammed, STRAIGHT, CAMEL_AGILITY)).toBe(true);
    expect(isManeuverLegal(jammed, CLIMB, CAMEL_AGILITY)).toBe(true);
    expect(isManeuverLegal(jammed, DIVE, CAMEL_AGILITY)).toBe(true);
  });
});
