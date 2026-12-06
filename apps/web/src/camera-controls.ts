import type { PixelBounds } from "./hex-layout";

export const CAMERA_TUNING = {
  minZoom: 0.22,
  maxZoom: 2.4,
  panThresholdPx: 12,
  buttonZoomFactor: 1.22,
  wheelZoom: 0.0014,
  /** Pan is allowed only when zoom is this far above the overview fit. */
  panZoomSlack: 1.05,
} as const;

export function clampZoom(zoom: number, minZoom: number = CAMERA_TUNING.minZoom): number {
  return Math.min(CAMERA_TUNING.maxZoom, Math.max(minZoom, zoom));
}

export function isPanGesture(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) >= CAMERA_TUNING.panThresholdPx;
}

export function canPan(zoom: number, overviewZoom: number): boolean {
  return zoom > overviewZoom * CAMERA_TUNING.panZoomSlack;
}

/**
 * Phaser 4 `scrollX/Y` is not the top-left of the visible world. The view center is
 * `scroll + viewport/2` regardless of zoom; the visible world then extends
 * `viewport / (2 * zoom)` from that center.
 */
export function viewCenterFromScroll(
  scrollX: number,
  scrollY: number,
  viewWidth: number,
  viewHeight: number,
): { x: number; y: number } {
  return {
    x: scrollX + viewWidth / 2,
    y: scrollY + viewHeight / 2,
  };
}

export function scrollForViewCenter(
  centerX: number,
  centerY: number,
  viewWidth: number,
  viewHeight: number,
): { x: number; y: number } {
  return {
    x: centerX - viewWidth / 2,
    y: centerY - viewHeight / 2,
  };
}

export function cameraWorldView(
  scrollX: number,
  scrollY: number,
  zoom: number,
  viewWidth: number,
  viewHeight: number,
): { left: number; right: number; top: number; bottom: number } {
  const safeZoom = Math.max(zoom, 0.01);
  const center = viewCenterFromScroll(scrollX, scrollY, viewWidth, viewHeight);
  const halfW = viewWidth / (2 * safeZoom);
  const halfH = viewHeight / (2 * safeZoom);
  return {
    left: center.x - halfW,
    right: center.x + halfW,
    top: center.y - halfH,
    bottom: center.y + halfH,
  };
}

export function clampScroll(
  scrollX: number,
  scrollY: number,
  zoom: number,
  viewWidth: number,
  viewHeight: number,
  bounds: PixelBounds,
  insets: { left: number; right: number; top: number; bottom: number } = {
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
  },
): { x: number; y: number } {
  const safeZoom = Math.max(zoom, 0.01);
  const minX = bounds.minX - insets.left / safeZoom;
  const maxX = bounds.maxX + insets.right / safeZoom;
  const minY = bounds.minY - insets.top / safeZoom;
  const maxY = bounds.maxY + insets.bottom / safeZoom;
  return {
    x: axisScroll(scrollX, viewWidth, safeZoom, minX, maxX - minX),
    y: axisScroll(scrollY, viewHeight, safeZoom, minY, maxY - minY),
  };
}

function axisScroll(
  scroll: number,
  viewPx: number,
  zoom: number,
  boardMin: number,
  boardSize: number,
): number {
  const display = viewPx / zoom;
  if (display >= boardSize) {
    return boardMin + boardSize / 2 - viewPx / 2;
  }
  const minScroll = boardMin + (display - viewPx) / 2;
  const maxScroll = boardMin + boardSize - (display + viewPx) / 2;
  return Math.min(maxScroll, Math.max(minScroll, scroll));
}

export type CameraFitStrategy = "contain" | "readable" | "cover";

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
  const cover = Math.max(usableWidth / boardWidth, usableHeight / boardHeight);
  if (strategy === "contain") {
    return clampZoom(contain);
  }
  if (strategy === "cover") {
    return clampZoom(cover);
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

export function zoomAt(current: number, factor: number, minZoom: number = CAMERA_TUNING.minZoom): number {
  return clampZoom(current * factor, minZoom);
}

export function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

export interface ActionFrame {
  zoom: number;
  x: number;
  y: number;
}

/**
 * Zoom and view center that keep every point of interest on screen with `paddingPx`
 * of breathing room (enough for the maneuver ring), never wider than the overview fit
 * and never closer than `maxCloseUp` × overview.
 */
export function actionFrame(
  points: readonly { x: number; y: number }[],
  viewWidth: number,
  viewHeight: number,
  insets: { left: number; right: number; top: number; bottom: number },
  overviewZoom: number,
  paddingPx = 96,
  maxCloseUp = 2.4,
): ActionFrame | undefined {
  if (points.length === 0) {
    return undefined;
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  const usableWidth = Math.max(1, viewWidth - insets.left - insets.right - paddingPx * 2);
  const usableHeight = Math.max(1, viewHeight - insets.top - insets.bottom - paddingPx * 2);
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const fit = Math.min(usableWidth / spanX, usableHeight / spanY);
  const ceiling = Math.min(CAMERA_TUNING.maxZoom, overviewZoom * maxCloseUp);
  const zoom = Math.max(overviewZoom, Math.min(ceiling, fit));
  const safeZoom = Math.max(zoom, 0.01);
  return {
    zoom,
    x: (minX + maxX) / 2 - (insets.left - insets.right) / (2 * safeZoom),
    y: (minY + maxY) / 2 - (insets.top - insets.bottom) / (2 * safeZoom),
  };
}
