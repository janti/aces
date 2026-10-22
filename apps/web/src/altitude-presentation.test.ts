import { describe, expect, it } from "vitest";
import {
  formatAltitudeChange,
  formatEnergyPips,
  formatRelativeAltitude,
  formatScaleDebug,
  hitRadiusWorld,
  interpolateSpriteScale,
  shadowForAltitude,
  spriteScaleForAltitude,
} from "./altitude-presentation";

describe("spriteScaleForAltitude", () => {
  it("uses the centralized altitude scale table", () => {
    expect(spriteScaleForAltitude(0)).toBe(1.25);
    expect(spriteScaleForAltitude(1)).toBe(1.12);
    expect(spriteScaleForAltitude(2)).toBe(1);
    expect(spriteScaleForAltitude(3)).toBe(0.9);
    expect(spriteScaleForAltitude(4)).toBe(0.82);
  });

  it("clamps out-of-range altitudes", () => {
    expect(spriteScaleForAltitude(-3)).toBe(1.25);
    expect(spriteScaleForAltitude(9)).toBe(0.82);
  });
});

describe("shadowForAltitude", () => {
  it("separates and softens the shadow as altitude rises", () => {
    const low = shadowForAltitude(0);
    const high = shadowForAltitude(4);
    expect(high.offset).toBeGreaterThan(low.offset);
    expect(high.opacity).toBeLessThan(low.opacity);
    expect(high.scale).toBeGreaterThan(low.scale);
  });
});

describe("relative altitude copy", () => {
  it("labels nearby altitude differences without relying on color", () => {
    expect(formatRelativeAltitude(0)).toBe("SAME");
    expect(formatRelativeAltitude(1)).toBe("↑ +1");
    expect(formatRelativeAltitude(2)).toBe("↑ +2");
    expect(formatRelativeAltitude(-1)).toBe("↓ -1");
    expect(formatRelativeAltitude(-2)).toBe("↓ -2");
  });
});

describe("presentation helpers", () => {
  it("interpolates climb/dive scale", () => {
    expect(interpolateSpriteScale(2, 3, 0)).toBe(1);
    expect(interpolateSpriteScale(2, 3, 1)).toBe(0.9);
    expect(interpolateSpriteScale(2, 3, 0.5)).toBeCloseTo(0.95);
  });

  it("formats altitude change, energy pips, and debug scale", () => {
    expect(formatAltitudeChange(2, 3)).toBe("ALT 2 → 3");
    expect(formatEnergyPips(2)).toBe("●●○");
    expect(formatEnergyPips(0)).toBe("○○○");
    expect(formatScaleDebug(3)).toBe("0.90");
  });

  it("keeps the touch radius larger in world space when zoomed out", () => {
    expect(hitRadiusWorld(0.5)).toBeGreaterThan(hitRadiusWorld(1));
    expect(hitRadiusWorld(1)).toBe(44);
  });
});
