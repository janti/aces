import { getAircraft, isAircraftActive, type BattleState } from "./battle";
import { hexEquals, type Hex } from "./hex";
import { maneuversAllHaveTag } from "./maneuvers";

/** Objective lifecycle. Phaser only displays these; game-core owns transitions. */
export type ObjectiveStatus = "inactive" | "active" | "completed" | "failed";

export const OBJECTIVE_STATUSES: readonly ObjectiveStatus[] = [
  "inactive",
  "active",
  "completed",
  "failed",
];

/** Mission-level result. */
export type MissionOutcome = "ongoing" | "success" | "failure";

export const MISSION_OUTCOMES: readonly MissionOutcome[] = ["ongoing", "success", "failure"];

export type ObjectiveType = "reach_area" | "survive" | "return_to_area" | "photograph_area";

export const OBJECTIVE_TYPES: readonly ObjectiveType[] = [
  "reach_area",
  "survive",
  "return_to_area",
  "photograph_area",
];

/** Defaults for photography objectives when callers omit fields. */
export const PHOTOGRAPHY_TUNING = {
  defaultRequiredTurns: 2,
  defaultMinAltitude: 2,
  defaultMaxAltitude: 3,
  /** ManeuverDefinition.tags entry required for a counting photo turn. */
  stableTag: "photo-stable",
} as const;

/** Authoritative tactical area as an explicit hex set (not derived from pixels). */
export interface MissionAreaDefinition {
  readonly id: string;
  readonly hexes: readonly Hex[];
}

interface ObjectiveBase {
  readonly id: string;
  /**
   * Activate when every listed objective is `completed`.
   * Empty / omitted ⇒ active as soon as the mission starts.
   */
  readonly activatesWhen?: readonly string[];
}

/** Aircraft must occupy any hex in the named area while still active. */
export interface ReachAreaObjectiveDefinition extends ObjectiveBase {
  readonly type: "reach_area";
  readonly aircraftId: string;
  readonly areaId: string;
}

/**
 * Aircraft must remain active until every listed objective is completed.
 * Completes when those objectives are done and the aircraft is still alive.
 * Fails if the aircraft is destroyed (or otherwise inactive) first.
 */
export interface SurviveObjectiveDefinition extends ObjectiveBase {
  readonly type: "survive";
  readonly aircraftId: string;
  readonly untilObjectiveIds: readonly string[];
}

/** Same spatial rule as reach_area; typically gated behind photography / outbound objectives. */
export interface ReturnToAreaObjectiveDefinition extends ObjectiveBase {
  readonly type: "return_to_area";
  readonly aircraftId: string;
  readonly areaId: string;
}

/**
 * Accumulate successful photography turns over a target area.
 * Completing photos does **not** end the mission by itself — wire return/survive separately.
 */
export interface PhotographAreaObjectiveDefinition extends ObjectiveBase {
  readonly type: "photograph_area";
  readonly aircraftId: string;
  readonly areaId: string;
  /** Successful photo turns required (default: PHOTOGRAPHY_TUNING.defaultRequiredTurns). */
  readonly requiredTurns?: number;
  readonly minAltitude?: number;
  readonly maxAltitude?: number;
  /**
   * Every maneuver executed this turn must carry this tag (default: photo-stable).
   * Never hardcode maneuver ids in mission logic.
   */
  readonly requiredManeuverTag?: string;
}

export type ObjectiveDefinition =
  | ReachAreaObjectiveDefinition
  | SurviveObjectiveDefinition
  | ReturnToAreaObjectiveDefinition
  | PhotographAreaObjectiveDefinition;

export interface MissionDefinition {
  readonly id: string;
  readonly name: string;
  readonly areas: readonly MissionAreaDefinition[];
  readonly objectives: readonly ObjectiveDefinition[];
  /** All of these must be `completed` for mission success. */
  readonly successObjectiveIds: readonly string[];
  /**
   * If any of these are `failed`, the mission fails.
   * Defaults to every objective id when omitted.
   */
  readonly failureObjectiveIds?: readonly string[];
}

export interface ObjectiveState {
  readonly id: string;
  readonly status: ObjectiveStatus;
  /** Progress counter (e.g. successful photography turns). Omitted when unused. */
  readonly progress?: number;
}

