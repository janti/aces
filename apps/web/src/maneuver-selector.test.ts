import { CLIMB, createAircraft, hex, type DamageState } from "@aces/game-core";
import { describe, expect, it } from "vitest";
import { listManeuverOptions, maneuverBlockedReason } from "./maneuver-options";
import { layoutManeuverSelector, maneuverRingRadii, worldToScreen } from "./maneuver-selector";
import { PRESENTATION } from "./presentation-tuning";

function camel(partial: { energy?: number; altitude?: number; damage?: DamageState }) {
  return createAircraft({
    id: "c1",
    side: "allied",
    typeId: "sopwith-camel",
    hex: hex(0, 0),
    heading: 0,
    altitude: partial.altitude ?? 2,
    energy: partial.energy ?? 2,
    ammo: 10,
    damage: partial.damage,
  });
}

describe("maneuverBlockedReason", () => {
  it("allows a legal climb", () => {
    expect(maneuverBlockedReason(camel({ energy: 2, altitude: 2 }), CLIMB, 3)).toBeUndefined();
  });

  it("explains a climb with no energy", () => {
    expect(maneuverBlockedReason(camel({ energy: 0, altitude: 2 }), CLIMB, 3)).toBe("LOW ENERGY");
  });

  it("explains a climb at the ceiling", () => {
    expect(maneuverBlockedReason(camel({ energy: 3, altitude: 4 }), CLIMB, 3)).toBe("ALTITUDE LIMIT");
  });
});

describe("listManeuverOptions", () => {
  it("keeps type maneuvers visible when some are blocked", () => {
    const options = listManeuverOptions(camel({ energy: 0 }), 3, ["straight", "climb"]);
    expect(options).toHaveLength(2);
    expect(options[0]?.blocked).toBeUndefined();
    expect(options[1]?.blocked).toBe("LOW ENERGY");
  });
});

describe("layoutManeuverSelector", () => {
  it("keeps the cluster centered on the aircraft when the origin is near an edge", () => {
    const origin = { x: 80, y: 120 };
    const layout = layoutManeuverSelector(origin, ["hard-left", "straight", "hard-right"], 80, 140);
    const straight = layout.find((item) => item.id === "straight");
    const left = layout.find((item) => item.id === "hard-left");
    const right = layout.find((item) => item.id === "hard-right");
    expect(straight?.x).toBeCloseTo(origin.x);
    expect(left?.y).toBeCloseTo(origin.y);
    expect(right?.y).toBeCloseTo(origin.y);
    expect(Math.abs((left?.x ?? 0) - origin.x)).toBeCloseTo(Math.abs((right?.x ?? 0) - origin.x));
  });
});

describe("maneuverRingRadii", () => {
  it("keeps the inner ring outside the aircraft at high zoom", () => {
    const button = 48;
    const zoom = 2.4;
    const radii = maneuverRingRadii(1, zoom, button);
    const plane = 32 * PRESENTATION.aircraftBaseScale * zoom;
    expect(radii.innerRadius - button / 2).toBeGreaterThan(plane);
  });

  it("grows the ring when zoom increases so buttons stay beside the aircraft", () => {
    const low = maneuverRingRadii(1, 0.5, 48);
    const high = maneuverRingRadii(1, 2, 48);
    expect(high.innerRadius).toBeGreaterThan(low.innerRadius);
    expect(high.outerRadius - high.innerRadius).toBeCloseTo(low.outerRadius - low.innerRadius);
  });
});

describe("worldToScreen", () => {
  it("maps the view center to the viewport center", () => {
    const screen = worldToScreen(400, 300, 0, 50, 1, 800, 500, 0, 0);
    expect(screen.x).toBe(400);
    expect(screen.y).toBe(250);
  });

  it("moves with camera scroll so overlay buttons follow the aircraft", () => {
    const before = worldToScreen(400, 300, 0, 0, 1.2, 800, 500, 0, 0);
    const after = worldToScreen(400, 300, 50, -20, 1.2, 800, 500, 0, 0);
    expect(after.x).toBeCloseTo(before.x - 50 * 1.2);
    expect(after.y).toBeCloseTo(before.y + 20 * 1.2);
  });
});
