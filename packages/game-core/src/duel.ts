/**
 * Duel mode ("air chess"): alternating, deterministic, full-information rules.
 *
 * - Aircraft move one at a time, one maneuver per activation.
 * - Each round the aircraft in the worse position moves first; the one on a tail
 *   or higher up moves last and sees the most.
 * - After every move, every gun that has an enemy in its lane fires and hits.
 *   No dice: the gun lanes drawn on the board are exactly the danger zones.
 * - Aircraft have a few hit points; a shot from behind does extra damage.
 *
 * Pure and serializable like the rest of game-core. Aircraft traits come from
 * `DuelProfile` data, never from typeId checks.
 */
import {
  cloneBattleState,
  getAircraft,
  livingAircraft,
  type AircraftState,
  type BattleState,
} from "./battle";
import { isOnBattleBoard } from "./board";
import type { BattleEvent } from "./events";
import { classifyTargetAspect, isInForwardArc, type ShotQuality } from "./firing";
import { hexDistance, hexEquals, hexSubtract, rotateHex, type Direction, type Hex } from "./hex";
import { calculateManeuverPath, getManeuver, type ManeuverResult } from "./maneuvers";
import { evaluateBattle } from "./outcome";
import { ENERGY_MAX } from "./tuning";

export interface DuelProfile {
  readonly maneuverIds: readonly string[];
  readonly agility: number;
  readonly hitPoints: number;
  /** How far down the nose line the fixed guns reach. */
  readonly gunRange: number;
  /** Fixed guns cover the whole forward cone out to this range; beyond it only the nose line. */
  readonly gunEdgeRange: number;
}

export type GetDuelProfile = (typeId: string) => DuelProfile | undefined;

export const DUEL_TUNING = {
  /** Default nose-line reach when a caller does not pass a profile range. */
  gunRange: 3,
  /** |altitude difference| above this blocks a shot. */
  maxAltitudeDelta: 1,
  hitDamage: 1,
  tailHitDamage: 2,
  /** Initiative weight for sitting behind an enemy within `tailInitiativeRange`. */
  tailInitiative: 2,
  tailInitiativeRange: 4,
  /** Initiative weight for being higher than an enemy. */
  altitudeInitiative: 1,
} as const;

export interface DuelState {
  battle: BattleState;
  /** Remaining hit points per aircraft id. */
  hits: Record<string, number>;
  round: number;
  /** Activation order for this round, worst position first. */
  order: string[];
  /** Index into `order` of the aircraft to move next. */
  index: number;
}

export interface DuelMoveOption {
  maneuverId: string;
  result: ManeuverResult;
  /** True when the path leaves the board (only offered when nothing else is legal). */
  leavesBoard: boolean;
}

export interface DuelShot {
  shooterId: string;
  targetId: string;
  range: number;
  quality: ShotQuality;
  damage: number;
}

export interface DuelMoveResult {
  state: DuelState;
  events: BattleEvent[];
}

const DUEL_MOUNT_ID = "forward-fixed";

export function createDuel(battle: BattleState, getProfile: GetDuelProfile): DuelState {
  const copy = cloneBattleState(battle);
  copy.phase = "planning";
  copy.turn = 1;
  const hits: Record<string, number> = {};
  for (const aircraft of copy.aircraft) {
    // Duel mode has no energy economy: every pose keeps full energy so the shared
    // maneuver geometry stays legal, and damage lives in `hits` instead.
    aircraft.energy = ENERGY_MAX;
    hits[aircraft.id] = getProfile(aircraft.typeId)?.hitPoints ?? 1;
  }
  const state: DuelState = { battle: copy, hits, round: 1, order: [], index: 0 };
  state.order = duelActivationOrder(state);
  normalizeTurn(state);
  return state;
}

export function cloneDuelState(state: DuelState): DuelState {
  return {
    battle: cloneBattleState(state.battle),
    hits: { ...state.hits },
    round: state.round,
    order: [...state.order],
    index: state.index,
  };
}

/** Id of the aircraft that moves next, or undefined when the duel is over. */
export function activeDuelAircraftId(state: DuelState): string | undefined {
  if (state.battle.phase === "finished") {
    return undefined;
  }
  return state.order[state.index];
}

/**
 * Fixed-gun lane for duels: inside the forward 120° cone, out to `range` on the
 * nose line, and off the nose line only within `edgeRange`.
 */
export function isInDuelGunLane(
  from: Hex,
  heading: Direction,
  to: Hex,
  edgeRange: number,
  range: number = DUEL_TUNING.gunRange,
): boolean {
  if (hexEquals(from, to)) {
    return false;
  }
  const local = rotateHex(hexSubtract(to, from), -heading);
  if (local.r > 0 || local.q + local.r > 0) {
    return false;
  }
  const distance = hexDistance(from, to);
  if (distance > range) {
    return false;
  }
  return local.q === 0 || distance <= edgeRange;
}

