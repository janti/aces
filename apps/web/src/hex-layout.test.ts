import { getNeighbor, hex, hexEquals } from "@aces/game-core";
import { describe, expect, it } from "vitest";
import { BOARD_COLUMNS, BOARD_ROWS } from "./config";
import {
  axialToOddQOffset,
  boardPixelBounds,
  clipPolygonToRect,
  createRectangularBoard,
  fringeHexes,
  hexToPixel,
  isOnRectangularBoard,
  oddQOffsetToAxial,
  pixelToHex,
  visualTerrainBounds,
} from "./hex-layout";

const SIZE = 24;

describe("hexToPixel / pixelToHex", () => {
  it("places the origin at (0, 0)", () => {
    expect(hexToPixel(hex(0, 0), SIZE)).toEqual({ x: 0, y: 0 });
  });

  it("places North (direction 0) toward -y", () => {
    const origin = hexToPixel(hex(0, 0), SIZE);
    const north = hexToPixel(getNeighbor(hex(0, 0), 0), SIZE);
    expect(north.x).toBeCloseTo(origin.x);
    expect(north.y).toBeLessThan(origin.y);
  });

  it("round-trips axial coordinates, including negatives", () => {
    const samples = [hex(0, 0), hex(3, -1), hex(-4, 2), hex(1, 5), hex(-2, -3)];
    for (const h of samples) {
      expect(hexEquals(pixelToHex(hexToPixel(h, SIZE), SIZE), h)).toBe(true);
    }
  });
});

describe("rectangular odd-q board", () => {
  it("creates a 28×16 play board", () => {
    const board = createRectangularBoard(BOARD_COLUMNS, BOARD_ROWS);
    expect(board).toHaveLength(448);
    expect(isOnRectangularBoard(hex(0, 0), BOARD_COLUMNS, BOARD_ROWS)).toBe(true);
    expect(isOnRectangularBoard(hex(99, 99), BOARD_COLUMNS, BOARD_ROWS)).toBe(false);
  });

  it("converts offset coordinates both ways", () => {
    const axial = oddQOffsetToAxial(5, 9);
    expect(axialToOddQOffset(axial)).toEqual({ col: 5, row: 9 });
  });

  it("computes a finite pixel bounding box", () => {
    const bounds = boardPixelBounds(createRectangularBoard(12, 16), SIZE);
    expect(bounds.maxX).toBeGreaterThan(bounds.minX);
    expect(bounds.maxY).toBeGreaterThan(bounds.minY);
  });

  it("extends visual terrain beyond the playable hexes", () => {
    const playable = boardPixelBounds(createRectangularBoard(12, 16), SIZE);
    const visual = visualTerrainBounds(playable);
    const height = playable.maxY - playable.minY;
    expect(visual.minY).toBe(playable.minY - height);
    expect(visual.maxY).toBe(playable.maxY + height);
    expect(visual.minX).toBeLessThan(playable.minX);
    expect(visual.maxX).toBeGreaterThan(playable.maxX);
  });

  it("lists off-board fringe hexes around a rectangle", () => {
    const board = createRectangularBoard(4, 3);
    const fringe = fringeHexes(board, 4, 3);
    expect(fringe.length).toBeGreaterThan(0);
    expect(fringe.every((h) => !isOnRectangularBoard(h, 4, 3))).toBe(true);
  });
});

describe("clipPolygonToRect", () => {
  it("keeps a square that already sits inside the rect", () => {
    const clipped = clipPolygonToRect(
      [
        { x: 1, y: 1 },
        { x: 3, y: 1 },
        { x: 3, y: 3 },
        { x: 1, y: 3 },
      ],
      { minX: 0, minY: 0, maxX: 4, maxY: 4 },
    );
    expect(clipped).toHaveLength(4);
  });

  it("cuts a square down to the overlapping half", () => {
    const clipped = clipPolygonToRect(
      [
        { x: 0, y: 0 },
        { x: 4, y: 0 },
        { x: 4, y: 2 },
        { x: 0, y: 2 },
      ],
      { minX: 2, minY: 0, maxX: 6, maxY: 2 },
    );
    expect(clipped.length).toBeGreaterThanOrEqual(4);
    expect(clipped.every((point) => point.x >= 2 - 1e-6)).toBe(true);
  });
});
