import { OPERATIONAL_BOARD, PROTOTYPE_BOARD } from "@aces/game-core";

/** Milestone 1 / 1.5 dogfight board (default scenario picker). */
export const BOARD_COLUMNS = PROTOTYPE_BOARD.columns;
export const BOARD_ROWS = PROTOTYPE_BOARD.rows;

/** Milestone 2 operational escort map size (authoritative defaults in game-core). */
export const OPERATIONAL_COLUMNS = OPERATIONAL_BOARD.columns;
export const OPERATIONAL_ROWS = OPERATIONAL_BOARD.rows;

/** Distance from hex center to a vertex, in world pixels. */
export const HEX_SIZE = 56;

export const PLAYER_SIDE = "allied" as const;

export { COLORS, PRESENTATION } from "./presentation-tuning";
