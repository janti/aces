export {
  DIRECTIONS,
  HEX_ORIENTATION,
  getDirectionVector,
  getNeighbor,
  getNeighbors,
  hex,
  hexAdd,
  hexDistance,
  hexEquals,
  hexLine,
  hexSubtract,
  rotateDirection,
  rotateHex,
} from "./hex";

export type { Direction, Hex } from "./hex";

export {
  ALTITUDE_MAX,
  ALTITUDE_MIN,
  AMMO_MIN,
  COMPONENT_DAMAGE_MAX,
  COMPONENT_DAMAGE_MIN,
  ENERGY_MAX,
  ENERGY_MIN,
  clampAltitude,
  clampAmmo,
  clampComponentDamage,
  clampEnergy,
  clampInt,
} from "./tuning";

export {
  ALL_DAMAGE_COMPONENTS,
  BATTLE_PHASES,
  CREW_DAMAGE_COMPONENTS,
  DAMAGE_COMPONENTS,
  SIDES,
  aircraftAt,
  cloneBattleState,
  createAircraft,
  createBattle,
  createDamageState,
  getAircraft,
  isAircraftActive,
  livingAircraft,
} from "./battle";

export type {
  AircraftDraft,
  AircraftState,
  BattleDraft,
  BattlePhase,
  BattleState,
  DamageComponent,
  DamageState,
  Side,
} from "./battle";

export {
  BANK_LEFT_DIVE,
  BANK_RIGHT_DIVE,
  CLIMB,
  DIVE,
  FULL_THROTTLE,
  GENTLE_LEFT,
  GENTLE_RIGHT,
  HARD_LEFT,
  HARD_RIGHT,
  IMMELMANN,
  MANEUVER_TUNING,
  PROTOTYPE_MANEUVERS,
  PROTOTYPE_MANEUVER_IDS,
  SLIP_LEFT,
  SLIP_RIGHT,
  STRAIGHT,
  TIGHT_LEFT,
  TIGHT_RIGHT,
  availableManeuvers,
  calculateManeuverPath,
  calculateManeuverQueuePath,
  getManeuver,
  isManeuverLegal,
  maneuverHasTag,
  maneuversAllHaveTag,
  resolveEnergyDelta,
} from "./maneuvers";

export type {
  ManeuverDefinition,
  ManeuverPose,
  ManeuverPrimitive,
  ManeuverResult,
  ManeuverStep,
  ManeuverTag,
} from "./maneuvers";

export {
  axialToOddQOffset,
  battleBoardHexes,
  frontLineRows,
  isOnBattleBoard,
  oddQOffsetToAxial,
} from "./board";
export type { FrontLineRows } from "./board";

export { createRng, createSequenceRng } from "./rng";
export type { SeededRng } from "./rng";

export {
  FIRE_DISCIPLINES,
  isOrderComplete,
  orderFor,
  orderManeuverCount,
  singleManeuverOrder,
} from "./orders";
export type { AircraftOrder, FireDiscipline } from "./orders";

export type {
  BattleEvent,
  DamageEvent,
  DestroyedEvent,
  DestroyedReason,
  DisengagedEvent,
  FireEvent,
  HitEvent,
  MissEvent,
  TurnResult,
} from "./events";

export {
  disciplineAllows,
  hasCompleteOrders,
  resolveTurn,
} from "./resolve";
export type { AircraftCapabilities, GetAircraftCapabilities } from "./resolve";

export {
  DAMAGE_TUNING,
  effectiveAgility,
  resolveShot,
  wouldDestroyCatastrophically,
  wouldHit,
} from "./combat";
export type { ShotMeta } from "./combat";

export {
  evaluateBattle,
  opposingSide,
  sideExit,
} from "./outcome";
export type { BattleOutcome, BattleResult, SideExit } from "./outcome";

export { spawnColumnMargin, spawnForces, SPAWN_TUNING } from "./spawn";
export type { SpawnForce, SpawnLayout, SpawnMember, SpawnTuning } from "./spawn";

export {
  FIRING_TUNING,
  classifyTargetAspect,
  evaluateFiringOpportunities,
  evaluateFiringOpportunity,
  firingArcHexes,
  isInForwardArc,
  isInGunLane,
  isInRearArc,
  isInWeaponArc,
  pickBestFiringOpportunity,
  weaponArcHexes,
  weaponFacing,
} from "./firing";
export type {
  AttackAngle,
  FiringContext,
  FiringOpportunity,
  ShotQuality,
  TargetAspect,
} from "./firing";

export {
  DEFAULT_FORWARD_MOUNT,
  OBSERVER_INCAPACITATE_LEVEL,
  WEAPON_AMMO_PER_SHOT,
  ammoForPool,
  canUseWeaponMount,
  isObserverIncapacitated,
  resolveWeaponMounts,
  spendAmmo,
} from "./weapons";
export type {
  WeaponAmmoPool,
  WeaponArc,
  WeaponMountDefinition,
  WeaponMountKind,
} from "./weapons";

export {
  OBJECTIVE_STATUSES,
  OBJECTIVE_TYPES,
  MISSION_OUTCOMES,
  PHOTOGRAPHY_TUNING,
  axialRectangle,
  cloneMissionState,
  createMissionState,
  deserializeMissionState,
  evaluateMission,
  getMissionArea,
  getObjectiveState,
  isHexInMissionArea,
  missionObjectiveLabel,
  qualifiesPhotographyTurn,
  requiredPhotoTurns,
  serializeMissionState,
} from "./mission";
export type {
  MissionAreaDefinition,
  MissionDefinition,
  MissionEvaluationContext,
  MissionOutcome,
  MissionState,
  ObjectiveDefinition,
  ObjectiveState,
  ObjectiveStatus,
  ObjectiveType,
  PhotographAreaObjectiveDefinition,
  ReachAreaObjectiveDefinition,
  ReturnToAreaObjectiveDefinition,
  SurviveObjectiveDefinition,
} from "./mission";

export {
  OPERATIONAL_BOARD,
  PROTOTYPE_BOARD,
  TACTICAL_TERRITORIES,
  TERRITORY_BANDS,
  assertHexOnBoard,
  buildTerritoryIndex,
  createDefaultOperationalMap,
  indexOperationalMap,
  isHexInArea,
  isInEnemyTerritory,
  isInFriendlyTerritory,
  isInNoMansLand,
  tacticalTerritoryAt,
  territoryBandAt,
} from "./territory";
export type {
  BoardSize,
  OperationalMapDefinition,
  TacticalTerritory,
  TerritoryBand,
  TerritoryIndex,
} from "./territory";

export {
  DUEL_CLOUD_TUNING,
  DUEL_TUNING,
  applyDuelMove,
  cloneDuelState,
  createDuel,
  duelMovableAircraft,
  duelMovesInARow,
  duelNextReplyTargets,
  duelReachHexes,
  duelReplyTargets,
  duelSideToMove,
  duelGunLaneHexes,
  duelMoveOptions,
  isDuelLineClear,
  isInDuelCloud,
  generateDuelClouds,
  duelShots,
  isInDuelGunLane,
} from "./duel";
export type {
  DuelMoveOption,
  DuelMoveResult,
  DuelProfile,
  DuelShot,
  DuelState,
  GetDuelProfile,
} from "./duel";
