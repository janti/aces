import { describe, expect, it } from "vitest";
import { smokeSeverity } from "./smoke-system";

describe("smokeSeverity", () => {
  it("stays off until the engine is damaged", () => {
    expect(smokeSeverity({ engine: 0, wings: 0, controls: 0, pilot: 0 }, false)).toBe(0);
    expect(smokeSeverity({ engine: 0, wings: 2, controls: 1, pilot: 0 }, false)).toBe(0);
  });

  it("maps engine damage to a light, continuous, then heavy trail", () => {
    expect(smokeSeverity({ engine: 1, wings: 0, controls: 0, pilot: 0 }, false)).toBe(1);
    expect(smokeSeverity({ engine: 2, wings: 0, controls: 0, pilot: 0 }, false)).toBe(2);
    expect(smokeSeverity({ engine: 3, wings: 0, controls: 0, pilot: 0 }, false)).toBe(3);
  });

  it("uses a modest wreck trail instead of a chimney", () => {
    expect(smokeSeverity(undefined, true)).toBe(3);
  });
});
