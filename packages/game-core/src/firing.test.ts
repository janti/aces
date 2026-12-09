import { describe, expect, it } from "vitest";
import { createAircraft, type AircraftState } from "./battle";
import {
  classifyTargetAspect,
  evaluateFiringOpportunities,
  evaluateFiringOpportunity,
  FIRING_TUNING,
  firingArcHexes,
  isInForwardArc,
  isInGunLane,
} from "./firing";
import type { WeaponMountDefinition } from "./weapons";
import {
  DIRECTIONS,
  getNeighbor,
  hex,
  hexDistance,
  hexEquals,
  rotateDirection,
  type Direction,
} from "./hex";

const ORIGIN = hex(0, 0);

function plane(
  id: string,
  side: AircraftState["side"],
  overrides: Partial<Parameters<typeof createAircraft>[0]> = {},
): AircraftState {
  return createAircraft({
    id,
    side,
    typeId: side === "allied" ? "sopwith-camel" : "albatros-dv",
    hex: ORIGIN,
    heading: 0,
    altitude: 2,
    energy: 2,
    ammo: 6,
    ...overrides,
  });
}

function shooter(overrides: Partial<Parameters<typeof createAircraft>[0]> = {}): AircraftState {
  return plane("camel-1", "allied", overrides);
}

function target(overrides: Partial<Parameters<typeof createAircraft>[0]> = {}): AircraftState {
  return plane("albatros-1", "central", overrides);
}

function walk(start: ReturnType<typeof hex>, heading: Direction, steps: number) {
  let current = start;
  for (let i = 0; i < steps; i += 1) {
    current = getNeighbor(current, heading);
  }
  return current;
}

describe("firing arc hex geometry", () => {
  it("covers heading and heading ± 1 at range 1 for every heading", () => {
    for (const heading of DIRECTIONS) {
      const from = ORIGIN;
      expect(isInForwardArc(from, heading, getNeighbor(from, heading))).toBe(true);
      expect(isInForwardArc(from, heading, getNeighbor(from, rotateDirection(heading, -1)))).toBe(
        true,
      );
      expect(isInForwardArc(from, heading, getNeighbor(from, rotateDirection(heading, 1)))).toBe(
        true,
      );
    }
  });

  it("rejects a target directly behind for every heading", () => {
    for (const heading of DIRECTIONS) {
      const behind = getNeighbor(ORIGIN, rotateDirection(heading, 3));
      expect(isInForwardArc(ORIGIN, heading, behind)).toBe(false);
    }
  });

  it("rejects the two side-rear neighbors for every heading", () => {
    for (const heading of DIRECTIONS) {
      expect(isInForwardArc(ORIGIN, heading, getNeighbor(ORIGIN, rotateDirection(heading, 2)))).toBe(
        false,
      );
      expect(isInForwardArc(ORIGIN, heading, getNeighbor(ORIGIN, rotateDirection(heading, 4)))).toBe(
        false,
      );
    }
  });

  it("lists the fixed-gun lane: nose line to range 3 plus point-blank cone edges", () => {
    for (const heading of DIRECTIONS) {
      const arc = firingArcHexes(ORIGIN, heading);
      expect(arc).toHaveLength(3 + 2);
      for (const cell of arc) {
        const range = hexDistance(ORIGIN, cell);
        expect(range).toBeGreaterThanOrEqual(1);
        expect(range).toBeLessThanOrEqual(FIRING_TUNING.maxRange);
        expect(isInForwardArc(ORIGIN, heading, cell)).toBe(true);
      }
      expect(arc.some((cell) => hexEquals(cell, getNeighbor(ORIGIN, rotateDirection(heading, 3))))).toBe(
        false,
      );
    }
  });
});

