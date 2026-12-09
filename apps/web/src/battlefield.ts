import {
  axialToOddQOffset,
  frontLineRows,
  oddQOffsetToAxial,
  territoryBandAt,
  type Hex,
} from "@aces/game-core";
import type { GameObjects } from "phaser";
import { BOARD_COLUMNS, BOARD_ROWS, HEX_SIZE } from "./config";
import {
  boardPixelBounds,
  clipPolygonToRect,
  fringeHexes,
  hexCorners,
  hexToPixel,
  visualTerrainBounds,
  type PixelBounds,
  type PixelPoint,
} from "./hex-layout";
import { COLORS, PRESENTATION } from "./presentation-tuning";
import { createVisualRng, hashVisual, presentationSeed } from "./visual-rng";

export interface BattlefieldDebug {
  grid?: boolean;
  front?: boolean;
  terrain?: boolean;
}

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

export interface BattlefieldBoardSize {
  columns: number;
  rows: number;
}

/**
 * Visual paint categories derived from authoritative {@link territoryBandAt}.
 * Do not invent separate gameplay territory here — use game-core.
 */
export function frontBandForRow(row: number, boardRows: number = BOARD_ROWS): FrontBand {
  const sample = oddQOffsetToAxial(0, row);
  const band = territoryBandAt(sample, boardRows, "allied");
  if (band === "friendly_trenches" || band === "enemy_trenches") {
    return "trench";
  }
  if (band === "no_mans_land") {
    return "noman";
  }
  return "field";
}

export function drawBattlefield(
  terrain: GameObjects.Graphics,
  haze: GameObjects.Graphics,
  hexes: readonly Hex[],
  seed: number,
  debug: BattlefieldDebug | boolean = {},
  textured = false,
  board: BattlefieldBoardSize = { columns: BOARD_COLUMNS, rows: BOARD_ROWS },
  /** The scene painted the terrain itself (terrain-painter); only draw the grid and debug layers. */
  painted = false,
): void {
  const flags: BattlefieldDebug = typeof debug === "boolean" ? { grid: debug } : debug;
  terrain.clear();
  haze.clear();
  const rng = createVisualRng(presentationSeed(seed));
  const playable = boardPixelBounds(hexes, HEX_SIZE);
  const frame = visualTerrainBounds(playable);
  const fringe = fringeHexes(hexes, board.columns, board.rows);
  const front = frontLineRows(board.rows);
  const northY = rowCenterY(front.northTrench);
  const southY = rowCenterY(front.southTrench);

  if (!painted) {
    if (!textured) {
      terrain.fillStyle(FIELD[0] ?? 0x6a734c, 1);
      terrain.fillRect(frame.minX, frame.minY, frame.maxX - frame.minX, frame.maxY - frame.minY);
    }

    paintFieldPatches(terrain, frame, northY, southY, rng);
    paintForestPatches(terrain, frame, northY, southY, rng);
    paintVillages(terrain, hexes, seed);
    paintRoads(terrain, hexes, seed);
    paintNoMansBand(terrain, frame, northY, southY, seed, rng, textured);
    paintTrenchSystem(terrain, frame, northY, "north", seed, rng);
    paintTrenchSystem(terrain, frame, southY, "south", seed, rng);
    paintBarbedWire(terrain, frame, northY, southY, seed);
    paintCraterClusters(terrain, frame, northY, southY, rng);
  }

  if (flags.terrain === true) {
    paintTerrainRegionDebug(terrain, frame, northY, southY);
  }
  if (flags.front === true) {
    paintFrontPathDebug(terrain, frame, northY, southY, seed);
  }

  const stroke = flags.grid === true ? COLORS.hexStrokeDebug : COLORS.hexStroke;
  const strokeWidth = flags.grid === true ? 2 : 1;
  const strokeAlpha = flags.grid === true ? 0.85 : 0.08;
  for (const h of hexes) {
    strokeHex(terrain, h, stroke, strokeWidth, strokeAlpha);
  }
  for (const h of fringe) {
    strokeHex(terrain, h, stroke, strokeWidth, strokeAlpha, playable);
  }

  if (painted) {
    return;
  }
  haze.fillStyle(HAZE, 0.06);
  for (const h of hexes) {
    if (hashVisual(seed, h.q, h.r, 91) % 6 === 0) {
      const center = hexToPixel(h, HEX_SIZE);
      haze.fillCircle(center.x, center.y, HEX_SIZE * 1.35);
    }
  }
}

