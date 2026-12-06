import type { AircraftState, Hex, ManeuverResult } from "@aces/game-core";
import type { GameObjects } from "phaser";
import { artIdForType, headingRotation, paintGhostSilhouette } from "./aircraft-art";
import { spriteScaleForAltitude } from "./altitude-presentation";
import { HEX_SIZE } from "./config";
import { hexToPixel, type PixelPoint } from "./hex-layout";
import { COLORS, PRESENTATION } from "./presentation-tuning";

export interface ManeuverPreviewOptions {
  /** Multiplies path / marker alphas (queue segments fade earlier slots). */
  opacityScale?: number;
  /** When false, skip the end silhouette (use for intermediate queue segments). */
  showAircraftGhost?: boolean;
}

export function paintManeuverPreview(
  graphics: GameObjects.Graphics,
  aircraft: AircraftState,
  result: ManeuverResult,
  selected: boolean,
  fill: number,
  stroke: number,
  options: ManeuverPreviewOptions = {},
): void {
  const opacity = options.opacityScale ?? 1;
  const showGhost = options.showAircraftGhost !== false;
  const fillAlpha = (selected ? 0.1 : 0.05) * opacity;
  const lineAlpha = (selected ? 0.95 : 0.42) * opacity;
  const points = previewPathPoints(aircraft.hex, result.steps);
  const start = points[0];
  if (start === undefined) {
    return;
  }

  graphics.lineStyle(selected ? 3.2 : 2, stroke, lineAlpha);
  graphics.beginPath();
  graphics.moveTo(start.x, start.y);
  for (let i = 1; i < points.length; i += 1) {
    const point = points[i];
    if (point !== undefined) {
      graphics.lineTo(point.x, point.y);
    }
  }
  graphics.strokePath();

  for (let i = 1; i < points.length; i += 1) {
    const from = points[i - 1];
    const to = points[i];
    if (from === undefined || to === undefined) {
      continue;
    }
    const chevron = chevronVertices(from, to, selected ? 8 : 6);
    paintChevron(graphics, chevron, stroke, (selected ? 0.95 : 0.5) * opacity);
  }

  for (let i = 0; i < result.steps.length; i += 1) {
    const step = result.steps[i];
    const point = points[i + 1];
    if (step === undefined || point === undefined) {
      continue;
    }
    paintHeadingTick(
      graphics,
      point,
      headingRotation(step.heading),
      stroke,
      (selected ? 0.9 : 0.4) * opacity,
      selected ? 9 : 7,
    );
  }

  if (selected) {
    const last = result.steps[result.steps.length - 1];
    if (last !== undefined) {
      const point = hexToPixel(last.hex, HEX_SIZE);
      graphics.fillStyle(fill, fillAlpha);
      graphics.fillCircle(point.x, point.y, HEX_SIZE * 0.42);
      paintHeadingTick(graphics, point, headingRotation(last.heading), stroke, opacity, 14);
    }
  }

  if (showGhost) {
    paintGhostAircraft(
      graphics,
      result.final.hex,
      result.final.heading,
      result.final.altitude,
      aircraft.typeId,
      fill,
      stroke,
      selected,
    );
  }
}

export function previewPathPoints(startHex: Hex, steps: readonly { hex: Hex }[]): PixelPoint[] {
  return [hexToPixel(startHex, HEX_SIZE), ...steps.map((step) => hexToPixel(step.hex, HEX_SIZE))];
}

export function chevronVertices(
  from: PixelPoint,
  to: PixelPoint,
  size: number,
): { tip: PixelPoint; left: PixelPoint; right: PixelPoint } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const angle = Math.atan2(dy, dx);
  const tip = { x: from.x + dx * 0.62, y: from.y + dy * 0.62 };
  const spread = Math.PI * 0.78;
  return {
    tip,
    left: {
      x: tip.x + Math.cos(angle + spread) * size,
      y: tip.y + Math.sin(angle + spread) * size,
    },
    right: {
      x: tip.x + Math.cos(angle - spread) * size,
      y: tip.y + Math.sin(angle - spread) * size,
    },
  };
}

function paintChevron(
  graphics: GameObjects.Graphics,
  chevron: { tip: PixelPoint; left: PixelPoint; right: PixelPoint },
  color: number,
  alpha: number,
): void {
  graphics.lineStyle(2, color, alpha);
  graphics.beginPath();
  graphics.moveTo(chevron.left.x, chevron.left.y);
  graphics.lineTo(chevron.tip.x, chevron.tip.y);
  graphics.lineTo(chevron.right.x, chevron.right.y);
  graphics.strokePath();
}

function paintHeadingTick(
  graphics: GameObjects.Graphics,
  origin: PixelPoint,
  angle: number,
  color: number,
  alpha: number,
  length: number,
): void {
  graphics.lineStyle(2, color, alpha);
  graphics.beginPath();
  graphics.moveTo(origin.x, origin.y);
  graphics.lineTo(origin.x + Math.cos(angle) * length, origin.y + Math.sin(angle) * length);
  graphics.strokePath();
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
