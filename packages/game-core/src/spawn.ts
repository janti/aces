import type { AircraftDraft, Side } from "./battle";
import { axialToOddQOffset, battleBoardHexes, isOnBattleBoard } from "./board";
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
  /** Odd-q cells kept empty along the board edge. */
  edgeMargin: 2,
  /** Exact hex distance between members of an `adjacent` force. */
  adjacentDistance: 1,
  /** Empty hexes between members of a `pair` flight. */
  pairGap: 1,
  defaultAltitude: 2,
  defaultEnergy: 2,
  maxAttempts: 120,
} as const;

export type SpawnLayout = "scatter" | "adjacent" | "pair";

export interface SpawnMember {
  id: string;
  side: Side;
  typeId: string;
  altitude?: number;
  energy?: number;
  ammo?: number;
}

export interface SpawnForce {
  layout: SpawnLayout;
  members: readonly SpawnMember[];
}

export type SpawnTuning = typeof SPAWN_TUNING;

interface ForcePlacement {
  hexes: Hex[];
  reserved: Hex[];
  heading: Direction | undefined;
}

/**
 * Places forces onto a board. `scatter` picks any free hex.
 * `adjacent` keeps successive members exactly `adjacentDistance` apart.
 * `pair` is a flight: shared heading, one empty hex between members,
 * offset to the side so they fly as a pair. Same rng sequence yields
 * the same hexes and headings.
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
      const heading = placement.heading ?? randomHeading(rng);
      placed.push({
        id: member.id,
        side: member.side,
        typeId: member.typeId,
        hex: hexPos,
        heading,
        altitude: member.altitude ?? tuning.defaultAltitude,
        energy: member.energy ?? tuning.defaultEnergy,
        ...(member.ammo !== undefined ? { ammo: member.ammo } : {}),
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
  if (force.layout === "scatter") {
    const hexes: Hex[] = [];
    let taken = [...occupied];
    for (let index = 0; index < force.members.length; index += 1) {
      const hexPos = pickFreeHex(columns, rows, taken, rng, tuning);
      hexes.push(hexPos);
      taken = [...taken, hexPos];
    }
    return { hexes, reserved: hexes, heading: undefined };
  }

  if (force.layout === "pair") {
    for (let attempt = 0; attempt < tuning.maxAttempts; attempt += 1) {
      const flight = tryPairFlight(columns, rows, force.members.length, occupied, rng, tuning);
      if (flight !== undefined) {
        return flight;
      }
    }
    throw new Error("Failed to place a pair flight");
  }

  for (let attempt = 0; attempt < tuning.maxAttempts; attempt += 1) {
    const cluster = tryAdjacentCluster(columns, rows, force.members.length, occupied, rng, tuning);
    if (cluster !== undefined) {
      return { hexes: cluster, reserved: cluster, heading: undefined };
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
): ForcePlacement | undefined {
  const heading = randomHeading(rng);
  if (count <= 0) {
    return { hexes: [], reserved: [], heading };
  }

  const reverse = rotateDirection(heading, 3);
  const laterals = DIRECTIONS.filter((direction) => direction !== heading && direction !== reverse);
  const offset = pick(laterals, rng);
  if (offset === undefined) {
    return undefined;
  }

  const lead = pick(freeHexes(columns, rows, occupied, tuning), rng);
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
    if (needed.some((hexPos) => !isOpen(hexPos, [...occupied, ...reserved], columns, rows, tuning))) {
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
): Hex[] | undefined {
  const cluster: Hex[] = [];
  const taken = [...occupied];
  for (let index = 0; index < count; index += 1) {
    const previous = cluster[index - 1];
    const candidates =
      previous === undefined
        ? freeHexes(columns, rows, taken, tuning)
        : freeHexes(columns, rows, taken, tuning).filter(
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
): Hex {
  const hexPos = pick(freeHexes(columns, rows, occupied, tuning), rng);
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
): boolean {
  if (!isInsideMargin(h, columns, rows, tuning.edgeMargin)) {
    return false;
  }
  return occupied.every((taken) => !hexEquals(taken, h));
}

function freeHexes(
  columns: number,
  rows: number,
  occupied: readonly Hex[],
  tuning: SpawnTuning,
): Hex[] {
  return battleBoardHexes(columns, rows).filter((hexPos) => isOpen(hexPos, occupied, columns, rows, tuning));
}

function isInsideMargin(h: Hex, columns: number, rows: number, margin: number): boolean {
  if (!isOnBattleBoard(h, columns, rows)) {
    return false;
  }
  if (margin <= 0) {
    return true;
  }
  const { col, row } = axialToOddQOffset(h);
  return col >= margin && col < columns - margin && row >= margin && row < rows - margin;
}

function randomHeading(rng: SeededRng): Direction {
  return DIRECTIONS[rng.nextInt(DIRECTIONS.length)] ?? 0;
}

function pick<T>(items: readonly T[], rng: SeededRng): T | undefined {
  if (items.length === 0) {
    return undefined;
  }
  return items[rng.nextInt(items.length)];
}