function rowCenterY(row: number): number {
  return hexToPixel(oddQOffsetToAxial(0, row), HEX_SIZE).y;
}

function paintFieldPatches(
  graphics: GameObjects.Graphics,
  frame: PixelBounds,
  northY: number,
  southY: number,
  rng: ReturnType<typeof createVisualRng>,
): void {
  const count = PRESENTATION.terrain.fieldPatches;
  for (let i = 0; i < count; i += 1) {
    const rearNorth = rng.next() < 0.5;
    const x = frame.minX + rng.next() * (frame.maxX - frame.minX);
    const y = rearNorth
      ? frame.minY + rng.next() * Math.max(40, northY - 36 - frame.minY)
      : southY + 36 + rng.next() * Math.max(40, frame.maxY - (southY + 36));
    const w = 90 + rng.next() * 160;
    const h = 48 + rng.next() * 90;
    const color = FIELD[rng.nextInt(FIELD.length)] ?? FIELD[0];
    graphics.fillStyle(color, 0.55);
    graphics.fillTriangle(x - w * 0.5, y, x + w * 0.15, y - h * 0.45, x + w * 0.55, y + h * 0.2);
    graphics.fillTriangle(
      x - w * 0.4,
      y + h * 0.15,
      x + w * 0.5,
      y - h * 0.1,
      x + w * 0.1,
      y + h * 0.5,
    );
  }
}

function paintForestPatches(
  graphics: GameObjects.Graphics,
  frame: PixelBounds,
  northY: number,
  southY: number,
  rng: ReturnType<typeof createVisualRng>,
): void {
  for (let i = 0; i < PRESENTATION.terrain.forestPatches; i += 1) {
    const rearNorth = rng.next() < 0.5;
    const x = frame.minX + 40 + rng.next() * (frame.maxX - frame.minX - 80);
    const y = rearNorth
      ? frame.minY + 30 + rng.next() * Math.max(20, northY - 50 - frame.minY)
      : southY + 50 + rng.next() * Math.max(20, frame.maxY - southY - 80);
    const nearFront = rearNorth ? y > northY - 90 : y < southY + 90;
    graphics.fillStyle(FOREST, nearFront ? 0.28 : 0.5);
    const count = nearFront ? 6 : 12;
    for (let d = 0; d < count; d += 1) {
      graphics.fillCircle(
        x + (rng.next() - 0.5) * 70,
        y + (rng.next() - 0.5) * 42,
        nearFront ? 3 + rng.next() * 5 : 5 + rng.next() * 8,
      );
    }
  }
}

function paintVillages(graphics: GameObjects.Graphics, hexes: readonly Hex[], seed: number): void {
  for (const h of hexes) {
    if (!isVillageHex(h, seed)) {
      continue;
    }
    const { row } = axialToOddQOffset(h);
    const front = frontLineRows(BOARD_ROWS);
    const ruined = row >= front.northTrench - 2 && row <= front.southTrench + 2;
    paintVillage(graphics, h, ruined);
  }
}

export function trenchPolyline(
  frame: PixelBounds,
  baseY: number,
  seed: number,
  salt: number,
): PixelPoint[] {
  const points: PixelPoint[] = [];
  for (let x = frame.minX; x <= frame.maxX; x += 36) {
    points.push({ x, y: windingY(x, baseY, seed, salt) });
  }
  return points;
}

/** Closed band between the two winding trench belts (north left-to-right, south right-to-left). */
export function noMansLandPolygon(
  frame: PixelBounds,
  northY: number,
  southY: number,
  seed: number,
): PixelPoint[] {
  const north = trenchPolyline(frame, northY, seed, 0.2);
  const south = [...trenchPolyline(frame, southY, seed, 2.2)].reverse();
  return [...north, ...south];
}

/** Modest WebGL-safe size; stretched to the world band with `setDisplaySize`. */
export const NML_OVERLAY_TEXTURE = { width: 2048, height: 320 } as const;

