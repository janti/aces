import type { AircraftState, Hex, ManeuverResult } from "@aces/game-core";
import type { GameObjects } from "phaser";
import { artIdForType, headingRotation, paintGhostSilhouette } from "./aircraft-art";
import { spriteScaleForAltitude } from "./altitude-presentation";
import { HEX_SIZE } from "./config";
import { hexToPixel } from "./hex-layout";
import { COLORS, PRESENTATION } from "./presentation-tuning";

export function paintManeuverPreview(
  graphics: GameObjects.Graphics,
  aircraft: AircraftState,
  result: ManeuverResult,
  selected: boolean,
  fill: number,
  stroke: number,
): void {
  const fillAlpha = selected ? 0.1 : 0.05;
  const lineAlpha = selected ? 0.95 : 0.4;
  const start = hexToPixel(aircraft.hex, HEX_SIZE);
  graphics.lineStyle(selected ? 3 : 2, stroke, lineAlpha);
  graphics.beginPath();
  graphics.moveTo(start.x, start.y);
  for (const step of result.steps) {
    const point = hexToPixel(step.hex, HEX_SIZE);
    graphics.lineTo(point.x, point.y);
  }
  graphics.strokePath();

  graphics.fillStyle(stroke, selected ? 0.85 : 0.4);
  for (const step of result.steps) {
    const point = hexToPixel(step.hex, HEX_SIZE);
    graphics.fillCircle(point.x, point.y, selected ? 3.5 : 2.5);
  }

  if (selected) {
    const last = result.steps[result.steps.length - 1];
    if (last !== undefined) {
      const point = hexToPixel(last.hex, HEX_SIZE);
      graphics.fillStyle(fill, fillAlpha);
      graphics.fillCircle(point.x, point.y, HEX_SIZE * 0.42);
    }
  }

  paintGhostAircraft(graphics, result.final.hex, result.final.heading, result.final.altitude, aircraft.typeId, fill, stroke, selected);
}

function paintGhostAircraft(
  graphics: GameObjects.Graphics,
  hexPos: Hex,
  heading: AircraftState["heading"],
  altitude: number,
  typeId: string,
  fill: number,
  stroke: number,
  selected: boolean,
): void {
  const center = hexToPixel(hexPos, HEX_SIZE);
  const scale = spriteScaleForAltitude(altitude) * PRESENTATION.aircraftBaseScale * (selected ? 1 : 0.85);
  graphics.save();
  graphics.translateCanvas(center.x, center.y);
  graphics.rotateCanvas(headingRotation(heading));
  graphics.scaleCanvas(scale, scale);
  paintGhostSilhouette(graphics, artIdForType(typeId), fill, stroke, selected ? 0.55 : 0.28);
  graphics.restore();
}

export { COLORS };
