/**
 * Duel ("air chess") opponent: a small minimax search over alternating moves.
 *
 * Everything in a duel is visible and deterministic, so the AI can simply look a
 * few moves ahead like a chess engine. A move is a choice of aircraft and
 * maneuver. Difficulty sets the search depth and how
 * far below the best move it may wander (seeded, never Math.random()).
 */
import {
  applyDuelMove,
  classifyTargetAspect,
  duelMovableAircraft,
  duelMoveOptions,
  duelSideToMove,
  evaluateBattle,
  getNeighbor,
  hexDistance,
  isDuelLineClear,
  isInDuelGunLane,
  isInForwardArc,
  isOnBattleBoard,
  livingAircraft,
  type AircraftState,
  type DuelState,
  type GetDuelProfile,
  type SeededRng,
  type Side,
} from "@aces/game-core";
import type { AiDifficulty } from "./difficulty";

export const DUEL_AI_WEIGHTS = {
  win: 100_000,
  hitPoint: 120,
  /** An enemy in my lane right now (it will be shot again unless it escapes). */
  threat: 45,
  /** Sitting behind an enemy. */
  tail: 30,
  /** Close enough to fight (distance 2–4). */
  engaged: 12,
  perHexAway: 8,
  higher: 6,
  /** Per missing hex of open air ahead, up to `edgeLookahead`. */
  edgeHeading: 25,
  edgeLookahead: 3,
} as const;

export interface DuelAiSettings {
  /** Plies to search (1 = only my move). */
  depth: number;
  /** Moves scoring within this of the best may be chosen at random. */
  tolerance: number;
}

const DUEL_AI_LEVELS: Readonly<Record<AiDifficulty, DuelAiSettings>> = {
  1: { depth: 1, tolerance: 90 },
  2: { depth: 2, tolerance: 40 },
  3: { depth: 2, tolerance: 8 },
  4: { depth: 3, tolerance: 4 },
  5: { depth: 4, tolerance: 0 },
};

export function duelAiSettings(level: AiDifficulty): DuelAiSettings {
  return DUEL_AI_LEVELS[level];
}

export interface DuelAiChoice {
  aircraftId: string;
  maneuverId: string;
  score: number;
}

/**
 * Upper bound on leaf positions per decision (branching^depth). With several
 * aircraft per side every ply offers aircraft × maneuvers, so deep searches are
 * cut back to stay responsive; 1v1 keeps its full depth.
 */
export const DUEL_AI_NODE_BUDGET = 25_000;

interface DuelAiMove {
  aircraftId: string;
  maneuverId: string;
}

/** Every legal (aircraft, maneuver) pair for the side to move. */
export function duelLegalMoves(state: DuelState, getProfile: GetDuelProfile): DuelAiMove[] {
  const moves: DuelAiMove[] = [];
  for (const aircraft of duelMovableAircraft(state)) {
    for (const option of duelMoveOptions(state, aircraft.id, getProfile)) {
      moves.push({ aircraftId: aircraft.id, maneuverId: option.maneuverId });
    }
  }
  return moves;
}

/** Search depth after the node budget: never deeper than asked, never below 1. */
export function effectiveDuelDepth(requested: number, branching: number): number {
  let depth = Math.max(1, requested);
  while (depth > 1 && Math.pow(Math.max(2, branching), depth) > DUEL_AI_NODE_BUDGET) {
    depth -= 1;
  }
  return depth;
}

/**
 * Pick which aircraft to fly and with which maneuver for the side to move.
 * Returns undefined when the duel is over or no legal move exists.
 */
export function chooseDuelMove(
  state: DuelState,
  getProfile: GetDuelProfile,
  settings: DuelAiSettings,
  rng?: SeededRng,
): DuelAiChoice | undefined {
  const side = duelSideToMove(state);
  if (side === undefined) {
    return undefined;
  }
  const moves = duelLegalMoves(state, getProfile);
  if (moves.length === 0) {
    return undefined;
  }
  const depth = effectiveDuelDepth(settings.depth, moves.length);
  const children = orderedChildren(state, moves, side, getProfile, true);
  // Moves that cannot come within `tolerance` of the best so far are never picked,
  // so they only need a bound (alpha-beta), not an exact score.
  let runningBest = -Infinity;
  const scored = children.map((child) => {
    const floor = runningBest - settings.tolerance - 1;
    const score = search(child.state, side, getProfile, depth - 1, floor, Infinity);
    runningBest = Math.max(runningBest, score);
    return { aircraftId: child.aircraftId, maneuverId: child.maneuverId, score };
  });
  const best = Math.max(...scored.map((entry) => entry.score));
  const pool = scored.filter((entry) => entry.score >= best - settings.tolerance);
  const pick = rng === undefined || pool.length === 1 ? 0 : rng.nextInt(pool.length);
  return pool[pick] ?? scored[0];
}

