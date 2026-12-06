import { describe, expect, it } from "vitest";
import { createAircraft, createBattle, createDamageState } from "./battle";
import {
  evaluateFiringOpportunity,
  isInForwardArc,
  isInRearArc,
} from "./firing";
import { getNeighbor, hex, rotateDirection } from "./hex";
import { createSequenceRng } from "./rng";
import { resolveTurn, type AircraftCapabilities } from "./resolve";
import { OBSERVER_INCAPACITATE_LEVEL, type WeaponMountDefinition } from "./weapons";

const FORWARD: WeaponMountDefinition = {
  id: "forward-vg",
  kind: "forward_fixed",
  arc: "forward",
  ammoPool: "primary",
};

const REAR: WeaponMountDefinition = {
  id: "rear-lewis",
  kind: "rear_flexible",
  arc: "rear",
  ammoPool: "rear",
  requiresObserver: true,
};

const RE8_CAPS: AircraftCapabilities = {
  agility: 1,
  maneuverIds: ["straight"],
  maneuversPerTurn: 1,
  weaponMounts: [FORWARD, REAR],
  damageComponents: ["engine", "wings", "controls", "pilot", "observer"],
};

const FIGHTER_CAPS: AircraftCapabilities = {
  agility: 2,
  maneuverIds: ["straight"],
  maneuversPerTurn: 1,
  weaponMounts: [
    {
      id: "forward-fixed",
      kind: "forward_fixed",
      arc: "forward",
      ammoPool: "primary",
    },
  ],
  damageComponents: ["engine", "wings", "controls", "pilot"],
};

function caps(typeId: string): AircraftCapabilities | undefined {
  if (typeId === "re8") {
    return RE8_CAPS;
  }
  if (typeId === "albatros-dv" || typeId === "sopwith-camel") {
    return FIGHTER_CAPS;
  }
  return undefined;
}

describe("rear gunner arcs", () => {
  it("treats aft hexes as rear-arc only", () => {
    const from = hex(0, 0);
    const heading = 0 as const;
    const ahead = getNeighbor(from, heading);
    const behind = getNeighbor(from, rotateDirection(heading, 3));
    expect(isInForwardArc(from, heading, ahead)).toBe(true);
    expect(isInRearArc(from, heading, ahead)).toBe(false);
    expect(isInForwardArc(from, heading, behind)).toBe(false);
    expect(isInRearArc(from, heading, behind)).toBe(true);
  });

  it("evaluates a rear-mount opportunity on a trailing fighter", () => {
    const re8 = createAircraft({
      id: "re8-1",
      side: "allied",
      typeId: "re8",
      hex: hex(0, 0),
      heading: 0,
      ammo: 4,
      rearAmmo: 6,
    });
    const bandit = createAircraft({
      id: "albatros-1",
      side: "central",
      typeId: "albatros-dv",
      hex: getNeighbor(hex(0, 0), 3),
      heading: 0,
      ammo: 6,
    });
    expect(evaluateFiringOpportunity(re8, bandit, {}, FORWARD)).toBeNull();
    const rear = evaluateFiringOpportunity(re8, bandit, {}, REAR);
    expect(rear).not.toBeNull();
    expect(rear?.arc).toBe("rear");
    expect(rear?.weaponMountId).toBe("rear-lewis");
  });
});

describe("rear gunner in resolveTurn", () => {
  it("fires the rear Lewis during a movement step when a bandit sits aft", () => {
    const battle = createBattle({
      columns: 12,
      rows: 12,
      seed: 11,
      aircraft: [
        {
          id: "re8-1",
          side: "allied",
          typeId: "re8",
          hex: hex(4, 4),
          heading: 0,
          altitude: 2,
          energy: 2,
          ammo: 4,
          rearAmmo: 6,
        },
        {
          id: "albatros-1",
          side: "central",
          typeId: "albatros-dv",
          hex: getNeighbor(hex(4, 4), 3),
          heading: 0,
          altitude: 2,
          energy: 2,
          ammo: 0,
        },
      ],
    });

    const { events, state } = resolveTurn(
      battle,
      [{ aircraftId: "re8-1", maneuverIds: ["straight"] }],
      [{ aircraftId: "albatros-1", maneuverIds: ["straight"] }],
      createSequenceRng([0.99, 0.99, 0.99, 0.99]),
      caps,
    );

    const rearFires = events.filter(
      (event) =>
        event.type === "fire" &&
        event.shooterId === "re8-1" &&
        event.arc === "rear" &&
        event.weaponMountId === "rear-lewis",
    );
    expect(rearFires.length).toBeGreaterThan(0);
    const re8 = state.aircraft.find((aircraft) => aircraft.id === "re8-1");
    expect(re8?.rearAmmo).toBeLessThan(6);
  });

  it("stops rear fire after the observer is incapacitated", () => {
    const battle = createBattle({
      columns: 12,
      rows: 12,
      seed: 12,
      aircraft: [
        {
          id: "re8-1",
          side: "allied",
          typeId: "re8",
          hex: hex(4, 4),
          heading: 0,
          altitude: 2,
          energy: 2,
          ammo: 4,
          rearAmmo: 6,
          damage: createDamageState({ observer: OBSERVER_INCAPACITATE_LEVEL }),
        },
        {
          id: "albatros-1",
          side: "central",
          typeId: "albatros-dv",
          hex: getNeighbor(hex(4, 4), 3),
          heading: 0,
          altitude: 2,
          energy: 2,
          ammo: 0,
        },
      ],
    });

    const { events, state } = resolveTurn(
      battle,
      [{ aircraftId: "re8-1", maneuverIds: ["straight"] }],
      [{ aircraftId: "albatros-1", maneuverIds: ["straight"] }],
      createSequenceRng([0.01]),
      caps,
    );

    expect(
      events.some(
        (event) => event.type === "fire" && event.shooterId === "re8-1" && event.arc === "rear",
      ),
    ).toBe(false);
    expect(state.aircraft.find((aircraft) => aircraft.id === "re8-1")?.rearAmmo).toBe(6);
  });
});
