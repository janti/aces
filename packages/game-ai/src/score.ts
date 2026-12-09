import {
  axialToOddQOffset,
  classifyTargetAspect,
  cloneBattleState,
  evaluateBattle,
  evaluateFiringOpportunity,
  FIRING_TUNING,
  getNeighbor,
  hexDistance,
  isOnBattleBoard,
  livingAircraft,
  type AircraftState,
  type BattleState,
  type Direction,
  type ManeuverResult,
  type ShotQuality,
} from "@aces/game-core";
import {
  AI_TUNING,
  COMPLEX_MANEUVER_IDS,
  SIMPLE_MANEUVER_IDS,
  type AiTuning,
} from "./tuning";

export interface AiScoreBreakdown {
  fire: number;
  behind: number;
  range: number;
  altitude: number;
  energy: number;
  danger: number;
  edge: number;
  focus: number;
  style: number;
  outcome: number;
}

export interface ScoredManeuver {
  maneuverId: string;
  maneuverName: string;
  score: number;
  breakdown: AiScoreBreakdown;
  primaryTargetId?: string;
}

const QUALITY_RANK: Record<ShotQuality, number> = {
  snapshot: 1,
  good: 2,
  excellent: 3,
};

export function emptyBreakdown(): AiScoreBreakdown {
  return {
    fire: 0,
    behind: 0,
    range: 0,
    altitude: 0,
    energy: 0,
    danger: 0,
    edge: 0,
    focus: 0,
    style: 0,
    outcome: 0,
  };
}

export function totalScore(breakdown: AiScoreBreakdown): number {
  return (
    breakdown.fire +
    breakdown.behind +
    breakdown.range +
    breakdown.altitude +
    breakdown.energy +
    breakdown.danger +
    breakdown.edge +
    breakdown.focus +
    breakdown.style +
    breakdown.outcome
  );
}