export interface MissionState {
  readonly missionId: string;
  readonly outcome: MissionOutcome;
  readonly objectives: readonly ObjectiveState[];
}

/**
 * Per-turn inputs that are not stored on BattleState.
 * Call after resolveTurn with the maneuvers each aircraft just flew.
 */
export interface MissionEvaluationContext {
  readonly maneuversThisTurn?: Readonly<Record<string, readonly string[]>>;
}

export function createMissionState(definition: MissionDefinition): MissionState {
  validateMissionDefinition(definition);
  return {
    missionId: definition.id,
    outcome: "ongoing",
    objectives: definition.objectives.map((objective) => ({
      id: objective.id,
      status: initialStatus(objective),
      ...(objective.type === "photograph_area" ? { progress: 0 } : {}),
    })),
  };
}

/**
 * Pure evaluation: advances objective statuses from `battle` (+ optional turn context),
 * then derives mission outcome. Idempotent for a fixed (definition, mission, battle, context) tuple.
 */
export function evaluateMission(
  definition: MissionDefinition,
  mission: MissionState,
  battle: BattleState,
  context: MissionEvaluationContext = {},
): MissionState {
  validateMissionDefinition(definition);
  if (mission.missionId !== definition.id) {
    throw new Error(
      `Mission state id "${mission.missionId}" does not match definition "${definition.id}"`,
    );
  }
  if (mission.outcome !== "ongoing") {
    return cloneMissionState(mission);
  }

  const objectives = mission.objectives.map((entry) => ({ ...entry }));
  /** One photo credit per objective per evaluateMission call (activation loop must not double-count). */
  const photoCreditApplied = new Set<string>();
  let changed = true;
  // Activation can unlock in chains within one evaluation pass.
  while (changed) {
    changed = false;
    const statusById = objectiveStatusMap(objectives);

    for (let i = 0; i < objectives.length; i += 1) {
      const current = objectives[i];
      const def = definition.objectives.find((item) => item.id === current?.id);
      if (current === undefined || def === undefined) {
        continue;
      }
      if (current.status === "inactive" && prerequisitesMet(def, statusById)) {
        objectives[i] = {
          id: current.id,
          status: "active",
          ...(def.type === "photograph_area"
            ? { progress: current.progress ?? 0 }
            : current.progress !== undefined
              ? { progress: current.progress }
              : {}),
        };
        changed = true;
        continue;
      }
      if (current.status !== "active") {
        continue;
      }
      const next = evaluateActiveObjective(
        def,
        definition,
        battle,
        statusById,
        current,
        context,
        photoCreditApplied,
      );
      if (next.status !== current.status || next.progress !== current.progress) {
        objectives[i] = next;
        changed = true;
      }
    }
  }

  const outcome = deriveMissionOutcome(definition, objectives);
  return {
    missionId: definition.id,
    outcome,
    objectives,
  };
}

export function getObjectiveState(
  mission: MissionState,
  objectiveId: string,
): ObjectiveState | undefined {
  return mission.objectives.find((entry) => entry.id === objectiveId);
}

export function getMissionArea(
  definition: MissionDefinition,
  areaId: string,
): MissionAreaDefinition | undefined {
  return definition.areas.find((area) => area.id === areaId);
}

export function isHexInMissionArea(
  definition: MissionDefinition,
  areaId: string,
  hex: Hex,
): boolean {
  const area = getMissionArea(definition, areaId);
  if (area === undefined) {
    return false;
  }
  return area.hexes.some((candidate) => hexEquals(candidate, hex));
}

/** Inclusive axial rectangle helper for building area hex lists in tests and data. */
export function axialRectangle(
  minQ: number,
  maxQ: number,
  minR: number,
  maxR: number,
): Hex[] {
  const hexes: Hex[] = [];
  for (let q = minQ; q <= maxQ; q += 1) {
    for (let r = minR; r <= maxR; r += 1) {
      hexes.push({ q, r });
    }
  }
  return hexes;
}

export function cloneMissionState(state: MissionState): MissionState {
  return JSON.parse(JSON.stringify(state)) as MissionState;
}

export function serializeMissionState(state: MissionState): string {
  return JSON.stringify(state);
}

export function deserializeMissionState(json: string): MissionState {
  return JSON.parse(json) as MissionState;
}

