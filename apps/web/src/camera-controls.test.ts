import { describe, expect, it } from "vitest";
import {
  actionFrame,
  boardCenter,
  cameraLookAt,
  cameraWorldView,
  canPan,
  clampScroll,
  clampZoom,
  CAMERA_TUNING,
  fitZoom,
  isPanGesture,
  scrollForViewCenter,
  viewCenterFromScroll,
  zoomAt,
} from "./camera-controls";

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

  it("covers a tall board so the map fills a wide play area", () => {
    const zoom = fitZoom(
      800,
      500,
      { minX: 0, minY: 0, maxX: 400, maxY: 800 },
      { left: 0, right: 0, top: 0, bottom: 0 },
      "cover",
    );
    expect(zoom).toBeCloseTo(2);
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

  it("shifts look-at so a bottom dock does not cover the board center", () => {
    const look = cameraLookAt(
      { minX: 0, minY: 0, maxX: 400, maxY: 400 },
      { left: 0, right: 0, top: 0, bottom: 128 },
      1,
    );
    expect(look.x).toBe(200);
    expect(look.y).toBe(264);
  });

  it("places the playable board bottom on the dock edge at contain zoom", () => {
    const bounds = { minX: 0, minY: 0, maxX: 400, maxY: 400 };
    const insets = { left: 0, right: 0, top: 0, bottom: 128 };
    const viewW = 800;
    const viewH = 500;
    const zoom = fitZoom(viewW, viewH, bounds, insets, "contain");
    const look = cameraLookAt(bounds, insets, zoom);
    const scroll = scrollForViewCenter(look.x, look.y, viewW, viewH);
    const view = cameraWorldView(scroll.x, scroll.y, zoom, viewW, viewH);
    const dockWorldY = view.bottom - insets.bottom / zoom;
    expect(bounds.maxY).toBeCloseTo(dockWorldY);
    expect(view.bottom).toBeGreaterThan(bounds.maxY);
  });

  it("locks pan at the overview zoom and allows it after zooming in", () => {
    expect(canPan(1, 1)).toBe(false);
    expect(canPan(1.02, 1)).toBe(false);
    expect(canPan(1.22, 1)).toBe(true);
  });

  it("centers the board when the view is larger than the map", () => {
    const bounds = { minX: 0, minY: 0, maxX: 400, maxY: 400 };
    expect(clampScroll(0, 0, 1, 800, 500, bounds)).toEqual({ x: -200, y: -50 });
  });

  it("clamps Phaser scroll so a zoomed view stops at the board edges", () => {
    const bounds = { minX: 100, minY: 50, maxX: 2100, maxY: 1050 };
    const viewW = 800;
    const viewH = 500;
    const zoom = 2;
    const left = clampScroll(-9999, -9999, zoom, viewW, viewH, bounds);
    const visLeft = cameraWorldView(left.x, left.y, zoom, viewW, viewH);
    expect(visLeft.left).toBeCloseTo(100);
    expect(visLeft.top).toBeCloseTo(50);

    const right = clampScroll(9999, 9999, zoom, viewW, viewH, bounds);
    const visRight = cameraWorldView(right.x, right.y, zoom, viewW, viewH);
    expect(visRight.right).toBeCloseTo(2100);
    expect(visRight.bottom).toBeCloseTo(1050);
  });

  it("lets a zoomed pan bring the board bottom up to the dock", () => {
    const bounds = { minX: 0, minY: 0, maxX: 2000, maxY: 1000 };
    const insets = { left: 0, right: 0, top: 0, bottom: 128 };
    const viewW = 800;
    const viewH = 500;
    const zoom = 2;
    const south = clampScroll(9999, 9999, zoom, viewW, viewH, bounds, insets);
    const view = cameraWorldView(south.x, south.y, zoom, viewW, viewH);
    expect(view.bottom - insets.bottom / zoom).toBeCloseTo(bounds.maxY);
    expect(view.bottom).toBeGreaterThan(bounds.maxY);
    expect(view.top).toBeGreaterThan(bounds.minY);
  });

  it("does not let a zoom-below-1 camera slide off the left of the board", () => {
    const bounds = { minX: 0, minY: 0, maxX: 2000, maxY: 1000 };
    const zoom = 0.7;
    const left = clampScroll(-9999, 0, zoom, 800, 500, bounds);
    expect(cameraWorldView(left.x, left.y, zoom, 800, 500).left).toBeCloseTo(0);
  });

  it("keeps a board-centered camera centered after zooming in", () => {
    const bounds = { minX: 0, minY: 0, maxX: 2000, maxY: 1200 };
    const viewW = 800;
    const viewH = 500;
    const center = boardCenter(bounds);
    const fitted = scrollForViewCenter(center.x, center.y, viewW, viewH);
    const zoomed = clampScroll(fitted.x, fitted.y, 1.6, viewW, viewH, bounds);
    const after = viewCenterFromScroll(zoomed.x, zoomed.y, viewW, viewH);
    expect(after.x).toBeCloseTo(center.x);
    expect(after.y).toBeCloseTo(center.y);
  });
});

describe("actionFrame", () => {
  const insets = { left: 0, right: 0, top: 0, bottom: 100 };

  it("returns undefined with no points", () => {
    expect(actionFrame([], 800, 600, insets, 0.5)).toBeUndefined();
  });

  it("never zooms out past the overview fit", () => {
    const frame = actionFrame(
      [
        { x: 0, y: 0 },
        { x: 10000, y: 10000 },
      ],
      800,
      600,
      insets,
      0.5,
    );
    expect(frame?.zoom).toBe(0.5);
  });

  it("caps the close-up for a single aircraft", () => {
    const frame = actionFrame([{ x: 100, y: 100 }], 800, 600, insets, 0.5, 150, 2);
    expect(frame?.zoom).toBe(1);
    expect(frame?.x).toBe(100);
    // Bottom HUD inset shifts the look point down so the plane sits in the usable area.
    expect(frame?.y).toBeGreaterThan(100);
  });

  it("frames two aircraft between the extremes", () => {
    const frame = actionFrame(
      [
        { x: 0, y: 0 },
        { x: 400, y: 0 },
      ],
      800,
      600,
      insets,
      1,
      100,
    );
    expect(frame?.zoom).toBeCloseTo(1.5);
    expect(frame?.x).toBe(200);
  });
});
