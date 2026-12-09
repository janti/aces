import { describe, expect, it } from "vitest";
import {
  TERRAIN_MAX_PIXELS,
  TERRAIN_MAX_TEXTURE,
  frontCloseness,
  planFields,
  terrainScale,
  trenchCenterY,
  trenchZigzag,
  withAlpha,
} from "./terrain-painter";
import { createVisualRng } from "./visual-rng";

const FRONT = { northY: 600, southY: 900 };

describe("terrain painter geometry", () => {
  it("keeps the painted canvas inside the texture and memory budget", () => {
    const region = { minX: -2000, minY: -1500, maxX: 6000, maxY: 4000 };
    const scale = terrainScale(region);
    const width = (region.maxX - region.minX) * scale;
    const height = (region.maxY - region.minY) * scale;
    expect(width).toBeLessThanOrEqual(TERRAIN_MAX_TEXTURE);
    expect(height).toBeLessThanOrEqual(TERRAIN_MAX_TEXTURE);
    expect(width * height).toBeLessThanOrEqual(TERRAIN_MAX_PIXELS + 1);
    expect(terrainScale({ minX: 0, minY: 0, maxX: 500, maxY: 400 })).toBe(1);
  });

  it("is zero in no-man's-land and rises to one behind the lines", () => {
    expect(frontCloseness(750, FRONT)).toBe(0);
    expect(frontCloseness(600 - 75, FRONT, 150)).toBeCloseTo(0.5);
    expect(frontCloseness(2000, FRONT, 150)).toBe(1);
  });

  it("winds the trench gently around its base line and zigzags in bays", () => {
    for (let x = 0; x < 2000; x += 37) {
      expect(Math.abs(trenchCenterY(x, 500, 42, 1) - 500)).toBeLessThan(25);
    }
    const trace = trenchZigzag(0, 300, 500, 42, 1, 26, 7);
    expect(trace.length).toBeGreaterThan(20);
    expect(trace[0]?.x).toBe(0);
    expect(trace.at(-1)?.x).toBeGreaterThanOrEqual(300);
  });

  it("plans a gap-free field patchwork that stays out of no-man's-land", () => {
    const region = { minX: 0, minY: 0, maxX: 2000, maxY: 1500 };
    const fields = planFields(region, FRONT, createVisualRng(7));
    expect(fields.length).toBeGreaterThan(10);
    for (const field of fields) {
      const cy = field.corners.reduce((sum, p) => sum + p.y, 0) / 4;
      expect(frontCloseness(cy, FRONT)).toBeGreaterThanOrEqual(0.25);
    }
    expect(planFields(region, FRONT, createVisualRng(7))).toEqual(fields);
  });

  it("formats colours with alpha", () => {
    expect(withAlpha("#ff8000", 0.5)).toBe("rgba(255, 128, 0, 0.5)");
    expect(withAlpha("#000000", 2)).toBe("rgba(0, 0, 0, 1)");
  });
});