/** Minimax with alpha-beta pruning; `side` is the maximizing player. */
function search(
  state: DuelState,
  side: Side,
  getProfile: GetDuelProfile,
  depth: number,
  alpha: number,
  beta: number,
): number {
  const mover = duelSideToMove(state);
  if (depth <= 0 || mover === undefined) {
    return evaluateDuel(state, side, getProfile);
  }
  const moves = duelLegalMoves(state, getProfile);
  if (moves.length === 0) {
    return evaluateDuel(state, side, getProfile);
  }
  const maximizing = mover === side;
  // Ordering by a quick static look pays off only when there is a subtree to prune.
  const children =
    depth >= 2
      ? orderedChildren(state, moves, side, getProfile, maximizing)
      : moves.map((move) => ({
          ...move,
          state: applyDuelMove(state, move.aircraftId, move.maneuverId, getProfile).state,
        }));
  let best = maximizing ? -Infinity : Infinity;
  for (const child of children) {
    const score = search(child.state, side, getProfile, depth - 1, alpha, beta);
    if (maximizing) {
      best = Math.max(best, score);
      alpha = Math.max(alpha, best);
    } else {
      best = Math.min(best, score);
      beta = Math.min(beta, best);
    }
    if (beta <= alpha) {
      break;
    }
  }
  return best;
}

interface DuelChild extends DuelAiMove {
  state: DuelState;
}

/** Apply every move and sort the results best-first for the player choosing. */
function orderedChildren(
  state: DuelState,
  moves: readonly DuelAiMove[],
  side: Side,
  getProfile: GetDuelProfile,
  maximizing: boolean,
): DuelChild[] {
  return moves
    .map((move) => {
      const next = applyDuelMove(state, move.aircraftId, move.maneuverId, getProfile).state;
      return { ...move, state: next, quick: evaluateDuel(next, side, getProfile) };
    })
    .sort((a, b) => (maximizing ? b.quick - a.quick : a.quick - b.quick))
    .map((entry) => ({
      aircraftId: entry.aircraftId,
      maneuverId: entry.maneuverId,
      state: entry.state,
    }));
}

/** Static evaluation from `side`'s point of view. */
export function evaluateDuel(state: DuelState, side: Side, getProfile: GetDuelProfile): number {
  const w = DUEL_AI_WEIGHTS;
  const outcome = evaluateBattle(state.battle, side).outcome;
  if (outcome === "victory") {
    return w.win;
  }
  if (outcome === "defeat") {
    return -w.win;
  }
  if (outcome === "draw") {
    return -w.win / 4;
  }

  let score = 0;
  const living = livingAircraft(state.battle);
  for (const aircraft of living) {
    const sign = aircraft.side === side ? 1 : -1;
    score += sign * (state.hits[aircraft.id] ?? 0) * w.hitPoint;
    score -= sign * edgePenalty(aircraft, state);
    for (const enemy of living) {
      if (enemy.side === aircraft.side) {
        continue;
      }
      score += sign * pairScore(aircraft, enemy, getProfile, state.clouds);
    }
    if (aircraft.side === side) {
      // One-sided on purpose: a symmetric distance term would cancel out. Each side
      // wants to close in, which keeps both pilots fighting instead of circling.
      score += closingScore(aircraft, living);
    }
  }
  return score;
}

/** How good `aircraft`'s position against `enemy` is (one-sided; the reverse pair is scored separately). */
function pairScore(
  aircraft: AircraftState,
  enemy: AircraftState,
  getProfile: GetDuelProfile,
  clouds: DuelState["clouds"],
): number {
  const w = DUEL_AI_WEIGHTS;
  const profile = getProfile(aircraft.typeId);
  let score = 0;
  const distance = hexDistance(aircraft.hex, enemy.hex);
  if (
    profile !== undefined &&
    Math.abs(aircraft.altitude - enemy.altitude) <= 1 &&
    isInDuelGunLane(
      aircraft.hex,
      aircraft.heading,
      enemy.hex,
      profile.gunEdgeRange,
      profile.gunRange,
    ) &&
    isDuelLineClear(clouds, aircraft.hex, enemy.hex)
  ) {
    score += w.threat;
  }
  if (
    distance <= 4 &&
    isInForwardArc(aircraft.hex, aircraft.heading, enemy.hex) &&
    classifyTargetAspect(aircraft.hex, enemy.hex, enemy.heading) === "tail"
  ) {
    score += w.tail;
  }
  if (aircraft.altitude > enemy.altitude) {
    score += w.higher;
  }
  return score / 2;
}

function closingScore(aircraft: AircraftState, living: readonly AircraftState[]): number {
  const distances = living
    .filter((other) => other.side !== aircraft.side)
    .map((enemy) => hexDistance(aircraft.hex, enemy.hex));
  if (distances.length === 0) {
    return 0;
  }
  const nearest = Math.min(...distances);
  if (nearest >= 2 && nearest <= 4) {
    return DUEL_AI_WEIGHTS.engaged;
  }
  return nearest > 4 ? -(nearest - 4) * DUEL_AI_WEIGHTS.perHexAway : 0;
}

function edgePenalty(aircraft: AircraftState, state: DuelState): number {
  const { columns, rows } = state.battle;
  let hex = aircraft.hex;
  let runway = 0;
  while (runway < DUEL_AI_WEIGHTS.edgeLookahead) {
    hex = getNeighbor(hex, aircraft.heading);
    if (!isOnBattleBoard(hex, columns, rows)) {
      break;
    }
    runway += 1;
  }
  return (DUEL_AI_WEIGHTS.edgeLookahead - runway) * DUEL_AI_WEIGHTS.edgeHeading;
}
