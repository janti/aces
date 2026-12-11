import { describe, expect, it } from "vitest";
import { aimYaw, aircraftCallsign, aircraftChromeLayout } from "./aircraft-view";
import { PRESENTATION } from "./presentation-tuning";

describe("aircraftChromeLayout", () => {
  it("places the callsign at the top-left corner of the aircraft sprite", () => {
    const chrome = aircraftChromeLayout(1);
    const half = 32 * PRESENTATION.aircraftBaseScale;
    expect(chrome.callsign.x).toBeCloseTo(-half + 8);
    expect(chrome.callsign.y).toBeCloseTo(-half + 8);
    expect(chrome.callsign.x).toBeLessThan(0);
    expect(chrome.callsign.y).toBeLessThan(0);
  });
});

describe("aircraftCallsign", () => {
  const roster = [
    { id: "camel-1", side: "allied" as const, typeId: "sopwith-camel" },
    { id: "albatros-1", side: "central" as const, typeId: "albatros-dv" },
    { id: "camel-2", side: "allied" as const, typeId: "sopwith-camel" },
    { id: "spad-1", side: "allied" as const, typeId: "spad-xiii" },
    { id: "dr1-1", side: "central" as const, typeId: "fokker-dr1" },
  ];

  it("numbers each type separately with its own letter", () => {
    expect(aircraftCallsign(roster[0]!, roster)).toBe("C1");
    expect(aircraftCallsign(roster[1]!, roster)).toBe("A1");
    expect(aircraftCallsign(roster[2]!, roster)).toBe("C2");
    expect(aircraftCallsign(roster[3]!, roster)).toBe("S1");
    expect(aircraftCallsign(roster[4]!, roster)).toBe("D1");
  });
});

describe("aimYaw", () => {
  const origin = { x: 0, y: 0 };

  it("is zero dead ahead and signed toward the side the target is on", () => {
    expect(aimYaw(origin, { x: 10, y: 0 }, 0, 1.2)).toBeCloseTo(0);
    expect(aimYaw(origin, { x: 10, y: 10 }, 0, 1.2)).toBeCloseTo(Math.PI / 4);
    expect(aimYaw(origin, { x: 10, y: -10 }, 0, 1.2)).toBeCloseTo(-Math.PI / 4);
  });

  it("takes the short way round across ±π and clamps to the limit", () => {
    expect(aimYaw(origin, { x: -10, y: -1 }, Math.PI - 0.05, 1.2)).toBeCloseTo(
      Math.atan2(-1, -10) + Math.PI * 2 - (Math.PI - 0.05),
    );
    expect(aimYaw(origin, { x: 0, y: 10 }, 0, 0.5)).toBe(0.5);
    expect(aimYaw(origin, { x: 0, y: -10 }, 0, 0.5)).toBe(-0.5);
  });
});
