import type { AircraftState, Direction, Hex, Side } from "@aces/game-core";
import type { GameObjects, Scene } from "phaser";
import { artIdForType, headingRotation, paintAircraftArt } from "./aircraft-art";
import { visualForTypeId } from "./aircraft-visual-registry";
import {
  altitudeBars,
  type AltitudeReach,
  formatRelativeAltitude,
  shadowForAltitude,
  spriteScaleForAltitude,
} from "./altitude-presentation";
import { HEX_SIZE } from "./config";
import { hexToPixel } from "./hex-layout";
import { COLORS, PRESENTATION, prefersReducedMotion } from "./presentation-tuning";

/** Mirrors Phaser.TintModes without importing Phaser at runtime (keeps unit tests headless). */
const TintModes = { MULTIPLY: 0, FILL: 1 } as const;

export interface AircraftView {
  container: GameObjects.Container;
  shadow: GameObjects.Graphics;
  sprite: GameObjects.Container;
  art: GameObjects.Graphics;
  portrait: GameObjects.Image | undefined;
  flame: GameObjects.Graphics;
  label: GameObjects.Text;
  relativeLabel: GameObjects.Text;
  selectionRing: GameObjects.Graphics;
  orderMark: GameObjects.Text;
  /** Bars for altitude 0–4 under the aircraft; tinted by firing reach when a player aircraft is selected. */
  altitudeBadge: GameObjects.Graphics;
  visualScale: number;
  bank: number;
  heading: Direction;
  lastAltitude: number;
  destroying: boolean;
}

export interface AircraftPaintOptions {
  selected?: boolean;
  ordered?: boolean;
  orderIcon?: string;
  labelText?: string;
  relativeAltitude?: number;
  showRelative?: boolean;
  /** Against the selected player aircraft: within the firing altitude band or clear of it. */
  altitudeReach?: AltitudeReach;
}

export const AIRCRAFT_PORTRAIT_SIZE = 64;
/** Pull the callsign toward the sprite corner from the outside. */
export const CALLSIGN_INSET = 8;

export function aircraftChromeLayout(visualScale: number): {
  half: number;
  callsign: { x: number; y: number };
  relative: { x: number; y: number };
  orderMark: { x: number; y: number };
  altitudeBadge: { x: number; y: number };
} {
  const half = (AIRCRAFT_PORTRAIT_SIZE / 2) * visualScale * PRESENTATION.aircraftBaseScale;
  return {
    half,
    callsign: { x: -half + CALLSIGN_INSET, y: -half + CALLSIGN_INSET },
    relative: { x: 0, y: -half - 2 },
    orderMark: { x: half - 2, y: -half - 2 },
    // Bottom-left: the shadow and its drop line fall to the bottom-right.
    altitudeBadge: { x: -half + CALLSIGN_INSET + 20, y: half - CALLSIGN_INSET + 6 },
  };
}

/** Type letter plus a number among that side's aircraft of the same letter: C1, C2, S1, A1, D1. */
export function aircraftCallsign(
  aircraft: Pick<AircraftState, "id" | "side" | "typeId">,
  roster: readonly Pick<AircraftState, "id" | "side" | "typeId">[],
): string {
  const letterFor = (entry: Pick<AircraftState, "side" | "typeId">): string =>
    visualForTypeId(entry.typeId).callsign ?? (entry.side === "allied" ? "C" : "A");
  const letter = letterFor(aircraft);
  const index = roster
    .filter((entry) => entry.side === aircraft.side && letterFor(entry) === letter)
    .findIndex((entry) => entry.id === aircraft.id);
  return `${letter}${String(index + 1)}`;
}

