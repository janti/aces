import { describe, expect, it } from "vitest";
import { cameraLookAt, clampZoom, CAMERA_TUNING, fitZoom, isPanGesture, zoomAt } from "./camera-controls";

describe("camera controls", () => {
  it("clamps zoom into the tunable range", () => {
    expect(clampZoom(0.01)).toBe(CAMERA_TUNING.minZoom);
    expect(clampZoom(9)).toBe(CAMERA_TUNING.maxZoom);
    expect(clampZoom(1)).toBe(1);
  });

  it("treats small pointer travel as a tap", () => {
    expect(isPanGesture(3, 4)).toBe(false);
    expect(isPanGesture(20, 0)).toBe(true);
  });

  it("fits the board into the remaining viewport after HUD insets", () => {
    const zoom = fitZoom(800, 500, { minX: 0, minY: 0, maxX: 400, maxY: 400 }, {
      left: 0,
      right: 0,
      top: 0,
      bottom: 100,
    });
    expect(zoom).toBeCloseTo(1);
  });

  it("zooms by a stable button factor", () => {
    expect(zoomAt(1, CAMERA_TUNING.buttonZoomFactor)).toBeGreaterThan(1);
    expect(zoomAt(CAMERA_TUNING.maxZoom, CAMERA_TUNING.buttonZoomFactor)).toBe(CAMERA_TUNING.maxZoom);
  });

  it("can fit a tall board into a phone-landscape viewport", () => {
    const zoom = fitZoom(844, 390, { minX: 0, minY: 0, maxX: 740, maxY: 1140 }, {
      left: 8,
      right: 8,
      top: 48,
      bottom: 84,
    });
    expect(zoom).toBeGreaterThanOrEqual(CAMERA_TUNING.minZoom);
    expect(zoom).toBeLessThan(0.4);
  });

  it("uses a readable phone zoom that fills more of a short landscape screen", () => {
    const zoom = fitZoom(
      844,
      390,
      { minX: 0, minY: 0, maxX: 740, maxY: 1140 },
      { left: 8, right: 8, top: 48, bottom: 84 },
      "readable",
    );
    expect(zoom).toBeGreaterThan(0.45);
    expect(zoom).toBeLessThan(0.8);
  });

  it("shifts look-at so a left HUD does not cover the board center", () => {
    const look = cameraLookAt(
      { minX: 0, minY: 0, maxX: 400, maxY: 400 },
      { left: 300, right: 0, top: 0, bottom: 0 },
      1,
    );
    expect(look.x).toBe(50);
    expect(look.y).toBe(200);
  });
});
