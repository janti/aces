import { describe, expect, it } from "vitest";
import { clampPan, ENGINE_LOOP, GUN_BURSTS, panForWorldX } from "./audio";

describe("audio helpers", () => {
  it("clamps pan into the stereo range", () => {
    expect(clampPan(3)).toBe(1);
    expect(clampPan(-3)).toBe(-1);
    expect(clampPan(Number.NaN)).toBe(0);
  });

  it("pans by position relative to the camera view", () => {
    expect(panForWorldX(500, 0, 1000)).toBe(0);
    expect(panForWorldX(1000, 0, 1000)).toBeCloseTo(0.7);
    expect(panForWorldX(0, 0, 1000)).toBeCloseTo(-0.7);
    expect(panForWorldX(5000, 0, 1000)).toBe(1);
    expect(panForWorldX(10, 10, 10)).toBe(0);
  });

  it("keeps gun burst windows ordered and non-overlapping", () => {
    for (let i = 1; i < GUN_BURSTS.length; i += 1) {
      const prev = GUN_BURSTS[i - 1];
      const next = GUN_BURSTS[i];
      expect(prev).toBeDefined();
      expect(next).toBeDefined();
      if (prev !== undefined && next !== undefined) {
        expect(next[0]).toBeGreaterThan(prev[0] + prev[1]);
      }
    }
  });

  it("uses a loop window that skips the engine sample lead-in", () => {
    expect(ENGINE_LOOP.start).toBeGreaterThan(2.2);
    expect(ENGINE_LOOP.end).toBeGreaterThan(ENGINE_LOOP.start + 10);
  });
});
