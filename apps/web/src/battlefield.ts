import { axialToOddQOffset, frontLineRows, type Hex } from "@aces/game-core";
import type { GameObjects } from "phaser";
import { BOARD_COLUMNS, BOARD_ROWS, HEX_SIZE } from "./config";
import {
  boardPixelBounds,
  clipPolygonToRect,
  fringeHexes,
  hexCorners,
  hexToPixel,
  type PixelBounds,
  type PixelPoint,
} from "./hex-layout";
import { COLORS } from "./presentation-tuning";
import { createVisualRng, hashVisual } from "./visual-rng";

const FIELD = [0x6a734c, 0x6e754e, 0x667048, 0x737856, 0x6b714a] as const;
const FOREST = 0x33462f;
const VILLAGE = 0x7a6550;
const ROAD = 0x6a5840;
const TRENCH = 0x6e4e32;
const TRENCH_SCAR = 0x4a3424;
const NOMAN = 0x5a5344;
const CRATER = 0x3a3830;
const HAZE = 0xc5c0a8;

export type FrontBand = "trench" | "noman" | "field";

/** Two 1-hex trench belts with two hexes of no-man's-land between, spanning every column. */
export function frontBandForRow(row: number, boardRows: number = BOARD_ROWS): FrontBand {
  const front = frontLineRows(boardRows);
  if (row === front.northTrench || row === front.southTrench) {
    return "trench";
  }
  if (row === front.noManNorth || row === front.noManSouth) {
    return "noman";
  }
  return "field";
}

export function drawBattlefield(
  terrain: GameObjects.Graphics,
  haze: GameObjects.Graphics,
  hexes: readonly Hex[],
  seed: number,
  debugGrid: boolean,
): void {
  terrain.clear();
  haze.clear();
  const rng = createVisualRng(seed ^ 0x5e0d51ed);
  const frame = boardPixelBounds(hexes, HEX_SIZE);
  const fringe = fringeHexes(hexes, BOARD_COLUMNS, BOARD_ROWS);

  terrain.fillStyle(FIELD[0] ?? 0x6a734c, 1);
  terrain.fillRect(frame.minX, frame.minY, frame.maxX - frame.minX, frame.maxY - frame.minY);

  for (const h of hexes) {
    paintHexTerrain(terrain, h, seed, rng);
  }
  for (const h of fringe) {
    paintHexTerrain(terrain, h, seed, rng, frame);
  }

  paintRoads(terrain, hexes, seed);

  const stroke = debugGrid ? COLORS.hexStrokeDebug : COLORS.hexStroke;
  const strokeWidth = debugGrid ? 2 : 1;
  const strokeAlpha = debugGrid ? 0.85 : 0.1;
  for (const h of hexes) {
    strokeHex(terrain, h, stroke, strokeWidth, strokeAlpha);
  }
  for (const h of fringe) {
    strokeHex(terrain, h, stroke, strokeWidth, strokeAlpha, frame);
  }

  haze.fillStyle(HAZE, 0.07);
  for (const h of hexes) {
    if (hashVisual(seed, h.q, h.r, 91) % 5 === 0) {
      const center = hexToPixel(h, HEX_SIZE);
      haze.fillCircle(center.x, center.y, HEX_SIZE * 1.1);
    }
  }
}

function paintHexTerrain(
  terrain: GameObjects.Graphics,
  h: Hex,
  seed: number,
  rng: ReturnType<typeof createVisualRng>,
  clip?: PixelBounds,
): void {
  const { row } = axialToOddQOffset(h);
  const band = frontBandForRow(row);
  if (band === "trench") {
    fillHex(terrain, h, TRENCH, 1, clip);
    if (clip === undefined) {
      paintTrenchScars(terrain, h, rng);
    }
    return;
  }
  if (band === "noman") {
    fillHex(terrain, h, NOMAN, 1, clip);
    if (clip === undefined) {
      paintNoMansLand(terrain, h, rng);
    }
    return;
  }
  const n = hashVisual(seed, h.q, h.r);
  const field = FIELD[n % FIELD.length] ?? FIELD[0];
  fillHex(terrain, h, field, 1, clip);
  if (clip !== undefined) {
    return;
  }
  if (n % 19 === 0) {
    fillHex(terrain, h, FOREST, 0.55);
    paintForestDots(terrain, h, rng);
  } else if (n % 29 === 0) {
    paintVillage(terrain, h);
  } else if (n % 23 === 0) {
    paintCraters(terrain, h, rng);
  }
}

function fillHex(
  graphics: GameObjects.Graphics,
  h: Hex,
  color: number,
  alpha: number,
  clip?: PixelBounds,
): void {
  const corners = hexCorners(hexToPixel(h, HEX_SIZE), HEX_SIZE);
  const points = clip === undefined ? corners : clipPolygonToRect(corners, clip);
  fillPolygon(graphics, points, color, alpha);
}

function strokeHex(
  graphics: GameObjects.Graphics,
  h: Hex,
  color: number,
  width: number,
  alpha: number,
  clip?: PixelBounds,
): void {
  const corners = hexCorners(hexToPixel(h, HEX_SIZE), HEX_SIZE * 0.98);
  const points = clip === undefined ? corners : clipPolygonToRect(corners, clip);
  const first = points[0];
  if (first === undefined || points.length < 2) {
    return;
  }
  graphics.lineStyle(width, color, alpha);
  graphics.beginPath();
  graphics.moveTo(first.x, first.y);
  for (let i = 1; i < points.length; i += 1) {
    const corner = points[i];
    if (corner !== undefined) {
      graphics.lineTo(corner.x, corner.y);
    }
  }
  graphics.closePath();
  graphics.strokePath();
}