/** Every hex in the aircraft's gun lane (may include off-board hexes). */
export function duelGunLaneHexes(
  aircraft: Pick<AircraftState, "hex" | "heading">,
  profile: Pick<DuelProfile, "gunEdgeRange" | "gunRange">,
): Hex[] {
  const range = profile.gunRange;
  const hexes: Hex[] = [];
  for (let dq = -range; dq <= range; dq += 1) {
    for (let dr = Math.max(-range, -dq - range); dr <= Math.min(range, -dq + range); dr += 1) {
      const target = { q: aircraft.hex.q + dq, r: aircraft.hex.r + dr };
      if (isInDuelGunLane(aircraft.hex, aircraft.heading, target, profile.gunEdgeRange, range)) {
        hexes.push(target);
      }
    }
  }
  return hexes;
}

/** Initiative of one aircraft: its best positional advantage over any living enemy. */
export function duelInitiative(state: DuelState, aircraft: AircraftState): number {
  let best = 0;
  for (const enemy of livingAircraft(state.battle)) {
    if (enemy.side === aircraft.side) {
      continue;
    }
    let score = 0;
    if (
      hexDistance(aircraft.hex, enemy.hex) <= DUEL_TUNING.tailInitiativeRange &&
      isInForwardArc(aircraft.hex, aircraft.heading, enemy.hex) &&
      classifyTargetAspect(aircraft.hex, enemy.hex, enemy.heading) === "tail"
    ) {
      score += DUEL_TUNING.tailInitiative;
    }
    if (aircraft.altitude > enemy.altitude) {
      score += DUEL_TUNING.altitudeInitiative;
    }
    best = Math.max(best, score);
  }
  return best;
}

/**
 * Activation order for the current round: lowest initiative first. Ties alternate
 * by round (allied first on odd rounds, central first on even), then by id.
 */
export function duelActivationOrder(state: DuelState): string[] {
  const firstSide = state.round % 2 === 1 ? "allied" : "central";
  return livingAircraft(state.battle)
    .map((aircraft) => ({ aircraft, initiative: duelInitiative(state, aircraft) }))
    .sort(
      (a, b) =>
        a.initiative - b.initiative ||
        Number(b.aircraft.side === firstSide) - Number(a.aircraft.side === firstSide) ||
        a.aircraft.id.localeCompare(b.aircraft.id),
    )
    .map((entry) => entry.aircraft.id);
}

export function duelMoveOptions(
  state: DuelState,
  aircraftId: string,
  getProfile: GetDuelProfile,
): DuelMoveOption[] {
  const aircraft = getAircraft(state.battle, aircraftId);
  if (aircraft === undefined || aircraft.destroyed || aircraft.disengaged) {
    return [];
  }
  const profile = getProfile(aircraft.typeId);
  if (profile === undefined) {
    return [];
  }
  const { columns, rows } = state.battle;
  const options: DuelMoveOption[] = [];
  for (const maneuverId of profile.maneuverIds) {
    const maneuver = getManeuver(maneuverId);
    if (maneuver === undefined) {
      continue;
    }
    const result = calculateManeuverPath(
      {
        hex: aircraft.hex,
        heading: aircraft.heading,
        altitude: aircraft.altitude,
        energy: ENERGY_MAX,
      },
      maneuver,
      profile.agility,
    );
    if (result === undefined) {
      continue;
    }
    const occupied = livingAircraft(state.battle).some(
      (other) =>
        other.id !== aircraft.id &&
        hexEquals(other.hex, result.final.hex) &&
        other.altitude === result.final.altitude,
    );
    if (occupied) {
      continue;
    }
    const leavesBoard = result.steps.some((step) => !isOnBattleBoard(step.hex, columns, rows));
    options.push({ maneuverId, result, leavesBoard });
  }
  const onBoard = options.filter((option) => !option.leavesBoard);
  return onBoard.length > 0 ? onBoard : options;
}

