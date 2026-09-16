import { describe, expect, it } from "vitest";
import { cameraFitStrategy, cameraInsets, layoutMode } from "./layout";

describe("layoutMode", () => {
  it("treats a short wide screen as phone landscape", () => {
    expect(layoutMode(740, 360)).toBe("phone-landscape");
    expect(layoutMode(844, 390)).toBe("phone-landscape");
  });

  it("uses a wide desktop layout", () => {
    expect(layoutMode(1440, 900)).toBe("desktop");
    expect(layoutMode(1100, 700)).toBe("desktop");
  });

  it("uses tablet for everything in between, including portrait phones", () => {
    expect(layoutMode(768, 1024)).toBe("tablet");
    expect(layoutMode(390, 844)).toBe("tablet");
    expect(layoutMode(1024, 768)).toBe("tablet");
  });
});

describe("cameraInsets", () => {
  it("gives the battlefield most of a phone landscape screen", () => {
    const insets = cameraInsets("phone-landscape");
    const usableHeight = 390 - insets.top - insets.bottom;
    const usableWidth = 844 - insets.left - insets.right;
    expect(usableHeight).toBeGreaterThan(220);
    expect(usableWidth).toBeGreaterThan(800);
    expect(insets.bottom).toBeGreaterThan(insets.top);
  });

  it("lets the map reach the left edge on desktop and tablet", () => {
    expect(cameraInsets("desktop").left).toBe(0);
    expect(cameraInsets("tablet").left).toBe(0);
    expect(cameraInsets("desktop").right).toBe(0);
  });

  it("fits the whole board on every layout so no hexes are clipped", () => {
    expect(cameraFitStrategy("phone-landscape")).toBe("contain");
    expect(cameraFitStrategy("tablet")).toBe("contain");
    expect(cameraFitStrategy("desktop")).toBe("contain");
  });
});
