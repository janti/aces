import { describe, expect, it } from "vitest";
import { getManeuver } from "@aces/game-core";
import {
  ALBATROS_DV,
  FOKKER_DR1,
  RE8,
  SOPWITH_CAMEL,
  SPAD_XIII,
  aircraftHasTag,
  getAircraftCapabilities,
  getAircraftType,
  getDuelProfile,
  listAircraftTypes,
} from "./aircraft";

describe("aircraft types", () => {
  it("looks up definitions by typeId", () => {
    expect(getAircraftType(SOPWITH_CAMEL.id)).toEqual(SOPWITH_CAMEL);
    expect(getAircraftType(ALBATROS_DV.id)).toEqual(ALBATROS_DV);
    expect(getAircraftType(RE8.id)).toEqual(RE8);
    expect(getAircraftType("unknown")).toBeUndefined();
  });

  it("starts each fighter with 10 ammo and no rear pool", () => {
    expect(SOPWITH_CAMEL.maxAmmo).toBe(10);
    expect(ALBATROS_DV.maxAmmo).toBe(10);
    expect(SOPWITH_CAMEL.maxRearAmmo).toBe(0);
    expect(ALBATROS_DV.maxRearAmmo).toBe(0);
  });

  it("gives the Camel higher agility than the Albatros", () => {
    expect(SOPWITH_CAMEL.agility).toBeGreaterThan(ALBATROS_DV.agility);
    expect(ALBATROS_DV.stability).toBeGreaterThan(SOPWITH_CAMEL.stability);
    expect(listAircraftTypes()).toHaveLength(5);
    expect(SOPWITH_CAMEL.maneuverIds).toContain("hard-left");
    expect(SOPWITH_CAMEL.maneuverIds).toContain("tight-left");
    expect(ALBATROS_DV.maneuverIds).not.toContain("tight-left");
    expect(ALBATROS_DV.maneuverIds).toContain("slip-left");
    expect(getAircraftCapabilities(SOPWITH_CAMEL.id)).toEqual({
      agility: SOPWITH_CAMEL.agility,
      maneuverIds: SOPWITH_CAMEL.maneuverIds,
      maneuversPerTurn: 3,
      weaponMounts: SOPWITH_CAMEL.weaponMounts,
      damageComponents: SOPWITH_CAMEL.damageComponents,
    });
  });

  it("defines the R.E.8 as a lower-agility two-seater with rear Lewis", () => {
    expect(RE8.agility).toBeLessThan(ALBATROS_DV.agility);
    expect(RE8.stability).toBeGreaterThan(SOPWITH_CAMEL.stability);
    expect(RE8.maneuverIds).not.toContain("tight-left");
    expect(RE8.maxRearAmmo).toBeGreaterThan(0);
    expect(RE8.weaponMounts.map((mount) => mount.kind)).toEqual(["forward_fixed", "rear_flexible"]);
    expect(RE8.damageComponents).toContain("observer");
    expect(aircraftHasTag(RE8.id, "reconnaissance")).toBe(true);
    expect(aircraftHasTag(SOPWITH_CAMEL.id, "reconnaissance")).toBe(false);
  });

  it("queues more maneuvers for the Camel than for Albatros or R.E.8", () => {
    expect(SOPWITH_CAMEL.maneuversPerTurn).toBe(3);
    expect(ALBATROS_DV.maneuversPerTurn).toBe(2);
    expect(RE8.maneuversPerTurn).toBe(2);
  });
});

describe("duel profiles", () => {
  it("gives the duel fighters distinct, legal profiles built from data", () => {
    const camel = getDuelProfile(SOPWITH_CAMEL.id);
    const albatros = getDuelProfile(ALBATROS_DV.id);
    expect(camel?.agility).toBe(SOPWITH_CAMEL.agility);
    expect(camel?.maneuverIds).toContain("tight-right");
    expect(camel?.maneuverIds).not.toContain("tight-left");
    expect(albatros?.maneuverIds).toContain("full-throttle");
    expect(albatros?.maneuverIds).not.toContain("hard-left");
    expect(albatros?.maneuverIds).toContain("bank-left-dive");
    expect(camel?.maneuverIds).not.toContain("full-throttle");
    for (const profile of [camel, albatros]) {
      for (const id of profile?.maneuverIds ?? []) {
        expect(getManeuver(id), id).toBeDefined();
      }
    }
    expect(getDuelProfile(RE8.id)).toBeUndefined();
  });

  it("adds a fast-diving SPAD and a tight-turning, short-gunned triplane", () => {
    const spad = getDuelProfile(SPAD_XIII.id);
    const dr1 = getDuelProfile(FOKKER_DR1.id);
    const camel = getDuelProfile(SOPWITH_CAMEL.id);
    expect(spad?.maneuverIds).toContain("full-throttle");
    expect(spad?.maneuverIds).toContain("bank-left-dive");
    expect(spad?.maneuverIds).not.toContain("gentle-left");
    expect(spad?.maneuverIds).not.toContain("hard-left");
    expect(dr1?.maneuverIds).toContain("tight-left");
    expect(dr1?.maneuverIds).toContain("tight-right");
    expect(dr1?.maneuverIds).not.toContain("dive");
    expect(dr1?.agility).toBeGreaterThanOrEqual(3);
    expect(dr1?.gunRange).toBeLessThan(camel?.gunRange ?? 0);
    for (const profile of [spad, dr1]) {
      for (const id of profile?.maneuverIds ?? []) {
        expect(getManeuver(id), id).toBeDefined();
      }
    }
    for (const type of listAircraftTypes()) {
      expect(type.shortName.length).toBeGreaterThan(0);
      expect(type.role.length).toBeGreaterThan(0);
    }
  });
});