describe("evaluateFiringOpportunity", () => {
  it("returns a center shot on a target directly ahead for every heading", () => {
    for (const heading of DIRECTIONS) {
      const shot = evaluateFiringOpportunity(
        shooter({ heading, hex: ORIGIN }),
        target({ hex: getNeighbor(ORIGIN, heading), heading: rotateDirection(heading, 3) }),
      );
      expect(shot).toMatchObject({
        range: 1,
        attackAngle: "center",
        targetAspect: "nose",
        altitudeDelta: 0,
      });
    }
  });

  it("returns an edge shot near the firing-arc boundary for every heading", () => {
    for (const heading of DIRECTIONS) {
      const left = evaluateFiringOpportunity(
        shooter({ heading }),
        target({ hex: getNeighbor(ORIGIN, rotateDirection(heading, -1)) }),
      );
      const right = evaluateFiringOpportunity(
        shooter({ heading }),
        target({ hex: getNeighbor(ORIGIN, rotateDirection(heading, 1)) }),
      );
      expect(left?.attackAngle).toBe("edge");
      expect(right?.attackAngle).toBe("edge");
      expect(left?.range).toBe(1);
      expect(right?.range).toBe(1);
    }
  });

  it("returns null when the target is behind the shooter", () => {
    for (const heading of DIRECTIONS) {
      expect(
        evaluateFiringOpportunity(
          shooter({ heading }),
          target({ hex: getNeighbor(ORIGIN, rotateDirection(heading, 3)) }),
        ),
      ).toBeNull();
    }
  });

  it("returns null when the target is outside max range", () => {
    for (const heading of DIRECTIONS) {
      const far = walk(ORIGIN, heading, FIRING_TUNING.maxRange + 1);
      expect(evaluateFiringOpportunity(shooter({ heading }), target({ hex: far }))).toBeNull();
      const atMax = walk(ORIGIN, heading, FIRING_TUNING.maxRange);
      expect(evaluateFiringOpportunity(shooter({ heading }), target({ hex: atMax }))).not.toBeNull();
    }
  });

  it("allows the same altitude with no altitude penalty", () => {
    const shot = evaluateFiringOpportunity(
      shooter({ altitude: 2 }),
      target({ hex: hex(0, -1), altitude: 2 }),
    );
    expect(shot?.altitudeDelta).toBe(0);
    expect(shot?.quality).toBe("excellent");
  });

  it("allows altitude difference 1 with a quality penalty", () => {
    const same = evaluateFiringOpportunity(
      shooter({ altitude: 2 }),
      target({ hex: hex(0, -2), altitude: 2, heading: 0 }),
    );
    const delta = evaluateFiringOpportunity(
      shooter({ altitude: 2 }),
      target({ hex: hex(0, -2), altitude: 3, heading: 0 }),
    );
    expect(delta?.altitudeDelta).toBe(1);
    expect(same?.quality).toBe("excellent");
    expect(delta?.quality).toBe("good");
  });

  it("returns null when altitude difference is greater than 1", () => {
    expect(
      evaluateFiringOpportunity(
        shooter({ altitude: 1 }),
        target({ hex: hex(0, -1), altitude: 3 }),
      ),
    ).toBeNull();
    expect(
      evaluateFiringOpportunity(
        shooter({ altitude: 4 }),
        target({ hex: hex(0, -1), altitude: 2 }),
      ),
    ).toBeNull();
  });

  it("classifies tail, nose, and side aspects", () => {
    const tail = evaluateFiringOpportunity(
      shooter({ hex: ORIGIN, heading: 0 }),
      target({ hex: hex(0, -2), heading: 0 }),
    );
    const nose = evaluateFiringOpportunity(
      shooter({ hex: ORIGIN, heading: 0 }),
      target({ hex: hex(0, -2), heading: 3 }),
    );
    // Cone edge at range 2 is outside the fixed-gun lane.
    const side = evaluateFiringOpportunity(
      shooter({ hex: hex(2, -1), heading: 4 }),
      target({ hex: ORIGIN, heading: 0 }),
    );
    expect(tail).toMatchObject({ attackAngle: "center", targetAspect: "tail", quality: "excellent" });
    expect(nose).toMatchObject({ attackAngle: "center", targetAspect: "nose", quality: "snapshot" });
    expect(side).toBeNull();
    expect(classifyTargetAspect(hex(2, -1), ORIGIN, 0)).toBe("side");
    expect(classifyTargetAspect(ORIGIN, hex(0, -2), 0)).toBe("tail");
    expect(classifyTargetAspect(ORIGIN, hex(0, -2), 3)).toBe("nose");
  });

  it("rates a long head-on shot as a snapshot", () => {
    const shot = evaluateFiringOpportunity(
      shooter({ heading: 0 }),
      target({ hex: hex(0, -3), heading: 3 }),
    );
    expect(shot).toMatchObject({ range: 3, attackAngle: "center", targetAspect: "nose", quality: "snapshot" });
  });

  it("returns null for friendlies, self, and destroyed aircraft", () => {
    const camel = shooter();
    expect(evaluateFiringOpportunity(camel, shooter({ id: "camel-2", hex: hex(0, -1) }))).toBeNull();
    expect(evaluateFiringOpportunity(camel, camel)).toBeNull();
    expect(
      evaluateFiringOpportunity(shooter({ destroyed: true }), target({ hex: hex(0, -1) })),
    ).toBeNull();
    expect(
      evaluateFiringOpportunity(camel, target({ hex: hex(0, -1), destroyed: true })),
    ).toBeNull();
    expect(
      evaluateFiringOpportunity(camel, target({ hex: hex(0, -1), disengaged: true })),
    ).toBeNull();
  });

  it("round-trips through JSON", () => {
    const shot = evaluateFiringOpportunity(shooter(), target({ hex: hex(0, -1) }));
    expect(JSON.parse(JSON.stringify(shot))).toEqual(shot);
  });

  it("lists only enemy opportunities from a snapshot of poses", () => {
    const camel = shooter();
    const enemy = target({ hex: hex(0, -1) });
    const friend = shooter({ id: "camel-2", hex: hex(1, -1) });
    expect(evaluateFiringOpportunities(camel, [camel, enemy, friend])).toEqual([
      expect.objectContaining({ targetId: "albatros-1" }),
    ]);
  });
});

