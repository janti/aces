/**
 * Duel mode ("air chess"): alternating, deterministic, full-information rules.
 *
 * - The sides alternate like chess. On its turn a side picks any of its aircraft
 *   that has not moved yet this round and flies one maneuver with it.
 * - A round ends when every living aircraft has moved once. If one side runs out
 *   of unmoved aircraft first, the other side flies its remaining ones in a row.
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
  type Side,
} from "./battle";
import { isOnBattleBoard } from "./board";
import type { BattleEvent } from "./events";
import { classifyTargetAspect, type ShotQuality } from "./firing";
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
} as const;

export interface DuelState {
  battle: BattleState;
  /** Remaining hit points per aircraft id. */
  hits: Record<string, number>;
  round: number;
  /** Side whose turn it is. */
  toMove: Side;
  /** Aircraft that have already moved this round. */
  moved: string[];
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
  const state: DuelState = {
    battle: copy,
    hits,
    round: 1,
    toMove: "allied",
    moved: [],
  };
  normalizeTurn(state);
  return state;
}

export function cloneDuelState(state: DuelState): DuelState {
  return {
    battle: cloneBattleState(state.battle),
    hits: { ...state.hits },
    round: state.round,
    toMove: state.toMove,
    moved: [...state.moved],
  };
}

/** Side whose turn it is, or undefined when the duel is over. */
export function duelSideToMove(state: DuelState): Side | undefined {
  return state.battle.phase === "finished" ? undefined : state.toMove;
}

/** Aircraft the side to move may fly now (living, not yet moved this round), by id. */
export function duelMovableAircraft(state: DuelState): AircraftState[] {
  if (state.battle.phase === "finished") {
    return [];
  }
  return unmoved(state, state.toMove);
}

function unmoved(state: DuelState, side: Side): AircraftState[] {
  return livingAircraft(state.battle, side)
    .filter((aircraft) => !state.moved.includes(aircraft.id))
    .sort((a, b) => a.id.localeCompare(b.id));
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

/**
 * Aircraft of the other side that the side to move could hit with at least one
 * of its legal moves. Used for "the enemy can answer this" hints.
 */
export function duelReplyTargets(state: DuelState, getProfile: GetDuelProfile): Set<string> {
  const targets = new Set<string>();
  const side = duelSideToMove(state);
  if (side === undefined) {
    return targets;
  }
  for (const aircraft of duelMovableAircraft(state)) {
    for (const option of duelMoveOptions(state, aircraft.id, getProfile)) {
      const { events } = applyDuelMove(state, aircraft.id, option.maneuverId, getProfile);
      for (const event of events) {
        if (event.type === "fire" && getAircraft(state.battle, event.shooterId)?.side === side) {
          targets.add(event.targetId);
        }
      }
    }
  }
  return targets;
}

/**
 * How many moves the side to move will make in a row before the other side
 * moves again: 1 normally, more when the other side has no unmoved aircraft left
 * this round (it is outnumbered), 0 when the duel is over.
 */
export function duelMovesInARow(state: DuelState): number {
  const side = duelSideToMove(state);
  if (side === undefined) {
    return 0;
  }
  return unmoved(state, opposite(side)).length > 0 ? 1 : unmoved(state, side).length;
}

/**
 * Aircraft of `side` that the other side could hit the next time it gets to
 * move: one move by any enemy aircraft that may fly then, each checked on its
 * own from the current picture. That is the enemy's unmoved aircraft, or all of
 * them when it will only move again in a new round. When the enemy flies several
 * aircraft in a row, each of them is covered. Works whoever is to move now.
 */
export function duelNextReplyTargets(
  state: DuelState,
  side: Side,
  getProfile: GetDuelProfile,
): Set<string> {
  if (state.battle.phase === "finished") {
    return new Set();
  }
  const enemy = opposite(side);
  const fresh = unmoved(state, enemy);
  const flyers = fresh.length > 0 ? fresh : livingAircraft(state.battle, enemy);
  const probe: DuelState = {
    ...cloneDuelState(state),
    toMove: enemy,
    moved: state.moved.filter((id) => !flyers.some((aircraft) => aircraft.id === id)),
  };
  return new Set(
    [...duelReplyTargets(probe, getProfile)].filter(
      (id) => getAircraft(state.battle, id)?.side === side,
    ),
  );
}

/**
 * Hexes `side` could cover with a gun lane after its next move: the union of the
 * lanes at every end pose of every aircraft that may fly next (its unmoved ones,
 * or all of them when a new round is about to start). Ignores altitude.
 */
export function duelReachHexes(state: DuelState, side: Side, getProfile: GetDuelProfile): Hex[] {
  if (state.battle.phase === "finished") {
    return [];
  }
  const fresh = unmoved(state, side);
  const flyers = fresh.length > 0 ? fresh : livingAircraft(state.battle, side);
  const seen = new Map<string, Hex>();
  for (const aircraft of flyers) {
    const profile = getProfile(aircraft.typeId);
    if (profile === undefined) {
      continue;
    }
    for (const option of duelMoveOptions(state, aircraft.id, getProfile)) {
      const pose = { hex: option.result.final.hex, heading: option.result.final.heading };
      for (const cell of duelGunLaneHexes(pose, profile)) {
        seen.set(`${String(cell.q)},${String(cell.r)}`, cell);
      }
    }
  }
  return [...seen.values()];
}

export function applyDuelMove(
  state: DuelState,
  aircraftId: string,
  maneuverId: string,
  getProfile: GetDuelProfile,
): DuelMoveResult {
  if (!duelMovableAircraft(state).some((aircraft) => aircraft.id === aircraftId)) {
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

  next.moved.push(aircraftId);
  const moverSide = next.toMove;
  next.toMove = opposite(next.toMove);
  normalizeTurn(next, moverSide);
  return { state: next, events };
}

function opposite(side: Side): Side {
  return side === "allied" ? "central" : "allied";
}

/**
 * Hand the turn to a side that can move: the other side if it has unmoved
 * aircraft, else the same side again; when nobody can, start a new round.
 */
function normalizeTurn(state: DuelState, lastSide?: Side): void {
  if (evaluateBattle(state.battle).outcome !== "ongoing") {
    state.battle.phase = "finished";
    return;
  }
  if (unmoved(state, state.toMove).length > 0) {
    return;
  }
  const other = opposite(state.toMove);
  if (unmoved(state, other).length > 0) {
    state.toMove = other;
    return;
  }
  // Round over: the side that did not move last starts the next one.
  state.round += 1;
  state.battle.turn = state.round;
  state.moved = [];
  if (lastSide !== undefined) {
    state.toMove = opposite(lastSide);
  }
  if (livingAircraft(state.battle, state.toMove).length === 0) {
    state.toMove = opposite(state.toMove);
  }
}
