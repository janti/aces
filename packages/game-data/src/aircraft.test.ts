import { describe, expect, it } from "vitest";
import {
  ALBATROS_DV,
  SOPWITH_CAMEL,
  getAircraftCapabilities,
  getAircraftType,
  listAircraftTypes,
} from "./aircraft";

describe("aircraft types", () => {
  it("looks up definitions by typeId", () => {
    expect(getAircraftType(SOPWITH_CAMEL.id)).toEqual(SOPWITH_CAMEL);
    expect(getAircraftType(ALBATROS_DV.id)).toEqual(ALBATROS_DV);
    expect(getAircraftType("unknown")).toBeUndefined();
  });

  it("starts each fighter with 10 ammo", () => {
    expect(SOPWITH_CAMEL.maxAmmo).toBe(10);
    expect(ALBATROS_DV.maxAmmo).toBe(10);
  });

  it("gives the Camel higher agility than the Albatros", () => {
    expect(SOPWITH_CAMEL.agility).toBeGreaterThan(ALBATROS_DV.agility);
    expect(ALBATROS_DV.stability).toBeGreaterThan(SOPWITH_CAMEL.stability);
    expect(listAircraftTypes()).toHaveLength(2);
    expect(SOPWITH_CAMEL.maneuverIds).toContain("hard-left");
    expect(SOPWITH_CAMEL.maneuverIds).toContain("tight-left");
    expect(ALBATROS_DV.maneuverIds).not.toContain("tight-left");
    expect(ALBATROS_DV.maneuverIds).toContain("slip-left");
    expect(getAircraftCapabilities(SOPWITH_CAMEL.id)).toEqual({
      agility: SOPWITH_CAMEL.agility,
      maneuverIds: SOPWITH_CAMEL.maneuverIds,
    });
  });
});
