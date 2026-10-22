import { describe, expect, it } from "vitest";
import { MANEUVER_SWIPE_HARD_PX, MANEUVER_SWIPE_MIN_PX, maneuverFromSwipe } from "./maneuver-gestures";

const IDS = ["straight", "gentle-left", "hard-left", "gentle-right", "hard-right", "climb", "dive"];

describe("maneuverFromSwipe", () => {
  it("ignores tiny motion", () => {
    expect(maneuverFromSwipe(-8, 0, 0, IDS)).toBeUndefined();
  });

  it("maps a westward swipe with heading north to a left turn", () => {
    expect(maneuverFromSwipe(-40, 0, 0, IDS)).toBe("gentle-left");
    expect(maneuverFromSwipe(-(MANEUVER_SWIPE_HARD_PX + 4), 0, 0, IDS)).toBe("hard-left");
  });

  it("maps a northward swipe with heading north to straight", () => {
    expect(maneuverFromSwipe(0, -(MANEUVER_SWIPE_MIN_PX + 4), 0, IDS)).toBe("straight");
  });

  it("falls back when the preferred turn is illegal", () => {
    expect(maneuverFromSwipe(-(MANEUVER_SWIPE_HARD_PX + 4), 0, 0, ["gentle-left"])).toBe("gentle-left");
  });
});
