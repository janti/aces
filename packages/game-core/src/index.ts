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
  BATTLE_PHASES,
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
  GENTLE_LEFT,
  GENTLE_RIGHT,
  HARD_LEFT,
  HARD_RIGHT,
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
  getManeuver,
  isManeuverLegal,
  resolveEnergyDelta,
} from "./maneuvers";

export type {
  ManeuverDefinition,
  ManeuverPrimitive,
  ManeuverResult,
  ManeuverStep,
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

export { orderFor } from "./orders";
export type { AircraftOrder } from "./orders";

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
  pickBestFiringOpportunity,
} from "./firing";
export type {
  AttackAngle,
  FiringContext,
  FiringOpportunity,
  ShotQuality,
  TargetAspect,
} from "./firing";
