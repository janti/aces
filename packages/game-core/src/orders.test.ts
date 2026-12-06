import { describe, expect, it } from "vitest";
import { createAircraft } from "./battle";
import { hex } from "./hex";
import { calculateManeuverQueuePath } from "./maneuvers";
import {
  isOrderComplete,
  orderManeuverCount,
  singleManeuverOrder,
} from "./orders";

describe("AircraftOrder queue helpers", () => {
  it("counts and completes against slot totals", () => {
    const partial = { aircraftId: "c1", maneuverIds: ["straight", "gentle-left"] };
    expect(orderManeuverCount(partial)).toBe(2);
    expect(isOrderComplete(partial, 3)).toBe(false);
    expect(isOrderComplete({ aircraftId: "c1", maneuverIds: ["straight", "dive", "climb"] }, 3)).toBe(
      true,
    );
    expect(isOrderComplete(undefined, 2)).toBe(false);
  });

  it("builds a single-slot order", () => {
    expect(singleManeuverOrder("a1", "straight")).toEqual({
      aircraftId: "a1",
      maneuverIds: ["straight"],
    });
  });
});

describe("calculateManeuverQueuePath", () => {
  const aircraft = createAircraft({
    id: "camel-1",
    side: "allied",
    typeId: "sopwith-camel",
    hex: hex(4, 4),
    heading: 0,
    altitude: 2,
    energy: 3,
    ammo: 10,
  });
  const allowed = [
    "straight",
    "gentle-left",
    "hard-left",
    "dive",
    "climb",
    "tight-left",
  ];

  it("concatenates segment steps in order", () => {
    const path = calculateManeuverQueuePath(
      aircraft,
      ["straight", "gentle-left"],
      3,
      allowed,
    );
    expect(path).toBeDefined();
    expect(path!.maneuverId).toBe("straight+gentle-left");
    expect(path!.steps.length).toBeGreaterThan(2);
    expect(path!.final.hex).not.toEqual(aircraft.hex);
  });

  it("rejects a second maneuver that becomes illegal after the first", () => {
    const tired = createAircraft({
      id: "camel-1",
      side: "allied",
      typeId: "sopwith-camel",
      hex: hex(4, 4),
      heading: 0,
      altitude: 2,
      energy: 1,
      ammo: 10,
    });
    // hard-left costs 1 for Camel; second hard-left needs another 1 and fails.
    const path = calculateManeuverQueuePath(
      tired,
      ["hard-left", "hard-left"],
      3,
      allowed,
    );
    expect(path).toBeUndefined();
  });

  it("rejects unknown or disallowed ids", () => {
    expect(calculateManeuverQueuePath(aircraft, ["nope"], 3, allowed)).toBeUndefined();
    expect(calculateManeuverQueuePath(aircraft, [], 3, allowed)).toBeUndefined();
  });
});
