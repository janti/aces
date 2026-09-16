import {
  availableManeuvers,
  calculateManeuverPath,
  createRng,
  livingAircraft,
  type AircraftOrder,
  type AircraftState,
  type BattleState,
  type SeededRng,
  type Side,
} from "@aces/game-core";
import { getAircraftType } from "@aces/game-data";
import { scoreManeuverPath, type ScoredManeuver } from "./score";
import { AI_TUNING, type AiTuning } from "./tuning";

export interface AiAircraftDebug {
  aircraftId: string;
  chosenManeuverId: string;
  primaryTargetId?: string;
  candidates: ScoredManeuver[];
}

export interface AiTurnPlan {
  orders: AircraftOrder[];
  debug: AiAircraftDebug[];
}

/**
 * Legal-maneuver heuristic. Scores each candidate with game-core paths,
 * firing, and resulting-state evaluation. Picks among near-best scores
 * with a seeded RNG so close alternatives vary without nondeterminism.
 */
export function chooseEnemyOrders(
  state: BattleState,
  side: Side = "central",
  rng: SeededRng = createAiRng(state),
  tuning: AiTuning = AI_TUNING,
): AircraftOrder[] {
  return planEnemyTurn(state, side, rng, tuning).orders;
}

export function planEnemyTurn(
  state: BattleState,
  side: Side = "central",
  rng: SeededRng = createAiRng(state),
  tuning: AiTuning = AI_TUNING,
): AiTurnPlan {
  const orders: AircraftOrder[] = [];
  const debug: AiAircraftDebug[] = [];
  const foes = livingAircraft(state).filter((aircraft) => aircraft.side !== side);
  const claimedTargetIds = new Set<string>();
  for (const aircraft of livingAircraft(state, side)) {
    const decision = chooseForAircraft(state, aircraft, foes, rng, tuning, claimedTargetIds);
    if (decision === undefined) {
      continue;
    }
    orders.push({ aircraftId: aircraft.id, maneuverId: decision.chosenManeuverId });
    debug.push(decision);
    if (decision.primaryTargetId !== undefined) {
      claimedTargetIds.add(decision.primaryTargetId);
    }
  }
  return { orders, debug };
}

export function createAiRng(state: BattleState): SeededRng {
  return createRng(state.seed + state.turn * 10_007);
}

export function formatAiDebug(plan: AiTurnPlan): string {
  if (plan.debug.length === 0) {
    return "AI: no living aircraft";
  }
  const blocks = plan.debug.map((entry) => {
    const ranked = [...entry.candidates].sort(
      (a, b) => b.score - a.score || a.maneuverId.localeCompare(b.maneuverId),
    );
    const header = `AI ${entry.aircraftId} → ${entry.chosenManeuverId}${
      entry.primaryTargetId === undefined ? "" : ` vs ${entry.primaryTargetId}`
    }`;
    const lines = ranked.map((candidate) => {
      const mark = candidate.maneuverId === entry.chosenManeuverId ? "*" : " ";
      return `${mark}${candidate.maneuverId.padEnd(16)} ${String(candidate.score).padStart(4)}  ${formatBreakdown(candidate)}`;
    });
    return [header, ...lines].join("\n");
  });
  return blocks.join("\n\n");
}

function chooseForAircraft(
  state: BattleState,
  aircraft: AircraftState,
  foes: readonly AircraftState[],
  rng: SeededRng,
  tuning: AiTuning,
  claimedTargetIds: ReadonlySet<string>,
): AiAircraftDebug | undefined {
  const aircraftType = getAircraftType(aircraft.typeId);
  if (aircraftType === undefined) {
    return undefined;
  }
  const legal = availableManeuvers(aircraft, aircraftType.agility, aircraftType.maneuverIds);
  const candidates: ScoredManeuver[] = [];
  for (const maneuver of legal) {
    const path = calculateManeuverPath(aircraft, maneuver, aircraftType.agility);
    if (path === undefined) {
      continue;
    }
    const scored = scoreManeuverPath(state, aircraft, path, foes, tuning, claimedTargetIds);
    candidates.push({ ...scored, maneuverName: maneuver.name });
  }
  if (candidates.length === 0) {
    return undefined;
  }
  const chosen = pickAmongBest(candidates, rng, tuning.scoreTolerance);
  return {
    aircraftId: aircraft.id,
    chosenManeuverId: chosen.maneuverId,
    ...(chosen.primaryTargetId === undefined ? {} : { primaryTargetId: chosen.primaryTargetId }),
    candidates,
  };
}

function pickAmongBest(
  candidates: readonly ScoredManeuver[],
  rng: SeededRng,
  tolerance: number,
): ScoredManeuver {
  let bestScore = -Infinity;
  for (const candidate of candidates) {
    if (candidate.score > bestScore) {
      bestScore = candidate.score;
    }
  }
  const pool = candidates
    .filter((candidate) => bestScore - candidate.score <= tolerance)
    .sort((a, b) => a.maneuverId.localeCompare(b.maneuverId));
  const index = pool.length <= 1 ? 0 : rng.nextInt(pool.length);
  return pool[index] ?? candidates[0]!;
}

function formatBreakdown(candidate: ScoredManeuver): string {
  const { breakdown } = candidate;
  return [
    `fire:${String(breakdown.fire)}`,
    `behind:${String(breakdown.behind)}`,
    `range:${String(breakdown.range)}`,
    `alt:${String(breakdown.altitude)}`,
    `energy:${String(breakdown.energy)}`,
    `danger:${String(breakdown.danger)}`,
    `edge:${String(breakdown.edge)}`,
    `focus:${String(breakdown.focus)}`,
    `style:${String(breakdown.style)}`,
    `outcome:${String(breakdown.outcome)}`,
  ].join(" ");
}
