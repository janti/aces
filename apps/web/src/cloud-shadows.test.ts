import { describe, expect, it } from "vitest";
import { wrapCoordinate } from "./cloud-shadows";

describe("wrapCoordinate", () => {
  it("keeps values inside the range", () => {
    expect(wrapCoordinate(5, 0, 10)).toBe(5);
  });

  it("wraps past the far edge back to the near edge", () => {
    expect(wrapCoordinate(12, 0, 10)).toBe(2);
  });

  it("wraps negative overshoot", () => {
    expect(wrapCoordinate(-3, 0, 10)).toBe(7);
  });

  it("handles an empty span", () => {
    expect(wrapCoordinate(4, 3, 3)).toBe(3);
  });
});