export function createAircraftView(scene: Scene, aircraft: AircraftState): AircraftView {
  const center = hexToPixel(aircraft.hex, HEX_SIZE);
  const shadow = scene.add.graphics();
  const art = scene.add.graphics();
  const visual = visualForTypeId(aircraft.typeId);
  const portrait =
    visual.textureKey !== undefined && scene.textures.exists(visual.textureKey)
      ? scene.add.image(0, 0, visual.textureKey).setDisplaySize(64, 64)
      : undefined;
  const flame = scene.add.graphics();
  const sprite = scene.add.container(
    0,
    0,
    portrait === undefined ? [art, flame] : [art, portrait, flame],
  );
  const selectionRing = scene.add.graphics();
  const label = scene.add
    .text(0, 0, "", {
      fontFamily: "Georgia, Times New Roman, serif",
      fontSize: "12px",
      color: "#f3e6c4",
      stroke: "#1b1208",
      strokeThickness: 3,
      align: "right",
    })
    .setOrigin(1, 1);
  const relativeLabel = scene.add
    .text(0, 0, "", {
      fontFamily: "ui-monospace, Consolas, monospace",
      fontSize: "11px",
      color: "#fff6d8",
      stroke: "#1b1208",
      strokeThickness: 3,
      align: "center",
    })
    .setOrigin(0.5, 1)
    .setVisible(false);
  const orderMark = scene.add
    .text(0, 0, "", {
      fontFamily: "Georgia, Times New Roman, serif",
      fontSize: "13px",
      color: "#b6e4c8",
      stroke: "#1b1208",
      strokeThickness: 3,
      align: "left",
    })
    .setOrigin(0, 1)
    .setVisible(false);
  const altitudeBadge = scene.add.graphics();
  const container = scene.add
    .container(center.x, center.y, [
      shadow,
      selectionRing,
      sprite,
      altitudeBadge,
      label,
      relativeLabel,
      orderMark,
    ])
    .setDepth(3 + aircraft.altitude * 0.2);
  const view: AircraftView = {
    container,
    shadow,
    sprite,
    art,
    portrait,
    flame,
    label,
    relativeLabel,
    selectionRing,
    orderMark,
    altitudeBadge,
    visualScale: spriteScaleForAltitude(aircraft.altitude),
    bank: 0,
    heading: aircraft.heading,
    lastAltitude: aircraft.altitude,
    destroying: false,
  };
  paintAircraftView(view, aircraft, "C1", { selected: false, ordered: false });
  return view;
}

export function placeAircraftView(view: AircraftView, hexPos: Hex): void {
  const center = hexToPixel(hexPos, HEX_SIZE);
  view.container.setPosition(center.x, center.y);
}

export function paintAircraftView(
  view: AircraftView,
  aircraft: Pick<
    AircraftState,
    "heading" | "side" | "altitude" | "destroyed" | "disengaged" | "typeId"
  > & {
    damage?: AircraftState["damage"];
  },
  callsign: string,
  options: AircraftPaintOptions = {},
): void {
  const out = aircraft.destroyed || aircraft.disengaged;
  const selected = options.selected === true && !out;
  const ordered = options.ordered === true && !out;
  view.heading = aircraft.heading;
  view.lastAltitude = aircraft.altitude;
  view.visualScale = spriteScaleForAltitude(aircraft.altitude);
  view.container.setVisible(true);
  view.container.setAlpha(view.destroying ? view.container.alpha : out ? 0.4 : 1);
  view.container.setDepth(3 + aircraft.altitude * 0.2);

  if (aircraft.destroyed) {
    view.label.setText("X");
  } else if (aircraft.disengaged) {
    view.label.setText("OUT");
  } else if (options.labelText !== undefined) {
    view.label.setText(options.labelText);
  } else {
    view.label.setText(callsign);
  }

  const showRelative =
    options.showRelative === true && options.relativeAltitude !== undefined && !out;
  view.relativeLabel.setVisible(showRelative);
  if (showRelative && options.relativeAltitude !== undefined) {
    view.relativeLabel.setText(formatRelativeAltitude(options.relativeAltitude));
    view.relativeLabel.setColor(
      options.altitudeReach === "clear"
        ? REACH_COLORS.clearText
        : options.altitudeReach === "reach"
          ? REACH_COLORS.reachText
          : "#fff6d8",
    );
  }

  paintAircraftArt(view.art, artIdForType(aircraft.typeId), {
    wreck: out,
    wingDamage: aircraft.damage?.wings ?? 0,
  });
  const usePortrait = view.portrait !== undefined && !out;
  if (view.portrait !== undefined) {
    view.portrait.setVisible(usePortrait);
    if (usePortrait) {
      view.art.clear();
      const stain = (aircraft.damage?.wings ?? 0) >= 2 ? 0xc4b49a : PRESENTATION.portraitTint;
      view.portrait.setTint(stain);
    }
  }
  paintEngineFlame(
    view,
    aircraft.damage?.engine ?? 0,
    aircraft.destroyed === true || view.destroying,
  );
  applySpriteTransform(view, aircraft.heading, view.visualScale, view.bank);
  layoutAircraftChrome(view);
  paintShadow(view, aircraft.altitude, aircraft.side, out);
  paintAltitudeBadge(view, aircraft.altitude, out ? undefined : options.altitudeReach, out);
  paintSelectionRing(view, selected, ordered, out);
  paintOrderMark(view, ordered, options.orderIcon);
}

