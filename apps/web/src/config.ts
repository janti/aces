export const BOARD_COLUMNS = 12;
export const BOARD_ROWS = 16;

/** Distance from hex center to a vertex, in world pixels. */
export const HEX_SIZE = 40;

export const PLAYER_SIDE = "allied" as const;

/** Milliseconds to tween one synchronized maneuver step. */
export const MANEUVER_STEP_MS = 340;
export const MANEUVER_HOLD_MS = 150;
export const COMBAT_HOLD_MS = 340;

export const COLORS = {
  background: 0x1b2430,
  hexEven: 0x2f4a3c,
  hexOdd: 0x385744,
  hexStroke: 0x1a2c24,
  selectedFill: 0xc4a35a,
  selectedStroke: 0xf3e6c4,
  ghostFill: 0xf3e6c4,
  ghostStroke: 0xfff6d8,
  firingFill: 0xb54a3c,
  firingStroke: 0xe8a090,
  wreckFill: 0x5c5850,
  wreckStroke: 0x2a2620,
  orderedStroke: 0x7ec8a3,
  ghostAiFill: 0x8fa4c4,
  ghostAiStroke: 0xc5d4ee,
  hitFlash: 0xfff6d8,
  label: "#d5ddd6",
} as const;
