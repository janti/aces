export interface AircraftOrder {
  aircraftId: string;
  /** Queued maneuvers for this turn, in execution order (length 1..maneuversPerTurn). */
  maneuverIds: readonly string[];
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
