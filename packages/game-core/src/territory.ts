import type { Side } from "./battle";
import {
  axialToOddQOffset,
  battleBoardHexes,
  frontLineRows,
  isOnBattleBoard,
  oddQOffsetToAxial,
} from "./board";
import { hexEquals, type Hex } from "./hex";
import type { MissionAreaDefinition } from "./mission";

/**
 * Milestone 1 prototype dogfight board (presentation default).
 * Operational escort missions use {@link OPERATIONAL_BOARD}.
 */
export const PROTOTYPE_BOARD = {
  columns: 28,
  rows: 16,
} as const;

/** Suggested Milestone 2 operational map (~20×30). Configurable per mission. */
export const OPERATIONAL_BOARD = {
  columns: 20,
  rows: 30,
} as const;

export interface BoardSize {
  readonly columns: number;
  readonly rows: number;
}

/**
 * Five front-to-rear bands on the Western Front board.
 * Convention (allied friendly south, central enemy north — matches spawn):
 * south rear → south trench → NML → north trench → north rear.
 */
export type TerritoryBand =
  | "friendly_rear"
  | "friendly_trenches"
  | "no_mans_land"
  | "enemy_trenches"
  | "enemy_rear";

export const TERRITORY_BANDS: readonly TerritoryBand[] = [
  "friendly_rear",
  "friendly_trenches",
  "no_mans_land",
  "enemy_trenches",
  "enemy_rear",
];

/** Coarse tactical ownership used by mission/combat systems. */
export type TacticalTerritory = "friendly" | "no_mans_land" | "enemy";

export const TACTICAL_TERRITORIES: readonly TacticalTerritory[] = [
  "friendly",
  "no_mans_land",
  "enemy",
];

export interface OperationalMapDefinition {
  readonly id: string;
  readonly columns: number;
  readonly rows: number;
  /** Side that owns the south rear / extraction by board convention. */
  readonly friendlySide: Side;
  readonly reconTarget: MissionAreaDefinition;
  readonly extraction: MissionAreaDefinition;
}

export interface TerritoryIndex {
  readonly columns: number;
  readonly rows: number;
  readonly friendlySide: Side;
  readonly bands: Readonly<Record<TerritoryBand, readonly Hex[]>>;
  readonly friendly: readonly Hex[];
  readonly noMansLand: readonly Hex[];
  readonly enemy: readonly Hex[];
  readonly reconTarget: readonly Hex[];
  readonly extraction: readonly Hex[];
}

export function territoryBandAt(
  h: Hex,
  rows: number,
  friendlySide: Side = "allied",
): TerritoryBand | undefined {
  const { row } = axialToOddQOffset(h);
  if (!Number.isInteger(row)) {
    return undefined;
  }
  const front = frontLineRows(rows);
  let band: TerritoryBand;
  if (row < front.northTrench) {
    band = "enemy_rear";
  } else if (row === front.northTrench) {
    band = "enemy_trenches";
  } else if (row === front.noManNorth || row === front.noManSouth) {
    band = "no_mans_land";
  } else if (row === front.southTrench) {
    band = "friendly_trenches";
  } else if (row > front.southTrench) {
    band = "friendly_rear";
  } else {
    return undefined;
  }
  return friendlySide === "allied" ? band : flipBand(band);
}

export function tacticalTerritoryAt(
  h: Hex,
  rows: number,
  friendlySide: Side = "allied",
): TacticalTerritory | undefined {
  const band = territoryBandAt(h, rows, friendlySide);
  if (band === undefined) {
    return undefined;
  }
  return bandToTactical(band);
}

export function isInFriendlyTerritory(
  h: Hex,
  rows: number,
  friendlySide: Side = "allied",
): boolean {
  return tacticalTerritoryAt(h, rows, friendlySide) === "friendly";
}

export function isInEnemyTerritory(
  h: Hex,
  rows: number,
  friendlySide: Side = "allied",
): boolean {
  return tacticalTerritoryAt(h, rows, friendlySide) === "enemy";
}

export function isInNoMansLand(
  h: Hex,
  rows: number,
  friendlySide: Side = "allied",
): boolean {
  return tacticalTerritoryAt(h, rows, friendlySide) === "no_mans_land";
}