/** Shots every living gun takes at the current positions (mover first, then by id). */
export function duelShots(
  state: DuelState,
  getProfile: GetDuelProfile,
  firstShooterId?: string,
): DuelShot[] {
  const shooters = livingAircraft(state.battle).sort(
    (a, b) =>
      Number(b.id === firstShooterId) - Number(a.id === firstShooterId) || a.id.localeCompare(b.id),
  );
  const shots: DuelShot[] = [];
  for (const shooter of shooters) {
    const profile = getProfile(shooter.typeId);
    if (profile === undefined) {
      continue;
    }
    let best: DuelShot | undefined;
    for (const target of livingAircraft(state.battle)) {
      if (target.side === shooter.side) {
        continue;
      }
      if (Math.abs(target.altitude - shooter.altitude) > DUEL_TUNING.maxAltitudeDelta) {
        continue;
      }
      if (
        !isInDuelGunLane(
          shooter.hex,
          shooter.heading,
          target.hex,
          profile.gunEdgeRange,
          profile.gunRange,
        )
      ) {
        continue;
      }
      const tail = classifyTargetAspect(shooter.hex, target.hex, target.heading) === "tail";
      const onNose = rotateHex(hexSubtract(target.hex, shooter.hex), -shooter.heading).q === 0;
      const shot: DuelShot = {
        shooterId: shooter.id,
        targetId: target.id,
        range: hexDistance(shooter.hex, target.hex),
        quality: tail ? "excellent" : onNose ? "good" : "snapshot",
        damage: tail ? DUEL_TUNING.tailHitDamage : DUEL_TUNING.hitDamage,
      };
      if (
        best === undefined ||
        shot.damage > best.damage ||
        (shot.damage === best.damage && shot.range < best.range) ||
        (shot.damage === best.damage && shot.range === best.range && shot.targetId < best.targetId)
      ) {
        best = shot;
      }
    }
    if (best !== undefined) {
      shots.push(best);
    }
  }
  return shots;
}

export function applyDuelMove(
  state: DuelState,
  aircraftId: string,
  maneuverId: string,
  getProfile: GetDuelProfile,
): DuelMoveResult {
  if (activeDuelAircraftId(state) !== aircraftId) {
    throw new Error(`It is not ${aircraftId}'s move`);
  }
  const option = duelMoveOptions(state, aircraftId, getProfile).find(
    (entry) => entry.maneuverId === maneuverId,
  );
  if (option === undefined) {
    throw new Error(`Maneuver ${maneuverId} is not legal for ${aircraftId}`);
  }

  const next = cloneDuelState(state);
  const mover = getAircraft(next.battle, aircraftId);
  if (mover === undefined) {
    throw new Error(`Unknown aircraft ${aircraftId}`);
  }
  const events: BattleEvent[] = [];
  let from = { q: mover.hex.q, r: mover.hex.r };
  for (const [stepIndex, step] of option.result.steps.entries()) {
    events.push({
      type: "move",
      stepIndex,
      aircraftId,
      from,
      to: { q: step.hex.q, r: step.hex.r },
      heading: step.heading,
      altitude: step.altitude,
      energy: ENERGY_MAX,
    });
    from = { q: step.hex.q, r: step.hex.r };
  }
  const lastStep = option.result.steps.length - 1;
  mover.hex = { q: option.result.final.hex.q, r: option.result.final.hex.r };
  mover.heading = option.result.final.heading;
  mover.altitude = option.result.final.altitude;
  mover.energy = ENERGY_MAX;
  if (option.leavesBoard) {
    mover.disengaged = true;
    events.push({ type: "disengaged", aircraftId, hex: { ...mover.hex }, stepIndex: lastStep });
  }

  // All shots are taken from the same post-move picture, so a head-on pass hurts both.
  for (const shot of duelShots(next, getProfile, aircraftId)) {
    events.push({
      type: "fire",
      shooterId: shot.shooterId,
      targetId: shot.targetId,
      quality: shot.quality,
      range: shot.range,
      stepIndex: lastStep,
      weaponMountId: DUEL_MOUNT_ID,
      arc: "forward",
    });
    events.push({
      type: "hit",
      shooterId: shot.shooterId,
      targetId: shot.targetId,
      quality: shot.quality,
      stepIndex: lastStep,
    });
    next.hits[shot.targetId] = Math.max(0, (next.hits[shot.targetId] ?? 0) - shot.damage);
  }
  for (const aircraft of next.battle.aircraft) {
    if (!aircraft.destroyed && (next.hits[aircraft.id] ?? 0) <= 0) {
      aircraft.destroyed = true;
      events.push({
        type: "destroyed",
        aircraftId: aircraft.id,
        reason: "catastrophic",
        stepIndex: lastStep,
      });
    }
  }

  next.index += 1;
  normalizeTurn(next);
  return { state: next, events };
}

/** Skip aircraft that are out of the fight; start a new round when the order runs out. */
function normalizeTurn(state: DuelState): void {
  if (evaluateBattle(state.battle).outcome !== "ongoing") {
    state.battle.phase = "finished";
    return;
  }
  for (let guard = 0; guard < 4; guard += 1) {
    while (state.index < state.order.length) {
      const id = state.order[state.index];
      const aircraft = id === undefined ? undefined : getAircraft(state.battle, id);
      if (aircraft !== undefined && !aircraft.destroyed && !aircraft.disengaged) {
        return;
      }
      state.index += 1;
    }
    state.round += 1;
    state.battle.turn = state.round;
    state.order = duelActivationOrder(state);
    state.index = 0;
  }
}
