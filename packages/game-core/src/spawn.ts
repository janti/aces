import type { AircraftDraft, Side } from "./battle";
import { axialToOddQOffset, battleBoardHexes, frontLineRows, isOnBattleBoard } from "./board";
import {
  DIRECTIONS,
  getNeighbor,
  hexDistance,
  hexEquals,
  rotateDirection,
  type Direction,
  type Hex,
} from "./hex";
import type { SeededRng } from "./rng";

/**
 * Starting-position policy. Keep this the single place to tighten
 * spawn later (facing, altitude bands, formations, edge safety).
 */
export const SPAWN_TUNING = {
  /** Odd-q cells kept empty along the north/south rim. */
  edgeMargin: 2,
  /**
   * Inner column count used for spawn. Extra board width beyond this
   * becomes empty flanks so a wider map does not shove aircraft to the rim.
   */
  baseColumns: 12,
  /** Exact hex distance between members of an `adjacent` force. */
  adjacentDistance: 1,
  /** Empty hexes between members of a `pair` flight. */
  pairGap: 1,
  defaultAltitude: 2,
  defaultEnergy: 2,
  maxAttempts: 120,
  /** Allied faces north or a north diagonal. */
  alliedHeadings: [0, 1, 5] as const,
  /** Central faces south or a south diagonal. */
  centralHeadings: [2, 3, 4] as const,
} as const;

export type SpawnLayout = "scatter" | "adjacent" | "pair";

export interface SpawnMember {
  id: string;
  side: Side;
  typeId: string;
  altitude?: number;
  energy?: number;
  ammo?: number;
  rearAmmo?: number;
}

export interface SpawnForce {
  layout: SpawnLayout;
  members: readonly SpawnMember[];
}

export type SpawnTuning = typeof SPAWN_TUNING;

/** Column inset: original 12-wide margin, plus unused flanks on a wider board. */
export function spawnColumnMargin(columns: number, tuning: SpawnTuning = SPAWN_TUNING): number {
  const extra = Math.max(0, Math.floor((columns - tuning.baseColumns) / 2));
  return tuning.edgeMargin + extra;
}

interface ForcePlacement {
  hexes: Hex[];
  reserved: Hex[];
  heading: Direction | undefined;
}

/**
 * Places forces onto a board. Allied spawn south of the front facing north;
 * Central spawn north of the front facing south. `scatter` picks a free hex
 * on that side. `adjacent` keeps successive members exactly `adjacentDistance`
 * apart. `pair` is a flight: shared heading, one empty hex between members,
 * offset to the side. Same rng sequence yields the same hexes and headings.
 */
export function spawnForces(
  columns: number,
  rows: number,
  forces: readonly SpawnForce[],
  rng: SeededRng,
  tuning: SpawnTuning = SPAWN_TUNING,
): AircraftDraft[] {
  const occupied: Hex[] = [];
  const placed: AircraftDraft[] = [];
  for (const force of forces) {
    const placement = placeForce(columns, rows, force, occupied, rng, tuning);
    occupied.push(...placement.reserved);
    for (const [index, member] of force.members.entries()) {
      const hexPos = placement.hexes[index];
      if (hexPos === undefined) {
        throw new Error(`Failed to place ${member.id}`);
      }
      const heading = placement.heading ?? headingForSide(member.side, rng, tuning);
      placed.push({
        id: member.id,
        side: member.side,
        typeId: member.typeId,
        hex: hexPos,
        heading,
        altitude: member.altitude ?? tuning.defaultAltitude,
        energy: member.energy ?? tuning.defaultEnergy,
        ...(member.ammo !== undefined ? { ammo: member.ammo } : {}),
        ...(member.rearAmmo !== undefined ? { rearAmmo: member.rearAmmo } : {}),
      });
    }
  }
  return placed;
}

function placeForce(
  columns: number,
  rows: number,
  force: SpawnForce,
  occupied: readonly Hex[],
  rng: SeededRng,
  tuning: SpawnTuning,
): ForcePlacement {
  const side = force.members[0]?.side ?? "allied";
  if (force.layout === "scatter") {
    const hexes: Hex[] = [];
    let taken = [...occupied];
    for (const member of force.members) {
      const hexPos = pickFreeHex(columns, rows, taken, rng, tuning, member.side);
      hexes.push(hexPos);
      taken = [...taken, hexPos];
    }
    return { hexes, reserved: hexes, heading: undefined };
  }

  if (force.layout === "pair") {
    for (let attempt = 0; attempt < tuning.maxAttempts; attempt += 1) {
      const flight = tryPairFlight(columns, rows, force.members.length, occupied, rng, tuning, side);
      if (flight !== undefined) {
        return flight;
      }
    }
    throw new Error("Failed to place a pair flight");
  }

  for (let attempt = 0; attempt < tuning.maxAttempts; attempt += 1) {
    const cluster = tryAdjacentCluster(columns, rows, force.members.length, occupied, rng, tuning, side);
    if (cluster !== undefined) {
      return { hexes: cluster, reserved: cluster, heading: headingForSide(side, rng, tuning) };
    }
  }
  throw new Error("Failed to place an adjacent flight");
}

