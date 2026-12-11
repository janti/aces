import { describe, expect, it } from "vitest";
import { listAircraftTypes } from "@aces/game-data";
import { textureUrlForType, visualForTypeId } from "./aircraft-visual-registry";

describe("visualForTypeId", () => {
  it("looks up Camel and Albatros textures from the registry", () => {
    expect(visualForTypeId("sopwith-camel")).toEqual({
      artId: "camel",
      textureKey: "aircraft-camel",
      callsign: "C",
    });
    expect(visualForTypeId("albatros-dv")).toEqual({
      artId: "albatros",
      textureKey: "aircraft-albatros",
      callsign: "A",
    });
  });

  it("gives every duel fighter a sprite and its own callsign letter", () => {
    const fighters = listAircraftTypes().filter((type) => type.duel !== undefined);
    expect(fighters.length).toBeGreaterThanOrEqual(4);
    const letters = fighters.map((type) => visualForTypeId(type.id).callsign);
    expect(new Set(letters).size).toBe(fighters.length);
    for (const type of fighters) {
      expect(textureUrlForType(type.id), type.id).toMatch(/^assets\/aircraft\/.+\.png$/);
    }
  });

  it("uses distinctive vector art for the R.E.8 two-seater", () => {
    expect(visualForTypeId("re8")).toEqual({ artId: "re8" });
  });

  it("falls back to generic vector art for unknown types", () => {
    expect(visualForTypeId("se5a")).toEqual({ artId: "generic" });
  });
});
