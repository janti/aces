/**
 * Duel ("air chess") opponent: a small minimax search over alternating moves.
 *
 * Everything in a duel is visible and deterministic, so the AI can simply look a
 * few moves ahead like a chess engine. Difficulty sets the search depth and how
 * far below the best move it may wander (seeded, never Math.random()).
 */
import {
  activeDuelAircraftId,
  applyDuelMove,
  classifyTargetAspect,
  duelMoveOptions,
  evaluateBattle,
  getAircraft,
  getNeighbor,
  hexDistance,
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
  maneuverId: string;
  score: number;
}

/**
 * Pick a maneuver for the aircraft whose move it is. Returns undefined when the
 * duel is over or that aircraft has no legal move.
 */
export function chooseDuelMove(
  state: DuelState,
  getProfile: GetDuelProfile,
  settings: DuelAiSettings,
  rng?: SeededRng,
): DuelAiChoice | undefined {
  const moverId = activeDuelAircraftId(state);
  const mover = moverId === undefined ? undefined : getAircraft(state.battle, moverId);
  if (moverId === undefined || mover === undefined) {
    return undefined;
  }
  const side = mover.side;
  const scored = duelMoveOptions(state, moverId, getProfile).map((option) => {
    const next = applyDuelMove(state, moverId, option.maneuverId, getProfile).state;
    return {
      maneuverId: option.maneuverId,
      score: search(next, side, getProfile, Math.max(0, settings.depth - 1)),
    };
  });
  if (scored.length === 0) {
    return undefined;
  }
  const best = Math.max(...scored.map((entry) => entry.score));
  const pool = scored.filter((entry) => entry.score >= best - settings.tolerance);
  const pick = rng === undefined || pool.length === 1 ? 0 : rng.nextInt(pool.length);
  return pool[pick] ?? scored[0];
}

function search(state: DuelState, side: Side, getProfile: GetDuelProfile, depth: number): number {
  const moverId = activeDuelAircraftId(state);
  if (depth <= 0 || moverId === undefined) {
    return evaluateDuel(state, side, getProfile);
  }
  const mover = getAircraft(state.battle, moverId);
  const options = duelMoveOptions(state, moverId, getProfile);
  if (mover === undefined || options.length === 0) {
    return evaluateDuel(state, side, getProfile);
  }
  const maximizing = mover.side === side;
  let best = maximizing ? -Infinity : Infinity;
  for (const option of options) {
    const next = applyDuelMove(state, moverId, option.maneuverId, getProfile).state;
    const score = search(next, side, getProfile, depth - 1);
    best = maximizing ? Math.max(best, score) : Math.min(best, score);
  }
  return best;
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
      score += sign * pairScore(aircraft, enemy, getProfile);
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
    )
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
