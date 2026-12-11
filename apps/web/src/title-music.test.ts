import { describe, expect, it } from "vitest";
import { fadeVolume } from "./title-music";

describe("fadeVolume", () => {
  it("runs from start to target with eased ends and clamps outside the fade", () => {
    expect(fadeVolume(0, 0.5, 0)).toBe(0);
    expect(fadeVolume(0, 0.5, 1)).toBe(0.5);
    expect(fadeVolume(0, 0.5, 0.5)).toBeCloseTo(0.25);
    expect(fadeVolume(0, 1, 0.1)).toBeLessThan(0.1);
    expect(fadeVolume(0.5, 0, 2)).toBe(0);
    expect(fadeVolume(0.5, 0, -1)).toBe(0.5);
  });
});