function fillPolygon(
  graphics: GameObjects.Graphics,
  points: readonly PixelPoint[],
  color: number,
  alpha: number,
): void {
  const first = points[0];
  if (first === undefined || points.length < 3) {
    return;
  }
  graphics.fillStyle(color, alpha);
  graphics.beginPath();
  graphics.moveTo(first.x, first.y);
  for (let i = 1; i < points.length; i += 1) {
    const corner = points[i];
    if (corner !== undefined) {
      graphics.lineTo(corner.x, corner.y);
    }
  }
  graphics.closePath();
  graphics.fillPath();
}

function paintForestDots(
  graphics: GameObjects.Graphics,
  h: Hex,
  rng: ReturnType<typeof createVisualRng>,
): void {
  const center = hexToPixel(h, HEX_SIZE);
  graphics.fillStyle(FOREST, 0.9);
  for (let i = 0; i < 5; i += 1) {
    const dx = (rng.next() - 0.5) * HEX_SIZE;
    const dy = (rng.next() - 0.5) * HEX_SIZE * 0.85;
    graphics.fillCircle(center.x + dx, center.y + dy, 4 + rng.next() * 5);
  }
}

function paintVillage(graphics: GameObjects.Graphics, h: Hex): void {
  const center = hexToPixel(h, HEX_SIZE);
  graphics.fillStyle(VILLAGE, 0.9);
  graphics.fillRect(center.x - 8, center.y - 5, 7, 6);
  graphics.fillRect(center.x + 1, center.y - 3, 8, 5);
  graphics.fillStyle(0x8a7860, 0.8);
  graphics.fillRect(center.x - 4, center.y + 4, 10, 4);
}

function paintCraters(
  graphics: GameObjects.Graphics,
  h: Hex,
  rng: ReturnType<typeof createVisualRng>,
): void {
  const center = hexToPixel(h, HEX_SIZE);
  graphics.fillStyle(CRATER, 0.55);
  graphics.fillCircle(center.x + (rng.next() - 0.5) * 10, center.y + (rng.next() - 0.5) * 8, 5 + rng.next() * 5);
  graphics.fillCircle(center.x + 8, center.y - 4, 3.5);
}

function paintTrenchScars(
  graphics: GameObjects.Graphics,
  h: Hex,
  rng: ReturnType<typeof createVisualRng>,
): void {
  const center = hexToPixel(h, HEX_SIZE);
  graphics.fillStyle(TRENCH_SCAR, 0.7);
  graphics.fillEllipse(center.x + (rng.next() - 0.5) * 6, center.y, HEX_SIZE * 0.72, HEX_SIZE * 0.22);
  graphics.fillEllipse(center.x, center.y + (rng.next() - 0.5) * 4, HEX_SIZE * 0.38, HEX_SIZE * 0.16);
}

function paintNoMansLand(
  graphics: GameObjects.Graphics,
  h: Hex,
  rng: ReturnType<typeof createVisualRng>,
): void {
  const center = hexToPixel(h, HEX_SIZE);
  graphics.fillStyle(CRATER, 0.72);
  const count = 3 + rng.nextInt(3);
  for (let i = 0; i < count; i += 1) {
    const dx = (rng.next() - 0.5) * HEX_SIZE * 0.9;
    const dy = (rng.next() - 0.5) * HEX_SIZE * 0.7;
    graphics.fillCircle(center.x + dx, center.y + dy, 3 + rng.next() * 6);
  }
}

function paintRoads(graphics: GameObjects.Graphics, hexes: readonly Hex[], seed: number): void {
  const rng = createVisualRng(seed ^ 0x20ad);
  const { north, south } = roadHexesBySide(hexes);
  paintRoadGroup(graphics, north, rng, 2);
  paintRoadGroup(graphics, south, rng, 2);
}

/** Field hexes on each side of the front; trench and no-man's-land are excluded. */
export function roadHexesBySide(
  hexes: readonly Hex[],
  boardRows: number = BOARD_ROWS,
): { north: Hex[]; south: Hex[] } {
  const north: Hex[] = [];
  const south: Hex[] = [];
  for (const h of hexes) {
    const side = frontSideOfHex(h, boardRows);
    if (side === "north") {
      north.push(h);
    } else if (side === "south") {
      south.push(h);
    }
  }
  return { north, south };
}

export function frontSideOfHex(h: Hex, boardRows: number = BOARD_ROWS): "north" | "south" | "front" {
  const { row } = axialToOddQOffset(h);
  const front = frontLineRows(boardRows);
  if (row < front.northTrench) {
    return "north";
  }
  if (row > front.southTrench) {
    return "south";
  }
  return "front";
}

function paintRoadGroup(
  graphics: GameObjects.Graphics,
  hexes: readonly Hex[],
  rng: ReturnType<typeof createVisualRng>,
  count: number,
): void {
  if (hexes.length < 2) {
    return;
  }
  graphics.lineStyle(3.5, ROAD, 0.45);
  for (let i = 0; i < count; i += 1) {
    const start = hexes[rng.nextInt(hexes.length)];
    const end = hexes[rng.nextInt(hexes.length)];
    if (start === undefined || end === undefined || (start.q === end.q && start.r === end.r)) {
      continue;
    }
    const a = hexToPixel(start, HEX_SIZE);
    const b = hexToPixel(end, HEX_SIZE);
    graphics.beginPath();
    graphics.moveTo(a.x, a.y);
    graphics.lineTo((a.x + b.x) / 2 + 10, (a.y + b.y) / 2);
    graphics.lineTo(b.x, b.y);
    graphics.strokePath();
  }
}

