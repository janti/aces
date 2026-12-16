import { PRESENTATION } from "./presentation-tuning";

export type VisualAltitude = 0 | 1 | 2 | 3 | 4;

const SCALES = PRESENTATION.altitudeScale;

export function clampVisualAltitude(altitude: number): VisualAltitude {
  if (altitude <= 0) {
    return 0;
  }
  if (altitude >= 4) {
    return 4;
  }
  return Math.round(altitude) as VisualAltitude;
}

export function spriteScaleForAltitude(altitude: number): number {
  return SCALES[clampVisualAltitude(altitude)];
}

export function interpolateSpriteScale(
  fromAltitude: number,
  toAltitude: number,
  t: number,
): number {
  const clamped = Math.min(1, Math.max(0, t));
  const a = spriteScaleForAltitude(fromAltitude);
  const b = spriteScaleForAltitude(toAltitude);
  return a + (b - a) * clamped;
}

export interface ShadowVisual {
  offset: number;
  opacity: number;
  scale: number;
}

export function shadowForAltitude(altitude: number): ShadowVisual {
  // Continuous, so the shadow slides smoothly through a climb or dive.
  const t = Math.min(4, Math.max(0, altitude)) / 4;
  const shadow = PRESENTATION.shadow;
  return {
    offset: shadow.offsetMin + (shadow.offsetMax - shadow.offsetMin) * t,
    opacity: shadow.opacityMax + (shadow.opacityMin - shadow.opacityMax) * t,
    scale: shadow.scaleMin + (shadow.scaleMax - shadow.scaleMin) * t,
  };
}

/** Filled bars in the altitude badge: one per level above the deck. */
export function altitudeBars(altitude: number): number {
  return clampVisualAltitude(altitude);
}

/**
 * Whether two aircraft are close enough in altitude to shoot each other
 * (`maxDelta` is the rule's DUEL_TUNING.maxAltitudeDelta). Shown, never decided, here.
 */
export type AltitudeReach = "reach" | "clear";

export function altitudeReach(delta: number, maxDelta: number): AltitudeReach {
  return Math.abs(delta) <= maxDelta ? "reach" : "clear";
}

export function formatRelativeAltitude(delta: number): string {
  if (delta === 0) {
    return "SAME";
  }
  if (delta > 0) {
    return `↑ +${String(delta)}`;
  }
  return `↓ ${String(delta)}`;
}

export function formatAltitudeExact(altitude: number): string {
  return `ALT ${String(altitude)}`;
}

export function formatAltitudeChange(from: number, to: number): string {
  return `ALT ${String(from)} → ${String(to)}`;
}

export function formatEnergyPips(energy: number, max = 3): string {
  const filled = Math.max(0, Math.min(max, Math.round(energy)));
  return `${"●".repeat(filled)}${"○".repeat(max - filled)}`;
}

export function formatScaleDebug(altitude: number): string {
  return spriteScaleForAltitude(altitude).toFixed(2);
}

export function hitRadiusWorld(zoom: number): number {
  const safeZoom = Math.max(zoom, 0.05);
  return PRESENTATION.hit.minRadiusPx / safeZoom;
}
