import {
  availableManeuvers,
  calculateManeuverPath,
  calculateManeuverQueuePath,
  createRng,
  getManeuver,
  livingAircraft,
  type AircraftOrder,
  type AircraftState,
  type BattleState,
  type FireDiscipline,
  type ManeuverPose,
  type SeededRng,
  type Side,
} from "@aces/game-core";
import { getAircraftType } from "@aces/game-data";
import { scoreManeuverPath, type ScoredManeuver } from "./score";
import { AI_TUNING, type AiTuning } from "./tuning";

export interface AiAircraftDebug {
  aircraftId: string;
  chosenManeuverIds: readonly string[];
  /** First queued maneuver (debug/compat). */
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
 * Builds a full maneuversPerTurn queue greedily (best 1st → pose → best 2nd …).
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
    orders.push({
      aircraftId: aircraft.id,
      maneuverIds: decision.chosenManeuverIds,
      fireDiscipline: aiFireDiscipline(aircraft.ammo),
    });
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
    const queue = entry.chosenManeuverIds.join(" → ");
    const header = `AI ${entry.aircraftId} → ${queue}${
      entry.primaryTargetId === undefined ? "" : ` vs ${entry.primaryTargetId}`
    }`;
    const lines = ranked.map((candidate) => {
      const mark = entry.chosenManeuverIds.includes(candidate.maneuverId) ? "*" : " ";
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
  const slots = Math.max(1, aircraftType.maneuversPerTurn);
  const queue: string[] = [];
  let pose: ManeuverPose = {
    hex: { ...aircraft.hex },
    heading: aircraft.heading,
    altitude: aircraft.altitude,
    energy: aircraft.energy,
    damage: aircraft.damage,
    destroyed: aircraft.destroyed,
  };
  const firstSlotCandidates: ScoredManeuver[] = [];
  let primaryTargetId: string | undefined;

  for (let slot = 0; slot < slots; slot += 1) {
    const legal = availableManeuvers(pose, aircraftType.agility, aircraftType.maneuverIds);
    const candidates: ScoredManeuver[] = [];
    for (const maneuver of legal) {
      const path = calculateManeuverPath(pose, maneuver, aircraftType.agility);
      if (path === undefined) {
        continue;
      }
      const virtual: AircraftState = {
        ...aircraft,
        hex: { ...pose.hex },
        heading: pose.heading,
        altitude: pose.altitude,
        energy: pose.energy,
      };
      const scored = scoreManeuverPath(state, virtual, path, foes, tuning, claimedTargetIds);
      candidates.push({ ...scored, maneuverName: maneuver.name });
    }
    if (candidates.length === 0) {
      return undefined;
    }
    if (slot === 0) {
      firstSlotCandidates.push(...candidates);
    }
    const chosen = pickAmongBest(candidates, rng, tuning.scoreTolerance);
    queue.push(chosen.maneuverId);
    if (slot === 0) {
      primaryTargetId = chosen.primaryTargetId;
    }
    const definition = getManeuver(chosen.maneuverId);
    if (definition === undefined) {
      return undefined;
    }
    const segment = calculateManeuverPath(pose, definition, aircraftType.agility);
    if (segment === undefined) {
      return undefined;
    }
    pose = {
      hex: { ...segment.final.hex },
      heading: segment.final.heading,
      altitude: segment.final.altitude,
      energy: segment.final.energy,
      damage: aircraft.damage,
      destroyed: aircraft.destroyed,
    };
  }

  const chained = calculateManeuverQueuePath(
    aircraft,
    queue,
    aircraftType.agility,
    aircraftType.maneuverIds,
  );
  if (chained === undefined) {
    return undefined;
  }

  return {
    aircraftId: aircraft.id,
    chosenManeuverIds: queue,
    chosenManeuverId: queue[0]!,
    ...(primaryTargetId === undefined ? {} : { primaryTargetId }),
    candidates: firstSlotCandidates,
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

/** AI holds snapshot fire once ammo is at or below this. */
export const AI_CONSERVE_AMMO_AT = 4;

export function aiFireDiscipline(ammo: number): FireDiscipline {
  return ammo <= AI_CONSERVE_AMMO_AT ? "aimed" : "any";
}