export function requiredPhotoTurns(objective: PhotographAreaObjectiveDefinition): number {
  return Math.max(1, objective.requiredTurns ?? PHOTOGRAPHY_TUNING.defaultRequiredTurns);
}

/**
 * Short HUD / briefing line for an objective (presentation may display; must not decide outcomes).
 * Examples: `REACH TARGET`, `PHOTOGRAPHY 1/2`, `PHOTOGRAPHY COMPLETE`, `RETURN HOME`.
 */
export function missionObjectiveLabel(
  definition: ObjectiveDefinition,
  state: ObjectiveState,
): string {
  if (definition.type === "photograph_area") {
    const required = requiredPhotoTurns(definition);
    const current = state.progress ?? 0;
    if (state.status === "completed") {
      return "PHOTOGRAPHY COMPLETE";
    }
    if (state.status === "failed") {
      return "PHOTOGRAPHY FAILED";
    }
    if (state.status === "inactive") {
      return "PHOTOGRAPHY";
    }
    return `PHOTOGRAPHY ${String(current)}/${String(required)}`;
  }

  const title =
    definition.type === "reach_area"
      ? "REACH TARGET"
      : definition.type === "return_to_area"
        ? "RETURN HOME"
        : "SURVIVE";

  if (state.status === "completed") {
    return `${title} — DONE`;
  }
  if (state.status === "failed") {
    return `${title} — FAILED`;
  }
  return title;
}

function initialStatus(objective: ObjectiveDefinition): ObjectiveStatus {
  const required = objective.activatesWhen ?? [];
  if (required.length === 0) {
    return "active";
  }
  return "inactive";
}

function prerequisitesMet(
  objective: ObjectiveDefinition,
  statusById: ReadonlyMap<string, ObjectiveStatus>,
): boolean {
  const required = objective.activatesWhen ?? [];
  return required.every((id) => statusById.get(id) === "completed");
}

function evaluateActiveObjective(
  objective: ObjectiveDefinition,
  definition: MissionDefinition,
  battle: BattleState,
  statusById: ReadonlyMap<string, ObjectiveStatus>,
  current: ObjectiveState,
  context: MissionEvaluationContext,
  photoCreditApplied: Set<string>,
): ObjectiveState {
  const aircraft = getAircraft(battle, objective.aircraftId);
  if (aircraft === undefined || !isAircraftActive(aircraft)) {
    return {
      id: current.id,
      status: "failed",
      ...(current.progress !== undefined ? { progress: current.progress } : {}),
    };
  }

  if (objective.type === "survive") {
    const untilDone = objective.untilObjectiveIds.every(
      (id) => statusById.get(id) === "completed",
    );
    return { id: current.id, status: untilDone ? "completed" : "active" };
  }

  if (objective.type === "reach_area" || objective.type === "return_to_area") {
    if (isHexInMissionArea(definition, objective.areaId, aircraft.hex)) {
      return { id: current.id, status: "completed" };
    }
    return { id: current.id, status: "active" };
  }

  if (objective.type === "photograph_area") {
    return evaluatePhotographArea(
      objective,
      definition,
      battle,
      current,
      context,
      photoCreditApplied,
    );
  }

  return { id: current.id, status: "active" };
}

function evaluatePhotographArea(
  objective: PhotographAreaObjectiveDefinition,
  definition: MissionDefinition,
  battle: BattleState,
  current: ObjectiveState,
  context: MissionEvaluationContext,
  photoCreditApplied: Set<string>,
): ObjectiveState {
  const aircraft = getAircraft(battle, objective.aircraftId);
  if (aircraft === undefined || !isAircraftActive(aircraft)) {
    return {
      id: current.id,
      status: "failed",
      progress: current.progress ?? 0,
    };
  }

  const required = requiredPhotoTurns(objective);
  let progress = current.progress ?? 0;
  if (progress >= required) {
    return { id: current.id, status: "completed", progress };
  }

  const maneuvers = context.maneuversThisTurn?.[objective.aircraftId];
  if (
    !photoCreditApplied.has(objective.id) &&
    maneuvers !== undefined &&
    qualifiesPhotographyTurn(objective, definition, aircraft.hex, aircraft.altitude, maneuvers)
  ) {
    progress += 1;
    photoCreditApplied.add(objective.id);
  }

  if (progress >= required) {
    return { id: current.id, status: "completed", progress };
  }
  return { id: current.id, status: "active", progress };
}