function smoothstep(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/**
 * How far the bombardment wash reaches behind a trench at `x`.
 * Depth varies along the front so the rear edge is ragged, not a second parallel line.
 */
export function nmlOvershootAt(x: number, seed: number, salt: number, base: number): number {
  if (base <= 0) {
    return 0;
  }
  const t = x * 0.0074 + (seed % 89) * 0.017 + salt;
  const wave = 0.5 + 0.35 * Math.sin(t) + 0.2 * Math.sin(t * 2.15 + 0.7);
  const burst = Math.pow(Math.max(0, Math.sin(t * 1.35 + salt * 2)), 4);
  return base * (0.3 + 0.5 * wave + 0.55 * burst);
}

/**
 * Soft bombardment wash. Opaque between the belts; fades irregularly *behind*
 * each trench so shelling is not clipped to no-man's-land.
 */
export function nmlMaskAlpha(
  y: number,
  north: number,
  south: number,
  overshootNorth = 0,
  overshootSouth = 0,
): number {
  const y0 = Math.min(north, south);
  const y1 = Math.max(north, south);
  const outer0 = y0 - Math.max(0, overshootNorth);
  const outer1 = y1 + Math.max(0, overshootSouth);
  if (y < outer0 || y > outer1) {
    return 0;
  }
  if (y >= y0 && y <= y1) {
    return 1;
  }
  if (y < y0) {
    return smoothstep((y - outer0) / Math.max(1, y0 - outer0));
  }
  return smoothstep((outer1 - y) / Math.max(1, outer1 - y1));
}

function fillClosedPolygon(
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
    const point = points[i];
    if (point !== undefined) {
      graphics.lineTo(point.x, point.y);
    }
  }
  graphics.closePath();
  graphics.fillPath();
}

export interface NoMansLandWorld {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  northY: number;
  southY: number;
  seed: number;
}

/** Tile aerial/mud as a wash; strongest in no-man's-land, fading raggedly behind the belts. */
export function paintNoMansLandOverlay(
  ctx: CanvasRenderingContext2D,
  size: { width: number; height: number },
  world: NoMansLandWorld,
  mud?: CanvasImageSource,
  photo?: CanvasImageSource,
): void {
  const { width, height } = size;
  ctx.clearRect(0, 0, width, height);
  if (mud !== undefined) {
    tileAlongX(ctx, mud, width, height);
  } else {
    ctx.fillStyle = "#5a5344";
    ctx.fillRect(0, 0, width, height);
  }
  if (photo !== undefined) {
    ctx.save();
    ctx.globalAlpha = 0.55;
    tileAlongX(ctx, photo, width, height, 0);
    ctx.globalAlpha = 0.4;
    tileAlongX(ctx, photo, width, height, 0.5);
    ctx.restore();
  }

  const worldW = Math.max(1, world.maxX - world.minX);
  const worldH = Math.max(1, world.maxY - world.minY);
  const overshootBase = PRESENTATION.terrain.nmlOvershoot * (height / worldH);
  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  for (let px = 0; px < width; px += 1) {
    const wx = world.minX + ((px + 0.5) / width) * worldW;
    const northTex = ((windingY(wx, world.northY, world.seed, 0.2) - world.minY) / worldH) * height;
    const southTex = ((windingY(wx, world.southY, world.seed, 2.2) - world.minY) / worldH) * height;
    const overN = nmlOvershootAt(wx, world.seed, 4.1, overshootBase);
    const overS = nmlOvershootAt(wx, world.seed, 7.8, overshootBase);
    for (let py = 0; py < height; py += 1) {
      const alpha = nmlMaskAlpha(py + 0.5, northTex, southTex, overN, overS);
      const i = (py * width + px) * 4 + 3;
      data[i] = Math.round((data[i] ?? 0) * alpha);
    }
  }
  ctx.putImageData(image, 0, 0);
}

function tileAlongX(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  width: number,
  height: number,
  startFrac = 0,
): void {
  const iw = Math.max(1, Number("width" in image ? image.width : 512));
  const ih = Math.max(1, Number("height" in image ? image.height : 512));
  const scale = height / ih;
  const tw = Math.max(1, iw * scale);
  for (let x = -tw * startFrac; x < width; x += tw) {
    ctx.drawImage(image, x, 0, tw, height);
  }
}

