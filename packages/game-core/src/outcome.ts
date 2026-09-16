import type { BattleState, Side } from "./battle";
import { livingAircraft } from "./battle";

export type BattleOutcome = "ongoing" | "victory" | "defeat" | "draw";
export type SideExit = "active" | "destroyed" | "disengaged";

export interface BattleResult {
  outcome: BattleOutcome;
  player: SideExit;
  enemy: SideExit;
}

export function opposingSide(side: Side): Side {
  return side === "allied" ? "central" : "allied";
}

export function sideExit(state: BattleState, side: Side): SideExit {
  if (livingAircraft(state, side).length > 0) {
    return "active";
  }
  const ofSide = state.aircraft.filter((aircraft) => aircraft.side === side);
  if (ofSide.some((aircraft) => aircraft.disengaged && !aircraft.destroyed)) {
    return "disengaged";
  }
  return "destroyed";
}

export function evaluateBattle(state: BattleState, playerSide: Side = "allied"): BattleResult {
  const player = sideExit(state, playerSide);
  const enemy = sideExit(state, opposingSide(playerSide));
  if (player === "active" && enemy === "active") {
    return { outcome: "ongoing", player, enemy };
  }
  if (player !== "active" && enemy !== "active") {
    return { outcome: "draw", player, enemy };
  }
  if (enemy !== "active") {
    return { outcome: "victory", player, enemy };
  }
  return { outcome: "defeat", player, enemy };
}
