import { hex, type Hex } from "./hex";

/** odd-q: odd columns shoved down. Same convention as the presentation board. */
export function oddQOffsetToAxial(col: number, row: number): Hex {
  return hex(col, row - (col - (col & 1)) / 2);
}

export function axialToOddQOffset(h: Hex): { col: number; row: number } {
  return {
    col: h.q,
    row: h.r + (h.q - (h.q & 1)) / 2,
  };
}

export function isOnBattleBoard(h: Hex, columns: number, rows: number): boolean {
  const { col, row } = axialToOddQOffset(h);
  return (
    Number.isInteger(col) &&
    Number.isInteger(row) &&
    col >= 0 &&
    col < columns &&
    row >= 0 &&
    row < rows
  );
}

export function battleBoardHexes(columns: number, rows: number): Hex[] {
  const hexes: Hex[] = [];
  for (let col = 0; col < columns; col += 1) {
    for (let row = 0; row < rows; row += 1) {
      hexes.push(oddQOffsetToAxial(col, row));
    }
  }
  return hexes;
}

/** Odd-q rows of the two trench belts and the no-man's-land between them. */
export interface FrontLineRows {
  northTrench: number;
  noManNorth: number;
  noManSouth: number;
  southTrench: number;
}

export function frontLineRows(boardRows: number): FrontLineRows {
  const noManNorth = Math.floor(boardRows / 2) - 1;
  const noManSouth = Math.floor(boardRows / 2);
  return {
    northTrench: noManNorth - 1,
    noManNorth,
    noManSouth,
    southTrench: noManSouth + 1,
  };
}