function paintTerrainRegionDebug(
  graphics: GameObjects.Graphics,
  frame: PixelBounds,
  northY: number,
  southY: number,
): void {
  graphics.fillStyle(0x3a6a4a, 0.18);
  graphics.fillRect(frame.minX, frame.minY, frame.maxX - frame.minX, northY - 16 - frame.minY);
  graphics.fillStyle(0x8a5a28, 0.22);
  graphics.fillRect(frame.minX, northY - 16, frame.maxX - frame.minX, 32);
  graphics.fillStyle(0x5a5344, 0.28);
  graphics.fillRect(frame.minX, northY + 16, frame.maxX - frame.minX, southY - northY - 32);
  graphics.fillStyle(0x8a5a28, 0.22);
  graphics.fillRect(frame.minX, southY - 16, frame.maxX - frame.minX, 32);
  graphics.fillStyle(0x3a6a4a, 0.18);
  graphics.fillRect(frame.minX, southY + 16, frame.maxX - frame.minX, frame.maxY - (southY + 16));
}

function paintFrontPathDebug(
  graphics: GameObjects.Graphics,
  frame: PixelBounds,
  northY: number,
  southY: number,
  seed: number,
): void {
  strokePolyline(graphics, trenchPolyline(frame, northY, seed, 0.2), 0xffe08a, 2.4, 0.95);
  strokePolyline(graphics, trenchPolyline(frame, southY, seed, 2.2), 0x9ad4ff, 2.4, 0.95);
}

function windingY(x: number, baseY: number, seed: number, salt: number): number {
  const wander = PRESENTATION.terrain.trenchWander;
  const t = x * 0.012 + (seed % 97) * 0.01 + salt;
  return baseY + Math.sin(t) * wander + Math.sin(t * 2.4 + salt) * wander * 0.35;
}

function paintNoMansBand(
  graphics: GameObjects.Graphics,
  frame: PixelBounds,
  northY: number,
  southY: number,
  seed: number,
  rng: ReturnType<typeof createVisualRng>,
  textured: boolean,
): void {
  fillClosedPolygon(
    graphics,
    noMansLandPolygon(frame, northY, southY, seed),
    NOMAN,
    textured ? 0.18 : 0.5,
  );
  graphics.fillStyle(CRATER, 0.45);
  const overshoot = PRESENTATION.terrain.nmlOvershoot;
  for (let i = 0; i < 40; i += 1) {
    const x = frame.minX + rng.next() * (frame.maxX - frame.minX);
    const behind = (rng.next() - 0.5) * 2;
    const y =
      behind < 0
        ? windingY(x, northY, seed, 0.2) - rng.next() * overshoot
        : windingY(x, southY, seed, 2.2) + rng.next() * overshoot;
    const onFront = rng.next() < 0.55;
    const cy = onFront
      ? windingY(x, (northY + southY) / 2, seed, rng.next()) + (rng.next() - 0.5) * 22
      : y;
    graphics.fillCircle(x, cy, 3 + rng.next() * 9);
  }
}

function paintTrenchSystem(
  graphics: GameObjects.Graphics,
  frame: PixelBounds,
  baseY: number,
  side: "north" | "south",
  seed: number,
  rng: ReturnType<typeof createVisualRng>,
): void {
  const homeward = trenchHomewardY(side);
  const enemyward = gunTowardEnemy(side);
  const points = trenchPolyline(frame, baseY, seed, side === "north" ? 0.2 : 2.2);
  strokePolyline(graphics, points, TRENCH_SCAR, 7, 0.85);
  strokePolyline(graphics, points, TRENCH, 3.2, 0.95);
  for (let i = 2; i < points.length - 2; i += 3) {
    const p = points[i];
    if (p === undefined) {
      continue;
    }
    graphics.lineStyle(2.4, TRENCH_SCAR, 0.75);
    graphics.beginPath();
    graphics.moveTo(p.x, p.y);
    graphics.lineTo(p.x, p.y + homeward * (34 + rng.next() * 22));
    graphics.strokePath();
    paintGun(graphics, p.x + 10, p.y, enemyward);
  }
}

function paintGun(graphics: GameObjects.Graphics, x: number, y: number, towardY: number): void {
  const home = -towardY;
  graphics.fillStyle(TRENCH_SCAR, 0.8);
  graphics.fillCircle(x, y + home * 3, 3.6);
  graphics.lineStyle(2.6, 0x2a2620, 0.92);
  graphics.beginPath();
  graphics.moveTo(x, y + home * 2);
  graphics.lineTo(x, y + towardY * 11);
  graphics.strokePath();
}

