import { describe, expect, it } from "vitest";
import {
  debugAircraftLine,
  emptyDebugFlags,
  mergeDebugFlags,
  parseDebugQuery,
} from "./debug-overlay";

describe("parseDebugQuery", () => {
  it("ignores a normal play URL", () => {
    expect(parseDebugQuery("")).toEqual({});
    expect(parseDebugQuery("?v=1")).toEqual({});
  });

  it("opens the overlay with a useful default set for ?debug=1", () => {
    expect(parseDebugQuery("?debug=1")).toEqual({
      overlay: true,
      seed: true,
      ids: true,
      step: true,
    });
  });

  it("enables listed flags only", () => {
    expect(parseDebugQuery("?debug=hex,ai,paths")).toEqual({
      overlay: true,
      hex: true,
      ai: true,
      paths: true,
    });
  });

  it("turns on presentation debug flags", () => {
    expect(parseDebugQuery("?debug=visual,front,terrain,particles")).toEqual({
      overlay: true,
      visual: true,
      front: true,
      terrain: true,
      particles: true,
    });
  });

  it("keeps ?aiDebug=1 working", () => {
    expect(parseDebugQuery("?aiDebug=1")).toEqual({
      overlay: true,
      ai: true,
    });
  });
});

describe("debugAircraftLine", () => {
  it("stays as the callsign when debug extras are off", () => {
    expect(
      debugAircraftLine(emptyDebugFlags(), { id: "camel-1", heading: 0, altitude: 2, energy: 3 }, "C1"),
    ).toBe("C1");
  });

  it("appends requested fields", () => {
    const flags = mergeDebugFlags(emptyDebugFlags(), {
      ids: true,
      heading: true,
      altitude: true,
      energy: true,
    });
    expect(
      debugAircraftLine(flags, { id: "camel-1", heading: 5, altitude: 2, energy: 1 }, "C1", 1),
    ).toBe("C1 camel-1 H5 ALT 2 SCALE 1.00 E1");
  });
});
