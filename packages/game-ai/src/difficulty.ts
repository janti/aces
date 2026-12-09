import { AI_TUNING, type AiTuning } from "./tuning";

export const AI_DIFFICULTY_LEVELS = [1, 2, 3, 4, 5] as const;
export type AiDifficulty = (typeof AI_DIFFICULTY_LEVELS)[number];

export const AI_DIFFICULTY_LABELS: Record<AiDifficulty, { name: string; detail: string }> = {
  1: { name: "Easy", detail: "Shoots, flies simply, little self-preservation" },
  2: { name: "Green", detail: "Closes in, still careless with its own aircraft" },
  3: { name: "Regular", detail: "Balanced hunt and caution" },
  4: { name: "Veteran", detail: "Guards itself and presses attacks" },
  5: { name: "Ace", detail: "Protects its aircraft and hunts aggressively" },
};

export function isAiDifficulty(value: number): value is AiDifficulty {
  return AI_DIFFICULTY_LEVELS.some((level) => level === value);
}

/**
 * Level 3 matches `AI_TUNING`. 1 is a blunt attacker; 5 is a cautious hunter.
 * 2 and 4 interpolate.
 */
export function tuningForDifficulty(level: AiDifficulty): AiTuning {
  return {
    fire: {
      snapshot: mix(38, AI_TUNING.fire.snapshot, 56, level),
      good: mix(62, AI_TUNING.fire.good, 96, level),
      excellent: mix(88, AI_TUNING.fire.excellent, 140, level),
    },
    extraShot: mix(4, AI_TUNING.extraShot, 18, level),
    closeRangePerHex: mix(6, AI_TUNING.closeRangePerHex, 11, level),
    behind: mix(8, AI_TUNING.behind, 44, level),
    approachPerHex: mix(6, AI_TUNING.approachPerHex, 7, level),
    inRange: mix(8, AI_TUNING.inRange, 14, level),
    altitudeMatch: mix(3, AI_TUNING.altitudeMatch, 12, level),
    altitudeMismatch: mix(2, AI_TUNING.altitudeMismatch, 12, level),
    diveWithoutBenefit: mix(3, AI_TUNING.diveWithoutBenefit, 22, level),
    climbWithoutNeed: mix(1, AI_TUNING.climbWithoutNeed, 10, level),
    energyKeep: mix(1, AI_TUNING.energyKeep, 9, level),
    energyWaste: mix(2, AI_TUNING.energyWaste, 16, level),
    energyEmpty: mix(4, AI_TUNING.energyEmpty, 34, level),
    exposed: {
      snapshot: mix(2, AI_TUNING.exposed.snapshot, 44, level),
      good: mix(4, AI_TUNING.exposed.good, 74, level),
      excellent: mix(6, AI_TUNING.exposed.excellent, 118, level),
    },
    rearExposed: mix(0, AI_TUNING.rearExposed, 36, level),
    openDistance: mix(4, AI_TUNING.openDistance, 12, level),
    nearEdge: mix(16, AI_TUNING.nearEdge, 36, level),
    edgeSafe: AI_TUNING.edgeSafe,
    edgeHeading: mix(10, AI_TUNING.edgeHeading, 30, level),
    edgeLookahead: AI_TUNING.edgeLookahead,
    leaveBoard: AI_TUNING.leaveBoard,
    loseMatch: AI_TUNING.loseMatch,
    winMatch: AI_TUNING.winMatch,
    idleStable: mix(8, AI_TUNING.idleStable, 3, level),
    idleStraight: mix(32, AI_TUNING.idleStraight, 12, level),
    sharedTarget: mix(8, AI_TUNING.sharedTarget, 58, level),
    gangUp: mix(48, AI_TUNING.gangUp, 100, level),
    gangUpShot: mix(10, AI_TUNING.gangUpShot, 32, level),
    simpleManeuver: mix(24, AI_TUNING.simpleManeuver, 0, level),
    complexManeuver: mix(18, AI_TUNING.complexManeuver, 0, level),
    scoreTolerance: mix(28, AI_TUNING.scoreTolerance, 3, level),
  };
}

function mix(lo: number, mid: number, hi: number, level: AiDifficulty): number {
  if (level <= 3) {
    return Math.round(lo + ((mid - lo) * (level - 1)) / 2);
  }
  return Math.round(mid + ((hi - mid) * (level - 3)) / 2);
}