describe("fixed-gun lane and pivoting", () => {
  it("only reaches the cone edge at point-blank range", () => {
    expect(isInGunLane(ORIGIN, 0, hex(1, -1))).toBe(true);
    expect(isInGunLane(ORIGIN, 0, hex(-1, 0))).toBe(true);
    expect(isInGunLane(ORIGIN, 0, hex(2, -2))).toBe(false);
    expect(isInGunLane(ORIGIN, 0, hex(1, -2))).toBe(false);
    expect(isInGunLane(ORIGIN, 0, hex(0, -3))).toBe(true);
    // The wider geometric cone still exists for aspect and rear guns.
    expect(isInForwardArc(ORIGIN, 0, hex(2, -2))).toBe(true);
  });

  it("does not fire fixed guns while pivoting in place", () => {
    const pose = shooter({ hex: ORIGIN, heading: 0 });
    const foe = target({ hex: hex(0, -1), heading: 0 });
    expect(evaluateFiringOpportunity(pose, foe, { pivoting: true })).toBeNull();
    expect(evaluateFiringOpportunity(pose, foe, { pivoting: false })).not.toBeNull();
  });

  it("lets a flexible rear gun fire while pivoting", () => {
    const rear: WeaponMountDefinition = {
      id: "rear-lewis",
      kind: "rear_flexible",
      arc: "rear",
      ammoPool: "rear",
      requiresObserver: true,
    };
    const shot = evaluateFiringOpportunity(
      shooter({ hex: ORIGIN, heading: 0 }),
      target({ hex: hex(1, 1), heading: 0 }),
      { pivoting: true },
      rear,
    );
    expect(shot).toMatchObject({ arc: "rear" });
  });

  it("rates any tail shot as at least good", () => {
    const shot = evaluateFiringOpportunity(
      shooter({ hex: ORIGIN, heading: 0, altitude: 2 }),
      target({ hex: hex(0, -3), heading: 0, altitude: 3 }),
    );
    expect(shot).toMatchObject({ targetAspect: "tail", quality: "good" });
  });
});
