import { hex } from "@aces/game-core";
import { describe, expect, it } from "vitest";
import { chevronVertices, previewPathPoints } from "./maneuver-preview";

describe("previewPathPoints", () => {
  it("starts at the aircraft hex and follows each step", () => {
    const points = previewPathPoints(hex(0, 0), [{ hex: hex(0, -1) }, { hex: hex(0, -2) }]);
    expect(points).toHaveLength(3);
    expect(points[1]?.y).toBeLessThan(points[0]?.y ?? 0);
  });
});

describe("chevronVertices", () => {
  it("places the tip along the segment, pointing toward the destination", () => {
    const chevron = chevronVertices({ x: 0, y: 0 }, { x: 100, y: 0 }, 8);
    expect(chevron.tip.x).toBeCloseTo(62);
    expect(chevron.left.x).toBeLessThan(chevron.tip.x);
    expect(chevron.right.x).toBeLessThan(chevron.tip.x);
  });
});