export function qualifiesPhotographyTurn(
  objective: PhotographAreaObjectiveDefinition,
  definition: MissionDefinition,
  hex: Hex,
  altitude: number,
  maneuverIds: readonly string[],
): boolean {
  if (!isHexInMissionArea(definition, objective.areaId, hex)) {
    return false;
  }
  const minAlt = objective.minAltitude ?? PHOTOGRAPHY_TUNING.defaultMinAltitude;
  const maxAlt = objective.maxAltitude ?? PHOTOGRAPHY_TUNING.defaultMaxAltitude;
  if (altitude < minAlt || altitude > maxAlt) {
    return false;
  }
  const tag = objective.requiredManeuverTag ?? PHOTOGRAPHY_TUNING.stableTag;
  return maneuversAllHaveTag(maneuverIds, tag);
}

function deriveMissionOutcome(
  definition: MissionDefinition,
  objectives: readonly ObjectiveState[],
): MissionOutcome {
  const statusById = objectiveStatusMap(objectives);
  const failureIds = definition.failureObjectiveIds ?? definition.objectives.map((o) => o.id);

  if (failureIds.some((id) => statusById.get(id) === "failed")) {
    return "failure";
  }
  if (definition.successObjectiveIds.every((id) => statusById.get(id) === "completed")) {
    return "success";
  }
  return "ongoing";
}

function objectiveStatusMap(
  objectives: readonly ObjectiveState[],
): Map<string, ObjectiveStatus> {
  return new Map(objectives.map((entry) => [entry.id, entry.status]));
}

function validateMissionDefinition(definition: MissionDefinition): void {
  if (definition.objectives.length === 0) {
    throw new Error(`Mission "${definition.id}" has no objectives`);
  }

  const objectiveIds = new Set<string>();
  for (const objective of definition.objectives) {
    if (objectiveIds.has(objective.id)) {
      throw new Error(`Duplicate objective id "${objective.id}" in mission "${definition.id}"`);
    }
    objectiveIds.add(objective.id);
  }

  const areaIds = new Set(definition.areas.map((area) => area.id));
  for (const objective of definition.objectives) {
    if (
      objective.type === "reach_area" ||
      objective.type === "return_to_area" ||
      objective.type === "photograph_area"
    ) {
      if (!areaIds.has(objective.areaId)) {
        throw new Error(
          `Objective "${objective.id}" references unknown area "${objective.areaId}"`,
        );
      }
    }
    if (objective.type === "photograph_area") {
      const required = objective.requiredTurns ?? PHOTOGRAPHY_TUNING.defaultRequiredTurns;
      if (required < 1) {
        throw new Error(`Photograph objective "${objective.id}" requiredTurns must be ≥ 1`);
      }
      const minAlt = objective.minAltitude ?? PHOTOGRAPHY_TUNING.defaultMinAltitude;
      const maxAlt = objective.maxAltitude ?? PHOTOGRAPHY_TUNING.defaultMaxAltitude;
      if (minAlt > maxAlt) {
        throw new Error(`Photograph objective "${objective.id}" minAltitude > maxAltitude`);
      }
    }
    if (objective.type === "survive") {
      for (const untilId of objective.untilObjectiveIds) {
        if (!objectiveIds.has(untilId)) {
          throw new Error(
            `Survive objective "${objective.id}" references unknown objective "${untilId}"`,
          );
        }
      }
    }
    for (const prereq of objective.activatesWhen ?? []) {
      if (!objectiveIds.has(prereq)) {
        throw new Error(
          `Objective "${objective.id}" activatesWhen unknown objective "${prereq}"`,
        );
      }
    }
  }

  for (const successId of definition.successObjectiveIds) {
    if (!objectiveIds.has(successId)) {
      throw new Error(
        `Mission "${definition.id}" successObjectiveIds references unknown "${successId}"`,
      );
    }
  }

  for (const failureId of definition.failureObjectiveIds ?? []) {
    if (!objectiveIds.has(failureId)) {
      throw new Error(
        `Mission "${definition.id}" failureObjectiveIds references unknown "${failureId}"`,
      );
    }
  }
}
