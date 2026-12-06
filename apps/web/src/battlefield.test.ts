import { axialToOddQOffset, battleBoardHexes } from "@aces/game-core";
import { describe, expect, it } from "vitest";
import { frontBandForRow, frontSideOfHex, gunTowardEnemy, nmlMaskAlpha, nmlOvershootAt, noMansLandPolygon, planSupplyRoads, roadHexesBySide, trenchPolyline } from "./battlefield";

describe("frontBandForRow", () => {
  it("puts two trench belts across a 16-row board with two hexes of no-man's-land between", () => {
    expect(frontBandForRow(6, 16)).toBe("trench");
    expect(frontBandForRow(7, 16)).toBe("noman");
    expect(frontBandForRow(8, 16)).toBe("noman");
    expect(frontBandForRow(9, 16)).toBe("trench");
    expect(frontBandForRow(5, 16)).toBe("field");
    expect(frontBandForRow(10, 16)).toBe("field");
  });

  it("follows game-core territory bands on the operational 30-row board", () => {
    expect(frontBandForRow(13, 30)).toBe("trench");
    expect(frontBandForRow(14, 30)).toBe("noman");
    expect(frontBandForRow(15, 30)).toBe("noman");
    expect(frontBandForRow(16, 30)).toBe("trench");
    expect(frontBandForRow(2, 30)).toBe("field");
    expect(frontBandForRow(28, 30)).toBe("field");
  });
});

describe("roadHexesBySide", () => {
  it("keeps roads on one side of the front and off the trench belt", () => {
    const { north, south } = roadHexesBySide(battleBoardHexes(16, 16), 16);
    expect(north.length).toBeGreaterThan(0);
    expect(south.length).toBeGreaterThan(0);
    expect(north.every((h) => frontSideOfHex(h, 16) === "north")).toBe(true);
    expect(south.every((h) => frontSideOfHex(h, 16) === "south")).toBe(true);
  });
});

describe("gunTowardEnemy", () => {
  it("points south-trench guns north into no-man's-land", () => {
    expect(gunTowardEnemy("south")).toBe(-1);
  });

  it("points north-trench guns south into no-man's-land", () => {
    expect(gunTowardEnemy("north")).toBe(1);
  });
});

describe("planSupplyRoads", () => {
  it("runs each road from the rear toward that side's trench", () => {
    const hexes = battleBoardHexes(28, 16);
    const roads = planSupplyRoads(hexes, 16, 7);
    expect(roads.length).toBeGreaterThanOrEqual(2);
    for (const road of roads) {
      const start = road.waypoints[0];
      const end = road.waypoints[road.waypoints.length - 1];
      expect(start).toBeDefined();
      expect(end).toBeDefined();
      if (start === undefined || end === undefined) {
        continue;
      }
      expect(frontSideOfHex(start, 16)).toBe(frontSideOfHex(end, 16));
      const startRow = axialToOddQOffset(start).row;
      const endRow = axialToOddQOffset(end).row;
      if (frontSideOfHex(start, 16) === "south") {
        expect(startRow).toBeGreaterThan(endRow);
      } else {
        expect(startRow).toBeLessThan(endRow);
      }
    }
  });
});

describe("trenchPolyline", () => {
  it("winds instead of staying on a straight row", () => {
    const points = trenchPolyline({ minX: 0, minY: 0, maxX: 400, maxY: 200 }, 100, 7, 0.2);
    const ys = new Set(points.map((point) => Math.round(point.y)));
    expect(points.length).toBeGreaterThan(4);
    expect(ys.size).toBeGreaterThan(1);
  });
});

describe("nmlMaskAlpha", () => {
  it("is opaque between the belts", () => {
    expect(nmlMaskAlpha(100, 80, 180)).toBe(1);
    expect(nmlMaskAlpha(80, 80, 180)).toBe(1);
    expect(nmlMaskAlpha(180, 80, 180)).toBe(1);
  });

  it("stops at the trench when there is no overshoot", () => {
    expect(nmlMaskAlpha(70, 80, 180)).toBe(0);
    expect(nmlMaskAlpha(190, 80, 180)).toBe(0);
  });

  it("bleeds behind the trenches when overshoot is set", () => {
    const behindNorth = nmlMaskAlpha(70, 80, 180, 25, 25);
    expect(behindNorth).toBeGreaterThan(0);
    expect(behindNorth).toBeLessThan(1);
    expect(nmlMaskAlpha(50, 80, 180, 25, 25)).toBe(0);
    expect(nmlMaskAlpha(100, 80, 180, 25, 25)).toBe(1);
  });
});

describe("nmlOvershootAt", () => {
  it("varies along the front instead of a constant rear line", () => {
    const depths = [0, 40, 80, 120, 160, 200].map((x) => nmlOvershootAt(x, 7, 4.1, 96));
    expect(Math.min(...depths)).toBeGreaterThan(0);
    expect(new Set(depths.map((d) => Math.round(d))).size).toBeGreaterThan(2);
  });
});

describe("noMansLandPolygon", () => {
  it("closes a winding band between the two trench belts", () => {
    const frame = { minX: 0, minY: 0, maxX: 400, maxY: 300 };
    const polygon = noMansLandPolygon(frame, 80, 180, 7);
    const north = trenchPolyline(frame, 80, 7, 0.2);
    expect(polygon.slice(0, north.length)).toEqual(north);
    expect(polygon[0]?.x).toBe(frame.minX);
    expect(polygon[polygon.length - 1]?.x).toBe(frame.minX);
    const ys = new Set(polygon.map((point) => Math.round(point.y)));
    expect(ys.size).toBeGreaterThan(2);
  });
});
