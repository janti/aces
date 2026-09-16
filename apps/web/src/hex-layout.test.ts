import { getNeighbor, hex, hexEquals } from "@aces/game-core";
import { describe, expect, it } from "vitest";
import {
  axialToOddQOffset,
  boardPixelBounds,
  createRectangularBoard,
  hexToPixel,
  isOnRectangularBoard,
  oddQOffsetToAxial,
  pixelToHex,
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
  it("creates 12×16 hexes", () => {
    const board = createRectangularBoard(12, 16);
    expect(board).toHaveLength(192);
    expect(oddQOffsetToAxial(0, 0)).toEqual(hex(0, 0));
    expect(isOnRectangularBoard(hex(0, 0), 12, 16)).toBe(true);
    expect(isOnRectangularBoard(hex(99, 99), 12, 16)).toBe(false);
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
});
