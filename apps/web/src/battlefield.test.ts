import { battleBoardHexes } from "@aces/game-core";
import { describe, expect, it } from "vitest";
import { frontBandForRow, frontSideOfHex, roadHexesBySide } from "./battlefield";

describe("frontBandForRow", () => {
  it("puts two trench belts across a 16-row board with two hexes of no-man's-land between", () => {
    expect(frontBandForRow(6, 16)).toBe("trench");
    expect(frontBandForRow(7, 16)).toBe("noman");
    expect(frontBandForRow(8, 16)).toBe("noman");
    expect(frontBandForRow(9, 16)).toBe("trench");
    expect(frontBandForRow(5, 16)).toBe("field");
    expect(frontBandForRow(10, 16)).toBe("field");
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