export function applySpriteTransform(
  view: AircraftView,
  heading: Direction,
  scale: number,
  bank: number,
): void {
  const reduced = prefersReducedMotion();
  const usedBank = reduced ? 0 : bank;
  const squash = 1 - Math.abs(usedBank) * PRESENTATION.bank.squash;
  view.visualScale = scale;
  view.bank = usedBank;
  view.heading = heading;
  view.sprite.setRotation(headingRotation(heading) + usedBank * 0.15);
  view.sprite.setScale(
    scale * squash * PRESENTATION.aircraftBaseScale,
    scale * PRESENTATION.aircraftBaseScale,
  );
  layoutAircraftChrome(view);
}

/**
 * How far (radians, signed) the nose must yaw from its heading to point at a target,
 * clamped to `max`. Pure presentation: the board heading never changes.
 */
export function aimYaw(
  from: { x: number; y: number },
  to: { x: number; y: number },
  headingRadians: number,
  max: number,
): number {
  const bearing = Math.atan2(to.y - from.y, to.x - from.x);
  let delta = bearing - headingRadians;
  while (delta > Math.PI) {
    delta -= Math.PI * 2;
  }
  while (delta < -Math.PI) {
    delta += Math.PI * 2;
  }
  return Math.max(-max, Math.min(max, delta));
}

function restingRotation(view: AircraftView): number {
  return headingRotation(view.heading) + view.bank * 0.15;
}

/** Swing the nose onto a target for a burst; resolves when it points there. Returns the nose angle. */
export function yawToward(
  scene: Scene,
  view: AircraftView,
  target: { x: number; y: number },
): Promise<number> {
  const base = headingRotation(view.heading);
  const yaw = aimYaw(
    { x: view.container.x, y: view.container.y },
    target,
    base,
    PRESENTATION.combat.aimYawMax,
  );
  const aimed = base + yaw;
  if (prefersReducedMotion() || view.destroying || Math.abs(yaw) < 0.05) {
    return Promise.resolve(view.destroying ? base : aimed);
  }
  scene.tweens.killTweensOf(view.sprite);
  return new Promise((resolve) => {
    // A timer, not only the tween's callbacks: a tween killed by a hit flash must not stall playback.
    window.setTimeout(() => {
      resolve(aimed);
    }, PRESENTATION.combat.aimInMs);
    scene.tweens.add({
      targets: view.sprite,
      rotation: restingRotation(view) + yaw,
      duration: PRESENTATION.combat.aimInMs,
      ease: "Sine.easeOut",
    });
  });
}

/** Ease the nose back onto the board heading after a burst. */
export function yawBack(scene: Scene, view: AircraftView): void {
  const rest = restingRotation(view);
  if (view.destroying || Math.abs(view.sprite.rotation - rest) < 0.01) {
    return;
  }
  if (prefersReducedMotion()) {
    view.sprite.setRotation(rest);
    return;
  }
  scene.tweens.add({
    targets: view.sprite,
    rotation: rest,
    duration: PRESENTATION.combat.aimReturnMs,
    ease: "Sine.easeInOut",
  });
}

