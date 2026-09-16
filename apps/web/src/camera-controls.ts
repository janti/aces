import type { PixelBounds } from "./hex-layout";

export const CAMERA_TUNING = {
  minZoom: 0.22,
  maxZoom: 2.4,
  panThresholdPx: 12,
  buttonZoomFactor: 1.22,
  wheelZoom: 0.0014,
} as const;

export function clampZoom(zoom: number): number {
  return Math.min(CAMERA_TUNING.maxZoom, Math.max(CAMERA_TUNING.minZoom, zoom));
}

export function isPanGesture(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) >= CAMERA_TUNING.panThresholdPx;
}

export type CameraFitStrategy = "contain" | "readable";

export function fitZoom(
  viewWidth: number,
  viewHeight: number,
  bounds: PixelBounds,
  insets: { left: number; right: number; top: number; bottom: number },
  strategy: CameraFitStrategy = "contain",
): number {
  const usableWidth = Math.max(1, viewWidth - insets.left - insets.right);
  const usableHeight = Math.max(1, viewHeight - insets.top - insets.bottom);
  const boardWidth = Math.max(1, bounds.maxX - bounds.minX);
  const boardHeight = Math.max(1, bounds.maxY - bounds.minY);
  const contain = Math.min(usableWidth / boardWidth, usableHeight / boardHeight);
  if (strategy === "contain") {
    return clampZoom(contain);
  }
  const readable = usableHeight / (boardHeight * 0.42);
  return clampZoom(Math.min(usableWidth / boardWidth, Math.max(contain, readable)));
}

export function boardCenter(bounds: PixelBounds): { x: number; y: number } {
  return {
    x: (bounds.minX + bounds.maxX) / 2,
    y: (bounds.minY + bounds.maxY) / 2,
  };
}

/** World point to `centerOn` so the board sits in the usable rectangle, not under HUD. */
export function cameraLookAt(
  bounds: PixelBounds,
  insets: { left: number; right: number; top: number; bottom: number },
  zoom: number,
): { x: number; y: number } {
  const center = boardCenter(bounds);
  const safeZoom = Math.max(zoom, 0.01);
  return {
    x: center.x - (insets.left - insets.right) / (2 * safeZoom),
    y: center.y - (insets.top - insets.bottom) / (2 * safeZoom),
  };
}

export function zoomAt(current: number, factor: number): number {
  return clampZoom(current * factor);
}
