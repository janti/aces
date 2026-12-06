import { describe, expect, it } from "vitest";
import { createAircraft } from "./battle";
import {
  DAMAGE_TUNING,
  resolveShot,
  wouldDestroyCatastrophically,
  wouldHit,
} from "./combat";
import { hex } from "./hex";
import { createSequenceRng } from "./rng";

function target(overrides: Partial<Parameters<typeof createAircraft>[0]> = {}) {
  return createAircraft({
    id: "albatros-1",
    side: "central",
    typeId: "albatros-dv",
    hex: hex(0, -1),
    heading: 3,
    altitude: 2,
    energy: 2,
    ammo: 6,
    ...overrides,
  });
}

describe("DAMAGE_TUNING", () => {
  it("ranks snapshot below good below excellent for hits and catastrophe", () => {
    expect(DAMAGE_TUNING.hitChance.snapshot).toBeLessThan(DAMAGE_TUNING.hitChance.good);
    expect(DAMAGE_TUNING.hitChance.good).toBeLessThan(DAMAGE_TUNING.hitChance.excellent);
    expect(DAMAGE_TUNING.catastrophicChance.snapshot).toBeLessThanOrEqual(
      DAMAGE_TUNING.catastrophicChance.good,
    );
    expect(DAMAGE_TUNING.catastrophicChance.good).toBeLessThan(
      DAMAGE_TUNING.catastrophicChance.excellent,
    );
    expect(DAMAGE_TUNING.damageAmount.excellent).toBeGreaterThan(DAMAGE_TUNING.damageAmount.good);
  });

  it("treats the same roll as a miss for snapshot and a hit for good", () => {
    const roll = (DAMAGE_TUNING.hitChance.snapshot + DAMAGE_TUNING.hitChance.good) / 2;
    expect(wouldHit("snapshot", roll)).toBe(false);
    expect(wouldHit("good", roll)).toBe(true);
    expect(wouldHit("excellent", roll)).toBe(true);
  });
});

describe("resolveShot", () => {
  const meta = { shooterId: "camel-1", stepIndex: 0 };

  it("emits fire-adjacent miss when the hit roll fails", () => {
    const aircraft = target();
    const events = resolveShot(aircraft, "snapshot", createSequenceRng([0.99]), meta);
    expect(events).toEqual([
      {
        type: "miss",
        shooterId: "camel-1",
        targetId: "albatros-1",
        quality: "snapshot",
        stepIndex: 0,
      },
    ]);
    expect(aircraft.damage).toEqual({ engine: 0, wings: 0, controls: 0, pilot: 0, observer: 0 });
    expect(aircraft.destroyed).toBe(false);
  });

  it("applies component damage on a hit", () => {
    const aircraft = target();
    const events = resolveShot(
      aircraft,
      "good",
      createSequenceRng([0, 0.99, 0]),
      meta,
    );
    expect(events.map((event) => event.type)).toEqual(["hit", "damage"]);
    expect(events[1]).toMatchObject({
      type: "damage",
      aircraftId: "albatros-1",
      component: "engine",
      amount: 1,
      total: { engine: 1, wings: 0, controls: 0, pilot: 0, observer: 0 },
    });
    expect(aircraft.damage.engine).toBe(1);
  });

  it("destroys the aircraft on a catastrophic hit", () => {
    const aircraft = target();
    const events = resolveShot(aircraft, "excellent", createSequenceRng([0, 0]), meta);
    expect(wouldDestroyCatastrophically("excellent", 0)).toBe(true);
    expect(events.map((event) => event.type)).toEqual(["hit", "destroyed"]);
    expect(events[1]).toMatchObject({
      type: "destroyed",
      aircraftId: "albatros-1",
      reason: "catastrophic",
    });
    expect(aircraft.destroyed).toBe(true);
  });

  it("destroys the aircraft when pilot damage reaches the incapacitation level", () => {
    const aircraft = target();
    const events = resolveShot(
      aircraft,
      "excellent",
      createSequenceRng([0, 0.99, 0.75]),
      meta,
    );
    expect(events.map((event) => event.type)).toEqual(["hit", "damage", "destroyed"]);
    expect(events[1]).toMatchObject({ component: "pilot", amount: 2 });
    expect(events[2]).toMatchObject({ reason: "pilot" });
    expect(aircraft.destroyed).toBe(true);
    expect(aircraft.damage.pilot).toBe(2);
  });
});
