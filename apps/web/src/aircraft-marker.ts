import { getDirectionVector, type Direction, type Side } from "@aces/game-core";
import { HEX_SIZE } from "./config";
import { hexToPixel, type PixelPoint } from "./hex-layout";

export const HEADING_LABELS: Record<Direction, string> = {
  0: "N",
  1: "NE",
  2: "SE",
  3: "S",
  4: "SW",
  5: "NW",
};

export const SIDE_LABELS: Record<Side, string> = {
  allied: "Allied",
  central: "Central Powers",
};

export const SIDE_COLORS: Record<Side, { fill: number; stroke: number }> = {
  allied: { fill: 0xd8c49a, stroke: 0x2c3d7a },
  central: { fill: 0x8f9a78, stroke: 0x5a2424 },
};

export function headingAngle(heading: Direction): number {
  const vector = hexToPixel(getDirectionVector(heading), 1);
  return Math.atan2(vector.y, vector.x);
}

export function aircraftTriangle(center: PixelPoint, heading: Direction, size = HEX_SIZE * 0.62): PixelPoint[] {
  const angle = headingAngle(heading);
  const nose = {
    x: center.x + Math.cos(angle) * size,
    y: center.y + Math.sin(angle) * size,
  };
  const left = {
    x: center.x + Math.cos(angle + Math.PI * 0.82) * size * 0.72,
    y: center.y + Math.sin(angle + Math.PI * 0.82) * size * 0.72,
  };
  const right = {
    x: center.x + Math.cos(angle - Math.PI * 0.82) * size * 0.72,
    y: center.y + Math.sin(angle - Math.PI * 0.82) * size * 0.72,
  };
  return [nose, left, right];
}
