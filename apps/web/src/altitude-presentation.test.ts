import { describe, expect, it } from "vitest";
import {
  altitudeBars,
  altitudeReach,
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
    expect(spriteScaleForAltitude(0)).toBe(0.84);
    expect(spriteScaleForAltitude(1)).toBe(0.92);
    expect(spriteScaleForAltitude(2)).toBe(1);
    expect(spriteScaleForAltitude(3)).toBe(1.09);
    expect(spriteScaleForAltitude(4)).toBe(1.18);
  });

  it("draws higher aircraft larger, like the shadow drawing them further from the ground", () => {
    for (let altitude = 1; altitude <= 4; altitude += 1) {
      expect(spriteScaleForAltitude(altitude)).toBeGreaterThan(
        spriteScaleForAltitude(altitude - 1),
      );
    }
  });

  it("clamps out-of-range altitudes", () => {
    expect(spriteScaleForAltitude(-3)).toBe(0.84);
    expect(spriteScaleForAltitude(9)).toBe(1.18);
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

  it("moves continuously through a climb", () => {
    const mid = shadowForAltitude(2.5).offset;
    expect(mid).toBeGreaterThan(shadowForAltitude(2).offset);
    expect(mid).toBeLessThan(shadowForAltitude(3).offset);
  });
});

describe("altitude badge and reach", () => {
  it("fills one bar per level above the deck", () => {
    expect(altitudeBars(0)).toBe(0);
    expect(altitudeBars(3)).toBe(3);
    expect(altitudeBars(7)).toBe(4);
  });

  it("marks aircraft within the firing altitude band", () => {
    expect(altitudeReach(0, 1)).toBe("reach");
    expect(altitudeReach(-1, 1)).toBe("reach");
    expect(altitudeReach(1, 1)).toBe("reach");
    expect(altitudeReach(2, 1)).toBe("clear");
    expect(altitudeReach(-3, 1)).toBe("clear");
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
    expect(interpolateSpriteScale(2, 3, 1)).toBe(1.09);
    expect(interpolateSpriteScale(2, 3, 0.5)).toBeCloseTo(1.045);
  });

  it("formats altitude change, energy pips, and debug scale", () => {
    expect(formatAltitudeChange(2, 3)).toBe("ALT 2 → 3");
    expect(formatEnergyPips(2)).toBe("●●○");
    expect(formatEnergyPips(0)).toBe("○○○");
    expect(formatScaleDebug(3)).toBe("1.09");
  });

  it("keeps the touch radius larger in world space when zoomed out", () => {
    expect(hitRadiusWorld(0.5)).toBeGreaterThan(hitRadiusWorld(1));
    expect(hitRadiusWorld(1)).toBe(44);
  });
});
