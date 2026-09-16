import type { AircraftState, Direction, Hex, Side } from "@aces/game-core";
import type { GameObjects, Scene } from "phaser";
import { artIdForType, headingRotation, paintAircraftArt } from "./aircraft-art";
import {
  formatRelativeAltitude,
  shadowForAltitude,
  spriteScaleForAltitude,
} from "./altitude-presentation";
import { HEX_SIZE } from "./config";
import { hexToPixel } from "./hex-layout";
import { COLORS, PRESENTATION, prefersReducedMotion } from "./presentation-tuning";

export interface AircraftView {
  container: GameObjects.Container;
  shadow: GameObjects.Graphics;
  sprite: GameObjects.Container;
  art: GameObjects.Graphics;
  label: GameObjects.Text;
  relativeLabel: GameObjects.Text;
  selectionRing: GameObjects.Graphics;
  visualScale: number;
  bank: number;
  heading: Direction;
  lastAltitude: number;
  destroying: boolean;
}

export interface AircraftPaintOptions {
  selected?: boolean;
  ordered?: boolean;
  labelText?: string;
  relativeAltitude?: number;
  showRelative?: boolean;
}

export function aircraftCallsign(
  aircraft: Pick<AircraftState, "id" | "side">,
  roster: readonly Pick<AircraftState, "id" | "side">[],
): string {
  const letter = aircraft.side === "allied" ? "C" : "A";
  const index = roster.filter((entry) => entry.side === aircraft.side).findIndex((entry) => entry.id === aircraft.id);
  return `${letter}${String(index + 1)}`;
}

export function createAircraftView(scene: Scene, aircraft: AircraftState): AircraftView {
  const center = hexToPixel(aircraft.hex, HEX_SIZE);
  const shadow = scene.add.graphics();
  const art = scene.add.graphics();
  const sprite = scene.add.container(0, 0, [art]);
  const selectionRing = scene.add.graphics();
  const label = scene.add
    .text(0, 22, "", {
      fontFamily: "Georgia, Times New Roman, serif",
      fontSize: "12px",
      color: "#f3e6c4",
      stroke: "#1b1208",
      strokeThickness: 3,
      align: "center",
    })
    .setOrigin(0.5, 0);
  const relativeLabel = scene.add
    .text(0, -28, "", {
      fontFamily: "ui-monospace, Consolas, monospace",
      fontSize: "11px",
      color: "#fff6d8",
      stroke: "#1b1208",
      strokeThickness: 3,
      align: "center",
    })
    .setOrigin(0.5, 1)
    .setVisible(false);
  const container = scene.add
    .container(center.x, center.y, [shadow, selectionRing, sprite, label, relativeLabel])
    .setDepth(3 + aircraft.altitude * 0.2);
  const view: AircraftView = {
    container,
    shadow,
    sprite,
    art,
    label,
    relativeLabel,
    selectionRing,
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
  aircraft: Pick<AircraftState, "heading" | "side" | "altitude" | "destroyed" | "disengaged" | "typeId"> & {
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

  const showRelative = options.showRelative === true && options.relativeAltitude !== undefined && !out;
  view.relativeLabel.setVisible(showRelative);
  if (showRelative && options.relativeAltitude !== undefined) {
    view.relativeLabel.setText(formatRelativeAltitude(options.relativeAltitude));
  }

  paintAircraftArt(view.art, artIdForType(aircraft.typeId), {
    wreck: out,
    wingDamage: aircraft.damage?.wings ?? 0,
  });
  applySpriteTransform(view, aircraft.heading, view.visualScale, view.bank);
  paintShadow(view, aircraft.altitude, aircraft.side, out);
  paintSelectionRing(view, selected, ordered, out);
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
  view.sprite.setScale(scale * squash * PRESENTATION.aircraftBaseScale, scale * PRESENTATION.aircraftBaseScale);
}

export function flashAircraftHit(scene: Scene, view: AircraftView): void {
  if (prefersReducedMotion() || view.destroying) {
    return;
  }
  scene.tweens.killTweensOf(view.sprite);
  view.sprite.setAlpha(0.58);
  scene.tweens.add({
    targets: view.sprite,
    alpha: 1,
    duration: 170,
    ease: "Sine.easeOut",
  });
}

export function applyShadowForAltitude(view: AircraftView, altitude: number, hidden = false): void {
  paintShadow(view, altitude, "allied", hidden);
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
  view.shadow.fillStyle(0x1a1810, visual.opacity);
  view.shadow.fillEllipse(x, y, 28 * visual.scale, 12 * visual.scale * PRESENTATION.shadow.softness);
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
  view.selectionRing.lineStyle(selected ? 3 : 2, selected ? COLORS.selectedStroke : COLORS.orderedStroke, selected ? 0.95 : 0.7);
  view.selectionRing.strokeCircle(0, 0, radius);
  if (selected) {
    view.selectionRing.lineStyle(1, COLORS.selectedFill, 0.5);
    view.selectionRing.strokeCircle(0, 0, radius + 4);
  }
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
  return Math.max(-PRESENTATION.bank.max, Math.min(PRESENTATION.bank.max, steps * PRESENTATION.bank.perHeadingStep));
}