export function scoreManeuverPath(
  state: BattleState,
  aircraft: AircraftState,
  path: ManeuverResult,
  foes: readonly AircraftState[],
  tuning: AiTuning = AI_TUNING,
  claimedTargetIds: ReadonlySet<string> = new Set(),
): ScoredManeuver {
  const breakdown = emptyBreakdown();
  const leftBoard = path.steps.some(
    (step) => !isOnBattleBoard(step.hex, state.columns, state.rows),
  );
  const finalPose = applyPose(aircraft, path.final);
  const hypothetical = withPose(state, finalPose, leftBoard);
  const result = evaluateBattle(hypothetical, aircraft.side);
  if (result.outcome === "defeat") {
    breakdown.outcome -= tuning.loseMatch;
  } else if (result.outcome === "draw") {
    breakdown.outcome -= Math.round(tuning.loseMatch / 2);
  } else if (result.outcome === "victory") {
    breakdown.outcome += tuning.winMatch;
  }

  if (leftBoard) {
    breakdown.edge -= tuning.leaveBoard;
    return finish(path, breakdown, undefined);
  }

  const nearest = nearestFoe(aircraft, foes);
  const approachFoe =
    nearestFoe(
      aircraft,
      foes.filter((foe) => !claimedTargetIds.has(foe.id)),
    ) ?? nearest;
  const shots: { quality: ShotQuality; range: number; targetId: string }[] = [];
  let behind = false;
  let worstIncoming: ShotQuality | undefined;
  let rearExposed = false;

  let lastHex = aircraft.hex;
  for (const step of path.steps) {
    if (!isOnBattleBoard(step.hex, state.columns, state.rows)) {
      break;
    }
    const pose = applyPose(aircraft, step);
    // Mirrors resolveTurn: nose guns cannot fire on a rotate-in-place step.
    const pivoting = step.hex.q === lastHex.q && step.hex.r === lastHex.r;
    lastHex = step.hex;
    for (const foe of foes) {
      if (aircraft.ammo >= FIRING_TUNING.ammoPerShot) {
        const shot = evaluateFiringOpportunity(pose, foe, { pivoting });
        if (shot !== null) {
          shots.push({ quality: shot.quality, range: shot.range, targetId: shot.targetId });
          if (shot.targetAspect === "tail") {
            behind = true;
          }
        }
      }
      if (classifyTargetAspect(pose.hex, foe.hex, foe.heading) === "tail") {
        behind = true;
      }
      if (foe.ammo >= FIRING_TUNING.ammoPerShot) {
        const incoming = evaluateFiringOpportunity(foe, pose);
        if (incoming !== null && isWorseIncoming(incoming.quality, worstIncoming)) {
          worstIncoming = incoming.quality;
        }
      }
      if (classifyTargetAspect(foe.hex, pose.hex, pose.heading) === "tail") {
        rearExposed = true;
      }
    }
  }

  let primaryTargetId: string | undefined;
  if (shots.length > 0) {
    const best = bestShot(shots);
    primaryTargetId = best.targetId;
    breakdown.fire +=
      tuning.fire[best.quality] +
      (FIRING_TUNING.maxRange - best.range) * tuning.closeRangePerHex +
      Math.max(0, shots.length - 1) * tuning.extraShot;
  } else if (nearest !== undefined) {
    primaryTargetId = approachFoe?.id ?? nearest.id;
  }
  const hasUnclaimed = foes.some((foe) => !claimedTargetIds.has(foe.id));
  const pileOn = foes.length === 1 && livingAircraft(state, aircraft.side).length >= 2;
  if (pileOn) {
    breakdown.focus += tuning.gangUp;
    if (shots.length > 0) {
      breakdown.fire += tuning.gangUpShot;
    }
  } else if (
    primaryTargetId !== undefined &&
    claimedTargetIds.has(primaryTargetId) &&
    hasUnclaimed
  ) {
    breakdown.focus -= tuning.sharedTarget;
  }
  if (behind) {
    breakdown.behind += tuning.behind;
  }
  if (worstIncoming !== undefined) {
    breakdown.danger -= tuning.exposed[worstIncoming];
  }
  if (rearExposed) {
    breakdown.danger -= tuning.rearExposed;
  }

  if (approachFoe !== undefined) {
    const startDist = hexDistance(aircraft.hex, approachFoe.hex);
    const finalDist = hexDistance(path.final.hex, approachFoe.hex);
    const startOutside = Math.max(0, startDist - FIRING_TUNING.maxRange);
    const finalOutside = Math.max(0, finalDist - FIRING_TUNING.maxRange);
    breakdown.range += (startOutside - finalOutside) * tuning.approachPerHex;
    if (finalDist >= 1 && finalDist <= FIRING_TUNING.maxRange) {
      breakdown.range += tuning.inRange;
    }
    if (finalDist > startDist && shots.length === 0) {
      breakdown.range -= (finalDist - startDist) * tuning.openDistance;
    }

    const startAlt = Math.abs(aircraft.altitude - approachFoe.altitude);
    const finalAlt = Math.abs(path.final.altitude - approachFoe.altitude);
    if (finalAlt === 0) {
      breakdown.altitude += tuning.altitudeMatch;
    } else if (finalAlt > FIRING_TUNING.maxAltitudeDelta) {
      breakdown.altitude -= tuning.altitudeMismatch * finalAlt;
    }
    if (path.altitudeDelta < 0 && finalAlt >= startAlt && shots.length === 0) {
      breakdown.altitude -= tuning.diveWithoutBenefit;
    }
    if (path.altitudeDelta > 0 && aircraft.altitude >= approachFoe.altitude && shots.length === 0) {
      breakdown.altitude -= tuning.climbWithoutNeed;
    }
  } else if (path.altitudeDelta === 0 && path.energyDelta >= 0) {
    breakdown.range += tuning.idleStable;
    if (path.maneuverId === "straight") {
      breakdown.range += tuning.idleStraight;
    }
  }

  if (path.final.energy <= 0) {
    breakdown.energy -= tuning.energyEmpty;
  } else if (path.final.energy >= 2) {
    breakdown.energy += tuning.energyKeep;
  }
  if (path.energyDelta < 0 && shots.length === 0 && !behind) {
    breakdown.energy += path.energyDelta * tuning.energyWaste;
  } else if (
    path.energyDelta > 0 &&
    path.altitudeDelta < 0 &&
    aircraft.energy >= 2 &&
    shots.length === 0
  ) {
    // Trading altitude for energy you do not need; level flight regaining speed is fine.
    breakdown.energy -= tuning.energyWaste;
  }

  if (SIMPLE_MANEUVER_IDS.has(path.maneuverId)) {
    breakdown.style += tuning.simpleManeuver;
  } else if (COMPLEX_MANEUVER_IDS.has(path.maneuverId)) {
    breakdown.style -= tuning.complexManeuver;
  }

  const edge = edgeDistance(path.final.hex, state.columns, state.rows);
  if (edge >= 0 && edge <= tuning.edgeSafe) {
    breakdown.edge -= tuning.nearEdge * (tuning.edgeSafe + 1 - edge);
  }
  const runway = runwayAhead(path.final.hex, path.final.heading, state, tuning.edgeLookahead);
  if (runway < tuning.edgeLookahead) {
    breakdown.edge -= tuning.edgeHeading * (tuning.edgeLookahead - runway);
  }

  return finish(path, breakdown, primaryTargetId);
}

