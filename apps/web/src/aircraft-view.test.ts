import { describe, expect, it } from "vitest";
import { aircraftCallsign, aircraftChromeLayout } from "./aircraft-view";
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
    { id: "camel-1", side: "allied" as const },
    { id: "albatros-1", side: "central" as const },
  ];

  it("numbers Camels and Albatros separately", () => {
    expect(aircraftCallsign(roster[0]!, roster)).toBe("C1");
    expect(aircraftCallsign(roster[1]!, roster)).toBe("A1");
  });
});