export function flashAircraftHit(scene: Scene, view: AircraftView): void {
  if (prefersReducedMotion() || view.destroying) {
    return;
  }
  scene.tweens.killTweensOf(view.sprite);
  // Always restore from the canonical transform: capturing scale mid-tween made
  // repeated hits grow the plane, and a yoyo alpha tween left it stuck at 40 %.
  const restore = (): void => {
    view.sprite.setAlpha(1);
    view.sprite.setPosition(0, 0);
    applySpriteTransform(view, view.heading, view.visualScale, view.bank);
    view.portrait?.setTintMode(TintModes.MULTIPLY);
    if (view.portrait !== undefined && view.portrait.visible) {
      view.portrait.setTint(PRESENTATION.portraitTint);
    }
  };
  restore();
  const baseScaleX = view.sprite.scaleX;
  const baseScaleY = view.sprite.scaleY;
  if (view.portrait !== undefined && view.portrait.visible) {
    view.portrait.setTint(0xfff6d8).setTintMode(TintModes.FILL);
    scene.time.delayedCall(70, () => {
      view.portrait?.setTint(PRESENTATION.portraitTint).setTintMode(TintModes.MULTIPLY);
    });
  }
  scene.tweens.add({
    targets: view.sprite,
    scaleX: baseScaleX * 1.14,
    scaleY: baseScaleY * 1.14,
    duration: 70,
    yoyo: true,
    ease: "Quad.easeOut",
  });
  scene.tweens.add({
    targets: view.sprite,
    x: { from: -4, to: 4 },
    duration: 45,
    yoyo: true,
    repeat: 2,
    ease: "Sine.easeInOut",
    onComplete: restore,
  });
}

export function applyShadowForAltitude(view: AircraftView, altitude: number, hidden = false): void {
  paintShadow(view, altitude, "allied", hidden);
}

function layoutAircraftChrome(view: AircraftView): void {
  const chrome = aircraftChromeLayout(view.visualScale);
  view.label.setRotation(0);
  view.label.setPosition(chrome.callsign.x, chrome.callsign.y);
  view.relativeLabel.setRotation(0);
  view.relativeLabel.setPosition(chrome.relative.x, chrome.relative.y);
  view.orderMark.setRotation(0);
  view.orderMark.setPosition(chrome.orderMark.x, chrome.orderMark.y);
  view.altitudeBadge.setPosition(chrome.altitudeBadge.x, chrome.altitudeBadge.y);
}

const REACH_COLORS = {
  /** Within one level: can shoot and be shot. */
  reach: 0xe0583a,
  reachText: "#ffb59a",
  /** Two or more levels apart: no shot either way. */
  clear: 0x9a9a8c,
  clearText: "#b8b8aa",
  neutral: 0xf3e6c4,
  empty: 0x1b1208,
} as const;

/** Bars rise from the bottom-right corner leftward: deck = none filled, top = four. */
function paintAltitudeBadge(
  view: AircraftView,
  altitude: number,
  reach: AltitudeReach | undefined,
  hidden: boolean,
): void {
  const badge = view.altitudeBadge;
  badge.clear();
  badge.setVisible(!hidden);
  if (hidden) {
    return;
  }
  const tuning = PRESENTATION.altitudeBadge;
  const filled = altitudeBars(altitude);
  const color =
    reach === "reach"
      ? REACH_COLORS.reach
      : reach === "clear"
        ? REACH_COLORS.clear
        : REACH_COLORS.neutral;
  badge.setAlpha(reach === "clear" ? 0.7 : 1);
  const bars = 4;
  const width = bars * tuning.barWidth + (bars - 1) * tuning.barGap;
  const tallest = tuning.barMinHeight + (bars - 1) * tuning.barStep;
  // Dark backing so the bars read on any terrain.
  badge.fillStyle(REACH_COLORS.empty, 0.6);
  badge.fillRoundedRect(-width - 3, -tallest - 3, width + 6, tallest + 6, 2);
  for (let index = 0; index < bars; index += 1) {
    const height = tuning.barMinHeight + index * tuning.barStep;
    const x = -width + index * (tuning.barWidth + tuning.barGap);
    if (index < filled) {
      badge.fillStyle(color, 1);
      badge.fillRect(x, -height, tuning.barWidth, height);
    } else {
      badge.lineStyle(1, color, 0.55);
      badge.strokeRect(x + 0.5, -height + 0.5, tuning.barWidth - 1, height - 1);
    }
  }
}

