import type { BattleState, DamageComponent, DamageState } from "./battle";
import type { ShotQuality } from "./firing";
import type { Direction, Hex } from "./hex";

export type DestroyedReason = "pilot" | "catastrophic";

export interface FireEvent {
  type: "fire";
  shooterId: string;
  targetId: string;
  quality: ShotQuality;
  range: number;
  stepIndex: number;
  /** Data-driven mount id (e.g. forward-fixed, rear-lewis). */
  weaponMountId: string;
  /** Which defensive sector produced the shot. */
  arc: "forward" | "rear";
}

export interface HitEvent {
  type: "hit";
  shooterId: string;
  targetId: string;
  quality: ShotQuality;
  stepIndex: number;
}

export interface MissEvent {
  type: "miss";
  shooterId: string;
  targetId: string;
  quality: ShotQuality;
  stepIndex: number;
}

export interface DamageEvent {
  type: "damage";
  aircraftId: string;
  component: DamageComponent;
  amount: number;
  total: DamageState;
  stepIndex: number;
}

export interface DestroyedEvent {
  type: "destroyed";
  aircraftId: string;
  reason: DestroyedReason;
  stepIndex: number;
}

export interface DisengagedEvent {
  type: "disengaged";
  aircraftId: string;
  hex: Hex;
  stepIndex: number;
}

export type BattleEvent =
  | { type: "turn-started"; turn: number }
  | {
      type: "move";
      stepIndex: number;
      aircraftId: string;
      from: Hex;
      to: Hex;
      heading: Direction;
      altitude: number;
      energy: number;
    }
  | FireEvent
  | HitEvent
  | MissEvent
  | DamageEvent
  | DestroyedEvent
  | DisengagedEvent
  | {
      type: "collision";
      stepIndex: number;
      hex: Hex;
      altitude: number;
      winnerId: string;
      displacedIds: string[];
    }
  | { type: "turn-ended"; turn: number };

export interface TurnResult {
  state: BattleState;
  events: BattleEvent[];
}
