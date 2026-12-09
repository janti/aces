export interface AiTuning {
  fire: { snapshot: number; good: number; excellent: number };
  extraShot: number;
  closeRangePerHex: number;
  behind: number;
  approachPerHex: number;
  inRange: number;
  altitudeMatch: number;
  altitudeMismatch: number;
  diveWithoutBenefit: number;
  climbWithoutNeed: number;
  energyKeep: number;
  energyWaste: number;
  energyEmpty: number;
  exposed: { snapshot: number; good: number; excellent: number };
  rearExposed: number;
  openDistance: number;
  nearEdge: number;
  edgeSafe: number;
  edgeHeading: number;
  edgeLookahead: number;
  leaveBoard: number;
  loseMatch: number;
  winMatch: number;
  idleStable: number;
  idleStraight: number;
  sharedTarget: number;
  gangUp: number;
  gangUpShot: number;
  simpleManeuver: number;
  complexManeuver: number;
  scoreTolerance: number;
}

/**
 * Centralized heuristic weights. Higher = stronger preference or penalty.
 * Tune here; do not scatter magic numbers through the scorer.
 * `AI_TUNING` is difficulty 3 (Regular). Other levels derive from it.
 */
export const AI_TUNING = {
  fire: {
    snapshot: 45,
    good: 75,
    excellent: 110,
  },
  /** Extra for each additional mid-path shot after the best one. */
  extraShot: 12,
  /** Closer shots are better (maxRange − range). */
  closeRangePerHex: 8,
  /** Shooter is in the target's rear cone. */
  behind: 45,
  /** Closing hexes that are still outside useful firing range. */
  approachPerHex: 10,
  inRange: 20,
  altitudeMatch: 8,
  altitudeMismatch: 7,
  diveWithoutBenefit: 14,
  climbWithoutNeed: 6,
  energyKeep: 5,
  energyWaste: 10,
  energyEmpty: 22,
  exposed: {
    snapshot: 28,
    good: 48,
    excellent: 75,
  },
  rearExposed: 20,
  openDistance: 8,
  /** Penalty per hex of board-edge proximity (final pose). */
  nearEdge: 28,
  /** How close to the rim still counts as "near the edge". */
  edgeSafe: 2,
  /**
   * Penalty per hex of shortfall when flying on from the final heading would leave
   * the board within `edgeLookahead` hexes. Stops the AI boxing itself in against the rim.
   */
  edgeHeading: 22,
  edgeLookahead: 4,
  /** Always applied when any step leaves the board. */
  leaveBoard: 800,
  loseMatch: 900,
  winMatch: 900,
  /** Prefer level flight when nobody is around. */
  idleStable: 5,
  /** Unique preference for Straight when there is no foe. */
  idleStraight: 24,
  /**
   * Penalty when a later aircraft would pile onto a foe another
   * friendly already chose, if an unclaimed alternative exists.
   */
  sharedTarget: 40,
  /** Bonus when two friendlies hunt the last remaining foe. */
  gangUp: 70,
  /** Extra fire weight while ganging up on the last foe. */
  gangUpShot: 20,
  /** Bonus for simple paths (straight / gentle turns). */
  simpleManeuver: 0,
  /** Penalty for hard / tight / sideslip / diving-turn paths. */
  complexManeuver: 0,
  /**
   * Candidates within this many points of the best score may be chosen.
   * Same seed + state still picks the same one via seeded RNG.
   */
  scoreTolerance: 12,
} as const satisfies AiTuning;

/** Easy AI prefers these; it still takes shots when they appear. */
export const SIMPLE_MANEUVER_IDS: ReadonlySet<string> = new Set([
  "straight",
  "gentle-left",
  "gentle-right",
]);

/** Ace AI uses these freely; easy AI treats them as fancy. */
export const COMPLEX_MANEUVER_IDS: ReadonlySet<string> = new Set([
  "hard-left",
  "hard-right",
  "tight-left",
  "tight-right",
  "bank-left-dive",
  "bank-right-dive",
  "slip-left",
  "slip-right",
]);
