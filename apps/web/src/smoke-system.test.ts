import { createDamageState } from "@aces/game-core";
import { describe, expect, it } from "vitest";
import { smokeSeverity } from "./smoke-system";

describe("smokeSeverity", () => {
  it("stays off until the engine is damaged", () => {
    expect(smokeSeverity(createDamageState(), false)).toBe(0);
    expect(smokeSeverity(createDamageState({ wings: 2, controls: 1 }), false)).toBe(0);
  });

  it("maps engine damage to a light then continuous trail (component max is 2)", () => {
    expect(smokeSeverity(createDamageState({ engine: 1 }), false)).toBe(1);
    expect(smokeSeverity(createDamageState({ engine: 2 }), false)).toBe(2);
  });

  it("uses a modest wreck trail instead of a chimney", () => {
    expect(smokeSeverity(undefined, true)).toBe(3);
  });
});
