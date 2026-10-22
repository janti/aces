import type { Direction } from "@aces/game-core";
import { headingAngle } from "./aircraft-marker";
import { CAMERA_TUNING } from "./camera-controls";

const LEFT_HARD = ["hard-left", "tight-left"] as const;
const LEFT_GENTLE = ["gentle-left", "slip-left"] as const;
const RIGHT_HARD = ["hard-right", "tight-right"] as const;
const RIGHT_GENTLE = ["gentle-right", "slip-right"] as const;

/** Swipes shorter than a pan still count as accidental; this is the expert-shortcut floor. */
export const MANEUVER_SWIPE_MIN_PX = Math.max(24, CAMERA_TUNING.panThresholdPx);
export const MANEUVER_SWIPE_HARD_PX = 72;

/**
 * Optional expert shortcut: heading-relative swipe → a legal maneuver id.
 * Screen-up with heading 0 (north) is forward/straight, not climb.
 */
export function maneuverFromSwipe(
  dx: number,
  dy: number,
  heading: Direction,
  availableIds: readonly string[],
): string | undefined {
  const length = Math.hypot(dx, dy);
  if (length < MANEUVER_SWIPE_MIN_PX || availableIds.length === 0) {
    return undefined;
  }
  const angle = headingAngle(heading);
  const forward = dx * Math.cos(angle) + dy * Math.sin(angle);
  const right = dx * Math.cos(angle + Math.PI / 2) + dy * Math.sin(angle + Math.PI / 2);
  const hard = length >= MANEUVER_SWIPE_HARD_PX;
  if (Math.abs(right) >= Math.abs(forward) * 0.85) {
    if (right < 0) {
      return firstAvailable(availableIds, hard ? [...LEFT_HARD, ...LEFT_GENTLE] : [...LEFT_GENTLE, ...LEFT_HARD]);
    }
    return firstAvailable(availableIds, hard ? [...RIGHT_HARD, ...RIGHT_GENTLE] : [...RIGHT_GENTLE, ...RIGHT_HARD]);
  }
  if (forward > 0) {
    return firstAvailable(availableIds, ["straight"]);
  }
  return firstAvailable(availableIds, dy < 0 ? ["climb"] : ["dive"]);
}

function firstAvailable(available: readonly string[], preferred: readonly string[]): string | undefined {
  const allowed = new Set(available);
  return preferred.find((id) => allowed.has(id));
}