function finish(
  path: ManeuverResult,
  breakdown: AiScoreBreakdown,
  primaryTargetId: string | undefined,
): ScoredManeuver {
  return {
    maneuverId: path.maneuverId,
    maneuverName: path.maneuverId,
    score: totalScore(breakdown),
    breakdown,
    ...(primaryTargetId === undefined ? {} : { primaryTargetId }),
  };
}

function applyPose(
  aircraft: AircraftState,
  step: { hex: { q: number; r: number }; heading: AircraftState["heading"]; altitude: number; energy: number },
): AircraftState {
  return {
    ...aircraft,
    hex: { q: step.hex.q, r: step.hex.r },
    heading: step.heading,
    altitude: step.altitude,
    energy: step.energy,
  };
}

function withPose(state: BattleState, pose: AircraftState, leftBoard: boolean): BattleState {
  const next = cloneBattleState(state);
  next.aircraft = next.aircraft.map((entry) =>
    entry.id === pose.id ? { ...pose, disengaged: entry.disengaged || leftBoard } : entry,
  );
  return next;
}

function nearestFoe(
  aircraft: AircraftState,
  foes: readonly AircraftState[],
): AircraftState | undefined {
  let best: AircraftState | undefined;
  let bestDist = Infinity;
  for (const foe of foes) {
    const dist = hexDistance(aircraft.hex, foe.hex);
    if (dist < bestDist) {
      best = foe;
      bestDist = dist;
    }
  }
  return best;
}

function bestShot(shots: readonly { quality: ShotQuality; range: number; targetId: string }[]): {
  quality: ShotQuality;
  range: number;
  targetId: string;
} {
  const ranked = [...shots].sort((a, b) => {
    const qualityDiff = QUALITY_RANK[b.quality] - QUALITY_RANK[a.quality];
    if (qualityDiff !== 0) {
      return qualityDiff;
    }
    if (a.range !== b.range) {
      return a.range - b.range;
    }
    return a.targetId.localeCompare(b.targetId);
  });
  return ranked[0] ?? { quality: "snapshot", range: FIRING_TUNING.maxRange, targetId: "" };
}

function isWorseIncoming(quality: ShotQuality, current: ShotQuality | undefined): boolean {
  if (current === undefined) {
    return true;
  }
  return QUALITY_RANK[quality] > QUALITY_RANK[current];
}

/** Hexes of open board straight ahead of `heading`, up to `limit`. */
function runwayAhead(
  start: { q: number; r: number },
  heading: Direction,
  state: BattleState,
  limit: number,
): number {
  let cursor = start;
  for (let i = 0; i < limit; i += 1) {
    cursor = getNeighbor(cursor, heading);
    if (!isOnBattleBoard(cursor, state.columns, state.rows)) {
      return i;
    }
  }
  return limit;
}

function edgeDistance(h: { q: number; r: number }, columns: number, rows: number): number {
  if (!isOnBattleBoard(h, columns, rows)) {
    return -1;
  }
  const { col, row } = axialToOddQOffset(h);
  return Math.min(col, row, columns - 1 - col, rows - 1 - row);
}
