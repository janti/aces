import { describe, expect, it } from "vitest";
import {
  DIRECTIONS,
  getDirectionVector,
  getNeighbor,
  getNeighbors,
  hex,
  hexAdd,
  hexDistance,
  hexEquals,
  hexSubtract,
  rotateDirection,
  rotateHex,
  type Direction,
  type Hex,
} from "./hex";

const ORIGIN = hex(0, 0);

const EXPECTED_NEIGHBORS: Readonly<Record<Direction, Hex>> = {
  0: hex(0, -1),
  1: hex(1, -1),
  2: hex(1, 0),
  3: hex(0, 1),
  4: hex(-1, 1),
  5: hex(-1, 0),
};

describe("hexEquals", () => {
  it("returns true for identical coordinates", () => {
    expect(hexEquals(hex(2, -4), hex(2, -4))).toBe(true);
  });

  it("returns false when q differs", () => {
    expect(hexEquals(hex(1, 0), hex(2, 0))).toBe(false);
  });

  it("returns false when r differs", () => {
    expect(hexEquals(hex(0, 1), hex(0, 2))).toBe(false);
  });

  it("handles zeros and negatives", () => {
    expect(hexEquals(hex(0, 0), hex(0, 0))).toBe(true);
    expect(hexEquals(hex(-7, 3), hex(-7, 3))).toBe(true);
    expect(hexEquals(hex(-7, 3), hex(-7, 4))).toBe(false);
  });
});

describe("hexAdd", () => {
  it("treats the origin as identity", () => {
    expect(hexAdd(hex(4, -2), ORIGIN)).toEqual(hex(4, -2));
  });

  it("adds positive offsets", () => {
    expect(hexAdd(hex(1, 2), hex(3, 4))).toEqual(hex(4, 6));
  });

  it("adds negative coordinates", () => {
    expect(hexAdd(hex(-2, 5), hex(3, -8))).toEqual(hex(1, -3));
    expect(hexAdd(hex(-4, -1), hex(-1, -2))).toEqual(hex(-5, -3));
  });
});

describe("neighbors", () => {
  it("returns all six neighbors of the origin", () => {
    const neighbors = getNeighbors(ORIGIN);
    expect(neighbors).toHaveLength(6);
    expect(neighbors).toEqual(DIRECTIONS.map((direction) => EXPECTED_NEIGHBORS[direction]));
  });

  it("matches getNeighbor and getDirectionVector for every direction", () => {
    for (const direction of DIRECTIONS) {
      const expected = EXPECTED_NEIGHBORS[direction];
      expect(getDirectionVector(direction)).toEqual(expected);
      expect(getNeighbor(ORIGIN, direction)).toEqual(expected);
    }
  });

  it("returns unique neighbors", () => {
    const keys = getNeighbors(ORIGIN).map((h) => `${String(h.q)},${String(h.r)}`);
    expect(new Set(keys).size).toBe(6);
  });

  it("places every neighbor at distance 1", () => {
    for (const neighbor of getNeighbors(ORIGIN)) {
      expect(hexDistance(ORIGIN, neighbor)).toBe(1);
    }
  });

  it("works from a negative-coordinate hex", () => {
    const start = hex(-2, 3);
    const neighbors = getNeighbors(start);

    expect(neighbors).toEqual([
      hex(-2, 2),
      hex(-1, 2),
      hex(-1, 3),
      hex(-2, 4),
      hex(-3, 4),
      hex(-3, 3),
    ]);

    for (const neighbor of neighbors) {
      expect(hexDistance(start, neighbor)).toBe(1);
    }
  });
});

describe("hexDistance", () => {
  it("is zero for the same hex", () => {
    expect(hexDistance(ORIGIN, ORIGIN)).toBe(0);
    expect(hexDistance(hex(-5, 2), hex(-5, 2))).toBe(0);
  });

  it("is one for each of the six neighbors", () => {
    for (const direction of DIRECTIONS) {
      expect(hexDistance(ORIGIN, EXPECTED_NEIGHBORS[direction])).toBe(1);
    }
  });

  it("computes longer distances", () => {
    expect(hexDistance(ORIGIN, hex(2, -1))).toBe(2);
    expect(hexDistance(ORIGIN, hex(3, -3))).toBe(3);
    expect(hexDistance(hex(-4, 2), hex(1, -3))).toBe(5);
  });

  it("is symmetric, including negative coordinates", () => {
    const a = hex(2, -5);
    const b = hex(-3, 4);
    expect(hexDistance(a, b)).toBe(9);
    expect(hexDistance(b, a)).toBe(9);
  });
});

describe("rotateHex", () => {
  it("rotates the north neighbor through every heading", () => {
    let current = EXPECTED_NEIGHBORS[0];
    for (const direction of DIRECTIONS) {
      expect(rotateHex(EXPECTED_NEIGHBORS[0], direction)).toEqual(EXPECTED_NEIGHBORS[direction]);
      expect(current).toEqual(EXPECTED_NEIGHBORS[direction]);
      current = rotateHex(current, 1);
    }
  });

  it("is undone by a reverse rotation", () => {
    const sample = hex(2, -5);
    expect(rotateHex(rotateHex(sample, 2), -2)).toEqual(sample);
    expect(rotateHex(sample, 6)).toEqual(sample);
  });
});

describe("hexSubtract", () => {
  it("is the inverse of hexAdd", () => {
    const a = hex(3, -4);
    const b = hex(-1, 2);
    expect(hexSubtract(hexAdd(a, b), b)).toEqual(a);
  });
});

describe("rotateDirection", () => {
  it("rotates clockwise by one step", () => {
    expect(rotateDirection(0, 1)).toBe(1);
    expect(rotateDirection(5, 1)).toBe(0);
  });

  it("rotates counterclockwise with negative steps", () => {
    expect(rotateDirection(0, -1)).toBe(5);
    expect(rotateDirection(2, -1)).toBe(1);
  });

  it("wraps a full turn to the same direction", () => {
    for (const direction of DIRECTIONS) {
      expect(rotateDirection(direction, 6)).toBe(direction);
      expect(rotateDirection(direction, -6)).toBe(direction);
    }
  });

  it("normalizes large positive and negative offsets", () => {
    expect(rotateDirection(1, 8)).toBe(3);
    expect(rotateDirection(0, -7)).toBe(5);
    expect(rotateDirection(4, 18)).toBe(4);
  });
});
