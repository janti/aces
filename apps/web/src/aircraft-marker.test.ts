import { describe, expect, it } from "vitest";
import { headingAngle } from "./aircraft-marker";

describe("headingAngle", () => {
  it("points North toward -y", () => {
    expect(headingAngle(0)).toBeCloseTo(-Math.PI / 2);
  });

  it("points South toward +y", () => {
    expect(headingAngle(3)).toBeCloseTo(Math.PI / 2);
  });
});
