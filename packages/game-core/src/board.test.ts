import { describe, expect, it } from "vitest";
import { axialToOddQOffset, battleBoardHexes, frontLineRows, isOnBattleBoard, oddQOffsetToAxial } from "./board";
import { hex } from "./hex";

describe("odd-q battle board", () => {
  it("treats the 12×16 rectangle as on-board and outside hexes as off-board", () => {
    expect(oddQOffsetToAxial(0, 0)).toEqual(hex(0, 0));
    expect(isOnBattleBoard(hex(0, 0), 12, 16)).toBe(true);
    expect(isOnBattleBoard(oddQOffsetToAxial(11, 15), 12, 16)).toBe(true);
    expect(isOnBattleBoard(hex(99, 99), 12, 16)).toBe(false);
    expect(isOnBattleBoard(oddQOffsetToAxial(0, -1), 12, 16)).toBe(false);
  });

  it("lists every odd-q cell of a 12×16 board", () => {
    expect(battleBoardHexes(12, 16)).toHaveLength(192);
  });

  it("round-trips offset coordinates", () => {
    expect(axialToOddQOffset(oddQOffsetToAxial(5, 9))).toEqual({ col: 5, row: 9 });
  });

  it("places two trench rows with two hexes of no-man's-land on a 16-row board", () => {
    expect(frontLineRows(16)).toEqual({
      northTrench: 6,
      noManNorth: 7,
      noManSouth: 8,
      southTrench: 9,
    });
  });
});
