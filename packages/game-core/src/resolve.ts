import { cloneBattleState, livingAircraft, type AircraftState, type BattleState, type Side } from "./battle";
import { isOnBattleBoard } from "./board";
import { resolveShot } from "./combat";
import type { BattleEvent, TurnResult } from "./events";
import {
  FIRING_TUNING,
  evaluateFiringOpportunities,
  pickBestFiringOpportunity,
  type FiringOpportunity,
} from "./firing";
import type { Hex } from "./hex";
import { calculateManeuverPath, getManeuver, type ManeuverResult, type ManeuverStep } from "./maneuvers";
import { orderFor, type AircraftOrder } from "./orders";
import { evaluateBattle } from "./outcome";
import type { SeededRng } from "./rng";
import { clampAmmo } from "./tuning";

export interface AircraftCapabilities {
  agility: number;
  maneuverIds: readonly string[];
}

export type GetAircraftCapabilities = (typeId: string) => AircraftCapabilities | undefined;

export function hasCompleteOrders(
  state: BattleState,
  side: Side,
  orders: readonly AircraftOrder[],
): boolean {
  const required = livingAircraft(state, side);
  return required.length > 0 && required.every((aircraft) => orderFor(orders, aircraft.id) !== undefined);
}

/**
 * Resolves one simultaneous turn. Clones input state; never mutates it.
 *
 * Shorter maneuvers hold their final pose while longer ones finish remaining steps.
 *
 * Collision: after each synchronized step, if two or more living aircraft share a hex
 * at the same altitude, the lexicographically smallest aircraft id keeps the hex.
 * Others revert to their hex from the start of that step. Heading, altitude, and
 * energy still follow the attempted maneuver step.
 */
export function resolveTurn(
  battleState: BattleState,
  playerOrders: readonly AircraftOrder[],
  enemyOrders: readonly AircraftOrder[],
  rng: SeededRng,
  getCapabilities: GetAircraftCapabilities,
): TurnResult {
  const next = cloneBattleState(battleState);
  const events: BattleEvent[] = [{ type: "turn-started", turn: next.turn }];
  const orders = [...playerOrders, ...enemyOrders];
  const working = next.aircraft.map(cloneAircraft);
  const previous = new Map(working.map((aircraft) => [aircraft.id, poseFrom(aircraft)]));
  const paths = new Map<string, ManeuverResult>();

  let maxSteps = 0;
  for (const aircraft of working) {
    if (aircraft.destroyed || aircraft.disengaged) {
      continue;
    }
    const path = pathForOrder(aircraft, orderFor(orders, aircraft.id), getCapabilities);
    if (path !== undefined) {
      paths.set(aircraft.id, path);
      maxSteps = Math.max(maxSteps, path.steps.length);
    }
  }

  for (let stepIndex = 0; stepIndex < maxSteps; stepIndex += 1) {
    const intended = new Map<string, ManeuverStep>();
    for (const aircraft of working) {
      if (aircraft.destroyed || aircraft.disengaged) {
        continue;
      }
      const start = previous.get(aircraft.id);
      if (start === undefined) {
        continue;
      }
      intended.set(aircraft.id, poseAt(paths.get(aircraft.id), start, stepIndex));
    }

    const resolved = applyCollisions(intended, previous, stepIndex, events);

    for (const aircraft of working) {
      const pose = resolved.get(aircraft.id);
      const from = previous.get(aircraft.id);
      if (pose === undefined || from === undefined) {
        continue;
      }
      events.push({
        type: "move",
        stepIndex,
        aircraftId: aircraft.id,
        from: copyHex(from.hex),
        to: copyHex(pose.hex),
        heading: pose.heading,
        altitude: pose.altitude,
        energy: pose.energy,
      });
      applyPose(aircraft, pose);
      previous.set(aircraft.id, pose);
      if (!isOnBattleBoard(aircraft.hex, next.columns, next.rows)) {
        aircraft.disengaged = true;
        events.push({
          type: "disengaged",
          aircraftId: aircraft.id,
          hex: copyHex(aircraft.hex),
          stepIndex,
        });
      }
    }

    resolveFiring(working, stepIndex, events, rng);
  }

  next.aircraft = working;
  next.phase = evaluateBattle(next).outcome === "ongoing" ? "planning" : "finished";
  events.push({ type: "turn-ended", turn: next.turn });
  if (next.phase === "planning") {
    next.turn += 1;
  }

  return { state: next, events };
}