function tryPairFlight(
  columns: number,
  rows: number,
  count: number,
  occupied: readonly Hex[],
  rng: SeededRng,
  tuning: SpawnTuning,
  side: Side,
): ForcePlacement | undefined {
  const heading = headingForSide(side, rng, tuning);
  if (count <= 0) {
    return { hexes: [], reserved: [], heading };
  }

  const reverse = rotateDirection(heading, 3);
  const laterals = DIRECTIONS.filter((direction) => direction !== heading && direction !== reverse);
  const offset = pick(laterals, rng);
  if (offset === undefined) {
    return undefined;
  }

  const lead = pick(freeHexes(columns, rows, occupied, tuning, side), rng);
  if (lead === undefined) {
    return undefined;
  }

  const hexes: Hex[] = [lead];
  const reserved: Hex[] = [lead];
  let current = lead;
  for (let index = 1; index < count; index += 1) {
    const gaps: Hex[] = [];
    let cursor = current;
    for (let step = 0; step < tuning.pairGap; step += 1) {
      cursor = getNeighbor(cursor, offset);
      gaps.push(cursor);
    }
    const wing = getNeighbor(cursor, offset);
    const needed = [...gaps, wing];
    if (needed.some((hexPos) => !isOpen(hexPos, [...occupied, ...reserved], columns, rows, tuning, side))) {
      return undefined;
    }
    hexes.push(wing);
    reserved.push(...gaps, wing);
    current = wing;
  }
  return { hexes, reserved, heading };
}

function tryAdjacentCluster(
  columns: number,
  rows: number,
  count: number,
  occupied: readonly Hex[],
  rng: SeededRng,
  tuning: SpawnTuning,
  side: Side,
): Hex[] | undefined {
  const cluster: Hex[] = [];
  const taken = [...occupied];
  for (let index = 0; index < count; index += 1) {
    const previous = cluster[index - 1];
    const candidates =
      previous === undefined
        ? freeHexes(columns, rows, taken, tuning, side)
        : freeHexes(columns, rows, taken, tuning, side).filter(
            (hexPos) => hexDistance(hexPos, previous) === tuning.adjacentDistance,
          );
    const next = pick(candidates, rng);
    if (next === undefined) {
      return undefined;
    }
    cluster.push(next);
    taken.push(next);
  }
  return cluster;
}

function pickFreeHex(
  columns: number,
  rows: number,
  occupied: readonly Hex[],
  rng: SeededRng,
  tuning: SpawnTuning,
  side: Side,
): Hex {
  const hexPos = pick(freeHexes(columns, rows, occupied, tuning, side), rng);
  if (hexPos === undefined) {
    throw new Error("No free hex remains on the board");
  }
  return hexPos;
}

function isOpen(
  h: Hex,
  occupied: readonly Hex[],
  columns: number,
  rows: number,
  tuning: SpawnTuning,
  side: Side,
): boolean {
  if (!isInsideMargin(h, columns, rows, tuning)) {
    return false;
  }
  if (!isOnOwnSideOfFront(h, side, rows)) {
    return false;
  }
  return occupied.every((taken) => !hexEquals(taken, h));
}

function freeHexes(
  columns: number,
  rows: number,
  occupied: readonly Hex[],
  tuning: SpawnTuning,
  side: Side,
): Hex[] {
  return battleBoardHexes(columns, rows).filter((hexPos) => isOpen(hexPos, occupied, columns, rows, tuning, side));
}

function isInsideMargin(h: Hex, columns: number, rows: number, tuning: SpawnTuning): boolean {
  if (!isOnBattleBoard(h, columns, rows)) {
    return false;
  }
  const rowMargin = tuning.edgeMargin;
  const colMargin = spawnColumnMargin(columns, tuning);
  const { col, row } = axialToOddQOffset(h);
  return (
    col >= colMargin &&
    col < columns - colMargin &&
    row >= rowMargin &&
    row < rows - rowMargin
  );
}

function isOnOwnSideOfFront(h: Hex, side: Side, boardRows: number): boolean {
  const { row } = axialToOddQOffset(h);
  const front = frontLineRows(boardRows);
  if (side === "allied") {
    return row > front.southTrench;
  }
  return row < front.northTrench;
}

function headingForSide(side: Side, rng: SeededRng, tuning: SpawnTuning): Direction {
  const options = side === "allied" ? tuning.alliedHeadings : tuning.centralHeadings;
  return pick(options, rng) ?? (side === "allied" ? 0 : 3);
}

function pick<T>(items: readonly T[], rng: SeededRng): T | undefined {
  if (items.length === 0) {
    return undefined;
  }
  return items[rng.nextInt(items.length)];
}
