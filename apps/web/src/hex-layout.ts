import { battleBoardHexes, hex, isOnBattleBoard, type Hex } from "@aces/game-core";

export interface PixelPoint {
  x: number;
  y: number;
}

export interface PixelBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * Flat-top axial → pixel, matching game-core (direction 0 = North = −y).
 * Phaser uses +y down, so North is toward the top of the screen.
 */
export function hexToPixel(h: Hex, size: number): PixelPoint {
  return {
    x: size * (1.5 * h.q),
    y: size * ((Math.sqrt(3) / 2) * h.q + Math.sqrt(3) * h.r),
  };
}

export function pixelToHex(point: PixelPoint, size: number): Hex {
  const q = ((2 / 3) * point.x) / size;
  const r = ((-1 / 3) * point.x + (Math.sqrt(3) / 3) * point.y) / size;
  return cubeRound(q, r);
}

export function hexCorners(center: PixelPoint, size: number): PixelPoint[] {
  const corners: PixelPoint[] = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = (Math.PI / 180) * (60 * i);
    corners.push({
      x: center.x + size * Math.cos(angle),
      y: center.y + size * Math.sin(angle),
    });
  }
  return corners;
}

export {
  oddQOffsetToAxial,
  axialToOddQOffset,
} from "@aces/game-core";

export function isOnRectangularBoard(h: Hex, columns: number, rows: number): boolean {
  return isOnBattleBoard(h, columns, rows);
}

export function createRectangularBoard(columns: number, rows: number): Hex[] {
  return battleBoardHexes(columns, rows);
}

export function boardPixelBounds(hexes: readonly Hex[], size: number): PixelBounds {
  const halfHeight = (Math.sqrt(3) / 2) * size;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const h of hexes) {
    const center = hexToPixel(h, size);
    minX = Math.min(minX, center.x - size);
    maxX = Math.max(maxX, center.x + size);
    minY = Math.min(minY, center.y - halfHeight);
    maxY = Math.max(maxY, center.y + halfHeight);
  }

  return { minX, minY, maxX, maxY };
}

function cubeRound(fracQ: number, fracR: number): Hex {
  const fracS = -fracQ - fracR;
  let q = Math.round(fracQ);
  let r = Math.round(fracR);
  const s = Math.round(fracS);

  const qDiff = Math.abs(q - fracQ);
  const rDiff = Math.abs(r - fracR);
  const sDiff = Math.abs(s - fracS);

  if (qDiff > rDiff && qDiff > sDiff) {
    q = -r - s;
  } else if (rDiff > sDiff) {
    r = -q - s;
  }

  return hex(q, r);
}