export function buildTerritoryIndex(
  columns: number,
  rows: number,
  friendlySide: Side = "allied",
  special?: {
    readonly reconTarget?: readonly Hex[];
    readonly extraction?: readonly Hex[];
  },
): TerritoryIndex {
  const bands: Record<TerritoryBand, Hex[]> = {
    friendly_rear: [],
    friendly_trenches: [],
    no_mans_land: [],
    enemy_trenches: [],
    enemy_rear: [],
  };
  for (const h of battleBoardHexes(columns, rows)) {
    const band = territoryBandAt(h, rows, friendlySide);
    if (band !== undefined) {
      bands[band].push(h);
    }
  }
  const friendly = [...bands.friendly_rear, ...bands.friendly_trenches];
  const enemy = [...bands.enemy_rear, ...bands.enemy_trenches];
  return {
    columns,
    rows,
    friendlySide,
    bands,
    friendly,
    noMansLand: bands.no_mans_land,
    enemy,
    reconTarget: special?.reconTarget ?? [],
    extraction: special?.extraction ?? [],
  };
}

/**
 * Default September 1917 escort operational map:
 * extraction in friendly rear center, recon target in enemy rear center.
 */
export function createDefaultOperationalMap(
  size: BoardSize = OPERATIONAL_BOARD,
  friendlySide: Side = "allied",
  id = "western-front-sep-1917",
): OperationalMapDefinition {
  const extraction = {
    id: "extraction",
    hexes: centeredRearBlock(size.columns, size.rows, friendlySide, "friendly"),
  };
  const reconTarget = {
    id: "recon-target",
    hexes: centeredRearBlock(size.columns, size.rows, friendlySide, "enemy"),
  };
  return {
    id,
    columns: size.columns,
    rows: size.rows,
    friendlySide,
    reconTarget,
    extraction,
  };
}

export function indexOperationalMap(map: OperationalMapDefinition): TerritoryIndex {
  return buildTerritoryIndex(map.columns, map.rows, map.friendlySide, {
    reconTarget: map.reconTarget.hexes,
    extraction: map.extraction.hexes,
  });
}

export function isHexInArea(hexes: readonly Hex[], h: Hex): boolean {
  return hexes.some((candidate) => hexEquals(candidate, h));
}

export function assertHexOnBoard(h: Hex, columns: number, rows: number): void {
  if (!isOnBattleBoard(h, columns, rows)) {
    throw new Error(`Hex (${String(h.q)},${String(h.r)}) is off the ${columns}×${rows} board`);
  }
}

function bandToTactical(band: TerritoryBand): TacticalTerritory {
  if (band === "no_mans_land") {
    return "no_mans_land";
  }
  if (band === "friendly_rear" || band === "friendly_trenches") {
    return "friendly";
  }
  return "enemy";
}

function flipBand(band: TerritoryBand): TerritoryBand {
  switch (band) {
    case "friendly_rear":
      return "enemy_rear";
    case "friendly_trenches":
      return "enemy_trenches";
    case "enemy_rear":
      return "friendly_rear";
    case "enemy_trenches":
      return "friendly_trenches";
    case "no_mans_land":
      return "no_mans_land";
  }
}

/**
 * Compact block in the rear half (odd-q rows), centered on columns.
 * Used for default extraction / recon target markers — explicit hex lists, not pixels.
 */
function centeredRearBlock(
  columns: number,
  rows: number,
  friendlySide: Side,
  which: "friendly" | "enemy",
): Hex[] {
  const front = frontLineRows(rows);
  const wantFriendly = which === "friendly";
  const southIsFriendly = friendlySide === "allied";
  const useSouth = wantFriendly ? southIsFriendly : !southIsFriendly;

  let minRow: number;
  let maxRow: number;
  if (useSouth) {
    minRow = front.southTrench + 2;
    maxRow = rows - 2;
  } else {
    minRow = 1;
    maxRow = front.northTrench - 2;
  }
  if (maxRow < minRow) {
    // Tiny boards: fall back to the outermost rear row band.
    if (useSouth) {
      minRow = Math.min(rows - 1, front.southTrench + 1);
      maxRow = rows - 1;
    } else {
      minRow = 0;
      maxRow = Math.max(0, front.northTrench - 1);
    }
  }

  const minCol = Math.max(1, Math.floor(columns / 2) - 2);
  const maxCol = Math.min(columns - 2, Math.floor(columns / 2) + 2);
  const hexes: Hex[] = [];
  for (let col = minCol; col <= maxCol; col += 1) {
    for (let row = minRow; row <= maxRow; row += 1) {
      const h = oddQOffsetToAxial(col, row);
      if (isOnBattleBoard(h, columns, rows)) {
        hexes.push(h);
      }
    }
  }
  return hexes;
}