function paintBarbedWire(
  graphics: GameObjects.Graphics,
  frame: PixelBounds,
  northY: number,
  southY: number,
  seed: number,
): void {
  graphics.lineStyle(1.2, 0x3a342c, PRESENTATION.terrain.wireOpacity);
  for (const base of [northY + 14, southY - 14]) {
    graphics.beginPath();
    const startY = windingY(frame.minX, base, seed, 3.3);
    graphics.moveTo(frame.minX, startY);
    for (let x = frame.minX + 18; x <= frame.maxX; x += 18) {
      const y = windingY(x, base, seed, 3.3) + ((x / 18) % 2 === 0 ? 3 : -3);
      graphics.lineTo(x, y);
    }
    graphics.strokePath();
  }
}

function paintCraterClusters(
  graphics: GameObjects.Graphics,
  frame: PixelBounds,
  northY: number,
  southY: number,
  rng: ReturnType<typeof createVisualRng>,
): void {
  const mid = (northY + southY) / 2;
  const span = southY - northY + PRESENTATION.terrain.nmlOvershoot * 1.8;
  for (let c = 0; c < PRESENTATION.terrain.craterClusters; c += 1) {
    const x = frame.minX + 40 + rng.next() * (frame.maxX - frame.minX - 80);
    const y = mid + (rng.next() - 0.5) * span;
    const n = 4 + rng.nextInt(6);
    for (let i = 0; i < n; i += 1) {
      graphics.fillStyle(CRATER, 0.35 + rng.next() * 0.4);
      graphics.fillCircle(
        x + (rng.next() - 0.5) * 46,
        y + (rng.next() - 0.5) * 28,
        4 + rng.next() * 11,
      );
    }
  }
}

function strokePolyline(
  graphics: GameObjects.Graphics,
  points: readonly PixelPoint[],
  color: number,
  width: number,
  alpha: number,
): void {
  const first = points[0];
  if (first === undefined || points.length < 2) {
    return;
  }
  graphics.lineStyle(width, color, alpha);
  graphics.beginPath();
  graphics.moveTo(first.x, first.y);
  for (let i = 1; i < points.length; i += 1) {
    const point = points[i];
    if (point !== undefined) {
      graphics.lineTo(point.x, point.y);
    }
  }
  graphics.strokePath();
}