function pathForOrder(
  aircraft: AircraftState,
  order: AircraftOrder | undefined,
  getCapabilities: GetAircraftCapabilities,
): ManeuverResult | undefined {
  if (order === undefined) {
    return undefined;
  }
  const capabilities = getCapabilities(aircraft.typeId);
  const maneuver = getManeuver(order.maneuverId);
  if (capabilities === undefined || maneuver === undefined) {
    return undefined;
  }
  if (!capabilities.maneuverIds.includes(maneuver.id)) {
    return undefined;
  }
  return calculateManeuverPath(aircraft, maneuver, capabilities.agility);
}

function poseAt(
  path: ManeuverResult | undefined,
  start: ManeuverStep,
  stepIndex: number,
): ManeuverStep {
  if (path === undefined || path.steps.length === 0) {
    return start;
  }
  const step = path.steps[Math.min(stepIndex, path.steps.length - 1)];
  if (step === undefined) {
    return start;
  }
  return {
    hex: copyHex(step.hex),
    heading: step.heading,
    altitude: step.altitude,
    energy: step.energy,
  };
}

function applyCollisions(
  intended: Map<string, ManeuverStep>,
  previous: Map<string, ManeuverStep>,
  stepIndex: number,
  events: BattleEvent[],
): Map<string, ManeuverStep> {
  const resolved = new Map(intended);
  const groups = new Map<string, string[]>();

  for (const [aircraftId, pose] of intended) {
    const key = occupancyKey(pose.hex, pose.altitude);
    const group = groups.get(key) ?? [];
    group.push(aircraftId);
    groups.set(key, group);
  }

  for (const [, aircraftIds] of groups) {
    if (aircraftIds.length < 2) {
      continue;
    }
    const ranked = [...aircraftIds].sort((a, b) => a.localeCompare(b));
    const winnerId = ranked[0];
    if (winnerId === undefined) {
      continue;
    }
    const displacedIds = ranked.slice(1);
    for (const displacedId of displacedIds) {
      const prior = previous.get(displacedId);
      const attempted = intended.get(displacedId);
      if (prior === undefined || attempted === undefined) {
        continue;
      }
      resolved.set(displacedId, { ...attempted, hex: copyHex(prior.hex) });
    }
    const winnerPose = intended.get(winnerId);
    if (winnerPose !== undefined) {
      events.push({
        type: "collision",
        stepIndex,
        hex: copyHex(winnerPose.hex),
        altitude: winnerPose.altitude,
        winnerId,
        displacedIds,
      });
    }
  }

  return resolved;
}

function occupancyKey(hexPos: Hex, altitude: number): string {
  return `${String(hexPos.q)}:${String(hexPos.r)}:${String(altitude)}`;
}

function resolveFiring(
  aircraft: AircraftState[],
  stepIndex: number,
  events: BattleEvent[],
  rng: SeededRng,
): void {
  const cost = FIRING_TUNING.ammoPerShot;
  const living = aircraft
    .filter((item) => !item.destroyed && !item.disengaged)
    .sort((a, b) => a.id.localeCompare(b.id));
  const shots: FiringOpportunity[] = [];

  for (const shooter of living) {
    if (shooter.ammo < cost) {
      continue;
    }
    const best = pickBestFiringOpportunity(evaluateFiringOpportunities(shooter, living));
    if (best === undefined) {
      continue;
    }
    shots.push(best);
    shooter.ammo = clampAmmo(shooter.ammo - cost);
  }

  for (const shot of shots) {
    events.push({
      type: "fire",
      shooterId: shot.shooterId,
      targetId: shot.targetId,
      quality: shot.quality,
      range: shot.range,
      stepIndex,
    });
    const target = aircraft.find((item) => item.id === shot.targetId);
    if (target === undefined || target.destroyed) {
      continue;
    }
    events.push(
      ...resolveShot(target, shot.quality, rng, {
        shooterId: shot.shooterId,
        stepIndex,
      }),
    );
  }
}

function poseFrom(aircraft: AircraftState): ManeuverStep {
  return {
    hex: copyHex(aircraft.hex),
    heading: aircraft.heading,
    altitude: aircraft.altitude,
    energy: aircraft.energy,
  };
}

function applyPose(aircraft: AircraftState, pose: ManeuverStep): void {
  aircraft.hex = copyHex(pose.hex);
  aircraft.heading = pose.heading;
  aircraft.altitude = pose.altitude;
  aircraft.energy = pose.energy;
}

function cloneAircraft(aircraft: AircraftState): AircraftState {
  return {
    ...aircraft,
    hex: copyHex(aircraft.hex),
    damage: { ...aircraft.damage },
  };
}

function copyHex(hexPos: Hex): Hex {
  return { q: hexPos.q, r: hexPos.r };
}
