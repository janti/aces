import { hexDistance, type AircraftState } from "@aces/game-core";
import { hitRadiusWorld } from "./altitude-presentation";
import { HEX_SIZE } from "./config";
import { hexToPixel } from "./hex-layout";
import { PRESENTATION } from "./presentation-tuning";

export function pickNearestAircraft(
  worldX: number,
  worldY: number,
  aircraft: readonly AircraftState[],
  zoom: number,
): AircraftState | undefined {
  const radius = hitRadiusWorld(zoom);
  let best: AircraftState | undefined;
  let bestDistance = radius;
  for (const entry of aircraft) {
    if (entry.destroyed || entry.disengaged) {
      continue;
    }
    const center = hexToPixel(entry.hex, HEX_SIZE);
    const distance = Math.hypot(center.x - worldX, center.y - worldY);
    if (distance < bestDistance) {
      best = entry;
      bestDistance = distance;
    }
  }
  return best;
}

export function isTacticallyNearby(from: AircraftState, to: AircraftState): boolean {
  return hexDistance(from.hex, to.hex) <= PRESENTATION.relativeAltitude.maxRange;
}