function paintVillage(graphics: GameObjects.Graphics, h: Hex, ruined: boolean): void {
  const center = hexToPixel(h, HEX_SIZE);
  graphics.fillStyle(ruined ? 0x5a4c40 : VILLAGE, ruined ? 0.55 : 0.9);
  graphics.fillRect(center.x - 8, center.y - 5, 7, 6);
  graphics.fillRect(center.x + 1, center.y - 3, 8, 5);
  graphics.fillStyle(ruined ? CRATER : 0x8a7860, 0.8);
  graphics.fillRect(center.x - 4, center.y + 4, 10, 4);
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

function paintRoads(graphics: GameObjects.Graphics, hexes: readonly Hex[], seed: number): void {
  const rng = createVisualRng(seed ^ 0x20ad);
  graphics.lineStyle(3.5, ROAD, 0.5);
  for (const road of planSupplyRoads(hexes, BOARD_ROWS, seed)) {
    const points = road.waypoints.map((h) => hexToPixel(h, HEX_SIZE));
    const first = points[0];
    const last = points[points.length - 1];
    if (first === undefined || last === undefined || points.length < 2) {
      continue;
    }
    graphics.beginPath();
    graphics.moveTo(first.x, first.y);
    for (let i = 1; i < points.length; i += 1) {
      const point = points[i];
      if (point === undefined) {
        continue;
      }
      const prev = points[i - 1] ?? point;
      const bend = (rng.next() - 0.5) * 16;
      graphics.lineTo((prev.x + point.x) / 2 + bend, (prev.y + point.y) / 2);
      graphics.lineTo(point.x, point.y);
    }
    graphics.strokePath();
  }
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

export function frontSideOfHex(
  h: Hex,
  boardRows: number = BOARD_ROWS,
): "north" | "south" | "front" {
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

/** North trench faces south (+Y); south trench faces north (−Y). */
export function gunTowardEnemy(side: "north" | "south"): number {
  return side === "north" ? 1 : -1;
}

export function trenchHomewardY(side: "north" | "south"): number {
  return -gunTowardEnemy(side);
}

export function isVillageHex(h: Hex, seed: number, boardRows: number = BOARD_ROWS): boolean {
  const { row } = axialToOddQOffset(h);
  if (frontBandForRow(row, boardRows) !== "field") {
    return false;
  }
  return hashVisual(seed, h.q, h.r, 17) % 31 === 0;
}

export interface SupplyRoad {
  waypoints: Hex[];
}

export function planSupplyRoads(
  hexes: readonly Hex[],
  boardRows: number = BOARD_ROWS,
  seed: number = 1,
): SupplyRoad[] {
  const { north, south } = roadHexesBySide(hexes, boardRows);
  const front = frontLineRows(boardRows);
  return [
    ...roadsOnSide(south, "south", front.southTrench, seed),
    ...roadsOnSide(north, "north", front.northTrench, seed),
  ];
}

function roadsOnSide(
  hexes: readonly Hex[],
  side: "north" | "south",
  trenchRow: number,
  seed: number,
): SupplyRoad[] {
  if (hexes.length < 2) {
    return [];
  }
  const villages = hexes.filter((h) => isVillageHex(h, seed));
  const roads: SupplyRoad[] = [];
  for (const frac of [0.28, 0.72]) {
    const road = roadInBand(hexes, villages, side, trenchRow, frac);
    if (road !== undefined) {
      roads.push(road);
    }
  }
  return roads;
}

function roadInBand(
  hexes: readonly Hex[],
  villages: readonly Hex[],
  side: "north" | "south",
  trenchRow: number,
  frac: number,
): SupplyRoad | undefined {
  const cols = hexes.map((h) => axialToOddQOffset(h).col);
  const minCol = Math.min(...cols);
  const maxCol = Math.max(...cols);
  const targetCol = minCol + (maxCol - minCol) * frac;
  const band = hexes.filter((h) => Math.abs(axialToOddQOffset(h).col - targetCol) <= 4);
  const pool = band.length >= 2 ? band : [...hexes];
  const rear = pickByRow(pool, side === "south" ? "max" : "min");
  const front = pickClosestToTrench(pool, trenchRow);
  if (rear === undefined || front === undefined || (rear.q === front.q && rear.r === front.r)) {
    return undefined;
  }
  const village = nearestIn(
    villages.filter((h) => poolIncludes(pool, h)),
    rear,
  );
  const waypoints: Hex[] = [rear];
  if (village !== undefined && !sameHex(village, rear) && !sameHex(village, front)) {
    waypoints.push(village);
  }
  if (!sameHex(front, waypoints[waypoints.length - 1] ?? front)) {
    waypoints.push(front);
  }
  return waypoints.length >= 2 ? { waypoints } : undefined;
}

function pickClosestToTrench(hexes: readonly Hex[], trenchRow: number): Hex | undefined {
  let best: Hex | undefined;
  let bestDist = Infinity;
  for (const h of hexes) {
    const dist = Math.abs(axialToOddQOffset(h).row - trenchRow);
    if (dist < bestDist) {
      best = h;
      bestDist = dist;
    }
  }
  return best;
}

function pickByRow(hexes: readonly Hex[], mode: "min" | "max"): Hex | undefined {
  let best: Hex | undefined;
  let bestRow = mode === "min" ? Infinity : -Infinity;
  for (const h of hexes) {
    const row = axialToOddQOffset(h).row;
    if (mode === "min" ? row < bestRow : row > bestRow) {
      best = h;
      bestRow = row;
    }
  }
  return best;
}

function nearestIn(hexes: readonly Hex[], origin: Hex): Hex | undefined {
  let best: Hex | undefined;
  let bestDist = Infinity;
  for (const h of hexes) {
    const dist = Math.abs(h.q - origin.q) + Math.abs(h.r - origin.r);
    if (dist < bestDist) {
      best = h;
      bestDist = dist;
    }
  }
  return best;
}

function poolIncludes(pool: readonly Hex[], h: Hex): boolean {
  return pool.some((entry) => sameHex(entry, h));
}

function sameHex(a: Hex, b: Hex): boolean {
  return a.q === b.q && a.r === b.r;
}