function paintShadow(view: AircraftView, altitude: number, _side: Side, hidden: boolean): void {
  view.shadow.clear();
  if (hidden) {
    return;
  }
  const visual = shadowForAltitude(altitude);
  const bearing = PRESENTATION.shadow.bearing;
  const x = Math.cos(bearing) * visual.offset;
  const y = Math.sin(bearing) * visual.offset;
  // Drop line: dashes from the aircraft down to the spot on the ground it flies over.
  const tuning = PRESENTATION.shadow;
  const length = Math.hypot(x, y);
  if (length > tuning.dropDash * 2) {
    view.shadow.lineStyle(2, 0xf3e6c4, tuning.dropLineAlpha);
    const steps = Math.floor(length / tuning.dropDash);
    for (let step = 0; step < steps; step += 2) {
      const from = step / steps;
      const to = Math.min(1, (step + 1) / steps);
      view.shadow.lineBetween(x * from, y * from, x * to, y * to);
    }
    view.shadow.lineStyle(2, 0xf3e6c4, tuning.dropLineAlpha);
    view.shadow.strokeCircle(x, y, tuning.groundMarkRadius);
  }
  view.shadow.fillStyle(0x1a1810, visual.opacity);
  view.shadow.fillEllipse(
    x,
    y,
    28 * visual.scale,
    12 * visual.scale * PRESENTATION.shadow.softness,
  );
}

function paintSelectionRing(
  view: AircraftView,
  selected: boolean,
  ordered: boolean,
  hidden: boolean,
): void {
  view.selectionRing.clear();
  if (hidden || (!selected && !ordered)) {
    return;
  }
  const radius = 20 + view.visualScale * 20;
  view.selectionRing.lineStyle(
    selected ? 3 : 2,
    selected ? COLORS.selectedStroke : COLORS.orderedStroke,
    selected ? 0.95 : 0.7,
  );
  view.selectionRing.strokeCircle(0, 0, radius);
  if (selected) {
    view.selectionRing.lineStyle(1, COLORS.selectedFill, 0.5);
    view.selectionRing.strokeCircle(0, 0, radius + 4);
  }
}

function paintOrderMark(view: AircraftView, ordered: boolean, icon: string | undefined): void {
  if (!ordered) {
    view.orderMark.setVisible(false);
    view.orderMark.setText("");
    return;
  }
  view.orderMark.setVisible(true);
  view.orderMark.setText(icon === undefined || icon === "" ? "✓" : `✓ ${icon}`);
}

function paintEngineFlame(view: AircraftView, engine: number, wrecked: boolean): void {
  view.flame.clear();
  const intensity = wrecked ? 2 : engine >= 3 ? 2 : engine >= 2 ? 1 : 0;
  if (intensity <= 0 || prefersReducedMotion()) {
    return;
  }
  const reach = intensity === 2 ? 11 : 7;
  view.flame.fillStyle(0xe07030, wrecked ? 0.85 : 0.55);
  view.flame.fillTriangle(10, 0, 10 + reach, -3 - intensity, 10 + reach, 3 + intensity);
  view.flame.fillStyle(0xffe08a, 0.7);
  view.flame.fillTriangle(11, 0, 11 + reach * 0.55, -1.5, 11 + reach * 0.55, 1.5);
}

export function shortestRotation(from: number, to: number): number {
  let delta = to - from;
  while (delta > Math.PI) {
    delta -= Math.PI * 2;
  }
  while (delta < -Math.PI) {
    delta += Math.PI * 2;
  }
  return from + delta;
}

export function bankForHeadingChange(from: Direction, to: Direction): number {
  let steps = ((to - from + 9) % 6) - 3;
  if (steps === -3) {
    steps = 3;
  }
  return Math.max(
    -PRESENTATION.bank.max,
    Math.min(PRESENTATION.bank.max, steps * PRESENTATION.bank.perHeadingStep),
  );
}
