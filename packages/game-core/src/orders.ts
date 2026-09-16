export interface AircraftOrder {
  aircraftId: string;
  maneuverId: string;
}

export function orderFor(
  orders: readonly AircraftOrder[],
  aircraftId: string,
): AircraftOrder | undefined {
  return orders.find((order) => order.aircraftId === aircraftId);
}
