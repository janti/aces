import { battleBoardHexes, DIRECTIONS, getNeighbor, hex, isOnBattleBoard, type Hex } from "@aces/game-core";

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

/** Extra countryside around the playable hexes so FIT letterboxing is still map, not empty backdrop. */
export function visualTerrainBounds(playable: PixelBounds): PixelBounds {
  const width = playable.maxX - playable.minX;
  const height = playable.maxY - playable.minY;
  return {
    minX: playable.minX - width,
    maxX: playable.maxX + width,
    minY: playable.minY - height,
    maxY: playable.maxY + height,
  };
}

/** Off-board neighbors of the playable hexes, used to paint half-hexes on the rim. */
export function fringeHexes(board: readonly Hex[], columns: number, rows: number): Hex[] {
  const onBoard = new Set(board.map((h) => `${String(h.q)}:${String(h.r)}`));
  const fringe = new Map<string, Hex>();
  for (const h of board) {
    for (const direction of DIRECTIONS) {
      const neighbor = getNeighbor(h, direction);
      const key = `${String(neighbor.q)}:${String(neighbor.r)}`;
      if (onBoard.has(key) || fringe.has(key)) {
        continue;
      }
      if (isOnRectangularBoard(neighbor, columns, rows)) {
        continue;
      }
      fringe.set(key, neighbor);
    }
  }
  return [...fringe.values()];
}

/** Sutherland–Hodgman clip of a polygon against an axis-aligned rectangle. */
export function clipPolygonToRect(points: readonly PixelPoint[], rect: PixelBounds): PixelPoint[] {
  let output = [...points];
  output = clipAgainst(output, (point) => point.x >= rect.minX, (a, b) => intersectVertical(a, b, rect.minX));
  output = clipAgainst(output, (point) => point.x <= rect.maxX, (a, b) => intersectVertical(a, b, rect.maxX));
  output = clipAgainst(output, (point) => point.y >= rect.minY, (a, b) => intersectHorizontal(a, b, rect.minY));
  output = clipAgainst(output, (point) => point.y <= rect.maxY, (a, b) => intersectHorizontal(a, b, rect.maxY));
  return output;
}

function clipAgainst(
  input: readonly PixelPoint[],
  inside: (point: PixelPoint) => boolean,
  intersect: (from: PixelPoint, to: PixelPoint) => PixelPoint,
): PixelPoint[] {
  if (input.length === 0) {
    return [];
  }
  const output: PixelPoint[] = [];
  const last = input[input.length - 1];
  if (last === undefined) {
    return [];
  }
  let previous = last;
  for (const current of input) {
    const currentInside = inside(current);
    const previousInside = inside(previous);
    if (currentInside) {
      if (!previousInside) {
        output.push(intersect(previous, current));
      }
      output.push(current);
    } else if (previousInside) {
      output.push(intersect(previous, current));
    }
    previous = current;
  }
  return output;
}

function intersectVertical(a: PixelPoint, b: PixelPoint, x: number): PixelPoint {
  const span = b.x - a.x;
  const t = Math.abs(span) < 1e-9 ? 0 : (x - a.x) / span;
  return { x, y: a.y + t * (b.y - a.y) };
}

function intersectHorizontal(a: PixelPoint, b: PixelPoint, y: number): PixelPoint {
  const span = b.y - a.y;
  const t = Math.abs(span) < 1e-9 ? 0 : (y - a.y) / span;
  return { x: a.x + t * (b.x - a.x), y };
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
