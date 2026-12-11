/**
 * Heuristic enemy orders. Uses game-core APIs only; no Phaser.
 */
export {
  aiFireDiscipline,
  AI_CONSERVE_AMMO_AT,
  chooseEnemyOrders,
  createAiRng,
  formatAiDebug,
  planEnemyTurn,
} from "./choose-enemy";
export type { AiAircraftDebug, AiTurnPlan } from "./choose-enemy";
export { scoreManeuverPath } from "./score";
export type { AiScoreBreakdown, ScoredManeuver } from "./score";
export { AI_TUNING, COMPLEX_MANEUVER_IDS, SIMPLE_MANEUVER_IDS } from "./tuning";
export type { AiTuning } from "./tuning";
export {
  AI_DIFFICULTY_LABELS,
  AI_DIFFICULTY_LEVELS,
  isAiDifficulty,
  tuningForDifficulty,
} from "./difficulty";
export type { AiDifficulty } from "./difficulty";
export {
  chooseDuelMove,
  DUEL_AI_NODE_BUDGET,
  DUEL_AI_WEIGHTS,
  duelAiSettings,
  duelLegalMoves,
  effectiveDuelDepth,
  evaluateDuel,
} from "./duel-ai";
export type { DuelAiChoice, DuelAiSettings } from "./duel-ai";
