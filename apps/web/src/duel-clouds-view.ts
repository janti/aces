import type { GameObjects } from "phaser";
import { type Hex } from "@aces/game-core";
import { hexCorners, hexToPixel } from "./hex-layout";

export const DUEL_CLOUD_STYLE = {
  /** Above aircraft (depth 3–3.8) so a plane in cloud is only half seen. */
  depth: 3.9,
  color: 0xf4f1e6,
  shade: 0xc9c7bd,
  puffsPerHex: 9,
  puffAlpha: 0.12,
  outlineAlpha: 0.3,
} as const;

/** Small deterministic hash so each cloud hex keeps its own puff layout. */
function hexNoise(cell: Hex, salt: number): number {
  let value = Math.imul((cell.q * 73856093) ^ (cell.r * 19349663) ^ (salt * 83492791), 0x45d9f3b);
  value ^= value >>> 16;
  return ((value >>> 0) % 10_000) / 10_000;
}

/** Soft white cloud banks over the cloud hexes, with a faint hex outline so the rule reads. */
export function drawDuelClouds(
  graphics: GameObjects.Graphics,
  clouds: readonly Hex[],
  hexSize: number,
): void {
  graphics.clear();
  const style = DUEL_CLOUD_STYLE;
  for (const cell of clouds) {
    const centre = hexToPixel(cell, hexSize);
    for (let index = 0; index < style.puffsPerHex; index += 1) {
      const angle = hexNoise(cell, index) * Math.PI * 2;
      const reach = hexSize * 0.6 * hexNoise(cell, index + 17);
      const radius = hexSize * (0.5 + 0.35 * hexNoise(cell, index + 31));
      const x = centre.x + Math.cos(angle) * reach;
      const y = centre.y + Math.sin(angle) * reach;
      graphics.fillStyle(style.shade, style.puffAlpha * 0.6);
      graphics.fillCircle(x + hexSize * 0.06, y + hexSize * 0.08, radius);
      graphics.fillStyle(style.color, style.puffAlpha);
      graphics.fillCircle(x, y, radius);
    }
    graphics.lineStyle(1.5, style.color, style.outlineAlpha);
    const corners = hexCorners(centre, hexSize);
    graphics.beginPath();
    corners.forEach((corner, index) => {
      if (index === 0) {
        graphics.moveTo(corner.x, corner.y);
      } else {
        graphics.lineTo(corner.x, corner.y);
      }
    });
    graphics.closePath();
    graphics.strokePath();
  }
}
