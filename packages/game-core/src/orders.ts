/**
 * `any`: fire at every opportunity. `aimed`: hold fire on snapshots and save ammo
 * for good or excellent solutions.
 */
export type FireDiscipline = "any" | "aimed";

export const FIRE_DISCIPLINES: readonly FireDiscipline[] = ["any", "aimed"];

export interface AircraftOrder {
  aircraftId: string;
  /** Queued maneuvers for this turn, in execution order (length 1..maneuversPerTurn). */
  maneuverIds: readonly string[];
  /** Defaults to `any` when omitted. */
  fireDiscipline?: FireDiscipline;
}

export function orderFor(
  orders: readonly AircraftOrder[],
  aircraftId: string,
): AircraftOrder | undefined {
  return orders.find((order) => order.aircraftId === aircraftId);
}

export function orderManeuverCount(order: AircraftOrder | undefined): number {
  return order?.maneuverIds.length ?? 0;
}

export function isOrderComplete(
  order: AircraftOrder | undefined,
  maneuversPerTurn: number,
): boolean {
  if (order === undefined || maneuversPerTurn < 1) {
    return false;
  }
  return order.maneuverIds.length === maneuversPerTurn;
}

/** Convenience for tests and single-slot callers. */
export function singleManeuverOrder(aircraftId: string, maneuverId: string): AircraftOrder {
  return { aircraftId, maneuverIds: [maneuverId] };
}
